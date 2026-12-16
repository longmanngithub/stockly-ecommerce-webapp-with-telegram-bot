#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
CERT_DIR="${ROOT_DIR}/certs"
CERT_FILE="${CERT_DIR}/localhost.crt"
KEY_FILE="${CERT_DIR}/localhost.key"

mkdir -p "${CERT_DIR}"

TMP_CONF="$(mktemp)"
trap 'rm -f "${TMP_CONF}"' EXIT

cat > "${TMP_CONF}" <<'EOF'
[req]
default_bits       = 2048
prompt             = no
default_md         = sha256
distinguished_name = dn
x509_extensions    = v3_req

[dn]
C  = KH
ST = Phnom Penh
L  = Phnom Penh
O  = Stockly Enterprise Dev
OU = Stockly Engineering
CN = localhost

[v3_req]
subjectAltName = @alt_names
keyUsage = critical, digitalSignature, keyEncipherment
extendedKeyUsage = serverAuth

[alt_names]
DNS.1 = localhost
IP.1  = 127.0.0.1
IP.2  = ::1
EOF

openssl req -x509 -nodes -days 365 -newkey rsa:2048 \
  -keyout "${KEY_FILE}" \
  -out "${CERT_FILE}" \
  -config "${TMP_CONF}" >/dev/null 2>&1

chmod 600 "${KEY_FILE}"
chmod 644 "${CERT_FILE}"

echo "Generated development TLS certificate:"
echo "  Certificate: ${CERT_FILE}"
echo "  Private Key: ${KEY_FILE}"
openssl x509 -in "${CERT_FILE}" -noout -subject -dates -ext subjectAltName
echo ""
echo "Usage:"
echo "  1) Next.js HTTPS dev server: cd web && npm run dev:https"
echo "  2) Docker Compose TLS proxy: docker compose --profile tls up -d"
echo "     Web HTTPS:    https://localhost:3443"
echo "     Orders HTTPS: https://localhost:8443/api/docs"
