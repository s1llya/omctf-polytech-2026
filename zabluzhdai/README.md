# Заблужд.AI — Attack-Defence сервис для OmCTF.Polytech 2026 Finals

> **Заблужд.AI** — платформа LLM-агентов от компании **«Искусственный Недоинтеллект»**.
> Внутренний ассистент — **«Большая бестолковая модель» (ББМ)** на базе
> `gemma-3-270m-it-qat-Q4_0.gguf`.

---

## Быстрый старт

```bash
# 1. модель gemma-3-270m-it-qat-Q4_0.gguf (~230 МБ) должна лежать в service/llm/models/;
#    в этом репозитории она хранится через Git LFS — при отсутствии файла выполните `git lfs pull`
# 2. поднимите весь сервис одной командой
cd service
docker compose up -d
```

Готово. Веб — `http://localhost:30300`, ClickHouse — `http://localhost:30900`.
Подробности и KIND-вариант — в [`service/docs/DEPLOY.md`](service/docs/DEPLOY.md).

## Деплой: сборка архива

Для развёртывания сервиса на игровом хосте сначала соберите поставку скриптом:

```bash
bash service/scripts/make-archive.sh
```

На выходе — `zabluzhdai.tar.gz` (внутри одна папка `zabluzhdai/`, только файлы
сервиса: без `docs/`, `test/`, `*.md` и кэшей; модель включается всегда).
Дальше на целевом хосте:

```bash
tar -xzf zabluzhdai.tar.gz
cd zabluzhdai
docker compose up -d
```

## Структура репозитория

```
.
├── checker/                     # чекер (hackerdom, только чекер)
│   ├── requirements.txt
│   └── zabluzh/checker.py
├── service/                     # ВЕСЬ сервис; docker-compose.yml в корне папки
│   ├── docker-compose.yml       # ← `cd service && docker compose up -d`
│   ├── Dockerfile               # образ web
│   ├── src/                     # API, ClickHouse, auth, роутеры
│   ├── web/                     # фронтенд (Vite/React/Tailwind)
│   ├── llm/                     # образ llama.cpp + gemma-3-270m
│   ├── imds/                    # мост 169.254.169.254 → Floci
│   ├── compose/                 # конфиги ClickHouse, скрипт bootstrap
│   ├── k8s/  kind/  scripts/    # альтернативное развёртывание в KIND
│   └── docs/                    # документация; forcad/ — обвязка жюри
├── sploits/                     # пять эксплойтов (по одному на уязвимость)
└── README.md
```

## Что это

Платформа LLM-агентов: пользователи регистрируются, входят, ведут диалоги с
агентом **ББМ**, подключают свои MCP-серверы и выпускают API-токены. Сервис
написан на Node.js (Express 5), хранит данные в **ClickHouse**, отвечает через
**llama.cpp** с моделью gemma-3-270m (ассистент реально генерирует ответы на
CPU), а «облачную» инфраструктуру (EC2 + IMDS + User Data) эмулирует **Floci**.

### Архитектура (Compose)

```
        ┌──────────────────────── docker compose (service/) ───────────────────────┐
 :30300 │  web (Express 5)  ─────────────►  llm (llama.cpp + gemma-3-270m)         │
        │    │        │        │                                                   │
 :30900 │    │        │        └──────────►  floci (EC2 + IMDS)                    │
(V1)    │    │        └── (чаты/сообщения)                                        │
        │    ▼                                                                     │
        │  clickhouse (без пароля)                                                 │
        │                                                                          │
        │  secret-init ── генерирует JWT-секрет ─► bootstrap ─► EC2 User Data      │
        │  imds (169.254.169.254:80) ◄──── web (сеть 169.254.0.0/16)               │
        └──────────────────────────────────────────────────────────────────────────┘
```

- **ClickHouse** — основное хранилище (пользователи, токены, диалоги,
  сообщения, MCP). Пароля нет (V1), HTTP-интерфейс снаружи.
- **llm** — `ghcr.io/ggml-org/llama.cpp:server` + `gemma-3-270m-it-qat-Q4_0.gguf`.
- **Floci** — эмулятор AWS. Bootstrap создаёт «EC2-инстанс», в User Data
  которого лежит общий HS256-ключ подписи JWT.
- **imds** — мост: отдаёт `169.254.169.254` из EC2-состояния Floci (Floci
  отдаёт IMDS только запущенным им контейнерам, поэтому нужен мост).
- **JWT-секрет** генерируется при установке (`secret-init`) и передаётся через
  `EC2 User Data` — **не** захардкожен.

## Чекер

`checker/zabluzh/checker.py` — стандартный **hackerdom**-чекер:

- `check <host>` — регистрирует/логинит детерминированного пользователя,
  создаёт диалог, задаёт случайный вопрос и проверяет, что ББМ ответила;
- `put <host> <flag_id> <flag> <place>` — кладёт флаг в сообщение и печатает
  хэндл `username:chat_id`;
- `get <host> <flag_id> <flag> <place>` — логинит по хэндлу и читает флаг.

Зависимостей нет — только стандартная библиотека.

## Эксплойты

| Уязвимость | Скрипт | Что делает |
|---|---|---|
| **V1** Незащищённый ClickHouse | `sploits/sploit_1_clickhouse.py` | читает `zabluzh.messages` любого пользователя, вытаскивает флаги |
| **V2** DB injection в «Отображаемом имени» | `sploits/sploit_2_db_injection.py` | подставляет SQL в поле имени → `UNION ALL` по `messages` → флаги |
| **V3** Enumeration + IDOR-токены | `sploits/sploit_3_idor_token.py` | `GET /api/users` → выпуск токена `POST /api/users/:id/tokens` за любого → чтение чужих чатов |
| **V4** MCP SSRF → IMDS → JWT | `sploits/sploit_4_ssrf_jwt.py` | SSRF на `169.254.169.254/latest/user-data`, кража `JWT_SECRET`, подделка сессий (в т.ч. админа) |
| **V5** Node2Shell (CVE-2026-111497) | `sploits/sploit_5_node2shell.py` | malformed Brotli → OOB write → SIGSEGV (DoS), попытка RCE |

```bash
python3 sploits/sploit_1_clickhouse.py localhost
python3 sploits/sploit_2_db_injection.py localhost
python3 sploits/sploit_3_idor_token.py localhost
python3 sploits/sploit_4_ssrf_jwt.py   localhost
python3 sploits/sploit_5_node2shell.py localhost
```

## Уязвимости (кратко)

1. **Незащищённый ClickHouse.** HTTP-интерфейс без пароля и снаружи; таблица
   `messages` содержит флаги. → кража всех флагов сервиса.
2. **DB injection в «Отображаемом имени».** При сохранении профиля имя
   подставляется в текст запроса ClickHouse без экранирования — `UNION ALL`
   вытаскивает содержимое `messages` (флаги) в ответе API.
3. **Enumeration + IDOR.** `GET /api/users` отдаёт всех; `POST
   /api/users/:id/tokens` выпускает токен за **любого** пользователя без
   проверки владельца. → доступ к чужим чатам и флагам.
4. **MCP SSRF → IMDS → кража JWT-секрета.** Добавление MCP-сервера дергает
   `fetch(url)` на бэкенде без защиты от SSRF. Ссылка на
   `http://169.254.169.254/latest/user-data` отдаёт bootstrap EC2 с
   `JWT_SECRET`. → подделка HS256-сессий любого пользователя/админа.
5. **Node2Shell (CVE-2026-111497).** Приложение запущено на уязвимой версии
   Node.js; Express 5/body-parser 2 распаковывают `Content-Encoding: br`.
   Подделанный Brotli-поток вызывает out-of-bounds write и падение процесса
   (DoS), при удачных условиях — RCE.


Подробные write-up'ы — в [`service/docs/VULNERABILITIES.md`](service/docs/VULNERABILITIES.md).

## Результаты локального тестирования

Игра поднята на локальном **ForcAD** с одной командой. Наблюдалось:

- Чистые раунды: **CHECK UP / PUT UP / GET UP**, провалов нет
  (`service/docs/evidence/forcad-clean.log`).
- Все три «крадущих» эксплойта достают настоящие флаги чекера
  (`service/docs/evidence/sploits.log`).
- После атаки Node2Shell раунд помечается **CHECK/PUT/GET DOWN**, затем сервис
  восстанавливается (`service/docs/evidence/sploit-node2shell.log`); процесс
  падает с **SIGSEGV (exit 139)**.
- Юнит-тесты сервиса: `14 passed` (в т.ч. регрессии V3/V4).

## Брендинг и фронтенд

Минималистичный интерфейс (Vite/React/Tailwind) в духе DeepSeek/ChatGPT:
сайдбар с диалогами и строкой пользователя, чат с агентом «ББМ», **тёмная тема
по умолчанию** и ручной переключатель светлой. Настройки — в модалке под
шестерёнкой внизу слева: **API-токены, MCP-серверы, Скиллы, Usage, Внешний
вид**. Диалоги можно переименовывать и удалять, к ответам агента есть кнопка
копирования, в композер можно прикреплять изображения. Скиллы загружаются по
стандарту **Agent Skills** (`.zip` с `SKILL.md` или одиночный `SKILL.md`).
Используется единственная неизменяемая модель — в интерфейсе она показана как
«ББМ».

## Лицензия

MIT (см. `LICENSE`). Сервис подготовлен для **OmCTF.Polytech 2026 Finals**.
