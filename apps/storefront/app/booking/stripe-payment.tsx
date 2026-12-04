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
    try {
      const result = await stripe.confirmPayment({
        elements,
        confirmParams: { return_url: `${location.origin}/orders/${id}` },
        redirect: 'if_required',
      });
      if (result.error?.type === 'card_error' || result.error?.type === 'validation_error') {
        setNotice(result.error.message ?? 'Controlla i dati della carta.');
        active.current = false;
        setBusy(false);
      } else setNotice('Verifico l’esito sul server. Non pagare di nuovo.');
    } catch {
      setNotice('Nessuna risposta. Verifico l’esito sul server; non pagare di nuovo.');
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
