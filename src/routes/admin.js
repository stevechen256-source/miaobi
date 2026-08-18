import { Router } from 'express';
import db from '../db.js';
import { authenticate, requireSiteRole } from '../middleware.js';

export const router = Router();

router.use(authenticate, requireSiteRole('admin'));

// 用户列表
router.get('/users', (req, res) => {
  const users = db
    .prepare(
      'SELECT id, username, email, role, status, created_at FROM users ORDER BY id'
    )
    .all();
  return res.json({ users });
});

// 封禁 / 解封
router.patch('/users/:id/ban', (req, res) => {
  const id = Number(req.params.id);
  const { banned } = req.body || {};
  const target = db.prepare('SELECT id, role FROM users WHERE id = ?').get(id);
  if (!target) return res.status(404).json({ error: '用户不存在' });
  if (target.role === 'admin') {
    return res.status(400).json({ error: '不能封禁管理员' });
  }
  const status = banned ? 'banned' : 'active';
  db.prepare('UPDATE users SET status = ? WHERE id = ?').run(status, id);
  return res.json({ ok: true, id, status });
});

// 全部空间（含统计）
router.get('/spaces', (req, res) => {
  const spaces = db
    .prepare(
      `SELECT s.*, u.username AS owner_name,
              (SELECT COUNT(*) FROM space_members sm WHERE sm.space_id = s.id) AS member_count,
              (SELECT COUNT(*) FROM documents d WHERE d.space_id = s.id) AS doc_count
       FROM spaces s JOIN users u ON u.id = s.owner_id
       ORDER BY s.created_at DESC`
    )
    .all();
  return res.json({ spaces });
});

// 全站统计
router.get('/stats', (req, res) => {
  const stats = {
    users: db.prepare('SELECT COUNT(*) AS c FROM users').get().c,
    spaces: db.prepare('SELECT COUNT(*) AS c FROM spaces').get().c,
    documents: db.prepare('SELECT COUNT(*) AS c FROM documents').get().c,
    files: db.prepare('SELECT COUNT(*) AS c FROM files').get().c,
    versions: db.prepare('SELECT COUNT(*) AS c FROM document_versions').get().c,
    banned: db.prepare("SELECT COUNT(*) AS c FROM users WHERE status = 'banned'").get().c,
  };
  return res.json({ stats });
});

export default router;
