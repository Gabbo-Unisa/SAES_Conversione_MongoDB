import type { Schemas } from '@eventflow/api-client';
import { seatLabel } from '@eventflow/event-contracts';
import { formatEventDateTime, formatPrice, venueAddress } from '../format';

type Facts = Schemas['EventFacts'];
type Change = { label: string; before: string; after: string };

const place = (facts: Facts) => `${venueAddress(facts)}, ${facts.city}`;

/**
 * Data e luogo cambiati rispetto a quelli che il cliente ha visto (UC-ACQ-01, 5d; UC-ACQ-03, 4b).
 * Il luogo è vuoto per gli eventi pubblicati prima che Reservation lo ricevesse: non si confronta.
 */
export function factChanges(seen: Facts, now: Facts): Change[] {
  const changes: Change[] = [];
  if (Date.parse(seen.startsAt) !== Date.parse(now.startsAt) || seen.timeZone !== now.timeZone)
    changes.push({
      label: 'Data e ora',
      before: formatEventDateTime(seen.startsAt, seen.timeZone),
      after: formatEventDateTime(now.startsAt, now.timeZone),
    });
  if (seen.venueName && now.venueName && place(seen) !== place(now))
    changes.push({ label: 'Luogo', before: place(seen), after: place(now) });
  return changes;
}

type Category = Pick<Schemas['SaleCategory'], 'id' | 'name' | 'priceMinor'>;
export function priceChanges(seen: Category[], now: Category[]): Change[] {
  return now.flatMap(({ id, name, priceMinor }) => {
    const before = seen.find((category) => category.id === id);
    return before && before.priceMinor !== priceMinor
      ? [
          {
            label: `Prezzo di «${name}»`,
            before: formatPrice(before.priceMinor),
            after: formatPrice(priceMinor),
          },
        ]
      : [];
  });
}

type Seat = Schemas['PublicSale']['seats'][number];
/** Posti scelti che intanto sono passati a un'altra categoria, di solito con un altro prezzo. */
export function seatChanges(chosen: Iterable<Seat>, now: Seat[]): Change[] {
  const current = new Map(now.map((seat) => [seat.seatId, seat]));
  const offer = ({ categoryName, priceMinor }: Seat) =>
    `${categoryName}, ${formatPrice(priceMinor)}`;
  return [...chosen].flatMap((before) => {
    const after = current.get(before.seatId);
    return after?.state === 'LIBERO' && after.categoryId !== before.categoryId
      ? [{ label: seatLabel(after), before: offer(before), after: offer(after) }]
      : [];
  });
}

/** Le variazioni da leggere prima di confermare di nuovo. */
export function ChangeList({ changes }: { changes: Change[] }) {
  return (
    <dl className="event-changes">
      {changes.map(({ label, before, after }) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd>
            Prima: <s>{before}</s>
            <br />
            Adesso: <strong>{after}</strong>
          </dd>
        </div>
      ))}
    </dl>
  );
}

/** Quello che il cliente conferma, nella forma che si aspettano Reservation e Order. */
export const confirmedEvent = ({ startsAt, venueName, city, address }: Facts) => ({
  startsAt,
  venueName,
  city,
  address,
});
