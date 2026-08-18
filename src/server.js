import express from 'express';
import { fileURLToPath } from 'node:url';
import { createServer } from 'node:http';
import { PORT, PUBLIC_DIR } from './config.js';
import db from './db.js';
import { hashPassword } from './auth.js';
import { attachWs } from './ws.js';
import { router as authRouter } from './routes/auth.js';
import { router as spacesRouter } from './routes/spaces.js';
import { router as documentsRouter } from './routes/documents.js';
import { router as adminRouter } from './routes/admin.js';
import { router as filesRouter } from './routes/files.js';
import { router as publicRouter } from './routes/public.js';

const app = express();

app.use(express.json({ limit: '2mb' }));

app.use('/api/auth', authRouter);
app.use('/api/spaces', spacesRouter);
app.use('/api', documentsRouter);
app.use('/api/admin', adminRouter);
app.use('/api', filesRouter);

app.use('/api/public', publicRouter);
app.use('/p', publicRouter);

app.get('/api/health', (req, res) => res.json({ ok: true, time: new Date().toISOString() }));

// 未匹配的 /api 路由统一返回 JSON 404（避免裸 HTML 默认页）
app.use('/api', (req, res) => res.status(404).json({ error: '接口不存在' }));

// 静态前端
app.use(express.static(PUBLIC_DIR));
// SPA 兜底：非 /api 请求一律返回 index.html
app.get(/^\/(?!api).*/, (req, res) => res.sendFile(PUBLIC_DIR + '/index.html'));

// 兜底错误处理（含 multer 文件大小限制 → 413）
app.use((err, req, res, _next) => {
  if (err && err.code === 'LIMIT_FILE_SIZE') {
    return res.status(413).json({ error: '文件超过大小限制（10MB）' });
  }
  console.error('[server error]', err);
  res.status(500).json({ error: '服务器内部错误' });
});

// 首次启动若库内无用户，自动创建默认管理员
function ensureDefaultAdmin() {
  const count = db.prepare('SELECT COUNT(*) AS c FROM users').get().c;
  if (count === 0) {
    db.prepare(
      'INSERT INTO users (username, email, password_hash, role) VALUES (?, ?, ?, ?)'
    ).run('admin', 'admin@miaobi.dev', hashPassword('admin123'), 'admin');
    console.log('[seed] 已创建默认管理员账号 -> 用户名: admin  密码: admin123');
  }
}

const isMain = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1];

if (isMain) {
  ensureDefaultAdmin();
  const httpServer = createServer(app);
  attachWs(httpServer, db);
  httpServer.listen(PORT, () => {
    console.log(`妙笔 MiaoBi 运行中  ->  http://localhost:${PORT}`);
  });
}

export default app;
