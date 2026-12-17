import { Router, type Request, type Response, type NextFunction } from 'express';
import type { Pool, ResultSetHeader, RowDataPacket } from 'mysql2/promise';
import { randomUUID } from 'node:crypto';
import { z, type ZodObject } from 'zod';
import { requireAuth, requireRole } from '../auth/middleware';
import type { AuthService } from '../auth/service';

const categorySchema = z.object({
  name: z.string().trim().min(1).max(120),
  name_ar: z.string().max(120).nullable().optional(),
  name_en: z.string().max(120).nullable().optional(),
  color: z.string().max(64).optional(),
  default_vat_rate: z.number().int().min(0).max(100).optional(),
  description: z.string().max(4000).nullable().optional(),
  active: z.boolean().optional(),
  sort_order: z.number().int().min(0).optional(),
}).strict();

const productSchema = z.object({
  barcode: z.string().trim().min(1).max(64),
  name: z.string().trim().min(1).max(180),
  category_id: z.string().min(1).max(64),
  name_ar: z.string().max(180).nullable().optional(),
  name_en: z.string().max(180).nullable().optional(),
  brand: z.string().max(120).nullable().optional(),
  price_ht: z.number().min(0).optional(),
  vat_rate: z.number().int().min(0).max(100).optional(),
  price_ttc: z.number().min(0).optional(),
  cost_price: z.number().min(0).optional(),
  min_stock_alert: z.number().min(0).optional(),
  alert_threshold: z.number().min(0).optional(),
  critical_threshold: z.number().min(0).optional(),
  target_stock: z.number().min(0).optional(),
  allow_negative_stock: z.boolean().optional(),
  unit: z.enum(['piece', 'kg', 'liter', 'pack', 'meter']).optional(),
  is_favorite: z.boolean().optional(),
  is_weighted: z.boolean().optional(),
  is_stock_tracked: z.boolean().optional(),
  supplier_id: z.string().max(64).nullable().optional(),
  image_url: z.string().max(512).nullable().optional(),
  description: z.string().max(4000).nullable().optional(),
  active: z.boolean().optional(),
}).strict();

const customerSchema = z.object({
  name: z.string().trim().min(1).max(160),
  phone: z.string().trim().min(1).max(40),
  email: z.string().email().max(160).nullable().optional(),
  address: z.string().max(255).nullable().optional(),
  customer_type: z.string().max(32).optional(),
  matricule_fiscal: z.string().max(64).nullable().optional(),
  loyalty_points: z.number().int().min(0).optional(),
  tier: z.enum(['bronze', 'argent', 'or']).optional(),
  credit_balance: z.number().optional(),
  credit_limit: z.number().min(0).optional(),
  voucher_balance: z.number().optional(),
  gdpr_consent: z.boolean().optional(),
  notes: z.string().max(4000).nullable().optional(),
}).strict();

const supplierSchema = z.object({
  name: z.string().trim().min(1).max(160),
  contact_name: z.string().trim().min(1).max(120),
  phone: z.string().trim().min(1).max(40),
  matricule_fiscal: z.string().max(64).nullable().optional(),
  email: z.string().email().max(160).nullable().optional(),
  address: z.string().max(255).nullable().optional(),
  balance_due_tnd: z.number().optional(),
}).strict();

const resources = {
  categories: {
    table: 'pos_categories',
    columns: ['id', 'name', 'name_ar', 'name_en', 'color', 'default_vat_rate', 'description', 'active', 'sort_order', 'created_at'],
    schema: categorySchema,
  },
  products: {
    table: 'pos_products',
    columns: ['id', 'barcode', 'name', 'category_id', 'name_ar', 'name_en', 'brand', 'price_ht', 'vat_rate', 'price_ttc', 'cost_price', 'cmp_cost_price', 'stock_quantity', 'min_stock_alert', 'alert_threshold', 'critical_threshold', 'target_stock', 'allow_negative_stock', 'unit', 'is_favorite', 'is_weighted', 'is_stock_tracked', 'supplier_id', 'image_url', 'description', 'active', 'created_at'],
    schema: productSchema,
  },
  customers: {
    table: 'pos_customers',
    columns: ['id', 'name', 'phone', 'email', 'address', 'customer_type', 'matricule_fiscal', 'loyalty_points', 'tier', 'credit_balance', 'credit_limit', 'voucher_balance', 'gdpr_consent', 'notes', 'active', 'created_at'],
    schema: customerSchema,
  },
  suppliers: {
    table: 'pos_suppliers',
    columns: ['id', 'name', 'matricule_fiscal', 'contact_name', 'email', 'phone', 'address', 'balance_due_tnd', 'active', 'created_at'],
    schema: supplierSchema,
  },
} as const;

type ResourceName = keyof typeof resources;
type ResourceSpec = (typeof resources)[ResourceName];

function httpError(status: number, code: string, message: string) {
  return Object.assign(new Error(message), { status, code, expose: true });
}

function getResource(name: string): ResourceSpec {
  if (Object.prototype.hasOwnProperty.call(resources, name)) return resources[name as ResourceName];
  throw httpError(404, 'RESOURCE_NOT_FOUND', 'Ressource introuvable.');
}

function asyncRoute(handler: (req: Request, res: Response, next: NextFunction) => Promise<void>) {
  return (req: Request, res: Response, next: NextFunction) => void handler(req, res, next).catch(next);
}

function parseLimit(value: unknown, fallback: number) {
  const parsed = z.coerce.number().int().min(1).max(500).safeParse(value ?? fallback);
  if (!parsed.success) throw httpError(400, 'INVALID_PAGINATION', 'Paramètres de pagination invalides.');
  return parsed.data;
}

function writableColumns(spec: ResourceSpec) {
  return spec.columns.filter((column) => column !== 'id' && column !== 'created_at');
}

export function createCatalogRouter(pool: Pool, authService: AuthService) {
  const router = Router();
  const authenticated = requireAuth(authService);
  const administrator = requireRole(['admin'], authService);

  router.get('/:resource', authenticated, asyncRoute(async (req, res) => {
    const spec = getResource(req.params.resource);
    const limit = parseLimit(req.query.limit, 100);
    const offset = parseLimit(req.query.offset === undefined ? 1 : Number(req.query.offset) + 1, 1) - 1;
    const [rows] = await pool.execute<RowDataPacket[]>(
      `SELECT ${spec.columns.map((column) => `\`${column}\``).join(', ')}
       FROM \`${spec.table}\` WHERE active = 1 ORDER BY created_at DESC LIMIT ? OFFSET ?`,
      [limit, offset]
    );
    res.json({ ok: true, data: rows });
  }));

  router.get('/:resource/:id', authenticated, asyncRoute(async (req, res) => {
    const spec = getResource(req.params.resource);
    const [rows] = await pool.execute<RowDataPacket[]>(
      `SELECT ${spec.columns.map((column) => `\`${column}\``).join(', ')}
       FROM \`${spec.table}\` WHERE id = ? AND active = 1 LIMIT 1`,
      [req.params.id]
    );
    if (!rows[0]) throw httpError(404, 'RECORD_NOT_FOUND', 'Élément introuvable.');
    res.json({ ok: true, data: rows[0] });
  }));

  router.post('/:resource', administrator, asyncRoute(async (req, res) => {
    const spec = getResource(req.params.resource);
    const parsed = spec.schema.safeParse(req.body);
    if (!parsed.success) throw httpError(400, 'INVALID_RESOURCE', 'Données invalides.');
    const input = parsed.data as Record<string, unknown>;
    const allowed = new Set<string>(writableColumns(spec));
    const fields = Object.keys(input).filter((field) => allowed.has(field));
    const id = randomUUID();
    const columns = ['id', ...fields];
    const values = [id, ...fields.map((field) => input[field])];
    const sql = `INSERT INTO \`${spec.table}\` (${columns.map((column) => `\`${column}\``).join(', ')}) VALUES (${columns.map(() => '?').join(', ')})`;
    await pool.execute<ResultSetHeader>(sql, values as (string | number | boolean | null)[]);
    res.status(201).json({ ok: true, data: { id } });
  }));

  router.patch('/:resource/:id', administrator, asyncRoute(async (req, res) => {
    const spec = getResource(req.params.resource);
    const patchSchema = (spec.schema as ZodObject<any>).partial();
    const parsed = patchSchema.safeParse(req.body);
    if (!parsed.success) throw httpError(400, 'INVALID_RESOURCE', 'Données invalides.');
    const input = parsed.data as Record<string, unknown>;
    const allowed = new Set<string>(writableColumns(spec));
    const fields = Object.keys(input).filter((field) => allowed.has(field));
    if (fields.length === 0) throw httpError(400, 'EMPTY_UPDATE', 'Aucune modification fournie.');
    const sql = `UPDATE \`${spec.table}\` SET ${fields.map((field) => `\`${field}\` = ?`).join(', ')} WHERE id = ? AND active = 1`;
    const [result] = await pool.execute<ResultSetHeader>(sql, [...fields.map((field) => input[field]), req.params.id] as (string | number | boolean | null)[]);
    if (result.affectedRows === 0) throw httpError(404, 'RECORD_NOT_FOUND', 'Élément introuvable.');
    res.json({ ok: true, data: { id: req.params.id } });
  }));

  router.delete('/:resource/:id', administrator, asyncRoute(async (req, res) => {
    const spec = getResource(req.params.resource);
    const [result] = await pool.execute<ResultSetHeader>(
      `UPDATE \`${spec.table}\` SET active = 0 WHERE id = ? AND active = 1`,
      [req.params.id]
    );
    if (result.affectedRows === 0) throw httpError(404, 'RECORD_NOT_FOUND', 'Élément introuvable.');
    res.status(204).end();
  }));

  return router;
}
