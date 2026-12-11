# Jetconf demo image — CZ-NIC jetconf 0.3.6 + jukebox backend + Caddy.
# Plain HTTP transport (a browser cannot do mTLS); the demo site is built
# OUTSIDE docker by `node scripts/build-demo-site.mjs jetconf` and copied in.
FROM python:3.12-slim

# jetconf 0.3.6 (CZ-NIC/jetconf @ 487d7a5f362e04f17dfab141355b240700c1cb85, 2019-10-14)
# setuptools<81: pkg_resources was removed in setuptools>=81 and is absent from py3.12 defaults
RUN pip install --no-cache-dir 'setuptools<81' jetconf==0.3.6

# jukebox backend (CZ-NIC/jukebox-jetconf @ 16fa6dd395d4f21b7c67b735433b8fb3148abb28, 2018-09-26)
ARG JUKEBOX_COMMIT=16fa6dd395d4f21b7c67b735433b8fb3148abb28
RUN apt-get update \
    && apt-get install -y --no-install-recommends curl ca-certificates \
    && rm -rf /var/lib/apt/lists/* \
    && curl -fsSL -o /tmp/jukebox.tar.gz https://codeload.github.com/CZ-NIC/jukebox-jetconf/tar.gz/$JUKEBOX_COMMIT \
    && mkdir -p /jukebox \
    && tar -xzf /tmp/jukebox.tar.gz -C /jukebox --strip-components=1 \
    && rm /tmp/jukebox.tar.gz \
    && pip install --no-cache-dir --no-build-isolation /jukebox

# Caddy: static host + h2c reverse proxy (Jetconf is HTTP/2-only; nginx cannot
# proxy HTTP/2 upstream — its proxy_http_version accepts only 1.0/1.1).
COPY --from=caddy:2-alpine /usr/bin/caddy /usr/bin/caddy

COPY jetconf-config.yaml /config.yaml
COPY Caddyfile /etc/caddy/Caddyfile
COPY start.sh /start.sh
COPY site/dist /site

RUN chmod +x /start.sh

EXPOSE 80
CMD ["/start.sh"]
