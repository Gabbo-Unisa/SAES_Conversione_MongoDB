# syntax=docker/dockerfile:1
#
# Immagine del sito dei clienti (Next.js). Usa il server ridotto che Next.js prepara grazie a
# output: 'standalone' (next.config.ts): solo i file e le librerie che le pagine usano davvero.
# Si costruisce dalla radice del progetto, perché il sito usa le librerie interne in packages/:
#   docker build -f apps/storefront/Dockerfile -t saes-ops-storefront .
# Schema dalla guida Docker di Turborepo (turbo prune) e dall'esempio Docker di Next.js.

# 1. Ritaglio: dal monorepo prende solo il sito e le librerie interne da cui dipende.
FROM node:24.22.1-bookworm AS prune
ENV TURBO_TELEMETRY_DISABLED=1
RUN npm install --global turbo@2.11.10
WORKDIR /app
COPY . .
RUN turbo prune @eventflow/storefront --docker

# 2. Compilazione: next build prepara il server ridotto in apps/storefront/.next/standalone.
FROM node:24.22.1-bookworm AS build
ENV PNPM_HOME=/pnpm TURBO_TELEMETRY_DISABLED=1
RUN npm install --global pnpm@10.34.9
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
COPY --from=prune /app/out/json/ .
RUN --mount=type=cache,id=pnpm,target=/pnpm/store pnpm install --frozen-lockfile
COPY --from=prune /app/out/full/ .
COPY tsconfig.base.json .
RUN pnpm exec turbo run build --filter=@eventflow/storefront

# 3. Immagine finale: Node, il server ridotto, i file statici e le immagini del sito.
FROM node:24.22.1-bookworm-slim
# Next.js ascolta su HOSTNAME e PORT: in un container, su tutte le interfacce.
ENV HOSTNAME=0.0.0.0 PORT=3000 NEXT_TELEMETRY_DISABLED=1
WORKDIR /app
# File dell'utente node, come nell'esempio di Next.js: il sito scrive la sua cache in .next/cache.
COPY --from=build --chown=node:node /app/apps/storefront/.next/standalone ./
COPY --from=build --chown=node:node /app/apps/storefront/.next/static ./apps/storefront/.next/static
COPY --from=build --chown=node:node /app/apps/storefront/public ./apps/storefront/public
WORKDIR /app/apps/storefront
USER node
EXPOSE 3000
CMD ["node", "server.js"]
