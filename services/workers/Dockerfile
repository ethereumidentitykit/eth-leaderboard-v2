FROM node:20-slim AS builder

WORKDIR /app

# Copy root workspace files
COPY package.json turbo.json tsconfig.base.json ./

# Copy workspace package.json files
COPY packages/shared/package.json packages/shared/
COPY packages/xapi/package.json packages/xapi/
COPY services/database/package.json services/database/
COPY services/workers/package.json services/workers/

# Install all dependencies
RUN npm install

# Copy source code
COPY packages/shared/ packages/shared/
COPY packages/xapi/ packages/xapi/
COPY services/database/ services/database/
COPY services/workers/ services/workers/

# Build
RUN npx turbo run build --filter=@eth-leaderboard/workers

FROM node:20-slim

WORKDIR /app

COPY --from=builder /app/package.json ./
COPY --from=builder /app/node_modules/ ./node_modules/
COPY --from=builder /app/packages/ ./packages/
COPY --from=builder /app/services/database/ ./services/database/
COPY --from=builder /app/services/workers/ ./services/workers/

ENV NODE_ENV=production

CMD ["node", "--import", "tsx", "services/workers/src/index.ts"]
