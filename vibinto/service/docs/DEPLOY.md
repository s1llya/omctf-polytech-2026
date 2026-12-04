# Развёртывание Vibinto

Команды ниже выполняются из корня репозитория, если не указано иное.

## Сборка и запуск организатором

```sh
cd service
docker compose up --build -d
docker compose ps
```

Приложение слушает `http://localhost:8080`. Сначала Compose ждёт готовности PostgreSQL 16, затем приложение применяет миграции из `migrations/`. Имя проекта `vibe_ludka` задано явно: перенос Compose в `service/` сохраняет прежнее имя постоянного тома `vibe_ludka_pgdata`.

```sh
cd service
docker compose restart
```

Перезапуск сохраняет анкеты, заметки, аватары и переписки. `docker compose down -v` удаляет том с данными.

## Готовый бинарник

`service/dist/vibinto` — Linux x86-64 ELF с glibc. Все встроенные ресурсы уже находятся в бинарнике. Нужны доступный PostgreSQL и runtime-библиотеки, предоставляемые Debian Bookworm (`libssl3`, glibc).

```sh
DATABASE_URL='postgres://vibinto:password@127.0.0.1:5432/vibinto' \
PORT=8080 ADMIN_PASSWORD='iloveyou' ./service/dist/vibinto
```

`DATABASE_URL` обязателен, `PORT` по умолчанию 8080. За HTTPS-прокси задайте `COOKIE_SECURE=1`. В Compose `ADMIN_PASSWORD` задан как `${ADMIN_PASSWORD-iloveyou}`: отсутствующее значение включает администратора `atl$$$` с паролем `iloveyou`, а явно пустое отключает роль администратора:

```sh
cd service
ADMIN_PASSWORD='' docker compose up -d
```

Вне Compose отсутствие или пустое значение `ADMIN_PASSWORD` отключает администратора. При поиске анкеты по ID или логину администратор видит личную заметку через защищённый маршрут /api/admin/users/{id}. **Учебная слабость:** дефолт `atl$$$`/`iloveyou` намеренно оставлен; под ним через `/api/admin/users` и `/api/admin/users/{id}` читаются все анкеты и заметки. Для реального соревнования задайте длинный случайный `ADMIN_PASSWORD` или отключите администратора. Штатно публичные карточки заметку не содержат; хеши паролей не выдаются. Сессии используют cookie `HttpOnly`, пароли хешируются Argon2. Намеренные учебные исключения из этих правил описаны в корневом README.

## Архив участника

```sh
bash service/scripts/make-archive.sh
tar -xzf vibinto.tar.gz
cd vibinto
docker compose up --build -d
```

Архив содержит каталог `vibinto/` с `dist/vibinto`, `compose.yaml` и runtime `Dockerfile`. Этот Dockerfile упаковывает готовый ELF; исходный `service/Dockerfile` собирает Rust-приложение с зафиксированным `Cargo.lock`. Для первоначальной сборки образов нужны базовые образы и пакеты; запущенному сервису интернет не требуется.

## Подключение к ForcAD

Используется ForcAD 1.4.0 с типом чекера `pfr` (public flag data): `put` печатает публичные attack_data в stdout, а приватное состояние — в stderr; ForcAD передаёт stderr в `get`. Скопируйте содержимое `checker/` в `vibinto/` каталога чекеров ForcAD. Пример записи задачи — `checker/forcad-task.yml`:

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

ForcAD по умолчанию генерирует флаги `[A-Z0-9]{31}=`. Для требуемого формата `[a-zA-Z]{31}=` примените патч `checker/forcad-letter-flags.patch` к `backend/lib/models/flag.py` или выполните из корня репозитория:

```sh
bash checker/setup-forcad.sh /path/to/ForcAD-1.4.0
```

Скрипт применяет патч алфавита и копирует `checker.py` с `characters.json` в `checkers/vibinto/`.

**Важно для ForcAD 1.4.0:** не используйте `docker-compose-fast.yml` с `forcad_base:latest` — актуальный `latest` содержит pydantic 2 и несовместим с ForcAD 1.4.0 (падение `init_db` на `start_time`). Собирайте сервисы из `docker_config/services/Dockerfile`/`celery/Dockerfile` с закреплённым `backend/requirements.txt` (pydantic 1.9) или закрепите совместимый digest базового образа. Проверенный путь — полная сборка без `--fast`. Чекеру нужен Python 3 без сторонних пакетов. Порт сервиса задаётся переменной `VIBINTO_PORT` (8080 по умолчанию). Приватное состояние `put` не редактируется; при `VULN=1` флаг лежит в `profiles.note`, при `VULN=2` — в `profiles.secret_bio` седьмой анкеты (`user_id % 7 == 0`). `get` сравнивает поле, указанное в состоянии, не меняя его.

Локальный прогон из корня репозитория:

```sh
python3 checker/forcad_smoke.py 127.0.0.1
python3 checker/training_smoke.py 127.0.0.1
```

## Секретное био

Миграция `0006_secret_bio.sql` добавляет в `profiles` поле `secret_bio` (до 4096 символов, по умолчанию пустое). Оно возвращается только владельцу в `GET /api/me`, отображается в «Моей анкете» только для чтения и не попадает в публичные карточки, ленту и админский список. Чекер использует его как второе место флага для `VULN=2`; целевой профиль имеет `user_id % 7 == 0`.

## Обновление возраста

Миграция `0005_profile_age_range.sql` сохраняет возраста 18–20, остальные переводит в диапазон по формуле `18 + ((age - 18) % 3)`. Заметки и переписки не меняются. До применения сохраните резервную копию, если нужны прежние возраста. Откат ограничения возвращает `CHECK (age BETWEEN 18 AND 120)`; точные прежние значения восстанавливаются из резервной копии.

Пересобраны Rust-пакет и полный `service/Dockerfile`; обновлённый ELF лежит в `service/dist/vibinto`. Проверены создание и распаковка архива, сборка runtime-образа из архива, запуск с пустой PostgreSQL на портах 18080 и 18081, `forcad_smoke.py` и `training_smoke.py` для pfr, а также получение флага после перезапуска стека с сохранённым томом.

Дополнительно поднят реальный стек ForcAD 1.4.0 из исходников и проверен полный цикл: initializer, ticker, celery, доска, `attack_data`, `check/put/get`, оба места флага, wildcard- и UNION-эксплуатация, приём флагов через `/flags` и изменение счёта. Для команды Vibinto первый раунд завершился `status=101`, флаги легли в `secret_bio` профилей `user_id=7` и `14`; во втором раунде использованы `note` (`user_id=18`) и `secret_bio` (`user_id=21`). Не используйте `forcad_base:latest`/`--fast`: актуальный base с pydantic 2 несовместим с ForcAD 1.4.0.
