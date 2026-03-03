FROM node:20-slim AS builder

WORKDIR /app

# Copy root workspace + lock file for deterministic installs
COPY package.json package-lock.json turbo.json tsconfig.base.json ./

# Copy workspace package.json files (for npm install)
COPY packages/shared/package.json packages/shared/
COPY packages/xapi/package.json packages/xapi/
COPY services/database/package.json services/database/
COPY services/api/package.json services/api/

# Install all dependencies (including devDeps for tsx + typecheck)
RUN npm ci

# Copy source code
COPY packages/shared/ packages/shared/
COPY packages/xapi/ packages/xapi/
COPY services/database/ services/database/
COPY services/api/ services/api/

# Type-check
RUN npx turbo run build --filter=@eth-leaderboard/api

# --- Runtime ---
FROM node:20-slim

WORKDIR /app

COPY --from=builder /app/package.json /app/package-lock.json ./
COPY --from=builder /app/tsconfig.base.json ./
COPY --from=builder /app/node_modules/ ./node_modules/
COPY --from=builder /app/packages/ ./packages/
COPY --from=builder /app/services/database/ ./services/database/
COPY --from=builder /app/services/api/ ./services/api/

ENV NODE_ENV=production

# Railway sets PORT automatically
EXPOSE 4000

CMD ["node", "--import", "tsx", "services/api/src/index.ts"]
