FROM node:22-bookworm-slim AS build

WORKDIR /app
COPY package.json package-lock.json tsconfig.json ./
RUN npm ci --no-audit --no-fund
COPY src ./src
RUN npm run build && npm prune --omit=dev

FROM node:22-bookworm-slim AS runtime

RUN apt-get update \
  && apt-get install -y --no-install-recommends ca-certificates git ripgrep \
  && rm -rf /var/lib/apt/lists/*

ENV NODE_ENV=production \
    FREEBUFF_MCP_TRANSPORT=http \
    FREEBUFF_MCP_HOST=0.0.0.0 \
    FREEBUFF_MCP_PORT=8787 \
    FREEBUFF_STATE_DIR=/data

WORKDIR /app
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY package.json README.md .env.example LICENSE ./
COPY docs ./docs

RUN useradd --create-home --uid 10001 --shell /usr/sbin/nologin freebuff \
  && mkdir -p /data /workspaces \
  && chown -R freebuff:freebuff /app /data /workspaces
USER freebuff

EXPOSE 8787
VOLUME ["/data", "/workspaces"]

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:' + (process.env.FREEBUFF_MCP_PORT || 8787) + '/healthz').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

CMD ["node", "dist/index.js", "http"]
