import { redirect } from 'next/navigation';
import { AuthScreen } from '@/components/auth/auth-screen';
import { getCurrentUser } from '@/lib/server/auth';

export const instant = false;


export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>
}) {
  const [{ error }, user] = await Promise.all([searchParams, getCurrentUser()]);
  if (user) redirect('/');

  return (
    <AuthScreen
      initialError={error}
    />
  );
}
