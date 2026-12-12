import cookieParser from 'cookie-parser';
import cors from 'cors';
import express from 'express';
import { csrfGuard } from './middleware/csrf.js';
import { errorHandler, notFound } from './middleware/errorHandler.js';
import { createAdminRouter } from './routes/admin.js';
import { createAuthRouter } from './routes/auth.js';
import { createBottlesRouter } from './routes/bottles.js';
import { createInternalRouter } from './routes/internal.js';
import { createNotificationsRouter } from './routes/notifications.js';
import { createReportsRouter } from './routes/reports.js';
import { createTagsRouter } from './routes/tags.js';
import { createTreeHollowRouter } from './routes/treeHollow.js';
import { createUsersRouter } from './routes/users.js';
import { createAdminService } from './services/adminService.js';
import { createAuthService } from './services/authService.js';
import { createCommunityService } from './services/communityService.js';
import { createNotificationService } from './services/notificationService.js';

/**
 * Build the Express application from injected dependencies.
 *
 * Dependencies are passed in (rather than imported as singletons) so tests can
 * supply in-memory repositories and a fake mailer.
 */
export function createApp({ config, repos, mailer }) {
  const auth = createAuthService({ config, repos, mailer });
  const admin = createAdminService({ config, repos });
  const notifications = createNotificationService({ repos });
  const community = createCommunityService({ config, repos });
  const app = express();

  // The app may run behind a reverse proxy; trust it for client IP handling.
  app.set('trust proxy', 1);
  app.disable('x-powered-by');

  // Order matters: parse JSON and cookies before any route can read them.
  app.use(express.json({ limit: '100kb' }));
  app.use(cookieParser());

  // The internal service-to-service API is mounted before the public CORS and
  // CSRF layers and never authenticates user cookies. It uses a shared secret.
  app.use('/v1/internal', createInternalRouter({ config, notifications }));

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

  // Enforce CSRF before any public state-changing route can act.
  app.use(csrfGuard(config));

  app.get('/health', (req, res) => {
    res.json({ status: 'ok' });
  });

  app.use('/v1/auth', createAuthRouter({ config, auth }));
  app.use('/v1/users', createUsersRouter({ config, auth, repos, community }));
  app.use('/v1/notifications', createNotificationsRouter({ config, notifications, repos }));
  app.use('/v1/admin', createAdminRouter({ config, admin, repos, notifications, community }));
  app.use('/v1/tags', createTagsRouter({ config, community }));
  app.use(
    '/v1/tree-hollow',
    createTreeHollowRouter({ config, community, repos }),
  );
  app.use('/v1/bottles', createBottlesRouter({ config, community, repos }));
  app.use('/v1', createReportsRouter({ config, community, repos }));

  // Unmatched routes and all thrown errors funnel through these last.
  app.use(notFound);
  app.use(errorHandler);

  return { app, auth, admin, notifications, community };
}
