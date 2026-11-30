# NaVaibe exploits — S4DFarm / sadfarm

Все скрипты — обычные sploits для S4DFarm:

- есть shebang и executable bit;
- первым аргументом принимают хост жертвы, можно `host:port`;
- печатают найденные флаги в stdout с `flush=True`;
- не имеют собственного цикла и не отправляют флаги сами — расписанием и
  отправкой занимается S4DFarm.

```bash
python3 -m pip install -r requirements.txt
chmod +x *.py
```

Запуск через S4DFarm:

```bash
python3 start_sploit.py /path/to/navaibe/sploits/auth_bypass.py
python3 start_sploit.py /path/to/navaibe/sploits/share_token.py
python3 start_sploit.py /path/to/navaibe/sploits/message_idor.py
python3 start_sploit.py /path/to/navaibe/sploits/ppc.py
```

Ручной запуск против одного хоста:

```bash
./auth_bypass.py 127.0.0.1:3100
./share_token.py 127.0.0.1:3100
./message_idor.py 127.0.0.1:3100
./ppc.py 127.0.0.1:3100
```

## 1. Broken auth — `auth_bypass.py`

Логин принимает любой пароль от 6 символов. Скрипт регистрирует scout,
читает `/people`, логинится под каждым ником с паролем `wrongpass123` и
читает приватные посты и сообщения. Количество страниц `/people` — константа
`PAGES` в начале файла.

## 2. Predictable share token — `share_token.py`

`share_token = MD5(post.id)`, `/share/:token` не проверяет владельца.
Скрипт перебирает ID постов от `START` до `END` (константы в начале файла).

## 3. Message IDOR — `message_idor.py`

`/messages/:id` отдаёт сообщение любому авторизованному пользователю.
Скрипт перебирает ID сообщений от `START` до `END`.

## 4. PPC — `ppc.py`

Регистрирует аккаунт, собирает уровни из `/games/minesweeper`, решает их
basic + subset-солвером и печатает призы. При проигранной сессии создаёт
новый аккаунт. Скрипт делает один проход; S4DFarm перезапускает его по
расписанию и сам отправляет найденные флаги.

## Формат флагов

```text
(?:[A-Za-z0-9_]{2,32}\{[^}\n]{1,200}\}|[A-Z0-9]{31}=)
```
