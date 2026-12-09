/**
 * Gateway del deploy con docker compose: l'unico container raggiungibile da fuori.
 *
 * Smista le richieste che arrivano sulla porta del sito:
 *   /api/...       → BFF (API Gateway dell'architettura, controlla sessione e ruoli)
 *   /organizer/... → area degli organizzatori e dello staff
 *   /api/v1/identity/... → Identity (Better Auth: accesso, registrazione, Google)
 *   /mail/...      → Mailpit (casella delle email di prova)
 *   tutto il resto → sito pubblico per i clienti
 */
import { createGateway } from '../gateway.mjs';

const port = Number(process.env.GATEWAY_PORT ?? 8080);
const gateway = createGateway({
  bff: process.env.BFF_URL ?? 'http://bff:4000',
  storefront: process.env.STOREFRONT_URL ?? 'http://storefront:3000',
  organizer: process.env.ORGANIZER_URL ?? 'http://organizer:3001',
  identity: process.env.IDENTITY_UPSTREAM ?? 'http://identity:4005',
  mail: process.env.MAIL_UPSTREAM ?? 'http://mailpit:8025',
  canonicalOrigin: process.env.PUBLIC_ORIGIN,
});
gateway.listen(port, '0.0.0.0', () => {
  console.log(`SAES-OPS è in ascolto: ${process.env.PUBLIC_ORIGIN ?? `http://localhost:${port}`}`);
});
for (const signal of ['SIGTERM', 'SIGINT'])
  process.once(signal, () => {
    gateway.closeAllConnections();
    gateway.close();
  });
