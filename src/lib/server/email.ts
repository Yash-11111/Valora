function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#039;');
}

export async function sendVerificationEmail(input: {
  email: string;
  name: string;
  verificationUrl: string;
}): Promise<'sent' | 'development'> {
  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.RESEND_FROM_EMAIL;

  if (!apiKey || !from) {
    if (process.env.NODE_ENV === 'production') {
      throw new Error('EMAIL_PROVIDER_NOT_CONFIGURED');
    }
    console.info(`[VALORA DEV] Email verification link for ${input.email}: ${input.verificationUrl}`);
    return 'development';
  }

  const safeName = escapeHtml(input.name);
  const safeUrl = escapeHtml(input.verificationUrl);
  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      from,
      to: [input.email],
      subject: 'Verify your VALORA email address',
      text: `Hi ${input.name},\n\nVerify your email address to activate your VALORA account:\n${input.verificationUrl}\n\nThis link expires in 30 minutes. If you did not create this account, you can ignore this email.`,
      html: `<!doctype html><html><body style="margin:0;background:#0b0d12;color:#eae6df;font-family:Arial,sans-serif;padding:32px"><div style="max-width:520px;margin:0 auto;background:#13161f;border:1px solid #232838;border-radius:16px;padding:32px"><p style="letter-spacing:4px;font-weight:700">VALORA</p><h1 style="font-size:24px">Verify your email</h1><p style="color:#b7bdc7">Hi ${safeName}, confirm that this email address belongs to you to activate your account.</p><p style="margin:28px 0"><a href="${safeUrl}" style="background:#a78bfa;color:#0b0d12;text-decoration:none;font-weight:700;padding:13px 20px;border-radius:10px;display:inline-block">Verify email address</a></p><p style="font-size:13px;color:#949ba8">This link expires in 30 minutes. If you did not create this account, you can ignore this email.</p></div></body></html>`,
    }),
  });

  if (!response.ok) {
    const details = await response.text().catch(() => '');
    console.error('Resend email delivery failed:', response.status, details.slice(0, 500));
    throw new Error('EMAIL_DELIVERY_FAILED');
  }

  return 'sent';
}
