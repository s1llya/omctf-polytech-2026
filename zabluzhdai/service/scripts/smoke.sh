#!/usr/bin/env bash
set -euo pipefail
export PATH="/tmp/opencode:${PATH}"
CLUSTER="${CLUSTER:-zabluzh}"
NODE_IP="$(docker inspect -f '{{ (index .NetworkSettings.Networks "kind").IPAddress }}' "${CLUSTER}-control-plane")"
BASE="http://${NODE_IP}:30300"
echo "web @ ${BASE}"

echo "== healthz =="
curl -s "${BASE}/api/healthz"; echo

echo "== register/login =="
curl -s -X POST "${BASE}/api/auth/register" -H 'content-type: application/json' \
  -d '{"username":"smoke","password":"password123"}'; echo
TOKEN="$(curl -s -X POST "${BASE}/api/auth/login" -H 'content-type: application/json' \
  -d '{"username":"smoke","password":"password123"}' | python3 -c 'import sys,json;print(json.load(sys.stdin)["token"])')"
echo "token: ${TOKEN:0:24}..."

echo "== create chat =="
CHAT="$(curl -s -X POST "${BASE}/api/chats" -H "authorization: Bearer ${TOKEN}" -H 'content-type: application/json' -d '{}' | python3 -c 'import sys,json;print(json.load(sys.stdin)["chat"]["id"])')"
echo "chat: ${CHAT}"

echo "== ask ББМ =="
curl -s -X POST "${BASE}/api/chats/${CHAT}/messages" -H "authorization: Bearer ${TOKEN}" \
  -H 'content-type: application/json' -d '{"content":"Что такое флаг?"}' | head -c 400; echo

echo "== clickhouse reachable (V1) =="
curl -s "http://${NODE_IP}:30900/?query=SELECT%201" ; echo
