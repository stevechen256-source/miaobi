import { Router } from 'express';
import db from '../db.js';
import { authenticate } from '../middleware.js';
import { spaceRole, canWriteDoc } from '../acl.js';

export const router = Router();

// 列出空间内文档（支持分页 ?limit=&offset=）
router.get('/spaces/:sid/documents', authenticate, (req, res) => {
  const sid = Number(req.params.sid);
  const role = spaceRole(sid, req.user.sub);
  if (!role) return res.status(403).json({ error: '你不是该空间成员' });
  const limit = Math.min(Math.max(Number(req.query.limit) || 50, 1), 200);
  const offset = Math.max(Number(req.query.offset) || 0, 0);
  const total = db.prepare('SELECT COUNT(*) AS n FROM documents WHERE space_id = ?').get(sid).n;
  const documents = db
    .prepare(
      `SELECT d.id, d.title, d.author_id, d.created_at, d.updated_at,
              u.username AS author_name
       FROM documents d LEFT JOIN users u ON u.id = d.author_id
       WHERE d.space_id = ? ORDER BY d.updated_at DESC LIMIT ? OFFSET ?`
    )
    .all(sid, limit, offset);
  return res.json({ documents, total, limit, offset });
});

// 创建文档
router.post('/spaces/:sid/documents', authenticate, (req, res) => {
  const sid = Number(req.params.sid);
  const role = spaceRole(sid, req.user.sub);
  if (!role) return res.status(403).json({ error: '你不是该空间成员' });
  if (!canWriteDoc(role)) return res.status(403).json({ error: '只读成员不能创建文档' });
  const { title, content } = req.body || {};
  if (!title || !String(title).trim()) {
    return res.status(400).json({ error: '文档标题必填' });
  }
  const info = db
    .prepare(
      'INSERT INTO documents (space_id, title, content, author_id) VALUES (?, ?, ?, ?)'
    )
    .run(sid, title.trim(), content || '', req.user.sub);
  const document = db.prepare('SELECT * FROM documents WHERE id = ?').get(info.lastInsertRowid);
  return res.status(201).json({ document });
});

// 获取单篇文档
router.get('/spaces/:sid/documents/:docId', authenticate, (req, res) => {
  const sid = Number(req.params.sid);
  const docId = Number(req.params.docId);
  const role = spaceRole(sid, req.user.sub);
  if (!role) return res.status(403).json({ error: '你不是该空间成员' });
  const document = db
    .prepare('SELECT * FROM documents WHERE id = ? AND space_id = ?')
    .get(docId, sid);
  if (!document) return res.status(404).json({ error: '文档不存在' });
  return res.json({ document, role });
});

// 更新文档
router.put('/spaces/:sid/documents/:docId', authenticate, (req, res) => {
  const sid = Number(req.params.sid);
  const docId = Number(req.params.docId);
  const role = spaceRole(sid, req.user.sub);
  if (!role) return res.status(403).json({ error: '你不是该空间成员' });
  if (!canWriteDoc(role)) return res.status(403).json({ error: '只读成员不能编辑文档' });
  const document = db
    .prepare('SELECT * FROM documents WHERE id = ? AND space_id = ?')
    .get(docId, sid);
  if (!document) return res.status(404).json({ error: '文档不存在' });
  const { title, content } = req.body || {};
  const newTitle = title !== undefined ? title : document.title;
  const newContent = content !== undefined ? content : document.content;
  if (!newTitle || !String(newTitle).trim()) {
    return res.status(400).json({ error: '文档标题不能为空' });
  }
  db.prepare(
    "UPDATE documents SET title = ?, content = ?, updated_at = datetime('now') WHERE id = ?"
  ).run(newTitle.trim(), newContent, docId);
  const updated = db.prepare('SELECT * FROM documents WHERE id = ?').get(docId);
  return res.json({ document: updated });
});

// 删除文档
router.delete('/spaces/:sid/documents/:docId', authenticate, (req, res) => {
  const sid = Number(req.params.sid);
  const docId = Number(req.params.docId);
  const role = spaceRole(sid, req.user.sub);
  if (!role) return res.status(403).json({ error: '你不是该空间成员' });
  if (!canWriteDoc(role)) return res.status(403).json({ error: '只读成员不能删除文档' });
  const document = db
    .prepare('SELECT * FROM documents WHERE id = ? AND space_id = ?')
    .get(docId, sid);
  if (!document) return res.status(404).json({ error: '文档不存在' });
  db.prepare('DELETE FROM documents WHERE id = ?').run(docId);
  return res.json({ ok: true });
});

// 全文搜索（仅搜索自己可访问的空间）
router.get('/search', authenticate, (req, res) => {
  const q = String(req.query.q || '').trim();
  if (!q) return res.status(400).json({ error: '缺少查询参数 q' });
  const like = `%${q}%`;
  const results = db
    .prepare(
      `SELECT d.id, d.title, d.space_id, s.name AS space_name, d.updated_at
       FROM documents d
       JOIN spaces s ON s.id = d.space_id
       JOIN space_members sm ON sm.space_id = d.space_id
       WHERE sm.user_id = ? AND (d.title LIKE ? OR d.content LIKE ?)
       ORDER BY d.updated_at DESC LIMIT 50`
    )
    .all(req.user.sub, like, like);
  return res.json({ results });
});

export default router;
