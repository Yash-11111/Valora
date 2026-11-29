import { redirect } from 'next/navigation';
import { Dashboard } from '@/components/dashboard/dashboard';
import { getCurrentUser } from '@/lib/server/auth';

export const instant = false;


export default async function Home() {
  const user = await getCurrentUser();
  if (!user) redirect('/login');
  return <Dashboard user={user} />;
}
