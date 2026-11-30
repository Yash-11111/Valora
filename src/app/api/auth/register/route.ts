import { NextResponse } from 'next/server';
import { findPendingRegistrationByEmail, findUserByEmail, markPendingRegistrationEmailSent, replacePendingRegistration } from '@/lib/server/auth-db';
import { createVerificationToken } from '@/lib/server/auth';
import { getAppBaseUrl, jsonError } from '@/lib/server/auth-http';
import { sendVerificationEmail } from '@/lib/server/email';


async function issueVerificationEmail(
  request: Request,
  registration: { email: string; name: string },
) {
  const { token, tokenHash } = createVerificationToken();
  await replacePendingRegistration({
    email: registration.email,
    name: registration.name,
    tokenHash,
    expiresAt: Date.now() + 30 * 60 * 1000,
  });
  const baseUrl = getAppBaseUrl(request);
  if (!baseUrl) throw new Error('APP_ORIGIN_UNRESOLVED');
  const verificationUrl = new URL('/api/auth/verify-email', baseUrl);
  verificationUrl.searchParams.set('token', token);
  const delivery = await sendVerificationEmail({
    email: registration.email,
    name: registration.name,
    verificationUrl: verificationUrl.toString(),
  });
  // Start the resend cooldown only after the email provider accepts the message.
  await markPendingRegistrationEmailSent(registration.email);
  return delivery;
}

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return jsonError('Please submit valid form details.', 400);
  }

  const data = body && typeof body === 'object'
    ? (body as { name?: unknown; email?: unknown })
    : {};
  const name = typeof data.name === 'string' ? data.name.trim() : '';
  const email = typeof data.email === 'string' ? data.email.trim().toLowerCase() : '';

  if (name.length < 2 || name.length > 80) {
    return jsonError('Enter your name (2–80 characters).', 400);
  }
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return jsonError('Enter a valid email address.', 400);
  }

  if ((await findUserByEmail(email))?.emailVerifiedAt) {
    return jsonError('An account already exists with this email. Sign in instead.', 409, 'ACCOUNT_EXISTS');
  }
  const pending = await findPendingRegistrationByEmail(email);
  if (pending?.lastSentAt && Date.now() - pending.lastSentAt < 60_000) {
    return NextResponse.json({
      message: 'A verification email was already sent recently. Check your inbox and spam folder. You can request another email after one minute.',
      delivery: 'sent',
      alreadySent: true,
    });
  }

  try {
    const delivery = await issueVerificationEmail(request, { email, name });
    return NextResponse.json(
      {
        message:
          delivery === 'sent'
            ? 'Verification email sent. Open the link in your inbox to verify your address.'
            : 'A development verification link was printed in the server terminal. Verify your address there, then create your password.',
        delivery,
      },
      { status: 201 },
    );
  } catch (error) {
    console.error('Registration failed:', error);
    if (error instanceof Error && error.message === 'APP_ORIGIN_UNRESOLVED') {
      return jsonError('This server has no valid public URL configured. Please try again later.', 500);
    }
    if (error instanceof Error && error.message === 'EMAIL_PROVIDER_NOT_CONFIGURED') {
      return jsonError('Email verification is not configured on this server yet.', 503, 'EMAIL_NOT_CONFIGURED');
    }
    if (error instanceof Error && error.message === 'EMAIL_DELIVERY_FAILED') {
      return jsonError('We could not send the verification email. Please try again.', 502, 'EMAIL_DELIVERY_FAILED');
    }
    return jsonError('We could not start your registration. Please try again.', 500);
  }
}
