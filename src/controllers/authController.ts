import { Request, Response } from 'express';
import { z } from 'zod';
import { authenticateUser, logout, refreshSession, registerUser, cookieName, csrfCookieName } from '../services/authService.js';
import { env } from '../config.js';
import { logger } from '../utils/logger.js';

const registerSchema = z.object({
  email: z.string().trim().toLowerCase().email(),
  password: z.string().min(12)
});

const loginSchema = registerSchema;

const csrfHeaderName = 'x-csrf-token';

function getHeaderValue(req: Request, headerName: string): string {
  const value = req.headers[headerName];
  if (Array.isArray(value)) {
    return value[0];
  }
  return value ?? '';
}

function buildCookieOptions() {
  const secure = env.NODE_ENV !== 'development';
  return {
    httpOnly: true,
    secure,
    sameSite: 'strict' as const,
    domain: env.SESSION_COOKIE_DOMAIN,
    path: '/api/auth',
    maxAge: 7 * 24 * 60 * 60 * 1000
  };
}

function buildCsrfCookieOptions() {
  const secure = env.NODE_ENV !== 'development';
  return {
    httpOnly: false,
    secure,
    sameSite: 'strict' as const,
    domain: env.SESSION_COOKIE_DOMAIN,
    path: '/api/auth',
    maxAge: 7 * 24 * 60 * 60 * 1000
  };
}

export async function registerHandler(req: Request, res: Response): Promise<void> {
  const { email, password } = registerSchema.parse(req.body);
  const user = await registerUser(email, password);
  logger.info({ event: 'user_registered', userId: user.id }, 'New user registration');
  res.status(201).json({ message: 'Registration successful.' });
}

export async function loginHandler(req: Request, res: Response): Promise<void> {
  const { email, password } = loginSchema.parse(req.body);
  const metadata = { userAgent: req.get('user-agent'), ipAddress: req.ip };
  const { user, tokens } = await authenticateUser(email, password, metadata);

  res
    .cookie(cookieName, tokens.refreshToken, buildCookieOptions())
    .cookie(csrfCookieName, tokens.csrfToken, buildCsrfCookieOptions())
    .status(200)
    .json({ accessToken: tokens.accessToken, user });
}

export async function refreshHandler(req: Request, res: Response): Promise<void> {
  const csrfToken = z.string().min(1).parse(getHeaderValue(req, csrfHeaderName));
  const refreshCookie = req.cookies?.[cookieName];
  const metadata = { userAgent: req.get('user-agent'), ipAddress: req.ip };
  const tokens = await refreshSession(refreshCookie, csrfToken, metadata);

  res
    .cookie(cookieName, tokens.refreshToken, buildCookieOptions())
    .cookie(csrfCookieName, tokens.csrfToken, buildCsrfCookieOptions())
    .status(200)
    .json({ accessToken: tokens.accessToken, user: tokens.user });
}

export async function logoutHandler(req: Request, res: Response): Promise<void> {
  const csrfToken = z.string().min(1).parse(getHeaderValue(req, csrfHeaderName));
  const refreshCookie = req.cookies?.[cookieName];
  await logout(refreshCookie, csrfToken);

  const cookieOptions = buildCookieOptions();
  const csrfOptions = buildCsrfCookieOptions();

  res
    .clearCookie(cookieName, cookieOptions)
    .clearCookie(csrfCookieName, csrfOptions)
    .status(204)
    .send();
}
