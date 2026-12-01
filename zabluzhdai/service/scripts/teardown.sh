#!/usr/bin/env bash
set -euo pipefail
CLUSTER="${CLUSTER:-zabluzh}"
if [ "${1:-}" = "--all" ]; then
  kind delete cluster --name "${CLUSTER}"
else
  kubectl delete namespace zabluzh --ignore-not-found
fi
