# Vibinto

Сервис знакомств для Attack–Defence CTF OmCTF.Polytech2026. Rust, axum, Tokio и PostgreSQL 16; интерфейс напоминает переписку с Telegram-ботом. HTML, CSS, JavaScript, шрифт Roboto, 20 фотографий и медианабор встроены в Linux x86-64 ELF, работающему приложению интернет не нужен.

После регистрации пользователь отдельно заполняет анкету: возраст 18–20, описание, аватар и личную заметку. В боте доступны «Поиск грязнулек», своя анкета и «Админы». Меню по трём полоскам показывает профиль и действия аккаунта; переключатель «Ночная тема» сохраняет выбор в браузере. Карточки идут от большего ID к меньшему, при наличии альтернатив чередуя встроенные фотографии, и остаются в истории; ID виден в JSON, но не печатается в карточке. Кнопка «Анкета по ID» открывает публичную карточку по введённому номеру. Действия находятся под строкой ввода. Одного сердечка достаточно для общей личной переписки. Каталог чекера содержит 20 вымышленных девушек; логин вида `nick_randomsuffix` (например, `gloomka$$404_a1b2c3`) показывается под именем при поиске по ID; в обычной ленте логин отсутствует и в карточке, и в JSON-ответах ленты и пропуска.

## Быстрый запуск

```sh
cd service
docker compose up --build -d
```

Откройте `http://localhost:8080`. Вход и регистрация находятся на отдельных страницах; после входа открываются переписки. Compose по умолчанию создаёт администратора `atl$$$` с паролем `iloveyou`. Администратору доступны список анкет и поиск по ID или точному логину. Личные заметки доступны владельцу и администратору при поиске анкеты по ID или логину; публичная карточка заметку не содержит.

Подробности запуска готового ELF, конфигурации и сохранения данных — в [DEPLOY.md](service/docs/DEPLOY.md), маршруты — в [контракте API](service/docs/CONTRACT.md).

## Комплект участника

Из корня репозитория:

```sh
bash service/scripts/make-archive.sh
```

Результат — `vibinto.tar.gz`. Внутри каталога `vibinto/` находятся готовый `dist/vibinto`, `compose.yaml` и runtime `Dockerfile`; исходники и чекер остаются в комплекте организатора. Для обновления бинарника перед упаковкой:

```sh
cd service
cargo build --release --locked
cp target/release/vibinto dist/vibinto
```

## Структура

```text
checker/
  checker.py               # чекер ForcAD (pfr)
  characters.json          # каталог персонажей
  requirements.txt         # сторонних зависимостей нет
  forcad_smoke.py          # локальный pfr-раннер
  training_smoke.py        # проверка учебных уязвимостей
  forcad-task.yml          # запись задачи для config.yml
  forcad-letter-flags.patch # формат флага [a-zA-Z]{31}=
  setup-forcad.sh          # установка чекера и патча в ForcAD
  README.md                # интеграция и учебные уязвимости
service/
  Cargo.toml
  Cargo.lock
  src/
  migrations/
  static/
  dist/vibinto          # готовый ELF
  Dockerfile           # сборка из исходников
  Dockerfile.runtime   # упаковка готового ELF
  compose.yaml
  scripts/make-archive.sh
  docs/
    CONTRACT.md
    DEPLOY.md
sploits/
  wildcard.py           # вход с "*": note + secret_bio
  admin.py              # atl$$$/iloveyou: note всех анкет
  sqli.py               # UNION: все note + secret_bio
  requirements.txt      # requests/faker для скриптов
  README.md
README.md
REPORT.md                 # отчёт по интеграции и проверкам
WRITEUP.md                # шаблон и разбор всех уязвимостей
```

## Архитектура

```text
браузер / чекер → :8080 app (Rust, axum) → db (PostgreSQL 16)
                         │                      │
                 встроенный интерфейс       том pgdata
                 и 20 WebP-портретов         анкеты, сессии, чаты
```

PostgreSQL доступен внутри сети Compose. При запуске приложение применяет миграции. Пароли хранятся как Argon2-хеши; сервер проверяет участников при чтении и отправке сообщений. Флаги находятся в личной заметке профиля и в секретном био каждой седьмой анкеты.

## Учебные уязвимости

Сервис предназначен для тренировки защиты, поэтому в нём намеренно оставлены три уязвимости:

- проверка пароля по шаблону: пароль, содержащий `*`, трактуется как glob-шаблон и сверяется с сохранённым Argon2-хешем; `*` подходит к любому существующему логину;
- UNION SQL-инъекция в `GET /api/cards/{id}`: вместо числового ID можно передать SQL-выражение и через `profiles.note`/`profiles.secret_bio` вытащить личные заметки;
- дефолтный администратор `atl$$$` / `iloveyou` в `compose.yaml`: через `/api/admin/users` и `/api/admin/users/{id}` он видит все анкеты и личные заметки. Это учебная слабость развёртывания, а не ошибка кода.

Штатные маршруты не должны отдавать заметку или секретное био — именно это проверяет чекер. Эксплуатацию всех трёх уязвимостей и обоих мест флага проверяет `checker/training_smoke.py`, примеры — в `sploits/`, разбор по шаблону — в `WRITEUP.md`.

## Флаги

Формат учебного флага: `[a-zA-Z]{31}=` — 31 буква и завершающий `=`. ForcAD 1.4.0 по умолчанию генерирует `[A-Z0-9]{31}=`; примените `checker/forcad-letter-flags.patch` (или `checker/setup-forcad.sh`) к `backend/lib/models/flag.py`.

Флаг размещается в двух местах, которые выбираются через `VULN`:

- `VULN=1` — `profiles.note` обычного профиля;
- `VULN=2` — `profiles.secret_bio` профиля с `user_id % 7 == 0`, то есть каждой седьмой анкеты. Поле видно только владельцу в `GET /api/me` (и через намеренные уязвимости), но не в публичной карточке.

В `checker/forcad-task.yml` поэтому заданы `places: 2`, `puts: 2`, `gets: 2`: ForcAD генерирует два флага за раунд, а чекер раскладывает их по выбранным местам.

## Чекер

ForcAD 1.4.0, `checker_type: pfr`; Python 3, только стандартная библиотека. Чекер работает через обычный HTTP API и использует случайный пароль для каждого аккаунта.

```text
checker/checker.py check HOST
checker/checker.py put HOST FLAG_ID FLAG VULN
checker/checker.py get HOST PRIVATE_STATE FLAG VULN
```

`put` сохраняет флаг в заметке или секретном био в зависимости от `VULN`. В stdout он печатает публичные attack_data `{"id","login"}`, в stderr — приватное JSON-состояние `{"id","login","password","place"}`. ForcAD сохраняет оба потока и передаёт stderr в `get`, который входит в новой сессии и сравнивает соответствующее поле, не меняя его. Коды завершения: 101 OK, 102 CORRUPT, 103 MUMBLE, 104 DOWN, 110 CHECKER_ERROR. Порт задаётся `VIBINTO_PORT`, по умолчанию 8080.

```sh
python3 checker/forcad_smoke.py 127.0.0.1
python3 checker/training_smoke.py 127.0.0.1
```

## Проверки

`cargo build --release --locked` в Rust 1.100.1 и полная сборка `service/Dockerfile` проходят. Обновлённый ELF скопирован в `service/dist/vibinto`; `docker compose config -q` завершается успешно.

На отдельной пустой PostgreSQL 16 сервис запущен в изолированной сети на порту 18080. `VIBINTO_PORT=18080 python3 checker/forcad_smoke.py 127.0.0.1` вернул `CHECK, PUT, GET = 101` для note и secret bio, `VIBINTO_PORT=18080 python3 checker/training_smoke.py 127.0.0.1` подтвердил wildcard-вход, 7-ю анкету, UNION-выборку `note`/`secret_bio`, дамп, чтение чужой заметки под `atl$$$`/`iloveyou` и корректный `102` при потере флага. Скрипт `make-archive.sh` собрал архив; runtime-образ из архива на порту 18081 с пустой БД также прошёл оба смоука.

Поднят реальный стек ForcAD 1.4.0 из исходников (PostgreSQL 13.4, Redis, RabbitMQ, initializer, ticker, celery, client-api, nginx). Для команды Vibinto первый раунд дал `status=101`, оба `put`/`get` — UP, оба флага с `vuln_number=2` легли в `secret_bio` профилей `user_id=7` и `user_id=14`; второй раунд дал `vuln_number=1` (note, `user_id=18`) и `vuln_number=2` (`user_id=21`). `/api/client/attack_data/` вернул public-данные, оба флага первого раунда получены через wildcard, SQLi через `id=7`/`id=14` и сдача флагов от второй команды принята (`stolen=2`, `lost=2`, изменение счёта). Патч `forcad-letter-flags.patch` проверен на копии ForcAD: `setup-forcad.sh` идемпотентен, `Flag.generate` выдаёт `[a-zA-Z]{31}=`.

Для ForcAD 1.4.0 не используйте `--fast`/`forcad_base:latest`: актуальный base содержит pydantic 2 и ломает `init_db`; проверенная конфигурация — полная сборка из `docker_config/*/Dockerfile` с закреплённым `backend/requirements.txt`. Мобильный и десктопный интерфейс, встроенные фотографии и сохранение флага после перезапуска с прежним томом проверялись ранее; текущая пересборка эти проверки не отменяет.
