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

// 保存版本快照（在事务中：插入旧版本 → 删除超量旧版本）
function saveVersionSnapshot(db, docId, authorId, title, content) {
  const effectiveTitle = title !== undefined ? title : '未命名文档';
  const effectiveContent = content !== undefined ? content : '';
  const verRow = db
    .prepare('SELECT COALESCE(MAX(version),0) AS m FROM document_versions WHERE doc_id = ?')
    .get(docId);
  const newVersion = verRow.m + 1;
  db.prepare(
    'INSERT INTO document_versions (doc_id, version, title, content, author_id) VALUES (?, ?, ?, ?, ?)'
  ).run(docId, newVersion, effectiveTitle, effectiveContent, authorId);
  // 保留最新 50 个版本，删除最旧的
  const total = db.prepare('SELECT COUNT(*) AS n FROM document_versions WHERE doc_id = ?').get(docId).n;
  if (total > 50) {
    const toDelete = total - 50;
    db.prepare(
      'DELETE FROM document_versions WHERE id IN (SELECT id FROM document_versions WHERE doc_id = ? ORDER BY version ASC LIMIT ?)'
    ).run(docId, toDelete);
  }
}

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
  const tx = db.transaction(() => {
    saveVersionSnapshot(db, docId, req.user.sub, document.title, document.content);
    db.prepare(
      "UPDATE documents SET title = ?, content = ?, updated_at = datetime('now') WHERE id = ?"
    ).run(newTitle.trim(), newContent, docId);
  });
  tx();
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

// 版本列表：按 version DESC，不返回 content 全文
router.get('/spaces/:sid/documents/:docId/versions', authenticate, (req, res) => {
  const sid = Number(req.params.sid);
  const docId = Number(req.params.docId);
  const role = spaceRole(sid, req.user.sub);
  if (!role) return res.status(403).json({ error: '你不是该空间成员' });
  // viewer 可看列表与详情，non-member 403
  const memberRole = role; // 直接使用 role
  // 所有人员（含 viewer）可看版本列表
  const versions = db
    .prepare(
      'SELECT id, version, title, author_id, (SELECT username FROM users WHERE id = author_id) AS author_name, created_at FROM document_versions WHERE doc_id = ? ORDER BY version DESC'
    )
    .all(docId);
  return res.json({ versions, total: versions.length });
});

// 版本详情
router.get('/spaces/:sid/documents/:docId/versions/:vid', authenticate, (req, res) => {
  const sid = Number(req.params.sid);
  const docId = Number(req.params.docId);
  const vid = Number(req.params.vid);
  const role = spaceRole(sid, req.user.sub);
  if (!role) return res.status(403).json({ error: '你不是该空间成员' });
  const version = db
    .prepare(
      'SELECT id, version, title, content, author_id, (SELECT username FROM users WHERE id = author_id) AS author_name, created_at FROM document_versions WHERE id = ? AND doc_id = ?'
    )
    .get(vid, docId);
  if (!version) return res.status(404).json({ error: '版本不存在' });
  return res.json({ version });
});

// 回滚：把当前文档替换为该版本内容；回滚前也要先把当前内容存为新版本
router.post('/spaces/:sid/documents/:docId/versions/:vid/restore', authenticate, (req, res) => {
  const sid = Number(req.params.sid);
  const docId = Number(req.params.docId);
  const vid = Number(req.params.vid);
  const role = spaceRole(sid, req.user.sub);
  console.log('role=', role);
  if (!role) return res.status(403).json({ error: '你不是该空间成员' });
  if (!canWriteDoc(role)) return res.status(403).json({ error: '只读成员不能回滚' });
  // 获取目标版本
  const target = db
    .prepare('SELECT * FROM document_versions WHERE doc_id = ? AND version = ?')
    .get(docId, vid);
  if (!target) return res.status(404).json({ error: '版本不存在' });
  const tx = db.transaction(() => {
    // 回滚前：先把当前内容存为新版本
    saveVersionSnapshot(db, docId, req.user.sub);
    // 替换文档内容
    db.prepare(
      "UPDATE documents SET title = ?, content = ?, updated_at = datetime('now') WHERE id = ?"
    ).run(target.title, target.content, docId);
  });
  tx();
  const updated = db.prepare('SELECT * FROM documents WHERE id = ?').get(docId);
  return res.json({ document: updated });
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
