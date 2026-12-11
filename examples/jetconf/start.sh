#!/bin/sh
# Two processes in one container (same shape as the Stage 12 interop stack):
# Jetconf on 127.0.0.1:8080 + Caddy on 80 (static site + h2c proxy).
set -e
jetconf -c /config.yaml &
JETCONF_PID=$!
trap 'kill $JETCONF_PID 2>/dev/null || true' TERM INT
caddy run --config /etc/caddy/Caddyfile
