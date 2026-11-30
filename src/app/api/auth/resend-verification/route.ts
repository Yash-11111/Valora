import { NextResponse } from 'next/server';
import { findPendingRegistrationByEmail, findUserByEmail, markPendingRegistrationEmailSent, replacePendingRegistration } from '@/lib/server/auth-db';
import { createVerificationToken } from '@/lib/server/auth';
import { getAppBaseUrl, jsonError } from '@/lib/server/auth-http';
import { sendVerificationEmail } from '@/lib/server/email';


export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return jsonError('Please enter a valid email address.', 400);
  }

  const data = body && typeof body === 'object' ? (body as { email?: unknown }) : {};
  const email = typeof data.email === 'string' ? data.email.trim().toLowerCase() : '';
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return jsonError('Enter a valid email address.', 400);
  }

  const genericMessage = 'If a pending registration exists for this address, a new verification email has been sent.';
  if ((await findUserByEmail(email))?.emailVerifiedAt) return NextResponse.json({ message: genericMessage });
  const pending = await findPendingRegistrationByEmail(email);
  if (!pending) return NextResponse.json({ message: genericMessage });
  if (pending.lastSentAt && Date.now() - pending.lastSentAt < 60_000) {
    const secondsRemaining = Math.max(1, Math.ceil((60_000 - (Date.now() - pending.lastSentAt)) / 1000));
    return jsonError(
      `A verification email was sent recently. Check your inbox and spam folder, or wait ${secondsRemaining} seconds before requesting another.`,
      429,
      'VERIFICATION_RATE_LIMITED',
    );
  }

  try {
    const { token, tokenHash } = createVerificationToken();
    await replacePendingRegistration({
      email: pending.email,
      name: pending.name,
      tokenHash,
      expiresAt: Date.now() + 30 * 60 * 1000,
    });
    const baseUrl = getAppBaseUrl(request);
    if (!baseUrl) throw new Error('APP_ORIGIN_UNRESOLVED');
    const url = new URL('/api/auth/verify-email', baseUrl);
    url.searchParams.set('token', token);
    const delivery = await sendVerificationEmail({
      email: pending.email,
      name: pending.name,
      verificationUrl: url.toString(),
    });
    // Do not consume the cooldown when email delivery fails.
    await markPendingRegistrationEmailSent(pending.email);
    return NextResponse.json({
      message: delivery === 'sent' ? genericMessage : 'Development verification link printed in the server terminal.',
    });
  } catch (error) {
    console.error('Resending verification email failed:', error);
    if (error instanceof Error && error.message === 'APP_ORIGIN_UNRESOLVED') {
      return jsonError('This server has no valid public URL configured. Please try again later.', 500);
    }
    if (error instanceof Error && error.message === 'EMAIL_PROVIDER_NOT_CONFIGURED') {
      return jsonError('Email verification is not configured on this server yet.', 503, 'EMAIL_NOT_CONFIGURED');
    }
    return jsonError('We could not send the verification email. Please try again.', 502);
  }
}
