#!/usr/bin/env bash
set -euo pipefail

service_dir="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)"
repo_dir="$(cd -- "$service_dir/.." && pwd)"
binary="$service_dir/dist/vibinto"

fail() { printf 'Ошибка: %s\n' "$*" >&2; exit 1; }
command -v file >/dev/null || fail 'для проверки бинарника нужна команда file'
[[ -f "$binary" && -x "$binary" ]] || fail "нет исполняемого бинарника $binary; сначала соберите его"
binary_type="$(LC_ALL=C file -b -- "$binary")"
[[ "$binary_type" == *'ELF 64-bit'* && "$binary_type" == *'x86-64'* ]] || fail "ожидался Linux x86-64 ELF, получено: $binary_type"
[[ -f "$service_dir/compose.yaml" && -f "$service_dir/Dockerfile.runtime" ]] || fail 'не найдены compose.yaml или Dockerfile.runtime'

stage="$(mktemp -d)"
trap 'rm -rf -- "$stage"' EXIT
mkdir -p "$stage/vibinto/dist"
cp -p -- "$binary" "$stage/vibinto/dist/vibinto"
cp -- "$service_dir/compose.yaml" "$stage/vibinto/compose.yaml"
cp -- "$service_dir/Dockerfile.runtime" "$stage/vibinto/Dockerfile"
chmod 755 "$stage/vibinto" "$stage/vibinto/dist" "$stage/vibinto/dist/vibinto"
chmod 644 "$stage/vibinto/compose.yaml" "$stage/vibinto/Dockerfile"

tar_options=()
if tar --version 2>/dev/null | head -n 1 | LC_ALL=C grep -q 'GNU tar'; then
    tar_options=(--sort=name --mtime=@0 --owner=0 --group=0 --numeric-owner)
fi
tar "${tar_options[@]}" -C "$stage" -cf - vibinto | gzip -n > "$stage/vibinto.tar.gz"
mv -- "$stage/vibinto.tar.gz" "$repo_dir/vibinto.tar.gz"
printf 'Архив готов: %s\n' "$repo_dir/vibinto.tar.gz"
