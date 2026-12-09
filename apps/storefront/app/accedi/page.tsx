import { AuthForm } from '../auth-form';
import { AuthPage } from '../auth-page';
import { safeReturnTo } from '../identity-api';

export const metadata = { title: 'Accedi — SAES-OPS', robots: { index: false, follow: false } };
// Il pulsante di Google dipende dalla configurazione dell'installazione, letta a ogni richiesta.
export const dynamic = 'force-dynamic';

export default async function SignInPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const query = await searchParams;
  return (
    <AuthPage>
      <AuthForm
        mode="sign-in"
        returnTo={safeReturnTo(query['returnTo'])}
        google={Boolean(process.env.GOOGLE_CLIENT_ID)}
        initialError={
          query['errore'] === 'google' ? 'Accesso con Google non riuscito. Riprova.' : undefined
        }
      />
    </AuthPage>
  );
}
