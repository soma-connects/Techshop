# Techshop Secure API

A production-ready authentication and profile service implemented with Node.js 20, TypeScript, Express, PostgreSQL, and Prisma. The service follows defense-in-depth practices by default and ships with integration tests and CI automation.

## Features

- Email + password authentication with Argon2id hashing (memory-hard, rotation-ready parameters).
- Short-lived JWT access tokens (5 minutes) with refresh-token rotation backed by PostgreSQL.
- Refresh tokens are HttpOnly, Secure, SameSite=Strict cookies containing HMAC signatures and server-side hashing.
- Double-submit CSRF protection for refresh/logout endpoints via per-session CSRF tokens.
- Role-based access control with `user` and `admin` roles enforced on routes.
- Input validation everywhere via Zod schemas.
- Structured JSON logging with sensitive data redaction.
- Helmet-based security headers, strict CORS allow-list, request size limits, and rate limiting for auth endpoints.
- Comprehensive integration tests using Testcontainers-powered PostgreSQL plus unit tests for cryptography utilities.
- GitHub Actions workflow covering linting, type checking, tests, and a placeholder for Snyk scanning.
- Dockerfile builds a minimal non-root production image with `NODE_ENV=production`.

## Threat Model (summary)

| Threat | Mitigation |
| --- | --- |
| Credential stuffing / weak passwords | Argon2id hashing with high cost factors; minimum password length (12); rate limiting on auth endpoints. |
| Token theft / replay | Access tokens expire quickly; refresh tokens are rotated, signed, stored hashed, and revoked on misuse. |
| CSRF on cookie-backed endpoints | Refresh/logout endpoints require matching CSRF tokens via double-submit cookie + header. |
| SQL injection | Prisma ORM with parameterized queries only. |
| Cross-site scripting (reflected) | JSON API responses; Helmet CSP denies external scripts. |
| Sensitive data leakage in logs | Pino logger with field redaction and sanitized client errors. |
| Database compromise | Passwords and refresh tokens stored as Argon2id hashes; minimal RBAC data exposure via selectors. |
| Misconfiguration | Environment variables validated on boot; `.env.example` guides secure defaults. |

## Getting Started

1. Install dependencies:
   ```bash
   npm install
   ```
2. Generate Prisma client:
   ```bash
   npm run prisma:generate
   ```
3. Apply the schema to your PostgreSQL database (development example):
   ```bash
   npx prisma db push
   ```
4. Provide environment variables (see `.env.example`). Critical values:
   - `ACCESS_TOKEN_SECRET` & `REFRESH_TOKEN_SECRET`: 32+ byte random strings, rotate regularly.
   - `ALLOWED_ORIGINS`: Comma-separated list of trusted front-end origins.
   - `SESSION_COOKIE_DOMAIN`: Set to your production domain for cookie scoping.
5. Start the server:
   ```bash
   npm run dev
   ```

The API listens on `PORT` (default `3000`).

## Testing

Integration tests spin up a disposable PostgreSQL container via Testcontainers; ensure Docker is available.

```bash
npm test
```

Additional commands:

- `npm run lint`
- `npm run typecheck`
- `npm run build`

## Deployment Notes

- Use the provided Dockerfile: `docker build -t techshop-api .` then run with the required environment variables.
- Run database migrations (`prisma migrate deploy`) as part of your release pipeline.
- Rotate JWT and refresh secrets periodically; revoke all refresh tokens when rotating to invalidate existing sessions.
- Monitor login and refresh events via structured logs; integrate with SIEM tooling for anomaly detection.
- Back up the PostgreSQL database securely and encrypt backups at rest.
- Enable HTTPS and HSTS at your edge proxy to complement the Secure cookie flag.
- Configure observability for rate-limit rejections to detect abuse.

## API Overview

| Method | Endpoint | Description | Auth |
| --- | --- | --- | --- |
| `POST` | `/api/auth/register` | Register a new account | Public |
| `POST` | `/api/auth/login` | Login, sets refresh cookie, returns access token | Public |
| `POST` | `/api/auth/refresh` | Rotate refresh token & issue new access token | Requires refresh + CSRF tokens |
| `POST` | `/api/auth/logout` | Revoke current refresh token | Requires refresh + CSRF tokens |
| `GET` | `/api/profile` | Retrieve authenticated user profile | Bearer access token |
| `GET` | `/api/admin/users` | List all users (admin only) | Bearer access token + admin role |

State-changing endpoints requiring cookies (`refresh`, `logout`) must include the `x-csrf-token` header matching the `csrfToken` cookie value.

## Operational Guidance

- Automate dependency scanning (Snyk/Dependabot) and respond quickly to Prisma/OpenSSL advisories.
- Monitor Argon2 performance; adjust cost parameters based on hardware capacity while keeping verification under 500ms.
- Configure alerting for repeated refresh token verification failures, which may indicate token theft attempts.
- Ensure logs are shipped securely (e.g., TLS) and stored with strict access controls.
- When performing incident response, use `prisma.refreshToken` records to trace session provenance (user agent/IP metadata).
