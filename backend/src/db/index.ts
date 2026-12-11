export { sequelize } from './connection.js';
export {
  User,
  FocusSession,
  FocusModeSession,
  MoodEntry,
  Reflection,
  Achievement,
  SleepSession,
  VoiceAnalysis,
} from './schema.js';

import { sequelize, isDbTlsEnabled, isDbLocalTarget } from './connection.js';
import './schema.js';

export let isDbConnected = false;

export const connectDB = async (): Promise<typeof sequelize> => {
  try {
    await sequelize.authenticate();

    const isProd = process.env.NODE_ENV === 'production';

    if (isProd) {
      // Production safety: NEVER alter or drop existing tables automatically.
      // Only create missing tables if explicitly requested on an initial empty deploy.
      if (process.env.DB_AUTO_SYNC === 'true') {
        await sequelize.sync({ alter: false });
      }
    } else {
      // Development: create missing tables safely without altering/duplicating indexes on every restart.
      // Run `npm run db:migrate` or set DB_SYNC_ALTER=true explicitly when applying schema updates.
      const syncAlter = process.env.DB_SYNC_ALTER === 'true';
      await sequelize.sync({ alter: syncAlter });
    }

    isDbConnected = true;
    console.log(
      `MySQL Connected Successfully (database=${sequelize.getDatabaseName()}, ssl=${isDbTlsEnabled})`
    );
    return sequelize;
  } catch (error) {
    const message =
      error instanceof Error
        ? error.message || (error as NodeJS.ErrnoException).code || String(error)
        : 'Unknown database connection error';
    const isProd = process.env.NODE_ENV === 'production';
    console.error(`Failed to connect to MySQL: ${message}`);
    if (!isProd && isDbLocalTarget) {
      console.error(`
Possible fixes (local development):
  1. Ensure your local MySQL server is running on ${process.env.DB_HOST || 'localhost'}:${process.env.DB_PORT || '3306'}.
  2. Verify DB_NAME, DB_USER, and DB_PASSWORD in backend/.env.
  3. Run schema migration manually: npm run db:migrate
`);
    } else {
      console.error(`
Possible fixes (cloud MySQL / TiDB Cloud):
  1. Verify DB_HOST, DB_PORT (4000 for TiDB Cloud), DB_NAME, DB_USER, and DB_PASSWORD.
  2. Ensure DB_SSL=true (TLS >= 1.2 with certificate verification enabled).
  3. If your cluster requires a custom CA bundle, set DB_SSL_CA to the PEM contents or file path.
  4. Verify your TiDB Cloud IP allowlist permits connections from your backend host.
`);
    }
    process.exit(1);
  }
};

process.on('SIGINT', async () => {
  await sequelize.close();
  console.log('MySQL connection closed due to app termination');
  process.exit(0);
});

export default connectDB;
