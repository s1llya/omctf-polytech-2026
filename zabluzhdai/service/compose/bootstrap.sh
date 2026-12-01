#!/bin/sh
set -e

echo "[bootstrap] waiting for floci..."
until aws ec2 describe-regions >/dev/null 2>&1; do
  sleep 2
done

EXISTING="$(aws ec2 describe-instances --filters 'Name=tag:Name,Values=zabluzh-app' --query 'Reservations[].Instances[].InstanceId' --output text 2>/dev/null || true)"
if [ -n "${EXISTING}" ]; then
  echo "[bootstrap] instance already exists: ${EXISTING}"
  exit 0
fi

SECRET="$(cat /secrets/jwt_secret)"
cat > /tmp/user-data.sh <<EOF
export JWT_SECRET='${SECRET}'
export ZABLUZH_INSTANCE_ROLE='app'
echo "bootstrap complete" >> /var/log/zabluzh-bootstrap.log
EOF

echo "[bootstrap] launching EC2 instance..."
aws ec2 run-instances \
  --image-id ami-amazonlinux2 \
  --instance-type t3.nano \
  --user-data file:///tmp/user-data.sh \
  --tag-specifications 'ResourceType=instance,Tags=[{Key=Name,Value=zabluzh-app}]' \
  --output json >/dev/null

echo "[bootstrap] done"
