import { Sequelize } from 'sequelize';

const getEnv = (key: string, fallback?: string): string => {
  const value = process.env[key]?.trim();
  if (value) return value;
  if (fallback !== undefined) return fallback;
  throw new Error(`${key} is not defined in environment variables`);
};

export const sequelize = new Sequelize(
  getEnv('DB_NAME', 'mindmirror'),
  getEnv('DB_USER', 'root'),
  getEnv('DB_PASSWORD', ''),
  {
    host: getEnv('DB_HOST', 'localhost'),
    port: Number(process.env.DB_PORT || 3306),
    dialect: 'mysql',
    logging: process.env.NODE_ENV === 'development' ? false : false,
    pool: {
      max: 10,
      min: 0,
      acquire: 30000,
      idle: 10000,
    },
    define: {
      underscored: false,
      timestamps: true,
    },
  }
);

export default sequelize;
