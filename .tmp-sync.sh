#!/bin/sh
# Copia il codice nel contenitore di lavoro e controlla i tipi.
tar --exclude=node_modules --exclude=.git --exclude=dist --exclude=.next --exclude=.turbo --exclude=simulazioni -cf - . | MSYS_NO_PATHCONV=1 docker cp - saes-dev:/app
MSYS_NO_PATHCONV=1 docker exec -u root -w /app saes-dev pnpm exec turbo run typecheck --continue 2>&1 | grep -E "error TS|ERROR|Failed|Tasks:" | head -${1:-40}
