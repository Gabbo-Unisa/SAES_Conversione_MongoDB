export const realmName = 'eventflow';

export function realmConfiguration() {
  return {
    realm: realmName,
    enabled: true,
    displayName: 'SAES-OPS',
    registrationAllowed: true,
    registrationEmailAsUsername: true,
    loginWithEmailAllowed: true,
    duplicateEmailsAllowed: false,
    // UC-ACC-01: dopo la registrazione la sessione parte subito, senza conferma dell'email.
    verifyEmail: false,
    // Il reset delle credenziali è escluso dalla prima versione.
    resetPasswordAllowed: false,
    bruteForceProtected: true,
    accessTokenLifespan: 300,
    ssoSessionIdleTimeout: 1800,
    ssoSessionMaxLifespan: 28800,
    revokeRefreshToken: true,
    refreshTokenMaxReuse: 0,
    // UC-ACC-01: la password deve avere almeno otto caratteri.
    passwordPolicy: 'length(8)',
    // Pagine di accesso e registrazione in italiano.
    internationalizationEnabled: true,
    supportedLocales: ['it'],
    defaultLocale: 'it',
    smtpServer: {
      host: 'mailpit',
      port: '1025',
      from: 'hello@eventflow.test',
      fromDisplayName: 'EventFlow',
    },
  };
}

/** Testi della pagina di accesso che il tema di Keycloak non ha in italiano. */
export const italianLoginTexts = {
  orLabel: 'oppure',
  'identity-provider-login-label-divider': 'oppure accedi con',
  signInWithProvider: 'Accedi con {0}',
};

/**
 * Accesso con Google (UC-ACC-03). Keycloak fa da intermediario: l'utente sceglie il suo account
 * Google e Keycloak crea (la prima volta) o ritrova il suo account sulla piattaforma, con il ruolo
 * di cliente come chi si registra con email e password. Senza le credenziali di Google il pulsante
 * non compare: la funzione restituisce null.
 */
export function googleIdentityProvider(env) {
  if (!env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET) return null;
  return {
    alias: 'google',
    providerId: 'google',
    displayName: 'Google',
    enabled: true,
    // Google ha già verificato l'email: non serve un'altra conferma, come in UC-ACC-01.
    trustEmail: true,
    storeToken: false,
    firstBrokerLoginFlowAlias: 'first broker login',
    config: {
      clientId: env.GOOGLE_CLIENT_ID,
      clientSecret: env.GOOGLE_CLIENT_SECRET,
      defaultScope: 'openid profile email',
      // Google chiede sempre quale account usare, anche se nel browser ce n'è uno solo.
      prompt: 'select_account',
      syncMode: 'IMPORT',
      guiOrder: '1',
    },
  };
}

const audience = {
  name: 'catalog-audience',
  protocol: 'openid-connect',
  protocolMapper: 'oidc-audience-mapper',
  config: {
    'included.custom.audience': 'eventflow-catalog',
    'access.token.claim': 'true',
    'id.token.claim': 'false',
  },
};

export function clientConfigurations(env) {
  return [
    {
      clientId: env.OIDC_CLIENT_ID,
      name: 'EventFlow web session',
      protocol: 'openid-connect',
      publicClient: false,
      secret: env.OIDC_CLIENT_SECRET,
      standardFlowEnabled: true,
      implicitFlowEnabled: false,
      directAccessGrantsEnabled: false,
      serviceAccountsEnabled: false,
      redirectUris: [`${env.PUBLIC_ORIGIN}/api/v1/auth/callback`],
      webOrigins: [env.PUBLIC_ORIGIN],
      attributes: {
        'pkce.code.challenge.method': 'S256',
        'post.logout.redirect.uris': `${env.PUBLIC_ORIGIN}/`,
      },
      defaultClientScopes: ['basic', 'profile', 'email', 'roles'],
      protocolMappers: [
        audience,
        {
          ...audience,
          name: 'booking-audience',
          config: { ...audience.config, 'included.custom.audience': 'eventflow-booking' },
        },
        {
          ...audience,
          name: 'payments-audience',
          config: { ...audience.config, 'included.custom.audience': 'eventflow-payments' },
        },
        {
          ...audience,
          name: 'tickets-audience',
          config: { ...audience.config, 'included.custom.audience': 'eventflow-tickets' },
        },
      ],
    },
    {
      clientId: 'eventflow-policy',
      protocol: 'openid-connect',
      publicClient: false,
      secret: env.POLICY_CLIENT_SECRET,
      standardFlowEnabled: false,
      implicitFlowEnabled: false,
      directAccessGrantsEnabled: false,
      serviceAccountsEnabled: true,
      defaultClientScopes: ['basic', 'roles'],
      protocolMappers: [audience],
    },
    {
      clientId: 'eventflow-operator',
      protocol: 'openid-connect',
      publicClient: false,
      secret: env.PAYMENTS_OPERATOR_SECRET,
      standardFlowEnabled: false,
      implicitFlowEnabled: false,
      directAccessGrantsEnabled: false,
      serviceAccountsEnabled: true,
      defaultClientScopes: ['basic', 'roles'],
      protocolMappers: [
        {
          ...audience,
          name: 'payments-audience',
          config: {
            ...audience.config,
            'included.custom.audience': 'eventflow-payments',
          },
        },
      ],
    },
    {
      clientId: 'eventflow-ticket-delivery',
      protocol: 'openid-connect',
      publicClient: false,
      secret: env.TICKET_DELIVERY_CLIENT_SECRET,
      standardFlowEnabled: false,
      directAccessGrantsEnabled: false,
      serviceAccountsEnabled: true,
      defaultClientScopes: ['basic', 'roles'],
      protocolMappers: [
        {
          ...audience,
          name: 'booking-audience',
          config: { ...audience.config, 'included.custom.audience': 'eventflow-booking' },
        },
      ],
    },
    {
      clientId: 'eventflow-mail-operator',
      protocol: 'openid-connect',
      publicClient: false,
      secret: env.MAIL_OPERATOR_SECRET,
      standardFlowEnabled: false,
      directAccessGrantsEnabled: false,
      serviceAccountsEnabled: true,
      defaultClientScopes: ['basic', 'roles'],
      protocolMappers: [
        audience,
        {
          ...audience,
          name: 'tickets-audience',
          config: { ...audience.config, 'included.custom.audience': 'eventflow-tickets' },
        },
      ],
    },
    {
      clientId: 'eventflow-payments',
      protocol: 'openid-connect',
      publicClient: false,
      secret: env.PAYMENTS_CLIENT_SECRET,
      standardFlowEnabled: false,
      implicitFlowEnabled: false,
      directAccessGrantsEnabled: false,
      serviceAccountsEnabled: true,
      defaultClientScopes: ['basic', 'roles'],
      protocolMappers: [
        {
          ...audience,
          name: 'booking-audience',
          config: { ...audience.config, 'included.custom.audience': 'eventflow-booking' },
        },
      ],
    },
  ];
}
