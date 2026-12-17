import { createHash, randomUUID } from 'node:crypto';
import bcrypt from 'bcryptjs';
import jwt, { type JwtPayload } from 'jsonwebtoken';

export type ApiRole = 'admin' | 'caissier';

export interface AuthUser {
  id: string;
  name: string;
  username: string | null;
  email: string | null;
  role: ApiRole;
  active: number | boolean;
  account_locked: number | boolean;
  password_hash: string;
}

export interface PublicAuthUser {
  id: string;
  name: string;
  username: string | null;
  email: string | null;
  role: ApiRole;
}

export interface AuthRepository {
  findUser(identifier: string): Promise<AuthUser | null>;
  recordFailedLogin(userId: string): Promise<void>;
  resetFailedLogin(userId: string): Promise<void>;
  createSession(input: {
    id: string;
    userId: string;
    tokenHash: string;
    expiresAt: Date;
  }): Promise<void>;
  findRefreshSession(sessionId: string, userId: string, tokenHash: string): Promise<AuthUser | null>;
  rotateSession(input: {
    sessionId: string;
    currentTokenHash: string;
    nextTokenHash: string;
    expiresAt: Date;
  }): Promise<boolean>;
  isSessionActive(sessionId: string, userId: string): Promise<boolean>;
  revokeSession(sessionId: string): Promise<void>;
}

export class AuthError extends Error {
  public readonly expose: boolean;

  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string
  ) {
    super(message);
    this.name = 'AuthError';
    this.expose = status < 500;
  }
}

export interface AuthServiceOptions {
  repository: AuthRepository;
  accessSecret: string;
  refreshSecret: string;
}

const ACCESS_TTL_SECONDS = 15 * 60;
const REFRESH_TTL_SECONDS = 7 * 24 * 60 * 60;
const JWT_ISSUER = 'arcada-pos-api';
const JWT_AUDIENCE = 'arcada-pos-desktop';
const DUMMY_PASSWORD_HASH = bcrypt.hashSync('fixed-invalid-password-value', 10);

function tokenHash(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

function toPublicUser(user: AuthUser): PublicAuthUser {
  return {
    id: user.id,
    name: user.name,
    username: user.username,
    email: user.email,
    role: user.role,
  };
}

function verifyToken(token: string, secret: string, tokenUse: 'access' | 'refresh'): JwtPayload {
  try {
    const payload = jwt.verify(token, secret, {
      issuer: JWT_ISSUER,
      audience: JWT_AUDIENCE,
      algorithms: ['HS256'],
    });
    if (
      typeof payload === 'string' ||
      payload.tokenUse !== tokenUse ||
      typeof payload.sub !== 'string' ||
      typeof payload.sid !== 'string'
    ) {
      throw new Error('Invalid token claims');
    }
    return payload;
  } catch {
    throw new AuthError(401, 'INVALID_OR_EXPIRED_TOKEN', 'Session invalide ou expirée.');
  }
}

export function createAuthService({
  repository,
  accessSecret,
  refreshSecret,
}: AuthServiceOptions) {
  if (accessSecret.length < 32 || refreshSecret.length < 32) {
    throw new Error('Les secrets JWT doivent contenir au moins 32 caractères.');
  }

  function issueTokens(user: AuthUser, sessionId: string) {
    const accessToken = jwt.sign(
      { role: user.role, tokenUse: 'access', sid: sessionId },
      accessSecret,
      {
        subject: user.id,
        jwtid: randomUUID(),
        issuer: JWT_ISSUER,
        audience: JWT_AUDIENCE,
        algorithm: 'HS256',
        expiresIn: ACCESS_TTL_SECONDS,
      }
    );
    const refreshToken = jwt.sign(
      { role: user.role, tokenUse: 'refresh', sid: sessionId },
      refreshSecret,
      {
        subject: user.id,
        jwtid: randomUUID(),
        issuer: JWT_ISSUER,
        audience: JWT_AUDIENCE,
        algorithm: 'HS256',
        expiresIn: REFRESH_TTL_SECONDS,
      }
    );

    return {
      accessToken,
      refreshToken,
      accessExpiresAt: new Date(Date.now() + ACCESS_TTL_SECONDS * 1000).toISOString(),
      refreshExpiresAt: new Date(Date.now() + REFRESH_TTL_SECONDS * 1000).toISOString(),
    };
  }

  return {
    async login(identifier: string, password: string) {
      const normalizedIdentifier = identifier.trim().toLowerCase();
      const user = await repository.findUser(normalizedIdentifier);
      const storedHash = user?.password_hash || DUMMY_PASSWORD_HASH;
      const passwordMatches = await bcrypt.compare(password, storedHash);
      const eligible = user && Boolean(user.active) && !Boolean(user.account_locked);

      if (!user || !eligible || !passwordMatches) {
        if (user && eligible) await repository.recordFailedLogin(user.id);
        throw new AuthError(401, 'INVALID_CREDENTIALS', 'Identifiant ou mot de passe incorrect.');
      }

      await repository.resetFailedLogin(user.id);
      const sessionId = randomUUID();
      const tokens = issueTokens(user, sessionId);
      await repository.createSession({
        id: sessionId,
        userId: user.id,
        tokenHash: tokenHash(tokens.refreshToken),
        expiresAt: new Date(tokens.refreshExpiresAt),
      });

      return { user: toPublicUser(user), ...tokens };
    },

    async refresh(refreshToken: string) {
      const payload = verifyToken(refreshToken, refreshSecret, 'refresh');
      const sessionId = payload.sid;
      const user = await repository.findRefreshSession(
        sessionId,
        payload.sub as string,
        tokenHash(refreshToken)
      );
      if (!user || !user.active || user.account_locked) {
        throw new AuthError(401, 'INVALID_OR_EXPIRED_TOKEN', 'Session invalide ou expirée.');
      }

      const tokens = issueTokens(user, sessionId);
      const rotated = await repository.rotateSession({
        sessionId,
        currentTokenHash: tokenHash(refreshToken),
        nextTokenHash: tokenHash(tokens.refreshToken),
        expiresAt: new Date(tokens.refreshExpiresAt),
      });
      if (!rotated) {
        throw new AuthError(401, 'INVALID_OR_EXPIRED_TOKEN', 'Session invalide ou expirée.');
      }
      return { user: toPublicUser(user), ...tokens };
    },

    async authenticate(accessToken: string) {
      const payload = verifyToken(accessToken, accessSecret, 'access');
      const sessionId = payload.sid;
      if (!(await repository.isSessionActive(sessionId, payload.sub as string))) {
        throw new AuthError(401, 'INVALID_OR_EXPIRED_TOKEN', 'Session invalide ou expirée.');
      }
      return {
        userId: payload.sub as string,
        role: payload.role as ApiRole,
        sessionId,
      };
    },

    async logout(sessionId: string) {
      await repository.revokeSession(sessionId);
    },
  };
}

export type AuthService = ReturnType<typeof createAuthService>;
