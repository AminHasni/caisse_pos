import mysql from 'mysql2/promise';
import { createApiApp } from './app';
import { readApiConfig } from './config';

async function startApiServer() {
  const config = readApiConfig();
  const pool = mysql.createPool(config.mysql);
  const app = createApiApp({
    pool,
    accessSecret: config.accessSecret,
    refreshSecret: config.refreshSecret,
    bootstrapToken: config.bootstrapToken,
    env: { ...process.env, API_CORS_ORIGINS: config.corsOrigins },
  });
  const server = app.listen(config.port, config.host, () => {
    console.info(`[POS API] Écoute sur http://${config.host}:${config.port}`);
  });

  let closing = false;
  const shutdown = (signal: string) => {
    if (closing) return;
    closing = true;
    console.info(`[POS API] Arrêt demandé (${signal}).`);
    server.close(() => {
      void pool
        .end()
        .then(() => process.exit(0))
        .catch((error: unknown) => {
          console.error('[POS API] Erreur de fermeture du pool MySQL.', error);
          process.exit(1);
        });
    });
    setTimeout(() => process.exit(1), 10_000).unref();
  };

  process.once('SIGINT', () => shutdown('SIGINT'));
  process.once('SIGTERM', () => shutdown('SIGTERM'));
}

void startApiServer().catch((error: unknown) => {
  console.error('[POS API] Démarrage impossible.', error instanceof Error ? error.message : 'Erreur inconnue');
  process.exitCode = 1;
});
