import { Suspense } from 'react';
import { WorkspaceView } from '@/components/workspace/workspace-view';
import { getCurrentUser } from '@/lib/server/auth';
import { redirect } from 'next/navigation';

export const instant = false;

function WorkspaceFallback() {
  return (
    <main className="valora-dot-grid flex min-h-screen items-center justify-center">
      <div className="text-muted flex flex-col items-center gap-3 text-sm">
        <span className="border-psych h-6 w-6 animate-spin rounded-full border-2 border-t-transparent" />
        Preparing your map…
      </div>
    </main>
  );
}


export default async function WorkspacePage() {
  const user = await getCurrentUser();
  if (!user) redirect('/login');

  return (
    <Suspense fallback={<WorkspaceFallback />}>
      <WorkspaceView />
    </Suspense>
  );
}
