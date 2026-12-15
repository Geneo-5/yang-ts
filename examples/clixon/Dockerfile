# Clixon demo image — clicon/clixon 7.9.0 + Caddy.
# Plain HTTP transport (a browser cannot do mTLS); the demo site is built
# OUTSIDE docker by `node scripts/build-demo-site.mjs clixon` and copied in.
FROM debian:bookworm-slim

# Clixon 7.9.0-1 (clicon/clixon release 7.9.0, 2026-09-25) + matching libcligen
RUN apt-get update \
    && apt-get install -y --no-install-recommends libnghttp2-14 libssl3 curl ca-certificates \
    && rm -rf /var/lib/apt/lists/*
RUN curl -fsSL -o /tmp/libcligen.deb https://github.com/clicon/cligen/releases/download/7.9.0/libcligen_7.9.0-1_amd64.deb \
    && curl -fsSL -o /tmp/clixon.deb https://github.com/clicon/clixon/releases/download/7.9.0/clixon_7.9.0-1_amd64.deb \
    && dpkg -i /tmp/libcligen.deb /tmp/clixon.deb \
    && rm /tmp/libcligen.deb /tmp/clixon.deb \
    && groupadd -r clicon \
    && mkdir -p /yang-main \
    && cp /usr/local/share/clixon/clixon-config@2026-06-01.yang /yang-main/

# Caddy: static host + reverse proxy (plain HTTP/1.1 upstream — see Caddyfile).
COPY --from=caddy:2-alpine /usr/bin/caddy /usr/bin/caddy

COPY clixon.xml /config/clixon.xml
COPY Caddyfile /etc/caddy/Caddyfile
COPY start.sh /start.sh
COPY site/dist /site

RUN chmod +x /start.sh && mkdir -p /datastore

EXPOSE 80
CMD ["/start.sh"]
