import { AuthPage } from '../auth-page';
import { GoogleLink } from '../google-link';
import { safeReturnTo } from '../identity-api';

export const metadata = {
  title: 'Collega Google — SAES-OPS',
  robots: { index: false, follow: false },
};
export const dynamic = 'force-dynamic';

export default async function GoogleLinkPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const query = await searchParams;
  return (
    <AuthPage>
      <GoogleLink returnTo={safeReturnTo(query['returnTo'])} failed={Boolean(query['errore'])} />
    </AuthPage>
  );
}
