# syntax=docker/dockerfile:1
#
# Immagine del microservizio Identity: account, accesso (Better Auth), token di utenti e servizi.
# Contiene solo Identity, le librerie interne che usa (packages/) e le dipendenze di produzione.
# Si costruisce dalla radice del progetto, perché le librerie interne stanno fuori da services/:
#   docker build -f services/identity/Dockerfile -t saes-ops-identity .
# Schema dalla guida Docker di Turborepo (turbo prune) e di pnpm (cache dei pacchetti scaricati).

# 1. Ritaglio: dal monorepo prende solo Identity e le librerie interne da cui dipende, con un
#    lockfile ridotto. Se cambia un altro servizio, il ritaglio resta uguale e i passi dopo non si
#    rifanno: l'immagine di Identity non cambia.
FROM node:24.22.1-bookworm AS prune
ENV TURBO_TELEMETRY_DISABLED=1
RUN npm install --global turbo@2.11.10
WORKDIR /app
COPY . .
RUN turbo prune @eventflow/identity --docker

# 2. Compilazione.
FROM node:24.22.1-bookworm AS build
ENV PNPM_HOME=/pnpm TURBO_TELEMETRY_DISABLED=1
RUN npm install --global pnpm@10.34.9
WORKDIR /app
# Prima solo i package.json e il lockfile: le librerie si reinstallano solo se cambiano loro.
COPY --from=prune /app/out/json/ .
RUN --mount=type=cache,id=pnpm,target=/pnpm/store pnpm install --frozen-lockfile
# Poi il codice: Turborepo compila le librerie interne e il servizio, nell'ordine giusto.
COPY --from=prune /app/out/full/ .
COPY tsconfig.base.json .
RUN pnpm exec turbo run build --filter=@eventflow/identity
# Via le librerie che servono solo a compilare e ai test: restano quelle di produzione.
# Solo qui anche --no-optional. Nel lockfile Better Auth ha come dipendenze opzionali Prisma,
# Next.js, React, Vitest e i driver di altri database: quasi 1 GB che Identity non usa (il driver
# di MongoDB resta, perché è una dipendenza diretta di Identity). Negli altri servizi non si può:
# per esempio sharp, in Event, tiene tra le opzionali la sua parte compilata per il processore.
RUN --mount=type=cache,id=pnpm,target=/pnpm/store \
    rm -rf node_modules */*/node_modules \
 && pnpm install --frozen-lockfile --prod --no-optional --prefer-offline

# 3. Immagine finale: Node, il codice compilato e le dipendenze di produzione.
FROM node:24.22.1-bookworm-slim
# In un container il servizio deve ascoltare su tutte le interfacce, non solo su 127.0.0.1.
ENV HOST=0.0.0.0
WORKDIR /app
COPY --from=build /app .
WORKDIR /app/services/identity
USER node
EXPOSE 4005
CMD ["node", "dist/main.js"]
