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
  '/api/v1/organizations/{id}/venues': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    /** @description UC-EVT-01, flusso 3b: luoghi già usati dall’organizzatore. */
    get: operations['listVenues'];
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
    get: operations['listOrganizerEvents'];
    put?: never;
    /** @description UC-EVT-01: l’evento nasce in Bozza e può essere incompleto. */
    post: operations['createEvent'];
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
    get: operations['getOrganizerEvent'];
    put?: never;
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    /** @description UC-EVT-02: titolo, descrizione e categoria. */
    patch: operations['updateEvent'];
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
    /** @description Luogo, date, categorie di biglietto e posti. Se l’evento è in vendita la modifica resta in attesa (saleChange) finché Reservation non la applica o la rifiuta. */
    put: operations['configureEvent'];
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
  '/api/v1/organizations/{id}/events/{eventId}/publication': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    /** @description UC-EVT-04, passi 2-3: cosa manca per pubblicare, oppure il riepilogo da confermare. */
    get: operations['checkPublication'];
    put?: never;
    post: operations['publishEvent'];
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
  '/api/v1/event-categories': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    /** @description Le categorie che un organizzatore può scegliere: solo quelle attive. */
    get: operations['listActiveCategories'];
    put?: never;
    post?: never;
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
  '/api/v1/events': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    /** @description UC-CAT-01: eventi Pubblicati e In corso. Il sito usa la ricerca del gateway, che chiama questa. */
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
    /** @description UC-CAT-01, passo 5. */
    get: operations['getPublicEvent'];
    put?: never;
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/v1/admin/categories': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    /** @description UC-ADM-02. */
    get: operations['listCategories'];
    put?: never;
    post: operations['createCategory'];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/v1/admin/categories/{categoryId}': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    put?: never;
    post?: never;
    /** @description Solo se nessun evento già pubblicato la usa. */
    delete: operations['deleteCategory'];
    options?: never;
    head?: never;
    patch: operations['updateCategory'];
    trace?: never;
  };
  '/api/v1/admin/categories/{categoryId}/deactivate': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    put?: never;
    post: operations['deactivateCategory'];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/v1/admin/categories/{categoryId}/reactivate': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    put?: never;
    post: operations['reactivateCategory'];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/v1/admin/events': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    /** @description UC-ADM-04: eventi di tutti gli organizzatori, mai le bozze. */
    get: operations['searchPlatformEvents'];
    put?: never;
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/v1/admin/events/{eventId}': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get: operations['getPlatformEvent'];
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
  '/api/v1/organizations/{id}/page': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get: operations['getOrganizerPage'];
    put: operations['saveOrganizerPage'];
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/v1/organizations/{id}/ticket-template': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get: operations['getTicketTemplate'];
    put: operations['saveTicketTemplate'];
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/v1/organizations/{id}/images/{kind}': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    put?: never;
    post: operations['uploadOrganizerImage'];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/v1/organizers/{id}/page': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get: operations['getPublicOrganizerPage'];
    put?: never;
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/v1/organizers/{id}/ticket-template': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get: operations['getPublicTicketTemplate'];
    put?: never;
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/v1/organizer-images/{id}': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get: operations['publicOrganizerImage'];
    put?: never;
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/v1/organizations/{id}/events/{eventId}/draft-configuration': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    /** @description Bozza incompleta di luogo, date e categorie: si salva quello che c’è, dopo aver controllato i dati presenti. Vale finché l’evento non è pubblicato. */
    put: operations['configureEventDraft'];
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
  '/api/v1/reservations': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    /** @description Le prenotazioni in corso del cliente. */
    get: operations['listMyReservations'];
    put?: never;
    /** @description Prenota posti scelti sulla mappa, oppure una quantità per categoria (UC-ACQ-01, UC-ACQ-02). Se data, luogo o prezzi sono cambiati rispetto a quelli confermati risponde 409 (EVENT_CHANGED, PRICE_CHANGED) e non prenota. */
    post: operations['createReservation'];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/v1/reservations/{id}': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get: operations['getReservation'];
    put?: never;
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/v1/reservations/{id}/cancel': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    put?: never;
    post: operations['cancelReservation'];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/v1/organizations/{organizerId}/events/{eventId}/ticket-categories': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    /** @description Biglietti venduti e riservati di ogni categoria, per il gestore (UC-EVT-03). */
    get: operations['getTicketCategoryCounts'];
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
    /** @description Avvia il pagamento di una prenotazione (UC-ACQ-03). Se il pagamento non parte, l’ordine torna già Annullato e la prenotazione resta Attiva. Se data o luogo non sono più quelli confermati risponde 409 EVENT_CHANGED. */
    post: operations['startOrder'];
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
  '/api/v1/organizations/{organizationId}/events/{eventId}/orders': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    /** @description Solo gli ordini Completati (UC-REP-01). */
    get: operations['getOrganizerOrders'];
    put?: never;
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/v1/admin/commission': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    /** @description Aliquota in vigore e storico (UC-ADM-03). */
    get: operations['getCommission'];
    put?: never;
    /** @description Vale per i pagamenti confermati dopo. Lo storico non si modifica. */
    post: operations['changeCommission'];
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
  '/api/v1/payment-methods': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    /** @description I metodi di pagamento tra cui il cliente sceglie prima di pagare (UC-ACQ-03, passo 2): il simulato c’è sempre, Stripe solo se è configurato. Il primo è quello proposto. */
    get: operations['listPaymentMethods'];
    put?: never;
    post?: never;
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
  '/api/v1/tickets': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    /** @description Tutti i biglietti del cliente, dagli acquisti più recenti (UC-ACQ-05). Mai il codice né il QR. */
    get: operations['listMyTickets'];
    put?: never;
    post?: never;
    delete?: never;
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
  '/api/v1/organizations/{organizerId}/events/{eventId}/tickets': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    /** @description I biglietti emessi di un evento, per il gestore (UC-REP-01). Mai il codice completo né il QR. */
    get: operations['getEventTickets'];
    put?: never;
    post?: never;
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
  '/api/v1/admin/reports/platform': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get: operations['getPlatformReport'];
    put?: never;
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/v1/admin/reports/sales': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get: operations['getPlatformSales'];
    put?: never;
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/v1/admin/reports/events/{id}': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get: operations['getEventSales'];
    put?: never;
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/v1/events/{id}/reviews': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    /** @description Media dei voti e recensioni dell’evento (UC-CAT-01, 6c). Pubblica: non serve l’accesso. */
    get: operations['listEventReviews'];
    put?: never;
    /** @description Recensisce un evento Concluso a cui il cliente è entrato con un suo biglietto (UC-CAT-02). Una recensione per cliente ed evento: se esiste già, risponde 200 con quella pubblicata e non aggiunge un voto. Motivi di rifiuto: EVENT_NOT_CONCLUDED, NO_USED_TICKET. */
    post: operations['createEventReview'];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/v1/events/{id}/reviews/mine': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    /** @description La recensione del cliente per l’evento, oppure se può farla e, se no, perché (UC-CAT-02, passo 2). */
    get: operations['getMyEventReview'];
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
    /**
     * @description OWNER: gestore; STAFF: addetto agli ingressi.
     * @enum {string}
     */
    Role: 'OWNER' | 'STAFF';
    Organization: {
      /** Format: uuid */
      id: string;
      name: string;
      role: components['schemas']['Role'];
    };
    EventConfiguration: {
      venueName: string;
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
      /** @enum {string} */
      currency: 'EUR';
      categories: {
        id: string;
        name: string;
        priceMinor: number;
        /** @description Biglietti senza posto numerato. Senza quantità la categoria ha i suoi posti sulla mappa. */
        quantity?: number;
        description?: string;
        /**
         * Format: date-time
         * @description Facoltativo: senza vale il periodo dell’evento.
         */
        salesStartsAt?: string;
        /** Format: date-time */
        salesEndsAt?: string;
      }[];
      /** @description Manca se tutte le categorie hanno la quantità: allora l'evento non ha posti numerati. */
      layout?: components['schemas']['EventLayout'];
    };
    Publication: {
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
      failureCode: 'SNAPSHOT_CONFLICT' | 'INVALID_SNAPSHOT' | 'INTERRUPTED' | null;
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
    /** @enum {string} */
    EventState: 'BOZZA' | 'PUBBLICATO' | 'IN_CORSO' | 'CONCLUSO';
    /** @enum {string} */
    PublishedEventState: 'PUBBLICATO' | 'IN_CORSO' | 'CONCLUSO';
    EventLayout: {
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
    SavedConfiguration: {
      venueName: string;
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
      /** @enum {string} */
      currency: 'EUR';
      categories: {
        id: string;
        name: string;
        priceMinor: number;
        description?: string;
        /**
         * Format: date-time
         * @description Facoltativo: senza vale il periodo dell’evento.
         */
        salesStartsAt?: string;
        /** Format: date-time */
        salesEndsAt?: string;
      }[];
    };
    EventCategoryRef: {
      /** Format: uuid */
      id: string;
      name: string;
      active: boolean;
    };
    OrganizerEvent: {
      /** Format: uuid */
      id: string;
      /** Format: uuid */
      organizationId: string;
      title: string;
      description: string;
      state: components['schemas']['EventState'];
      categoryId: string | null;
      category: components['schemas']['EventCategoryRef'] | null;
      coverId: string | null;
      revision: number;
      configuration: components['schemas']['SavedConfiguration'] | null;
      publication: components['schemas']['Publication'] | null;
      /** Format: date-time */
      createdAt: string;
      saleChange: components['schemas']['SaleChange'] | null;
      changeAlert: components['schemas']['ChangeAlert'] | null;
      draftConfiguration: null | components['schemas']['PartialEventConfiguration'];
    };
    OrganizerEventDetail: {
      /** Format: uuid */
      id: string;
      /** Format: uuid */
      organizationId: string;
      title: string;
      description: string;
      state: components['schemas']['EventState'];
      categoryId: string | null;
      category: components['schemas']['EventCategoryRef'] | null;
      coverId: string | null;
      revision: number;
      configuration: components['schemas']['EventConfiguration'] | null;
      publication: components['schemas']['Publication'] | null;
      /** Format: date-time */
      createdAt: string;
      saleChange: components['schemas']['SaleChange'] | null;
      changeAlert: components['schemas']['ChangeAlert'] | null;
      draftConfiguration: null | components['schemas']['PartialEventConfiguration'];
    };
    EventInput: {
      title: string;
      description?: string;
      /** @description Assente: la categoria resta com’è. null: nessuna categoria. */
      categoryId?: string | null;
    };
    Venue: {
      name: string;
      city: string;
      address: string;
      timeZone: string;
      /** Format: uuid */
      sourceEventId: string;
    };
    TicketCategory: {
      id: string;
      name: string;
      priceMinor: number;
      /** @description Biglietti senza posto numerato. Senza quantità la categoria ha i suoi posti sulla mappa. */
      quantity?: number;
      seats: number;
      description?: string;
      /**
       * Format: date-time
       * @description Facoltativo: senza vale il periodo dell’evento.
       */
      salesStartsAt?: string;
      /** Format: date-time */
      salesEndsAt?: string;
    };
    PublicationCheck: {
      revision: number;
      problems: {
        /** @enum {string} */
        section: 'details' | 'cover' | 'sales';
        message: string;
      }[];
      summary: {
        title: string;
        description: string;
        categoryName: string;
        venueName: string;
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
        /** @enum {string} */
        currency: 'EUR';
        categories: components['schemas']['TicketCategory'][];
        capacity: number;
      } | null;
    };
    PublicEvent: {
      /** Format: uuid */
      id: string;
      title: string;
      description: string;
      state: components['schemas']['PublishedEventState'];
      organizer: {
        /** Format: uuid */
        id: string;
        name: string;
      };
      category: {
        /** Format: uuid */
        id: string;
        name: string;
      };
      venueName: string;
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
    };
    PublicEventDetail: {
      /** Format: uuid */
      id: string;
      title: string;
      description: string;
      state: components['schemas']['PublishedEventState'];
      organizer: {
        /** Format: uuid */
        id: string;
        name: string;
      };
      category: {
        /** Format: uuid */
        id: string;
        name: string;
      };
      venueName: string;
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
      /** Format: date-time */
      salesStartsAt: string;
      /** Format: date-time */
      salesEndsAt: string;
      ticketCategories: components['schemas']['TicketCategory'][];
    };
    PlatformEventPage: {
      events: components['schemas']['PublicEvent'][];
      total: number;
      page: number;
      pageSize: number;
      pages: number;
    };
    EventCategory: {
      /** Format: uuid */
      id: string;
      name: string;
      description: string;
      active: boolean;
      publishedEvents: number;
    };
    EventCategoryInput: {
      name: string;
      description?: string;
    };
    SearchPage: {
      events: components['schemas']['PublicEvent'][];
      total: number;
      page: number;
      pageSize: number;
      pages: number;
      facets: {
        cities: {
          value: string;
          count: number;
        }[];
        categories: {
          /** Format: uuid */
          id: string;
          name: string;
          count: number;
        }[];
        organizers: {
          /** Format: uuid */
          id: string;
          name: string;
          count: number;
        }[];
        price: {
          min: number | null;
          max: number | null;
        };
      };
    };
    /** @description L’ultima modifica fatta dopo la pubblicazione: vale quando Reservation l’ha applicata. */
    SaleChange: {
      version: number;
      /** @enum {string} */
      state: 'PENDING' | 'APPLIED' | 'REFUSED';
      /** Format: date-time */
      requestedAt: string;
      refusal: {
        /** @enum {string} */
        code: 'SEATS_IN_USE' | 'QUANTITY_IN_USE' | 'INVALID_SNAPSHOT' | 'EVENT_STARTED';
        /** @description Categorie con la quantità che scenderebbe sotto i biglietti già venduti e riservati. */
        quantities?: {
          categoryName: string;
          sold: number;
          reserved: number;
          requested: number;
        }[];
        seatCount: number;
        seats: {
          seatId: string;
          sectorName: string;
          row: number;
          number: number;
          categoryName: string;
          /** @enum {string} */
          state: 'RISERVATO' | 'VENDUTO';
        }[];
        /** @description Categorie eliminate che hanno ancora biglietti riservati o venduti. */
        categories: string[];
      } | null;
    };
    ChangeAlert: {
      version: number;
      /** Format: date-time */
      changedAt: string;
      /** @enum {string|null} */
      outcome: 'INVIATO' | 'PARZIALE' | 'FALLITO' | null;
      recipients: number;
      sent: number;
    };
    OrganizerPageInput: {
      displayName: null | string;
      description: null | string;
      primaryColor: string;
      accentColor: string;
      contactEmail: null | string;
      contactPhone: null | string;
      website: null | string;
      logoId: null | string;
      headerId: null | string;
    };
    OrganizerPageSettings: {
      organizerName: string;
      displayName: null | string;
      description: null | string;
      primaryColor: string;
      accentColor: string;
      contactEmail: null | string;
      contactPhone: null | string;
      website: null | string;
      logoId: null | string;
      headerId: null | string;
      updatedAt: null | string;
    };
    PublicOrganizerPage: {
      /** Format: uuid */
      organizerId: string;
      name: string;
      displayName: null | string;
      description: null | string;
      primaryColor: string;
      accentColor: string;
      contactEmail: null | string;
      contactPhone: null | string;
      website: null | string;
      logoId: null | string;
      headerId: null | string;
    };
    TicketTemplateInput: {
      logoId: null | string;
      color: string;
      text: null | string;
    };
    TicketTemplate: {
      logoId: null | string;
      color: string;
      text: null | string;
      updatedAt: null | string;
    };
    OrganizerImageUploaded: {
      /** Format: uuid */
      imageId: string;
      /** @enum {unknown} */
      kind: 'LOGO' | 'HEADER' | 'TICKET_LOGO';
    };
    PartialEventConfiguration: {
      venueName?: string;
      city?: string;
      address?: string;
      timeZone?: string;
      /** Format: date-time */
      startsAt?: string;
      /** Format: date-time */
      endsAt?: string;
      /** Format: date-time */
      salesStartsAt?: string;
      /** Format: date-time */
      salesEndsAt?: string;
      /** @enum {string} */
      currency?: 'EUR';
      categories?: {
        id: string;
        name: string;
        priceMinor: number;
        /** @description Biglietti senza posto numerato. Senza quantità la categoria ha i suoi posti sulla mappa. */
        quantity?: number;
        description?: string;
        /**
         * Format: date-time
         * @description Facoltativo: senza vale il periodo dell’evento.
         */
        salesStartsAt?: string;
        /** Format: date-time */
        salesEndsAt?: string;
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
        state: 'LIBERO' | 'RISERVATO' | 'VENDUTO';
      }[];
      /** Format: date-time */
      serverNow: string;
      /** Format: date-time */
      salesStartsAt: string;
      /** Format: date-time */
      salesEndsAt: string;
      seatMap: components['schemas']['VenueMap'] | null;
      /** @description Biglietti per prenotazione, contando tutte le categorie. */
      maxTickets: number;
      /** @description Durata di una prenotazione. */
      reservationMinutes: number;
      event: components['schemas']['EventFacts'];
      categories: components['schemas']['SaleCategory'][];
    };
    ReservedSeat: {
      seatId: string;
      /**
       * @description Biglietto di una categoria senza posti numerati: fila, numero e settore non hanno significato.
       * @constant
       */
      unnumbered?: true;
      /** @description Nome del settore; vuoto nelle sale senza settori. */
      sectorName: string;
      row: number;
      number: number;
      categoryId: string;
      categoryName: string;
      priceMinor: number;
    };
    Reservation: {
      /** Format: uuid */
      id: string;
      /** Format: uuid */
      eventId: string;
      title: string;
      /** @enum {string} */
      state: 'ATTIVA' | 'IN_PAGAMENTO' | 'CONVERTITA' | 'SCADUTA' | 'ANNULLATA';
      /** @enum {string} */
      currency: 'EUR';
      totalMinor: number;
      items: components['schemas']['ReservedSeat'][];
      /** Format: date-time */
      createdAt: string;
      /**
       * Format: date-time
       * @description Scadenza originaria: non cambia dopo un pagamento rifiutato.
       */
      expiresAt: string;
      /** @description L’ordine in pagamento, o quello concluso. */
      payment: {
        /** Format: uuid */
        orderId: string;
        /** Format: date-time */
        deadline: string;
      } | null;
      /** Format: date-time */
      serverNow: string;
      /** @description Data e luogo attuali. */
      event: components['schemas']['EventFacts'];
      /** @description Data e luogo confermati prenotando: se sono diversi da event, l’organizzatore li ha cambiati. */
      confirmed: components['schemas']['EventFacts'] | null;
    };
    ReservationList: {
      items: components['schemas']['Reservation'][];
      /** Format: date-time */
      serverNow: string;
    };
    ReserveInput:
      | {
          /** Format: uuid */
          eventId: string;
          /** @description Al massimo quanti ne indica maxTickets nella vendita. */
          seatIds: string[];
          event: components['schemas']['ConfirmedEvent'];
          /** @description Il totale che il cliente ha visto e conferma. */
          totalMinor: number;
        }
      | {
          /** Format: uuid */
          eventId: string;
          tickets: {
            categoryId: string;
            quantity: number;
          }[];
          event: components['schemas']['ConfirmedEvent'];
          /** @description Il totale che il cliente ha visto e conferma. */
          totalMinor: number;
        };
    ReservationPayment: {
      /** Format: uuid */
      reservationId: string;
      /** Format: uuid */
      eventId: string;
      /** Format: uuid */
      organizerId: string;
      buyerSubject: string;
      title: string;
      /** @enum {unknown} */
      state: 'IN_PAGAMENTO' | 'CONVERTITA';
      /** Format: uuid */
      orderId: string;
      /** Format: date-time */
      deadline: string;
      /** @enum {unknown} */
      currency: 'EUR';
      totalMinor: number;
      items: components['schemas']['ReservedSeat'][];
    };
    ReservationOutcome: {
      /** @enum {string} */
      state: 'ATTIVA' | 'IN_PAGAMENTO' | 'CONVERTITA' | 'SCADUTA' | 'ANNULLATA';
      converted: boolean;
    };
    /** @description Data e luogo che il cliente ha visto e conferma. */
    ConfirmedEvent: {
      /** Format: date-time */
      startsAt: string;
      venueName: string;
      city: string;
      address: string;
    };
    /** @description Data e luogo dell’evento. Il luogo è vuoto per gli eventi pubblicati prima che Reservation lo ricevesse. */
    EventFacts: {
      /** Format: date-time */
      startsAt: string;
      timeZone: string;
      venueName: string;
      city: string;
      address: string;
    };
    SaleCategory: {
      id: string;
      name: string;
      description: string | null;
      priceMinor: number;
      /** @enum {string} */
      state: 'SCHEDULED' | 'OPEN' | 'CLOSED';
      /** @description Biglietti ancora disponibili nelle categorie senza posti numerati; null se i posti sono sulla mappa. */
      available: number | null;
      /** Format: date-time */
      salesStartsAt: string;
      /** Format: date-time */
      salesEndsAt: string;
    };
    TicketCategoryCounts: {
      categories: {
        id: string;
        name: string;
        total: number;
        sold: number;
        reserved: number;
      }[];
    };
    Order: {
      /** Format: uuid */
      id: string;
      /** Format: uuid */
      reservationId: string;
      /** Format: uuid */
      eventId: string;
      title: string;
      /** @enum {string} */
      state: 'IN_ATTESA' | 'PAGATO' | 'COMPLETATO' | 'ANNULLATO';
      /** @enum {unknown} */
      cancelReason: 'PAGAMENTO_RIFIUTATO' | 'PAGAMENTO_NON_AVVIATO' | 'TEMPO_SCADUTO' | null;
      /** @enum {string} */
      currency: 'EUR';
      totalMinor: number;
      items: components['schemas']['ReservedSeat'][];
      /** Format: date-time */
      createdAt: string;
      /**
       * Format: date-time
       * @description Tempo massimo di attesa dell’esito del pagamento.
       */
      paymentDeadline: string;
      /** Format: date-time */
      paidAt: string | null;
      /** Format: date-time */
      completedAt: string | null;
      /** Format: date-time */
      serverNow: string;
    };
    OrderList: {
      items: components['schemas']['Order'][];
      total: number;
      page: number;
      pageSize: number;
      /** Format: date-time */
      serverNow: string;
    };
    OrganizerOrder: {
      /** Format: uuid */
      id: string;
      /** @description Chi ha comprato. Null se l’account non ha il dato. */
      customer: {
        firstName: string | null;
        lastName: string | null;
        email: string | null;
      };
      /** Format: date-time */
      paidAt: string;
      ticketCount: number;
      items: components['schemas']['ReservedSeat'][];
      /** @enum {string} */
      currency: 'EUR';
      totalMinor: number;
      /** @description Aliquota applicata, in centesimi di punto: 500 = 5%. */
      commissionBasisPoints: number;
      commissionMinor: number;
      netMinor: number;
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
    Commission: {
      /** @description Centesimi di punto: 500 = 5%. */
      basisPoints: number;
      /** @description L’ultima voce dello storico: va rimandata per cambiare l’aliquota. */
      version: number;
      /** @description Dalla voce più recente. */
      history: {
        version: number;
        /** @description Centesimi di punto: 500 = 5%. */
        basisPoints: number;
        previousBasisPoints: number | null;
        /** @description L’amministratore; null per l’aliquota iniziale. */
        changedBy: string | null;
        /** Format: date-time */
        at: string;
      }[];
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
    SearchSuggestions: {
      suggestions: {
        /** Format: uuid */
        id: string;
        title: string;
        city: string;
      }[];
    };
    PaymentAttemptReference: {
      /** Format: uuid */
      attemptId: string;
      /** Format: uuid */
      orderId: string;
    };
    /**
     * @description fake: pagamento simulato. stripe: carta e PayPal in modalità di prova.
     * @enum {unknown}
     */
    PaymentMethod: 'fake' | 'stripe';
    PaymentMethods: {
      methods: components['schemas']['PaymentMethod'][];
      preferred: components['schemas']['PaymentMethod'];
    };
    PaymentStatus: {
      /** Format: uuid */
      attemptId: string;
      /** Format: uuid */
      orderId: string;
      /** @enum {string} */
      provider: 'fake' | 'stripe';
      /** @enum {string} */
      state:
        | 'IN_PREPARAZIONE'
        | 'DA_PAGARE'
        | 'IN_ELABORAZIONE'
        | 'ACCETTATO'
        | 'RIFIUTATO'
        | 'CHIUSO'
        | 'DA_VERIFICARE';
      amountMinor: number;
      /** @enum {string} */
      currency: 'EUR';
      /** Format: date-time */
      deadline: string;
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
        /** @constant */
        unnumbered?: true;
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
      venueName: null | string;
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
      /** @constant */
      unnumbered?: true;
      row: number;
      number: number;
      categoryName: string;
      /** @enum {string} */
      status: 'EMESSO' | 'UTILIZZATO';
      /** Format: date-time */
      usedAt: string | null;
    };
    EventTicketList: {
      tickets: {
        /** Format: uuid */
        id: string;
        /** Format: uuid */
        orderId: string;
        /** @description Solo gli ultimi caratteri del codice. */
        codeEnding: string;
        categoryName: string;
        sectorName: string;
        /** @constant */
        unnumbered?: true;
        row: number;
        number: number;
        /** @enum {string} */
        status: 'EMESSO' | 'UTILIZZATO';
        /** Format: date-time */
        issuedAt: string;
        /** Format: date-time */
        usedAt: string | null;
      }[];
      /** @description Le categorie con almeno un biglietto emesso. */
      categories: string[];
      total: number;
      page: number;
      pageSize: number;
      pages: number;
    };
    MyTicket: {
      /** Format: uuid */
      id: string;
      sectorName: string;
      /** @constant */
      unnumbered?: true;
      row: number;
      number: number;
      categoryName: string;
      /** @enum {string} */
      status: 'EMESSO' | 'UTILIZZATO';
      /** Format: date-time */
      usedAt: string | null;
      /** Format: uuid */
      orderId: string;
      /** Format: uuid */
      eventId: string;
    };
    MyTicketList: {
      tickets: components['schemas']['MyTicket'][];
      total: number;
      page: number;
      pageSize: number;
    };
    SalesMetrics: {
      capacity: number;
      soldSeats: number;
      availableSeats: number;
      orders: number;
      tickets: number;
      revenueMinor: number;
      commissionMinor: number;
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
      availableSeats: number;
      orders: number;
      tickets: number;
      revenueMinor: number;
      commissionMinor: number;
      netMinor: number;
      share: number | null;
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
        orders: number;
        revenueMinor: number;
      }[];
      total: number;
      page: number;
      pageSize: number;
      pages: number;
    };
    PlatformCounts: {
      events: number;
      eventsByState: {
        PUBBLICATO: number;
        IN_CORSO: number;
        CONCLUSO: number;
      };
      tickets: number;
      entries: number;
    };
    PlatformOrganizer: {
      /** Format: uuid */
      id: string;
      name: string;
      events: number;
      eventsByState: {
        PUBBLICATO: number;
        IN_CORSO: number;
        CONCLUSO: number;
      };
      tickets: number;
      entries: number;
    };
    PlatformEvent: {
      /** Format: uuid */
      id: string;
      title: string;
      /** Format: date-time */
      startsAt: string;
      /** @enum {string} */
      state: 'PUBBLICATO' | 'IN_CORSO' | 'CONCLUSO';
      tickets: number;
      entries: number;
    };
    PlatformReport: {
      /** Format: date-time */
      asOf: string;
      totals: components['schemas']['PlatformCounts'];
      organizers: components['schemas']['PlatformOrganizer'][];
      events: components['schemas']['PlatformEvent'][] | null;
    };
    PlatformMoney: {
      orders: number;
      tickets: number;
      revenueMinor: number;
      commissionMinor: number;
      netMinor: number;
    };
    PlatformSalesOrganizer: {
      /** Format: uuid */
      id: string;
      name: string;
      orders: number;
      tickets: number;
      revenueMinor: number;
      commissionMinor: number;
      netMinor: number;
    };
    PlatformSalesEvent: {
      /** Format: uuid */
      id: string;
      title: string;
      share: number | null;
      orders: number;
      tickets: number;
      revenueMinor: number;
      commissionMinor: number;
      netMinor: number;
    };
    PlatformSales: {
      /** @enum {string} */
      currency: 'EUR';
      /** Format: date-time */
      asOf: string;
      totals: components['schemas']['PlatformMoney'];
      organizers: components['schemas']['PlatformSalesOrganizer'][];
      events: components['schemas']['PlatformSalesEvent'][] | null;
    };
    EventSales: {
      /** @enum {string} */
      currency: 'EUR';
      /** Format: uuid */
      eventId: string;
      entries: number;
      orders: number;
      tickets: number;
      revenueMinor: number;
      commissionMinor: number;
      netMinor: number;
    };
    ReviewInput: {
      rating: number;
      comment?: string;
    };
    Review: {
      /** Format: uuid */
      id: string;
      authorName: string;
      rating: number;
      comment: string | null;
      /** Format: date-time */
      createdAt: string;
    };
    ReviewSummary: {
      count: number;
      average: number | null;
    };
    EventReviews: {
      summary: components['schemas']['ReviewSummary'];
      reviews: components['schemas']['Review'][];
    };
    ReviewResult: {
      review: components['schemas']['Review'];
      created: boolean;
    };
    MyEventReview: {
      review: components['schemas']['Review'] | null;
      canReview: boolean;
      /** @enum {string|null} */
      reason: 'EVENT_NOT_CONCLUDED' | 'NO_USED_TICKET' | null;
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
  listVenues: {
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
            venues: components['schemas']['Venue'][];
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
  listOrganizerEvents: {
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
            events: components['schemas']['OrganizerEvent'][];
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
  createEvent: {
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
        'application/json': components['schemas']['EventInput'];
      };
    };
    responses: {
      /** @description Success */
      201: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['OrganizerEventDetail'];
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
  getOrganizerEvent: {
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
          'application/json': components['schemas']['OrganizerEventDetail'];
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
  updateEvent: {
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
        'application/json': components['schemas']['EventInput'];
      };
    };
    responses: {
      /** @description Success */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['OrganizerEventDetail'];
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
  configureEvent: {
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
          'application/json': components['schemas']['OrganizerEventDetail'];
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
          'application/json': {
            /** Format: uuid */
            coverId: string;
            revision: number;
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
  checkPublication: {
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
          'application/json': components['schemas']['PublicationCheck'];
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
  listActiveCategories: {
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
            categories: {
              /** Format: uuid */
              id: string;
              name: string;
              description: string;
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
  listPublicEvents: {
    parameters: {
      query?: {
        q?: string;
        city?: string;
        categoryId?: string;
        organizerId?: string;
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
          'application/json': components['schemas']['PublicEventDetail'];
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
  listCategories: {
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
            categories: components['schemas']['EventCategory'][];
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
  createCategory: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody: {
      content: {
        'application/json': components['schemas']['EventCategoryInput'];
      };
    };
    responses: {
      /** @description Success */
      201: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['EventCategory'];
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
  deleteCategory: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        categoryId: string;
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
            /** @constant */
            deleted: true;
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
  updateCategory: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        categoryId: string;
      };
      cookie?: never;
    };
    requestBody: {
      content: {
        'application/json': components['schemas']['EventCategoryInput'];
      };
    };
    responses: {
      /** @description Success */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['EventCategory'];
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
  deactivateCategory: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        categoryId: string;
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
          'application/json': components['schemas']['EventCategory'];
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
  reactivateCategory: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        categoryId: string;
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
          'application/json': components['schemas']['EventCategory'];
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
  searchPlatformEvents: {
    parameters: {
      query?: {
        q?: string;
        organizerId?: string;
        categoryId?: string;
        state?: components['schemas']['PublishedEventState'];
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
          'application/json': components['schemas']['PlatformEventPage'];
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
  getPlatformEvent: {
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
      /** @description Success */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['PublicEventDetail'];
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
  getOrganizerPage: {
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
          'application/json': components['schemas']['OrganizerPageSettings'];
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
  saveOrganizerPage: {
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
        'application/json': components['schemas']['OrganizerPageInput'];
      };
    };
    responses: {
      /** @description Success */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['OrganizerPageSettings'];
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
  getTicketTemplate: {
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
          'application/json': components['schemas']['TicketTemplate'];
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
  saveTicketTemplate: {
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
        'application/json': components['schemas']['TicketTemplateInput'];
      };
    };
    responses: {
      /** @description Success */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['TicketTemplate'];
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
  uploadOrganizerImage: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        id: string;
        kind: 'logo' | 'header' | 'ticket-logo';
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
          'application/json': components['schemas']['OrganizerImageUploaded'];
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
  getPublicOrganizerPage: {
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
          'application/json': components['schemas']['PublicOrganizerPage'];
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
  getPublicTicketTemplate: {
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
          'application/json': components['schemas']['TicketTemplate'];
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
  publicOrganizerImage: {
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
  configureEventDraft: {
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
          configuration: components['schemas']['PartialEventConfiguration'];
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
          'application/json': components['schemas']['OrganizerEventDetail'];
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
  listMyReservations: {
    parameters: {
      query?: {
        eventId?: string;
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
          'application/json': components['schemas']['ReservationList'];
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
  createReservation: {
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
        'application/json': components['schemas']['ReserveInput'];
      };
    };
    responses: {
      /** @description Success */
      201: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['Reservation'];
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
  getReservation: {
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
          'application/json': components['schemas']['Reservation'];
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
  cancelReservation: {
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
          'application/json': components['schemas']['Reservation'];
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
  getTicketCategoryCounts: {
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
      /** @description Success */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['TicketCategoryCounts'];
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
        eventId?: string;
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
  startOrder: {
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
        'application/json': {
          /** Format: uuid */
          reservationId: string;
          event: components['schemas']['ConfirmedEvent'];
          /**
           * @description Il metodo di pagamento scelto per questo tentativo; se manca vale quello proposto da Payment.
           * @enum {unknown}
           */
          method?: 'fake' | 'stripe';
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
  getOrganizerOrders: {
    parameters: {
      query?: {
        page?: number;
        /** @description Cerca per codice dell’ordine, nome, cognome o email. */
        q?: string;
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
  getCommission: {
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
          'application/json': components['schemas']['Commission'];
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
  changeCommission: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody: {
      content: {
        'application/json': {
          /** @description Centesimi di punto: 500 = 5%. */
          basisPoints: number;
          expectedVersion: number;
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
          'application/json': components['schemas']['Commission'];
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
  searchEvents: {
    parameters: {
      query?: {
        q?: string;
        city?: string;
        categoryId?: string;
        organizerId?: string;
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
        categoryId?: string;
        organizerId?: string;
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
  listPaymentMethods: {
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
          'application/json': components['schemas']['PaymentMethods'];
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
  listMyTickets: {
    parameters: {
      query?: {
        page?: number;
      };
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Una pagina dei biglietti del cliente */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['MyTicketList'];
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
  getEventTickets: {
    parameters: {
      query?: {
        page?: number;
        orderId?: string;
        status?: 'EMESSO' | 'UTILIZZATO';
        categoryName?: string;
      };
      header?: never;
      path: {
        organizerId: string;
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
          'application/json': components['schemas']['EventTicketList'];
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
  getPlatformReport: {
    parameters: {
      query?: {
        organizerId?: string;
        state?: ('PUBBLICATO' | 'IN_CORSO' | 'CONCLUSO')[];
        from?: string;
        to?: string;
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
          'application/json': components['schemas']['PlatformReport'];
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
  getPlatformSales: {
    parameters: {
      query?: {
        organizerId?: string;
        from?: string;
        to?: string;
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
          'application/json': components['schemas']['PlatformSales'];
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
  getEventSales: {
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
          'application/json': components['schemas']['EventSales'];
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
  listEventReviews: {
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
          'application/json': components['schemas']['EventReviews'];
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
  createEventReview: {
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
        'application/json': components['schemas']['ReviewInput'];
      };
    };
    responses: {
      /** @description Success */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ReviewResult'];
        };
      };
      /** @description Success */
      201: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ReviewResult'];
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
  getMyEventReview: {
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
          'application/json': components['schemas']['MyEventReview'];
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
