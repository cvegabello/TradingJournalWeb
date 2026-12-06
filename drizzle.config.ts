import { defineConfig } from 'drizzle-kit';
import path from 'node:path';

const dataDir = path.resolve(process.env.DATA_DIR || path.join(process.cwd(), 'data'));
const dbPath = path.join(dataDir, 'journal.db');

export default defineConfig({
  schema: './src/db/schema.ts',
  out: './drizzle',
  dialect: 'sqlite',
  dbCredentials: {
    url: dbPath,
  },
});
