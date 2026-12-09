import { AuthForm } from '../auth-form';
import { AuthPage } from '../auth-page';
import { safeReturnTo } from '../identity-api';

export const metadata = {
  title: 'Registrati — SAES-OPS',
  robots: { index: false, follow: false },
};
export const dynamic = 'force-dynamic';

export default async function SignUpPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const query = await searchParams;
  return (
    <AuthPage>
      <AuthForm
        mode="sign-up"
        returnTo={safeReturnTo(query['returnTo'])}
        google={Boolean(process.env.GOOGLE_CLIENT_ID)}
      />
    </AuthPage>
  );
}
