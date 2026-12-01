#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
export PATH="/tmp/opencode:${PATH}"
CLUSTER="${CLUSTER:-zabluzh}"
NS=zabluzh

IMAGES=(
  "zabluzh-web:local"
  "zabluzh-llm:local"
  "zabluzh-imds:local"
  "floci/floci:latest"
  "clickhouse/clickhouse-server:24.3-alpine"
  "amazon/aws-cli:latest"
  "alpine:latest"
)

echo "==> KIND cluster"
if ! kind get clusters 2>/dev/null | grep -qx "${CLUSTER}"; then
  kind create cluster --config "${ROOT}/kind/cluster.yaml"
else
  echo "cluster ${CLUSTER} already exists"
fi

echo "==> loading images into the cluster"
load_image() {
  local img="$1"
  docker save "${img}" | docker exec -i "${CLUSTER}-control-plane" \
    ctr -n k8s.io images import --digests --snapshotter=overlayfs - >/dev/null
  echo "    loaded ${img}"
}
for img in "${IMAGES[@]}"; do load_image "${img}"; done

echo "==> namespace"
kubectl apply -f "${ROOT}/k8s/00-namespace.yaml"

if ! kubectl -n "${NS}" get secret zabluzh-jwt >/dev/null 2>&1; then
  echo "==> generating per-installation JWT secret"
  SECRET="$(openssl rand -hex 32)"
  kubectl -n "${NS}" create secret generic zabluzh-jwt --from-literal=jwt-secret="${SECRET}"
fi

echo "==> applying manifests"
kubectl apply -f "${ROOT}/k8s/10-clickhouse.yaml"
kubectl apply -f "${ROOT}/k8s/20-llm.yaml"
kubectl apply -f "${ROOT}/k8s/30-floci.yaml"
kubectl apply -f "${ROOT}/k8s/31-imds-bridge.yaml"
kubectl apply -f "${ROOT}/k8s/50-web.yaml"

echo "==> waiting for rollouts (llm can take a while)"
kubectl -n "${NS}" rollout status deploy/clickhouse --timeout=180s
kubectl -n "${NS}" rollout status deploy/floci --timeout=180s || true
kubectl -n "${NS}" rollout status deploy/imds-bridge --timeout=120s || true
bash "${ROOT}/scripts/install-imds-route.sh"
kubectl -n "${NS}" rollout status deploy/llm --timeout=300s
kubectl -n "${NS}" rollout status deploy/web --timeout=180s

echo "==> bootstrap (EC2 user data carrying the JWT secret)"
kubectl -n "${NS}" delete job bootstrap --ignore-not-found
kubectl apply -f "${ROOT}/k8s/40-bootstrap-job.yaml"
kubectl apply -f "${ROOT}/k8s/41-bootstrap-cronjob.yaml"
kubectl -n "${NS}" wait --for=condition=complete job/bootstrap --timeout=240s || \
  kubectl -n "${NS}" logs job/bootstrap --tail=40

NODE_IP="$(docker inspect -f '{{ (index .NetworkSettings.Networks "kind").IPAddress }}' "${CLUSTER}-control-plane" 2>/dev/null || true)"
echo
echo "==> done"
echo "    Web (from host):        http://${NODE_IP:-<node-ip>}:30300"
echo "    ClickHouse (external):  http://${NODE_IP:-<node-ip>}:30900"
