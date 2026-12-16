'use client';
import { useMemo } from 'react';
import type { Schemas } from '@eventflow/api-client';
import { categoryNote, formatPrice, salePeriod } from '../format';

type Quantities = ReadonlyMap<string, number>;

/**
 * UC-ACQ-01: quanti biglietti per ogni categoria, senza scegliere i posti. Li assegna il servizio
 * Reservation quando crea la prenotazione, vicini se è possibile.
 */
export function TicketQuantities({
  sale,
  quantities,
  disabled,
  onChange,
}: {
  sale: Schemas['PublicSale'];
  quantities: Quantities;
  disabled: boolean;
  onChange: (quantities: Quantities) => void;
}) {
  const categories = useMemo(() => {
    // Con i posti sulla mappa i biglietti liberi si contano dai posti; senza posti numerati li dice
    // direttamente la vendita (available).
    const free = new Map<string, number>();
    for (const seat of sale.seats)
      if (seat.state === 'LIBERO') free.set(seat.categoryId, (free.get(seat.categoryId) ?? 0) + 1);
    return sale.categories.map((category) => ({
      id: category.id,
      name: category.name,
      priceMinor: category.priceMinor,
      unnumbered: typeof category.available === 'number',
      free:
        typeof category.available === 'number' ? category.available : (free.get(category.id) ?? 0),
      category,
    }));
  }, [sale.seats, sale.categories]);
  const total = [...quantities.values()].reduce((sum, quantity) => sum + quantity, 0);
  const set = (id: string, quantity: number) => onChange(new Map(quantities).set(id, quantity));
  return (
    <>
      <p className="muted">
        I posti numerati li assegna il sistema: li vedi subito nella prenotazione. I biglietti senza
        posto numerato valgono per l’ingresso, senza un posto assegnato.
      </p>
      <ul className="price-list ticket-quantities">
        {categories.map(({ id, name, priceMinor, free, unnumbered, category }) => {
          const onSale = category?.state === 'OPEN';
          const quantity = onSale ? (quantities.get(id) ?? 0) : 0;
          return (
            <li key={id}>
              <span>
                {name}
                <small>
                  {formatPrice(priceMinor)} ·{' '}
                  {onSale
                    ? free
                      ? unnumbered
                        ? `biglietti disponibili: ${free}`
                        : `posti liberi: ${free}`
                      : 'esauriti'
                    : categoryNote(category, sale.event.timeZone)}
                </small>
                <small>{salePeriod(category, sale.event.timeZone)}</small>
              </span>
              <span className="quantity" role="group" aria-label={`Biglietti ${name}`}>
                <button
                  type="button"
                  aria-label={`Togli un biglietto ${name}`}
                  disabled={disabled || quantity === 0}
                  onClick={() => set(id, quantity - 1)}
                >
                  −
                </button>
                <output>{quantity}</output>
                <button
                  type="button"
                  aria-label={`Aggiungi un biglietto ${name}`}
                  disabled={disabled || !onSale || quantity >= free || total >= sale.maxTickets}
                  onClick={() => set(id, quantity + 1)}
                >
                  +
                </button>
              </span>
            </li>
          );
        })}
      </ul>
    </>
  );
}
