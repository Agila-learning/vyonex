import { Router } from 'express';
import { platformController } from './platform.controller';

export const platformRouter = Router();

platformRouter.get('/india-locations', platformController.listIndiaLocations);
platformRouter.get('/business-categories', platformController.listBusinessCategories);
platformRouter.get('/policies', platformController.getPublicPolicies);
