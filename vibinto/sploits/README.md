# Эксплойты Vibinto

Ровно три самостоятельных эксплойта — по одному на учебную уязвимость. Все
печатают только найденные флаги по шаблону `[a-zA-Z]{31}=`, по одному на
строку. Пример рассчитан на запуск из корня репозитория; порт задаётся
`VIBINTO_PORT` (8080 по умолчанию).

Установка зависимостей (для скриптов; сервис и чекер по-прежнему без них):

```sh
python3 -m pip install -r sploits/requirements.txt
```

## 1. `wildcard.py` — wildcard-пароль, 2 флага с анкеты

Входит под существующим логином с паролем `*` и читает оба приватных поля:
`note` и `secret_bio`.

```sh
# Известный логин: два флага
VIBINTO_PORT=8080 python3 sploits/wildcard.py HOST --login 'rita$$rust_073275'

# Автопоиск логинов через публичные карточки по ID
VIBINTO_PORT=8080 python3 sploits/wildcard.py HOST --max-id 500

# Повторять сканирование (например, в течение игры)
VIBINTO_PORT=8080 python3 sploits/wildcard.py HOST --max-id 500 --watch --delay 10
```

## 2. `admin.py` — слабый админ, 1 флаг с анкеты (note)

Логинится дефолтной парой `atl$$$` / `iloveyou`, обходит всех пользователей и
печатает флаги из `note`. `secret_bio` в админский API не входит.

```sh
VIBINTO_PORT=8080 python3 sploits/admin.py HOST

# Если ADMIN_PASSWORD переопределён на стенде
VIBINTO_PORT=8080 python3 sploits/admin.py HOST --password iloveyou --watch
```

## 3. `sqli.py` — UNION SQLi, сколько получится

Создаёт обычный аккаунт (или использует `--login/--password`) и через
`/api/cards/{id}` вытаскивает все `note` + `secret_bio` одной агрегированной
строкой, либо два поля конкретной анкеты.

```sh
# Все приватные поля всех анкет
VIBINTO_PORT=8080 python3 sploits/sqli.py HOST

# Одна анкета: note + secret_bio
VIBINTO_PORT=8080 python3 sploits/sqli.py HOST --target-id 7

# Уже существующий обычный аккаунт
VIBINTO_PORT=8080 python3 sploits/sqli.py HOST --login my_login --password my_password
```

Шаблон разбора и impact по каждой уязвимости — в `WRITEUP.md`.
