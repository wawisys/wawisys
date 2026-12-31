# syntax=docker/dockerfile:1
# Build-Kontext: Repo-Root (docker build -f apps/storefront/Dockerfile .)
FROM node:24-alpine AS base
RUN npm install -g pnpm@10.33.2 turbo@2.11.10
ENV NEXT_TELEMETRY_DISABLED=1

FROM base AS pruner
WORKDIR /repo
COPY . .
RUN turbo prune @wawisys/storefront --docker

FROM base AS builder
WORKDIR /repo
COPY --from=pruner /repo/out/json/ .
# Im selben Schritt die Paketliste für die Lizenzhinweise: pnpm licenses braucht den Store, der nur
# hier eingehängt ist – kommt die Installation aus dem Cache, kommt die Liste mit
RUN --mount=type=cache,id=pnpm,target=/root/.local/share/pnpm/store pnpm install --frozen-lockfile \
  && pnpm --filter @wawisys/storefront licenses list --prod --json > /tmp/pnpm-lizenzen.json
COPY --from=pruner /repo/out/full/ .
COPY tsconfig.base.json ./
RUN turbo run build --filter=@wawisys/storefront
# Lizenzhinweise aller ausgelieferten npm-Pakete (THIRD-PARTY-NOTICES.md), Texte aus der vollen Installation
COPY scripts/drittlizenzen.mjs scripts/drittlizenzen.mjs
COPY scripts/lizenztexte scripts/lizenztexte
RUN mkdir -p /lizenzen \
  && node scripts/drittlizenzen.mjs /lizenzen/THIRD-PARTY-NOTICES.txt --pnpm /tmp/pnpm-lizenzen.json

FROM node:24-alpine AS runner
WORKDIR /app
ARG GIT_SHA=dev
ENV GIT_SHA=$GIT_SHA
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3000 HOSTNAME=0.0.0.0
COPY --from=builder --chown=node:node /repo/apps/storefront/.next/standalone ./
COPY --from=builder --chown=node:node /repo/apps/storefront/.next/static ./apps/storefront/.next/static
# Texterkennung und Barcode-Leser der Kamera-Suche (Sprint Q9), beim Bauen aus node_modules kopiert
COPY --from=builder --chown=node:node /repo/apps/storefront/public ./apps/storefront/public
# Lizenzhinweise (THIRD-PARTY-NOTICES.md im Repo): App-Pakete aus der Build-Stufe, dazu npm und
# corepack des Basis-Images, Node.js selbst und die Alpine-Pakete
COPY LICENSE /app/LIZENZEN/LICENSE-wawisys.txt
COPY --from=builder /lizenzen/ /app/LIZENZEN/
COPY --from=builder /repo/scripts/ /tmp/lizenz-skript/
RUN node /tmp/lizenz-skript/drittlizenzen.mjs /app/LIZENZEN/node-basis.txt /usr/local/lib/node_modules \
  && echo "Node.js $(node -v) – MIT u. a.: https://github.com/nodejs/node/blob/$(node -v)/LICENSE" \
    >> /app/LIZENZEN/node-basis.txt \
  && awk 'BEGIN{print "Alpine-Pakete (Name Version, Quellpaket, Lizenz) – Quellcode: https://gitlab.alpinelinux.org/alpine/aports, Lizenztexte: lizenztexte/\n"} /^P:/{p=substr($0,3)} /^V:/{v=substr($0,3)} /^o:/{o=substr($0,3)} /^L:/{l=substr($0,3)} /^$/{if(p)print p" "v", "o", "l; p=""} END{if(p)print p" "v", "o", "l}' \
    /lib/apk/db/installed > /app/LIZENZEN/alpine-pakete.txt \
  && cp -r /tmp/lizenz-skript/lizenztexte /app/LIZENZEN/lizenztexte \
  && rm -rf /tmp/lizenz-skript
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD wget -qO- http://127.0.0.1:3000/health || exit 1
CMD ["node", "apps/storefront/server.js"]
