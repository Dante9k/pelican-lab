import { describe, expect, it } from 'vitest';
import { equalSecret, isPublicAddress, normalizeBaseUrl, redact } from '../server/security';

const policy = { allowPrivate: false, allowedHosts: [] };
describe('upstream network policy', () => {
  it.each([
    '127.0.0.1',
    '10.0.0.1',
    '192.168.1.1',
    '169.254.169.254',
    '0.0.0.0',
    '::1',
    '::ffff:127.0.0.1',
    'fc00::1',
    'fe80::1',
    '224.0.0.1',
  ])('blocks special address %s', (address) => expect(isPublicAddress(address)).toBe(false));
  it.each(['8.8.8.8', '1.1.1.1', '2606:4700:4700::1111'])('accepts public address %s', (address) =>
    expect(isPublicAddress(address)).toBe(true),
  );
  it('normalizes standard, custom and full endpoint addresses', () => {
    expect(normalizeBaseUrl('https://example.com/', policy)).toBe('https://example.com/v1');
    expect(normalizeBaseUrl('https://example.com/custom/v1/chat/completions', policy)).toBe(
      'https://example.com/custom/v1',
    );
    expect(normalizeBaseUrl('https://example.com/v1/models/', policy)).toBe(
      'https://example.com/v1',
    );
  });
  it.each([
    'http://localhost/v1',
    'http://2130706433',
    'http://0x7f000001',
    'http://[::1]',
    'file:///tmp/a',
    'https://user:pass@example.com',
    'https://example.com?key=secret',
  ])('rejects unsafe URL %s', (url) => expect(() => normalizeBaseUrl(url, policy)).toThrow());
  it('allows explicitly configured private providers and exact allowlists', () => {
    expect(
      normalizeBaseUrl('http://localhost:11434/v1', {
        allowPrivate: true,
        allowedHosts: ['localhost'],
      }),
    ).toBe('http://localhost:11434/v1');
    expect(() =>
      normalizeBaseUrl('https://example.com.evil.test/v1', {
        ...policy,
        allowedHosts: ['example.com'],
      }),
    ).toThrow();
  });
  it('redacts credentials from upstream errors', () => {
    expect(redact('Invalid sk-secret and Bearer abc', 'sk-secret')).toBe(
      'Invalid [REDACTED] and Bearer [REDACTED]',
    );
    expect(equalSecret('abc', 'abc')).toBe(true);
    expect(equalSecret('abc', 'abcd')).toBe(false);
  });
});
