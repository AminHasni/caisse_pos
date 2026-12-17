import assert from 'node:assert/strict';
import test from 'node:test';
import type { Pool } from 'mysql2/promise';
import { createApiApp } from './app';

function makePool() {
  return {
    execute: async () => [[{ ok: 1 }], []],
  } as unknown as Pool;
}

async function withServer(run: (baseUrl: string) => Promise<void>) {
  const app = createApiApp({
    pool: makePool(),
    accessSecret: 'test-access-secret-with-more-than-32-characters',
    refreshSecret: 'test-refresh-secret-with-more-than-32-characters',
    bootstrapToken: 'test-bootstrap-token-with-more-than-32-characters',
    env: {
      NODE_ENV: 'test',
      API_CORS_ORIGINS: 'https://desktop.example.test',
    },
  });
  const server = app.listen(0);
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  try {
    await run(`http://127.0.0.1:${address.port}`);
  } finally {
    await new Promise<void>((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve()))
    );
  }
}

test('health endpoint checks the injected MySQL pool', async () => {
  await withServer(async (baseUrl) => {
    const response = await fetch(`${baseUrl}/api/v1/health`);
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { ok: true, service: 'arcada-pos-api' });
    assert.equal(response.headers.get('x-content-type-options'), 'nosniff');
  });
});

test('auth routes validate input and require a bearer token for logout', async () => {
  await withServer(async (baseUrl) => {
    const invalidLogin = await fetch(`${baseUrl}/api/v1/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ identifier: 'admin', password: 'x' }),
    });
    assert.equal(invalidLogin.status, 400);
    assert.equal((await invalidLogin.json()).code, 'INVALID_REQUEST');

    const unauthenticatedLogout = await fetch(`${baseUrl}/api/v1/auth/logout`, {
      method: 'POST',
    });
    assert.equal(unauthenticatedLogout.status, 401);
    assert.equal((await unauthenticatedLogout.json()).code, 'AUTHENTICATION_REQUIRED');
  });
});

test('CORS allows only the configured Electron origin', async () => {
  await withServer(async (baseUrl) => {
    const allowed = await fetch(`${baseUrl}/api/v1/health`, {
      headers: { Origin: 'https://desktop.example.test' },
    });
    assert.equal(allowed.headers.get('access-control-allow-origin'), 'https://desktop.example.test');

    const rejected = await fetch(`${baseUrl}/api/v1/health`, {
      headers: { Origin: 'https://untrusted.example.test' },
    });
    assert.equal(rejected.headers.get('access-control-allow-origin'), null);
  });
});
