import { verifyToken } from './auth.js';

export function authenticate(req, res, next) {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    return res.status(401).json({ error: '未提供认证令牌' });
  }
  try {
    req.user = verifyToken(header.slice(7));
    return next();
  } catch {
    return res.status(401).json({ error: '令牌无效或已过期' });
  }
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
