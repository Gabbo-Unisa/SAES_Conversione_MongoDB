'use client';
import { useEffect, useState } from 'react';

const TICK_MS = 250;

/**
 * Tempo rimasto secondo l'orologio del server: si parte dall'ora della risposta e si toglie il tempo
 * passato da quando la richiesta è partita. L'orologio del dispositivo non conta.
 */
export function Countdown({
  until,
  serverNow,
  startedAt,
  label,
}: {
  until: string;
  serverNow: string;
  startedAt: number;
  label: string;
}) {
  const [tick, setTick] = useState(() => performance.now());
  useEffect(() => {
    const timer = setInterval(() => setTick(performance.now()), TICK_MS);
    return () => clearInterval(timer);
  }, []);
  const left = Date.parse(until) - Date.parse(serverNow) - Math.max(0, tick - startedAt);
  const seconds = Math.max(0, Math.floor(left / 1000));
  return (
    <p className="countdown" role="timer" aria-label={label}>
      {seconds
        ? `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`
        : 'Tempo scaduto. Verifico lo stato…'}
    </p>
  );
}
