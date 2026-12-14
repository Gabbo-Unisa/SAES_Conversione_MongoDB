import { DISPLAY_LOCALE, formatPercent } from '@eventflow/ui/format';

/** La quota arriva in percentuale (25 = 25%); a totale zero non si calcola (UC-REP-02 e 04). */
export const formatShare = (share: number | null) =>
  share === null ? 'non applicabile' : formatPercent(share / 100);

const moment = new Intl.DateTimeFormat(DISPLAY_LOCALE, {
  dateStyle: 'short',
  timeStyle: 'medium',
});
/** L'istante a cui si riferisce un cruscotto, nell'ora di chi guarda. */
export const formatAsOf = (instant: string) => moment.format(new Date(instant));
