import { connection, NextResponse } from 'next/server';
import { getCurrentUser } from '@/lib/server/auth';

export async function GET() {
  await connection();
  const user = await getCurrentUser();
  const headers = { 'Cache-Control': 'no-store, max-age=0' };

  if (!user) {
    return NextResponse.json({ authenticated: false }, { status: 401, headers });
  }
  return NextResponse.json({ authenticated: true, user }, { headers });
}
