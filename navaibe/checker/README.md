# NaVaibe checker

Один чекер для одного сервиса `navaibe` в ForcAD. За раунд создаёт три флага:
приватный пост, три сообщения (одно с флагом) и приз «Сапёра».

## Режимы

```bash
NAVAIBE_MODE=auto     # по умолчанию: put чередует post -> message -> game
NAVAIBE_MODE=post     # принудительно только пост
NAVAIBE_MODE=message  # принудительно только сообщение
NAVAIBE_MODE=game     # принудительно только «Сапёр»
```

В ForcAD `NAVAIBE_MODE` не задаётся: три вызова `put` атомарно получают разные
типы через файловый lock/counter в `/tmp/navaibe_checker_modes.json`.

Порт по умолчанию — **3100**. Если передан `host:port`, используется он.

Каждая HTTP-сессия получает случайный браузерный `User-Agent` из пула
(Chrome/Firefox/Safari на Windows, macOS, Linux, iOS и Android).

## Использование

```bash
python3 checker.py check 127.0.0.1:3100
python3 checker.py put 127.0.0.1:3100 ignored 'VIBE{post}' 1
python3 checker.py get 127.0.0.1:3100 '<flag_id>' 'VIBE{post}' 1
```

`put` печатает JSON — его нужно передать в `get` как `flag_id`.

## Что делает каждый тип

### post

- регистрирует автора A;
- создаёт публичную приманку;
- создаёт приватный пост с флагом;
- `get` логинится как A и читает `/posts/:id`.

### message

- регистрирует получателя B и отправителя C;
- отправляет заявку в друзья B → C и принимает её от C (best effort);
- создаёт три сообщения: два обычных (в обе стороны) и одно с флагом;
- `get` логинится как B и читает сообщение с флагом.

### game

- регистрирует скрытого создателя `bot_*`;
- создаёт уровень «Сапёр» 24×16/60 с призом;
- `get` логинится скрытым `solver_*`, стартует свою сессию и решает уровень
  constraint-солвером (basic + subset);
- приз должен совпасть с флагом.

`bot_*` и `solver_*` исключены из `/people`, чтобы игроки не могли зайти под
ними даже на vulnerable-инстансе и сломать проверку.

## Имена пользователей

Для видимых пользователей (`post`, `msg_to`, `msg_from`) чекер выбирает
естественные имена из списков вроде `Dmitry_Kuznetsov2342`, а не шаблоны
`post_<hash>` / `msg_to_<hash>`. Имя детерминировано от хоста, раунда и роли,
поэтому повторный `put` в том же раунде использует того же пользователя.
Для ручного запуска без раунда добавляется случайный суффикс.

## Детерминированные пользователи

Если заданы:

```text
NAVAIBE_GAME_START=<ISO start_time>
NAVAIBE_ROUND_TIME=<round_time>
```

ник/пароль пользователей считаются от хоста и номера раунда. Это удобно для
повторных `put`/`get` в ForcAD.

## ForcAD

Одна задача `navaibe`:

```yaml
- checker: navaibe/checker.py
  checker_timeout: 60
  checker_type: hackerdom
  gets: 3
  name: navaibe
  places: 1
  puts: 3
```

Скопируйте `checker.py` в `checkers/navaibe/` вашего ForcAD и установите
`requirements.txt`.

## Коды возврата

| Код | Значение |
|-----|----------|
| 101 | OK |
| 102 | CORRUPT |
| 103 | MUMBLE |
| 104 | DOWN |
| 110 | CHECKER_ERROR |

## `check`

Гость не видит контент, поэтому `check` запрашивает `/login` и проверяет
наличие бренда `NaVaibe`.
