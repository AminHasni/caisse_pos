import assert from 'node:assert/strict';
import test from 'node:test';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { createAuthService, type AuthRepository, type AuthUser } from './service';

const accessSecret = 'access-secret-for-api-tests-with-at-least-32-chars';
const refreshSecret = 'refresh-secret-for-api-tests-with-at-least-32-chars';

function makeUser(passwordHash: string): AuthUser {
  return {
    id: 'user-1',
    name: 'Admin',
    username: 'admin',
    email: 'admin@example.test',
    role: 'admin',
    active: 1,
    account_locked: 0,
    password_hash: passwordHash,
  };
}

function makeRepository(user: AuthUser): AuthRepository {
  let currentRefreshHash: string | null = null;
  let active = true;
  return {
    findUser: async () => user,
    recordFailedLogin: async () => undefined,
    resetFailedLogin: async () => undefined,
    createSession: async ({ tokenHash }) => {
      currentRefreshHash = tokenHash;
    },
    findRefreshSession: async (_sessionId, _userId, tokenHash) =>
      active && currentRefreshHash === tokenHash ? user : null,
    rotateSession: async ({ currentTokenHash, nextTokenHash }) => {
      if (!active || currentRefreshHash !== currentTokenHash) return false;
      currentRefreshHash = nextTokenHash;
      return true;
    },
    isSessionActive: async () => active,
    revokeSession: async () => {
      active = false;
    },
  };
}

test('login issues short-lived access and rotating refresh JWTs for a valid password', async () => {
  const user = makeUser(await bcrypt.hash('correct-horse-battery', 4));
  const service = createAuthService({
    repository: makeRepository(user),
    accessSecret,
    refreshSecret,
  });

  const result = await service.login('admin', 'correct-horse-battery');
  assert.equal(result.user.id, user.id);
  assert.equal(result.user.role, 'admin');
  assert.equal((jwt.verify(result.accessToken, accessSecret) as jwt.JwtPayload).sub, user.id);
  assert.equal((jwt.verify(result.refreshToken, refreshSecret) as jwt.JwtPayload).tokenUse, 'refresh');
  assert.equal('password_hash' in result.user, false);
});

test('login rejects an incorrect password with a generic authentication error', async () => {
  const user = makeUser(await bcrypt.hash('correct-horse-battery', 4));
  const service = createAuthService({
    repository: makeRepository(user),
    accessSecret,
    refreshSecret,
  });

  await assert.rejects(
    service.login('admin', 'wrong-password-value'),
    (error: unknown) => (error as { status?: number }).status === 401
  );
});

test('refresh rotates the stored token hash and rejects reuse of the old token', async () => {
  const user = makeUser(await bcrypt.hash('correct-horse-battery', 4));
  const service = createAuthService({
    repository: makeRepository(user),
    accessSecret,
    refreshSecret,
  });
  const initial = await service.login('admin', 'correct-horse-battery');
  const rotated = await service.refresh(initial.refreshToken);
  assert.notEqual(rotated.refreshToken, initial.refreshToken);
  await assert.rejects(
    service.refresh(initial.refreshToken),
    (error: unknown) => (error as { status?: number }).status === 401
  );
});
