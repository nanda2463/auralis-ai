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
    await sequelize.sync();
    isDbConnected = true;
    console.log('MySQL Connected Successfully');
    return sequelize;
  } catch (error) {
    const message =
      error instanceof Error
        ? error.message || (error as NodeJS.ErrnoException).code || String(error)
        : 'Unknown database connection error';
    console.error(`Failed to connect to MySQL: ${message}`);
    console.error(`
Possible fixes:
  1. Install and start MySQL (XAMPP, WAMP, or MySQL Server).
  2. Create the database: CREATE DATABASE mindmirror;
  3. Set DB_HOST, DB_USER, DB_PASSWORD, DB_NAME in backend/.env
  4. Default: root with no password on localhost:3306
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
