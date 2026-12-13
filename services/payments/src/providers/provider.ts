export type PaymentInput = {
  attemptId: string;
  orderId: string;
  amountMinor: number;
  currency: string;
};
export type ProviderPayment = PaymentInput & {
  id: string;
  /**
   * requires_action: il cliente deve ancora pagare. declined: il provider ha rifiutato il
   * pagamento; per noi è un esito definitivo (UC-ACQ-03, eccezione 6b).
   */
  status: 'requires_action' | 'processing' | 'succeeded' | 'declined' | 'cancelled';
  clientSecret?: string;
};
export type WebhookPointer = { eventId: string; objectId: string; type: string };

/** Un provider di pagamento: quello simulato oppure Stripe in modalità test. */
export interface PaymentProvider {
  readonly name: 'fake' | 'stripe';
  /** Importo minimo accettato, in centesimi. */
  readonly minimumMinor: number;
  create(input: PaymentInput): Promise<ProviderPayment>;
  retrieve(id: string): Promise<ProviderPayment>;
  /** Dopo la risposta il pagamento non si può più fare; se non è certo, lancia un errore. */
  cancel(id: string): Promise<ProviderPayment>;
  /** null: la firma è valida, ma la notifica non riguarda un pagamento. */
  verifyWebhook(raw: Buffer, signature: string | undefined): WebhookPointer | null;
}

/** Il provider non ha risposto: non vuol dire che il pagamento non sia avvenuto. */
export class ProviderUnavailable extends Error {
  constructor() {
    super('Il provider non ha risposto');
  }
}
/** Il provider risponde con un pagamento che non è quello richiesto. */
export class ProviderMismatch extends Error {
  constructor() {
    super('Il pagamento del provider non corrisponde al tentativo');
  }
}
export class InvalidWebhook extends Error {
  constructor() {
    super('Notifica del provider non valida');
  }
}
