import dotenv from 'dotenv';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const currentDir = path.dirname(fileURLToPath(import.meta.url));

const envCandidates = [
  path.resolve(currentDir, '../../.env'), // When run directly from backend/src/
  path.resolve(currentDir, '../../../.env'), // When run from compiled backend/dist/src/
  path.resolve(process.cwd(), 'backend/.env'), // When run from repository root
  path.resolve(process.cwd(), '.env'), // When run from backend directory
];

export const loadedEnvPath =
  envCandidates.find((candidate) => fs.existsSync(candidate)) ?? null;

if (loadedEnvPath) {
  dotenv.config({ path: loadedEnvPath });
} else {
  dotenv.config();
}
