import { NextResponse } from 'next/server';
import {
  createPasswordUser,
  findPendingRegistrationByEmail,
  findUserByEmail,
  markPendingRegistrationEmailSent,
  replacePendingRegistration,
} from '@/lib/server/auth-db';
import { hasAuthProvider } from '@/lib/server/auth-db-types';
import { createVerificationToken, hashPassword } from '@/lib/server/auth';
import { getAuthStorageKind } from '@/lib/server/auth-config';
import { getAppBaseUrl, jsonError, publicUser, setSessionCookie } from '@/lib/server/auth-http';
import { logAuthEvent } from '@/lib/server/auth-logger';
import { parseEmail, parseName, parsePassword } from '@/lib/server/auth-validation';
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

function errorName(error: unknown): string {
  return error instanceof Error ? error.name : 'UnknownError';
}

function mongoErrorCode(error: unknown): string | null {
  if (!error || typeof error !== 'object' || !('code' in error)) return null;
  const code = (error as { code?: unknown }).code;
  return typeof code === 'number' || typeof code === 'string' ? String(code).slice(0, 32) : null;
}

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return jsonError('Please submit valid form details.', 400, 'INVALID_BODY');
  }

  const data = body && typeof body === 'object'
    ? (body as { name?: unknown; email?: unknown; password?: unknown })
    : {};
  const name = parseName(data.name);
  const email = parseEmail(data.email);
  const password = parsePassword(data.password);

  if (!name) return jsonError('Enter your name (1–80 characters).', 400, 'INVALID_NAME');
  if (!email) return jsonError('Enter a valid email address.', 400, 'INVALID_EMAIL');
  if (!password) return jsonError('Your password must be between 8 and 128 characters.', 400, 'INVALID_PASSWORD');

  try {
    const existing = await findUserByEmail(email);

    if (existing?.passwordHash) {
      logAuthEvent('warn', 'password.registration_duplicate', { reason: 'account_exists' });
      return jsonError('An account already exists with this email. Sign in instead.', 409, 'ACCOUNT_EXISTS');
    }

    // A Google-only account must prove control of the email before accepting a
    // password. Sending a one-time verification link prevents account takeover.
    if (existing && hasAuthProvider(existing, 'google')) {
      const pending = await findPendingRegistrationByEmail(email);
      if (pending?.lastSentAt && Date.now() - pending.lastSentAt < 60_000) {
        return jsonError(
          'A verification email was sent recently. Check your inbox and spam folder, or wait one minute.',
          429,
          'VERIFICATION_RATE_LIMITED',
        );
      }

      try {
        const delivery = await issueVerificationEmail(request, { email, name });
        logAuthEvent('info', 'password.link_verification_sent', {
          database: getAuthStorageKind(),
          delivery,
        });
        return NextResponse.json(
          {
            message:
              delivery === 'sent'
                ? 'An account already exists with this email via Google. We sent a verification link so you can securely add a password.'
                : 'An account already exists with this email via Google. A verification link was printed in the server terminal so you can securely add a password.',
            delivery,
            requiresVerification: true,
            code: 'GOOGLE_LINK_VERIFICATION_SENT',
          },
          { status: 202 },
        );
      } catch (error) {
        const reason =
          error instanceof Error && error.message === 'EMAIL_PROVIDER_NOT_CONFIGURED'
            ? 'email_provider_unavailable'
            : 'verification_email_failed';
        logAuthEvent('error', 'password.link_verification_failed', {
          reason,
          errorName: errorName(error),
        });
        return jsonError(
          'This account uses Google sign-in. Continue with Google, or contact the site owner to enable email verification for password access.',
          409,
          'GOOGLE_LINK_REQUIRES_EMAIL',
        );
      }
    }

    const passwordHash = await hashPassword(password);
    const user = await createPasswordUser({ email, name, passwordHash });
    const response = NextResponse.json(
      { user: publicUser(user), authenticated: true },
      { status: 201 },
    );
    setSessionCookie(response, user);
    logAuthEvent('info', 'password.registration_succeeded', {
      database: getAuthStorageKind(),
      providerCount: user.authProviders.length,
    });
    return response;
  } catch (error) {
    if (error instanceof Error && error.message === 'EMAIL_ALREADY_EXISTS') {
      logAuthEvent('warn', 'password.registration_duplicate', { reason: 'account_exists' });
      return jsonError('An account already exists with this email. Sign in instead.', 409, 'ACCOUNT_EXISTS');
    }

    logAuthEvent('error', 'password.registration_failed', {
      reason: 'storage_error',
      errorName: errorName(error),
      mongoCode: mongoErrorCode(error),
      database: getAuthStorageKind(),
    });
    return jsonError('We could not create your account. Please try again.', 500);
  }
}
