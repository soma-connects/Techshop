import { prisma } from '../utils/prisma.js';
import { hashPassword, verifyPassword } from '../utils/crypto.js';
import { HttpError } from '../middleware/errorHandler.js';
import {
  TokenPair,
  issueTokenPair,
  verifyRefreshToken,
  verifyCsrfToken,
  revokeToken,
  cookieName,
  csrfCookieName
} from './tokenService.js';
import type { Role, User } from '@prisma/client';

interface AuthMetadata {
  userAgent?: string;
  ipAddress?: string;
}

export interface AuthResult {
  user: Pick<User, 'id' | 'email' | 'role'>;
  tokens: TokenPair;
}

export async function registerUser(email: string, password: string): Promise<Pick<User, 'id' | 'email' | 'role'>> {
  const existing = await prisma.user.findUnique({ where: { email } });
  if (existing) {
    throw new HttpError(409, 'Conflict');
  }
  const passwordHash = await hashPassword(password);
  const user = await prisma.user.create({
    data: {
      email,
      passwordHash,
      role: 'USER'
    }
  });

  return { id: user.id, email: user.email, role: user.role };
}

export async function authenticateUser(
  email: string,
  password: string,
  metadata: AuthMetadata
): Promise<AuthResult> {
  const user = await prisma.user.findUnique({ where: { email } });
  if (!user) {
    throw new HttpError(401, 'Unauthorized');
  }

  const validPassword = await verifyPassword(user.passwordHash, password);
  if (!validPassword) {
    throw new HttpError(401, 'Unauthorized');
  }

  const tokens = await issueTokenPair(user.id, user.role, metadata);
  return { user: { id: user.id, email: user.email, role: user.role }, tokens };
}

export async function refreshSession(
  refreshCookie: string | undefined,
  csrfToken: string,
  metadata: AuthMetadata
): Promise<TokenPair & { user: { id: string; email: string; role: Role } }> {
  const { tokenId, userId, role, csrfTokenHash } = await verifyRefreshToken(refreshCookie);
  await verifyCsrfToken(csrfToken, csrfTokenHash);

  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user) {
    await revokeToken(tokenId);
    throw new HttpError(401, 'Unauthorized');
  }

  const tokens = await issueTokenPair(user.id, role, metadata, tokenId);
  return { ...tokens, user: { id: user.id, email: user.email, role: user.role } };
}

export async function logout(refreshCookie?: string, csrfToken?: string): Promise<void> {
  if (!refreshCookie || !csrfToken) {
    throw new HttpError(401, 'Unauthorized');
  }
  const { tokenId, csrfTokenHash } = await verifyRefreshToken(refreshCookie);
  await verifyCsrfToken(csrfToken, csrfTokenHash);
  await revokeToken(tokenId);
}

export { cookieName, csrfCookieName };
