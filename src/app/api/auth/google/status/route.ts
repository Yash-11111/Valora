import { NextResponse } from 'next/server';

export async function GET() {
  const missing = [
    !process.env.GOOGLE_CLIENT_ID?.trim() ? 'GOOGLE_CLIENT_ID' : null,
    !process.env.GOOGLE_CLIENT_SECRET?.trim() ? 'GOOGLE_CLIENT_SECRET' : null,
  ].filter((value): value is string => Boolean(value));

  return NextResponse.json(
    { configured: missing.length === 0, missing },
    { headers: { 'Cache-Control': 'no-store, max-age=0' } },
  );
}
