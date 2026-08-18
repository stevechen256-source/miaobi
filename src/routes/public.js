import { Router } from 'express';
import db from '../db.js';
import { UPLOAD_DIR } from '../config.js';
import path from 'node:path';

export const router = Router();

function escapeHtml(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

// 公开只读页面（仅 /p 挂载生效；/api/public 下的单段路径返回 404）
router.get('/:token', async (req, res) => {
  if (req.baseUrl !== '/p') return res.status(404).json({ error: '接口不存在' });
  const token = req.params.token;
  const space = db.prepare('SELECT * FROM spaces WHERE share_token = ? AND is_public = 1').get(token);
  if (!space) {
    return res
      .status(404)
      .type('html')
      .send('<html><head><meta charset="utf-8"><title>链接无效</title></head><body style="font-family:system-ui;padding:48px;text-align:center"><h2>分享链接无效或已失效</h2><p><a href="/" style="color:#4f46e5">返回妙笔 MiaoBi</a></p></body></html>');
  }
  const documents = db.prepare(
    'SELECT d.id, d.title, d.updated_at FROM documents d WHERE d.space_id = ? ORDER BY d.updated_at DESC'
  ).all(space.id);
  const files = db.prepare(
    'SELECT f.id, f.original_name, f.size FROM files f WHERE f.space_id = ?'
  ).all(space.id);

  const docsHtml = documents
    .map(
      (d) =>
        `<li><a href="javascript:void(0)" data-did="${d.id}">${escapeHtml(d.title)}</a><span class="t">${(d.updated_at || '').slice(0, 16).replace('T', ' ')}</span></li>`
    )
    .join('') || '<li class="empty">暂无文档</li>';
  const filesHtml = files
    .map(
      (f) =>
        `<li><a href="/api/public/${token}/files/${f.id}/download">${escapeHtml(f.original_name)}</a><span class="t">${f.size} 字节</span></li>`
    )
    .join('') || '<li class="empty">暂无文件</li>';

  res.type('html').send(`<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(space.name)} · 妙笔 MiaoBi 公开分享</title>
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body { font-family: system-ui, -apple-system, "PingFang SC", "Microsoft YaHei", sans-serif; background: #f5f6fa; color: #1f2937; padding: 40px 16px; }
  .wrap { max-width: 720px; margin: 0 auto; }
  h1 { font-size: 22px; margin-bottom: 6px; }
  .desc { color: #6b7280; font-size: 14px; margin-bottom: 24px; }
  .card { background: #fff; border-radius: 12px; padding: 20px 24px; margin-bottom: 20px; box-shadow: 0 1px 3px rgba(0,0,0,.06); }
  h2 { font-size: 15px; color: #4f46e5; margin-bottom: 12px; }
  ul { list-style: none; }
  li { display: flex; justify-content: space-between; align-items: center; padding: 10px 0; border-bottom: 1px solid #eef0f4; font-size: 14px; }
  li:last-child { border-bottom: none; }
  li.empty { color: #9ca3af; justify-content: center; }
  a { color: #111827; text-decoration: none; }
  a:hover { color: #4f46e5; }
  .t { color: #9ca3af; font-size: 12px; }
  .back { font-size: 13px; color: #6b7280; margin-top: 24px; display: block; }
  #doc-view { white-space: pre-wrap; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 13px; line-height: 1.7; margin-top: 12px; padding: 16px; background: #fafbfc; border-radius: 8px; display: none; }
</style>
</head>
<body>
<div class="wrap">
  <h1>📚 ${escapeHtml(space.name)}</h1>
  <p class="desc">${escapeHtml(space.description || '团队知识库公开分享')}</p>
  <div class="card">
    <h2>文档</h2>
    <ul id="docs">${docsHtml}</ul>
    <div id="doc-view"></div>
  </div>
  <div class="card">
    <h2>文件</h2>
    <ul>${filesHtml}</ul>
  </div>
  <a class="back" href="/">← 返回妙笔 MiaoBi</a>
</div>
<script>
document.querySelectorAll('#docs a').forEach((a) => {
  a.addEventListener('click', async () => {
    const view = document.getElementById('doc-view');
    view.style.display = 'block';
    view.textContent = '加载中…';
    try {
      const r = await fetch('/api/public/${token}/documents/' + a.dataset.did);
      if (!r.ok) throw new Error('load failed');
      const d = await r.json();
      view.textContent = d.content || '（空文档）';
    } catch (e) { view.textContent = '文档加载失败'; }
  });
});
</script>
</body>
</html>`);
});

router.get('/:token/space', async (req, res) => {
  const token = req.params.token;
  const space = db.prepare('SELECT * FROM spaces WHERE share_token = ? AND is_public = 1').get(token);
  if (!space) return res.status(404).json({ error: '分享链接无效或已失效' });

  const documents = db.prepare(
    `SELECT d.id, d.title, d.updated_at FROM documents d WHERE d.space_id = ? ORDER BY d.updated_at DESC`
  ).all(space.id);

  const files = db.prepare(
    `SELECT f.id, f.original_name, f.size FROM files f WHERE f.space_id = ?`
  ).all(space.id);

  return res.json({
    name: space.name,
    description: space.description,
    documents,
    files,
  });
});

router.get('/:token/documents/:did', async (req, res) => {
  const token = req.params.token;
  const did = Number(req.params.did);

  const space = db.prepare('SELECT * FROM spaces WHERE share_token = ? AND is_public = 1').get(token);
  if (!space) return res.status(404).json({ error: '分享链接无效或已失效' });

  const document = db.prepare(
    'SELECT id, title, content FROM documents WHERE id = ? AND space_id = ?'
  ).get(did, space.id);
  if (!document) return res.status(404).json({ error: '文档不存在' });

  return res.json({ title: document.title, content: document.content });
});

router.get('/:token/files/:fid/download', async (req, res) => {
  const token = req.params.token;
  const fid = Number(req.params.fid);

  const space = db.prepare('SELECT * FROM spaces WHERE share_token = ? AND is_public = 1').get(token);
  if (!space) return res.status(404).json({ error: '分享链接无效或已失效' });

  const file = db.prepare(
    'SELECT f.filename, f.original_name FROM files f WHERE f.id = ? AND f.space_id = ?'
  ).get(fid, space.id);
  if (!file) return res.status(404).json({ error: '文件不存在' });

  const filePath = path.join(UPLOAD_DIR, file.filename);
  return res.download(filePath, file.original_name, (err) => {
    if (err) {
      if (err.status === 404) res.status(404).json({ error: '文件不存在' });
      else res.status(500).json({ error: '下载失败' });
    }
  });
});