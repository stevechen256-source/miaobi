import { Router } from 'express';
import db from '../db.js';
import { hashPassword, verifyPassword, signToken, verifyToken } from '../auth.js';
import { authenticate } from '../middleware.js';

export const router = Router();

function publicUser(u) {
  const { password_hash, ...rest } = u;
  return rest;
}

// 注册
router.post('/register', (req, res) => {
  const { username, email, password } = req.body || {};
  if (!username || !email || !password) {
    return res.status(400).json({ error: '用户名、邮箱、密码均为必填' });
  }
  if (String(password).length < 6) {
    return res.status(400).json({ error: '密码至少 6 位' });
  }
  const exists = db
    .prepare('SELECT id FROM users WHERE username = ? OR email = ?')
    .get(username, email);
  if (exists) {
    return res.status(409).json({ error: '用户名或邮箱已被占用' });
  }
  const info = db
    .prepare(
      'INSERT INTO users (username, email, password_hash, role) VALUES (?, ?, ?, ?)'
    )
    .run(username, email, hashPassword(password), 'user');
  const user = {
    id: info.lastInsertRowid,
    username,
    email,
    role: 'user',
    status: 'active',
  };
  return res.status(201).json({ token: signToken(user), user });
});

// 登录
router.post('/login', (req, res) => {
  const { login, password } = req.body || {};
  if (!login || !password) {
    return res.status(400).json({ error: '登录名与密码均为必填' });
  }
  const user = db
    .prepare('SELECT * FROM users WHERE username = ? OR email = ?')
    .get(login, login);
  if (!user) {
    return res.status(401).json({ error: '账号不存在' });
  }
  if (user.status === 'banned') {
    return res.status(403).json({ error: '该账号已被封禁' });
  }
  if (!verifyPassword(password, user.password_hash)) {
    return res.status(401).json({ error: '密码错误' });
  }
  return res.json({ token: signToken(publicUser(user)), user: publicUser(user) });
});

// 当前用户
router.get('/me', authenticate, (req, res) => {
  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.sub);
  if (!user) return res.status(401).json({ error: '用户不存在' });
  if (user.status === 'banned') return res.status(403).json({ error: '账号已封禁' });
  return res.json({ user: publicUser(user) });
});

// 兼容：token 校验（供前端启动时静默续期判断）
router.post('/verify', (req, res) => {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    return res.status(401).json({ error: '未提供令牌' });
  }
  try {
    const p = verifyToken(header.slice(7));
    const user = db.prepare('SELECT * FROM users WHERE id = ?').get(p.sub);
    if (!user) return res.status(401).json({ error: '用户不存在' });
    if (user.status === 'banned') return res.status(403).json({ error: '账号已封禁' });
    return res.json({ ok: true, user: publicUser(user) });
  } catch {
    return res.status(401).json({ error: '令牌无效' });
  }
});

export default router;
