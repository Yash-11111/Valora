/**
 * Accepts only same-site relative paths. Rejects protocol-relative URLs,
 * backslash tricks, control characters, and auth routes that would loop.
 */
export function safeNextPath(value: unknown): string {
  if (typeof value !== 'string') return '/';

  const candidate = value.trim();
  if (
    !candidate.startsWith('/') ||
    candidate.startsWith('//') ||
    candidate.startsWith('/\\') ||
    /[\u0000-\u001f\u007f]/.test(candidate)
  ) {
    return '/';
  }

  try {
    const url = new URL(candidate, 'https://valora.invalid');
    if (url.origin !== 'https://valora.invalid') return '/';

    const pathname = url.pathname;
    if (!pathname.startsWith('/') || pathname.startsWith('//') || pathname.startsWith('/\\')) return '/';
    if (pathname === '/login' || pathname.startsWith('/login/') || pathname.startsWith('/api/auth')) return '/';

    return `${url.pathname}${url.search}${url.hash}`;
  } catch {
    return '/';
  }
}
