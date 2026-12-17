import { createHash, randomUUID } from 'node:crypto';
import { Router, type Request, type Response, type NextFunction } from 'express';
import type { Pool, PoolConnection, ResultSetHeader, RowDataPacket } from 'mysql2/promise';
import { z } from 'zod';
import { requireAuth, requireRole, type AuthenticatedRequest } from '../auth/middleware';
import type { AuthService } from '../auth/service';

const openShiftSchema = z.object({
  terminalId: z.string().trim().min(1).max(64),
  openingFloat: z.number().finite().min(0).max(1_000_000),
}).strict();

const saleSchema = z.object({
  idempotencyKey: z.string().uuid(),
  shiftId: z.string().trim().min(1).max(64),
  terminalId: z.string().trim().min(1).max(64),
  items: z.array(z.object({
    productId: z.string().trim().min(1).max(64),
    quantity: z.number().finite().positive().max(1_000_000)
      .refine((value) => Number.isInteger(value * 1000), 'Quantité limitée à 3 décimales.'),
  }).strict()).min(1).max(500),
  paymentMethod: z.enum(['cash', 'card', 'check', 'other']),
  customerId: z.string().trim().min(1).max(64).nullable().optional(),
  posNumber: z.number().int().min(1).max(99).default(1),
}).strict().refine(
  (value) => new Set(value.items.map((item) => item.productId)).size === value.items.length,
  { message: 'Un produit ne peut apparaître qu’une seule fois dans la vente.', path: ['items'] }
);

const closeShiftSchema = z.object({
  countedCash: z.number().finite().min(0).max(1_000_000),
  justification: z.string().trim().max(1000).optional(),
}).strict();

const stockAdjustmentSchema = z.object({
  productId: z.string().trim().min(1).max(64),
  quantityChange: z.number().finite().min(-1_000_000).max(1_000_000)
    .refine((value) => value !== 0 && Number.isInteger(value * 1000), 'Écart non nul limité à 3 décimales.'),
  reason: z.string().trim().min(1).max(255),
}).strict();

const cashMovementSchema = z.object({
  shiftId: z.string().trim().min(1).max(64),
  type: z.enum(['in', 'out']),
  amount: z.number().finite().positive().max(1_000_000),
  reason: z.string().trim().min(1).max(255),
}).strict();

function httpError(status: number, code: string, message: string) {
  return Object.assign(new Error(message), { status, code, expose: true });
}

function asyncRoute(handler: (req: Request, res: Response, next: NextFunction) => Promise<void>) {
  return (req: Request, res: Response, next: NextFunction) => {
    void handler(req, res, next).catch(next);
  };
}

function millimes(amount: number): number {
  return Math.round(amount * 1000);
}

function dateParam(value: unknown, fallback: string): string {
  const parsed = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).safeParse(value);
  if (!parsed.success || Number.isNaN(Date.parse(`${parsed.data}T00:00:00Z`))) {
    if (value === undefined) return fallback;
    throw httpError(400, 'INVALID_DATE', 'Date invalide; format attendu : AAAA-MM-JJ.');
  }
  return parsed.data;
}

async function inTransaction<T>(pool: Pool, action: (connection: PoolConnection) => Promise<T>): Promise<T> {
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const result = await action(connection);
    await connection.commit();
    return result;
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

async function currentUser(connection: PoolConnection, req: Request) {
  const userId = (req as AuthenticatedRequest).auth?.userId;
  if (!userId) throw httpError(401, 'AUTHENTICATION_REQUIRED', 'Authentification requise.');
  const [rows] = await connection.execute<RowDataPacket[]>(
    'SELECT id, name, role, pos_number FROM pos_users WHERE id = ? AND active = 1 FOR UPDATE',
    [userId]
  );
  if (!rows[0]) throw httpError(401, 'USER_INACTIVE', 'Compte utilisateur inactif.');
  return rows[0] as { id: string; name: string; role: string; pos_number: number };
}

function parseBody<T>(schema: z.ZodType<T>, body: unknown): T {
  const parsed = schema.safeParse(body);
  if (!parsed.success) throw httpError(400, 'INVALID_REQUEST', 'Données invalides.');
  return parsed.data;
}

export function createPosRouter(pool: Pool, authService: AuthService) {
  const router = Router();
  const authenticated = requireAuth(authService);
  const administrator = requireRole(['admin'], authService);

  router.get('/shifts/current', authenticated, asyncRoute(async (req, res) => {
    const userId = (req as AuthenticatedRequest).auth?.userId;
    const [rows] = await pool.query<RowDataPacket[]>(
      `SELECT id, terminal_id, register_code, cashier_id, cashier_name, state,
              opening_float_millimes, expected_cash_millimes, total_sales_ttc_millimes,
              total_sales_count, opened_at
       FROM pos_shifts
       WHERE cashier_id = ? AND state IN ('Open', 'Processing')
       ORDER BY opened_at DESC LIMIT 1`,
      [userId]
    );
    res.json({ ok: true, data: rows[0] || null });
  }));

  router.post('/shifts/open', authenticated, asyncRoute(async (req, res) => {
    const input = parseBody(openShiftSchema, req.body);
    const result = await inTransaction(pool, async (connection) => {
      const user = await currentUser(connection, req);
      const [terminals] = await connection.execute<RowDataPacket[]>(
        'SELECT id, code, pos_number FROM pos_terminals WHERE id = ? AND active = 1 FOR UPDATE',
        [input.terminalId]
      );
      if (!terminals[0]) throw httpError(409, 'TERMINAL_UNAVAILABLE', 'Le terminal est introuvable ou désactivé.');
      const terminal = terminals[0] as { id: string; code: string; pos_number: number };
      const [existing] = await connection.execute<RowDataPacket[]>(
        `SELECT id FROM pos_shifts
         WHERE state IN ('Open', 'Processing') AND (cashier_id = ? OR terminal_id = ?)
         LIMIT 1 FOR UPDATE`,
        [user.id, terminal.id]
      );
      if (existing[0]) throw httpError(409, 'SHIFT_ALREADY_OPEN', 'Une session de caisse est déjà ouverte pour cet utilisateur ou ce terminal.');

      const id = randomUUID();
      const now = new Date().toISOString();
      const openingFloatMillimes = millimes(input.openingFloat);
      await connection.execute<ResultSetHeader>(
        `INSERT INTO pos_shifts
         (id, terminal_id, register_code, cashier_id, cashier_name, state,
          opening_float_millimes, expected_cash_millimes, opened_at, updated_at)
         VALUES (?, ?, ?, ?, ?, 'Open', ?, ?, ?, ?)`,
        [id, terminal.id, terminal.code, user.id, user.name, openingFloatMillimes, openingFloatMillimes, now, now]
      );
      return { id, terminalId: terminal.id, registerCode: terminal.code, cashierId: user.id, state: 'Open', openedAt: now };
    });
    res.status(201).json({ ok: true, data: result });
  }));

  router.post('/sales', authenticated, asyncRoute(async (req, res) => {
    const input = parseBody(saleSchema, req.body);
    const result = await inTransaction(pool, async (connection) => {
      const user = await currentUser(connection, req);
      await connection.execute(
        `INSERT IGNORE INTO pos_sale_idempotency (idempotency_key, cashier_id)
         VALUES (?, ?)`,
        [input.idempotencyKey, user.id]
      );
      const [idempotencyRows] = await connection.execute<RowDataPacket[]>(
        `SELECT cashier_id, sale_id, response_json
         FROM pos_sale_idempotency WHERE idempotency_key = ? FOR UPDATE`,
        [input.idempotencyKey]
      );
      const idempotency = idempotencyRows[0] as {
        cashier_id: string;
        sale_id: string | null;
        response_json: string | null;
      } | undefined;
      if (!idempotency || idempotency.cashier_id !== user.id) {
        throw httpError(409, 'IDEMPOTENCY_KEY_CONFLICT', 'Clé de vente déjà utilisée.');
      }
      if (idempotency.sale_id && idempotency.response_json) {
        return JSON.parse(idempotency.response_json) as Record<string, unknown>;
      }

      const [shiftRows] = await connection.execute<RowDataPacket[]>(
        `SELECT id, cashier_id, terminal_id, register_code, state
         FROM pos_shifts WHERE id = ? FOR UPDATE`,
        [input.shiftId]
      );
      const shift = shiftRows[0] as { id: string; cashier_id: string; terminal_id: string | null; register_code: string; state: string } | undefined;
      if (!shift || shift.cashier_id !== user.id || !['Open', 'Processing'].includes(shift.state)) {
        throw httpError(409, 'SHIFT_NOT_OPEN', 'La session de caisse est absente, fermée ou appartient à un autre utilisateur.');
      }
      if (shift.terminal_id !== input.terminalId) {
        throw httpError(403, 'TERMINAL_MISMATCH', 'La session appartient à un autre terminal.');
      }

      const ids = input.items.map((item) => item.productId);
      const placeholders = ids.map(() => '?').join(', ');
      const [productRows] = await connection.execute<RowDataPacket[]>(
        `SELECT id, name, barcode, price_ht, price_ttc, vat_rate, stock_quantity,
                is_stock_tracked, allow_negative_stock
         FROM pos_products WHERE active = 1 AND id IN (${placeholders}) FOR UPDATE`,
        ids
      );
      const products = new Map(productRows.map((row) => [String(row.id), row]));
      if (products.size !== input.items.length) throw httpError(409, 'PRODUCT_UNAVAILABLE', 'Un ou plusieurs produits sont indisponibles.');

      let netTotal = 0;
      let vatTotal = 0;
      let total = 0;
      const saleLines = input.items.map((item) => {
        const product = products.get(item.productId)!;
        const quantityMilli = millimes(item.quantity);
        const unitNet = millimes(Number(product.price_ht));
        const unitTotal = millimes(Number(product.price_ttc));
        const lineNet = Math.round((unitNet * quantityMilli) / 1000);
        const lineTotal = Math.round((unitTotal * quantityMilli) / 1000);
        const lineVat = lineTotal - lineNet;
        netTotal += lineNet;
        vatTotal += lineVat;
        total += lineTotal;
        return { item, product, quantityMilli, unitNet, lineNet, lineVat, lineTotal };
      });

      if (input.customerId) {
        const [customerRows] = await connection.execute<RowDataPacket[]>(
          'SELECT id FROM pos_customers WHERE id = ? AND active = 1',
          [input.customerId]
        );
        if (!customerRows[0]) throw httpError(404, 'CUSTOMER_NOT_FOUND', 'Client introuvable.');
      }

      const id = randomUUID();
      const now = new Date().toISOString();
      const counterDate = now.slice(0, 10).replace(/-/g, '');
      const terminalId = input.terminalId;
      await connection.execute(
        `INSERT INTO ticket_counters (terminal_id, counter_date, doc_type, last_number, updated_at)
         VALUES (?, ?, 'SALE', 0, ?)
         ON DUPLICATE KEY UPDATE terminal_id = VALUES(terminal_id)`,
        [terminalId, counterDate, now]
      );
      const [counterRows] = await connection.execute<RowDataPacket[]>(
        `SELECT last_number FROM ticket_counters
         WHERE terminal_id = ? AND counter_date = ? AND doc_type = 'SALE' FOR UPDATE`,
        [terminalId, counterDate]
      );
      const sequence = Number(counterRows[0]?.last_number || 0) + 1;
      await connection.execute(
        `UPDATE ticket_counters SET last_number = ?, updated_at = ?
         WHERE terminal_id = ? AND counter_date = ? AND doc_type = 'SALE'`,
        [sequence, now, terminalId, counterDate]
      );
      const receiptNumber = `${shift.register_code}-${counterDate}-${String(sequence).padStart(6, '0')}`;
      const payload = {
        id,
        receiptNumber,
        shiftId: input.shiftId,
        cashierId: user.id,
        customerId: input.customerId || null,
        paymentMethod: input.paymentMethod,
        items: saleLines.map(({ item, product, lineNet, lineVat, lineTotal }) => ({
          productId: String(product.id),
          productName: String(product.name),
          barcode: String(product.barcode),
          quantity: item.quantity,
          lineNetMillimes: lineNet,
          vatMillimes: lineVat,
          lineTotalMillimes: lineTotal,
        })),
        subtotalMillimes: netTotal,
        vatMillimes: vatTotal,
        totalMillimes: total,
        createdAt: now,
      };
      const seal = createHash('sha256').update(JSON.stringify(payload)).digest('hex');
      await connection.execute<ResultSetHeader>(
        `INSERT INTO pos_transactions
         (id, receipt_number, seq_number, pos_number, shift_id, cashier_id, cashier_name,
          customer_id, customer_name, subtotal_millimes, vat_millimes, timbre_millimes,
          rounding_millimes, total_millimes, payment_method, items_count, payload_json,
          sha256_seal, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, ?, ?, ?, ?, ?, ?)`,
        [
          id, receiptNumber, sequence, input.posNumber, input.shiftId, user.id, user.name,
          input.customerId || null, null, netTotal, vatTotal, total, input.paymentMethod,
          input.items.length, JSON.stringify(payload), seal, now,
        ]
      );

      for (const line of saleLines) {
        await connection.execute(
          `INSERT INTO sale_lines
           (id, sale_id, product_id, product_name, barcode, quantity, unit_price_millimes,
            vat_rate, vat_millimes, line_net_millimes, line_total_millimes, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            randomUUID(), id, line.product.id, line.product.name, line.product.barcode,
            line.item.quantity, line.unitNet, Number(line.product.vat_rate), line.lineVat,
            line.lineNet, line.lineTotal, now,
          ]
        );
        if (Boolean(line.product.is_stock_tracked)) {
          const previousStock = Number(line.product.stock_quantity);
          const nextStock = previousStock - line.item.quantity;
          if (nextStock < 0 && !Boolean(line.product.allow_negative_stock)) {
            throw httpError(409, 'INSUFFICIENT_STOCK', `Stock insuffisant pour ${String(line.product.name)}.`);
          }
          await connection.execute(
            'UPDATE pos_products SET stock_quantity = ? WHERE id = ?',
            [nextStock.toFixed(3), line.product.id]
          );
          await connection.execute(
            `INSERT INTO pos_stock_movements
             (id, product_id, product_name, quantity_change, previous_stock, new_stock,
              type, source_document, reason, user_id, user_name, pos_number, timestamp)
             VALUES (?, ?, ?, ?, ?, ?, 'SALE', ?, ?, ?, ?, ?, ?)`,
            [
              randomUUID(), line.product.id, line.product.name, (-line.item.quantity).toFixed(3),
              previousStock.toFixed(3), nextStock.toFixed(3), receiptNumber,
              `Vente ${receiptNumber}`, user.id, user.name, input.posNumber, now,
            ]
          );
        }
      }

      const paymentColumn = {
        cash: 'cash_sales_millimes',
        card: 'card_sales_millimes',
        check: 'check_sales_millimes',
        other: 'other_sales_millimes',
      }[input.paymentMethod];
      await connection.execute(
        `UPDATE pos_shifts SET state = 'Processing',
         total_sales_ttc_millimes = total_sales_ttc_millimes + ?,
         total_sales_count = total_sales_count + 1,
         ${paymentColumn} = ${paymentColumn} + ?,
         expected_cash_millimes = expected_cash_millimes + ?,
         updated_at = ?
         WHERE id = ?`,
        [total, total, input.paymentMethod === 'cash' ? total : 0, now, input.shiftId]
      );

      const saleResult = { id, receiptNumber, subtotalMillimes: netTotal, vatMillimes: vatTotal, totalMillimes: total, sha256Seal: seal, createdAt: now };
      await connection.execute(
        `UPDATE pos_sale_idempotency
         SET sale_id = ?, response_json = ? WHERE idempotency_key = ?`,
        [id, JSON.stringify(saleResult), input.idempotencyKey]
      );
      return saleResult;
    });
    res.status(201).json({ ok: true, data: result });
  }));

  router.post('/shifts/:shiftId/close', authenticated, asyncRoute(async (req, res) => {
    const input = parseBody(closeShiftSchema, req.body);
    const result = await inTransaction(pool, async (connection) => {
      const user = await currentUser(connection, req);
      const [rows] = await connection.execute<RowDataPacket[]>(
        'SELECT * FROM pos_shifts WHERE id = ? FOR UPDATE',
        [req.params.shiftId]
      );
      const shift = rows[0] as { id: string; cashier_id: string; state: string; expected_cash_millimes: number } | undefined;
      if (!shift || (shift.cashier_id !== user.id && user.role !== 'admin')) {
        throw httpError(404, 'SHIFT_NOT_FOUND', 'Session de caisse introuvable.');
      }
      if (!['Open', 'Processing'].includes(shift.state)) throw httpError(409, 'SHIFT_ALREADY_CLOSED', 'Cette session est déjà clôturée.');
      const counted = millimes(input.countedCash);
      const expected = Number(shift.expected_cash_millimes);
      const difference = counted - expected;
      const now = new Date().toISOString();
      await connection.execute(
        `UPDATE pos_shifts SET state = 'Closed', counted_cash_millimes = ?,
         discrepancy_millimes = ?, variance_justification = ?, closed_at = ?, updated_at = ?
         WHERE id = ?`,
        [counted, difference, input.justification || null, now, now, shift.id]
      );
      return { shiftId: shift.id, state: 'Closed', expectedCashMillimes: expected, countedCashMillimes: counted, discrepancyMillimes: difference, closedAt: now };
    });
    res.json({ ok: true, data: result });
  }));

  router.post('/cash-movements', authenticated, asyncRoute(async (req, res) => {
    const input = parseBody(cashMovementSchema, req.body);
    const result = await inTransaction(pool, async (connection) => {
      const user = await currentUser(connection, req);
      const [rows] = await connection.execute<RowDataPacket[]>(
        'SELECT id, cashier_id, state FROM pos_shifts WHERE id = ? FOR UPDATE',
        [input.shiftId]
      );
      const shift = rows[0] as { id: string; cashier_id: string; state: string } | undefined;
      if (!shift || shift.cashier_id !== user.id || !['Open', 'Processing'].includes(shift.state)) {
        throw httpError(409, 'SHIFT_NOT_OPEN', 'Session de caisse active requise.');
      }
      const amount = millimes(input.amount);
      if (input.type === 'out') {
        const [cashRows] = await connection.execute<RowDataPacket[]>(
          'SELECT expected_cash_millimes FROM pos_shifts WHERE id = ?',
          [input.shiftId]
        );
        if (Number(cashRows[0]?.expected_cash_millimes || 0) < amount) {
          throw httpError(409, 'INSUFFICIENT_CASH', 'Le montant dépasse les espèces disponibles dans le tiroir.');
        }
      }
      const id = randomUUID();
      const now = new Date().toISOString();
      await connection.execute(
        `INSERT INTO pos_cash_movements (id, shift_id, type, amount, reason, user_id, user_name, timestamp)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [id, input.shiftId, input.type, input.amount.toFixed(3), input.reason, user.id, user.name, now]
      );
      const signedAmount = input.type === 'in' ? amount : -amount;
      await connection.execute(
        `UPDATE pos_shifts SET expected_cash_millimes = expected_cash_millimes + ?,
         ${input.type === 'in' ? 'cash_in_millimes' : 'cash_out_millimes'} =
           ${input.type === 'in' ? 'cash_in_millimes' : 'cash_out_millimes'} + ?,
         updated_at = ? WHERE id = ?`,
        [signedAmount, amount, now, input.shiftId]
      );
      return { id, shiftId: input.shiftId, type: input.type, amountMillimes: amount, createdAt: now };
    });
    res.status(201).json({ ok: true, data: result });
  }));

  router.post('/stock/adjustments', administrator, asyncRoute(async (req, res) => {
    const input = parseBody(stockAdjustmentSchema, req.body);
    const result = await inTransaction(pool, async (connection) => {
      const user = await currentUser(connection, req);
      const [rows] = await connection.execute<RowDataPacket[]>(
        'SELECT id, name, stock_quantity FROM pos_products WHERE id = ? AND active = 1 FOR UPDATE',
        [input.productId]
      );
      const product = rows[0] as { id: string; name: string; stock_quantity: number } | undefined;
      if (!product) throw httpError(404, 'PRODUCT_NOT_FOUND', 'Produit introuvable.');
      const previous = Number(product.stock_quantity);
      const next = Number((previous + input.quantityChange).toFixed(3));
      if (next < 0) throw httpError(409, 'INSUFFICIENT_STOCK', 'Le stock ne peut pas devenir négatif.');
      const id = randomUUID();
      const now = new Date().toISOString();
      await connection.execute('UPDATE pos_products SET stock_quantity = ? WHERE id = ?', [next.toFixed(3), product.id]);
      await connection.execute(
        `INSERT INTO pos_stock_movements
         (id, product_id, product_name, quantity_change, previous_stock, new_stock,
          type, reason, user_id, user_name, pos_number, timestamp)
         VALUES (?, ?, ?, ?, ?, ?, 'CORRECTION', ?, ?, ?, 1, ?)`,
        [id, product.id, product.name, input.quantityChange.toFixed(3), previous.toFixed(3), next.toFixed(3), input.reason, user.id, user.name, now]
      );
      return { id, productId: product.id, previousStock: previous, newStock: next, quantityChange: input.quantityChange, createdAt: now };
    });
    res.status(201).json({ ok: true, data: result });
  }));

  router.get('/stock/movements', authenticated, asyncRoute(async (req, res) => {
    const limit = z.coerce.number().int().min(1).max(500).safeParse(req.query.limit ?? 100);
    if (!limit.success) throw httpError(400, 'INVALID_PAGINATION', 'Limite de résultats invalide.');
    const [rows] = await pool.execute<RowDataPacket[]>(
      `SELECT id, product_id, product_name, quantity_change, previous_stock, new_stock,
              type, source_document, reason, user_id, user_name, timestamp
       FROM pos_stock_movements ORDER BY timestamp DESC LIMIT ?`,
      [limit.data]
    );
    res.json({ ok: true, data: rows });
  }));

  router.get('/reports/daily', administrator, asyncRoute(async (req, res) => {
    const today = new Date().toISOString().slice(0, 10);
    const from = dateParam(req.query.from, today);
    const to = dateParam(req.query.to, today);
    if (from > to) throw httpError(400, 'INVALID_DATE_RANGE', 'La date de début doit précéder la date de fin.');
    const [rows] = await pool.execute<RowDataPacket[]>(
      `SELECT COUNT(*) AS sales_count,
              COALESCE(SUM(total_millimes), 0) AS total_millimes,
              COALESCE(SUM(subtotal_millimes), 0) AS subtotal_millimes,
              COALESCE(SUM(vat_millimes), 0) AS vat_millimes
       FROM pos_transactions
       WHERE status = 'completed' AND created_at >= ? AND created_at < ?`,
      [`${from}T00:00:00.000Z`, `${to}T23:59:59.999Z`]
    );
    const [paymentRows] = await pool.execute<RowDataPacket[]>(
      `SELECT payment_method, COUNT(*) AS sales_count, COALESCE(SUM(total_millimes), 0) AS total_millimes
       FROM pos_transactions
       WHERE status = 'completed' AND created_at >= ? AND created_at < ?
       GROUP BY payment_method ORDER BY payment_method`,
      [`${from}T00:00:00.000Z`, `${to}T23:59:59.999Z`]
    );
    res.json({ ok: true, data: { from, to, totals: rows[0], byPaymentMethod: paymentRows } });
  }));

  router.get('/reports/top-products', administrator, asyncRoute(async (req, res) => {
    const from = dateParam(req.query.from, new Date().toISOString().slice(0, 10));
    const to = dateParam(req.query.to, from);
    if (from > to) throw httpError(400, 'INVALID_DATE_RANGE', 'La date de début doit précéder la date de fin.');
    const [rows] = await pool.execute<RowDataPacket[]>(
      `SELECT product_id, product_name, SUM(quantity) AS quantity_sold,
              SUM(line_total_millimes) AS total_millimes
       FROM sale_lines
       WHERE created_at >= ? AND created_at < ?
       GROUP BY product_id, product_name
       ORDER BY quantity_sold DESC LIMIT 20`,
      [`${from}T00:00:00.000Z`, `${to}T23:59:59.999Z`]
    );
    res.json({ ok: true, data: rows });
  }));

  return router;
}
