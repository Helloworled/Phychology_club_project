/**
 * Build the security flags shared by both auth cookies.
 * HttpOnly keeps tokens out of JavaScript; SameSite=Lax pairs with the
 * Origin check performed by the CSRF middleware.
 */
function baseCookieOptions(config) {
  const options = {
    httpOnly: true,
    secure: config.cookies.secure,
    sameSite: 'lax',
  };
  if (config.cookies.domain) {
    options.domain = config.cookies.domain;
  }
  return options;
}

/**
 * Set the access and refresh cookies.
 *
 * The access cookie is a session cookie (no Max-Age): the JWT itself is
 * short-lived. The refresh cookie is persistent and path-scoped to the auth
 * endpoints so it is only sent to refresh/logout.
 */
export function setAuthCookies(res, session, config) {
  const base = baseCookieOptions(config);

  res.cookie('access_token', session.accessToken, {
    ...base,
    path: config.cookies.accessPath,
  });

  // Access-token-only sessions (the synthetic dev account) must not keep a
  // stale refresh cookie from a previous login.
  if (!session.refreshToken) {
    res.clearCookie('refresh_token', {
      ...base,
      path: config.cookies.refreshPath,
    });
    return;
  }

  const maxAge = Math.max(0, session.refreshExpiresAt.getTime() - Date.now());
  res.cookie('refresh_token', session.refreshToken, {
    ...base,
    path: config.cookies.refreshPath,
    maxAge,
  });
}

/** Clear both auth cookies (logout, password reset, or a failed refresh). */
export function clearAuthCookies(res, config) {
  const base = baseCookieOptions(config);

  res.clearCookie('access_token', {
    ...base,
    path: config.cookies.accessPath,
  });

  res.clearCookie('refresh_token', {
    ...base,
    path: config.cookies.refreshPath,
  });
}
