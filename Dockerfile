# syntax=docker/dockerfile:1
#
# Immagine unica di SAES-OPS (deriva da infra/release/Dockerfile di EventFlow).
# Contiene il codice compilato di tutti i microservizi e delle app web. Ogni servizio gira in un
# suo container, avviato da questa immagine con un comando diverso: vedi compose.yaml.
FROM node:24.22.1-bookworm

ENV NEXT_TELEMETRY_DISABLED=1 TURBO_TELEMETRY_DISABLED=1 TURBO_CACHE_DIR=/home/node/.cache/turbo
RUN npm install --global pnpm@10.34.9 \
 && mkdir -p /app /config \
 && chown node:node /app /config
WORKDIR /app
USER node

COPY --chown=node:node . .
# Installa le librerie alla versione esatta del lockfile. La cache evita di riscaricarle.
RUN --mount=type=cache,target=/home/node/.local/share/pnpm/store,uid=1000,gid=1000 \
    pnpm install --frozen-lockfile
# Compila tutti i pacchetti (Turborepo li compila nell'ordine giusto).
RUN --mount=type=cache,target=/home/node/.cache/turbo,uid=1000,gid=1000 \
    pnpm build

CMD ["node", "scripts/deploy/gateway.mjs"]
