import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));

export const ROOT = join(__dirname, '..');
export const PUBLIC_DIR = join(ROOT, 'public');
export const DATA_DIR = join(ROOT, 'data');
export const UPLOAD_DIR = join(DATA_DIR, 'uploads');
export const DB_PATH = process.env.DB_PATH || join(DATA_DIR, 'miaobi.db');
export const PORT = Number(process.env.PORT) || 3000;
export const JWT_SECRET = process.env.JWT_SECRET || 'dev-secret-miaobi-change-in-prod';
export const SALT_ROUNDS = 10;
export const TOKEN_TTL = '7d';
