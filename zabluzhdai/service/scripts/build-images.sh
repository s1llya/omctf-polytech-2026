#!/usr/bin/env bash
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

MODEL="${ROOT}/llm/models/gemma-3-270m-it-qat-Q4_0.gguf"
if [ ! -f "${MODEL}" ]; then
  echo "Model not found: ${MODEL}" >&2
  echo "Place a small GGUF (<=600MB) there, e.g. gemma-3-270m-it-qat-Q4_0.gguf." >&2
  exit 1
fi

docker build -t zabluzh-web:local  -f "${ROOT}/Dockerfile" "${ROOT}"
docker build -t zabluzh-llm:local  -f "${ROOT}/llm/Dockerfile" "${ROOT}/llm"
docker build -t zabluzh-imds:local -f "${ROOT}/imds/Dockerfile" "${ROOT}/imds"
echo "built: zabluzh-web:local zabluzh-llm:local zabluzh-imds:local"
