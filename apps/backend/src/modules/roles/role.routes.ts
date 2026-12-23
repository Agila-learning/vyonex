import { Router } from 'express';
import { validateRequest } from '../../common/middleware/validateRequest';
import { authenticate } from '../auth/auth.middleware';
import { roleController } from './role.controller';
import { selfAssignRolesSchema, switchRoleSchema } from './role.validation';

export const roleRouter = Router();

roleRouter.get('/', roleController.listRoles);
roleRouter.get('/permissions', authenticate, roleController.listPermissions);
roleRouter.post(
  '/switch',
  authenticate,
  validateRequest({ body: switchRoleSchema }),
  roleController.switchActiveRole,
);
roleRouter.post(
  '/self-assign',
  authenticate,
  validateRequest({ body: selfAssignRolesSchema }),
  roleController.selfAssignRoles,
);
