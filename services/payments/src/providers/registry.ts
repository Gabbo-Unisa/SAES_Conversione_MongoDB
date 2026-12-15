import { ProviderMismatch, type PaymentProvider } from './provider';

export type ProviderName = PaymentProvider['name'];

/**
 * I metodi di pagamento disponibili (UC-ACQ-03, passo 2). Il pagamento simulato c'è sempre. Stripe
 * c'è solo se sono configurate le sue chiavi di prova. Il metodo si sceglie a ogni tentativo e il
 * tentativo se lo ricorda: da quel momento parla sempre con lo stesso provider.
 */
export class PaymentProviders {
  constructor(
    private readonly byName: ReadonlyMap<ProviderName, PaymentProvider>,
    /** Il metodo proposto per primo, e usato quando chi chiama non ne sceglie uno. */
    readonly preferred: ProviderName,
  ) {}

  /** I nomi dei metodi disponibili, con quello proposto per primo. */
  names(): ProviderName[] {
    return [...this.byName.keys()].sort(
      (a, b) => Number(b === this.preferred) - Number(a === this.preferred),
    );
  }

  has(name: ProviderName) {
    return this.byName.has(name);
  }

  /** Il provider di un tentativo già aperto: se non è più configurato, serve una persona. */
  of(name: ProviderName): PaymentProvider {
    const provider = this.byName.get(name);
    if (!provider) throw new ProviderMismatch();
    return provider;
  }
}
