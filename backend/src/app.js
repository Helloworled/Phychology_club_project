import cookieParser from 'cookie-parser';
import cors from 'cors';
import express from 'express';
import { csrfGuard } from './middleware/csrf.js';
import { errorHandler, notFound } from './middleware/errorHandler.js';
import { createAdminRouter } from './routes/admin.js';
import { createAuthRouter } from './routes/auth.js';
import { createUsersRouter } from './routes/users.js';
import { createAdminService } from './services/adminService.js';
import { createAuthService } from './services/authService.js';

/**
 * Build the Express application from injected dependencies.
 *
 * Dependencies are passed in (rather than imported as singletons) so tests can
 * supply in-memory repositories and a fake mailer.
 */
export function createApp({ config, repos, mailer }) {
  const auth = createAuthService({ config, repos, mailer });
  const admin = createAdminService({ config, repos });
  const app = express();

  // The app may run behind a reverse proxy; trust it for client IP handling.
  app.set('trust proxy', 1);
  app.disable('x-powered-by');

  // CORS must echo an explicit origin (never `*`) because cookies are sent.
  app.use(
    cors({
      origin(origin, callback) {
        if (origin && config.cors.allowedOrigins.includes(origin)) {
          return callback(null, true);
        }
        return callback(null, false);
      },
      credentials: true,
    }),
  );

  // Order matters: parse JSON and cookies before authentication, then enforce
  // CSRF before any route can act on a state-changing request.
  app.use(express.json({ limit: '100kb' }));
  app.use(cookieParser());
  app.use(csrfGuard(config));

  app.get('/health', (req, res) => {
    res.json({ status: 'ok' });
  });

  app.use('/v1/auth', createAuthRouter({ config, auth }));
  app.use('/v1/users', createUsersRouter({ config, auth, repos }));
  app.use('/v1/admin', createAdminRouter({ config, admin, repos }));

  // Unmatched routes and all thrown errors funnel through these last.
  app.use(notFound);
  app.use(errorHandler);

  return { app, auth, admin };
}
