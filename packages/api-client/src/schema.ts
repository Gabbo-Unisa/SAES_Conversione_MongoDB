export interface paths {
  '/api/v1/organizations': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get: operations['listOrganizations'];
    put?: never;
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/v1/organizations/{id}': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get: operations['getOrganization'];
    put?: never;
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/v1/organizations/{id}/audit': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get: operations['listAudit'];
    put?: never;
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/v1/organizations/{id}/members': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get: operations['listMembers'];
    put?: never;
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/v1/organizations/{id}/events': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get: operations['listDrafts'];
    put?: never;
    post: operations['createDraft'];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/v1/organizations/{id}/events/{eventId}': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get: operations['getDraft'];
    put?: never;
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    patch: operations['updateDraft'];
    trace?: never;
  };
  '/api/v1/organizations/{id}/events/{eventId}/configuration': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    put: operations['configureDraft'];
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/v1/organizations/{id}/events/{eventId}/cover': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get: operations['previewCover'];
    put?: never;
    post: operations['uploadCover'];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/v1/covers/{id}': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get: operations['publicCover'];
    put?: never;
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/v1/organizations/{id}/events/{eventId}/publication': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    put?: never;
    post: operations['publishEvent'];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/v1/organizations/{id}/events/{eventId}/availability': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    put: operations['changeSaleAvailability'];
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/v1/events': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get: operations['listPublicEvents'];
    put?: never;
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/v1/events/{id}': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get: operations['getPublicEvent'];
    put?: never;
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/v1/organizations/{id}/events/{eventId}/publication/retry': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    put?: never;
    post: operations['retryPublication'];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/v1/organizations/{id}/statistics': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get: operations['getSalesStatistics'];
    put?: never;
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/v1/admin/published-events': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    /** @description UC-ADM-01, flusso 1a: numero di eventi pubblicati per organizzatore. Solo per l'amministratore della piattaforma. */
    get: operations['listPublishedEventCounts'];
    put?: never;
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/v1/sales/{id}': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get: operations['getPublicSale'];
    put?: never;
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/v1/orders': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get: operations['listMyOrders'];
    put?: never;
    post: operations['reserveOrder'];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/v1/orders/{id}': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get: operations['getMyOrder'];
    put?: never;
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/v1/orders/{id}/cancel': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    put?: never;
    post: operations['cancelMyOrder'];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/v1/organizations/{organizationId}/events/{eventId}/orders': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get: operations['getOrganizerOrders'];
    put?: never;
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/v1/auth/session': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get: operations['getSession'];
    put?: never;
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/v1/auth/logout': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    put?: never;
    post: operations['logout'];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/v1/auth/login': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get: operations['login'];
    put?: never;
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/v1/sales/{id}/updates': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get: operations['subscribeSaleUpdates'];
    put?: never;
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/v1/orders/{id}/updates': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get: operations['subscribeOrderUpdates'];
    put?: never;
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/v1/organizations/{organizationId}/events/{eventId}/orders/updates': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get: operations['subscribeOrganizerOrderUpdates'];
    put?: never;
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/v1/ops/access': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get: operations['operatorAccess'];
    put?: never;
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/v1/ops/issues': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get: operations['operatorOverview'];
    put?: never;
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/v1/ops/issues/{service}': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get: operations['operatorIssues'];
    put?: never;
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/v1/ops/issues/{service}/{kind}/{id}': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get: operations['operatorDetail'];
    put?: never;
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/v1/ops/issues/{service}/{kind}/{id}/recover': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    put?: never;
    post: operations['operatorRecover'];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/v1/search/events': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get: operations['searchEvents'];
    put?: never;
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/v1/search/suggest': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get: operations['suggestEvents'];
    put?: never;
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/v1/orders/{id}/payment-attempt': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    put?: never;
    post: operations['createPaymentAttempt'];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/v1/orders/{id}/payment-status': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get: operations['getPaymentStatus'];
    put?: never;
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/v1/orders/{id}/payment-attempt/fake-confirm': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    put?: never;
    post: operations['confirmFakePayment'];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/v1/webhooks/stripe': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    put?: never;
    post: operations['receiveStripeWebhook'];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/v1/check-in': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    put?: never;
    /** UC-ACS-03: registra un ingresso */
    post: operations['registerEntry'];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/v1/check-in/verify': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    put?: never;
    /** UC-ACS-02: verifica un biglietto senza registrare l’ingresso */
    post: operations['verifyTicket'];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/v1/check-in/events': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    /** UC-ACS-01: eventi assegnati all’addetto */
    get: operations['listAssignedEvents'];
    put?: never;
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/v1/check-in/events/{eventId}': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    /** UC-ACS-01: un evento assegnato, con lo stato dei varchi */
    get: operations['getAssignedEvent'];
    put?: never;
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/v1/organizations/{organizerId}/events/{eventId}/staff': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    /** UC-STF-02: lo staff di un evento */
    get: operations['getEventStaff'];
    put?: never;
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/v1/organizations/{organizerId}/events/{eventId}/staff/{userId}': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    /** UC-STF-02: assegna un addetto all’evento */
    put: operations['assignEventStaff'];
    post?: never;
    /** UC-STF-02: revoca l’assegnazione, con effetto immediato */
    delete: operations['unassignEventStaff'];
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/v1/orders/{id}/tickets': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get: operations['listOrderTickets'];
    put?: never;
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/v1/orders/{id}/tickets/{ticketId}/code': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get: operations['getManualTicketCode'];
    put?: never;
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/v1/orders/{id}/tickets/{ticketId}/qr': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get: operations['getOrderTicketQr'];
    put?: never;
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/v1/admin/organizers': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    /** @description UC-ADM-01, flusso 1a: organizzatori registrati, con ricerca per denominazione. Solo amministratore. */
    get: operations['listOrganizers'];
    put?: never;
    /** @description UC-ADM-01: organizzatore e account del gestore in un'unica operazione. Solo amministratore. */
    post: operations['registerOrganizer'];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/v1/admin/organizers/{organizerId}': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get: operations['getOrganizer'];
    put?: never;
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    /** @description UC-ADM-01, flusso 1b. */
    patch: operations['updateOrganizer'];
    trace?: never;
  };
  '/api/v1/staff': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    /** @description UC-STF-01: gli addetti dell'organizzatore del gestore. */
    get: operations['listStaff'];
    put?: never;
    /** @description UC-STF-01: nuovo addetto con codice univoco e credenziali temporanee. */
    post: operations['createStaff'];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/v1/staff/{userId}': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    put?: never;
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    /** @description UC-STF-01, flusso 3a: solo nome e cognome. */
    patch: operations['renameStaff'];
    trace?: never;
  };
  '/api/v1/staff/{userId}/deactivate': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    put?: never;
    /** @description UC-STF-01, flusso 3b. */
    post: operations['deactivateStaff'];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/v1/staff/{userId}/reactivate': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    put?: never;
    /** @description UC-STF-01, flusso 3c. */
    post: operations['reactivateStaff'];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
}
export type webhooks = Record<string, never>;
export interface components {
  schemas: {
    ApiError: {
      code: string;
      message: string;
      requestId: string;
      retryable: boolean;
      fieldErrors?: {
        [key: string]: string[];
      };
    };
    /** @enum {string} */
    Role: 'OWNER' | 'MANAGER' | 'STAFF';
    Organization: {
      /** Format: uuid */
      id: string;
      name: string;
      role: components['schemas']['Role'];
    };
    Member: {
      userSubject: string;
      /** Format: email */
      email: string;
      role: components['schemas']['Role'];
      givenName: string | null;
      familyName: string | null;
      /** @description Codice dell'addetto (UC-STF-01), assegnato da Identity. */
      staffCode: string | null;
      /** @description False per gli addetti disattivati. */
      active: boolean;
    };
    Draft: {
      /** Format: uuid */
      id: string;
      /** Format: uuid */
      organizationId: string;
      title: string;
      description: string;
      /** Format: date-time */
      createdAt: string;
      revision: number;
      configuration: components['schemas']['EventConfiguration'] | null;
      /** Format: uuid */
      coverId: string | null;
      publication?: components['schemas']['Publication'] | null;
    };
    DraftInput: {
      title: string;
      description?: string;
    };
    AuditEntry: {
      /** Format: uuid */
      id: string;
      /** Format: uuid */
      organizationId: string;
      actorSubject: string;
      action: string;
      targetId: string;
      details: {
        [key: string]: unknown;
      };
      /** Format: date-time */
      createdAt: string;
    };
    PolicyQuery: {
      actorSubject: string;
      /** Format: uuid */
      organizationId: string;
      /** Format: uuid */
      eventId?: string;
      /** @enum {string} */
      action: 'events:read' | 'events:write' | 'members:manage' | 'check-in' | 'orders:refund';
    };
    EventConfiguration: {
      city: string;
      address: string;
      timeZone: string;
      /** Format: date-time */
      startsAt: string;
      /** Format: date-time */
      endsAt: string;
      /** Format: date-time */
      salesStartsAt: string;
      /** Format: date-time */
      salesEndsAt: string;
      /** Format: date-time */
      admissionStartsAt: string;
      /** Format: date-time */
      admissionEndsAt: string;
      /** @enum {string} */
      currency: 'EUR';
      categories: {
        id: string;
        name: string;
        priceMinor: number;
      }[];
      layout: {
        rows: number;
        columns: number;
        defaultCategoryId: string;
        overrides: {
          sectorId?: string;
          row: number;
          number: number;
          categoryId: string;
          disabled: boolean;
        }[];
        map?: components['schemas']['VenueMap'];
      };
    };
    Publication: {
      /** Format: uuid */
      eventId: string;
      /** @constant */
      version: 1;
      /** @enum {string} */
      state: 'PROVISIONING' | 'PUBLISHED' | 'FAILED';
      snapshotHash: string;
      /** Format: date-time */
      requestedAt: string;
      /** Format: date-time */
      publishedAt: string | null;
      desiredPaused: boolean;
      acknowledgedPaused: boolean;
      commandVersion: number;
      acknowledgedVersion: number;
      attempt: number;
      /** @enum {string|null} */
      failureCode: 'SNAPSHOT_CONFLICT' | 'INVALID_SNAPSHOT' | null;
    };
    PublicEvent: {
      /** Format: uuid */
      id: string;
      title: string;
      description: string;
      city: string;
      address: string;
      timeZone: string;
      localDate: string;
      currency: string;
      /** Format: uuid */
      coverId: string | null;
      /** Format: date-time */
      startsAt: string;
      /** Format: date-time */
      endsAt: string;
      minPriceMinor: number;
      capacity: number;
    };
    PublicEventPage: {
      events: components['schemas']['PublicEvent'][];
      total: number;
      page: number;
      pageSize: number;
      pages: number;
    };
    SalesMetrics: {
      capacity: number;
      soldSeats: number;
      heldSeats: number;
      availableSeats: number;
      confirmedOrders: number;
      revenueMinor: number;
      paidMinor: number;
      refundedMinor: number;
      netMinor: number;
    };
    SalesEventStatistics: {
      /** Format: uuid */
      id: string;
      title: string;
      /** Format: date-time */
      startsAt: string;
      /** Format: date-time */
      updatedAt: string | null;
      capacity: number;
      soldSeats: number;
      heldSeats: number;
      availableSeats: number;
      confirmedOrders: number;
      revenueMinor: number;
      paidMinor: number;
      refundedMinor: number;
      netMinor: number;
    };
    SalesStatistics: {
      /** @enum {string} */
      currency: 'EUR';
      /** Format: date */
      from: string;
      /** Format: date */
      to: string;
      /** Format: date-time */
      asOf: string;
      /** Format: date-time */
      lastUpdatedAt: string | null;
      totals: components['schemas']['SalesMetrics'];
      events: components['schemas']['SalesEventStatistics'][];
      series: {
        /** Format: date */
        date: string;
        confirmedOrders: number;
        revenueMinor: number;
      }[];
      total: number;
      page: number;
      pageSize: number;
      pages: number;
    };
    VenueMap: {
      /** @constant */
      version: 1;
      width: number;
      height: number;
      /** @description Settori della sala: una forma nella mappa generale (curva attorno al palco o rettangolare), con file e posti per fila. Assente nelle piantine create prima dei settori. */
      sectors?: {
        id: string;
        label: string;
        rows: number;
        /** @description Posti della fila più lunga. */
        columns: number;
        /** @description Posti di ogni fila, dalla prima. Assente quando ogni fila ha `columns` posti. */
        rowSeats?: number[];
        /** @description Settore curvo: file ad arco con lo stesso centro, di solito il centro del palco. Angoli in gradi: 0 a destra del centro, 90 sotto, 180 a sinistra. */
        shape?: {
          /** @constant */
          kind: 'arc';
          cx: number;
          cy: number;
          radius: number;
          start: number;
          end: number;
          rowSpacing: number;
          seatSpacing: number;
        };
      }[];
      seats: {
        seatId: string;
        x: number;
        y: number;
        rotation: number;
      }[];
      features: {
        id: string;
        /** @enum {string} */
        kind: 'stage' | 'sector' | 'aisle';
        label: string;
        x: number;
        y: number;
        width: number;
        height: number;
        /**
         * @description curved: lato dritto in alto e lato curvo verso il pubblico, come un palco di teatro.
         * @enum {string}
         */
        shape?: 'rect' | 'curved';
      }[];
    };
    PublicSale: {
      /** Format: uuid */
      id: string;
      /** @enum {string} */
      currency: 'EUR';
      /** @enum {string} */
      state: 'SCHEDULED' | 'OPEN' | 'PAUSED' | 'CLOSED';
      paused: boolean;
      commandVersion: number;
      seats: {
        seatId: string;
        /** @description Nome del settore; vuoto nelle sale senza settori. */
        sectorName: string;
        categoryId: string;
        categoryName: string;
        row: number;
        number: number;
        priceMinor: number;
        /** @enum {string} */
        state: 'AVAILABLE' | 'HELD' | 'SOLD';
      }[];
      /** Format: date-time */
      serverNow: string;
      /** Format: date-time */
      salesStartsAt: string;
      /** Format: date-time */
      salesEndsAt: string;
      seatMap?: components['schemas']['VenueMap'] | null;
    };
    Order: {
      /** Format: uuid */
      id: string;
      /** Format: uuid */
      saleId: string;
      title: string;
      /** @enum {string} */
      currency: 'EUR';
      totalMinor: number;
      /** @enum {string} */
      state: 'HELD' | 'CONFIRMED' | 'EXPIRED' | 'CANCELLED' | 'REFUNDED';
      /** Format: date-time */
      createdAt: string;
      /** Format: date-time */
      expiresAt: string;
      /** Format: date-time */
      serverNow: string;
      items: {
        seatId: string;
        sectorName: string;
        categoryName: string;
        row: number;
        number: number;
        priceMinor: number;
      }[];
      refund?: components['schemas']['OrderRefund'] | null;
    };
    OrderList: {
      items: components['schemas']['Order'][];
      total: number;
      page: number;
      pageSize: number;
      /** Format: date-time */
      serverNow: string;
    };
    ReserveOrder: {
      /** Format: uuid */
      saleId: string;
      seatIds: string[];
    };
    PaymentOrder: {
      /** Format: uuid */
      orderId: string;
      buyerSubject: string;
      amountMinor: number;
      /** @constant */
      currency: 'EUR';
      /** Format: date-time */
      expiresAt: string;
      /** Format: date-time */
      serverNow: string;
      /** @enum {unknown} */
      state: 'HELD' | 'CONFIRMED' | 'EXPIRED' | 'CANCELLED' | 'REFUNDED';
    };
    OrderRefund: {
      /** Format: uuid */
      id: string;
      /** Format: uuid */
      orderId: string;
      reason: string;
      /** @enum {unknown} */
      state: 'FENCING' | 'PENDING' | 'REQUIRES_REVIEW' | 'REJECTED' | 'SUCCEEDED';
      code: string | null;
      /** Format: date-time */
      createdAt: string;
      /** Format: date-time */
      updatedAt: string;
      /** Format: date-time */
      completedAt: string | null;
    };
    OrganizerOrder: components['schemas']['Order'] & {
      /** @description Chi ha comprato (UC-REP-01). Null se l'ordine è precedente o l'account non ha il dato. */
      customer: {
        firstName: string | null;
        lastName: string | null;
        email: string | null;
      };
      /** Format: date-time */
      refundDeadline: string;
      canRequestRefund: boolean;
    };
    OrganizerOrderList: {
      orders: components['schemas']['OrganizerOrder'][];
      total: number;
      page: number;
      pageSize: number;
      pages: number;
      /** Format: date-time */
      serverNow: string;
    };
    Identity: {
      sub: string;
      email: string;
      emailVerified: boolean;
      name: string;
      /** @description False se mancano nome o cognome: il sito li chiede in /completa-profilo. */
      profileComplete?: boolean;
      /** @description Ruoli dell'account (customer, organizer, staff, admin…): dicono al sito quale area mostrare. */
      roles?: string[];
      /** @description True con la password temporanea: il sito chiede subito una password nuova (/cambia-password). */
      passwordChangeRequired?: boolean;
      /** @description Codice dell'addetto, visibile all'addetto (UC-STF-01). */
      staffCode?: string;
    };
    Session:
      | {
          user: null;
        }
      | {
          user: components['schemas']['Identity'];
          csrfToken: string;
        };
    UpdateFrame: {
      /** @enum {string} */
      kind: 'ready' | 'changed' | 'heartbeat';
    };
    OpsAccess: {
      canRecover: boolean;
    };
    OpsIssue: {
      id: string;
      /** @enum {string} */
      kind: 'payment' | 'refund' | 'webhook' | 'mail';
      state: string;
      code: string | null;
      /** Format: uuid */
      orderId: string | null;
      /** Format: date-time */
      recordedAt: string;
      traceId: string | null;
    };
    OpsPage: {
      items: components['schemas']['OpsIssue'][];
      nextCursor: string | null;
    };
    OpsOverview: {
      sources: (components['schemas']['OpsPage'] & {
        /** @enum {string} */
        service: 'payments' | 'catalog';
        available: boolean;
      })[];
    };
    OpsAction: {
      /** Format: uuid */
      key: string;
      actor: string;
      /** @enum {string} */
      actorType: 'HUMAN' | 'SERVICE';
      reason: string | null;
      /** Format: date-time */
      createdAt: string;
      traceId: string | null;
    };
    OpsOrder: {
      id: string;
      saleId: string;
      state: string;
      totalMinor: number;
      currency: string;
      seatCount: number;
    };
    OpsDetail: {
      issue: components['schemas']['OpsIssue'];
      version: string;
      recoverable: boolean;
      facts: {
        amountMinor?: number;
        currency?: string;
        bookingState?: string;
        attempts: number;
        nextRunAt: string | null;
      };
      actions: components['schemas']['OpsAction'][];
      order: components['schemas']['OpsOrder'] | null;
      /** @enum {string} */
      orderStatus: 'available' | 'missing' | 'unavailable' | 'none';
      traceUrl: string | null;
    };
    OpsRecovery: {
      reason: string;
      version: string;
    };
    OpsError: {
      code: string;
      message: string;
      requestId: string;
      retryable: boolean;
      fieldErrors?: {
        [key: string]: string[];
      };
    };
    SearchPage: {
      events: {
        /** Format: uuid */
        id: string;
        title: string;
        description: string;
        city: string;
        address: string;
        timeZone: string;
        /** Format: date-time */
        startsAt: string;
        /** Format: date-time */
        endsAt: string;
        /** Format: date */
        localDate: string;
        minPriceMinor: number;
        /** @constant */
        currency: 'EUR';
        capacity: number;
        coverId: string | null;
      }[];
      total: number;
      page: number;
      pageSize: number;
      pages: number;
      facets: {
        cities: {
          value: string;
          count: number;
        }[];
        price: {
          min: number | null;
          max: number | null;
        };
      };
      /** @enum {string} */
      source: 'search' | 'catalog';
      limited: boolean;
      searchProof?: string;
    };
    SearchSuggestions: {
      suggestions: {
        /** Format: uuid */
        id: string;
        title: string;
        city: string;
      }[];
      limited: boolean;
    };
    PaymentAttemptReference: {
      /** Format: uuid */
      attemptId: string;
      /** Format: uuid */
      orderId: string;
    };
    PaymentStatus: {
      /** Format: uuid */
      attemptId: string;
      /** Format: uuid */
      orderId: string;
      /** @enum {unknown} */
      provider: 'fake' | 'stripe';
      /** @enum {unknown} */
      state:
        | 'CREATED'
        | 'REQUIRES_ACTION'
        | 'PROCESSING'
        | 'SUCCEEDED'
        | 'CANCELLED'
        | 'NEEDS_RECONCILIATION'
        | 'REQUIRES_REVIEW';
      /** @enum {unknown} */
      bookingState: 'PENDING' | 'CONFIRMED' | 'REFUND_PENDING' | 'REFUNDED' | 'REQUIRES_REVIEW';
      amountMinor: number;
      /** @constant */
      currency: 'EUR';
      /** @enum {unknown} */
      refundState: 'PENDING' | 'UNKNOWN' | 'SUCCEEDED' | 'REQUIRES_REVIEW' | null;
      reviewCode: string | null;
      canPay: boolean;
      clientSecret: string | null;
      publishableKey: string | null;
    };
    PaymentAccepted: {
      /** @constant */
      accepted: true;
    };
    TicketVerificationInput: {
      /** Format: uuid */
      eventId: string;
      /** @description Il codice del biglietto: quello del QR o quello stampato sotto il QR. */
      credential: string;
    };
    CheckInInput: {
      /**
       * Format: uuid
       * @description Scelto dal dispositivo; resta lo stesso quando la richiesta si ripete.
       */
      requestId: string;
      /** Format: uuid */
      eventId: string;
      /** @description Il codice del biglietto: quello del QR o quello stampato sotto il QR. */
      credential: string;
    };
    CheckInResponse: {
      /** @enum {string} */
      result:
        'ADMITTED' | 'VALID' | 'ALREADY_USED' | 'WRONG_EVENT' | 'INVALID_TICKET' | 'WINDOW_CLOSED';
      /** @description true se è l’esito originale di una richiesta ripetuta (UC-ACS-03, flusso 1b). */
      recovered: boolean;
      /** Format: date-time */
      checkedAt: string;
      /** @description Orari dei varchi, quando sono chiusi. */
      window: {
        /** Format: date-time */
        opensAt: string;
        /** Format: date-time */
        closesAt: string;
      } | null;
      /** @description Categoria e posto, senza dati di chi ha comprato. */
      ticket: {
        categoryName: string;
        sectorName: string;
        row: number;
        number: number;
      } | null;
      /** @description Data, ora e codice dell’addetto dell’ingresso. */
      entry: {
        /** Format: date-time */
        at: string;
        staffCode: string;
      } | null;
    };
    /** @description Finestra di ingresso: dall’apertura dei varchi (inclusa) alla fine dell’evento (esclusa). */
    AdmissionWindowView: {
      /** Format: date-time */
      opensAt: string;
      /** Format: date-time */
      closesAt: string;
      open: boolean;
    };
    AssignedEvent: {
      /** Format: uuid */
      eventId: string;
      title: string;
      /** @enum {string} */
      state: 'BOZZA' | 'PUBBLICATO' | 'IN_CORSO' | 'CONCLUSO';
      /** Format: date-time */
      startsAt: string;
      /** Format: date-time */
      endsAt: string;
      timeZone: string;
      city: string;
      address: string;
      window: components['schemas']['AdmissionWindowView'];
    };
    AssignedEventList: {
      events: components['schemas']['AssignedEvent'][];
    };
    EventStaffMember: {
      userId: string;
      staffCode: string;
      givenName: string;
      familyName: string;
      /** Format: email */
      email: string;
      active: boolean;
    };
    EventStaff: {
      event: {
        /** Format: uuid */
        eventId: string;
        title: string;
        /** @enum {string} */
        state: 'BOZZA' | 'PUBBLICATO' | 'IN_CORSO' | 'CONCLUSO';
        /** Format: date-time */
        startsAt: string | null;
        /** Format: date-time */
        endsAt: string | null;
        /** @description true per gli eventi conclusi. */
        readOnly: boolean;
      };
      assigned: components['schemas']['EventStaffMember'][];
      /** @description Addetti attivi dell’organizzatore non ancora assegnati. */
      available: components['schemas']['EventStaffMember'][];
    };
    OrderTicket: {
      /** Format: uuid */
      id: string;
      sectorName: string;
      row: number;
      number: number;
      categoryName: string;
      /** @enum {string} */
      status: 'EMESSO' | 'UTILIZZATO';
      /** Format: date-time */
      usedAt: string | null;
    };
    /** @description Credenziali temporanee, mostrate una sola volta. */
    TemporaryCredentials: {
      /** Format: email */
      email: string;
      /** @description Mostrata una sola volta: va cambiata al primo accesso. */
      temporaryPassword: string;
    };
    OrganizerManager: {
      userId: string;
      /** Format: email */
      email: string;
      givenName: string;
      familyName: string;
    };
    Organizer: {
      /** Format: uuid */
      id: string;
      name: string;
      /** Format: email */
      contactEmail: string;
      manager: components['schemas']['OrganizerManager'];
      /** Format: date-time */
      createdAt: string;
    };
    OrganizerInput: {
      name: string;
      /** Format: email */
      contactEmail: string;
      manager: {
        givenName: string;
        familyName: string;
        /** Format: email */
        email: string;
      };
    };
    OrganizerUpdate: {
      name: string;
      /** Format: email */
      contactEmail: string;
    };
    OrganizerRegistered: {
      organizer: components['schemas']['Organizer'];
      credentials: components['schemas']['TemporaryCredentials'];
    };
    StaffMember: {
      userId: string;
      staffCode: string;
      /** Format: email */
      email: string;
      givenName: string;
      familyName: string;
      active: boolean;
    };
    StaffInput: {
      givenName: string;
      familyName: string;
      /** Format: email */
      email: string;
    };
    StaffUpdate: {
      givenName: string;
      familyName: string;
    };
    StaffCreated: {
      member: components['schemas']['StaffMember'];
      credentials: components['schemas']['TemporaryCredentials'];
    };
  };
  responses: never;
  parameters: {
    TicketId: string;
    TicketOrderId: string;
  };
  requestBodies: never;
  headers: never;
  pathItems: never;
}
export type $defs = Record<string, never>;
export interface operations {
  listOrganizations: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Success */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': {
            organizations: components['schemas']['Organization'][];
          };
        };
      };
      /** @description Request failed */
      default: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
    };
  };
  getOrganization: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        id: string;
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Success */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['Organization'];
        };
      };
      /** @description Request failed */
      default: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
    };
  };
  listAudit: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        id: string;
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Success */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': {
            entries: components['schemas']['AuditEntry'][];
          };
        };
      };
      /** @description Request failed */
      default: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
    };
  };
  listMembers: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        id: string;
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Success */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': {
            members: components['schemas']['Member'][];
          };
        };
      };
      /** @description Request failed */
      default: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
    };
  };
  listDrafts: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        id: string;
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Success */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': {
            events: components['schemas']['Draft'][];
          };
        };
      };
      /** @description Request failed */
      default: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
    };
  };
  createDraft: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        id: string;
      };
      cookie?: never;
    };
    requestBody: {
      content: {
        'application/json': components['schemas']['DraftInput'];
      };
    };
    responses: {
      /** @description Success */
      201: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['Draft'];
        };
      };
      /** @description Request failed */
      default: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
    };
  };
  getDraft: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        id: string;
        eventId: string;
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Success */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['Draft'];
        };
      };
      /** @description Request failed */
      default: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
    };
  };
  updateDraft: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        id: string;
        eventId: string;
      };
      cookie?: never;
    };
    requestBody: {
      content: {
        'application/json': components['schemas']['DraftInput'];
      };
    };
    responses: {
      /** @description Success */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['Draft'];
        };
      };
      /** @description Request failed */
      default: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
    };
  };
  configureDraft: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        id: string;
        eventId: string;
      };
      cookie?: never;
    };
    requestBody: {
      content: {
        'application/json': {
          revision: number;
          configuration: components['schemas']['EventConfiguration'];
        };
      };
    };
    responses: {
      /** @description Success */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['Draft'];
        };
      };
      /** @description Request failed */
      default: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
    };
  };
  previewCover: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        id: string;
        eventId: string;
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Validated WebP image */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'image/webp': Blob;
        };
      };
      /** @description Request failed */
      default: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
    };
  };
  uploadCover: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        id: string;
        eventId: string;
      };
      cookie?: never;
    };
    requestBody: {
      content: {
        'multipart/form-data': {
          /** Format: binary */
          file: Blob;
        };
      };
    };
    responses: {
      /** @description Success */
      201: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['Draft'];
        };
      };
      /** @description Request failed */
      default: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
    };
  };
  publicCover: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        id: string;
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Validated WebP image */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'image/webp': Blob;
        };
      };
      /** @description Request failed */
      default: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
    };
  };
  publishEvent: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        id: string;
        eventId: string;
      };
      cookie?: never;
    };
    requestBody: {
      content: {
        'application/json': {
          revision: number;
        };
      };
    };
    responses: {
      /** @description Publication requested or existing publication */
      201: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['Publication'];
        };
      };
      /** @description Request failed */
      default: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
    };
  };
  changeSaleAvailability: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        id: string;
        eventId: string;
      };
      cookie?: never;
    };
    requestBody: {
      content: {
        'application/json': {
          paused: boolean;
          expectedVersion: number;
        };
      };
    };
    responses: {
      /** @description Publication requested or existing publication */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['Publication'];
        };
      };
      /** @description Request failed */
      default: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
    };
  };
  listPublicEvents: {
    parameters: {
      query?: {
        q?: string;
        city?: string;
        from?: string;
        to?: string;
        page?: number;
        pageSize?: number;
      };
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Success */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['PublicEventPage'];
        };
      };
      /** @description Request failed */
      default: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
    };
  };
  getPublicEvent: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        id: string;
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Success */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['PublicEvent'];
        };
      };
      /** @description Request failed */
      default: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
    };
  };
  retryPublication: {
    parameters: {
      query?: never;
      header: {
        'Idempotency-Key': string;
      };
      path: {
        id: string;
        eventId: string;
      };
      cookie?: never;
    };
    requestBody: {
      content: {
        'application/json': {
          expectedAttempt: number;
        };
      };
    };
    responses: {
      /** @description Publication requested or existing publication */
      201: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['Publication'];
        };
      };
      /** @description Request failed */
      default: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
    };
  };
  getSalesStatistics: {
    parameters: {
      query?: {
        eventId?: string;
        from?: string;
        to?: string;
        page?: number;
        pageSize?: number;
      };
      header?: never;
      path: {
        id: string;
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Success */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['SalesStatistics'];
        };
      };
      /** @description Request failed */
      default: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
    };
  };
  listPublishedEventCounts: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Success */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': {
            organizations: {
              /** Format: uuid */
              organizationId: string;
              publishedEvents: number;
            }[];
          };
        };
      };
      /** @description Request failed */
      default: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
    };
  };
  getPublicSale: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        id: string;
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Success */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['PublicSale'];
        };
      };
      /** @description Request failed */
      default: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
    };
  };
  listMyOrders: {
    parameters: {
      query?: {
        page?: number;
        saleId?: string;
      };
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Success */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['OrderList'];
        };
      };
      /** @description Request failed */
      default: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
    };
  };
  reserveOrder: {
    parameters: {
      query?: never;
      header: {
        'Idempotency-Key': string;
      };
      path?: never;
      cookie?: never;
    };
    requestBody: {
      content: {
        'application/json': components['schemas']['ReserveOrder'];
      };
    };
    responses: {
      /** @description Success */
      201: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['Order'];
        };
      };
      /** @description Request failed */
      default: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
    };
  };
  getMyOrder: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        id: string;
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Success */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['Order'];
        };
      };
      /** @description Request failed */
      default: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
    };
  };
  cancelMyOrder: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        id: string;
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Success */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['Order'];
        };
      };
      /** @description Request failed */
      default: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
    };
  };
  getOrganizerOrders: {
    parameters: {
      query?: {
        page?: number;
      };
      header?: never;
      path: {
        organizationId: string;
        eventId: string;
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Success */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['OrganizerOrderList'];
        };
      };
      /** @description Request failed */
      default: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
    };
  };
  getSession: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Success */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['Session'];
        };
      };
      /** @description Request failed */
      default: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
    };
  };
  logout: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Success */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': {
            /** Format: uri */
            logoutUrl: string;
          };
        };
      };
      /** @description Request failed */
      default: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
    };
  };
  login: {
    parameters: {
      query?: {
        returnTo?: string;
      };
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Redirect to the sign-in page (/accedi) */
      302: {
        headers: {
          [name: string]: unknown;
        };
        content?: never;
      };
      /** @description Request failed */
      default: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
    };
  };
  subscribeSaleUpdates: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        id: string;
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description SSE update frames; ready requires a fresh API snapshot. No replay is promised. */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'text/event-stream': string;
        };
      };
      /** @description Connection denied or temporarily unavailable */
      default: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
    };
  };
  subscribeOrderUpdates: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        id: string;
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description SSE update frames; ready requires a fresh API snapshot. No replay is promised. */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'text/event-stream': string;
        };
      };
      /** @description Connection denied or temporarily unavailable */
      default: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
    };
  };
  subscribeOrganizerOrderUpdates: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        organizationId: string;
        eventId: string;
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description SSE update frames; ready requires a fresh API snapshot. No replay is promised. */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'text/event-stream': string;
        };
      };
      /** @description Connection denied or temporarily unavailable */
      default: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
    };
  };
  operatorAccess: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Verified operator capabilities */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['OpsAccess'];
        };
      };
      /** @description Operator request rejected or temporarily unavailable */
      401: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['OpsError'];
        };
      };
      /** @description Operator request rejected or temporarily unavailable */
      403: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['OpsError'];
        };
      };
      /** @description Operator request rejected or temporarily unavailable */
      404: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['OpsError'];
        };
      };
      /** @description Operator request rejected or temporarily unavailable */
      409: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['OpsError'];
        };
      };
      /** @description Operator request rejected or temporarily unavailable */
      422: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['OpsError'];
        };
      };
      /** @description Operator request rejected or temporarily unavailable */
      503: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['OpsError'];
        };
      };
    };
  };
  operatorOverview: {
    parameters: {
      query?: {
        limit?: number;
        kind?: 'payment' | 'refund' | 'webhook' | 'mail';
        orderId?: string;
        cursor?: string;
      };
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Operator view */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['OpsOverview'];
        };
      };
      /** @description Operator request rejected or temporarily unavailable */
      401: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['OpsError'];
        };
      };
      /** @description Operator request rejected or temporarily unavailable */
      403: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['OpsError'];
        };
      };
      /** @description Operator request rejected or temporarily unavailable */
      404: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['OpsError'];
        };
      };
      /** @description Operator request rejected or temporarily unavailable */
      409: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['OpsError'];
        };
      };
      /** @description Operator request rejected or temporarily unavailable */
      422: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['OpsError'];
        };
      };
      /** @description Operator request rejected or temporarily unavailable */
      503: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['OpsError'];
        };
      };
    };
  };
  operatorIssues: {
    parameters: {
      query?: {
        limit?: number;
        kind?: 'payment' | 'refund' | 'webhook' | 'mail';
        orderId?: string;
        cursor?: string;
      };
      header?: never;
      path: {
        service: 'payments' | 'catalog';
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Operator view */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['OpsPage'];
        };
      };
      /** @description Operator request rejected or temporarily unavailable */
      401: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['OpsError'];
        };
      };
      /** @description Operator request rejected or temporarily unavailable */
      403: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['OpsError'];
        };
      };
      /** @description Operator request rejected or temporarily unavailable */
      404: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['OpsError'];
        };
      };
      /** @description Operator request rejected or temporarily unavailable */
      409: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['OpsError'];
        };
      };
      /** @description Operator request rejected or temporarily unavailable */
      422: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['OpsError'];
        };
      };
      /** @description Operator request rejected or temporarily unavailable */
      503: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['OpsError'];
        };
      };
    };
  };
  operatorDetail: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        service: 'payments' | 'catalog';
        kind: 'payment' | 'refund' | 'webhook' | 'mail';
        id: string;
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Sanitized operator case and authoritative action history */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['OpsDetail'];
        };
      };
      /** @description Operator request rejected or temporarily unavailable */
      401: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['OpsError'];
        };
      };
      /** @description Operator request rejected or temporarily unavailable */
      403: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['OpsError'];
        };
      };
      /** @description Operator request rejected or temporarily unavailable */
      404: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['OpsError'];
        };
      };
      /** @description Operator request rejected or temporarily unavailable */
      409: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['OpsError'];
        };
      };
      /** @description Operator request rejected or temporarily unavailable */
      422: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['OpsError'];
        };
      };
      /** @description Operator request rejected or temporarily unavailable */
      503: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['OpsError'];
        };
      };
    };
  };
  operatorRecover: {
    parameters: {
      query?: never;
      header: {
        'idempotency-key': string;
      };
      path: {
        service: 'payments' | 'catalog';
        kind: 'payment' | 'refund' | 'webhook' | 'mail';
        id: string;
      };
      cookie?: never;
    };
    requestBody: {
      content: {
        'application/json': components['schemas']['OpsRecovery'];
      };
    };
    responses: {
      /** @description Recovery accepted; final state is read from the case */
      202: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': {
            /** @enum {boolean} */
            accepted: true;
          };
        };
      };
      /** @description Operator request rejected or temporarily unavailable */
      401: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['OpsError'];
        };
      };
      /** @description Operator request rejected or temporarily unavailable */
      403: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['OpsError'];
        };
      };
      /** @description Operator request rejected or temporarily unavailable */
      404: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['OpsError'];
        };
      };
      /** @description Operator request rejected or temporarily unavailable */
      409: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['OpsError'];
        };
      };
      /** @description Operator request rejected or temporarily unavailable */
      422: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['OpsError'];
        };
      };
      /** @description Operator request rejected or temporarily unavailable */
      503: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['OpsError'];
        };
      };
    };
  };
  searchEvents: {
    parameters: {
      query?: {
        q?: string;
        city?: string;
        from?: string;
        to?: string;
        minPriceMinor?: number;
        maxPriceMinor?: number;
        sort?: 'relevance' | 'date' | 'price_asc' | 'price_desc';
        page?: number;
        pageSize?: number;
      };
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Public discovery result */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['SearchPage'];
        };
      };
      /** @description Invalid query */
      422: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
      /** @description Search temporarily unavailable */
      503: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
    };
  };
  suggestEvents: {
    parameters: {
      query?: {
        q?: string;
        city?: string;
        from?: string;
        to?: string;
        minPriceMinor?: number;
        maxPriceMinor?: number;
        sort?: 'relevance' | 'date' | 'price_asc' | 'price_desc';
        page?: number;
        pageSize?: number;
      };
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Public discovery result */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['SearchSuggestions'];
        };
      };
      /** @description Invalid query */
      422: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
      /** @description Search temporarily unavailable */
      503: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
    };
  };
  createPaymentAttempt: {
    parameters: {
      query?: never;
      header: {
        'Idempotency-Key': string;
      };
      path: {
        id: string;
      };
      cookie?: never;
    };
    requestBody: {
      content: {
        'application/json': Record<string, never>;
      };
    };
    responses: {
      /** @description Success */
      202: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['PaymentAttemptReference'];
        };
      };
    };
  };
  getPaymentStatus: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        id: string;
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Success */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['PaymentStatus'];
        };
      };
    };
  };
  confirmFakePayment: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        id: string;
      };
      cookie?: never;
    };
    requestBody: {
      content: {
        'application/json': {
          /** @enum {unknown} */
          outcome: 'success' | 'decline' | 'processing';
        };
      };
    };
    responses: {
      /** @description Success */
      202: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['PaymentAccepted'];
        };
      };
    };
  };
  receiveStripeWebhook: {
    parameters: {
      query?: never;
      header: {
        'Stripe-Signature': string;
      };
      path?: never;
      cookie?: never;
    };
    requestBody: {
      content: {
        'application/json': Record<string, never>;
      };
    };
    responses: {
      /** @description Verified event durably recorded */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content?: never;
      };
      /** @description Invalid signature, event or environment */
      400: {
        headers: {
          [name: string]: unknown;
        };
        content?: never;
      };
    };
  };
  registerEntry: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody: {
      content: {
        'application/json': components['schemas']['CheckInInput'];
      };
    };
    responses: {
      /** @description Esito della registrazione (o quello originale, se la richiesta si ripete) */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['CheckInResponse'];
        };
      };
      /** @description Addetto non assegnato all’evento */
      403: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
      /** @description requestId già usato per un altro biglietto */
      409: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
    };
  };
  verifyTicket: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody: {
      content: {
        'application/json': components['schemas']['TicketVerificationInput'];
      };
    };
    responses: {
      /** @description Esito della verifica */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['CheckInResponse'];
        };
      };
      /** @description Addetto non assegnato all’evento */
      403: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
    };
  };
  listAssignedEvents: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Eventi pubblicati o in corso, in ordine di data */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['AssignedEventList'];
        };
      };
    };
  };
  getAssignedEvent: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        eventId: string;
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description L’evento assegnato */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['AssignedEvent'];
        };
      };
      /** @description Assegnazione revocata o evento non più aperto allo staff */
      403: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
    };
  };
  getEventStaff: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        organizerId: string;
        eventId: string;
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Addetti assegnati e addetti assegnabili */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['EventStaff'];
        };
      };
      /** @description Evento non trovato */
      404: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
    };
  };
  assignEventStaff: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        organizerId: string;
        eventId: string;
        userId: string;
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Lo staff dell’evento aggiornato */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['EventStaff'];
        };
      };
      /** @description Evento o addetto non trovato */
      404: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
      /** @description Evento concluso o addetto disattivato */
      409: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
    };
  };
  unassignEventStaff: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        organizerId: string;
        eventId: string;
        userId: string;
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Lo staff dell’evento aggiornato */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['EventStaff'];
        };
      };
      /** @description Evento non trovato */
      404: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
      /** @description Evento concluso */
      409: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
    };
  };
  listOrderTickets: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        id: components['parameters']['TicketOrderId'];
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description I biglietti dell’ordine, solo per chi l’ha comprato (UC-ACQ-05) */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': {
            tickets: components['schemas']['OrderTicket'][];
          };
        };
      };
      /** @description Nessun biglietto di questo ordine per questo cliente (o non ancora emessi) */
      404: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
    };
  };
  getManualTicketCode: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        id: components['parameters']['TicketOrderId'];
        ticketId: components['parameters']['TicketId'];
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Il codice del biglietto, da mostrare se il QR non si legge */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': {
            code: string;
          };
        };
      };
    };
  };
  getOrderTicketQr: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        id: components['parameters']['TicketOrderId'];
        ticketId: components['parameters']['TicketId'];
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Il QR del biglietto (immagine privata, non salvata in cache) */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'image/png': Blob;
        };
      };
      /** @description Biglietto non trovato per questo cliente */
      404: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
    };
  };
  listOrganizers: {
    parameters: {
      query?: {
        q?: string;
      };
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Success */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': {
            organizers: components['schemas']['Organizer'][];
          };
        };
      };
      /** @description Request failed */
      default: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
    };
  };
  registerOrganizer: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody: {
      content: {
        'application/json': components['schemas']['OrganizerInput'];
      };
    };
    responses: {
      /** @description Success */
      201: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['OrganizerRegistered'];
        };
      };
      /** @description Request failed */
      default: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
    };
  };
  getOrganizer: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        organizerId: string;
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Success */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['Organizer'];
        };
      };
      /** @description Request failed */
      default: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
    };
  };
  updateOrganizer: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        organizerId: string;
      };
      cookie?: never;
    };
    requestBody: {
      content: {
        'application/json': components['schemas']['OrganizerUpdate'];
      };
    };
    responses: {
      /** @description Success */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['Organizer'];
        };
      };
      /** @description Request failed */
      default: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
    };
  };
  listStaff: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Success */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': {
            staff: components['schemas']['StaffMember'][];
          };
        };
      };
      /** @description Request failed */
      default: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
    };
  };
  createStaff: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody: {
      content: {
        'application/json': components['schemas']['StaffInput'];
      };
    };
    responses: {
      /** @description Success */
      201: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['StaffCreated'];
        };
      };
      /** @description Request failed */
      default: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
    };
  };
  renameStaff: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        userId: string;
      };
      cookie?: never;
    };
    requestBody: {
      content: {
        'application/json': components['schemas']['StaffUpdate'];
      };
    };
    responses: {
      /** @description Success */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['StaffMember'];
        };
      };
      /** @description Request failed */
      default: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
    };
  };
  deactivateStaff: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        userId: string;
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Success */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['StaffMember'];
        };
      };
      /** @description Request failed */
      default: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
    };
  };
  reactivateStaff: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        userId: string;
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Success */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['StaffMember'];
        };
      };
      /** @description Request failed */
      default: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
    };
  };
}
