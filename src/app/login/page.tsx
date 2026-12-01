import { redirect } from 'next/navigation';
import { safeNextPath } from '@/lib/auth-next';
import { AuthScreen } from '@/components/auth/auth-screen';
import { getCurrentUser } from '@/lib/server/auth';

export const instant = false;

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; next?: string }>;
}) {
  const [{ error, next }, user] = await Promise.all([searchParams, getCurrentUser()]);
  if (user) redirect(safeNextPath(next));

  return <AuthScreen initialError={error} nextPath={safeNextPath(next)} />;
}
