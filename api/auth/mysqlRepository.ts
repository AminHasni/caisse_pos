import type { Pool, ResultSetHeader, RowDataPacket } from 'mysql2/promise';
import type { AuthRepository, AuthUser } from './service';

type UserRow = AuthUser & RowDataPacket;

export function createMysqlAuthRepository(pool: Pool): AuthRepository {
  return {
    async findUser(identifier) {
      const [rows] = await pool.execute<UserRow[]>(
        `SELECT id, name, username, email, role, active, account_locked, password_hash
         FROM pos_users
         WHERE LOWER(username) = ? OR LOWER(email) = ?
         LIMIT 1`,
        [identifier, identifier]
      );
      return rows[0] || null;
    },

    async recordFailedLogin(userId) {
      await pool.execute(
        `UPDATE pos_users
         SET failed_login_attempts = failed_login_attempts + 1,
             account_locked = CASE WHEN failed_login_attempts + 1 >= 8 THEN 1 ELSE account_locked END,
             locked_at = CASE
               WHEN failed_login_attempts + 1 >= 8 THEN UTC_TIMESTAMP()
               ELSE locked_at
             END,
             locked_reason = CASE
               WHEN failed_login_attempts + 1 >= 8 THEN 'Too many failed API login attempts'
               ELSE locked_reason
             END
         WHERE id = ? AND active = 1`,
        [userId]
      );
    },

    async resetFailedLogin(userId) {
      await pool.execute(
        `UPDATE pos_users
         SET failed_login_attempts = 0, account_locked = 0, locked_at = NULL, locked_reason = NULL,
             last_login_at = UTC_TIMESTAMP()
         WHERE id = ? AND active = 1`,
        [userId]
      );
    },

    async createSession({ id, userId, tokenHash, expiresAt }) {
      await pool.execute(
        `INSERT INTO api_refresh_sessions (id, user_id, token_hash, expires_at, created_at)
         VALUES (?, ?, ?, ?, UTC_TIMESTAMP())`,
        [id, userId, tokenHash, expiresAt]
      );
    },

    async findRefreshSession(sessionId, userId, tokenHash) {
      const [rows] = await pool.execute<UserRow[]>(
        `SELECT u.id, u.name, u.username, u.email, u.role, u.active, u.account_locked,
                u.password_hash
         FROM api_refresh_sessions s
         INNER JOIN pos_users u ON u.id = s.user_id
         WHERE s.id = ? AND s.user_id = ? AND s.token_hash = ?
           AND s.revoked_at IS NULL AND s.expires_at > UTC_TIMESTAMP()
           AND u.active = 1 AND u.account_locked = 0
         LIMIT 1`,
        [sessionId, userId, tokenHash]
      );
      return rows[0] || null;
    },

    async rotateSession({ sessionId, currentTokenHash, nextTokenHash, expiresAt }) {
      const [result] = await pool.execute<ResultSetHeader>(
        `UPDATE api_refresh_sessions
         SET token_hash = ?, expires_at = ?, rotated_at = UTC_TIMESTAMP()
         WHERE id = ? AND token_hash = ? AND revoked_at IS NULL AND expires_at > UTC_TIMESTAMP()`,
        [nextTokenHash, expiresAt, sessionId, currentTokenHash]
      );
      return result.affectedRows === 1;
    },

    async isSessionActive(sessionId, userId) {
      const [rows] = await pool.execute<RowDataPacket[]>(
        `SELECT 1 AS active
         FROM api_refresh_sessions s
         INNER JOIN pos_users u ON u.id = s.user_id
         WHERE s.id = ? AND s.user_id = ? AND s.revoked_at IS NULL
           AND s.expires_at > UTC_TIMESTAMP() AND u.active = 1 AND u.account_locked = 0
         LIMIT 1`,
        [sessionId, userId]
      );
      return rows.length === 1;
    },

    async revokeSession(sessionId) {
      await pool.execute(
        `UPDATE api_refresh_sessions
         SET revoked_at = UTC_TIMESTAMP()
         WHERE id = ? AND revoked_at IS NULL`,
        [sessionId]
      );
    },
  };
}
