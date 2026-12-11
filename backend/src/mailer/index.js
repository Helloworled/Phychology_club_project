/**
 * Create a development mailer that logs verification codes and keeps them in
 * an in-memory outbox (tests read the outbox to retrieve codes).
 *
 * Replace this with an SMTP/provider-backed implementation in production. The
 * auth service only depends on `send({ to, purpose, code })`.
 */
export function createConsoleMailer({ log = console } = {}) {
  const outbox = [];

  return {
    outbox,
    async send({ to, purpose, code }) {
      const message = { to, purpose, code, sentAt: new Date() };
      outbox.push(message);

      const label = purpose === 'password_reset' ? 'Password reset' : 'Email verification';
      if (log && typeof log.info === 'function') {
        log.info(`[mailer] ${label} code for ${to}: ${code}`);
      }

      return message;
    },
  };
}
