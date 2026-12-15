#!/bin/sh
# Two processes in one container (same shape as the Stage 12 interop stack):
# Clixon backend + restconf on 127.0.0.1:8080 + Caddy on 80 (static + h2c proxy).
set -e
(clixon_backend -f /config/clixon.xml -F -l e -P /tmp/backend.pid -u /tmp/backend.sock -s init >/tmp/backend.log 2>&1 &)
(clixon_restconf -f /config/clixon.xml -l e -u /tmp/backend.sock -r >/tmp/restconf.log 2>&1 &)
trap 'kill $(cat /tmp/backend.pid 2>/dev/null) 2>/dev/null || true' TERM INT
caddy run --config /etc/caddy/Caddyfile
