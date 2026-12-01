export const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function normalizeEmail(value: unknown): string {
  return typeof value === 'string' ? value.trim().toLowerCase() : '';
}

export function isValidEmail(value: unknown): boolean {
  const email = normalizeEmail(value);
  return email.length > 0 && email.length <= 254 && EMAIL_PATTERN.test(email);
}

export function parseEmail(value: unknown): string | null {
  const email = normalizeEmail(value);
  return isValidEmail(email) ? email : null;
}

export function parseName(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const name = value.trim();
  return name.length >= 1 && name.length <= 80 ? name : null;
}

export function parsePassword(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  return value.length >= 8 && value.length <= 128 && !value.includes('\0') ? value : null;
}
