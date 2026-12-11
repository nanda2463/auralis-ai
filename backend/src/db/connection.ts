import '../config/env.js';
import fs from 'node:fs';
import net from 'node:net';
import { Sequelize, type Options } from 'sequelize';

const getEnv = (key: string, fallback?: string): string => {
  const value = process.env[key]?.trim();
  if (value) return value;
  if (fallback !== undefined) return fallback;
  throw new Error(`${key} is not defined in environment variables`);
};

const connectionUrl = process.env.DATABASE_URL?.trim() || process.env.MYSQL_URL?.trim();

function resolveTargetHostAndPort(): { host: string; port: number } {
  if (connectionUrl) {
    try {
      const parsed = new URL(connectionUrl);
      return {
        host: parsed.hostname || 'localhost',
        port: Number(parsed.port || 3306),
      };
    } catch {
      return { host: 'localhost', port: Number(process.env.DB_PORT || 3306) };
    }
  }
  return {
    host: getEnv('DB_HOST', 'localhost'),
    port: Number(process.env.DB_PORT || 3306),
  };
}

function isLocalHost(host: string): boolean {
  const normalized = host.trim().toLowerCase();
  return normalized === 'localhost' || normalized === '127.0.0.1' || normalized === '::1';
}

function isTlsRequired(host: string, port: number): boolean {
  const rawSsl = process.env.DB_SSL?.trim().toLowerCase();
  if (rawSsl && ['true', '1', 'yes', 'required'].includes(rawSsl)) {
    return true;
  }
  // Enforce TLS for production, TiDB Cloud hosts, or TiDB port 4000
  if (process.env.NODE_ENV === 'production' || port === 4000 || host.toLowerCase().endsWith('.tidbcloud.com')) {
    return true;
  }
  return false;
}

function resolveCaCertificate(): string | undefined {
  const sslCaRaw =
    process.env.DB_SSL_CA?.trim() ||
    process.env.TIDB_CA_CERT?.trim() ||
    process.env.DB_CA_CERT?.trim();

  if (!sslCaRaw) return undefined;

  if (sslCaRaw.includes('BEGIN CERTIFICATE')) {
    return sslCaRaw.replace(/\\n/g, '\n');
  }

  if (!fs.existsSync(sslCaRaw)) {
    throw new Error(`Configured DB CA certificate file does not exist: ${sslCaRaw}`);
  }

  return fs.readFileSync(sslCaRaw, 'utf8');
}

function resolveSslOptions(host: string, port: number): Options['dialectOptions'] {
  const connectTimeout = Number(process.env.DB_CONNECT_TIMEOUT_MS || 15000);
  if (!isTlsRequired(host, port)) {
    return {
      charset: 'utf8mb4',
      connectTimeout,
    };
  }

  const caContent = resolveCaCertificate();
  const servername = net.isIP(host) === 0 ? host : undefined;

  return {
    charset: 'utf8mb4',
    connectTimeout,
    ssl: {
      minVersion: 'TLSv1.2',
      rejectUnauthorized: true,
      ...(servername ? { servername } : {}),
      ...(caContent ? { ca: caContent } : {}),
    },
  };
}

const target = resolveTargetHostAndPort();

const commonOptions: Options = {
  dialect: 'mysql',
  logging: process.env.DB_LOGGING === 'true' ? console.log : false,
  dialectOptions: resolveSslOptions(target.host, target.port),
  pool: {
    max: Number(process.env.DB_POOL_MAX || 10),
    min: Number(process.env.DB_POOL_MIN || 1),
    acquire: Number(process.env.DB_POOL_ACQUIRE || 30000),
    idle: Number(process.env.DB_POOL_IDLE || 10000),
  },
  define: {
    underscored: false,
    timestamps: true,
    charset: 'utf8mb4',
    collate: 'utf8mb4_unicode_ci',
  },
};

export const isDbTlsEnabled = isTlsRequired(target.host, target.port);
export const isDbLocalTarget = isLocalHost(target.host);

export const sequelize = connectionUrl
  ? new Sequelize(connectionUrl, commonOptions)
  : new Sequelize(
      getEnv('DB_NAME', 'auralis_ai'),
      getEnv('DB_USER', 'root'),
      getEnv('DB_PASSWORD', ''),
      {
        ...commonOptions,
        host: target.host,
        port: target.port,
      }
    );

export default sequelize;
