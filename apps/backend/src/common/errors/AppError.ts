import { ApiErrorDetail } from '@vyonex/shared-types';

export class AppError extends Error {
  public readonly statusCode: number;
  public readonly code: string;
  public readonly errors?: ApiErrorDetail[];
  public readonly isOperational: boolean;

  constructor(params: {
    message: string;
    statusCode?: number;
    code?: string;
    errors?: ApiErrorDetail[];
    isOperational?: boolean;
  }) {
    super(params.message);
    this.name = 'AppError';
    this.statusCode = params.statusCode ?? 500;
    this.code = params.code ?? 'INTERNAL_ERROR';
    this.errors = params.errors;
    this.isOperational = params.isOperational ?? true;
    Error.captureStackTrace(this, this.constructor);
  }
}

export class BadRequestError extends AppError {
  constructor(message: string, code = 'BAD_REQUEST', errors?: ApiErrorDetail[]) {
    super({ message, statusCode: 400, code, errors });
  }
}

export class UnauthorizedError extends AppError {
  constructor(message = 'Authentication required', code = 'UNAUTHORIZED') {
    super({ message, statusCode: 401, code });
  }
}

export class ForbiddenError extends AppError {
  constructor(message = 'You do not have permission to perform this action', code = 'FORBIDDEN') {
    super({ message, statusCode: 403, code });
  }
}

export class NotFoundError extends AppError {
  constructor(message = 'Resource not found', code = 'NOT_FOUND') {
    super({ message, statusCode: 404, code });
  }
}

export class ConflictError extends AppError {
  constructor(message = 'Resource conflict', code = 'CONFLICT') {
    super({ message, statusCode: 409, code });
  }
}

export class NotImplementedError extends AppError {
  constructor(message = 'This provider is not yet enabled', code = 'NOT_IMPLEMENTED') {
    super({ message, statusCode: 501, code });
  }
}
