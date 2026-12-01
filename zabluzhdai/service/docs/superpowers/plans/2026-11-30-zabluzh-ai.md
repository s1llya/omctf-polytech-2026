# Заблужд.AI Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans
> (inline) to implement this plan task-by-task. Steps use checkbox (`- [ ]`)
> syntax for tracking. Commit after each task.

**Goal:** Build, deploy and test the Заблужд.AI Attack-Defence CTF service with
four vulnerabilities, a hackerdom checker and four exploits.

**Architecture:** A Node.js/Express 5 "LLM agent platform" runs in KIND beside
ClickHouse (unauthenticated datastore), a llama.cpp server serving gemma-3-270m
(the ББМ agent), and Floci (AWS emulator providing EC2 UserData + IMDS). A
bootstrap Job generates the per-installation JWT secret and seeds Floci. ForcAD
runs the game locally.

**Tech Stack:** Node.js (vulnerable pin), TypeScript, Express 5, body-parser 2,
React+Vite+Tailwind+shadcn AI Elements, ClickHouse 24.3, llama.cpp server,
Floci, Kubernetes (KIND), Python checker (hackerdom), ForcAD.

**Spec:** `docs/superpowers/specs/2026-11-30-zabluzh-ai-design.md`

## Global Constraints
- Branding: platform **Заблужд.AI**; company **Искусственный Недоинтеллект**;
  agent **Большая бестолковая модель (ББМ)**; model `gemma-3-270m-it-qat-Q4_0.gguf`.
- Vulnerable Node pin for V4: `node:22.23.3` (below fixed 22.23.4).
- JWT: HS256, secret from env `JWT_SECRET`, 32 random bytes, **never hardcoded**.
- ClickHouse has **no password** by design (V1).
- Flags live in `zabluzh.messages.content`.
- Web NodePort 30300; ClickHouse NodePort 30900.
- Checker protocol: hackerdom, exit codes 101 OK / 102 CORRUPT / 103 MUMBLE /
  104 DOWN / 110 CHECKER_ERROR.

---

### Task 0: Repo scaffolding
**Files:** Create `.gitignore`, `LICENSE`, `README.md`, `service/.dockerignore`,
`checkers/requirements.txt`.
- [ ] Write `.gitignore` (node_modules, dist, *.gguf, .venv, secrets).
- [ ] Write MIT/CC LICENSE and a README skeleton.
- [ ] Commit: `chore: scaffold repository`.

### Task 1: Service skeleton + healthz
**Files:** `service/package.json`, `service/tsconfig.json`, `service/src/app.ts`,
`service/src/server.ts`, `service/src/config.ts`, `service/src/routes/health.ts`,
`service/test/health.test.ts`.
**Interfaces — Produces:** `createApp(deps): express.Express`; `loadConfig()`.
- [ ] Dependencies: `express@^5`, `body-parser@^2` (or express.json), `jsonwebtoken`,
  `@clickhouse/client`, `cookie-parser`, `zod`, `uuid`. Dev: `vitest`, `supertest`, `typescript`, `tsx`.
- [ ] Failing test: `GET /api/healthz` → 200 `{status:"ok"}`.
- [ ] Implement config + app factory + health route. Run test → PASS.
- [ ] Commit: `feat(service): skeleton and healthz`.

### Task 2: ClickHouse store + schema
**Files:** `service/src/db/clickhouse.ts`, `service/src/db/schema.sql`,
`service/src/db/repositories.ts`, `service/test/db.test.ts`.
**Interfaces — Produces:** `ClickHouseStore` with `initSchema()`, `createUser`,
`findUserByUsername`, `listUsers`, `createToken`, `findToken`, `createChat`,
`listChats`, `getChat`, `addMessage`, `listMessages`, `getStats`.
- [ ] Failing test against a throwaway ClickHouse (or in-memory fake) covering
  create/read of users, chats, messages.
- [ ] Implement store using `@clickhouse/client` (HTTP 8123, no auth).
- [ ] Run tests → PASS. Commit: `feat(service): clickhouse store`.

### Task 3: Auth (register/login/JWT)
**Files:** `service/src/auth/jwt.ts`, `service/src/routes/auth.ts`,
`service/src/middleware/auth.ts`, `service/test/auth.test.ts`.
**Interfaces — Produces:** `signJwt(user)`, `verifyJwt(token)`, `requireAuth`.
Claims: `{ sub: userId, username, role }`, HS256, `JWT_SECRET`.
- [ ] Failing tests: register → login → authenticated `/api/me`; wrong password → 401.
- [ ] Implement password hashing (scrypt/pbkdf2), sign/verify, middleware
  accepting `Authorization: Bearer` and `session` cookie.
- [ ] Run → PASS. Commit: `feat(service): auth`.

### Task 4: Users enumeration + IDOR token issuance
**Files:** `service/src/routes/users.ts`, `service/src/middleware/tokenAuth.ts`,
`service/test/vuln.idor.test.ts`.
**Interfaces — Produces:** `GET /api/users` (all users), `POST /api/users/:id/tokens`,
`GET /api/me/tokens`; token-bearer auth resolving to owning user.
- [ ] Failing test: user A lists users, sees B; A mints token for B; using that
  token A can read B's chat. (V2.)
- [ ] Implement intentionally without ownership checks.
- [ ] Run → PASS. Commit: `feat(service): users + token issuance (V2)`.

### Task 5: Chats, messages and ББМ client
**Files:** `service/src/llm/client.ts`, `service/src/routes/chats.ts`,
`service/test/chats.test.ts`.
**Interfaces — Produces:** `chatComplete(messages, opts)` calling
`${LLM_URL}/v1/chat/completions`; `POST /api/chats/:id/messages` stores user msg,
calls ББМ, stores assistant msg, returns both. Bounded timeout.
- [ ] Failing test with a fake LLM HTTP server: posting a message yields a
  stored assistant reply.
- [ ] Implement. Run → PASS. Commit: `feat(service): chats and agent`.

### Task 6: MCP servers (SSRF)
**Files:** `service/src/routes/mcp.ts`, `service/test/vuln.ssrf.test.ts`.
**Interfaces — Produces:** `POST /api/mcp {name,url}` → server-side `fetch(url)`
(no SSRF protection), stores result; `GET/DELETE /api/mcp`.
- [ ] Failing test: adding an MCP URL to a local test server triggers a
  server-side request (observed by the test server). (V3 surface.)
- [ ] Implement with plain `fetch` (auto-decompresses Brotli — V4 surface too).
- [ ] Run → PASS. Commit: `feat(service): MCP servers (V3)`.

### Task 7: Vulnerable image + node2shell reachability
**Files:** `service/Dockerfile`, `service/src/static` wiring (Task 8 build),
`service/test/README.node2shell.md` (notes).
- [ ] Dockerfile `FROM node:22.23.3-bookworm-slim` (vulnerable), uses Express 5
  + body-parser 2 so `Content-Encoding: br` bodies reach the Brotli decoder.
- [ ] Verify `docker run --rm zabluzh-web node --version` == 22.23.3.
- [ ] Commit: `feat(service): vulnerable node pin (V4)`.

### Task 8: Frontend (chat UI + branding)
**Files:** `service/web/` (Vite React TS, Tailwind, shadcn AI Elements +
assistant-ui), favicon, `service/web/index.html`.
- [ ] Scaffold Vite React TS + Tailwind; build chat (messages, agent reasoning,
  tool-call rendering), login/register, users/tokens, MCP panel.
- [ ] Branding: Заблужд.AI header, ББМ agent, footer `© Исклюственно …` →
  `© Искусственный Недоинтеллект`. Add favicon + light/dark.
- [ ] Run the `frontend-design` / `ui-ux-pro-max` guidance; verify `npm run build`.
- [ ] Commit: `feat(web): chat frontend`.

### Task 9: KIND manifests
**Files:** `deploy/kind/cluster.yaml`, `deploy/k8s/00-namespace.yaml`,
`deploy/k8s/10-clickhouse.yaml`, `deploy/k8s/20-llm.yaml`,
`deploy/k8s/30-floci.yaml`, `deploy/k8s/40-bootstrap-job.yaml`,
`deploy/k8s/50-web.yaml`, `deploy/scripts/*.sh`.
- [ ] Deployments/Services for web (NodePort 30300), clickhouse (NodePort 30900),
  llm (ClusterIP), floci.
- [ ] Bootstrap Job generates JWT secret, writes to Secret and Floci EC2 UserData.
- [ ] Verify `kubectl -n zabluzh get pods` all Ready.
- [ ] Commit: `feat(deploy): kind manifests`.

### Task 10: Floci bootstrap + IMDS routing
**Files:** `deploy/bootstrap/bootstrap.sh`, `deploy/k8s/31-floci-imds.yaml`.
- [ ] RunInstances in Floci with UserData containing `JWT_SECRET=…`; EC2 (or a
  Service `externalIPs: [169.254.169.254]`) exposes IMDS `…/latest/user-data`.
- [ ] Verify from inside the cluster: `curl http://169.254.169.254/latest/user-data`
  returns the secret.
- [ ] Commit: `feat(deploy): floci IMDS bootstrap`.

### Task 11: Deploy and smoke-test in KIND
- [ ] Create cluster `zabluzh`; apply manifests; port-forward or NodePort reach.
- [ ] Register/login, create chat, get ББМ reply; add MCP; confirm V1 reach.
- [ ] Record evidence in `docs/`.

### Task 12: Checker
**Files:** `checkers/zabluzh/checker.py`, `checkers/requirements.txt`.
**Interfaces:** CLI `checker.py {check,put,get} host [flag_id flag place]`.
- [ ] Implement per spec §8; chmod o+rx; test against running service for all
  three actions (exit codes 101).
- [ ] Commit: `feat(checker): hackerdom checker`.

### Task 13: Sploits
**Files:** `sploits/sploit_clickhouse.py`, `sploits/sploit_idor_token.py`,
`sploits/sploit_ssrf_jwt.py`, `sploits/sploit_node2shell.py`, `sploits/README.md`.
- [ ] Implement each; each prints stolen flags (or demonstrates impact).
- [ ] Verify each against the running service (V1/V2/V3 steal a planted flag;
  V4 crashes/attempts RCE). Commit: `feat(sploits): four exploits`.

### Task 14: ForcAD game round
**Files:** `infra/forcad/config.yml`, `infra/forcad/docker-compose.override.yml`,
`infra/scripts/run-game.sh`.
- [ ] Configure task `zabluzh` (hackerdom, puts/get 1, places 1, timeout 30),
  one team = KIND node IP + NodePort 30300.
- [ ] Start ForcAD; observe ≥1 round: PUT stores flags, GET returns OK.
- [ ] Capture scoreboard/checker logs to `docs/evidence/`.
- [ ] Commit.

### Task 15: README + docs
- [ ] Root `README.md` (RU): concept, architecture, deploy, checker, sploits,
  vulnerability write-ups. `docs/DEPLOY.md`, `docs/VULNERABILITIES.md`.
- [ ] Commit: `docs: README and vulnerability write-ups`.

### Task 16: Critic review + fixes
- [ ] Dispatch critic sub-agent (GPT-6.2-Sol xhigh) with full context.
- [ ] Address every finding without removing vulnerabilities; re-verify.
- [ ] Commit: `fix: address critic review`.
