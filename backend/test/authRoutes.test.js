import request from 'supertest';
import { describe, expect, it } from 'vitest';
import {
  latestCodeFor,
  makeHttpApp,
  TEST_ORIGIN,
  TEST_PASSWORD as PASSWORD,
} from './helpers.js';

async function registerVerifyLogin(app, mailer, { email, username, password = PASSWORD }) {
  const agent = request.agent(app);

  const register = await agent
    .post('/v1/auth/register')
    .set('Origin', TEST_ORIGIN)
    .send({ email, password, username });
  expect(register.status).toBe(201);

  const { code } = latestCodeFor(mailer, email, 'email_verification');
  const confirm = await agent
    .post('/v1/auth/email-verification/confirm')
    .set('Origin', TEST_ORIGIN)
    .send({ email, code });
  expect(confirm.status).toBe(204);

  const login = await agent
    .post('/v1/auth/login')
    .set('Origin', TEST_ORIGIN)
    .send({ account: email, password });
  expect(login.status).toBe(200);

  return { agent, register, login };
}

describe('authentication HTTP flow', () => {
  it('registers, verifies, logs in, refreshes, logs out, and protects routes', async () => {
    const { app, mailer } = makeHttpApp();
    const agent = request.agent(app);
    const email = 'http-flow@example.com';

    const register = await agent
      .post('/v1/auth/register')
      .set('Origin', TEST_ORIGIN)
      .send({ email, password: PASSWORD, username: 'http_flow_user' });
    expect(register.status).toBe(201);
    expect(register.body.user).toMatchObject({ email, emailVerified: false, accountType: 'regular' });
    expect(register.headers['cache-control']).toContain('no-store');

    const { code } = latestCodeFor(mailer, email, 'email_verification');

    const blocked = await agent
      .post('/v1/auth/login')
      .set('Origin', TEST_ORIGIN)
      .send({ account: email, password: PASSWORD });
    expect(blocked.status).toBe(403);
    expect(blocked.body.error.code).toBe('EMAIL_NOT_VERIFIED');

    await agent
      .post('/v1/auth/email-verification/confirm')
      .set('Origin', TEST_ORIGIN)
      .send({ email, code })
      .expect(204);

    const login = await agent
      .post('/v1/auth/login')
      .set('Origin', TEST_ORIGIN)
      .send({ account: email, password: PASSWORD });
    expect(login.status).toBe(200);
    expect(login.body.user.emailVerified).toBe(true);

    const cookies = login.headers['set-cookie'] ?? [];
    const accessCookie = cookies.find((cookie) => cookie.startsWith('access_token='));
    const refreshCookie = cookies.find((cookie) => cookie.startsWith('refresh_token='));
    expect(accessCookie).toMatch(/HttpOnly/);
    expect(accessCookie).toMatch(/SameSite=Lax/);
    expect(accessCookie).toMatch(/Path=\/v1/);
    expect(accessCookie).not.toMatch(/Max-Age=/);
    expect(refreshCookie).toMatch(/HttpOnly/);
    expect(refreshCookie).toMatch(/Path=\/v1\/auth/);
    expect(refreshCookie).toMatch(/Max-Age=/);

    const me = await agent.get('/v1/users/me');
    expect(me.status).toBe(200);
    expect(me.body.email).toBe(email);
    expect(me.headers['cache-control']).toContain('no-store');

    await agent.post('/v1/auth/refresh').set('Origin', TEST_ORIGIN).expect(204);
    await agent.post('/v1/auth/logout').set('Origin', TEST_ORIGIN).expect(204);

    await agent.get('/v1/users/me').expect(401);
    await agent.post('/v1/auth/refresh').set('Origin', TEST_ORIGIN).expect(401);
  });

  it('requires an access token for owner endpoints', async () => {
    const { app } = makeHttpApp();
    const response = await request(app).get('/v1/users/me');
    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe('UNAUTHORIZED');
  });
});

describe('CSRF protection', () => {
  it('rejects state-changing requests with a missing or foreign Origin', async () => {
    const { app } = makeHttpApp();
    const body = { account: 'nobody@example.com', password: 'some-long-password' };

    const missing = await request(app).post('/v1/auth/login').send(body);
    expect(missing.status).toBe(403);
    expect(missing.body.error.code).toBe('CSRF_REJECTED');

    const foreign = await request(app)
      .post('/v1/auth/login')
      .set('Origin', 'http://evil.example')
      .send(body);
    expect(foreign.status).toBe(403);
    expect(foreign.body.error.code).toBe('CSRF_REJECTED');

    const allowed = await request(app)
      .post('/v1/auth/login')
      .set('Origin', TEST_ORIGIN)
      .send(body);
    expect(allowed.status).toBe(401);
    expect(allowed.body.error.code).toBe('INVALID_CREDENTIALS');
  });

  it('does not require an Origin for safe requests', async () => {
    const { app } = makeHttpApp();
    const response = await request(app).get('/health');
    expect(response.status).toBe(200);
  });
});

describe('request validation', () => {
  it('returns structured field errors', async () => {
    const { app } = makeHttpApp();
    const response = await request(app)
      .post('/v1/auth/register')
      .set('Origin', TEST_ORIGIN)
      .send({ email: 'not-an-email', password: 'short' });

    expect(response.status).toBe(422);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
    expect(Array.isArray(response.body.error.details)).toBe(true);
    expect(response.body.error.details.length).toBeGreaterThan(0);
  });
});

describe('account deletion over HTTP', () => {
  it('stalls the account but still answers deletion re-requests', async () => {
    const { app, mailer } = makeHttpApp();
    const email = 'http-delete@example.com';
    const { agent } = await registerVerifyLogin(app, mailer, { email, username: 'http_delete_user' });

    const deletion = await agent
      .post('/v1/users/me/deletion-request')
      .set('Origin', TEST_ORIGIN)
      .send({ keepPosts: true });
    expect(deletion.status).toBe(201);
    expect(deletion.body).toMatchObject({ keepPosts: true });

    const me = await agent.get('/v1/users/me');
    expect(me.status).toBe(403);
    expect(me.body.error.code).toBe('ACCOUNT_PENDING_DELETION');

    const again = await agent
      .post('/v1/users/me/deletion-request')
      .set('Origin', TEST_ORIGIN)
      .send({ keepPosts: false });
    expect(again.status).toBe(409);
    expect(again.body.error.code).toBe('DELETION_ALREADY_REQUESTED');
  });
});

describe('rate limiting', () => {
  it('returns 429 with a Retry-After header when the limit is exceeded', async () => {
    const { app } = makeHttpApp({ rateLimit: { enabled: true, max: 2, windowMs: 60000 } });
    const send = () =>
      request(app)
        .post('/v1/auth/password-reset/request')
        .set('Origin', TEST_ORIGIN)
        .send({ email: 'nobody@example.com' });

    expect((await send()).status).toBe(202);
    expect((await send()).status).toBe(202);

    const limited = await send();
    expect(limited.status).toBe(429);
    expect(limited.body.error.code).toBe('RATE_LIMITED');
    expect(limited.headers['retry-after']).toBeDefined();
  });
});
