import { AuthPage } from '../auth-page';
import { safeReturnTo } from '../identity-api';
import { ProfileForm } from '../profile-form';

export const metadata = {
  title: 'Completa il profilo — SAES-OPS',
  robots: { index: false, follow: false },
};
export const dynamic = 'force-dynamic';

export default async function CompleteProfilePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const query = await searchParams;
  return (
    <AuthPage>
      <ProfileForm returnTo={safeReturnTo(query['returnTo'])} />
    </AuthPage>
  );
}
