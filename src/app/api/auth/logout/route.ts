import { NextResponse } from 'next/server';
import { clearSessionCookie } from '@/lib/server/auth-http';


export async function POST() {
  const response = NextResponse.json({ success: true });
  clearSessionCookie(response);
  return response;
}
