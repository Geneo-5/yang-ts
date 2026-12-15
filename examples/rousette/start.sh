#!/bin/sh
# Two processes in one container (same shape as the other demo images):
# rousette backend on [::1]:10080 + Caddy on 80 (static + h2c proxy).
# The oven module is registered with sysrepo before rousette starts —
# modules live in shared memory, populated by `sysrepoctl -i`, not by
# scanning the repository yang dir. NACM is then applied to the running
# datastore via sysrepocfg before rousette validates the policy in its
# constructor.
#
# Policy (opinionated, two rule-lists — the anonymous one MUST stay first):
#   anonymous (yangnobody) — read-only: oven config/state, schema location,
#   oven-ready notification; wildcard deny last.
#   oven-admins (oven-admin, PAM) — read+write on /oven:oven, read on
#   oven-state and schema location, exec on all oven RPCs, oven-ready
#   notification; wildcard deny last.
set -e

# Install rousette's constructor-required modules (features attach to the
# immediately preceding --install). oven stays LAST and carries the init data.
/opt/prefix/bin/sysrepoctl \
  --install /opt/prefix/share/yang/modules/sysrepo/ietf-restconf@2017-01-26.yang \
  --install /opt/prefix/share/yang/modules/sysrepo/ietf-restconf-monitoring@2017-01-26.yang \
  --install /opt/prefix/share/yang/modules/sysrepo/ietf-yang-patch@2017-02-22.yang \
  --install /opt/prefix/share/yang/modules/sysrepo/iana-if-type@2014-05-08.yang \
  --install /opt/prefix/share/yang/modules/sysrepo/ietf-interfaces@2018-02-20.yang \
  --install /opt/prefix/share/yang/modules/sysrepo/ietf-ip@2018-02-22.yang \
  --install /opt/prefix/share/yang/modules/sysrepo/ietf-network-instance@2019-01-21.yang \
  --install /opt/prefix/share/yang/modules/sysrepo/ietf-subscribed-notifications@2019-09-09.yang --enable-feature encode-xml --enable-feature encode-json --enable-feature xpath --enable-feature subtree --enable-feature replay \
  --install /opt/prefix/share/yang/modules/sysrepo/ietf-restconf-subscribed-notifications@2019-11-17.yang \
  --install /opt/prefix/share/yang/modules/sysrepo/ietf-yang-push@2019-09-09.yang --enable-feature on-change \
  --install /opt/prefix/share/yang/modules/sysrepo/rousette@2026-08-07.yang

/opt/prefix/bin/sysrepoctl -i /etc/sysrepo/yang/oven@2018-01-19.yang -I /etc/sysrepo/data/oven-init.json

/opt/prefix/bin/sysrepocfg -f json -E /etc/sysrepo/data/nacm-init.json

# The oven plugin ( heating thread, state provider, RPC handlers,
# oven-ready notification ) runs as a sibling daemon. It subscribes to the
# "oven" module, so the oven install above must happen first. Debug mode:
# not daemonized, logs to /tmp/plugind.log.
/opt/prefix/bin/sysrepo-plugind -d >/tmp/plugind.log 2>&1 &
PLUGIND_PID=$!

/opt/prefix/bin/rousette >/tmp/rousette.log 2>&1 &
ROUSETTE_PID=$!

trap 'kill $PLUGIND_PID $ROUSETTE_PID 2>/dev/null || true' TERM INT
caddy run --config /etc/caddy/Caddyfile
