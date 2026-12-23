/**
 * Prepara la configurazione del deploy con docker compose.
 *
 * Gira a ogni avvio, nel container "secrets", prima di tutti gli altri container.
 * - La prima volta genera password e chiavi casuali e le salva in /config/secrets.json.
 *   Le volte successive le riusa: cambiarle renderebbe illeggibili i dati già salvati.
 * - Ogni volta riscrive, partendo da SITE_URL:
 *   /config/.env    impostazioni dei servizi Node (letto con node --env-file);
 *   /config/env.sh  password dei container di infrastruttura (PostgreSQL, RabbitMQ, ...);
 *   /config/s3.json credenziali dell'archivio delle copertine (SeaweedFS);
 *   /config/mongo-keyfile chiave con cui le tre copie di MongoDB si riconoscono tra loro.
 * Così le password non finiscono mai nel repository.
 * La password dell'amministratore di MongoDB resta solo in secrets.json: i servizi non la vedono.
 */
import { randomBytes } from 'node:crypto';
import { chownSync, existsSync, readFileSync, writeFileSync } from 'node:fs';

const directory = process.env.CONFIG_DIR ?? '/config';
function siteAddress(name, value) {
  const url = new URL(value);
  if (!['http:', 'https:'].includes(url.protocol) || url.pathname !== '/' || url.search)
    throw new Error(`${name}: serve un indirizzo come http://nome-server:8080, senza percorso`);
  return url;
}
const site = siteAddress('SITE_URL', process.env.SITE_URL || 'http://localhost:8080');
const origin = site.origin;
// Tutti gli indirizzi da cui si usa il sito: SITE_URL, che resta il principale, più gli altri.
const sites = [
  site,
  ...(process.env.PUBLIC_ORIGINS ?? '')
    .split(',')
    .map((value) => value.trim())
    .filter(Boolean)
    .map((value) => siteAddress('PUBLIC_ORIGINS', value)),
];
if (sites.some(({ protocol }) => protocol !== site.protocol))
  throw new Error('PUBLIC_ORIGINS deve usare lo stesso protocollo di SITE_URL (http o https)');
const isLoopback = ({ hostname }) => ['localhost', '127.0.0.1', '[::1]'].includes(hostname);

const hex = (bytes) => randomBytes(bytes).toString('hex');
const generators = {
  POSTGRES_ADMIN_PASSWORD: () => hex(24),
  // I vecchi database su PostgreSQL: i servizi nuovi li leggono una volta sola, per trasferire i
  // dati già presenti (passi 4a, 4b e 4c). Spariranno con il passo 5.
  CATALOG_DB_PASSWORD: () => hex(24),
  BOOKING_DB_PASSWORD: () => hex(24),
  PAYMENTS_DB_PASSWORD: () => hex(24),
  TICKETS_DB_PASSWORD: () => hex(24),
  RABBITMQ_PASSWORD: () => hex(24),
  S3_ACCESS_KEY: () => hex(24),
  S3_SECRET_KEY: () => hex(24),
  // Better Auth (Identity): cifra le chiavi private dei token e firma i cookie di sessione.
  BETTER_AUTH_SECRET: () => hex(32),
  ORDERS_CLIENT_SECRET: () => hex(32),
  NOTIFICATION_CLIENT_SECRET: () => hex(32),
  TICKET_QR_KEYS: () => `v1:${hex(32)}`,
  // Cifra nome, cognome ed email di chi compra. Se c'era Booking si riusa la sua chiave: serve per
  // leggere i contatti degli ordini già fatti.
  ORDERS_CONTACT_KEY: () => secrets.BOOKING_CONTACT_KEY ?? hex(32),
  // MongoDB: amministratore, un utente per ogni servizio e la chiave comune delle copie
  // (caratteri base64, al massimo 1024: 756 byte diventano 1008 caratteri).
  MONGO_ROOT_PASSWORD: () => hex(24),
  IDENTITY_MONGO_PASSWORD: () => hex(24),
  EVENTS_MONGO_PASSWORD: () => hex(24),
  RESERVATIONS_MONGO_PASSWORD: () => hex(24),
  ORDERS_MONGO_PASSWORD: () => hex(24),
  PAYMENTS_MONGO_PASSWORD: () => hex(24),
  TICKETS_MONGO_PASSWORD: () => hex(24),
  ANALYTICS_MONGO_PASSWORD: () => hex(24),
  NOTIFICATION_MONGO_PASSWORD: () => hex(24),
  REVIEWS_MONGO_PASSWORD: () => hex(24),
  BFF_MONGO_PASSWORD: () => hex(24),
  MONGO_KEYFILE: () => randomBytes(756).toString('base64'),
};

const secretsPath = `${directory}/secrets.json`;
const secrets = existsSync(secretsPath) ? JSON.parse(readFileSync(secretsPath, 'utf8')) : {};
let generated = 0;
for (const [key, generate] of Object.entries(generators)) {
  if (!secrets[key]) {
    secrets[key] = generate();
    generated++;
  }
}

/** Copia le variabili facoltative che l'utente ha scritto nel file .env, solo se valorizzate. */
function optional(...names) {
  return Object.fromEntries(
    names
      .filter((name) => process.env[name]?.trim())
      .map((name) => [name, process.env[name].trim()]),
  );
}

/**
 * Pagamenti con Stripe in modalità test: servono le due chiavi di test (dal file .env) e il segreto
 * dei webhook, che il container stripe-secret chiede a Stripe a ogni avvio. Se manca qualcosa il
 * sito usa il pagamento simulato. Le chiavi "live" sono rifiutate: niente soldi veri.
 */
function stripeConfiguration() {
  const path = `${directory}/stripe-webhook-secret`;
  const keys = {
    STRIPE_SECRET_KEY: process.env.STRIPE_SECRET_KEY?.trim() ?? '',
    STRIPE_PUBLISHABLE_KEY: process.env.STRIPE_PUBLISHABLE_KEY?.trim() ?? '',
    STRIPE_WEBHOOK_SECRET: existsSync(path) ? readFileSync(path, 'utf8').trim() : '',
  };
  if (!keys.STRIPE_SECRET_KEY && !keys.STRIPE_PUBLISHABLE_KEY) return { PAYMENT_PROVIDER: 'fake' };
  const problem = !/^sk_test_[A-Za-z0-9]+$/.test(keys.STRIPE_SECRET_KEY)
    ? 'STRIPE_SECRET_KEY deve essere una chiave di test (sk_test_…)'
    : !/^pk_test_[A-Za-z0-9]+$/.test(keys.STRIPE_PUBLISHABLE_KEY)
      ? 'STRIPE_PUBLISHABLE_KEY deve essere una chiave di test (pk_test_…)'
      : !/^whsec_[A-Za-z0-9]+$/.test(keys.STRIPE_WEBHOOK_SECRET)
        ? 'manca il segreto dei webhook (guarda il log del container stripe-secret)'
        : '';
  if (problem) {
    console.warn(`Stripe non attivo, uso il pagamento simulato: ${problem}.`);
    return { PAYMENT_PROVIDER: 'fake' };
  }
  return { PAYMENT_PROVIDER: 'stripe', ...keys };
}
const stripe = stripeConfiguration();

const database = (service) =>
  `postgresql://${service}:${secrets[`${service.toUpperCase()}_DB_PASSWORD`]}@postgres:5432/${service}`;

// MongoDB: le tre copie del replica set (nomi dei servizi di compose). Ogni servizio entra con il
// suo utente nel suo database, e l'utente vale solo lì (authSource).
const mongoHosts = 'mongo1:27017,mongo2:27017,mongo3:27017';
const mongoReplicaSet = 'rs0';
const mongo = (service) =>
  `mongodb://${service}:${secrets[`${service.toUpperCase()}_MONGO_PASSWORD`]}@${mongoHosts}/${service}?replicaSet=${mongoReplicaSet}&authSource=${service}`;

// Impostazioni dei servizi Node. Gli indirizzi interni usano i nomi dei servizi di compose.
const services = {
  // Indirizzo pubblico del sito. Identity (Better Auth) risponde sotto /api/v1/identity, dietro al
  // gateway: quell'indirizzo è anche l'emittente dei token. Dentro la rete dei container i servizi
  // raggiungono Identity all'indirizzo interno.
  PUBLIC_ORIGIN: origin,
  PUBLIC_ORIGINS: [...new Set(sites.map((url) => url.origin))].join(','),
  IDENTITY_ISSUER: `${origin}/api/v1/identity`,
  IDENTITY_INTERNAL_URL: 'http://identity:4005/api/v1/identity',
  IDENTITY_URL: 'http://identity:4005',
  // HTTP semplice fuori da localhost: va bene solo in una rete di laboratorio.
  ALLOW_INSECURE_HTTP:
    site.protocol === 'http:' && !sites.every((url) => isLoopback(url)) ? 'true' : 'false',
  DEPLOY_MODE: 'compose',
  DEMO_USERS_FILE: `${directory}/demo-users.json`,
  // Email e password temporanea del primo amministratore (Identity, al primo avvio).
  ADMIN_CREDENTIALS_FILE: `${directory}/admin.json`,
  ...optional('ADMIN_EMAIL'),
  HOST: '0.0.0.0',
  BFF_URL: 'http://bff:4000',
  EVENTS_URL: 'http://events:4001',
  RESERVATIONS_URL: 'http://reservations:4002',
  PAYMENTS_URL: 'http://payments:4003',
  TICKETS_URL: 'http://tickets:4004',
  ANALYTICS_URL: 'http://analytics:4007',
  REVIEWS_URL: 'http://reviews:4009',
  ORDERS_URL: 'http://orders:4006',
  CATALOG_DATABASE_URL: database('catalog'),
  BOOKING_DATABASE_URL: database('booking'),
  PAYMENTS_DATABASE_URL: database('payments'),
  TICKETS_DATABASE_URL: database('tickets'),
  MONGO_HOSTS: mongoHosts,
  MONGO_REPLICA_SET: mongoReplicaSet,
  IDENTITY_MONGODB_URL: mongo('identity'),
  EVENTS_MONGODB_URL: mongo('events'),
  RESERVATIONS_MONGODB_URL: mongo('reservations'),
  ORDERS_MONGODB_URL: mongo('orders'),
  PAYMENTS_MONGODB_URL: mongo('payments'),
  TICKETS_MONGODB_URL: mongo('tickets'),
  ANALYTICS_MONGODB_URL: mongo('analytics'),
  NOTIFICATION_MONGODB_URL: mongo('notification'),
  REVIEWS_MONGODB_URL: mongo('reviews'),
  BFF_MONGODB_URL: mongo('bff'),
  AMQP_URL: `amqp://eventflow:${secrets.RABBITMQ_PASSWORD}@rabbitmq:5672`,
  S3_ENDPOINT: 'http://s3:8333',
  S3_ACCESS_KEY: secrets.S3_ACCESS_KEY,
  S3_SECRET_KEY: secrets.S3_SECRET_KEY,
  MAILPIT_SMTP_HOST: 'mailpit',
  MAILPIT_SMTP_PORT: '1025',
  BETTER_AUTH_SECRET: secrets.BETTER_AUTH_SECRET,
  ORDERS_CLIENT_SECRET: secrets.ORDERS_CLIENT_SECRET,
  NOTIFICATION_CLIENT_SECRET: secrets.NOTIFICATION_CLIENT_SECRET,
  TICKET_QR_KEYS: secrets.TICKET_QR_KEYS,
  ORDERS_CONTACT_KEY: secrets.ORDERS_CONTACT_KEY,
  // Facoltative, dal file .env accanto a compose.yaml: vedi docs/DEPLOY.md.
  ...optional('GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET'),
  ...stripe,
};

// Variabili lette dagli script di avvio delle immagini ufficiali di infrastruttura.
const infrastructure = {
  POSTGRES_PASSWORD: secrets.POSTGRES_ADMIN_PASSWORD,
  CATALOG_DB_PASSWORD: secrets.CATALOG_DB_PASSWORD,
  BOOKING_DB_PASSWORD: secrets.BOOKING_DB_PASSWORD,
  PAYMENTS_DB_PASSWORD: secrets.PAYMENTS_DB_PASSWORD,
  TICKETS_DB_PASSWORD: secrets.TICKETS_DB_PASSWORD,
  RABBITMQ_DEFAULT_PASS: secrets.RABBITMQ_PASSWORD,
  // Letta solo da mongo1, che crea l'amministratore al primo avvio.
  MONGO_INITDB_ROOT_PASSWORD: secrets.MONGO_ROOT_PASSWORD,
};

const s3 = {
  identities: [
    {
      name: 'saes',
      credentials: [{ accessKey: secrets.S3_ACCESS_KEY, secretKey: secrets.S3_SECRET_KEY }],
      actions: ['Admin', 'Read', 'Write', 'List', 'Tagging'],
    },
  ],
};

// I servizi Node girano con l'utente "node" (uid 1000): i file restano suoi.
function save(name, content, mode) {
  const path = `${directory}/${name}`;
  writeFileSync(path, content, { mode });
  if (process.getuid?.() === 0) chownSync(path, 1000, 1000);
}
save('secrets.json', JSON.stringify(secrets, null, 2) + '\n', 0o600);
save(
  '.env',
  Object.entries(services)
    .map(([key, value]) => `${key}=${value}\n`)
    .join(''),
  0o600,
);
save(
  'env.sh',
  Object.entries(infrastructure)
    .map(([key, value]) => `export ${key}='${value}'\n`)
    .join(''),
  0o644,
);
save('s3.json', JSON.stringify(s3, null, 2) + '\n', 0o644);
save('mongo-keyfile', secrets.MONGO_KEYFILE + '\n', 0o600);
console.log(
  `Configurazione pronta per ${origin} (${generated ? `${generated} segreti nuovi` : 'segreti già presenti'}).`,
  `Pagamenti: ${stripe.PAYMENT_PROVIDER === 'stripe' ? 'Stripe in modalità test' : 'simulati'}.`,
  `Accesso con Google: ${services.GOOGLE_CLIENT_ID ? 'attivo' : 'non configurato'}.`,
);
