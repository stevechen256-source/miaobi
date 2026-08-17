import { verifyToken } from './auth.js';
import db from './db.js';

export function authenticate(req, res, next) {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    return res.status(401).json({ error: '未提供认证令牌' });
  }
  let payload;
  try {
    payload = verifyToken(header.slice(7));
  } catch {
    return res.status(401).json({ error: '令牌无效或已过期' });
  }
  // 以数据库当前状态为准：封禁用户的任何令牌立即失效
  const user = db.prepare('SELECT id, status, role FROM users WHERE id = ?').get(payload.sub);
  if (!user) return res.status(401).json({ error: '用户不存在' });
  if (user.status === 'banned') return res.status(403).json({ error: '账号已被封禁' });
  req.user = { sub: payload.sub, username: payload.username, role: user.role };
  return next();
}

export function requireSiteRole(...roles) {
  return (req, res, next) => {
    if (!req.user) return res.status(401).json({ error: '未认证' });
    if (!roles.includes(req.user.role)) {
      return res.status(403).json({ error: '需要管理员权限' });
    }
    return next();
  };
}
