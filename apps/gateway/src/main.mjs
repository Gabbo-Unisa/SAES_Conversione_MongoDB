/**
 * Avvio del gateway nei container (docker compose o Kubernetes): l'unico raggiungibile da fuori.
 *
 * Smista le richieste che arrivano sulla porta del sito:
 *   /api/...       → BFF (API Gateway dell'architettura, controlla sessione e ruoli)
 *   /organizer/... → area degli organizzatori e dello staff
 *   /api/v1/identity/... → Identity (Better Auth: accesso, registrazione, Google)
 *   /mail/...      → Mailpit (casella delle email di prova)
 *   tutto il resto → sito pubblico per i clienti
 *
 * Gli indirizzi dei servizi si cambiano con le variabili d'ambiente. Senza, valgono i nomi dei
 * container scritti in gateway.mjs.
 */
import { createGateway } from './gateway.mjs';

const port = Number(process.env.GATEWAY_PORT ?? 8080);
const gateway = createGateway({
  bff: process.env.BFF_URL,
  storefront: process.env.STOREFRONT_URL,
  organizer: process.env.ORGANIZER_URL,
  identity: process.env.IDENTITY_UPSTREAM,
  mail: process.env.MAIL_UPSTREAM ?? 'http://mailpit:8025',
  canonicalOrigin: process.env.PUBLIC_ORIGIN,
  otherOrigins: (process.env.PUBLIC_ORIGINS ?? '')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean),
});
gateway.listen(port, '0.0.0.0', () => {
  console.log(`SAES-OPS è in ascolto: ${process.env.PUBLIC_ORIGIN ?? `http://localhost:${port}`}`);
});
for (const signal of ['SIGTERM', 'SIGINT'])
  process.once(signal, () => {
    gateway.closeAllConnections();
    gateway.close();
  });
