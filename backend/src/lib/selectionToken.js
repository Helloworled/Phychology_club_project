import jwt from 'jsonwebtoken';

/**
 * Short-lived login selection tokens.
 *
 * When several account types match the same credentials, the login response
 * includes a selection token describing the candidates. The token is a signed
 * JWT (never stored) with a distinct audience so it cannot be used as an
 * access token, and vice versa.
 */
const SELECTION_AUDIENCE = 'login-selection';
const SELECTION_PURPOSE = 'login_selection';
const ACCOUNT_TYPES = new Set(['regular', 'admin', 'dev']);

export function signSelectionToken(candidates, config) {
  return jwt.sign({ purpose: SELECTION_PURPOSE, candidates }, config.accessToken.secret, {
    audience: SELECTION_AUDIENCE,
    expiresIn: config.loginSelection.ttlSeconds,
    algorithm: 'HS256',
  });
}

export function verifySelectionToken(token, config) {
  const payload = jwt.verify(token, config.accessToken.secret, {
    algorithms: ['HS256'],
    audience: SELECTION_AUDIENCE,
  });

  if (
    typeof payload === 'string' ||
    payload.purpose !== SELECTION_PURPOSE ||
    !Array.isArray(payload.candidates)
  ) {
    throw new Error('Malformed selection token payload.');
  }

  return payload.candidates.map((candidate) => {
    if (!candidate || !ACCOUNT_TYPES.has(candidate.accountType)) {
      throw new Error('Malformed selection token candidate.');
    }
    return { accountType: candidate.accountType, userId: candidate.userId ?? null };
  });
}
