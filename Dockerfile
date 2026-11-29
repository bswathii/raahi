FROM node:20-alpine AS frontend-build

WORKDIR /app/frontend

COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci

COPY frontend/ ./
RUN npm run build


FROM node:20-alpine AS runtime

WORKDIR /app/backend

ENV NODE_ENV=production
ENV PORT=3000
ENV HOST=0.0.0.0
ENV DATA_DIR=/app/data

# Install a minimal utility for dropping root privileges at startup.
RUN apk add --no-cache su-exec

# Install only production backend dependencies.
COPY backend/package.json backend/package-lock.json ./
RUN npm ci --omit=dev

# Copy backend source and the production frontend.
COPY --chown=node:node backend/ ./
COPY --from=frontend-build --chown=node:node /app/frontend/dist ./public/app

# Prepare persistent application data.
RUN mkdir -p /app/data && chown -R node:node /app/data

EXPOSE 3000

# Check the actual Raahi backend health endpoint.
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:3000/api/health').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"]

# Correct named-volume ownership before starting the application as node.
CMD ["sh", "-c", "chown -R node:node /app/data && exec su-exec node node src/server.js"]
