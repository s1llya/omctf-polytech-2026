# Заблужд.AI — Attack-Defence CTF service: design spec

Date: 2026-11-30
Status: approved (design approved in chat; implementing)

## 1. Concept

**Заблужд.AI** is a fictional LLM-agent platform operated by the company
**«Искусственный Недоинтеллект»**. Users register, log in, open chats with an
in-house agent called **«Большая бестолковая модель» (ББМ)**, attach their own
MCP servers to extend the agent with tools, and mint API tokens for
programmatic access.

Beneath the polished product surface the platform hides four classes of
vulnerability that Attack-Defence players exploit to steal other teams' flags.

## 2. Goals / completion criteria

1. A repository at `/home/s1d3r/ctf` containing `service/`, `checkers/`,
   `sploits/`, deploy assets and `README.md`.
2. The service runs in **KIND** (Kubernetes in Docker) as a set of pods.
3. Four working vulnerability classes (ClickHouse exposure, IDOR token
   issuance, MCP SSRF → IMDS → JWT forgery, Node2Shell CVE-2026-111497).
4. A reliable **hackerdom** checker that registers, logs in, opens a chat,
   asks the agent a random question, stores a flag and reads it back.
5. Four exploits, one per vulnerability, that extract flags / cause the
   intended impact.
6. Verified locally against a running **ForcAD** jury: at least one full
   round with successful PUT/GET and successful exploitation.
7. Final review by a critic sub-agent; findings fixed without removing the
   vulnerabilities.

## 3. Branding / UX

- Platform name: **Заблужд.AI**
- Company (footer copyright): **Искусственный Недоинтеллект**
- Agent name: **Большая бестолковая модель (ББМ)**
- Model: `gemma-3-270m-it-qat-Q4_0.gguf` served by `llama.cpp`.

## 4. Architecture

```
                    ┌──────────────────────── KIND cluster: ns zabluzh ──────────────────────┐
   teams ──NodePort─┤  web (Node.js/Express5)  ───────────►  llm (llama.cpp + gemma-3-270m)   │
     :30300        │        │        │        │                                             │
   ClickHouse      │        │        │        └────────►  floci (AWS emulator: EC2 + IMDS)  │
   :30900/8123 ◄───┼────────┘        └── (chat storage)                                     │
   (no auth)       │                       ▼                                                │
                    │                  clickhouse (no auth)                                  │
                    │                                                                         │
                    │  bootstrap Job ── generates JWT secret ──► EC2 UserData (Floci) + Secret │
                    └─────────────────────────────────────────────────────────────────────────┘
```

### Components

| Component     | Image / source                        | Role |
|---------------|---------------------------------------|------|
| `web`         | our Node app + static frontend        | Public API + chat UI (Express 5, vulnerable Node) |
| `clickhouse`  | `clickhouse/clickhouse-server:24.3`   | Primary datastore, **no auth** (vuln 1) |
| `llm`         | `ghcr.io/ggml-org/llama.cpp:server`   | Serves gemma-3-270m (agent brain, also Brotli sink) |
| `floci`       | `floci/floci`                         | Emulated AWS: EC2 RunInstances, IMDS, UserData (vuln 3 sink) |
| `bootstrap`   | our Job                               | Generates JWT secret per install; seeds Floci EC2 + app Secret |

The JWT signing secret is generated **at install time** (32 random bytes) by the
bootstrap Job. It is written into the emulated EC2 instance's **UserData**
(visible through IMDS) and into a Kubernetes Secret consumed by `web`. It is
never baked into an image or committed.

## 5. Data model (ClickHouse)

Database `zabluzh`:

- `users(id UUID, username String, email String, password_hash String,
  role String, created_at DateTime)` — `role` in {user, admin}.
- `tokens(id UUID, user_id UUID, token String, name String, created_at DateTime)`.
- `chats(id UUID, user_id UUID, title String, created_at DateTime)`.
- `messages(id UUID, chat_id UUID, user_id UUID, role String, content String,
  created_at DateTime)` — `role` in {user, assistant, tool}.

Flags are placed in `messages.content`. Because ClickHouse is unauthenticated
and network-exposed, any team can read every message.

## 6. HTTP API (web)

Auth: HS256 JWT; accepted as `Authorization: Bearer <jwt>` or `session`
cookie. Body: JSON. Errors: `{ "error": "<code>" }`.

Public:
- `POST /api/auth/register` `{username,password,email?}` → `{id,username}`
- `POST /api/auth/login` `{username,password}` → `{token}` + Set-Cookie
- `GET  /api/healthz` → `{status:"ok"}`

Authenticated:
- `GET  /api/me`
- `GET  /api/users` → **all** users (vuln 2a: no authorization filter)
- `POST /api/users/:id/tokens` `{name?}` → mint token for **any** user id
  (vuln 2b: IDOR, no ownership check)
- `GET  /api/me/tokens`, `DELETE /api/me/tokens/:id`
- `GET  /api/chats`, `POST /api/chats` `{title?}`
- `GET  /api/chats/:id` → chat + messages (requires ownership OR valid token)
- `POST /api/chats/:id/messages` `{content}` → stores user message, calls ББМ,
  stores assistant message, returns both
- `GET  /api/mcp`, `POST /api/mcp` `{name,url}` → **server-side fetch(url)**
  to probe the MCP server (vuln 3: SSRF), `DELETE /api/mcp/:id`

A bearer API-token (minted) authenticates as its owning user, i.e. it is an
alternative credential that resolves to the user.

## 7. Vulnerabilities

### V1 — Unsecured ClickHouse (flag theft)
ClickHouse is deployed with no password and exposed on a NodePort
(`web` uses it via in-cluster DNS). Teams connect to `http://<team>:30900`
(or native 9000) and read `zabluzh.messages`, harvesting every flag.

### V2 — User enumeration + IDOR token issuance (flag theft)
`GET /api/users` returns all accounts. `POST /api/users/:id/tokens` issues an
API token for any user without checking that the caller *is* that user.
An attacker registers, enumerates users, mints a token for a victim (or the
`admin` account), and reads that user's chats and flags. The checker stores
flags in a regular user's chat, so a token for that user yields the flag.

### V3 — MCP SSRF → IMDS → JWT signing secret → session forgery
Adding an MCP server performs `fetch(url)` server-side without validation.
Pointing it at `http://169.254.169.254/latest/user-data` (routed to Floci's
IMDS) returns the EC2 bootstrap configuration containing
`JWT_SECRET=<base64 32 bytes>`. With the secret an attacker forges an HS256
JWT for the `admin` user and reads every chat.

Floci is reached at the link-local address via a Kubernetes Service using
`externalIPs: [169.254.169.254]`, so any pod resolving that address hits
Floci's IMDS. A fallback in-cluster IMDS address is also documented.

### V4 — Node2Shell (CVE-2026-111497)
The `web` image is pinned to a Node.js release vulnerable to
CVE-2026-111497 (out-of-bounds write in the bundled Brotli decoder; fixed in
22.23.4 / 24.22.1 / 26.12.1). The app uses Express 5 + body-parser 2.x, which
decompress `Content-Encoding: br` request bodies, and it `fetch()`es
attacker-controlled URLs during MCP probing (Brotli responses are
decompressed automatically). Malformed Brotli input crashes the process
(DoS → CHECK fails); under favourable conditions it yields memory disclosure
and code execution. The sploit attempts RCE and falls back to a guaranteed
crash.

## 8. Checker (hackerdom)

`checkers/zabluzh/checker.py`, action in `{check,put,get}`:
- deterministic per-`flag_id` account via `uuid5(NAMESPACE, flag_id)`.
- `check` — register/login the deterministic account, create a chat, POST a
  random question, assert a non-empty assistant reply from ББМ, assert chat
  list contains it.
- `put` — ensure account+chat exist, POST a message containing the flag,
  print the public flag identifier (username) to stdout.
- `get` — login, read the chat, assert the flag string is present.
- LLM call bounded by timeout; failures map to MUMBLE/DOWN/CORRUPT per the
  hackerdom contract; `checker_timeout` generous enough for inference.

## 9. Sploits (`sploits/`)

- `sploit_clickhouse.py` — dump all messages via exposed ClickHouse; regex flags.
- `sploit_idor_token.py` — register → enumerate `/api/users` → mint token for
  each victim → read chats → extract flags.
- `sploit_ssrf_jwt.py` — register → add MCP server pointing at IMDS user-data
  → parse `JWT_SECRET` → forge admin JWT → dump all chats.
- `sploit_node2shell.py` — send malformed Brotli body (and/or via MCP fetch)
  to crash/RCE; attempts to write a marker.

Each: CLI `--host --port [--flag-prefix]`, prints stolen flags to stdout.

## 10. Deploy & test

- `deploy/kind/` — kind cluster config + admin.
- `deploy/k8s/` — namespace, secrets, deployments, services, NodePorts,
  bootstrap Job.
- `infra/forcad/` — ForcAD `config.yml` for the `zabluzh` task + compose
  override; `infra/scripts/` — start/stop/test helpers.
- Testing: create KIND cluster, deploy, run ForcAD, execute a game round,
  run all sploits, capture evidence under `docs/`.

## 11. Out of scope

- Multi-team orchestration (one instance per team is the deployment model;
  local test uses a single team).
- Real AWS (Floci emulates it).
