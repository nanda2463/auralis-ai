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

import { sequelize } from './connection.js';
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
      `MySQL Connected Successfully (database=${sequelize.getDatabaseName()}, ssl=${process.env.DB_SSL === 'true'})`
    );
    return sequelize;
  } catch (error) {
    const message =
      error instanceof Error
        ? error.message || (error as NodeJS.ErrnoException).code || String(error)
        : 'Unknown database connection error';
    console.error(`Failed to connect to MySQL: ${message}`);
    console.error(`
Possible fixes:
  1. Local dev: Ensure XAMPP MySQL is running on ${process.env.DB_HOST || 'localhost'}:${process.env.DB_PORT || '3306'}.
  2. External cloud DB: Verify DB_HOST, DB_PORT, DB_NAME, DB_USER, DB_PASSWORD, and DB_SSL=true.
  3. Run schema migration manually: npm run db:migrate
`);
    process.exit(1);
  }
};

process.on('SIGINT', async () => {
  await sequelize.close();
  console.log('MySQL connection closed due to app termination');
  process.exit(0);
});

export default connectDB;
