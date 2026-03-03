FROM node:20-slim AS builder

WORKDIR /app

# Copy root workspace + lock file
COPY package.json package-lock.json turbo.json tsconfig.base.json ./

# Copy workspace package.json files needed by the frontend
COPY packages/shared/package.json packages/shared/
COPY services/frontend/package.json services/frontend/

# Install dependencies
RUN npm ci

# Copy source code
COPY packages/shared/ packages/shared/
COPY services/frontend/ services/frontend/

# Build args become env vars for the Next.js build
ARG NEXT_PUBLIC_API_URL
ARG NEXT_PUBLIC_WALLETCONNECT_ID
ARG NEXT_PUBLIC_GOOGLE_ANALYTICS

ENV NEXT_PUBLIC_API_URL=$NEXT_PUBLIC_API_URL
ENV NEXT_PUBLIC_WALLETCONNECT_ID=$NEXT_PUBLIC_WALLETCONNECT_ID
ENV NEXT_PUBLIC_GOOGLE_ANALYTICS=$NEXT_PUBLIC_GOOGLE_ANALYTICS

# Build
RUN npx turbo run build --filter=@eth-leaderboard/frontend

# --- Runtime ---
FROM node:20-slim

WORKDIR /app

COPY --from=builder /app/package.json /app/package-lock.json ./
COPY --from=builder /app/node_modules/ ./node_modules/
COPY --from=builder /app/packages/shared/ ./packages/shared/
COPY --from=builder /app/services/frontend/package.json ./services/frontend/
COPY --from=builder /app/services/frontend/.next/ ./services/frontend/.next/
COPY --from=builder /app/services/frontend/public/ ./services/frontend/public/
COPY --from=builder /app/services/frontend/next.config.js ./services/frontend/

ENV NODE_ENV=production

WORKDIR /app/services/frontend

# Railway sets PORT automatically
EXPOSE 3000

CMD npx next start -p ${PORT:-3000}
