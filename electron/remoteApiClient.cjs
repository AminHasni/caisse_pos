'use strict';

const fsDefault = require('node:fs');
const pathDefault = require('node:path');

function apiError(error, status = 0, code = 'NETWORK_ERROR') {
  return {
    ok: false,
    status,
    code,
    error: error instanceof Error ? error.message : 'Service indisponible.',
  };
}

function createRemoteApiClient({
  apiBaseUrl,
  storagePath,
  safeStorage,
  fetchImpl = globalThis.fetch,
  fsImpl = fsDefault,
  isProduction = process.env.NODE_ENV === 'production',
}) {
  if (!fetchImpl) throw new Error('Fetch indisponible dans ce runtime Electron.');
  const base = new URL(apiBaseUrl);
  const localHosts = new Set(['localhost', '127.0.0.1', '[::1]']);
  if (base.protocol !== 'https:' && !(base.protocol === 'http:' && localHosts.has(base.hostname) && !isProduction)) {
    throw new Error('HTTPS obligatoire pour l’API distante en production.');
  }
  if (base.username || base.password || base.search || base.hash || base.pathname !== '/') {
    throw new Error('POS_API_URL doit être une origine HTTPS sans chemin ni identifiants.');
  }
  const origin = base.origin;
  let session = null;
  let refreshInFlight = null;

  const removeStoredSession = () => {
    try {
      if (fsImpl.existsSync(storagePath)) fsImpl.unlinkSync(storagePath);
    } catch {
      // Le token reste révoqué côté serveur à sa prochaine expiration.
    }
  };

  const clearSession = () => {
    session = null;
    removeStoredSession();
  };

  const loadSession = () => {
    try {
      if (!safeStorage?.isEncryptionAvailable?.() || !fsImpl.existsSync(storagePath)) return;
      const raw = safeStorage.decryptString(fsImpl.readFileSync(storagePath));
      const parsed = JSON.parse(raw);
      if (typeof parsed.accessToken === 'string' && typeof parsed.refreshToken === 'string') {
        session = parsed;
      } else {
        removeStoredSession();
      }
    } catch {
      removeStoredSession();
    }
  };

  const saveSession = (nextSession) => {
    session = nextSession;
    if (!safeStorage?.isEncryptionAvailable?.()) return false;
    const storageBackend = safeStorage.getSelectedStorageBackend?.();
    if (storageBackend === 'basic_text') return false;
    let temporaryPath;
    try {
      fsImpl.mkdirSync(pathDefault.dirname(storagePath), { recursive: true });
      temporaryPath = `${storagePath}.${process.pid}.tmp`;
      const encrypted = safeStorage.encryptString(JSON.stringify(nextSession));
      fsImpl.writeFileSync(temporaryPath, encrypted, { mode: 0o600 });
      fsImpl.renameSync(temporaryPath, storagePath);
      return true;
    } catch {
      if (temporaryPath) {
        try { fsImpl.unlinkSync(temporaryPath); } catch { /* ignore cleanup errors */ }
      }
      return false;
    }
  };

  function normalizePath(pathname) {
    if (typeof pathname !== 'string' || !pathname.startsWith('/api/v1/') || pathname.includes('\\')) {
      return null;
    }
    let target;
    try {
      target = new URL(pathname, `${origin}/`);
    } catch {
      return null;
    }
    if (
      target.origin !== origin ||
      !target.pathname.startsWith('/api/v1/') ||
      target.hash ||
      target.pathname === '/api/v1/auth/login' ||
      target.pathname === '/api/v1/auth/refresh'
    ) {
      return null;
    }
    return target;
  }

  async function send(url, method, body, accessToken, extraHeaders = {}) {
    const headers = { Accept: 'application/json', ...extraHeaders };
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    if (accessToken) headers.Authorization = `Bearer ${accessToken}`;
    try {
      const response = await fetchImpl(url, {
        method,
        headers,
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      });
      let data = null;
      try { data = await response.json(); } catch { /* e.g. 204 logout */ }
      return { response, data };
    } catch (error) {
      return { error };
    }
  }

  const storeTokensFromResponse = (data) => {
    if (!data || typeof data.accessToken !== 'string' || typeof data.refreshToken !== 'string') return false;
    const nextSession = {
      accessToken: data.accessToken,
      refreshToken: data.refreshToken,
      accessExpiresAt: data.accessExpiresAt,
      refreshExpiresAt: data.refreshExpiresAt,
    };
    if (data.user && typeof data.user === 'object') nextSession.user = data.user;
    else if (session?.user) nextSession.user = session.user;
    return saveSession(nextSession);
  };

  async function refreshSession() {
    if (!session?.refreshToken) return { ok: false, permanent: true };
    if (refreshInFlight) return refreshInFlight;
    refreshInFlight = (async () => {
      const { response, data, error } = await send(
        `${origin}/api/v1/auth/refresh`,
        'POST',
        { refreshToken: session.refreshToken },
        null
      );
      if (error) return { ok: false, transient: true, error };
      if (!response?.ok || !storeTokensFromResponse(data)) {
        clearSession();
        return {
          ok: false,
          permanent: true,
          error: new Error(data?.error || 'Session invalide ou expirée.'),
        };
      }
      return { ok: true, user: session?.user };
    })();
    try {
      return await refreshInFlight;
    } finally {
      refreshInFlight = null;
    }
  }

  loadSession();

  return {
    async restoreSession() {
      if (!session?.refreshToken) {
        return apiError(new Error('Aucune session enregistrée.'), 401, 'NO_STORED_SESSION');
      }
      const refreshed = await refreshSession();
      if (!refreshed.ok) {
        return apiError(
          refreshed.error || new Error('La session doit être renouvelée.'),
          refreshed.transient ? 0 : 401,
          refreshed.transient ? 'SESSION_RESTORE_UNAVAILABLE' : 'SESSION_RESTORE_FAILED'
        );
      }
      const user = refreshed.user;
      if (
        !user ||
        typeof user.id !== 'string' ||
        typeof user.name !== 'string' ||
        !['admin', 'caissier'].includes(user.role)
      ) {
        clearSession();
        return apiError(new Error('Profil de session invalide.'), 401, 'SESSION_RESTORE_FAILED');
      }
      return { ok: true, user };
    },

    async bootstrap(credentials, setupToken) {
      if (typeof setupToken !== 'string' || setupToken.length < 32) {
        return apiError('Jeton initial invalide.', 400, 'INVALID_BOOTSTRAP_TOKEN');
      }
      const { response, data, error } = await send(
        `${origin}/api/v1/auth/bootstrap`,
        'POST',
        credentials,
        null,
        { 'X-Bootstrap-Token': setupToken }
      );
      if (error) return apiError(error);
      if (!response.ok) return apiError(data?.error || 'Configuration initiale refusée.', response.status, data?.code || 'BOOTSTRAP_FAILED');
      return { ok: true, status: response.status, data: data?.data };
    },

    async login(credentials) {
      const { response, data, error } = await send(
        `${origin}/api/v1/auth/login`,
        'POST',
        credentials,
        null
      );
      if (error) return apiError(error);
      if (!response.ok || !storeTokensFromResponse(data) || !data.user) {
        clearSession();
        return apiError(data?.error || 'Connexion refusée.', response.status, data?.code || 'LOGIN_FAILED');
      }
      return { ok: true, user: data.user };
    },

    async request(pathname, options = {}) {
      const url = normalizePath(pathname);
      if (!url) return apiError('Chemin API refusé.', 400, 'INVALID_API_PATH');
      const method = String(options.method || 'GET').toUpperCase();
      if (!['GET', 'POST', 'PUT', 'PATCH', 'DELETE'].includes(method)) {
        return apiError('Méthode HTTP refusée.', 400, 'INVALID_API_METHOD');
      }
      const body = options.body;
      let payload = body;
      try {
        if (typeof body === 'string' && body) payload = JSON.parse(body);
      } catch {
        return apiError('Corps JSON invalide.', 400, 'INVALID_API_BODY');
      }
      const first = await send(url, method, payload, session?.accessToken || null);
      if (first.error) return apiError(first.error);

      let result = first;
      if (first.response.status === 401 && session) {
        const refreshed = await refreshSession();
        if (refreshed.ok) {
          result = await send(url, method, payload, session?.accessToken || null);
        } else if (refreshed.transient) {
          return apiError(refreshed.error);
        }
      }
      if (result.error) return apiError(result.error);
      if (!result.response.ok) {
        if (result.response.status === 401) clearSession();
        return apiError(result.data?.error || 'La requête API a échoué.', result.response.status, result.data?.code || 'API_REQUEST_FAILED');
      }
      return { ok: true, status: result.response.status, data: result.data };
    },

    async logout() {
      let result = { ok: true, status: 204 };
      if (session?.accessToken) {
        result = await this.request('/api/v1/auth/logout', { method: 'POST' });
      }
      clearSession();
      return result;
    },

    hasSession() {
      return Boolean(session?.accessToken && session?.refreshToken);
    },
  };
}

module.exports = { createRemoteApiClient };
