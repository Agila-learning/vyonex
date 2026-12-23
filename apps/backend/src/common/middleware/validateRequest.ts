import { NextFunction, Request, Response } from 'express';
import { ZodSchema } from 'zod';
import { BadRequestError } from '../errors/AppError';

interface ValidationSchemas {
  body?: ZodSchema;
  query?: ZodSchema;
  params?: ZodSchema;
}

export function validateRequest(schemas: ValidationSchemas) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    const errors: Array<{ field: string; message: string }> = [];

    if (schemas.body) {
      const parsed = schemas.body.safeParse(req.body);
      if (!parsed.success) {
        for (const issue of parsed.error.issues) {
          errors.push({
            field: ['body', ...issue.path].join('.'),
            message: issue.message,
          });
        }
      } else {
        req.body = parsed.data;
      }
    }

    if (schemas.query) {
      const parsed = schemas.query.safeParse(req.query);
      if (!parsed.success) {
        for (const issue of parsed.error.issues) {
          errors.push({
            field: ['query', ...issue.path].join('.'),
            message: issue.message,
          });
        }
      } else {
        req.query = parsed.data;
      }
    }

    if (schemas.params) {
      const parsed = schemas.params.safeParse(req.params);
      if (!parsed.success) {
        for (const issue of parsed.error.issues) {
          errors.push({
            field: ['params', ...issue.path].join('.'),
            message: issue.message,
          });
        }
      } else {
        req.params = parsed.data;
      }
    }

    if (errors.length > 0) {
      return next(new BadRequestError('Validation failed', 'VALIDATION_ERROR', errors));
    }

    next();
  };
}
