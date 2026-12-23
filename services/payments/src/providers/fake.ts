import type { Db } from 'mongodb';
import { collections, type Collections, type FakePaymentDocument } from '../collections';
import {
  InvalidWebhook,
  ProviderMismatch,
  ProviderUnavailable,
  type PaymentInput,
  type PaymentProvider,
  type ProviderPayment,
} from './provider';

type Operation = 'create' | 'retrieve' | 'cancel';
/** Quanto dura l'«elaborazione lunga»: più dell'attesa massima (10 minuti), così si vede un esito tardivo. */
const PROCESSING_MS = 11 * 60_000;

type Fault = { delayMs?: number; loseResponse?: boolean; failBefore?: boolean };
export type FakeOutcome = 'success' | 'decline' | 'processing';

/**
 * Il pagamento simulato (Must): si comporta come un provider esterno, con i suoi dati separati da
 * quelli del tentativo, ma l'esito lo sceglie chi prova il sito.
 */
export class FakePaymentProvider implements PaymentProvider {
  readonly name = 'fake';
  readonly minimumMinor = 1;
  // I guasti finti li accendono solo i test, dentro lo stesso programma: mai da fuori.
  private readonly faults = new Map<Operation, Fault[]>();
  private readonly c: Collections;
  constructor(db: Db) {
    this.c = collections(db);
  }

  inject(operation: Operation, fault: Fault) {
    this.faults.set(operation, [...(this.faults.get(operation) ?? []), fault]);
  }

  private async execute<T>(operation: Operation, effect: () => Promise<T>) {
    const fault = this.faults.get(operation)?.shift();
    if (fault?.delayMs) await new Promise((done) => setTimeout(done, fault.delayMs));
    if (fault?.failBefore) throw new ProviderUnavailable();
    const result = await effect();
    if (fault?.loseResponse) throw new ProviderUnavailable();
    return result;
  }

  private async read(id: string): Promise<ProviderPayment> {
    // Un'elaborazione lunga prima o poi finisce bene, anche se l'ordine intanto è stato annullato.
    await this.c.fakePayments.updateOne(
      { _id: id, status: 'processing', settlesAt: { $lte: new Date() } },
      { $set: { status: 'succeeded' } },
    );
    const payment = await this.c.fakePayments.findOne({ _id: id });
    if (!payment) throw new ProviderMismatch();
    const { attemptId, orderId, amountMinor, currency, status } = payment;
    return { id, attemptId, orderId, amountMinor, currency, status };
  }

  create(input: PaymentInput) {
    return this.execute('create', async () => {
      const id = `fake_pi_${input.attemptId}`;
      const fresh: Omit<FakePaymentDocument, '_id'> = { ...input, status: 'requires_action' };
      // Come con Stripe, la stessa richiesta ripetuta trova il pagamento già creato.
      await this.c.fakePayments.updateOne({ _id: id }, { $setOnInsert: fresh }, { upsert: true });
      return this.read(id);
    });
  }

  retrieve(id: string) {
    return this.execute('retrieve', () => this.read(id));
  }

  cancel(id: string) {
    return this.execute('cancel', async () => {
      await this.c.fakePayments.updateOne(
        { _id: id, status: 'requires_action' },
        { $set: { status: 'cancelled' } },
      );
      return this.read(id);
    });
  }

  /** L'esito scelto nella pagina del pagamento simulato. */
  async confirm(id: string, outcome: FakeOutcome) {
    const status = { success: 'succeeded', decline: 'declined', processing: 'processing' } as const;
    await this.c.fakePayments.updateOne(
      { _id: id, status: { $in: ['requires_action', 'processing'] } },
      {
        $set: {
          status: status[outcome],
          ...(outcome === 'processing' ? { settlesAt: new Date(Date.now() + PROCESSING_MS) } : {}),
        },
      },
    );
    return this.read(id);
  }

  verifyWebhook(): never {
    throw new InvalidWebhook();
  }
}
