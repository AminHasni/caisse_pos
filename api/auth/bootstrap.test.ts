import assert from 'node:assert/strict';
import test from 'node:test';
import express from 'express';
import { createBootstrapRouter } from './routes';

function makePool() {
  const calls: Array<{ sql: string; values: unknown[] }> = [];
  let released = false;
  const connection = {
    beginTransaction: async () => undefined,
    commit: async () => undefined,
    rollback: async () => undefined,
    release: () => { released = true; },
    execute: async (sql: string, values: unknown[] = []) => {
      calls.push({ sql, values });
      if (sql.includes('SELECT completed')) return [[{ completed: 0 }], []];
      if (sql.includes('SELECT id FROM pos_users')) return [[], []];
      return [{ affectedRows: 1, insertId: 1 }, []];
    },
  };
  return {
    pool: { getConnection: async () => connection } as any,
    calls,
    wasReleased: () => released,
  };
}

async function withServer(pool: any, bootstrapToken: string, run: (url: string) => Promise<void>) {
  const app = express();
  app.use(express.json());
  app.use('/api/v1/auth', createBootstrapRouter(pool, bootstrapToken));
  app.use((error: any, _req: unknown, res: any, _next: unknown) => {
    res.status(error.status || 500).json({ code: error.code || 'INTERNAL_ERROR' });
  });
  const server = app.listen(0);
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  try {
    await run(`http://127.0.0.1:${address.port}`);
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
}

test('first-run bootstrap creates only a bcrypt-hashed administrator', async () => {
  const setup = makePool();
  await withServer(setup.pool, 'bootstrap-token-that-is-long-enough-to-be-secret', async (url) => {
    const response = await fetch(`${url}/api/v1/auth/bootstrap`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Bootstrap-Token': 'bootstrap-token-that-is-long-enough-to-be-secret',
      },
      body: JSON.stringify({ name: 'Admin', username: 'admin', password: 'strong-admin-password' }),
    });
    assert.equal(response.status, 201);
    const result = await response.json();
    assert.equal(result.data.username, 'admin');
    assert.equal(JSON.stringify(result).includes('strong-admin-password'), false);
  });
  const insert = setup.calls.find(({ sql }) => sql.includes('INSERT INTO pos_users'));
  assert.ok(insert);
  assert.match(String(insert.values.at(-1)), /^\$2[aby]\$/);
  assert.equal(setup.wasReleased(), true);
});

test('bootstrap refuses an incorrect setup token before acquiring a database connection', async () => {
  let acquired = false;
  await withServer({ getConnection: async () => { acquired = true; throw new Error('unexpected'); } }, 'correct-bootstrap-token-secret-long-enough', async (url) => {
    const response = await fetch(`${url}/api/v1/auth/bootstrap`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Bootstrap-Token': 'wrong' },
      body: JSON.stringify({ name: 'Admin', username: 'admin', password: 'strong-admin-password' }),
    });
    assert.equal(response.status, 401);
  });
  assert.equal(acquired, false);
});
