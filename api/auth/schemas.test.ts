import test from 'node:test';
import assert from 'node:assert/strict';
import { loginSchema, refreshSchema } from './schemas';

test('login validation accepts credentials and rejects malformed values', () => {
  assert.deepEqual(loginSchema.parse({ identifier: 'admin@example.test', password: 'correct-horse-1' }), {
    identifier: 'admin@example.test',
    password: 'correct-horse-1',
  });
  assert.equal(loginSchema.safeParse({ identifier: '', password: 'x' }).success, false);
  assert.equal(loginSchema.safeParse({ identifier: 'admin', password: 'x', role: 'admin' }).success, false);
});

test('refresh validation accepts only a non-empty opaque token', () => {
  assert.equal(refreshSchema.safeParse({ refreshToken: 'random-token-value' }).success, true);
  assert.equal(refreshSchema.safeParse({ refreshToken: '' }).success, false);
  assert.equal(refreshSchema.safeParse({ refreshToken: 'token', extra: true }).success, false);
});
