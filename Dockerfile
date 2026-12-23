# syntax=docker/dockerfile:1
#
# Immagine degli strumenti di SAES-OPS (deriva da infra/release/Dockerfile di EventFlow).
# Contiene tutto il monorepo compilato, con le librerie di sviluppo. Serve ai lavori che toccano più
# servizi insieme: segreti, preparazione dei database (setup), test automatici, eventi di esempio.
# Nella pipeline serve a lint, test e build. I servizi invece girano ognuno con la sua immagine,
# costruita dal Dockerfile nella sua cartella (per esempio services/payments/Dockerfile).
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

# Senza un comando, mostra l'elenco dei comandi del progetto.
CMD ["node", "scripts/help.mjs"]
