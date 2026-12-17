const assert = require('node:assert/strict');
const test = require('node:test');
const { createRemoteApiClient } = require('./remoteApiClient.cjs');

function makeDependencies(fetchImpl) {
  const files = new Map();
  const safeStorage = {
    isEncryptionAvailable: () => true,
    encryptString: (value) => Buffer.from(Buffer.from(value).toString('base64')),
    decryptString: (value) => Buffer.from(Buffer.from(value).toString(), 'base64').toString(),
  };
  const fs = {
    existsSync: (path) => files.has(path),
    readFileSync: (path) => files.get(path),
    writeFileSync: (path, value) => files.set(path, Buffer.from(value)),
    renameSync: (source, target) => {
      files.set(target, files.get(source));
      files.delete(source);
    },
    unlinkSync: (path) => files.delete(path),
    mkdirSync: () => undefined,
  };
  return { files, safeStorage, fsImpl: fs, fetchImpl };
}

test('login keeps tokens in encrypted main-process storage and returns only the user', async () => {
  const calls = [];
  const deps = makeDependencies(async (url, options) => {
    calls.push({ url: String(url), options });
    return {
      ok: true,
      status: 200,
      json: async () => ({
        user: { id: 'u1', name: 'Admin', role: 'admin' },
        accessToken: 'access-token-secret',
        refreshToken: 'refresh-token-secret',
      }),
    };
  });
  const client = createRemoteApiClient({
    apiBaseUrl: 'https://api.example.test',
    storagePath: 'session.enc',
    ...deps,
  });

  const result = await client.login({ identifier: 'admin', password: 'strong-password-1' });
  assert.deepEqual(result, { ok: true, user: { id: 'u1', name: 'Admin', role: 'admin' } });
  assert.equal(calls[0].url, 'https://api.example.test/api/v1/auth/login');
  const stored = deps.files.get('session.enc').toString();
  assert.equal(stored.includes('access-token-secret'), false);
  assert.equal(stored.includes('refresh-token-secret'), false);
});

test('request rejects absolute URLs and paths outside the versioned API', async () => {
  let called = false;
  const client = createRemoteApiClient({
    apiBaseUrl: 'https://api.example.test',
    storagePath: 'session.enc',
    ...makeDependencies(async () => {
      called = true;
      throw new Error('should not call network');
    }),
  });

  assert.equal((await client.request('https://evil.example/test')).code, 'INVALID_API_PATH');
  assert.equal((await client.request('/api/pos/users')).code, 'INVALID_API_PATH');
  assert.equal(called, false);
});

test('request refreshes an expired access token once before retrying', async () => {
  const calls = [];
  const deps = makeDependencies(async (url, options) => {
    const endpoint = new URL(String(url)).pathname;
    calls.push({ endpoint, authorization: options.headers.Authorization ? options.headers.Authorization : null });
    if (endpoint.endsWith('/auth/login')) {
      return { ok: true, status: 200, json: async () => ({ user: { id: 'u1' }, accessToken: 'access-1', refreshToken: 'refresh-1' }) };
    }
    if (endpoint.endsWith('/auth/refresh')) {
      return { ok: true, status: 200, json: async () => ({ user: { id: 'u1' }, accessToken: 'access-2', refreshToken: 'refresh-2' }) };
    }
    if (options.headers.Authorization === 'Bearer access-1') {
      return { ok: false, status: 401, json: async () => ({ code: 'INVALID_OR_EXPIRED_TOKEN' }) };
    }
    return { ok: true, status: 200, json: async () => ({ products: [] }) };
  });
  const client = createRemoteApiClient({ apiBaseUrl: 'https://api.example.test', storagePath: 'session.enc', ...deps });

  await client.login({ identifier: 'admin', password: 'strong-password-1' });
  const result = await client.request('/api/v1/products');
  assert.equal(result.ok, true);
  assert.deepEqual(result.data, { products: [] });
  assert.deepEqual(calls.map((call) => call.authorization), [null, 'Bearer access-1', null, 'Bearer access-2']);
});
test('bootstrap sends the one-time secret in a protected header and does not persist it', async () => {
  let receivedHeaders;
  const deps = makeDependencies(async (_url, options) => {
    receivedHeaders = options.headers;
    return { ok: true, status: 201, json: async () => ({ ok: true, data: { id: 'admin-1', username: 'admin', role: 'admin' } }) };
  });
  const client = createRemoteApiClient({ apiBaseUrl: 'https://api.example.test', storagePath: 'session.enc', ...deps });
  const result = await client.bootstrap({ name: 'Admin', username: 'admin', password: 'strong-password-1' }, 'bootstrap-secret-with-at-least-32-characters');
  assert.equal(result.ok, true);
  assert.equal(receivedHeaders['X-Bootstrap-Token'], 'bootstrap-secret-with-at-least-32-characters');
  assert.equal(deps.files.has('session.enc'), false);
});
test('production refuses a non-local HTTP API endpoint', () => {
  assert.throws(
    () => createRemoteApiClient({
      apiBaseUrl: 'http://api.example.test',
      storagePath: 'session.enc',
      ...makeDependencies(async () => ({})),
      isProduction: true,
    }),
    /HTTPS obligatoire/
  );
});

test('restoreSession renews the encrypted session and returns the authenticated user', async () => {
  const calls = [];
  const deps = makeDependencies(async (url) => {
    const endpoint = new URL(String(url)).pathname;
    calls.push(endpoint);
    if (endpoint.endsWith('/auth/login')) {
      return {
        ok: true,
        status: 200,
        json: async () => ({
          user: { id: 'u1', name: 'Admin', role: 'admin' },
          accessToken: 'access-1',
          refreshToken: 'refresh-1',
        }),
      };
    }
    return {
      ok: true,
      status: 200,
      json: async () => ({
        user: { id: 'u1', name: 'Admin', role: 'admin' },
        accessToken: 'access-2',
        refreshToken: 'refresh-2',
      }),
    };
  });
  const options = { apiBaseUrl: 'https://api.example.test', storagePath: 'session.enc', ...deps };
  const firstClient = createRemoteApiClient(options);
  await firstClient.login({ identifier: 'admin', password: 'strong-password-1' });

  const nextClient = createRemoteApiClient(options);
  const restored = await nextClient.restoreSession();

  assert.deepEqual(restored, { ok: true, user: { id: 'u1', name: 'Admin', role: 'admin' } });
  assert.deepEqual(calls, ['/api/v1/auth/login', '/api/v1/auth/refresh']);
});

test('restoreSession keeps the encrypted session when the API is temporarily unreachable', async () => {
  const deps = makeDependencies(async (url) => {
    if (new URL(String(url)).pathname.endsWith('/auth/login')) {
      return {
        ok: true,
        status: 200,
        json: async () => ({
          user: { id: 'u1', name: 'Admin', role: 'admin' },
          accessToken: 'access-1',
          refreshToken: 'refresh-1',
        }),
      };
    }
    throw new Error('network unavailable');
  });
  const options = { apiBaseUrl: 'https://api.example.test', storagePath: 'session.enc', ...deps };
  const firstClient = createRemoteApiClient(options);
  await firstClient.login({ identifier: 'admin', password: 'strong-password-1' });

  const nextClient = createRemoteApiClient(options);
  const restored = await nextClient.restoreSession();

  assert.equal(restored.ok, false);
  assert.equal(restored.code, 'SESSION_RESTORE_UNAVAILABLE');
  assert.equal(deps.files.has('session.enc'), true);
});

test('restoreSession does not call the API when no prior login exists', async () => {
  let called = false;
  const client = createRemoteApiClient({
    apiBaseUrl: 'https://api.example.test',
    storagePath: 'session.enc',
    ...makeDependencies(async () => {
      called = true;
      throw new Error('unexpected network request');
    }),
  });

  const restored = await client.restoreSession();

  assert.equal(restored.ok, false);
  assert.equal(restored.code, 'NO_STORED_SESSION');
  assert.equal(called, false);
});


