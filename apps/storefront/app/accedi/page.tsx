import { AuthForm } from '../auth-form';
import { AuthPage } from '../auth-page';
import { redirect } from 'next/navigation';
import {
  googleCancelDestination,
  googleLinkPage,
  googleNotLinked,
  safeReturnTo,
} from '../identity-api';

export const metadata = { title: 'Accedi — SAES-OPS', robots: { index: false, follow: false } };
// Il pulsante di Google dipende dalla configurazione dell'installazione, letta a ogni richiesta.
export const dynamic = 'force-dynamic';

export default async function SignInPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const query = await searchParams;
  const cancelled = googleCancelDestination(query);
  if (cancelled) redirect(cancelled);
  // UC-ACC-03, 5b: dopo la password si passa dalla conferma del collegamento con Google.
  const toLink = googleNotLinked(query);
  const returnTo = safeReturnTo(query['returnTo']);
  return (
    <AuthPage>
      <AuthForm
        mode="sign-in"
        returnTo={toLink ? googleLinkPage(returnTo) : returnTo}
        google={Boolean(process.env.GOOGLE_CLIENT_ID)}
        initialError={
          toLink
            ? 'Esiste già un account con l’email di Google. Accedi con la sua password: poi potrai collegare Google.'
            : query['errore'] === 'google'
              ? 'Accesso con Google non riuscito. Riprova.'
              : undefined
        }
      />
    </AuthPage>
  );
}
