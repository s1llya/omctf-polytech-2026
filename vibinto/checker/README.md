# Чекер Vibinto и подключение к ForcAD

Каталог организатора. В комплект участника (`vibinto.tar.gz`) чекер, этот файл,
`sploits/` и отчёт не входят.

## Как ForcAD запускает чекер

ForcAD 1.4.0 вызывает исполняемый файл чекера отдельным процессом на каждое
действие:

```text
checker.py check HOST
checker.py put HOST FLAG_ID FLAG VULN
checker.py get HOST FLAG_ID FLAG VULN
```

Допустимые коды возврата: `101` UP, `102` CORRUPT, `103` MUMBLE, `104` DOWN,
`110` CHECK_FAILED. На борде ForcAD эти коды отображаются цветами
`UP/CORRUPT/MUMBLE/DOWN/CHECK FAILED`; `status=-1` до первого действия — OFFLINE.
`CHECK_FAILED` и `MUMBLE`/`DOWN` уменьшают SLA, `CORRUPT` сигнализирует о
потере/изменении флага.

Для `checker_type: pfr` ForcAD:

- берёт **stdout** `put` как `public_flag_data` и показывает его участникам в
  `/api/client/attack_data/`;
- берёт **stderr** `put` как `private_flag_data` и передаёт его в `get`;
- сохраняет флаг в таблице `Flags`, а результат каждого действия — в
  `TeamTasks`/`TeamTasksLog`;
- считает SLA как `checks_passed/checks`, а очки — по stolen/lost и рейтингу
  `recalculate_rating`.

Поэтому `put` не должен печатать в stdout ничего, кроме публичного JSON, а в
stderr — ничего, кроме приватного состояния. Диагностику чекер пишет только в
stderr при ошибке.

## Режим чекера

- `put HOST FLAG_ID FLAG VULN` выбирает место по `VULN`:
  - `VULN=1` — `profiles.note` обычного профиля;
  - `VULN=2` — `profiles.secret_bio` профиля с `user_id % 7 == 0` (каждая
    седьмая анкета). Чекер регистрирует аккаунты, пока не получит id, кратный
    семи; лимит 14 попыток и безопасный fallback не теряют флаг при гонке.
  - stdout — `{"id":...,"login":"..."}`; stderr —
    `{"id":...,"login":"...","password":"...","place":"note|secret_bio"}`.
- `get HOST STATE FLAG VULN` входит с паролем из `STATE` и сравнивает поле
  `place` с `FLAG`, не изменяя его.
- `check HOST` проверяет регистрацию, вход/выход, публичные карточки, ленту,
  сердечки и переписку. Он не требует, чтобы учебные уязвимости оставались
  открытыми.

Порт задаётся `VIBINTO_PORT` (по умолчанию `8080`). Сторонних Python-пакетов
нет.

## Формат флага

Нужен флаг `[a-zA-Z]{31}=`: 31 буква и завершающий `=` (первая буква —
первая буква имени сервиса, дальше 30 случайных букв). ForcAD 1.4.0 по
умолчанию использует `[A-Z0-9]{31}=`, поэтому в его генератор вносится патч:

```sh
cd /path/to/ForcAD-1.4.0
patch -p1 < /path/to/vibe_ludka/checker/forcad-letter-flags.patch
```

Патч меняет только `ALPHABET` в `backend/lib/models/flag.py` на
`string.ascii_letters`. Готовая команда, которая заодно копирует чекер:

```sh
cd /path/to/vibe_ludka
bash checker/setup-forcad.sh /path/to/ForcAD-1.4.0
```

После этого в `config.yml` ForcAD добавьте задачу из `forcad-task.yml` или
эквивалентную:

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

`places: 2` включает два места флага. ForcAD выбирает `VULN` для каждого
`put` случайно, поэтому в конкретном раунде оба флага могут оказаться в одном
месте; за несколько раундов используются оба. `puts: 2` даёт два флага за
раунд, `gets: 2` проверяет два флага из последних раундов согласно
`flag_lifetime`. `setup-forcad.sh` копирует `checker.py` и `characters.json` в
`ForcAD-1.4.0/checkers/vibinto/`.

Для ForcAD 1.4.0 не используйте `--fast` с `forcad_base:latest`: текущий
`latest` содержит pydantic 2 и ломает `init_db` (`start_time`). Собирайте
сервисы из исходных Dockerfile с закреплённым `backend/requirements.txt`
(pydantic 1.9) или закрепите совместимый digest базового образа.

## Учебные уязвимости

Обе уязвимости намеренные; `training_smoke.py` проверяет их наличие, а
`check` — штатную работу сервиса.

1. **Вход по шаблону пароля.** Пароль, содержащий `*`, трактуется как
   glob-шаблон и сверяется с сохранённым Argon2-хешем. Пароль `*` подходит к
   любому существующему логину. Достаточно знать логин из attack_data.

   ```sh
   VIBINTO_PORT=8080 python3 sploits/wildcard.py 127.0.0.1 --login 'gloomka$$404_a1b2c3'
   ```

   Защита: убрать ветку с `wildcard_match` и проверять пароль только через
   Argon2, не принимая `*` как специальный символ.

2. **UNION SQL-инъекция в поиске по ID.** `GET /api/cards/{id}` подставляет
   `id` в шестиколоночный `SELECT`. Через `p.note`/`p.secret_bio` в поле
   `description` вытаскиваются личные поля. Нужна любая валидная сессия.

   ```sh
   VIBINTO_PORT=8080 python3 sploits/sqli.py 127.0.0.1 --target-id 42
   VIBINTO_PORT=8080 python3 sploits/sqli.py 127.0.0.1
   ```

   Защита: не интерполировать ID в SQL; принимать только `i64`
   (`Path<i64>`) и использовать параметризованный запрос `CARD_SQL`.

3. **Дефолтный администратор.** В `compose.yaml` при отсутствии
   `ADMIN_PASSWORD` включается `atl$$$` с паролем `iloveyou`. Через
   `/api/admin/users` и `/api/admin/users/{id}` он читает все анкеты и `note`.

   ```sh
   VIBINTO_PORT=8080 python3 sploits/admin.py 127.0.0.1
   ```

   Защита: сильный `ADMIN_PASSWORD`, запрет дефолта, ротация, ограничение
   `/api/admin/*` по сети, rate limit и аудит чтения заметок.

Секретное био доступно только владельцу в `GET /api/me`; в публичных карточках,
ленте и админском списке его нет. Вход под атакуемым пользователем (wildcard)
или UNION-инъекция обходят это ограничение — это и есть учебная цель.

Подробный шаблон описания и impact по каждой уязвимости — в `WRITEUP.md` в
корне репозитория. Дефолтный admin — `atl$$$` / `iloveyou` (см. `compose.yaml`).

## Локальная проверка

Сначала поднимите сервис (например, на порту 18080) и выполните из корня
репозитория:

```sh
VIBINTO_PORT=18080 python3 checker/forcad_smoke.py 127.0.0.1
VIBINTO_PORT=18080 python3 checker/training_smoke.py 127.0.0.1
```

`forcad_smoke.py` проверяет CLI-контракт ForcAD, pfr-потоки, оба места флага и
успешный `check`/`put`/`get`. `training_smoke.py` дополнительно проверяет
wildcard-вход, размещение второго флага на 7-й анкете, UNION-выборку
`note`/`secret_bio`, агрегированный дамп, чтение чужой заметки под
`atl$$$`/`iloveyou` и то, что `get` сообщает `102`, если флаг изменён.
