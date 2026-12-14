# Rousette demo image — CESNET/rousette (RESTCONF server) + Caddy.
# rousette speaks cleartext HTTP/2 only (no TLS, no HTTP/1.1), so a browser
# cannot talk to it directly: Caddy serves the site and proxies every backend
# prefix to rousette over cleartext HTTP/2 (h2c).
# The site is built OUTSIDE docker by `node scripts/build-demo-site.mjs rousette`
# and copied in. oven.yang lives at examples/oven.yang (outside this folder), so
# the build context is the REPO ROOT:
#   docker build -f examples/rousette/Dockerfile -t yang-ts-demo-rousette .
FROM debian:bookworm AS build

# Pinned HEADs (verified 2026-12-14). date provides date::date-tz, absent from
# bookworm; everything else is built from source because bookworm's versions
# predate what rousette requires.
ARG DATE_COMMIT=8b708ccf5a36e90cbd0a877c15dd7b093f7e9c03
ARG LIBYANG_COMMIT=f7e0cc1bc99ec9280af1010a94ba8dd8ef448f6d
ARG LIBYANG_CPP_COMMIT=d74687fe2da5692b7dfa62ce39936ee7fd43b1a6
ARG NGHTTP2_ASIO_COMMIT=e877868abe06a83ed0a6ac6e245c07f6f20866b5
ARG SYSREPO_COMMIT=fe58e2b46f617bd4e13ce986cd54db6e418f3bcf
ARG SYSREPO_CPP_COMMIT=430c6c2c84867382cb62b0d52c7486ff1e7ca493
ARG ROUSETTE_COMMIT=dfc51dd49051f97be1f2ab662cd619d02adb3b2c
ARG PREFIX=/opt/prefix
# Source builds after libyang find their deps (libyang, date, …) in the prefix.
ENV PKG_CONFIG_PATH=$PREFIX/lib/pkgconfig
ENV CMAKE_PREFIX_PATH=$PREFIX

RUN apt-get update && apt-get install -y --no-install-recommends \
      build-essential cmake ninja-build pkg-config git ca-certificates curl \
      libspdlog-dev libdocopt-dev libboost-system-dev libboost-thread-dev \
      libnghttp2-dev libpam0g-dev libsystemd-dev libpcre2-dev libxxhash-dev \
      libcurl4-openssl-dev libssl-dev tzdata \
    && rm -rf /var/lib/apt/lists/*

# HowardHinnant/date v3.0.6 — provides date::date-tz (rousette links it privately)
RUN git clone https://github.com/HowardHinnant/date /src/date \
    && cd /src/date && git checkout $DATE_COMMIT \
    && cmake -B build -G Ninja -DCMAKE_BUILD_TYPE=Release -DCMAKE_INSTALL_PREFIX=$PREFIX \
        -DBUILD_TZ_LIB=ON -DUSE_SYSTEM_TZ_DB=ON -DENABLE_DATE_TESTING=OFF \
    && cmake --build build && cmake --install build

# libyang v6.4.13
RUN git clone https://github.com/CESNET/libyang /src/libyang \
    && cd /src/libyang && git checkout $LIBYANG_COMMIT \
    && cmake -B build -G Ninja -DCMAKE_BUILD_TYPE=Release -DCMAKE_INSTALL_PREFIX=$PREFIX \
        -DENABLE_TESTS=OFF -DENABLE_TOOLS=OFF \
    && cmake --build build && cmake --install build

# libyang-cpp v12 (requires libyang >= 6.4.13 via pkg-config)
RUN git clone https://github.com/CESNET/libyang-cpp /src/libyang-cpp \
    && cd /src/libyang-cpp && git checkout $LIBYANG_CPP_COMMIT \
    && cmake -B build -G Ninja -DCMAKE_BUILD_TYPE=Release -DCMAKE_INSTALL_PREFIX=$PREFIX \
        -DBUILD_TESTING=OFF -DWITH_DOCS=OFF \
    && cmake --build build && cmake --install build \
    && sed -i 's/std::chrono::clock_cast/date::clock_cast/' \
        $PREFIX/include/libyang-cpp/Time.hpp
# ^ compat fix: the HHDATE backend branch (gcc < 13, no std::format) calls
# std::chrono::clock_cast, which exists nowhere — upstream CI only exercises the
# STL backend (Fedora 38, gcc 13). date::clock_cast is the correct callee.

# nghttp2-asio 0.0.90 (rousette requires >= 0.0.90; HEAD — the repo
# carries no tags and the originally recorded commit does not resolve)
RUN git clone https://github.com/nghttp2/nghttp2-asio /src/nghttp2-asio \
    && cd /src/nghttp2-asio && git checkout $NGHTTP2_ASIO_COMMIT \
    && cmake -B build -G Ninja -DCMAKE_BUILD_TYPE=Release -DCMAKE_INSTALL_PREFIX=$PREFIX \
    && cmake --build build && cmake --install build

# sysrepo v5.2.27 — flat discovery dir gets rousette's own models too (see below)
RUN git clone https://github.com/sysrepo/sysrepo /src/sysrepo \
    && cd /src/sysrepo && git checkout $SYSREPO_COMMIT \
    && cmake -B build -G Ninja -DCMAKE_BUILD_TYPE=Release -DCMAKE_INSTALL_PREFIX=$PREFIX \
        -DENABLE_TESTS=OFF \
        -DENABLE_SYSREPO_NOTIFD=OFF \
        -DREPO_SHM_SETUP=OFF -DNOTIFD_SETUP=OFF \
    && cmake --build build && cmake --install build \
    && LD_LIBRARY_PATH=$PREFIX/lib /opt/prefix/bin/sysrepo-plugind -P /src/sysrepo/build/examples/oven.so

# sysrepo-cpp v10 (requires libyang-cpp >= 11 and sysrepo >= 5.2.17)
RUN git clone https://github.com/sysrepo/sysrepo-cpp /src/sysrepo-cpp \
    && cd /src/sysrepo-cpp && git checkout $SYSREPO_CPP_COMMIT \
    && cmake -B build -G Ninja -DCMAKE_BUILD_TYPE=Release -DCMAKE_INSTALL_PREFIX=$PREFIX \
        -DBUILD_TESTING=OFF -DWITH_DOCS=OFF -DWITH_EXAMPLES=OFF \
    && cmake --build build && cmake --install build

# bookworm's libdocopt-dev ships CMake config but no pkg-config file — write one.
RUN mkdir -p $PREFIX/lib/pkgconfig \
    && printf 'prefix=/usr\nexec_prefix=${prefix}\nlibdir=${exec_prefix}/lib/x86_64-linux-gnu\nincludedir=${prefix}/include\n\nName: docopt\nDescription: C++11 port of docopt\nVersion: 0.6.2\n\nLibs: -L${libdir} -ldocopt\nCflags: -I${includedir}/docopt\n' \
        > $PREFIX/lib/pkgconfig/docopt.pc

# rousette (pinned HEAD) — cleartext HTTP/2 RESTCONF server
RUN git clone https://github.com/CESNET/rousette /src/rousette \
    && cd /src/rousette && git checkout $ROUSETTE_COMMIT \
    && cmake -B build -G Ninja -DCMAKE_BUILD_TYPE=Release -DCMAKE_INSTALL_PREFIX=$PREFIX \
        -DBUILD_TESTING=OFF -DWITH_DOCS=OFF \
        -DCMAKE_CXX_FLAGS='-include utility' \
    && cmake --build build && cmake --install build

# libyang discovers ALL modules in <prefix>/share/yang/modules/sysrepo (flat),
# but rousette installs its models to a sibling dir — copy them in.
RUN cp $PREFIX/share/yang/modules/rousette/*.yang $PREFIX/share/yang/modules/sysrepo/

FROM debian:bookworm-slim
ARG PREFIX=/opt/prefix
# Leaf runtime deps of the built prefix (sysrepo/rousette/date) — everything
# else lives in $PREFIX. tzdata backs date::date-tz (USE_SYSTEM_TZ_DB=ON).
RUN apt-get update && apt-get install -y --no-install-recommends \
      libspdlog1.10 libdocopt0 libboost-system1.74.0 libboost-thread1.74.0 \
      libnghttp2-14 libpam0g libsystemd0 libpcre2-8-0 libxxhash0 \
      libcurl4 libssl3 tzdata passwd \
    && rm -rf /var/lib/apt/lists/*
COPY --from=build $PREFIX $PREFIX
COPY --from=caddy:2-alpine /usr/bin/caddy /usr/bin/caddy

COPY examples/rousette/Caddyfile /etc/caddy/Caddyfile
COPY examples/rousette/pam-rousette /etc/pam.d/rousette
COPY examples/rousette/start.sh /start.sh
COPY examples/oven.yang /etc/sysrepo/yang/oven@2018-01-19.yang
COPY examples/rousette/oven-init.json /etc/sysrepo/data/oven-init.json
COPY examples/rousette/nacm-init.json /etc/sysrepo/data/nacm-init.json
COPY examples/rousette/site/dist /site

# Demo-only RW account (documented in the README — NOT for production).
# rousette authenticates it via PAM (service file above); NACM grants it RW.
RUN useradd --create-home --shell /bin/sh oven-admin \
    && echo 'oven-admin:oven-demo' | chpasswd

RUN chmod +x /start.sh

ENV LD_LIBRARY_PATH=$PREFIX/lib
EXPOSE 80
CMD ["/start.sh"]
