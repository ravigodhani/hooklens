FROM node:22-bookworm-slim AS build
WORKDIR /app

# better-sqlite3 needs a compiler if a prebuilt native addon is unavailable.
RUN apt-get update \
    && apt-get install -y --no-install-recommends python3 make g++ \
    && rm -rf /var/lib/apt/lists/*

COPY package.json package-lock.json ./
COPY client/package.json ./client/
COPY server/package.json ./server/
RUN npm ci --no-audit --no-fund
COPY client/ ./client/
COPY server/ ./server/
RUN npm run build \
    && npm ci --omit=dev --workspace=server --no-audit --no-fund

FROM node:22-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production \
    HOST=0.0.0.0 \
    PORT=4000 \
    DB_PATH=/app/data/hooklens.db

COPY --from=build /app/node_modules ./node_modules/
COPY --from=build /app/server/package.json ./server/
COPY --from=build /app/server/dist ./server/dist/
COPY --from=build /app/client/dist ./client/dist/
COPY templates/ ./templates/
RUN mkdir -p /app/data && chown node:node /app/data

USER node
EXPOSE 4000
HEALTHCHECK --interval=15s --timeout=5s --start-period=10s --retries=3 \
    CMD ["node", "-e", "fetch('http://127.0.0.1:' + process.env.PORT + '/api/health').then(r => { if (!r.ok) process.exit(1); }).catch(() => process.exit(1))"]
CMD ["node", "server/dist/index.js"]
