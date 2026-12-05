# syntax=docker/dockerfile:1
# Build-Kontext: Repo-Root (docker build -f apps/admin/Dockerfile .)
FROM node:24-alpine AS base
RUN npm install -g pnpm@10.33.2 turbo@2.11.10
ENV NEXT_TELEMETRY_DISABLED=1

FROM base AS pruner
WORKDIR /repo
COPY . .
RUN turbo prune @wawisys/admin --docker

FROM base AS builder
WORKDIR /repo
COPY --from=pruner /repo/out/json/ .
RUN --mount=type=cache,id=pnpm,target=/root/.local/share/pnpm/store pnpm install --frozen-lockfile
COPY --from=pruner /repo/out/full/ .
# turbo prune übernimmt keine Root-Konfiguration außerhalb der Pakete
COPY tsconfig.base.json ./
RUN turbo run build --filter=@wawisys/admin
# Migrationsprogramm mit eigenen Produktionsabhängigkeiten (drizzle-orm, postgres)
RUN pnpm --filter @wawisys/db deploy --prod --legacy /migrate

FROM node:24-alpine AS runner
WORKDIR /app
ARG GIT_SHA=dev
ENV GIT_SHA=$GIT_SHA
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3000 HOSTNAME=0.0.0.0
COPY --from=builder --chown=node:node /repo/apps/admin/.next/standalone ./
COPY --from=builder --chown=node:node /repo/apps/admin/.next/static ./apps/admin/.next/static
COPY --from=builder --chown=node:node /repo/apps/admin/public ./apps/admin/public
COPY --from=builder --chown=node:node /migrate /migrate
# Uploads (Volume `storage`). Leere Volumes übernehmen Besitzer und Rechte des Verzeichnisses im
# Image – so kann der Nutzer `node` schreiben.
RUN mkdir -p /data/storage && chown node:node /data/storage
ENV STORAGE_DIR=/data/storage
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD wget -qO- http://127.0.0.1:3000/health || exit 1
# Erst offene Migrationen anwenden (als Besitzer-Rolle), dann den Server starten
CMD ["sh", "-c", "node /migrate/dist/migrate.js && exec node apps/admin/server.js"]
