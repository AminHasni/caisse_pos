import { Router, type Request, type Response, type NextFunction } from 'express';
import { rateLimit } from 'express-rate-limit';
import { timingSafeEqual, randomUUID } from 'node:crypto';
import bcrypt from 'bcryptjs';
import type { Pool, RowDataPacket } from 'mysql2/promise';
import { z } from 'zod';
import { loginSchema, refreshSchema } from './schemas';
import { type AuthenticatedRequest, requireAuth } from './middleware';
import type { AuthService } from './service';

function asyncRoute(
  handler: (req: Request, res: Response, next: NextFunction) => Promise<void>
) {
  return (req: Request, res: Response, next: NextFunction) => {
    void handler(req, res, next).catch(next);
  };
}

function requestError(status: number, code: string, message: string) {
  return Object.assign(new Error(message), { status, code, expose: true });
}

export function createAuthRouter(authService: AuthService) {
  const router = Router();
  const loginRateLimit = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 8,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    message: { ok: false, code: 'LOGIN_RATE_LIMITED', error: 'Trop de tentatives. Réessayez plus tard.' },
  });

  router.post(
    '/login',
    loginRateLimit,
    asyncRoute(async (req, res) => {
      const parsed = loginSchema.safeParse(req.body);
      if (!parsed.success) {
        throw requestError(400, 'INVALID_REQUEST', 'Identifiant ou mot de passe invalide.');
      }
      res.status(200).json(await authService.login(parsed.data.identifier, parsed.data.password));
    })
  );

  router.post(
    '/refresh',
    asyncRoute(async (req, res) => {
      const parsed = refreshSchema.safeParse(req.body);
      if (!parsed.success) {
        throw requestError(400, 'INVALID_REQUEST', 'Jeton de renouvellement invalide.');
      }
      res.status(200).json(await authService.refresh(parsed.data.refreshToken));
    })
  );

  router.post('/logout', requireAuth(authService), (req, res, next) => {
    const sessionId = (req as AuthenticatedRequest).auth?.sessionId;
    if (!sessionId) {
      next(requestError(401, 'AUTHENTICATION_REQUIRED', 'Authentification requise.'));
      return;
    }
    void authService
      .logout(sessionId)
      .then(() => res.status(204).end())
      .catch(next);
  });

  return router;
}

const bootstrapSchema = z.object({
  name: z.string().trim().min(1).max(120),
  username: z.string().trim().regex(/^[a-zA-Z0-9._-]{3,80}$/),
  email: z.string().email().max(160).optional(),
  password: z.string().min(12).max(256),
  adminUserId: z.string().max(64).optional(),
}).strict();

export function createBootstrapRouter(pool: Pool, bootstrapToken: string) {
  const router = Router();
  const bootstrapLimiter = rateLimit({
    windowMs: 60 * 60 * 1000,
    limit: 4,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
  });

  router.post('/bootstrap', bootstrapLimiter, asyncRoute(async (req, res) => {
    const presentedToken = Buffer.from(String(req.headers['x-bootstrap-token'] || ''));
    const configuredToken = Buffer.from(bootstrapToken);
    if (!bootstrapToken || presentedToken.length !== configuredToken.length || !timingSafeEqual(presentedToken, configuredToken)) {
      throw requestError(401, 'BOOTSTRAP_UNAUTHORIZED', 'Jeton initial invalide.');
    }
    const parsed = bootstrapSchema.safeParse(req.body);
    if (!parsed.success) throw requestError(400, 'INVALID_BOOTSTRAP_REQUEST', 'Données de configuration invalides.');

    const connection = await pool.getConnection();
    try {
      await connection.beginTransaction();
      const [stateRows] = await connection.execute<RowDataPacket[]>(
        'SELECT completed FROM api_bootstrap_state WHERE id = 1 FOR UPDATE'
      );
      if (!stateRows[0]) throw requestError(503, 'BOOTSTRAP_SCHEMA_MISSING', 'Migration MySQL initiale manquante.');
      if (Number(stateRows[0].completed) !== 0) throw requestError(409, 'BOOTSTRAP_ALREADY_COMPLETED', 'La configuration initiale a déjà été effectuée.');

      const [adminRows] = await connection.execute<RowDataPacket[]>(
        "SELECT id FROM pos_users WHERE role = 'admin' AND active = 1 LIMIT 1 FOR UPDATE"
      );
      const passwordHash = await bcrypt.hash(parsed.data.password, 12);
      let userId: string;
      if (adminRows.length > 0) {
        if (!parsed.data.adminUserId) throw requestError(409, 'ADMIN_USER_REQUIRED', 'Indiquez adminUserId pour configurer un compte administrateur existant.');
        const [targetRows] = await connection.execute<RowDataPacket[]>(
          "SELECT id FROM pos_users WHERE id = ? AND role = 'admin' AND active = 1 LIMIT 1 FOR UPDATE",
          [parsed.data.adminUserId]
        );
        if (!targetRows[0]) throw requestError(404, 'ADMIN_USER_NOT_FOUND', 'Compte administrateur introuvable.');
        userId = String(targetRows[0].id);
        await connection.execute(
          `UPDATE pos_users
           SET name = ?, username = ?, email = ?, password_hash = ?,
               failed_login_attempts = 0, account_locked = 0, locked_at = NULL, locked_reason = NULL
           WHERE id = ?`,
          [parsed.data.name, parsed.data.username.toLowerCase(), parsed.data.email || null, passwordHash, userId]
        );
      } else {
        userId = randomUUID();
        await connection.execute(
          `INSERT INTO pos_users (id, name, username, email, role, password_hash, pos_number, active)
           VALUES (?, ?, ?, ?, 'admin', ?, 1, 1)`,
          [userId, parsed.data.name, parsed.data.username.toLowerCase(), parsed.data.email || null, passwordHash]
        );
      }
      await connection.execute(
        'UPDATE api_bootstrap_state SET completed = 1, completed_at = UTC_TIMESTAMP() WHERE id = 1'
      );
      await connection.commit();
      res.status(201).json({
        ok: true,
        data: { id: userId, name: parsed.data.name, username: parsed.data.username.toLowerCase(), role: 'admin' },
      });
    } catch (error) {
      await connection.rollback().catch(() => undefined);
      throw error;
    } finally {
      connection.release();
    }
  }));

  return router;
}
