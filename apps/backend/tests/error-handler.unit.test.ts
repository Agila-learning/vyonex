import http from 'http';
import type net from 'net';
import { PassThrough } from 'stream';
import type { Express, NextFunction, Request, Response } from 'express';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app';
import { BadRequestError } from '../src/common/errors/AppError';
import { errorHandler } from '../src/common/middleware/errorHandler';
import * as envConfig from '../src/config/env';

interface DispatchedResponse {
  status: number;
  body: Record<string, unknown>;
}

async function dispatchJsonRequest(
  app: Express,
  method: string,
  path: string,
  rawBody: string,
): Promise<DispatchedResponse> {
  return new Promise((resolve, reject) => {
    const socket = new PassThrough() as unknown as net.Socket & { remoteAddress?: string };
    socket.remoteAddress = '127.0.0.1';

    const req = new http.IncomingMessage(socket);
    req.method = method;
    req.url = path;
    req.headers = {
      'content-type': 'application/json',
      'content-length': String(Buffer.byteLength(rawBody, 'utf8')),
      host: 'localhost',
    };

    const res = new http.ServerResponse(req);
    const chunks: Buffer[] = [];

    res.write = ((chunk: unknown): boolean => {
      if (chunk) {
        chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk)));
      }
      return true;
    }) as typeof res.write;

    const originalEnd = res.end.bind(res);
    res.end = ((chunk?: unknown, ...rest: unknown[]) => {
      if (chunk && typeof chunk !== 'function') {
        chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk)));
      }
      const rawText = Buffer.concat(chunks).toString('utf8');
      try {
        const parsed = rawText ? (JSON.parse(rawText) as Record<string, unknown>) : {};
        resolve({ status: res.statusCode, body: parsed });
      } catch (err) {
        reject(err);
      }
      return originalEnd();
    }) as typeof res.end;

    app(req, res, (err?: unknown) => {
      if (err) reject(err);
    });

    process.nextTick(() => {
      req.push(rawBody);
      req.push(null);
    });
  });
}

function createMockResponse(): {
  res: Response;
  statusMock: ReturnType<typeof vi.fn>;
  jsonMock: ReturnType<typeof vi.fn>;
} {
  const jsonMock = vi.fn();
  const statusMock = vi.fn().mockImplementation(() => ({ json: jsonMock }));
  const res = {
    status: statusMock,
    req: { requestId: 'req-test-error-handler' },
  } as unknown as Response;
  return { res, statusMock, jsonMock };
}

function createMockRequest(): Request {
  return {
    requestId: 'req-test-error-handler',
    method: 'POST',
    originalUrl: '/api/v1/auth/login',
  } as unknown as Request;
}

describe('VYONEX Error Handler & Malformed JSON Handling', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('Express JSON body parsing integration (createApp)', () => {
    it('returns HTTP 400 BAD_REQUEST for malformed JSON without exposing parser details or stack traces', async () => {
      const app = createApp();

      const res = await dispatchJsonRequest(app, 'POST', '/api/v1/auth/login', '{badJson: true');

      expect(res.status).toBe(400);
      expect(res.body).toMatchObject({
        success: false,
        code: 'BAD_REQUEST',
        message: 'Malformed JSON request body.',
      });
      expect(res.body.stack).toBeUndefined();
      expect(String(res.body.message)).not.toContain('Expected');
      expect(String(res.body.message)).not.toContain('SyntaxError');
      expect(String(res.body.message)).not.toContain('badJson');
    });

    it('returns HTTP 400 BAD_REQUEST for truncated JSON on authenticated routes before route handlers run', async () => {
      const app = createApp();

      const res = await dispatchJsonRequest(
        app,
        'POST',
        '/api/v1/roles/switch',
        '{"role": "FREELANCER"',
      );

      expect(res.status).toBe(400);
      expect(res.body).toMatchObject({
        success: false,
        code: 'BAD_REQUEST',
        message: 'Malformed JSON request body.',
      });
      expect(res.body.stack).toBeUndefined();
    });

    it('parses valid JSON cleanly and routes to normal validation and not-found middleware', async () => {
      const app = createApp();

      const validationRes = await dispatchJsonRequest(
        app,
        'POST',
        '/api/v1/auth/login',
        JSON.stringify({ email: 'not-an-email', password: '' }),
      );

      expect(validationRes.status).toBe(400);
      expect(validationRes.body).toMatchObject({
        success: false,
        code: 'VALIDATION_ERROR',
        message: 'Validation failed',
      });
      expect(Array.isArray(validationRes.body.errors)).toBe(true);

      const notFoundRes = await dispatchJsonRequest(
        app,
        'POST',
        '/api/v1/does-not-exist',
        JSON.stringify({ ok: true }),
      );

      expect(notFoundRes.status).toBe(404);
      expect(notFoundRes.body).toMatchObject({
        success: false,
        code: 'ROUTE_NOT_FOUND',
      });
    });
  });

  describe('errorHandler middleware unit behavior', () => {
    it('handles Express body-parser SyntaxError (entity.parse.failed) as 400 BAD_REQUEST', () => {
      const { res, statusMock, jsonMock } = createMockResponse();
      const parserErr = Object.assign(new SyntaxError('Unexpected token b in JSON at position 1'), {
        type: 'entity.parse.failed',
        status: 400,
        statusCode: 400,
        body: '{bad',
      });

      errorHandler(parserErr, createMockRequest(), res, vi.fn() as NextFunction);

      expect(statusMock).toHaveBeenCalledWith(400);
      expect(jsonMock).toHaveBeenCalledWith(
        expect.objectContaining({
          success: false,
          code: 'BAD_REQUEST',
          message: 'Malformed JSON request body.',
        }),
      );
      const payload = jsonMock.mock.calls[0]?.[0] as Record<string, unknown>;
      expect(payload.stack).toBeUndefined();
    });

    it('handles body-parser SyntaxError identified by status=400 and body property as 400 BAD_REQUEST', () => {
      const { res, statusMock, jsonMock } = createMockResponse();
      const parserErr = Object.assign(new SyntaxError('Expected double-quoted property name'), {
        statusCode: 400,
        body: '{foo: 1}',
      });

      errorHandler(parserErr, createMockRequest(), res, vi.fn() as NextFunction);

      expect(statusMock).toHaveBeenCalledWith(400);
      expect(jsonMock).toHaveBeenCalledWith(
        expect.objectContaining({
          success: false,
          code: 'BAD_REQUEST',
          message: 'Malformed JSON request body.',
        }),
      );
    });

    it('preserves 500 INTERNAL_SERVER_ERROR for unrelated internal SyntaxError and generic exceptions', () => {
      vi.spyOn(envConfig, 'getEnv').mockReturnValue({
        NODE_ENV: 'production',
      } as ReturnType<typeof envConfig.getEnv>);

      const { res: res1, statusMock: status1, jsonMock: json1 } = createMockResponse();
      const internalSyntaxErr = new SyntaxError('Internal parser bug in secret service');

      errorHandler(internalSyntaxErr, createMockRequest(), res1, vi.fn() as NextFunction);

      expect(status1).toHaveBeenCalledWith(500);
      expect(json1).toHaveBeenCalledWith(
        expect.objectContaining({
          success: false,
          code: 'INTERNAL_SERVER_ERROR',
          message: 'Internal server error',
        }),
      );
      const payload1 = json1.mock.calls[0]?.[0] as Record<string, unknown>;
      expect(payload1.stack).toBeUndefined();

      const { res: res2, statusMock: status2, jsonMock: json2 } = createMockResponse();
      const serverErr = new Error('Sensitive internal failure');

      errorHandler(serverErr, createMockRequest(), res2, vi.fn() as NextFunction);

      expect(status2).toHaveBeenCalledWith(500);
      expect(json2).toHaveBeenCalledWith(
        expect.objectContaining({
          success: false,
          code: 'INTERNAL_SERVER_ERROR',
          message: 'Internal server error',
        }),
      );
    });

    it('preserves AppError handling', () => {
      const { res, statusMock, jsonMock } = createMockResponse();

      errorHandler(
        new BadRequestError('Custom validation failure', 'CUSTOM_BAD_REQUEST'),
        createMockRequest(),
        res,
        vi.fn() as NextFunction,
      );

      expect(statusMock).toHaveBeenCalledWith(400);
      expect(jsonMock).toHaveBeenCalledWith(
        expect.objectContaining({
          success: false,
          code: 'CUSTOM_BAD_REQUEST',
          message: 'Custom validation failure',
        }),
      );
    });
  });
});
