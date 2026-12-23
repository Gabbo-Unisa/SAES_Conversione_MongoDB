# syntax=docker/dockerfile:1
#
# Immagine del gateway, l'unico container raggiungibile da fuori: smista le richieste verso il BFF,
# Identity, il sito dei clienti e l'area organizzatori (vedi src/main.mjs).
# È JavaScript che non si compila: bastano i suoi file e la libreria http-proxy-middleware.
# Si costruisce dalla radice del progetto, come le altre immagini:
#   docker build -f apps/gateway/Dockerfile -t saes-ops-gateway .
# Schema dalla guida Docker di Turborepo (turbo prune) e di pnpm (cache dei pacchetti scaricati).

# 1. Ritaglio: dal monorepo prende solo il gateway, con un lockfile ridotto.
FROM node:24.22.1-bookworm AS prune
ENV TURBO_TELEMETRY_DISABLED=1
RUN npm install --global turbo@2.11.10
WORKDIR /app
COPY . .
RUN turbo prune @eventflow/gateway --docker

# 2. Installazione delle sole dipendenze di produzione.
FROM node:24.22.1-bookworm AS build
ENV PNPM_HOME=/pnpm TURBO_TELEMETRY_DISABLED=1
RUN npm install --global pnpm@10.34.9
WORKDIR /app
COPY --from=prune /app/out/json/ .
RUN --mount=type=cache,id=pnpm,target=/pnpm/store pnpm install --frozen-lockfile --prod
COPY --from=prune /app/out/full/ .

# 3. Immagine finale: Node, il codice del gateway e la sua libreria.
FROM node:24.22.1-bookworm-slim
WORKDIR /app
COPY --from=build /app .
WORKDIR /app/apps/gateway
USER node
EXPOSE 8080
CMD ["node", "src/main.mjs"]
