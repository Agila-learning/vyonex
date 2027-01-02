import { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { ForbiddenError, UnauthorizedError } from '../../common/errors/AppError';
import { getEnv } from '../../config/env';
import { roleService } from '../roles/role.service';
import { UserModel } from '../users/user.model';
import { AccessTokenPayload } from './auth.types';

export async function authenticate(req: Request, _res: Response, next: NextFunction): Promise<void> {
  try {
    const authHeader = req.header('authorization');
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return next(new UnauthorizedError('Missing or invalid Authorization header', 'UNAUTHORIZED'));
    }

    const token = authHeader.slice(7).trim();
    if (!token) {
      return next(new UnauthorizedError('Empty bearer token', 'UNAUTHORIZED'));
    }

    const env = getEnv();
    let decoded: AccessTokenPayload;
    try {
      decoded = jwt.verify(token, env.JWT_ACCESS_SECRET) as AccessTokenPayload;
    } catch {
      return next(new UnauthorizedError('Invalid or expired access token', 'INVALID_ACCESS_TOKEN'));
    }

    if (decoded.type !== 'access' || !decoded.sub) {
      return next(new UnauthorizedError('Invalid token payload', 'INVALID_ACCESS_TOKEN'));
    }

    const user = await UserModel.findById(decoded.sub).lean();
    if (!user) {
      return next(new UnauthorizedError('User account not found', 'USER_NOT_FOUND'));
    }

    if (user.status === 'SUSPENDED' || user.status === 'BLOCKED') {
      return next(new ForbiddenError(`Account is ${user.status.toLowerCase()}`, 'ACCOUNT_RESTRICTED'));
    }

    if (
      decoded.iat !== undefined &&
      user.tokenValidAfter &&
      decoded.iat < Math.floor(user.tokenValidAfter.getTime() / 1000)
    ) {
      return next(new UnauthorizedError('Session has been revoked', 'TOKEN_REVOKED'));
    }

    const permissions = await roleService.resolvePermissionsForRoles(user.roles);

    req.auth = {
      userId: user._id.toString(),
      email: user.email,
      roles: user.roles,
      activeRole: user.activeRole,
      permissions,
      scope: decoded.scope,
      ...(decoded.sid ? { sessionFamily: decoded.sid } : {}),
    };

    next();
  } catch (error) {
    next(error);
  }
}

export async function optionalAuthenticate(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  const authHeader = req.header('authorization');
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    next();
    return;
  }
  // On optional routes (feeds, profiles, public media), gracefully fall back to anonymous if bearer is expired/stale
  await authenticate(req, res, (err?: unknown) => {
    if (err) {
      req.auth = undefined;
    }
    next();
  });
}
