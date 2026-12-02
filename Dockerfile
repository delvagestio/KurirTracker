# Production image for KurirTracker (Next.js App Router + Firebase Realtime Database).
#
#   docker build -t kurirtracker .
#   docker run -d -p 3000:3000 \
#     -e KURIR_STORAGE_MODE=firebase \
#     -e FIREBASE_RTDB_URL="https://your-project-default-rtdb.asia-southeast1.firebasedatabase.app" \
#     -e FIREBASE_SERVICE_ACCOUNT_JSON='{"type":"service_account",...}' \
#     kurirtracker
#
# See docs/deployment.md for Firebase RTDB runtime configuration.

ARG NODE_VERSION=22-slim

# --- Build dependencies ------------------------------------------------------
FROM node:${NODE_VERSION} AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN --mount=type=cache,target=/root/.npm npm ci --no-audit --no-fund

# --- Build the standalone Next.js server -------------------------------------
FROM node:${NODE_VERSION} AS builder
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY . .

ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    NEXT_STANDALONE=1

RUN npm run build

# --- Runner: minimal standalone Next.js server -------------------------------
FROM node:${NODE_VERSION} AS runner
WORKDIR /app
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    PORT=3000 \
    HOSTNAME=0.0.0.0

RUN mkdir -p .next .data && chown -R node:node .next .data
COPY --from=builder --chown=node:node /app/public ./public
COPY --from=builder --chown=node:node /app/.next/standalone ./
COPY --from=builder --chown=node:node /app/.next/static ./.next/static

USER node
EXPOSE 3000

# Liveness only: a static asset, so a temporary Firebase RTDB outage does not restart the container.
HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 CMD \
  node -e "fetch('http://127.0.0.1:'+(process.env.PORT||3000)+'/icon.svg').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"

CMD ["node", "server.js"]
