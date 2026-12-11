import { describe, expect, it } from 'vitest';
import { signAccessToken, verifyAccessToken } from '../src/lib/jwt.js';
import { checkPasswordPolicy, hashSecret, verifySecret } from '../src/lib/password.js';
import { generateNumericCode, generateOpaqueToken, hashToken } from '../src/lib/tokens.js';
import { checkUsername, generateUsername } from '../src/lib/username.js';
import { normalizeEmail, toPublicUser } from '../src/services/authService.js';
import { makeTestConfig } from './helpers.js';

describe('password policy', () => {
  const policy = { minLength: 12, maxLength: 128 };

  it('accepts passwords within the configured bounds', () => {
    expect(checkPasswordPolicy('a'.repeat(12), policy)).toEqual([]);
    expect(checkPasswordPolicy('a'.repeat(128), policy)).toEqual([]);
  });

  it('rejects short and long passwords', () => {
    expect(checkPasswordPolicy('short', policy)).toHaveLength(1);
    expect(checkPasswordPolicy('a'.repeat(129), policy)).toHaveLength(1);
  });

  it('rejects non-string passwords', () => {
    expect(checkPasswordPolicy(123456789012, policy)).toHaveLength(1);
  });
});

describe('password hashing', () => {
  it('verifies a correct password and rejects a wrong one', async () => {
    const hash = await hashSecret('correct-horse-battery-staple');
    expect(hash).not.toContain('correct-horse-battery-staple');
    await expect(verifySecret(hash, 'correct-horse-battery-staple')).resolves.toBe(true);
    await expect(verifySecret(hash, 'wrong-password')).resolves.toBe(false);
  });

  it('rejects malformed hashes without throwing', async () => {
    await expect(verifySecret('not-a-hash', 'anything')).resolves.toBe(false);
    await expect(verifySecret(undefined, 'anything')).resolves.toBe(false);
  });
});

describe('username rules', () => {
  it('accepts valid usernames', () => {
    expect(checkUsername('custom_user-1')).toEqual([]);
    expect(checkUsername('abc')).toEqual([]);
  });

  it('rejects invalid usernames', () => {
    expect(checkUsername('ab')).not.toHaveLength(0);
    expect(checkUsername('has@at')).not.toHaveLength(0);
    expect(checkUsername('has space')).not.toHaveLength(0);
    expect(checkUsername('a'.repeat(101))).not.toHaveLength(0);
  });

  it('generates unique-looking valid usernames', () => {
    const first = generateUsername();
    const second = generateUsername();
    expect(checkUsername(first)).toEqual([]);
    expect(first).not.toBe(second);
  });
});

describe('token and code helpers', () => {
  it('generates opaque tokens and stable hashes', () => {
    const token = generateOpaqueToken();
    expect(token.length).toBeGreaterThan(20);
    const hash = hashToken(token);
    expect(hash).toMatch(/^[0-9a-f]{64}$/);
    expect(hashToken(token)).toBe(hash);
    expect(hashToken(`${token}x`)).not.toBe(hash);
  });

  it('generates fixed-length numeric codes', () => {
    for (let i = 0; i < 20; i += 1) {
      expect(generateNumericCode(6)).toMatch(/^\d{6}$/);
    }
  });
});

describe('access token', () => {
  const config = makeTestConfig();

  it('round-trips the subject and account type', () => {
    const token = signAccessToken({ userId: 'user-1', accountType: 'regular' }, config);
    const payload = verifyAccessToken(token, config);
    expect(payload.userId).toBe('user-1');
    expect(payload.accountType).toBe('regular');
  });

  it('rejects tokens signed with another secret', () => {
    const token = signAccessToken({ userId: 'user-1', accountType: 'regular' }, config);
    const otherConfig = makeTestConfig({ accessToken: { secret: 'another-secret' } });
    expect(() => verifyAccessToken(token, otherConfig)).toThrow();
  });
});

describe('serialization helpers', () => {
  it('normalizes email addresses', () => {
    expect(normalizeEmail('  User@Example.COM ')).toBe('user@example.com');
  });

  it('serializes a public user without sensitive fields', () => {
    const user = toPublicUser({
      id: 'user-1',
      creationDate: new Date('2026-12-08T00:00:00.000Z'),
      username: 'example',
      email: 'user@example.com',
      emailVerified: true,
      passwordHash: 'secret',
      accountType: 'regular',
    });
    expect(user).toEqual({
      id: 'user-1',
      username: 'example',
      email: 'user@example.com',
      emailVerified: true,
      accountType: 'regular',
      createdAt: '2026-12-08T00:00:00.000Z',
    });
  });
});
