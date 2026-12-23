# syntax=docker/dockerfile:1
#
# Immagine del microservizio Reservation: posti in vendita, prenotazioni e Timer.
# Contiene solo Reservation, le librerie interne che usa (packages/) e le dipendenze di produzione.
# Si costruisce dalla radice del progetto, perché le librerie interne stanno fuori da services/:
#   docker build -f services/reservations/Dockerfile -t saes-ops-reservations .
# Schema dalla guida Docker di Turborepo (turbo prune) e di pnpm (cache dei pacchetti scaricati).

# 1. Ritaglio: dal monorepo prende solo Reservation e le librerie interne da cui dipende, con un
#    lockfile ridotto. Se cambia un altro servizio, il ritaglio resta uguale e i passi dopo non si
#    rifanno: l'immagine di Reservation non cambia.
FROM node:24.22.1-bookworm AS prune
ENV TURBO_TELEMETRY_DISABLED=1
RUN npm install --global turbo@2.11.10
WORKDIR /app
COPY . .
RUN turbo prune @eventflow/reservations --docker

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
RUN pnpm exec turbo run build --filter=@eventflow/reservations
# Via le librerie che servono solo a compilare e ai test: restano quelle di produzione.
RUN --mount=type=cache,id=pnpm,target=/pnpm/store \
    rm -rf node_modules */*/node_modules \
 && pnpm install --frozen-lockfile --prod --prefer-offline

# 3. Immagine finale: Node, il codice compilato e le dipendenze di produzione.
FROM node:24.22.1-bookworm-slim
# In un container il servizio deve ascoltare su tutte le interfacce, non solo su 127.0.0.1.
ENV HOST=0.0.0.0
WORKDIR /app
COPY --from=build /app .
WORKDIR /app/services/reservations
USER node
EXPOSE 4002
CMD ["node", "dist/main.js"]
