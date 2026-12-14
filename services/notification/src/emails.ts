import type { EventWhenWhere } from '@eventflow/event-contracts';
import type { AlertDocument } from './collections';

const link = (origin: string, path: string) => new URL(path, origin).href;

/** La conferma d'acquisto (UC-ACQ-03, 9a): i biglietti sono pronti e si vedono dal sito. */
export function confirmationEmail(origin: string, orderId: string) {
  return {
    subject: 'I tuoi biglietti SAES-OPS sono pronti',
    text: [
      'I tuoi biglietti sono pronti. Accedi al tuo account SAES-OPS per vedere il QR del tuo posto.',
      link(origin, `/orders/${orderId}`),
    ].join('\n\n'),
  };
}

/** Data e ora nel fuso orario del luogo, come le legge chi ci va. */
const moment = (instant: string, timeZone: string) =>
  new Intl.DateTimeFormat('it-IT', {
    timeZone,
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(instant));

const when = ({ startsAt, endsAt, timeZone }: EventWhenWhere) =>
  `dal ${moment(startsAt, timeZone)} al ${moment(endsAt, timeZone)} (${timeZone})`;

/** Come sul sito: se l'indirizzo comincia già con il nome del luogo, non si ripete. */
const where = ({ venueName, address, city }: EventWhenWhere) =>
  (address.startsWith(venueName) ? [address, city] : [venueName, address, city]).join(', ');

/** L'avviso di variazione (UC-EVT-02, 3a): dice che cosa è cambiato e riporta i valori nuovi. */
export function changeEmail(
  origin: string,
  alert: Pick<AlertDocument, 'title' | 'eventId' | 'previous' | 'current'>,
) {
  const changes = (
    [
      ['Data e ora', when],
      ['Luogo', where],
    ] as const
  )
    .filter(([, value]) => value(alert.previous) !== value(alert.current))
    .map(
      ([label, value]) =>
        `${label}\n  adesso: ${value(alert.current)}\n  prima: ${value(alert.previous)}`,
    );
  // Due modifiche che si annullano: non c'è un «prima» diverso, si riportano i dati validi.
  if (!changes.length)
    changes.push(
      `Data e luogo sono tornati come prima.\n  ${when(alert.current)}\n  ${where(alert.current)}`,
    );
  return {
    subject: `Cambiamenti per «${alert.title}»`,
    text: [
      `L’organizzatore ha cambiato un evento per cui hai una prenotazione o un biglietto: «${alert.title}».`,
      ...changes,
      'I biglietti che hai già restano validi.',
      link(origin, `/events/${alert.eventId}`),
    ].join('\n\n'),
  };
}
