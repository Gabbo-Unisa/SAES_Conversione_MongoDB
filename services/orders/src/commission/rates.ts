import { MongoServerError, type ClientSession, type Db } from 'mongodb';
import { z } from 'zod';
import { commissionRateSchema } from '@eventflow/event-contracts';
import { ApiError, parseInput, type UserIdentity } from '@eventflow/service-runtime';
import { collections, type Collections, type CommissionRateDocument } from '../collections';

const changeInput = z.strictObject({
  basisPoints: commissionRateSchema,
  /** L'ultima voce dello storico che l'amministratore ha visto prima di confermare. */
  expectedVersion: z.number().int().min(1),
});

const isDuplicate = (error: unknown) => error instanceof MongoServerError && error.code === 11000;
const stale = () =>
  new ApiError(
    409,
    'COMMISSION_CHANGED',
    'Un altro amministratore ha appena cambiato l’aliquota. Controlla il nuovo valore e riprova.',
  );

/**
 * La commissione della piattaforma (UC-ADM-03). Ogni modifica aggiunge una voce allo storico e vale
 * per i pagamenti confermati dopo; un ordine già pagato conserva l'aliquota che aveva.
 */
export class CommissionRates {
  private readonly c: Collections;
  constructor(
    db: Db,
    private readonly initialBasisPoints: number,
  ) {
    this.c = collections(db);
  }

  /** L'aliquota iniziale vale dall'avvio della piattaforma ed è la prima voce dello storico. */
  async onModuleInit() {
    await this.c.commissionRates
      .updateOne(
        { _id: 1 },
        {
          $setOnInsert: {
            basisPoints: this.initialBasisPoints,
            previousBasisPoints: null,
            changedBy: null,
            at: new Date(),
          },
        },
        { upsert: true },
      )
      // Due copie del servizio partite insieme: la voce l'ha scritta l'altra.
      .catch((error: unknown) => {
        if (!isDuplicate(error)) throw error;
      });
  }

  /** L'aliquota in vigore. */
  private async current(): Promise<CommissionRateDocument> {
    const [rate] = await this.c.commissionRates.find().sort({ _id: -1 }).limit(1).toArray();
    if (!rate) throw new Error('Manca l’aliquota iniziale della commissione');
    return rate;
  }

  /**
   * L'aliquota in vigore quando il pagamento è stato confermato (UC-ACQ-03, passo 7), anche se Order
   * lo viene a sapere dopo.
   */
  async at(instant: Date, session: ClientSession): Promise<CommissionRateDocument> {
    const [rate] = await this.c.commissionRates
      .find({ at: { $lte: instant } }, { session })
      .sort({ _id: -1 })
      .limit(1)
      .toArray();
    if (rate) return rate;
    const first = await this.c.commissionRates.findOne({ _id: 1 }, { session });
    if (!first) throw new Error('Manca l’aliquota iniziale della commissione');
    return first;
  }

  async view() {
    const history = await this.c.commissionRates.find().sort({ _id: -1 }).toArray();
    const [latest] = history;
    if (!latest) throw new Error('Manca l’aliquota iniziale della commissione');
    return {
      basisPoints: latest.basisPoints,
      version: latest._id,
      history: history.map(({ _id, basisPoints, previousBasisPoints, changedBy, at }) => ({
        version: _id,
        basisPoints,
        previousBasisPoints,
        changedBy: changedBy?.name ?? null,
        at: at.toISOString(),
      })),
    };
  }

  async change(admin: UserIdentity, body: unknown) {
    const { basisPoints, expectedVersion } = parseInput(changeInput, body);
    const latest = await this.current();
    if (latest._id !== expectedVersion) throw stale();
    if (latest.basisPoints === basisPoints)
      throw new ApiError(422, 'COMMISSION_UNCHANGED', 'È già l’aliquota in vigore.', {
        basisPoints: ['Indica un valore diverso da quello attuale.'],
      });
    const name = [admin.givenName, admin.familyName].filter(Boolean).join(' ');
    try {
      await this.c.commissionRates.insertOne({
        _id: latest._id + 1,
        basisPoints,
        previousBasisPoints: latest.basisPoints,
        changedBy: {
          id: admin.subject,
          name: (name || admin.email || 'Amministratore').slice(0, 200),
        },
        at: new Date(),
      });
    } catch (error) {
      if (isDuplicate(error)) throw stale();
      throw error;
    }
    return this.view();
  }
}
