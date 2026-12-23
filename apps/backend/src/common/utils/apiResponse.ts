import { Response } from 'express';
import { ApiErrorDetail, ApiErrorResponse, ApiResponse } from '@vyonex/shared-types';

export function sendSuccess<T>(
  res: Response,
  data: T,
  message = 'Success',
  statusCode = 200,
): Response {
  const payload: ApiResponse<T> = {
    success: true,
    message,
    data,
    requestId: res.req?.requestId,
    timestamp: new Date().toISOString(),
  };
  return res.status(statusCode).json(payload);
}

export function sendError(
  res: Response,
  params: {
    statusCode: number;
    message: string;
    code: string;
    errors?: ApiErrorDetail[];
  },
): Response {
  const payload: ApiErrorResponse = {
    success: false,
    message: params.message,
    code: params.code,
    ...(params.errors ? { errors: params.errors } : {}),
    requestId: res.req?.requestId,
    timestamp: new Date().toISOString(),
  };
  return res.status(params.statusCode).json(payload);
}
