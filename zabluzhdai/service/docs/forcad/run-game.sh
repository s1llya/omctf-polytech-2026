#!/usr/bin/env bash
set -euo pipefail

HELP=$(cat <<'TEXT'
Поднимает локальную игру ForcAD с чекером Заблужд.AI.

  bash service/docs/forcad/run-game.sh

Нужен клон ForcAD с собранными образами: укажите его в FORCAD_DIR.

Переменные окружения:
  FORCAD_DIR  путь к клону ForcAD (по умолчанию /tmp/opencode/dock-zero-forcad)
  TEAM_IP     адрес команды (по умолчанию — IP узла KIND в сети kind)
  CLUSTER     имя KIND-кластера (по умолчанию zabluzh)
  PROJECT     имя compose-проекта ForcAD (по умолчанию dock-zero-jury)
TEXT
)

if [ "${1:-}" = "-h" ] || [ "${1:-}" = "--help" ]; then
  echo "${HELP}"
  exit 0
fi

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../../.." && pwd)"
FORCAD_DIR="${FORCAD_DIR:-/tmp/opencode/dock-zero-forcad}"
CLUSTER="${CLUSTER:-zabluzh}"
PROJECT="${PROJECT:-dock-zero-jury}"

if [ ! -f "${FORCAD_DIR}/control.py" ]; then
  echo "клона ForcAD нет в ${FORCAD_DIR}: задайте FORCAD_DIR" >&2
  exit 1
fi

if [ -z "${TEAM_IP:-}" ]; then
  TEAM_IP="$(docker inspect -f '{{ (index .NetworkSettings.Networks "kind").IPAddress }}' "${CLUSTER}-control-plane")"
fi
echo "адрес команды: ${TEAM_IP}"

echo "==> ставлю чекер и конфиг"
mkdir -p "${FORCAD_DIR}/checkers/zabluzh"
cp -r "${ROOT}/checker/zabluzh/." "${FORCAD_DIR}/checkers/zabluzh/"
cp "${ROOT}/checker/requirements.txt" "${FORCAD_DIR}/checkers/requirements.txt"
chmod -R o+rX "${FORCAD_DIR}/checkers"
chmod o+rx "${FORCAD_DIR}/checkers/zabluzh/checker.py"

START_TIME="$(date -u -d '-1 minute' '+%Y-%m-%d %H:%M:%S')"
sed -e "s/^\(    ip:\).*/\1 ${TEAM_IP}/" \
    -e "s/^  start_time:.*/  start_time: ${START_TIME}/" \
    "${ROOT}/service/docs/forcad/config.yml" > "${FORCAD_DIR}/config.yml"
cp "${ROOT}/service/docs/forcad/docker-compose.override.yml" "${FORCAD_DIR}/zabluzh.override.yml"
cp "${ROOT}/service/docs/forcad/zabluzh-checker.env" "${FORCAD_DIR}/zabluzh-checker.env"

echo "==> запускаю ForcAD"
cd "${FORCAD_DIR}"
docker compose -p "${PROJECT}" -f docker-compose.yml -f zabluzh.override.yml up -d

echo "==> ждём инициализацию"
for _ in $(seq 1 60); do
  if docker compose -p "${PROJECT}" logs initializer 2>/dev/null | grep -qi 'tokens\|initialized\|complete'; then
    break
  fi
  sleep 2
done

echo
echo "Скорборд ForcAD: http://127.0.0.1:18080/"
echo "Учётка администратора: ${FORCAD_DIR}/config.yml"
