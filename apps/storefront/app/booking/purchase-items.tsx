import type { Schemas } from '@eventflow/api-client';
import { seatLabel } from '@eventflow/event-contracts';
import { formatPrice } from '../format';

/** I posti con la categoria e il prezzo, e il totale: uguali nella prenotazione e nell'ordine. */
export function PurchaseItems({
  items,
  totalMinor,
}: Pick<Schemas['Reservation'], 'items' | 'totalMinor'>) {
  return (
    <>
      <ul className="price-list">
        {items.map((item) => (
          <li key={item.seatId}>
            <span>
              {seatLabel(item)}
              <small>{item.categoryName}</small>
            </span>
            <strong>{formatPrice(item.priceMinor)}</strong>
          </li>
        ))}
      </ul>
      <p className="order-total">Totale: {formatPrice(totalMinor)}</p>
    </>
  );
}
