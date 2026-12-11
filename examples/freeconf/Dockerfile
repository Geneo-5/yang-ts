# FreeCONF demo image — freeconf/restconf (car demo) + Caddy.
# Plain HTTP transport (a browser cannot do mTLS); the demo site is built
# OUTSIDE docker by `node scripts/build-demo-site.mjs freeconf` and copied in.
FROM golang:1.23-bookworm AS build

# FreeCONF (freeconf/restconf @ dec59713048ee934f796fff7bd9e34d3c7dd22b2, 2025-10-26)
ARG FREECONF_COMMIT=dec59713048ee934f796fff7bd9e34d3c7dd22b2
RUN git clone https://github.com/freeconf/restconf /src \
    && cd /src && git checkout $FREECONF_COMMIT
WORKDIR /src
RUN go build -buildvcs=false -o /out/rc-test-server ./cmd/rc-test-server

FROM debian:bookworm-slim
COPY --from=build /out/rc-test-server /app/cmd/rc-test-server/bin
COPY --from=build /src/yang /app/yang
COPY startup.json /app/cmd/rc-test-server/startup.json

# Caddy: static host + reverse proxy (plain HTTP upstream).
COPY --from=caddy:2-alpine /usr/bin/caddy /usr/bin/caddy

COPY Caddyfile /etc/caddy/Caddyfile
COPY start.sh /start.sh
COPY site/dist /site

RUN chmod +x /start.sh

EXPOSE 80
CMD ["/start.sh"]
