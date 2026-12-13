import { Field, Select } from '@eventflow/ui';
import { localTimeChoices } from './event-time';

export const dateLabels = {
  startsAt: 'Inizio dell’evento',
  endsAt: 'Fine dell’evento',
  salesStartsAt: 'Inizio della vendita',
  salesEndsAt: 'Fine della vendita',
} as const;
export type DateField = keyof typeof dateLabels;
export type LocalDate = { value: string; offset: string };
export type Schedule = Record<DateField, LocalDate>;

export function EventSchedule({
  zone,
  schedule,
  locked = false,
  onChange,
}: {
  zone: string;
  schedule: Schedule;
  /** Evento in corso: inizio e fine non si cambiano più. */
  locked?: boolean;
  onChange: (field: DateField, value: LocalDate) => void;
}) {
  return (
    <div className="schedule-fields">
      {(Object.keys(dateLabels) as DateField[]).map((field) => (
        <LocalDateField
          key={field}
          label={dateLabels[field]}
          date={schedule[field]}
          zone={zone}
          required
          disabled={locked && (field === 'startsAt' || field === 'endsAt')}
          onChange={(date) => onChange(field, date)}
        />
      ))}
    </div>
  );
}

export function LocalDateField({
  label,
  date,
  zone,
  required = false,
  disabled = false,
  onChange,
}: {
  label: string;
  date: LocalDate;
  zone: string;
  required?: boolean;
  disabled?: boolean;
  onChange: (value: LocalDate) => void;
}) {
  let choices: ReturnType<typeof localTimeChoices> = [];
  let error: string | undefined;
  if (date.value)
    try {
      choices = localTimeChoices(date.value, zone);
      if (choices.length === 0) error = 'Quest’ora non esiste per il cambio dell’ora legale.';
    } catch {
      error = 'Controlla la data e il fuso orario.';
    }
  return (
    <div>
      <Field
        label={label}
        type="datetime-local"
        required={required}
        disabled={disabled}
        value={date.value}
        error={error}
        onChange={(event) => onChange({ value: event.target.value, offset: '' })}
      />
      {choices.length > 1 && (
        <Select
          label={`${label}: scarto da UTC`}
          required
          value={date.offset}
          onChange={(event) => onChange({ ...date, offset: event.target.value })}
        >
          <option value="">Quest’ora compare due volte: scegli</option>
          {choices.map((choice) => (
            <option key={choice.offset} value={choice.offset}>
              UTC{choice.offset}
            </option>
          ))}
        </Select>
      )}
    </div>
  );
}
