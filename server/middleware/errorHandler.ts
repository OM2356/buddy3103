import type { NextFunction, Request, Response } from 'express';
import { sanitizeDatabaseErrorMessage } from '../config/database.ts';
import { DatabaseConfigError } from '../db/index.ts';
import { JwtConfigError } from '../env.ts';

export type AsyncRouteHandler = (req: Request, res: Response, next: NextFunction) => Promise<unknown> | unknown;

export function asyncHandler(fn: AsyncRouteHandler) {
  return (req: Request, res: Response, next: NextFunction): void => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
}

function isDatabaseConnectivityError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const code = (err as { code?: string }).code;
  const msg = err instanceof Error ? err.message : '';
  return (
    code === 'ECONNREFUSED' ||
    code === 'ETIMEDOUT' ||
    code === 'ENOTFOUND' ||
    code === 'ECONNRESET' ||
    code === '57P01' ||
    code === '57P02' ||
    code === '57P03' ||
    code === '08000' ||
    code === '08003' ||
    code === '08006' ||
    code === '28P01' ||
    code === '3D000' ||
    /connection terminated unexpectedly|connect ECONNREFUSED|timeout expired/i.test(msg)
  );
}

export function errorHandler(err: unknown, req: Request, res: Response, _next: NextFunction): void {
  if (err instanceof SyntaxError && 'body' in err) {
    if (!res.headersSent) {
      res.status(400).json({
        success: false,
        code: 'INVALID_JSON',
        error: 'Invalid JSON request body.',
      });
    }
    return;
  }

  if (err instanceof DatabaseConfigError || err instanceof JwtConfigError) {
    console.error('[Buddy Elder AI Config Error]', {
      endpoint: req.path,
      code: err.code,
      message: err.message,
    });
    if (!res.headersSent) {
      res.status(503).json({
        success: false,
        code: err.code,
        error: err.message,
      });
    }
    return;
  }

  if (isDatabaseConnectivityError(err)) {
    const safeMsg = sanitizeDatabaseErrorMessage(err);
    console.error('[Buddy Elder AI Database Connection Error]', {
      endpoint: req.path,
      method: req.method,
      message: safeMsg,
    });
    if (!res.headersSent) {
      res.status(503).json({
        success: false,
        code: 'DATABASE_UNAVAILABLE',
        error: 'Database is temporarily unavailable. Please try again in a moment.',
      });
    }
    return;
  }

  const safeMessage = sanitizeDatabaseErrorMessage(err);
  console.error('[Buddy Elder AI API Error]', {
    endpoint: req.path,
    method: req.method,
    message: safeMessage,
  });

  if (!res.headersSent) {
    res.status(500).json({
      success: false,
      code: 'SERVER_ERROR',
      error: process.env.NODE_ENV === 'production' ? 'Unexpected server error.' : safeMessage,
    });
  }
}
