import { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import type { Role } from '@prisma/client';
import { env } from '../config.js';
import { HttpError } from './errorHandler.js';

interface AccessTokenPayload extends jwt.JwtPayload {
  sub: string;
  role: Role;
}

export function authenticateAccessToken(req: Request, _res: Response, next: NextFunction): void {
  const header = req.get('authorization');
  if (!header) {
    return next(new HttpError(401, 'Unauthorized'));
  }
  const [type, token] = header.split(' ');
  if (type !== 'Bearer' || !token) {
    return next(new HttpError(401, 'Unauthorized'));
  }

  try {
    const payload = jwt.verify(token, env.ACCESS_TOKEN_SECRET) as AccessTokenPayload;
    req.user = { userId: payload.sub, role: payload.role, tokenVersion: token };
    next();
  } catch {
    next(new HttpError(401, 'Unauthorized'));
  }
}

export function requireRole(role: Role) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.user || req.user.role !== role) {
      next(new HttpError(403, 'Forbidden'));
      return;
    }
    next();
  };
}
