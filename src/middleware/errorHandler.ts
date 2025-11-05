import { NextFunction, Request, Response } from 'express';
import { ZodError } from 'zod';
import { logger } from '../utils/logger.js';

export class HttpError extends Error {
  status: number;
  constructor(status: number, message: string, public readonly context?: Record<string, unknown>) {
    super(message);
    this.status = status;
  }
}

export function errorHandler(err: Error, req: Request, res: Response, _next: NextFunction): void {
  let status = err instanceof HttpError ? err.status : 500;
  if (err instanceof ZodError) {
    status = 400;
  }
  const clientMessage = status === 400 ? 'Invalid request.' : 'An unexpected error occurred.';
  logger.error({ err, path: req.path, method: req.method }, err.message);
  res.status(status).json({ error: clientMessage });
}
