import { NextFunction, Request, Response } from 'express';
import { AppError } from '../errors/AppError';
import { sendError } from '../utils/apiResponse';
import { logger } from '../../config/logger';
import { getEnv } from '../../config/env';
import { monitoringService } from '../../config/monitoring';

interface MongoDuplicateError extends Error {
  code?: number;
  keyValue?: Record<string, unknown>;
}

interface BodyParserSyntaxError extends SyntaxError {
  status?: number;
  statusCode?: number;
  type?: string;
  body?: unknown;
}

function isMalformedJsonError(err: Error): boolean {
  if (!(err instanceof SyntaxError)) {
    return false;
  }
  const parserErr = err as BodyParserSyntaxError;
  if (parserErr.type === 'entity.parse.failed') {
    return true;
  }
  return (parserErr.status === 400 || parserErr.statusCode === 400) && 'body' in parserErr;
}

export function errorHandler(
  err: Error,
  req: Request,
  res: Response,
  _next: NextFunction,
): void {
  if (err instanceof AppError) {
    sendError(res, {
      statusCode: err.statusCode,
      message: err.message,
      code: err.code,
      errors: err.errors,
    });
    return;
  }

  if (isMalformedJsonError(err)) {
    sendError(res, {
      statusCode: 400,
      message: 'Malformed JSON request body.',
      code: 'BAD_REQUEST',
    });
    return;
  }

  const mongoErr = err as MongoDuplicateError;
  if (mongoErr.code === 11000) {
    const duplicateFields = mongoErr.keyValue ? Object.keys(mongoErr.keyValue).join(', ') : 'field';
    sendError(res, {
      statusCode: 409,
      message: `A record with this ${duplicateFields} already exists.`,
      code: 'DUPLICATE_RESOURCE',
    });
    return;
  }

  if (err.name === 'MulterError') {
    const multerCode = (err as { code?: string }).code;
    sendError(res, {
      statusCode: multerCode === 'LIMIT_FILE_SIZE' ? 413 : 400,
      message:
        multerCode === 'LIMIT_FILE_SIZE'
          ? 'Uploaded file exceeds the maximum allowed size.'
          : err.message,
      code: multerCode ?? 'UPLOAD_ERROR',
    });
    return;
  }

  if (err.name === 'CastError') {
    sendError(res, {
      statusCode: 400,
      message: 'Invalid identifier format.',
      code: 'INVALID_ID',
    });
    return;
  }

  if (err.name === 'ValidationError') {
    sendError(res, {
      statusCode: 400,
      message: err.message || 'Database validation failed.',
      code: 'VALIDATION_ERROR',
    });
    return;
  }

  logger.error('Unhandled server error', {
    requestId: req.requestId,
    method: req.method,
    path: req.originalUrl,
    errorName: err.name,
    errorMessage: err.message,
  });
  void monitoringService.reportUnhandledError(err, {
    requestId: req.requestId,
    method: req.method,
    path: req.originalUrl,
  });

  const env = getEnv();
  sendError(res, {
    statusCode: 500,
    message: env.NODE_ENV === 'production' ? 'Internal server error' : err.message || 'Internal error',
    code: 'INTERNAL_SERVER_ERROR',
  });
}
