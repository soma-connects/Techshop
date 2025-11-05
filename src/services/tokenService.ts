import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import argon2 from 'argon2';
import { env } from '../config.js';
import { prisma } from '../utils/prisma.js';
import type { Role } from '@prisma/client';
import { HttpError } from '../middleware/errorHandler.js';

const ACCESS_TOKEN_TTL_SECONDS = 5 * 60; // 5 minutes
const REFRESH_TOKEN_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days

const argon2Options: argon2.Options & { type: argon2.ArgonType } = {
  type: argon2.argon2id,
  memoryCost: 65536,
  timeCost: 3,
  parallelism: 1
};

interface TokenMetadata {
  userAgent?: string;
  ipAddress?: string;
}

export interface TokenPair {
  accessToken: string;
  refreshToken: string;
  csrfToken: string;
}

export async function signAccessToken(userId: string, role: Role): Promise<string> {
  return jwt.sign(
    { sub: userId, role },
    env.ACCESS_TOKEN_SECRET,
    { algorithm: 'HS256', expiresIn: ACCESS_TOKEN_TTL_SECONDS }
  );
}

function signRefreshTokenPayload(id: string, secret: string): string {
  const payload = `${id}.${secret}`;
  const signature = crypto.createHmac('sha256', env.REFRESH_TOKEN_SECRET).update(payload).digest('hex');
  return `${payload}.${signature}`;
}

function timingSafeEqual(a: string, b: string): boolean {
  const bufferA = Buffer.from(a);
  const bufferB = Buffer.from(b);
  if (bufferA.length !== bufferB.length) {
    return false;
  }
  return crypto.timingSafeEqual(bufferA, bufferB);
}

function parseCookieValue(value?: string): { id: string; secret: string } {
  if (!value) {
    throw new HttpError(401, 'Unauthorized');
  }
  const parts = value.split('.');
  if (parts.length !== 3) {
    throw new HttpError(401, 'Unauthorized');
  }
  const [id, secret, signature] = parts;
  const expectedSignature = crypto.createHmac('sha256', env.REFRESH_TOKEN_SECRET)
    .update(`${id}.${secret}`)
    .digest('hex');
  if (!timingSafeEqual(signature, expectedSignature)) {
    throw new HttpError(401, 'Unauthorized');
  }
  return { id, secret };
}

export async function issueTokenPair(
  userId: string,
  role: Role,
  metadata: TokenMetadata,
  previousTokenId?: string
): Promise<TokenPair> {
  const accessToken = await signAccessToken(userId, role);
  const refreshSecret = crypto.randomBytes(48).toString('hex');
  const csrfToken = crypto.randomBytes(24).toString('hex');
  const expiresAt = new Date(Date.now() + REFRESH_TOKEN_TTL_MS);

  const tokenHash = await argon2.hash(refreshSecret, argon2Options);
  const csrfTokenHash = await argon2.hash(csrfToken, argon2Options);

  const created = await prisma.$transaction(async (tx) => {
    if (previousTokenId) {
      await tx.refreshToken.update({
        where: { id: previousTokenId },
        data: { revoked: true }
      });
    }

    return tx.refreshToken.create({
      data: {
        tokenHash,
        csrfTokenHash,
        expiresAt,
        userId,
        userAgent: metadata.userAgent,
        ipAddress: metadata.ipAddress,
        replacedById: null
      }
    });
  });

  if (previousTokenId) {
    await prisma.refreshToken.update({
      where: { id: previousTokenId },
      data: { replacedById: created.id }
    });
  }

  const refreshToken = signRefreshTokenPayload(created.id, refreshSecret);
  return { accessToken, refreshToken, csrfToken };
}

export async function revokeToken(tokenId: string): Promise<void> {
  await prisma.refreshToken.updateMany({
    where: { id: tokenId, revoked: false },
    data: { revoked: true }
  });
}

export async function revokeAllTokensForUser(userId: string): Promise<void> {
  await prisma.refreshToken.updateMany({
    where: { userId, revoked: false },
    data: { revoked: true }
  });
}

export async function verifyRefreshToken(cookieValue?: string): Promise<{
  tokenId: string;
  userId: string;
  role: Role;
  csrfTokenHash: string;
}> {
  const { id, secret } = parseCookieValue(cookieValue);
  const tokenRecord = await prisma.refreshToken.findUnique({
    where: { id },
    include: { user: true }
  });

  if (!tokenRecord || tokenRecord.revoked || tokenRecord.expiresAt.getTime() < Date.now()) {
    if (tokenRecord?.userId) {
      await revokeAllTokensForUser(tokenRecord.userId);
    }
    throw new HttpError(401, 'Unauthorized');
  }

  const valid = await argon2.verify(tokenRecord.tokenHash, secret, argon2Options);
  if (!valid) {
    await revokeAllTokensForUser(tokenRecord.userId);
    throw new HttpError(401, 'Unauthorized');
  }

  return {
    tokenId: tokenRecord.id,
    userId: tokenRecord.userId,
    role: tokenRecord.user.role,
    csrfTokenHash: tokenRecord.csrfTokenHash
  };
}

export async function verifyCsrfToken(csrfToken: string, csrfTokenHash: string): Promise<void> {
  const valid = await argon2.verify(csrfTokenHash, csrfToken, argon2Options);
  if (!valid) {
    throw new HttpError(403, 'Forbidden');
  }
}

export const cookieName = 'refreshToken';
export const csrfCookieName = 'csrfToken';
