import { describe, it, expect } from 'vitest';
import { hashPassword, verifyPassword } from '../../src/utils/crypto.js';

describe('Password hashing utilities', () => {
  it('hashes and verifies passwords securely', async () => {
    const password = 'ComplexPassword!234';
    const hash = await hashPassword(password);

    expect(hash).toMatch(/\$/);
    await expect(verifyPassword(hash, password)).resolves.toBe(true);
    await expect(verifyPassword(hash, 'wrong-password')).resolves.toBe(false);
  });
});
