import db from './db.js';
import { hashPassword } from './auth.js';
import { fileURLToPath } from 'node:url';

function ensureDefaultAdmin() {
  const count = db.prepare('SELECT COUNT(*) AS c FROM users').get().c;
  if (count === 0) {
    db.prepare(
      'INSERT INTO users (username, email, password_hash, role) VALUES (?, ?, ?, ?)'
    ).run('admin', 'admin@miaobi.dev', hashPassword('admin123'), 'admin');
  }
}

export function seed() {
  ensureDefaultAdmin();

  // 演示用户
  let demoId;
  const u = db.prepare('SELECT id FROM users WHERE username = ?').get('demo');
  if (!u) {
    const info = db
      .prepare('INSERT INTO users (username, email, password_hash, role) VALUES (?, ?, ?, ?)')
      .run('demo', 'demo@miaobi.dev', hashPassword('demo123'), 'user');
    demoId = info.lastInsertRowid;
  } else {
    demoId = u.id;
  }

  // 演示空间
  let sid;
  const sp = db.prepare('SELECT id FROM spaces WHERE name = ?').get('产品文档库');
  if (!sp) {
    const info = db
      .prepare('INSERT INTO spaces (name, description, owner_id) VALUES (?, ?, ?)')
      .run('产品文档库', '团队知识沉淀与协作', demoId);
    sid = info.lastInsertRowid;
    db.prepare('INSERT INTO space_members (space_id, user_id, role) VALUES (?, ?, ?)')
      .run(sid, demoId, 'owner');
  } else {
    sid = sp.id;
  }

  // 把 admin 拉进空间当只读观众，便于演示权限差异
  const adminRow = db.prepare('SELECT id FROM users WHERE username = ?').get('admin');
  if (adminRow) {
    const existing = db
      .prepare('SELECT role FROM space_members WHERE space_id = ? AND user_id = ?')
      .get(sid, adminRow.id);
    if (!existing) {
      db.prepare('INSERT INTO space_members (space_id, user_id, role) VALUES (?, ?, ?)')
        .run(sid, adminRow.id, 'viewer');
    }
  }

  // 演示文档
  const cnt = db.prepare('SELECT COUNT(*) AS c FROM documents WHERE space_id = ?').get(sid).c;
  if (cnt === 0) {
    db.prepare('INSERT INTO documents (space_id, title, content, author_id) VALUES (?, ?, ?, ?)')
      .run(sid, '欢迎使用妙笔', '# 欢迎\n这是 **妙笔** 团队知识库，支持 Markdown。', demoId);
    db.prepare('INSERT INTO documents (space_id, title, content, author_id) VALUES (?, ?, ?, ?)')
      .run(sid, 'API 接口规范', '## 接口约定\n- 所有接口返回 JSON\n- 鉴权走 `Bearer` 令牌', demoId);
  }

  console.log('种子数据就绪。');
  console.log('  管理员: admin / admin123');
  console.log('  演示用户: demo  / demo123');
}

const isMain = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1];
if (isMain) {
  seed();
}
