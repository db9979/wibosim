# WiBoSim – läuft auf amd64 und arm64 (Raspberry Pi 4/5, 64-bit OS)
FROM node:22-alpine
ARG VERSION=dev
ARG BUILT_AT=
LABEL org.opencontainers.image.source="https://github.com/db9979/wibosim" \
      org.opencontainers.image.title="WiBoSim" \
      org.opencontainers.image.version="${VERSION}"
ENV NODE_ENV=production PORT=8086 DATA_DIR=/data WIBOSIM_VERSION=${VERSION} WIBOSIM_BUILT_AT=${BUILT_AT}
WORKDIR /app
COPY server/package*.json ./
RUN npm ci --omit=dev && npm cache clean --force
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
