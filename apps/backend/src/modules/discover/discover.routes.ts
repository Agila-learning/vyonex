import { Router } from 'express';
import { discoverQuerySchema } from '@vyonex/validation';
import { validateRequest } from '../../common/middleware/validateRequest';
import { optionalAuthenticate } from '../auth/auth.middleware';
import { discoverController } from './discover.controller';

export const discoverRouter = Router();

discoverRouter.get(
  '/',
  optionalAuthenticate,
  validateRequest({ query: discoverQuerySchema }),
  discoverController.search,
);
