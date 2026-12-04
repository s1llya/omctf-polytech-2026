# Отчёт по Vibinto для ForcAD 1.4.0

Этот отчёт описывает доделку существующего сервиса, а не переписывание проекта:
сохранены Rust/axum/PostgreSQL, существующий интерфейс, миграции и API. Добавлены
второе место флага, интеграция чекера с ForcAD, эксплуатационные проверки,
примеры эксплойтов и документация.

## 1. Что сделано

- Добавлен `profiles.secret_bio` — приватное био, видимое только владельцу в
  `GET /api/me` и в «Моей анкете» (read-only).
- Чекер получил два места флага:
  - `VULN=1` — `profiles.note`;
  - `VULN=2` — `profiles.secret_bio` профиля с `user_id % 7 == 0`, то есть
    каждой седьмой анкеты. Чекер регистрирует аккаунты, пока не получит id,
    кратный семи; есть ограничение попыток и безопасный fallback.
- `checker/forcad-task.yml` переведён на `places: 2`, `puts: 2`, `gets: 2`,
  `checker_timeout: 40`.
- Чекер остаётся в режиме ForcAD `pfr`: stdout — публичные attack_data,
  stderr — приватное состояние `{id,login,password,place}`.
- Добавлены ровно три самостоятельных эксплойта: `sploits/wildcard.py`,
  `sploits/admin.py`, `sploits/sqli.py`; каждый печатает флаги по шаблону
  `[a-zA-Z]{31}=`.
- Оформлен `WRITEUP.md` — шаблон разбора и три заполненных кейса, включая
  дефолтного администратора `atl$$$` / `iloveyou` и чтение всех анкет/заметок
  через `/api/admin/users*`.
- Обновлены `README.md`, `service/docs/CONTRACT.md`,
  `service/docs/DEPLOY.md`, `checker/README.md`.
- Обновлён `service/dist/vibinto` (ELF пересобран из текущих исходников).

## 2. Как устроена борда ForcAD 1.4.0

### 2.1 Компоненты

```text
nginx :8080
  ├── client-api      /api/client/*       — доска, команды, attack_data
  ├── admin-api       /api/admin/*        — админка
  ├── events          /api/events, socket.io — обновления доски
  ├── http-receiver   /flags              — приём флагов от команд
  ├── monitoring      /api/metrics
  └── front/dist      — Vue-доска
ticker  → создаёт раунды, ставит задачи в celery
celery  → запускает checker.py как nobody
initializer → создаёт схему, команды, задачи, GameConfig
PostgreSQL — Teams, Tasks, Flags, StolenFlags, TeamTasks, TeamTasksLog
Redis — кеш состояния, attack_data, потоки TeamTasks
RabbitMQ — брокер celery
```

### 2.2 Состояния сервиса

ForcAD принимает ровно коды `checker.py`:

| Код | Состояние | Смысл на доске |
| --- | --- | --- |
| 101 | UP | сервис работает, действие успешно |
| 102 | CORRUPT | флаг не найден/изменён |
| 103 | MUMBLE | сервис отвечает, но контракт нарушен |
| 104 | DOWN | сервис недоступен |
| 110 | CHECK_FAILED | ошибка чекера/исключение |

До первого действия у `TeamTasks.status = -1` — OFFLINE. На доске статусы
окрашиваются в `UP`, `CORRUPT`, `MUMBLE`, `DOWN`, `CHECK_FAILED`; сообщение
`public_message` показывается во всплывающей подсказке.

### 2.3 pfr-контракт

Для `checker_type: pfr`:

- stdout `put` → `public_flag_data`, отображается в
  `/api/client/attack_data/`;
- stderr `put` → `private_flag_data`, сохраняется в `Flags` и передаётся в
  `get` как `FLAG_ID`;
- `get` получает этот state и сверяет флаг;
- `put` вызывается с `VULN` из `[1..places]`;
- флаг считается поставленным только при `101` от `put`;
- `get` может проверять случайный флаг из последних `flag_lifetime` раундов.

### 2.4 Раунды, очки и SLA

Каждый раунд ticker запускает для каждой пары «команда × сервис»:

```text
check → (noop, puts, gets) → result_handler
```

`TeamTasks` хранит `status`, `stolen`, `lost`, `score`, `checks`,
`checks_passed`. SLA = `checks_passed / checks`. Очки меняются функцией
`recalculate_rating` при приёме чужого флага; итоговый счёт команды —
сумма `score * SLA` по сервисам. Поэтому чекер не должен писать в stdout
диагностику и не должен сам менять флаги.

## 3. Интеграция Vibinto

### 3.1 Конфигурация задачи

```yaml
tasks:
  - name: vibinto
    checker: vibinto/checker.py
    checker_timeout: 40
    checker_type: pfr
    places: 2
    puts: 2
    gets: 2
```

`setup-forcad.sh` применяет `forcad-letter-flags.patch` к генератору флагов
ForcAD и копирует `checker.py` + `characters.json` в `checkers/vibinto/`.
Флаги после патча имеют вид `[a-zA-Z]{31}=`.

### 3.2 Проверяемые места

| `VULN` | Поле | Кто видит | Как атаковать |
| --- | --- | --- | --- |
| 1 | `profiles.note` | владелец, админ | wildcard-вход или SQLi |
| 2 | `profiles.secret_bio` | только владелец | wildcard-вход или SQLi |

Целевой профиль для `VULN=2` выбирается по `user_id % 7 == 0`. Поле
`secret_bio` не входит в `PublicCard`, ленту, `AdminUser` и админский
`AdminProfile`.

## 4. Проверка запуска

### 4.1 Protocol-level

Проверено локально на отдельном PostgreSQL 16 (порт 18080):

- `checker/forcad_smoke.py` — `check`, `put`/`get` для обоих мест, формат
  флагов, pfr stdout/stderr;
- `checker/training_smoke.py` — wildcard, оба места, 7-я анкета, UNION
  `note`/`secret_bio`, агрегированный дамп, чтение чужой заметки под
  `atl$$$`/`iloveyou`, `102` при изменении флага и сохранение `secret_bio`
  при сохранении анкеты старым клиентом без поля;
- `cargo test --locked` — unit-тест wildcard-матчера;
- `admin.py` на изолированном сервисе: вход `atl$$$`/`iloveyou` и чтение
  заметок всех заполненных анкет;
- три эксплойта на тестовом стенде: `wildcard.py` вернул 2 флага с одной
  анкеты (`note` + `secret_bio`), `admin.py` — флаги из `note`, `sqli.py` —
  все `note`/`secret_bio` (и 2 поля с `--target-id`);
- runtime-образ из участнического архива на порту 18081 — оба smoke-теста.

### 4.2 Реальный стек ForcAD

Стенд поднят из исходников ForcAD 1.4.0 (без `--fast`): PostgreSQL 13.4,
Redis 6.2.5, RabbitMQ 3.9.7, initializer, ticker, celery worker (concurrency 1),
client-api, http-receiver и nginx. Отдельно запущен сервис Vibinto с
PostgreSQL 16 и командой `vibinto-team1`. Вторая команда `Attack Token Team`
имеет недоступный IP и нужна только для кражи/сдачи флага.

Результаты:

- initializer создал схему, команды, задачу и `GameConfig`; токены команд
  выданы, nginx отдал доску (`/`), `/api/client/health/` вернул `{"status":"ok"}`;
- ticker стартовал игру, первый раунд начался в `14:19:25 UTC`;
- team 1: `check` UP, оба `put` UP, `get` UP; `TeamTasks.status=101`,
  `checks_passed=checks`;
- team 2: `status=104` (DOWN), как и ожидалось для недоступного IP;
- первый раунд: два флага с `vuln_number=2`, `user_id=7` и `user_id=14`,
  оба в `profiles.secret_bio`; второй раунд дал `vuln_number=1` (`user_id=18`,
  `note`) и `vuln_number=2` (`user_id=21`, `secret_bio`), то есть оба места
  реально используются;
- `/api/client/attack_data/` вернул pfr-данные
  `{"id":...,"login":"..."}` для обоих флагов;
- оба флага первого раунда были получены через wildcard-вход под
  `varia$$vhs_1fb860` и `faya$$night_fc023a`; SQLi через `id=7` и `id=14`
  вернула те же значения; публичные карточки флагов не содержали;
- сдача флагов от team 2 через `PUT /flags/` принята:
  `Flag accepted! Earned ...`; `TeamTasks` team 2 получил `stolen=2`,
  team 1 — `lost=2`, счёт изменился с 2500 на 2653.7738 / 2346.2262;
- повторная сдача в ту же секунду получила `429` от nginx — это штатный
  `limit_req` для `/flags`, а не ошибка чекера;
- тайминги checker-действий: `check` ≈0.34 с, `put` ≈0.24–0.40 с,
  `get` ≈0.09 с, то есть 7 регистраций для secret bio укладываются в
  40-секундный `checker_timeout` с большим запасом.

Отдельно проверено, что `forcad_base:latest` (Python 3.11 + pydantic 2)
несовместим с ForcAD 1.4.0: initializer падает на `start_time`. Полная сборка
из `docker_config/*/Dockerfile` с `backend/requirements.txt` (pydantic 1.9)
работает. Это отражено в `DEPLOY.md` и `checker/README.md`.

## 5. Уязвимости и эксплойты

### 5.1 Wildcard-пароль

`service/src/auth.rs`: пароль с `*` трактуется как glob и сверяется с
Argon2-хешем. `*` подходит к любому существующему логину.

```sh
python3 sploits/wildcard.py HOST --login LOGIN
python3 sploits/wildcard.py HOST --max-id 500
```

### 5.2 UNION SQLi

`service/src/dating.rs`: `GET /api/cards/{id}` подставляет строку в SQL.
Шесть колонок совпадают с `PublicCard`; `note` или `secret_bio` можно вернуть
в `description`.

```sh
python3 sploits/sqli.py HOST --target-id TARGET_ID
python3 sploits/sqli.py HOST
```

### 5.3 Секретное био

Флаг в `profiles.secret_bio` доступен через `GET /api/me` после входа под
целевым пользователем. Wildcard-вход делает это тривиальным; SQLi даёт
альтернативный путь.

### 5.4 Слабый пароль администратора

В `compose.yaml` без `ADMIN_PASSWORD` включается учебный администратор
`atl$$$` / `iloveyou`. Он видит все анкеты и `note` через
`/api/admin/users?after=` и `/api/admin/users/{id}`; `secret_bio` в админский
ответ не входит.

```sh
python3 sploits/admin.py HOST
```

Это слабость развёртывания: для реального соревнования нужен сильный
`ADMIN_PASSWORD` (или отключённый админ), ограничение `/api/admin/*` по сети,
rate limit и аудит. Подробный шаблон — в `WRITEUP.md`.

## 6. Надёжность

- Все проверки используют таймауты; сетевые ошибки → `DOWN`, неверный JSON →
  `MUMBLE`, отсутствие флага → `CORRUPT`.
- `put` не меняет существующие флаги; `get` только читает.
- `secret_bio`-аккаунты создаются до ближайшего `id % 7 == 0`; лимит 14
  попыток и fallback не теряют флаг при гонке.
- `secret_bio` не стирается, если старый клиент сохраняет анкету без этого
  поля; явная пустая строка по-прежнему очищает поле.
- Чекер не зависит от администратора и от того, открыты ли учебные
  уязвимости: `check` проверяет штатный сценарий. Слабый admin-пароль —
  отдельная учебная слабость развёртывания, не влияющая на `check/put/get`.
- Для ForcAD нужен `checker_timeout` больше времени создания 7 аккаунтов;
  в конфиге стоит 40 секунд. На реальном стенде `put` secret bio занял
  ≈0.4 с; запас большой. Рекомендуемый `round_time` — не меньше 160
  секунд (4 × timeout), иначе раунды могут накладываться.
- Не используйте `forcad_base:latest`/`--fast` для ForcAD 1.4.0: актуальный
  base содержит pydantic 2 и ломает инициализацию. Проверенная конфигурация —
  полная сборка с закреплёнными зависимостями.

## 7. Файлы

- `service/src/auth.rs` — `secret_bio` в профиле, wildcard-проверка;
- `service/src/dating.rs` — намеренная SQLi в карточке;
- `service/migrations/0006_secret_bio.sql` — новое поле;
- `service/static/app.js` — read-only секретное био;
- `checker/checker.py` — два места флага, pfr;
- `checker/forcad-task.yml` — `places/puts/gets`;
- `checker/forcad-letter-flags.patch` — формат флагов;
- `checker/setup-forcad.sh` — установка;
- `sploits/wildcard.py` — wildcard: note + secret_bio;
- `sploits/admin.py` — слабый админ: note;
- `sploits/sqli.py` — UNION: все note + secret_bio;
- `sploits/requirements.txt` — requests/faker для скриптов;
- `WRITEUP.md` — шаблон и разбор всех уязвимостей;
- `service/dist/vibinto` — пересобранный ELF.
