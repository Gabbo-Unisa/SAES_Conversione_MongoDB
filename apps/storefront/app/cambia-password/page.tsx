import { AuthPage } from '../auth-page';
import { safeReturnTo } from '../identity-api';
import { PasswordForm } from '../password-form';

export const metadata = {
  title: 'Scegli una nuova password — SAES-OPS',
  robots: { index: false, follow: false },
};
export const dynamic = 'force-dynamic';

export default async function ChangePasswordPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const query = await searchParams;
  return (
    <AuthPage>
      <PasswordForm returnTo={safeReturnTo(query['returnTo'])} />
    </AuthPage>
  );
}
