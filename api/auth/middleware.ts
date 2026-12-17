import type { NextFunction, Request, RequestHandler, Response } from 'express';
import { AuthError, type AuthService } from './service';

export interface AuthenticatedRequest extends Request {
  auth?: {
    userId: string;
    role: 'admin' | 'caissier';
    sessionId: string;
  };
}

export function requireAuth(authService: AuthService): RequestHandler {
  return (req: Request, _res: Response, next: NextFunction) => {
    const authorization = req.headers.authorization || '';
    const match = /^Bearer ([A-Za-z0-9._-]+)$/.exec(authorization);
    if (!match) {
      next(new AuthError(401, 'AUTHENTICATION_REQUIRED', 'Authentification requise.'));
      return;
    }

    void authService
      .authenticate(match[1])
      .then((auth) => {
        (req as AuthenticatedRequest).auth = auth;
        next();
      })
      .catch(next);
  };
}

export function requireRole(
  roles: Array<'admin' | 'caissier'>,
  authService: AuthService
): RequestHandler {
  const authentication = requireAuth(authService);
  return (req: Request, res: Response, next: NextFunction) => {
    authentication(req, res, (error?: unknown) => {
      if (error) {
        next(error);
        return;
      }
      const role = (req as AuthenticatedRequest).auth?.role;
      if (!role || !roles.includes(role)) {
        next(new AuthError(403, 'INSUFFICIENT_ROLE', 'Permission insuffisante.'));
        return;
      }
      next();
    });
  };
}
