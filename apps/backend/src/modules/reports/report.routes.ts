import { Router } from 'express';
import { createReportSchema } from '@vyonex/validation';
import { validateRequest } from '../../common/middleware/validateRequest';
import { authenticate } from '../auth/auth.middleware';
import { reportController } from './report.controller';

export const reportRouter = Router();

reportRouter.post(
  '/',
  authenticate,
  validateRequest({ body: createReportSchema }),
  reportController.create,
);
