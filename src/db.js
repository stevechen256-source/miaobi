import Database from 'better-sqlite3';
import { mkdirSync } from 'node:fs';
import { DB_PATH, DATA_DIR } from './config.js';

mkdirSync(DATA_DIR, { recursive: true });

const db = new Database(DB_PATH);
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

db.exec(`
CREATE TABLE IF NOT EXISTS users (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  username    TEXT UNIQUE NOT NULL,
  email       TEXT UNIQUE NOT NULL,
  password_hash TEXT NOT NULL,
  role        TEXT NOT NULL DEFAULT 'user',
  status      TEXT NOT NULL DEFAULT 'active',
  created_at  TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS spaces (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  name        TEXT NOT NULL,
  description TEXT DEFAULT '',
  owner_id    INTEGER NOT NULL,
  share_token TEXT,
  is_public   INTEGER NOT NULL DEFAULT 0,
  created_at  TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (owner_id) REFERENCES users(id)
);

CREATE TABLE IF NOT EXISTS space_members (
  space_id   INTEGER NOT NULL,
  user_id    INTEGER NOT NULL,
  role       TEXT NOT NULL,
  joined_at  TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (space_id, user_id),
  FOREIGN KEY (space_id) REFERENCES spaces(id) ON DELETE CASCADE,
  FOREIGN KEY (user_id)  REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS documents (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  space_id   INTEGER NOT NULL,
  title      TEXT NOT NULL DEFAULT '未命名文档',
  content    TEXT DEFAULT '',
  author_id  INTEGER,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (space_id)  REFERENCES spaces(id) ON DELETE CASCADE,
  FOREIGN KEY (author_id) REFERENCES users(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS document_versions (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  doc_id     INTEGER NOT NULL,
  version    INTEGER NOT NULL,
  title      TEXT NOT NULL DEFAULT '未命名文档',
  content    TEXT DEFAULT '',
  author_id  INTEGER,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (doc_id)    REFERENCES documents(id) ON DELETE CASCADE,
  FOREIGN KEY (author_id) REFERENCES users(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS files (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  space_id     INTEGER NOT NULL,
  uploader_id  INTEGER,
  filename     TEXT NOT NULL,
  original_name TEXT NOT NULL,
  mime         TEXT DEFAULT 'application/octet-stream',
  size         INTEGER NOT NULL DEFAULT 0,
  created_at   TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (space_id)   REFERENCES spaces(id) ON DELETE CASCADE,
  FOREIGN KEY (uploader_id) REFERENCES users(id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_doc_space  ON documents(space_id);
CREATE INDEX IF NOT EXISTS idx_member_user ON space_members(user_id);
CREATE INDEX IF NOT EXISTS idx_ver_doc    ON document_versions(doc_id);
CREATE INDEX IF NOT EXISTS idx_file_space ON files(space_id);
`);

// 兼容旧库：补充分享字段（新库 CREATE 已含，这里重复执行会被忽略）
try { db.exec('ALTER TABLE spaces ADD COLUMN share_token TEXT'); } catch { /* 已存在 */ }
try { db.exec('ALTER TABLE spaces ADD COLUMN is_public INTEGER NOT NULL DEFAULT 0'); } catch { /* 已存在 */ }

export default db;
