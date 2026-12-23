import { NextFunction, Request, Response } from 'express';
import { entitlementService } from './entitlement.service';

export function requireEntitlement(featureKey: string) {
  return async (req: Request, _res: Response, next: NextFunction): Promise<void> => {
    try {
      if (!req.auth?.userId) {
        next();
        return;
      }
      await entitlementService.assertFeatureAccess(req.auth.userId, featureKey);
      next();
    } catch (err) {
      next(err);
    }
  };
}
