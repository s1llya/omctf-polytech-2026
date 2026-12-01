#!/usr/bin/env bash
set -euo pipefail
export PATH="/tmp/opencode:${PATH}"
CLUSTER="${CLUSTER:-zabluzh}"
NS=zabluzh

POD_IP="$(kubectl -n "${NS}" get pod -l app=imds-bridge -o jsonpath='{.items[0].status.podIP}')"
if [ -z "${POD_IP}" ]; then
  echo "imds-bridge pod has no IP yet" >&2
  exit 1
fi
echo "routing 169.254.169.254:80 -> ${POD_IP}:8080 on ${CLUSTER}-control-plane"

docker exec -i -e IMDS_POD_IP="${POD_IP}" "${CLUSTER}-control-plane" sh -s <<'EOF'
for chain in PREROUTING OUTPUT; do
  iptables -t nat -S "$chain" | grep '169.254.169.254' | sed "s/^-A /-D /" | \
    while IFS= read -r rule; do iptables -t nat $rule 2>/dev/null || true; done
  iptables -t nat -A "$chain" -d 169.254.169.254 -p tcp --dport 80 -j DNAT --to-destination "${IMDS_POD_IP}:8080"
done
iptables -t nat -S PREROUTING | grep 169.254.169.254 || true
EOF
