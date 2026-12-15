#!/usr/bin/env bash
# Test-only PKI for the Stage 12 interop suite. NEVER real material: every
# key is generated locally into certs/out/ (gitignored) and exists only to
# answer discovery/CRUD requests against throwaway containers. Re-run to
# rotate. Requires openssl (3.x) and bash.
set -euo pipefail

OUT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/out"
mkdir -p "$OUT"
DAYS=3650

# CA
openssl req -x509 -newkey rsa:2048 -nodes -keyout "$OUT/ca.key" -out "$OUT/ca.pem" \
  -days "$DAYS" -subj "/CN=yang-ts interop test CA" -sha256 2>/dev/null

# Server certificate (SAN covers loopback + compose service names)
cat > "$OUT/server.cnf" <<'CNF'
[ req ]
distinguished_name = dn
req_extensions = ext
[ dn ]
CN = interop-server
[ ext ]
subjectAltName = @san
basicConstraints = CA:FALSE
keyUsage = digitalSignature, keyEncipherment
extendedKeyUsage = serverAuth
[ san ]
DNS.1 = localhost
DNS.2 = jetconf
DNS.3 = clixon
DNS.4 = freeconf
DNS.5 = rousette
DNS.6 = proxy
IP.1 = 127.0.0.1
CNF
openssl req -newkey rsa:2048 -nodes -keyout "$OUT/server.key" -out "$OUT/server.csr" \
  -subj "/CN=interop-server" -config "$OUT/server.cnf" 2>/dev/null
openssl x509 -req -in "$OUT/server.csr" -CA "$OUT/ca.pem" -CAkey "$OUT/ca.key" \
  -CAcreateserial -out "$OUT/server.pem" -days "$DAYS" \
  -extfile "$OUT/server.cnf" -extensions ext 2>/dev/null

# Client certificate (mTLS)
cat > "$OUT/client.cnf" <<'CNF'
[ req ]
distinguished_name = dn
req_extensions = ext
[ dn ]
CN = interop-client
[ ext ]
basicConstraints = CA:FALSE
keyUsage = digitalSignature
extendedKeyUsage = clientAuth
CNF
openssl req -newkey rsa:2048 -nodes -keyout "$OUT/client.key" -out "$OUT/client.csr" \
  -subj "/CN=interop-client" -config "$OUT/client.cnf" 2>/dev/null
openssl x509 -req -in "$OUT/client.csr" -CA "$OUT/ca.pem" -CAkey "$OUT/ca.key" \
  -CAcreateserial -out "$OUT/client.pem" -days "$DAYS" \
  -extfile "$OUT/client.cnf" -extensions ext 2>/dev/null

rm -f "$OUT/server.csr" "$OUT/client.csr" "$OUT/server.cnf" "$OUT/client.cnf" "$OUT/ca.srl"
chmod 600 "$OUT/ca.key" "$OUT/server.key" "$OUT/client.key"
echo "test PKI written to $OUT (ca.pem, server.pem/.key, client.pem/.key)"
