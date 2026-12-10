import type { Document } from 'mongodb';
import { GatewayStore, storeKey, type StreamLeases } from '../gateway-store';
import type { AuthConfig } from '../auth/config';

/** Una connessione aperta vale 30 secondi; il BFF la rinnova finché resta aperta. */
export const STREAM_LEASE_TTL_MS = 30_000;
/** Il documento di una persona sparisce un minuto dopo l'ultima connessione. */
const STREAM_LEASE_KEY_TTL_MS = 60_000;
const DUPLICATE_KEY = 11000;

/**
 * Massimo di connessioni del tempo reale per persona e per indirizzo, contate su tutte le copie
 * del BFF. Ogni persona ha un solo documento con l'elenco delle sue connessioni: controllo del
 * massimo e aggiunta sono un'unica operazione sul documento, quindi due connessioni aperte nello
 * stesso istante su due copie diverse non superano il massimo. L'orologio è quello del database.
 */
export class StreamQuota {
  constructor(
    private readonly store: GatewayStore,
    private readonly config: AuthConfig,
  ) {}
  private extendKey() {
    return { expiresAt: { $add: ['$$NOW', STREAM_LEASE_KEY_TTL_MS] } };
  }
  async acquire(principal: string, id: string) {
    const limit = principal.startsWith('user:')
      ? this.config.REALTIME_USER_CONNECTIONS
      : this.config.REALTIME_IP_CONNECTIONS;
    const update: Document[] = [
      // 1. Via le connessioni scadute (chiuse male, o di una copia che si è fermata).
      {
        $set: {
          leases: {
            $filter: {
              input: { $ifNull: ['$leases', []] },
              cond: { $gt: ['$$this.expiresAt', '$$NOW'] },
            },
          },
        },
      },
      // 2. La nuova connessione entra solo se c'è ancora posto.
      {
        $set: {
          leases: {
            $cond: [
              { $lt: [{ $size: '$leases' }, limit] },
              {
                $concatArrays: [
                  '$leases',
                  [{ id: { $literal: id }, expiresAt: { $add: ['$$NOW', STREAM_LEASE_TTL_MS] } }],
                ],
              },
              '$leases',
            ],
          },
          ...this.extendKey(),
        },
      },
    ];
    const document = await this.store.execute(() => this.upsert(storeKey(principal), update));
    return (document?.leases ?? []).some((lease) => lease.id === id);
  }
  /** Rinnova una connessione ancora valida. Falso se nel frattempo è scaduta o è stata tolta. */
  async renew(principal: string, id: string) {
    const valid = {
      $and: [{ $eq: ['$$this.id', { $literal: id }] }, { $gt: ['$$this.expiresAt', '$$NOW'] }],
    };
    const renewed = await this.store.execute(() =>
      this.store.streamLeases.findOneAndUpdate(
        {
          _id: storeKey(principal),
          $expr: { $anyElementTrue: [{ $map: { input: '$leases', in: valid } }] },
        },
        [
          {
            $set: {
              leases: {
                $map: {
                  input: '$leases',
                  in: {
                    $cond: [
                      valid,
                      { id: '$$this.id', expiresAt: { $add: ['$$NOW', STREAM_LEASE_TTL_MS] } },
                      '$$this',
                    ],
                  },
                },
              },
              ...this.extendKey(),
            },
          },
        ],
        { returnDocument: 'after' },
      ),
    );
    return renewed !== null;
  }
  async release(principal: string, id: string) {
    await this.store
      .execute(() =>
        this.store.streamLeases.updateOne(
          { _id: storeKey(principal) },
          { $pull: { leases: { id } } },
        ),
      )
      .catch(() => {});
  }
  private async upsert(
    _id: string,
    update: Document[],
    retry = true,
  ): Promise<StreamLeases | null> {
    try {
      return await this.store.streamLeases.findOneAndUpdate({ _id }, update, {
        upsert: true,
        returnDocument: 'after',
      });
    } catch (error) {
      // Due prime connessioni nello stesso istante: una crea il documento, l'altra lo ritrova.
      if (retry && (error as { code?: unknown }).code === DUPLICATE_KEY)
        return this.upsert(_id, update, false);
      throw error;
    }
  }
}
