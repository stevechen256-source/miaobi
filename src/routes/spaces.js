import { Router } from 'express';
import db from '../db.js';
import { authenticate } from '../middleware.js';
import { spaceRole, canManageMembers, canDeleteSpace } from '../acl.js';

export const router = Router();

const VALID_ROLES = ['owner', 'admin', 'member', 'viewer'];

// 创建空间（创建者自动成为 owner）
router.post('/', authenticate, (req, res) => {
  const { name, description } = req.body || {};
  if (!name || !String(name).trim()) {
    return res.status(400).json({ error: '空间名称必填' });
  }
  const info = db
    .prepare('INSERT INTO spaces (name, description, owner_id) VALUES (?, ?, ?)')
    .run(name.trim(), description || '', req.user.sub);
  db.prepare(
    'INSERT INTO space_members (space_id, user_id, role) VALUES (?, ?, ?)'
  ).run(info.lastInsertRowid, req.user.sub, 'owner');
  const space = db.prepare('SELECT * FROM spaces WHERE id = ?').get(info.lastInsertRowid);
  return res.status(201).json({ space });
});

// 列出当前用户所属空间
router.get('/', authenticate, (req, res) => {
  const spaces = db
    .prepare(
      `SELECT s.*, sm.role AS my_role
       FROM spaces s JOIN space_members sm ON s.id = sm.space_id
       WHERE sm.user_id = ? ORDER BY s.created_at DESC`
    )
    .all(req.user.sub);
  return res.json({ spaces });
});

// 空间详情 + 成员
router.get('/:id', authenticate, (req, res) => {
  const spaceId = Number(req.params.id);
  const role = spaceRole(spaceId, req.user.sub);
  if (!role) return res.status(403).json({ error: '你不是该空间成员' });
  const space = db.prepare('SELECT * FROM spaces WHERE id = ?').get(spaceId);
  const members = db
    .prepare(
      `SELECT u.id, u.username, u.email, u.status, sm.role, sm.joined_at
       FROM space_members sm JOIN users u ON u.id = sm.user_id
       WHERE sm.space_id = ? ORDER BY sm.role`
    )
    .all(spaceId);
  return res.json({ space, role, members });
});

// 添加成员
router.post('/:id/members', authenticate, (req, res) => {
  const spaceId = Number(req.params.id);
  const role = spaceRole(spaceId, req.user.sub);
  if (!role) return res.status(403).json({ error: '你不是该空间成员' });
  if (!canManageMembers(role)) {
    return res.status(403).json({ error: '只有空间管理员可管理成员' });
  }
  const { username, role: newRole } = req.body || {};
  if (!username || !VALID_ROLES.includes(newRole)) {
    return res.status(400).json({ error: '需提供 username 与合法 role(owner/admin/member/viewer)' });
  }
  const target = db.prepare('SELECT id FROM users WHERE username = ?').get(username);
  if (!target) return res.status(404).json({ error: '目标用户不存在' });
  const existing = db
    .prepare('SELECT role FROM space_members WHERE space_id = ? AND user_id = ?')
    .get(spaceId, target.id);
  if (existing) return res.status(409).json({ error: '该用户已是成员' });
  db.prepare(
    'INSERT INTO space_members (space_id, user_id, role) VALUES (?, ?, ?)'
  ).run(spaceId, target.id, newRole);
  return res.status(201).json({ ok: true, userId: target.id, role: newRole });
});

// 移除成员
router.delete('/:id/members/:userId', authenticate, (req, res) => {
  const spaceId = Number(req.params.id);
  const userId = Number(req.params.userId);
  const role = spaceRole(spaceId, req.user.sub);
  if (!role) return res.status(403).json({ error: '你不是该空间成员' });
  if (!canManageMembers(role)) {
    return res.status(403).json({ error: '只有空间管理员可管理成员' });
  }
  const target = db
    .prepare('SELECT role FROM space_members WHERE space_id = ? AND user_id = ?')
    .get(spaceId, userId);
  if (!target) return res.status(404).json({ error: '成员不存在' });
  if (target.role === 'owner') {
    return res.status(400).json({ error: '不能移除空间所有者' });
  }
  db.prepare('DELETE FROM space_members WHERE space_id = ? AND user_id = ?').run(spaceId, userId);
  return res.json({ ok: true });
});

// 修改成员角色
router.put('/:id/members/:userId', authenticate, (req, res) => {
  const spaceId = Number(req.params.id);
  const userId = Number(req.params.userId);
  const role = spaceRole(spaceId, req.user.sub);
  if (!role) return res.status(403).json({ error: '你不是该空间成员' });
  if (!canManageMembers(role)) {
    return res.status(403).json({ error: '只有空间管理员可管理成员' });
  }
  const { role: newRole } = req.body || {};
  if (!VALID_ROLES.includes(newRole)) {
    return res.status(400).json({ error: '需提供合法 role(owner/admin/member/viewer)' });
  }
  const target = db
    .prepare('SELECT role FROM space_members WHERE space_id = ? AND user_id = ?')
    .get(spaceId, userId);
  if (!target) return res.status(404).json({ error: '成员不存在' });
  if (target.role === 'owner') {
    return res.status(400).json({ error: '不能修改空间所有者的角色' });
  }
  if (newRole === 'owner') {
    return res.status(400).json({ error: '不能将成员提升为空间所有者' });
  }
  db.prepare('UPDATE space_members SET role = ? WHERE space_id = ? AND user_id = ?')
    .run(newRole, spaceId, userId);
  return res.json({ ok: true, userId, role: newRole });
});

// 删除空间（仅 owner）
router.delete('/:id', authenticate, (req, res) => {
  const spaceId = Number(req.params.id);
  const role = spaceRole(spaceId, req.user.sub);
  if (!role) return res.status(403).json({ error: '你不是该空间成员' });
  if (!canDeleteSpace(role)) {
    return res.status(403).json({ error: '只有空间所有者可删除空间' });
  }
  db.prepare('DELETE FROM spaces WHERE id = ?').run(spaceId);
  return res.json({ ok: true });
});

export default router;
