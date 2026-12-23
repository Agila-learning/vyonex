import { NextFunction, Request, Response } from 'express';
import { ACCOUNT_ROLES, AccountRole, PermissionKey } from '@vyonex/shared-types';
import { hasAllPermissions } from '@vyonex/shared-utils';
import { ForbiddenError, UnauthorizedError } from '../../common/errors/AppError';

export function requireRoles(...allowedRoles: AccountRole[]) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.auth) {
      return next(new UnauthorizedError('Authentication required', 'UNAUTHORIZED'));
    }

    const hasRole = allowedRoles.some((role) => req.auth!.roles.includes(role));
    if (!hasRole) {
      return next(
        new ForbiddenError(
          'Your account does not hold the required role for this resource',
          'INSUFFICIENT_ROLE',
        ),
      );
    }
    next();
  };
}

export function requirePermissions(...requiredPermissions: PermissionKey[]) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.auth) {
      return next(new UnauthorizedError('Authentication required', 'UNAUTHORIZED'));
    }

    if (!hasAllPermissions(req.auth.permissions, requiredPermissions)) {
      return next(
        new ForbiddenError(
          'Missing required permission for this operation',
          'INSUFFICIENT_PERMISSIONS',
        ),
      );
    }
    next();
  };
}

export function requireSuperAdmin(req: Request, _res: Response, next: NextFunction): void {
  if (!req.auth) {
    return next(new UnauthorizedError('Admin authentication required', 'UNAUTHORIZED'));
  }

  if (req.auth.scope !== 'ADMIN' || !req.auth.roles.includes(ACCOUNT_ROLES.SUPER_ADMIN)) {
    return next(
      new ForbiddenError(
        'Super Admin privileges and admin session scope are required',
        'ADMIN_ACCESS_REQUIRED',
      ),
    );
  }

  next();
}
