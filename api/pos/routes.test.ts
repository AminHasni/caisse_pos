import assert from 'node:assert/strict';
import test from 'node:test';
import express from 'express';
import type { Pool } from 'mysql2/promise';
import { createPosRouter } from './routes';

function makeService() {
  return {
    authenticate: async (token: string) => {
      if (token !== 'valid-token') {
        throw Object.assign(new Error('Unauthenticated'), {
          status: 401,
          code: 'AUTHENTICATION_REQUIRED',
          expose: true,
        });
      }
      return { userId: 'cashier-1', role: 'caissier' as const, sessionId: 'session-1' };
    },
  } as any;
}

async function withServer(pool: Pool, run: (url: string) => Promise<void>) {
  const app = express();
  app.use(express.json());
  app.use('/api/v1/pos', createPosRouter(pool, makeService()));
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
    await new Promise<void>((resolve, reject) =>
      server.close((error) => error ? reject(error) : resolve())
    );
  }
}

test('POS sales require authentication before touching MySQL', async () => {
  let connectionRequested = false;
  const pool = {
    getConnection: async () => {
      connectionRequested = true;
      throw new Error('unexpected connection');
    },
  } as unknown as Pool;

  await withServer(pool, async (url) => {
    const response = await fetch(`${url}/api/v1/pos/sales`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    assert.equal(response.status, 401);
    assert.equal(connectionRequested, false);
  });
});

test('POS sales reject malformed payloads before opening a MySQL transaction', async () => {
  let connectionRequested = false;
  const pool = {
    getConnection: async () => {
      connectionRequested = true;
      throw new Error('unexpected connection');
    },
  } as unknown as Pool;

  await withServer(pool, async (url) => {
    const response = await fetch(`${url}/api/v1/pos/sales`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer valid-token',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        shiftId: 'shift-1',
        terminalId: 'TERM-C01',
        paymentMethod: 'cash',
        items: [{ productId: 'product-1', quantity: 1 }],
      }),
    });
    assert.equal(response.status, 400);
    assert.equal((await response.json()).code, 'INVALID_REQUEST');
    assert.equal(connectionRequested, false);
  });
});
