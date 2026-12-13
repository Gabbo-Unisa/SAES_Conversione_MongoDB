'use client';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Elements, PaymentElement, useElements, useStripe } from '@stripe/react-stripe-js';
import { loadStripe } from '@stripe/stripe-js/pure';
import { Alert, Button } from '@eventflow/ui';
import { formatPrice } from '../format';

const STRIPE_FORM_LOAD_TIMEOUT_MS = 15_000;

const clients = new Map<string, ReturnType<typeof loadStripe>>();
function client(key: string) {
  let value = clients.get(key);
  if (!value) {
    value = loadStripe(key).catch(() => null);
    clients.set(key, value);
  }
  return value;
}
type Props = {
  id: string;
  clientSecret: string;
  publishableKey: string;
  amountMinor: number;
  refresh: () => void;
};
export default function StripePayment(props: Props) {
  const [stripe] = useState(() => client(props.publishableKey));
  return (
    <Elements
      stripe={stripe}
      options={{
        clientSecret: props.clientSecret,
        locale: 'it',
        appearance: {
          theme: 'stripe',
          variables: { colorPrimary: '#285a45', borderRadius: '8px' },
        },
      }}
    >
      <Form id={props.id} amountMinor={props.amountMinor} refresh={props.refresh} />
    </Elements>
  );
}
function Form({ id, amountMinor, refresh }: Pick<Props, 'id' | 'amountMinor' | 'refresh'>) {
  const stripe = useStripe(),
    elements = useElements();
  const active = useRef(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [ready, setReady] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  useEffect(() => {
    if (ready) return;
    const timer = setTimeout(() => setLoadFailed(true), STRIPE_FORM_LOAD_TIMEOUT_MS);
    return () => clearTimeout(timer);
  }, [ready]);
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!stripe || !elements || active.current) return;
    active.current = true;
    setBusy(true);
    setNotice('');
    // Il pagamento presso Stripe è sempre lo stesso: riprovare non fa pagare due volte.
    const unlock = (message: string) => {
      setNotice(message);
      active.current = false;
      setBusy(false);
    };
    const uncertain =
      'Nessuna risposta certa. Verifico l’esito sul server: se il pulsante resta attivo puoi riprovare, non si paga due volte.';
    try {
      const result = await stripe.confirmPayment({
        elements,
        confirmParams: { return_url: `${location.origin}/orders/${id}` },
        redirect: 'if_required',
      });
      if (result.error?.type === 'validation_error')
        unlock(result.error.message ?? 'Controlla i dati della carta.');
      else if (result.error?.type === 'card_error')
        // Una carta rifiutata chiude questo tentativo: si riprova dalla prenotazione (UC-ACQ-03, 6b).
        setNotice(result.error.message ?? 'Pagamento rifiutato.');
      else if (result.error) unlock(uncertain);
      else setNotice('Verifico l’esito sul server. Non pagare di nuovo.');
    } catch {
      unlock(uncertain);
    } finally {
      refresh();
    }
  }
  return (
    <form className="payment-form" onSubmit={(event) => void submit(event)}>
      <p className="payment-badge">
        Stripe in modalità test · carta (Visa, Mastercard…) o PayPal, con dati di prova: nessun
        addebito reale
      </p>
      <PaymentElement
        onReady={() => {
          setReady(true);
          setLoadFailed(false);
        }}
        onLoadError={() => setLoadFailed(true)}
      />
      <Button type="submit" disabled={!stripe || !elements || !ready || busy}>
        {busy ? 'Verifico il pagamento…' : `Paga ${formatPrice(amountMinor)}`}
      </Button>
      {notice && <Alert>{notice}</Alert>}
      {loadFailed && (
        <Alert>
          Il modulo Stripe non si è caricato. Ricarica la pagina o prova un altro browser.{' '}
          <Button variant="secondary" onClick={() => location.reload()}>
            Ricarica la pagina
          </Button>
        </Alert>
      )}
    </form>
  );
}
