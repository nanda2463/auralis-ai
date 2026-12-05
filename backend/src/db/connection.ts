import '../config/env.js';
import fs from 'node:fs';
import { Sequelize, type Options } from 'sequelize';

const getEnv = (key: string, fallback?: string): string => {
  const value = process.env[key]?.trim();
  if (value) return value;
  if (fallback !== undefined) return fallback;
  throw new Error(`${key} is not defined in environment variables`);
};

function resolveSslOptions(): Options['dialectOptions'] {
  const sslEnabled = process.env.DB_SSL === 'true';
  if (!sslEnabled) {
    return {
      charset: 'utf8mb4',
      connectTimeout: Number(process.env.DB_CONNECT_TIMEOUT_MS || 15000),
    };
  }

  const sslCaRaw = process.env.DB_SSL_CA?.trim();
  let caContent: string | undefined;
  if (sslCaRaw) {
    // Supports either inline PEM string (with escaped \n) or a path to a CA .pem file
    caContent = sslCaRaw.includes('BEGIN CERTIFICATE')
      ? sslCaRaw.replace(/\\n/g, '\n')
      : fs.existsSync(sslCaRaw)
      ? fs.readFileSync(sslCaRaw, 'utf8')
      : undefined;
  }

  const rejectUnauthorized =
    process.env.DB_SSL_REJECT_UNAUTHORIZED !== undefined
      ? process.env.DB_SSL_REJECT_UNAUTHORIZED !== 'false'
      : true;

  return {
    charset: 'utf8mb4',
    connectTimeout: Number(process.env.DB_CONNECT_TIMEOUT_MS || 15000),
    ssl: {
      require: true,
      rejectUnauthorized,
      ...(caContent ? { ca: caContent } : {}),
    },
  };
}

const commonOptions: Options = {
  dialect: 'mysql',
  logging: process.env.DB_LOGGING === 'true' ? console.log : false,
  dialectOptions: resolveSslOptions(),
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

const connectionUrl = process.env.DATABASE_URL?.trim() || process.env.MYSQL_URL?.trim();

export const sequelize = connectionUrl
  ? new Sequelize(connectionUrl, commonOptions)
  : new Sequelize(
      getEnv('DB_NAME', 'auralis_ai'),
      getEnv('DB_USER', 'root'),
      getEnv('DB_PASSWORD', ''),
      {
        ...commonOptions,
        host: getEnv('DB_HOST', 'localhost'),
        port: Number(process.env.DB_PORT || 3306),
      }
    );

export default sequelize;
