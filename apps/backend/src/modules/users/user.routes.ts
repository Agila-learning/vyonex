import { Router } from 'express';
import { validateRequest } from '../../common/middleware/validateRequest';
import { authenticate, optionalAuthenticate } from '../auth/auth.middleware';
import { profileController } from '../profiles/profile.controller';
import { userController } from './user.controller';
import { updateProfileSchema } from './user.validation';

export const userRouter = Router();

userRouter.get('/me', authenticate, userController.getMyProfile);
userRouter.patch(
  '/me',
  authenticate,
  validateRequest({ body: updateProfileSchema }),
  userController.updateMyProfile,
);
userRouter.get('/policies', userController.getPolicies);
userRouter.post('/me/consent', authenticate, userController.acceptConsent);
userRouter.get('/me/export', authenticate, userController.exportMyData);
userRouter.post('/me/delete-account', authenticate, userController.deleteMyAccount);
userRouter.get('/:identifier/profile', optionalAuthenticate, profileController.getByIdOrUsername);
