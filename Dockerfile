# WiBoSim – läuft auf amd64 und arm64 (Raspberry Pi 4/5, 64-bit OS)

# rmapi (github.com/ddvk/rmapi) für die reMarkable-Anbindung (docs/REMARKABLE.md): fest versioniertes Release-Binary,
# Prüfsumme je Architektur. Neue Version: RMAPI_VERSION und beide Prüfsummen ändern (sha256 der .tar.gz aus dem Release).
FROM node:22-alpine AS rmapi
ARG TARGETARCH
ARG RMAPI_VERSION=v0.0.35
ARG RMAPI_SHA256_AMD64=117616151d11937446ead6972b0934f97155443087f8406141db38fd1ac8fb25
ARG RMAPI_SHA256_ARM64=645c170d8119b4dcb652cf79612e362fcb032dc0e5869ff520eec1324da39637
RUN set -eu; \
    arch="${TARGETARCH:-}"; \
    if [ -z "$arch" ]; then case "$(uname -m)" in x86_64) arch=amd64 ;; aarch64|arm64) arch=arm64 ;; *) arch=unbekannt ;; esac; fi; \
    case "$arch" in amd64) sum="$RMAPI_SHA256_AMD64" ;; arm64) sum="$RMAPI_SHA256_ARM64" ;; *) echo "rmapi: Architektur $arch nicht unterstützt" >&2; exit 1 ;; esac; \
    cd /tmp; \
    wget -q -O rmapi.tar.gz "https://github.com/ddvk/rmapi/releases/download/${RMAPI_VERSION}/rmapi-linux-${arch}.tar.gz"; \
    echo "${sum}  rmapi.tar.gz" | sha256sum -c -; \
    tar -xzf rmapi.tar.gz rmapi; \
    install -m 0755 rmapi /usr/local/bin/rmapi; \
    rm -f rmapi rmapi.tar.gz

# Abhängigkeiten auf der Bau-Plattform holen (ohne Emulation): npm unter qemu bricht auf manchen CI-Rechnern mit
# "Illegal instruction" ab. Plattformpakete (resvg) werden für die Zielarchitektur ausgewählt; keine Install-Skripte.
FROM --platform=$BUILDPLATFORM node:22-alpine AS deps
ARG TARGETARCH
WORKDIR /app
COPY server/package*.json ./
RUN set -eu; \
    case "${TARGETARCH:-amd64}" in amd64) cpu=x64 ;; arm64) cpu=arm64 ;; *) echo "Architektur ${TARGETARCH} nicht unterstützt" >&2; exit 1 ;; esac; \
    npm ci --omit=dev --ignore-scripts --os=linux --libc=musl --cpu="$cpu" && npm cache clean --force

FROM node:22-alpine
ARG VERSION=dev
ARG BUILT_AT=
LABEL org.opencontainers.image.source="https://github.com/db9979/wibosim" \
      org.opencontainers.image.title="WiBoSim" \
      org.opencontainers.image.version="${VERSION}"
ENV NODE_ENV=production PORT=8086 DATA_DIR=/data WIBOSIM_VERSION=${VERSION} WIBOSIM_BUILT_AT=${BUILT_AT}
# rmapi: amd64-Build ist gegen glibc gelinkt (gcompat), arm64 statisch; ca-certificates für HTTPS zur reMarkable-Cloud
RUN apk add --no-cache gcompat ca-certificates
COPY --from=rmapi /usr/local/bin/rmapi /usr/local/bin/rmapi
ENV RMAPI_BIN=/usr/local/bin/rmapi
WORKDIR /app
COPY server/package*.json ./
COPY --from=deps /app/node_modules ./node_modules
COPY server/src ./src
COPY server/public ./public
# Infomonitor-Firmware (in der CI gebaut; ohne Bau nur die Anleitung) – siehe docs/INFOMONITOR.md
COPY server/firmware ./firmware
RUN rm -f src/*.test.js && mkdir -p /data && chown node:node /data
USER node
EXPOSE 8086
VOLUME ["/data"]
HEALTHCHECK --interval=30s --timeout=5s --start-period=30s --retries=3 CMD wget -qO- http://127.0.0.1:8086/healthz || exit 1
# Node beendet sich bei SIGTERM sauber (Spielstand wird geschrieben); genügend Zeit lassen
STOPSIGNAL SIGTERM
CMD ["node", "--disable-warning=ExperimentalWarning", "src/index.js"]
