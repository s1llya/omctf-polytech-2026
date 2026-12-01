#!/usr/bin/env bash
set -euo pipefail

HELP=$(cat <<'TEXT'
Пакует сервис в архив.

  bash service/scripts/make-archive.sh [опции]

Папка сервиса внутри архива называется zabluzhdai/.

В архив попадают только отслеживаемые git-файлы сервиса: всё, что исключено
через .gitignore (node_modules, dist, кеши и т.п.), в архив не попадает.
Дополнительно исключаются docs/, test/, *.md, логи, бэкапы и временные файлы.
Файл модели llm/models/*.gguf в архив включается всегда.

Опции:
  -o, --output FILE   имя архива (по умолчанию zabluzhdai.tar.gz рядом с
                      репозиторием)
      --with-checker  добавить папку checker/
      --with-sploits  добавить папку sploits/
      --include-tests добавить test/
  -h, --help          эта справка
TEXT
)

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "${ROOT}"

OUT=""
WITH_CHECKER=0
WITH_SPLOITS=0
WITH_TESTS=0

while [ $# -gt 0 ]; do
  case "$1" in
    -o|--output) OUT="${2:?укажите имя файла}"; shift 2 ;;
    --with-checker) WITH_CHECKER=1; shift ;;
    --with-sploits) WITH_SPLOITS=1; shift ;;
    --include-tests) WITH_TESTS=1; shift ;;
    -h|--help) echo "${HELP}"; exit 0 ;;
    *) echo "Неизвестная опция: $1" >&2; exit 2 ;;
  esac
done

[ -n "${OUT}" ] || OUT="${ROOT}/zabluzhdai.tar.gz"

STAGE="$(mktemp -d)"
trap 'rm -rf "${STAGE}"' EXIT
mkdir -p "${STAGE}/zabluzhdai"

is_excluded() {
  case "$1" in
    docs/*|docs) return 0 ;;
    test/*|test|tests/*|tests) [ "${WITH_TESTS}" = 1 ] || return 0 ;;
    *.md) return 0 ;;
    *.test.js|*.test.ts|*.test.tsx|*.spec.js|*.spec.ts|*.spec.tsx) return 0 ;;
    node_modules/*|node_modules) return 0 ;;
    dist/*|dist|build/*|build|coverage/*) return 0 ;;
    *.log|*.bak|*.tmp|*.swp|*.orig|*~) return 0 ;;
    *.tsbuildinfo) return 0 ;;
    .env|.env.*|*.generated.yaml|*secret*) return 0 ;;
    __pycache__/*|*.pyc|.DS_Store) return 0 ;;
    vitest.config.js|vitest.config.ts|web/vitest.config.js|web/vitest.config.ts) return 0 ;;
    scripts/make-archive.sh) return 0 ;;
  esac
  return 1
}

copy_tree() {
  local prefix="$1"
  local target="${2:-$1}"
  git ls-files -z -- "${prefix}" | while IFS= read -r -d '' file; do
    local rel="${file#"${prefix}"/}"
    is_excluded "${rel}" && continue
    mkdir -p "${STAGE}/${target}/$(dirname "${rel}")"
    cp -p "${file}" "${STAGE}/${target}/${rel}"
  done
}

echo "==> собираю сервис"
copy_tree service zabluzhdai
if [ "${WITH_CHECKER}" = 1 ]; then
  echo "==> добавляю checker"
  copy_tree checker
fi
if [ "${WITH_SPLOITS}" = 1 ]; then
  echo "==> добавляю sploits"
  copy_tree sploits
fi

echo "==> включаю модель"
shopt -s nullglob
models=("${ROOT}"/service/llm/models/*.gguf)
shopt -u nullglob
if [ ${#models[@]} -eq 0 ]; then
  echo "[!] в service/llm/models/ нет ни одного *.gguf — положите модель и повторите" >&2
  exit 1
fi
mkdir -p "${STAGE}/zabluzhdai/llm/models"
cp -p "${models[@]}" "${STAGE}/zabluzhdai/llm/models/"
echo "    ${models[0]##*/} ($(du -h "${models[0]}" | cut -f1))"

tar -czf "${OUT}" -C "${STAGE}" .

echo
echo "==> архив: ${OUT} ($(du -h "${OUT}" | cut -f1))"
echo "==> содержимое:"
tar -tzf "${OUT}" | sed 's#^\./#  #' | head -20
total="$(tar -tzf "${OUT}" | wc -l)"
[ "${total}" -gt 20 ] && echo "  ... всего файлов: ${total}"
echo
echo "Проверка:"
for pattern in docs readme node_modules; do
  count="$(tar -tzf "${OUT}" | grep -ci "${pattern}" || true)"
  printf "  %-14s %s\n" "${pattern}" "${count}"
done
printf "  %-14s %s\n" "model" "$(tar -tzf "${OUT}" | grep -c 'gguf$' || true)"
