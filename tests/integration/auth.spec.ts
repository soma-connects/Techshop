import { describe, beforeAll, afterAll, it, expect } from 'vitest';
import request from 'supertest';
import { GenericContainer, StartedTestContainer } from 'testcontainers';
import { execSync } from 'node:child_process';
import type { Express } from 'express';
import type { PrismaClient } from '@prisma/client';

type HashPasswordFn = (password: string) => Promise<string>;

let app: Express;
let container: StartedTestContainer;
let prisma: PrismaClient;
let hashPassword: HashPasswordFn;

function getCookieValue(setCookie: string[], name: string): string | undefined {
  for (const cookie of setCookie) {
    const [pair] = cookie.split(';');
    const [cookieName, value] = pair.split('=');
    if (cookieName === name) {
      return value;
    }
  }
  return undefined;
}

describe('Authentication flows', () => {
  beforeAll(async () => {
    container = await new GenericContainer('postgres:16-alpine')
      .withEnvironment({
        POSTGRES_USER: 'test',
        POSTGRES_PASSWORD: 'test',
        POSTGRES_DB: 'testdb'
      })
      .withExposedPorts(5432)
      .start();

    const host = container.getHost();
    const port = container.getMappedPort(5432);
    process.env.DATABASE_URL = `postgresql://test:test@${host}:${port}/testdb?schema=public`;
    process.env.ACCESS_TOKEN_SECRET = 'a'.repeat(64);
    process.env.REFRESH_TOKEN_SECRET = 'b'.repeat(64);
    process.env.ALLOWED_ORIGINS = 'http://localhost:3000';
    process.env.SESSION_COOKIE_DOMAIN = '';
    process.env.RATE_LIMIT_WINDOW_MS = '60000';
    process.env.RATE_LIMIT_MAX = '10';

    execSync('npx prisma generate', { stdio: 'inherit' });
    execSync('npx prisma db push --force-reset', { stdio: 'inherit' });

    const appModule = await import('../../src/app.js');
    app = appModule.default;

    const cryptoModule = await import('../../src/utils/crypto.js');
    hashPassword = cryptoModule.hashPassword;
    const prismaModule = await import('../../src/utils/prisma.js');
    prisma = prismaModule.prisma;
  }, 120_000);

  afterAll(async () => {
    await prisma.refreshToken.deleteMany();
    await prisma.user.deleteMany();
    await prisma.$disconnect();
    await container.stop();
  });

  it('registers and logs in a user then refreshes tokens', async () => {
    const registerResponse = await request(app)
      .post('/api/auth/register')
      .send({ email: 'user@example.com', password: 'VerySecurePassword1!' });

    expect(registerResponse.status).toBe(201);

    const loginResponse = await request(app)
      .post('/api/auth/login')
      .send({ email: 'user@example.com', password: 'VerySecurePassword1!' });

    expect(loginResponse.status).toBe(200);
    expect(loginResponse.body.accessToken).toBeDefined();

    const setCookie = loginResponse.get('set-cookie') ?? [];
    const refreshCookie = getCookieValue(setCookie, 'refreshToken');
    const csrfCookie = getCookieValue(setCookie, 'csrfToken');
    expect(refreshCookie).toBeDefined();
    expect(csrfCookie).toBeDefined();

    const profileResponse = await request(app)
      .get('/api/profile')
      .set('Authorization', `Bearer ${loginResponse.body.accessToken}`);

    expect(profileResponse.status).toBe(200);
    expect(profileResponse.body.user.email).toBe('user@example.com');

    const refreshResponse = await request(app)
      .post('/api/auth/refresh')
      .set('Cookie', [`refreshToken=${refreshCookie}`, `csrfToken=${csrfCookie}`])
      .set('x-csrf-token', csrfCookie ?? '')
      .send();

    expect(refreshResponse.status).toBe(200);
    expect(refreshResponse.body.accessToken).toBeDefined();
  });

  it('restricts admin route to admin users', async () => {
    const passwordHash = await hashPassword('AdminStrongPassword1!');
    const admin = await prisma.user.create({
      data: {
        email: 'admin@example.com',
        passwordHash,
        role: 'ADMIN'
      }
    });

    const loginResponse = await request(app)
      .post('/api/auth/login')
      .send({ email: 'admin@example.com', password: 'AdminStrongPassword1!' });

    expect(loginResponse.status).toBe(200);

    const accessToken = loginResponse.body.accessToken as string;

    const usersResponse = await request(app)
      .get('/api/admin/users')
      .set('Authorization', `Bearer ${accessToken}`);

    expect(usersResponse.status).toBe(200);
    expect(Array.isArray(usersResponse.body.users)).toBe(true);
    expect(usersResponse.body.users.find((u: { id: string }) => u.id === admin.id)).toBeDefined();
  });
});
