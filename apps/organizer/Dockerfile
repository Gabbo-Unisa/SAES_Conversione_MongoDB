# syntax=docker/dockerfile:1
#
# Immagine dell'area organizzatori e dell'App Staff (React + Vite): pagine e file statici, serviti
# da nginx (configurazione in nginx.conf). Prima li serviva `vite preview`, che è uno strumento di
# sviluppo e non un server per il sito vero.
# Si costruisce dalla radice del progetto, perché l'app usa le librerie interne in packages/:
#   docker build -f apps/organizer/Dockerfile -t saes-ops-organizer .
# Schema dalla guida Docker di Turborepo (turbo prune) e di pnpm (cache dei pacchetti scaricati).

# 1. Ritaglio: dal monorepo prende solo l'app e le librerie interne da cui dipende.
FROM node:24.22.1-bookworm AS prune
ENV TURBO_TELEMETRY_DISABLED=1
RUN npm install --global turbo@2.11.10
WORKDIR /app
COPY . .
RUN turbo prune @eventflow/organizer --docker

# 2. Compilazione: vite build scrive pagine e file statici in apps/organizer/dist.
FROM node:24.22.1-bookworm AS build
ENV PNPM_HOME=/pnpm TURBO_TELEMETRY_DISABLED=1
RUN npm install --global pnpm@10.34.9
WORKDIR /app
COPY --from=prune /app/out/json/ .
RUN --mount=type=cache,id=pnpm,target=/pnpm/store pnpm install --frozen-lockfile
COPY --from=prune /app/out/full/ .
COPY tsconfig.base.json .
RUN pnpm exec turbo run build --filter=@eventflow/organizer

# 3. Immagine finale: nginx con i soli file statici. Node non serve più.
FROM nginx:1.30.9-alpine
RUN rm -rf /usr/share/nginx/html/*
COPY apps/organizer/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/apps/organizer/dist /usr/share/nginx/html/organizer
EXPOSE 3001
