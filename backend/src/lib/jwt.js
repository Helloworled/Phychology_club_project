import jwt from 'jsonwebtoken';

/**
 * Sign a short-lived access token.
 *
 * The payload carries the subject (user id) and account type; `iat` and `exp`
 * are added automatically by jsonwebtoken.
 */
export function signAccessToken({ userId, accountType }, config) {
  return jwt.sign({ accountType }, config.accessToken.secret, {
    subject: userId,
    expiresIn: config.accessToken.ttlSeconds,
    algorithm: 'HS256',
  });
}

/**
 * Verify an access token and normalize its payload.
 * Throws if the token is expired, tampered with, or signed with another key.
 */
export function verifyAccessToken(token, config) {
  const payload = jwt.verify(token, config.accessToken.secret, { algorithms: ['HS256'] });
  if (typeof payload === 'string' || !payload.sub) {
    throw new Error('Malformed access token payload.');
  }
  return {
    userId: payload.sub,
    accountType: payload.accountType,
    issuedAt: payload.iat,
    expiresAt: payload.exp,
  };
}
