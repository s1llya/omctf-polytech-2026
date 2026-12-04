#!/usr/bin/env bash
# Install the Vibinto checker into a ForcAD 1.4.0 checkout and patch flag
# generation to the training format [a-zA-Z]{31}=.
set -euo pipefail

here="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
forcad="${1:-}"
if [[ -z "$forcad" ]]; then
    printf 'Использование: %s /path/to/ForcAD-1.4.0\n' "$0" >&2
    exit 2
fi
forcad="$(cd -- "$forcad" && pwd)"
flag_model="$forcad/backend/lib/models/flag.py"
task_dir="$forcad/checkers/vibinto"

[[ -f "$flag_model" ]] || {
    printf 'Ошибка: не найден %s; это не корень ForcAD 1.4.0?\n' "$flag_model" >&2
    exit 1
}
[[ -f "$here/checker.py" && -f "$here/characters.json" ]] || {
    printf 'Ошибка: рядом со скриптом нет checker.py/characters.json\n' >&2
    exit 1
}

if grep -q '^ALPHABET = string.ascii_letters$' "$flag_model"; then
    printf 'Патч формата флагов уже применён: %s\n' "$flag_model"
else
    patch -d "$forcad" -p1 --forward < "$here/forcad-letter-flags.patch"
fi

install -d -m 755 "$task_dir"
install -m 755 "$here/checker.py" "$task_dir/checker.py"
install -m 644 "$here/characters.json" "$task_dir/characters.json"

printf '\nЧекер установлен: %s\n' "$task_dir"
printf 'Добавьте задачу из forcad-task.yml в config.yml ForcAD:\n\n'
cat <<'YAML'
tasks:
  - name: vibinto
    checker: vibinto/checker.py
    checker_timeout: 40
    checker_type: pfr
    places: 2
    puts: 2
    gets: 2
YAML
printf '\nПроверьте формат флага после следующего PUT: [a-zA-Z]{31}=\n'
