import { VerifyEmailScreen } from '@/components/auth/verify-email-screen';

// searchParams contains request-time data from the verification URL.
export const instant = false;

export default async function VerifyEmailPage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string }>;
}) {
  const { token } = await searchParams;
  return <VerifyEmailScreen token={token ?? ''} />;
}
