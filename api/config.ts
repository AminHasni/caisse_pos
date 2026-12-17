import dotenv from 'dotenv';
import type { PoolOptions } from 'mysql2/promise';

dotenv.config();

function required(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`Variable d’environnement requise : ${name}`);
  return value;
}

function secret(name: string): string {
  const value = required(name);
  if (value.length < 32) throw new Error(`${name} doit contenir au moins 32 caractères.`);
  return value;
}

function positiveInteger(name: string, fallback: number): number {
  const raw = process.env[name];
  if (!raw) return fallback;
  const value = Number(raw);
  if (!Number.isInteger(value) || value < 1) throw new Error(`${name} doit être un entier positif.`);
  return value;
}

export interface ApiConfig {
  host: string;
  port: number;
  accessSecret: string;
  refreshSecret: string;
  bootstrapToken: string;
  corsOrigins: string;
  mysql: PoolOptions;
}

export function readApiConfig(): ApiConfig {
  const ssl = process.env.MYSQL_SSL === 'true';
  if (process.env.MYSQL_SSL && !['true', 'false'].includes(process.env.MYSQL_SSL)) {
    throw new Error('MYSQL_SSL doit être true ou false.');
  }

  const bootstrapToken = process.env.API_BOOTSTRAP_TOKEN?.trim() || '';
  if (bootstrapToken && bootstrapToken.length < 32) {
    throw new Error('API_BOOTSTRAP_TOKEN doit contenir au moins 32 caractères.');
  }

  return {
    host: process.env.API_HOST?.trim() || '127.0.0.1',
    port: positiveInteger('API_PORT', 3001),
    accessSecret: secret('API_ACCESS_TOKEN_SECRET'),
    refreshSecret: secret('API_REFRESH_TOKEN_SECRET'),
    bootstrapToken,
    corsOrigins: process.env.API_CORS_ORIGINS || '',
    mysql: {
      host: required('MYSQL_HOST'),
      port: positiveInteger('MYSQL_PORT', 3306),
      user: required('MYSQL_USER'),
      password: required('MYSQL_PASSWORD'),
      database: required('MYSQL_DATABASE'),
      waitForConnections: true,
      connectionLimit: positiveInteger('MYSQL_POOL_LIMIT', 10),
      maxIdle: 5,
      idleTimeout: 60_000,
      queueLimit: 100,
      enableKeepAlive: true,
      timezone: 'Z',
      ...(ssl ? { ssl: { rejectUnauthorized: true } } : {}),
    },
  };
}
