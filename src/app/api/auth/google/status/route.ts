import { connection, NextRequest, NextResponse } from 'next/server';
import { getAuthEnvReadiness } from '@/lib/server/auth-config';

export async function GET(request: NextRequest) {
  // Readiness reflects runtime environment values, not build-time values.
  await connection();
  const readiness = getAuthEnvReadiness(request);

  return NextResponse.json(readiness, {
    headers: { 'Cache-Control': 'no-store, max-age=0' },
  });
}
