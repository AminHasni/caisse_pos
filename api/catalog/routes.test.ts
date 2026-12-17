import assert from 'node:assert/strict';
import test from 'node:test';
import type { Pool } from 'mysql2/promise';
import express from 'express';
import { createCatalogRouter } from './routes';

function makeService() {
  return {
    authenticate: async (token: string) => {
      if (token !== 'valid-token') throw Object.assign(new Error('Unauthenticated'), { status: 401, code: 'AUTHENTICATION_REQUIRED', expose: true });
      return { userId: 'admin-1', role: 'admin' as const, sessionId: 'session-1' };
    },
  } as any;
}

async function withServer(pool: Pool, run: (url: string) => Promise<void>) {
  const app = express();
  app.use(express.json());
  app.use('/api/v1/catalog', createCatalogRouter(pool, makeService()));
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

test('product create uses a static table and binds all client values', async () => {
  const calls: Array<{ sql: string; values: unknown[] }> = [];
  const pool = {
    execute: async (sql: string, values: unknown[]) => {
      calls.push({ sql, values });
      return [{ affectedRows: 1 }, []];
    },
  } as unknown as Pool;

  await withServer(pool, async (url) => {
    const response = await fetch(`${url}/api/v1/catalog/products`, {
      method: 'POST',
      headers: { Authorization: 'Bearer valid-token', 'Content-Type': 'application/json' },
      body: JSON.stringify({ barcode: "x'); DROP TABLE pos_products; --", name: 'Test item', category_id: 'cat-1' }),
    });
    assert.equal(response.status, 201);
    assert.equal(calls.length, 1);
    assert.match(calls[0].sql, /INSERT INTO `pos_products`/);
    assert.equal(calls[0].sql.includes('DROP TABLE'), false);
    assert.ok(calls[0].values.includes("x'); DROP TABLE pos_products; --"));
  });
});

test('catalog reads reject requests without an access token', async () => {
  let called = false;
  const pool = {
    execute: async () => {
      called = true;
      return [[], []];
    },
  } as unknown as Pool;

  await withServer(pool, async (url) => {
    const response = await fetch(`${url}/api/v1/catalog/products`);
    assert.equal(response.status, 401);
    assert.equal(called, false);
  });
});
