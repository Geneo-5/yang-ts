#!/bin/sh
# Two processes in one container (same shape as the Stage 12 interop stack):
# FreeCONF backend on 127.0.0.1:8080 + Caddy on 80 (static + proxy).
set -e
(cd /app/cmd/rc-test-server && exec ./bin >/tmp/server.log 2>&1 &)
trap 'kill $(pgrep -f rc-test-server | head -1) 2>/dev/null || true' TERM INT
caddy run --config /etc/caddy/Caddyfile
