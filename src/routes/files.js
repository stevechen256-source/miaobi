import { Router } from 'express';
import db from '../db.js';
import { authenticate } from '../middleware.js';
import { spaceRole } from '../acl.js';
import { UPLOAD_DIR } from '../config.js';
import path from 'node:path';
import { filenameSanitize } from '../lib/sanitize.js';
import { mkdirSync, unlinkSync } from 'node:fs';

export const router = Router();

mkdirSync(UPLOAD_DIR, { recursive: true });

function genFilename(originalName) {
  const safe = filenameSanitize(originalName);
  const timestamp = Date.now().toString(36);
  const random = Math.random().toString(36).substring(2, 8);
  const nameWithoutExt = safe.replace(/\.[^.*]+$/, '');
  const ext = safe.includes('.') ? safe.slice(safe.lastIndexOf('.')) : '';
  const safeExt = filenameSanitize(ext);
  const base = `${timestamp}-${random}`;
  return `${base}${safeExt ? safeExt : ''}`;
}

import multer from 'multer';
const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, UPLOAD_DIR);
  },
  filename: (req, file, cb) => {
    cb(null, genFilename(file.originalname));
  },
});
const upload = multer({ storage, limits: { fileSize: 10 * 1024 * 1024 } });

// POST /api/spaces/:sid/files - 上传文件
router.post(
  '/spaces/:sid/files',
  authenticate,
  upload.single('file'),
  async (req, res) => {
    const sid = Number(req.params.sid);
    const role = spaceRole(sid, req.user.sub);
    if (!role) return res.status(403).json({ error: '你不是该空间成员' });
    if (role === 'viewer') {
      return res.status(403).json({ error: '只有成员及以上角色可上传文件' });
    }
    if (!req.file) {
      return res.status(400).json({ error: '没有文件被上传' });
    }
    const fileRecord = db.prepare(
      'INSERT INTO files (space_id, uploader_id, filename, original_name, mime, size) VALUES (?, ?, ?, ?, ?, ?)'
    ).run(sid, req.user.sub, req.file.filename, req.file.originalname, req.file.mime, req.file.size);
    const row = db.prepare('SELECT * FROM files WHERE id = ?').get(fileRecord.lastInsertRowid);
    const uploader = db.prepare('SELECT username FROM users WHERE id = ?').get(row.uploader_id);
    return res.json({
      file: {
        id: row.id,
        original_name: row.original_name,
        mime: row.mime,
        size: row.size,
        created_at: row.created_at,
        download_url: `/api/files/${row.id}/download`,
      },
    });
  }
);

// GET /api/spaces/:sid/files - 列出文件
router.get('/spaces/:sid/files', authenticate, async (req, res) => {
  const sid = Number(req.params.sid);
  const role = spaceRole(sid, req.user.sub);
  if (!role) return res.status(403).json({ error: '你不是该空间成员' });
  const rows = db.prepare(
    `SELECT f.id, f.original_name, f.mime, f.size, f.created_at, u.username AS uploader_name
     FROM files f LEFT JOIN users u ON u.id = f.uploader_id
     WHERE f.space_id = ? ORDER BY f.created_at DESC`
  ).all(sid);
  const files = rows.map((r) => ({ ...r, download_url: `/api/files/${r.id}/download` }));
  return res.json({ files });
});

// GET /api/files/:id/download - 下载文件
router.get('/files/:id/download', authenticate, async (req, res) => {
  const fileId = Number(req.params.id);
  const file = db.prepare('SELECT * FROM files WHERE id = ?').get(fileId);
  if (!file) return res.status(404).json({ error: '文件不存在' });
  const role = spaceRole(file.space_id, req.user.sub);
  if (!role) return res.status(403).json({ error: '你不是该空间成员' });
  const filePath = path.join(UPLOAD_DIR, file.filename);
  return res.download(filePath, file.original_name, (err) => {
    if (err) {
      if (err.status === 404) res.status(404).json({ error: '文件不存在' });
      else res.status(500).json({ error: '下载失败' });
    }
  });
});

// DELETE /api/spaces/:sid/files/:id - 删除文件
router.delete('/spaces/:sid/files/:id', authenticate, async (req, res) => {
  const sid = Number(req.params.sid);
  const fid = Number(req.params.id);
  const file = db.prepare('SELECT * FROM files WHERE id = ?').get(fid);
  if (!file) return res.status(404).json({ error: '文件不存在' });
  const role = spaceRole(sid, req.user.sub);
  if (!role) return res.status(403).json({ error: '你不是该空间成员' });
  const isOwner = role === 'owner';
  const isAdmin = role === 'admin';
  const isUploader = file.uploader_id === req.user.sub;
  if (!isOwner && !isAdmin && !isUploader) {
    return res.status(403).json({ error: '仅文件所有者/管理员/上传者可删除' });
  }
  const fPath = path.join(UPLOAD_DIR, file.filename);
  try {
    unlinkSync(fPath);
  } catch {}
  db.prepare('DELETE FROM files WHERE id = ?').run(fid);
  return res.json({ ok: true });
});

export default router;