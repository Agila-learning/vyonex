import cors from 'cors';
import express, { Express, Router } from 'express';
import helmet from 'helmet';
import morgan from 'morgan';
import { HealthCheckResponse } from '@vyonex/shared-types';
import { errorHandler } from './common/middleware/errorHandler';
import { notFoundHandler } from './common/middleware/notFoundHandler';
import { createGeneralRateLimiter } from './common/middleware/rateLimiter';
import { requestContext } from './common/middleware/requestContext';
import { sanitizeRequest } from './common/middleware/sanitizeRequest';
import { sendSuccess } from './common/utils/apiResponse';
import { getDatabaseHealth } from './config/database';
import { getEnv } from './config/env';
import { logger } from './config/logger';
import { monitoringService } from './config/monitoring';
import { adminRouter } from './modules/admin/admin.routes';
import {
  myAnalyticsRouter,
  videoAnalyticsRouter,
} from './modules/analytics/analytics.routes';
import { authRouter } from './modules/auth/auth.routes';
import { discoverRouter } from './modules/discover/discover.routes';
import { recommendationRouter } from './modules/discover/recommendation.routes';
import { feedPostRouter } from './modules/posts/feedPost.routes';
import {
  commentRouter,
  socialUserRouter,
  videoInteractionRouter,
} from './modules/interactions/interaction.routes';
import { mediaRouter } from './modules/media/media.routes';
import { messagingRouter } from './modules/messaging/messaging.routes';
import { networkRouter } from './modules/network/network.routes';
import { jobRouter } from './modules/jobs/job.routes';
import { notificationRouter } from './modules/notifications/notification.routes';
import { platformRouter } from './modules/platform/platform.routes';
import { profileRouter } from './modules/profiles/profile.routes';
import { projectRouter } from './modules/projects/project.routes';
import { reportRouter } from './modules/reports/report.routes';
import { rewardRouter } from './modules/rewards/routes/reward.routes';
import { roleRouter } from './modules/roles/role.routes';
import { sponsorshipRouter } from './modules/sponsorships/sponsorship.routes';
import { storyRouter } from './modules/stories/story.routes';
import { leadRouter } from './modules/leads/lead.routes';
import { roleVerificationRouter } from './modules/roleVerifications/roleVerification.routes';
import { subscriptionRouter } from './modules/subscriptions/subscription.routes';
import { webhookRouter } from './modules/subscriptions/webhook.routes';
import { userRouter } from './modules/users/user.routes';
import { videoRouter } from './modules/videos/video.routes';
import {
  userLanguagePreferenceRouter,
  videoScopedTranslationRouter,
  videoTranslationMetaRouter,
} from './modules/videoTranslations/videoTranslation.routes';

export function createApp(): Express {
  const env = getEnv();
  const app = express();

  app.set('trust proxy', 1);
  app.use(requestContext);
  app.use((req, _res, next) => {
    monitoringService.recordRequest();
    if (env.NODE_ENV === 'production' || env.NODE_ENV === 'staging') {
      logger.info('HTTP request received', {
        requestId: req.requestId,
        method: req.method,
        path: req.originalUrl,
        ip: req.ip,
      });
    }
    next();
  });
  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc: ["'self'"],
          styleSrc: ["'self'", "'unsafe-inline'"],
          imgSrc: ["'self'", 'data:', 'https:'],
          mediaSrc: ["'self'", 'https:', 'blob:'],
          connectSrc: ["'self'", 'https:', 'wss:'],
        },
      },
      hsts:
        env.NODE_ENV === 'production' || env.NODE_ENV === 'staging'
          ? { maxAge: 31536000, includeSubDomains: true, preload: true }
          : false,
      referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
    }),
  );

  app.use(
    cors({
      origin: (origin, callback) => {
        if (!origin) {
          callback(null, true);
          return;
        }
        if (env.CLIENT_ORIGINS_LIST.includes('*') || env.CLIENT_ORIGINS_LIST.includes(origin)) {
          callback(null, true);
          return;
        }
        callback(new Error(`Origin ${origin} is not allowed by CORS policy`));
      },
      credentials: true,
    }),
  );

  app.use(
    express.json({
      limit: '1mb',
      verify: (req, _res, buf) => {
        (req as express.Request & { rawBody?: Buffer }).rawBody = buf;
      },
    }),
  );
  app.use(express.urlencoded({ extended: true, limit: '1mb' }));
  app.use(sanitizeRequest);

  if (env.NODE_ENV === 'development') {
    app.use(morgan('dev'));
  }

  app.use(createGeneralRateLimiter());

  const apiV1 = Router();

  apiV1.get('/health', (_req, res) => {
    const database = getDatabaseHealth();
    const health: HealthCheckResponse = {
      status: database.status === 'connected' ? 'ok' : 'degraded',
      service: 'vyonex-backend',
      version: '0.1.0',
      environment: env.NODE_ENV as HealthCheckResponse['environment'],
      uptimeSeconds: Math.floor(process.uptime()),
      database,
      timestamp: new Date().toISOString(),
    };
    const statusCode = database.status === 'connected' ? 200 : 503;
    return sendSuccess(res, health, 'Service health status', statusCode);
  });

  apiV1.get('/readyz', (_req, res) => {
    const database = getDatabaseHealth();
    const ready = database.status === 'connected';
    return sendSuccess(
      res,
      {
        ready,
        service: 'vyonex-backend',
        environment: env.NODE_ENV,
        instanceId: env.INSTANCE_ID,
        database,
        timestamp: new Date().toISOString(),
      },
      ready ? 'Service is ready' : 'Service not ready',
      ready ? 200 : 503,
    );
  });

  apiV1.use('/auth', authRouter);
  apiV1.use('/users', userLanguagePreferenceRouter);
  apiV1.use('/users', userRouter);
  apiV1.use('/users', socialUserRouter);
  apiV1.use('/profiles', profileRouter);
  apiV1.use('/platform', platformRouter);
  apiV1.use('/projects', projectRouter);
  apiV1.use('/roles', roleRouter);
  apiV1.use('/role-verifications', roleVerificationRouter);
  apiV1.use('/videos', videoScopedTranslationRouter);
  apiV1.use('/videos', videoRouter);
  apiV1.use('/video-translations', videoTranslationMetaRouter);
  apiV1.use('/videos', videoInteractionRouter);
  apiV1.use('/videos', videoAnalyticsRouter);
  apiV1.use('/analytics', myAnalyticsRouter);
  apiV1.use('/stories', storyRouter);
  apiV1.use('/comments', commentRouter);
  apiV1.use('/discover', discoverRouter);
  apiV1.use('/reports', reportRouter);
  apiV1.use('/network', networkRouter);
  apiV1.use('/jobs', jobRouter);
  apiV1.use('/posts', feedPostRouter);
  apiV1.use('/recommendations', recommendationRouter);
  apiV1.use('/notifications', notificationRouter);
  apiV1.use('/messages', messagingRouter);
  apiV1.use('/sponsorships', sponsorshipRouter);
  apiV1.use('/leads', leadRouter);
  apiV1.use('/subscriptions', subscriptionRouter);
  apiV1.use('/webhooks', webhookRouter);
  apiV1.use('/rewards', rewardRouter);
  apiV1.use('/media', mediaRouter);
  apiV1.use('/admin', adminRouter);

  app.use(env.API_PREFIX, apiV1);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
