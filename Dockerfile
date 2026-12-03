# WiBoSim – läuft auf amd64 und arm64 (Raspberry Pi 4/5, 64-bit OS)
FROM node:22-alpine
ENV NODE_ENV=production PORT=8086 DATA_DIR=/data
WORKDIR /app
COPY server/package*.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY server/src ./src
COPY server/public ./public
RUN mkdir -p /data && chown node:node /data
USER node
EXPOSE 8086
VOLUME ["/data"]
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s CMD wget -qO- http://127.0.0.1:8086/api/health || exit 1
CMD ["node", "--disable-warning=ExperimentalWarning", "src/index.js"]
