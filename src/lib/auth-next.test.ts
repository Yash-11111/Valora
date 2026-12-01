import { describe, expect, it } from 'vitest';
import { safeNextPath } from './auth-next';

describe('safeNextPath', () => {
  it('keeps same-site relative paths with query and hash', () => {
    expect(safeNextPath('/workspace?topic=graph#reader')).toBe('/workspace?topic=graph#reader');
    expect(safeNextPath('  /  ')).toBe('/');
  });

  it('rejects external, protocol-relative, control-character, and auth-loop targets', () => {
    expect(safeNextPath('https://evil.example.com')).toBe('/');
    expect(safeNextPath('//evil.example.com')).toBe('/');
    expect(safeNextPath('/\\evil.example.com')).toBe('/');
    expect(safeNextPath('/login?next=/workspace')).toBe('/');
    expect(safeNextPath('/api/auth/login')).toBe('/');
    expect(safeNextPath('/workspace\nSet-Cookie: x')).toBe('/');
    expect(safeNextPath(undefined)).toBe('/');
  });
});
