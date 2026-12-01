# Заблужд.AI — развёртывание

Есть два способа поднять сервис: **Docker Compose** (основной, одна команда) и
**KIND** (альтернатива, Kubernetes-манифесты в `service/k8s/`).

## Требования

- Docker + `docker compose`;
- ~6 ГБ свободной RAM (ClickHouse + llama.cpp + Floci + web);
- для KIND-варианта дополнительно `kind` и `kubectl` в `PATH`;
- для чекера/жюри — `python3`, `openssl`, `curl`.

## 1. Docker Compose (одна команда)

Положите модель `gemma-3-270m-it-qat-Q4_0.gguf` (~230 МБ; подойдёт любой gguf
до ~600 МБ) в `service/llm/models/` — например, из репозитория
`lmstudio-community/gemma-3-270m-it-GGUF` на Hugging Face.

```bash
cd service
docker compose up -d
```

Это поднимает **весь сервис**: `web` (Express 5), `clickhouse` (без пароля —
так задумано, V1), `llm` (llama.cpp + gemma-3-270m), `floci` (эмулятор
EC2/IMDS), `imds`-мост, доступный по `169.254.169.254`, и `bootstrap`-шаг,
который генерирует JWT-секрет установки и кладёт его в EC2 User Data.

Точки доступа:

| Что | Адрес |
|---|---|
| web | `http://localhost:30300` |
| ClickHouse | `http://localhost:30900` (HTTP), `30901` (native) |
| IMDS изнутри сети | `http://169.254.169.254/latest/user-data` |

Проверка:

```bash
curl -s http://localhost:30300/api/healthz        # {"status":"ok",...}
curl -s http://localhost:30900/?query=SELECT%201  # 1
docker compose ps                                  # все healthy
```

Как это устроено:
- `secret-init` генерирует 32 случайных байта в общий том; web читает их из
  `JWT_SECRET_FILE`, bootstrap — из `/secrets/jwt_secret`. Секрет **не**
  захардкожен.
- `imds` подключён к отдельной link-local сети `169.254.0.0/16` со статическим
  адресом `169.254.169.254`; web находится в той же сети и через SSRF (V4)
  читает User Data.
- Floci работает **без** хост-сокета Docker: запись EC2-инстанса и User Data
  живут в памяти, реальные «EC2»-контейнеры не запускаются — `sshd` не
  поднимается, порты 2200–2299 не публикуются, у пода нет доступа к демону
  Docker.

## 2. KIND (альтернатива)

```bash
bash service/scripts/build-images.sh      # соберёт zabluzh-web/llm/imds:local
bash service/scripts/deploy.sh            # создаст кластер и всё развернёт
bash service/scripts/smoke.sh
```

`deploy.sh` создаёт KIND-кластер `zabluzh` (конфиг `service/kind/cluster.yaml`),
загружает образы, генерирует JWT-секрет в `k8s Secret`, применяет манифесты
из `service/k8s/`, маршрутизирует `169.254.169.254` на IMDS-мост
(`service/scripts/install-imds-route.sh`) и запускает bootstrap-Job.

## 3. Запуск жюри ForcAD

Нужен клон [ForcAD](https://github.com/pomo-mondreganto/ForcAD) с собранными
образами.

```bash
FORCAD_DIR=/path/to/ForcAD bash service/docs/forcad/run-game.sh
```

Скрипт копирует `checker/zabluzh`, `service/docs/forcad/config.yml` и compose-override
в клон, подставляет адрес команды и поднимает жюри. Скорборд —
`http://127.0.0.1:18080/`, учётка — в `config.yml`.

Для Compose-развёртывания адрес команды — IP контейнера `web` (или хост с
опубликованным `30300`); для KIND — IP узла кластера и NodePort `30300`.

Конфиг задачи: `checker_type: hackerdom`, `puts/gets: 1`, `places: 1`,
`checker_timeout: 40`, `round_time: 90`.

> Если жюри уже инициализировалось со старой конфигурацией (таблица `tasks` в
> Postgres), пересоздайте БД Postgres, чтобы initializer перечитал `config.yml`:
> ```bash
> docker exec <postgres> psql -U forcad -d postgres -c "DROP DATABASE forcad WITH (FORCE);"
> docker exec <postgres> psql -U forcad -d postgres -c "CREATE DATABASE forcad OWNER forcad;"
> docker restart <initializer>; docker restart <celery>
> ```

## 4. Эксплуатация (проверка уязвимостей)

```bash
python3 sploits/sploit_1_clickhouse.py localhost
python3 sploits/sploit_3_idor_token.py localhost
python3 sploits/sploit_4_ssrf_jwt.py   localhost
python3 sploits/sploit_5_node2shell.py localhost
python3 sploits/sploit_2_db_injection.py localhost
```

## 5. Остановка

```bash
cd service && docker compose down -v          # Compose (с томами)
bash service/scripts/teardown.sh --all        # KIND (удалить кластер)
```

## Многокомандный режим

В реальной игре каждая команда получает **свой** инстанс сервиса. Для Compose
это отдельный `docker compose` (или отдельный хост) на команду; для KIND —
отдельный namespace/кластер. Локальный тест использует одну команду.

## Устранение неполадок

- **web перезапускается, `could not read JWT_SECRET_FILE`** — файл секрета
  должен быть читаем пользователем `node`; `secret-init` ставит `chmod 644`.
- **web не резолвит `clickhouse`** — все сервисы должны быть в одной сети
  (`default`); не переопределяйте сети без необходимости.
- **Floci CrashLoop `quarkus.http.port`** — сервис `floci` порождает переменные
  `FLOCI_PORT`/`FLOCI_SERVICE_HOST`; в манифестах стоит
  `enableServiceLinks: false`. Не убирайте его.
- **Схема ClickHouse пропала** — данные на томе `clickhouse-data`; при
  пересоздании пода схема создаётся приложением заново.
- **`kind load` падает на multi-arch** — используйте подход из
  `service/scripts/deploy.sh` (`docker save | ctr import` без `--all-platforms`).
- **Адрес `169.254.169.254` не отвечает (KIND)** — перезапустите
  `service/scripts/install-imds-route.sh` (обновляет DNAT на актуальный IP пода
  `imds-bridge`).
- **Модель медленная** — уменьшите `--threads` в `service/llm/Dockerfile` или
  ограничьте CPU сервиса `llm`.
