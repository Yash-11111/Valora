import { NextResponse } from 'next/server';
import { clearSessionCookie } from '@/lib/server/auth-http';
import { logAuthEvent } from '@/lib/server/auth-logger';

export async function POST() {
  const response = NextResponse.json(
    { success: true },
    { headers: { 'Cache-Control': 'no-store, max-age=0' } },
  );
  clearSessionCookie(response);
  logAuthEvent('info', 'auth.sign_out_succeeded', {});
  return response;
}
