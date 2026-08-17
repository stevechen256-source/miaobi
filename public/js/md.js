// 极简、安全（先转义）的 Markdown 渲染器，覆盖常用子集
export function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[c]));
}

export function renderMarkdown(md) {
  if (!md) return '<p class="muted">（空文档）</p>';
  let h = escapeHtml(md);

  // 代码块 ```...```
  h = h.replace(/```([\s\S]*?)```/g, (_, code) => `<pre><code>${code}</code></pre>`);
  // 行内代码 `...`
  h = h.replace(/`([^`]+)`/g, '<code>$1</code>');

  // 标题
  h = h.replace(/^### (.*)$/gm, '<h3>$1</h3>')
       .replace(/^## (.*)$/gm, '<h2>$1</h2>')
       .replace(/^# (.*)$/gm, '<h1>$1</h1>');

  // 粗体 / 斜体
  h = h.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
       .replace(/\*([^*]+)\*/g, '<em>$1</em>');

  // 链接（仅 http/https）
  h = h.replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g,
    (_, t, u) => `<a href="${u}" target="_blank" rel="noopener">${t}</a>`);

  // 无序列表
  h = h.replace(/(?:^|\n)((?:(?:\s*)[-•] .*(?:\n|$))+)/g, (m) => {
    const items = m.trim().split('\n')
      .map((l) => l.replace(/^\s*[-•] /, '').trim())
      .filter(Boolean)
      .map((l) => `<li>${l}</li>`)
      .join('');
    return `\n<ul>${items}</ul>`;
  });

  // 段落与换行
  h = h.split(/\n{2,}/).map((block) => {
    if (/^\s*<(ul|pre|h[123])/.test(block)) return block;
    return `<p>${block.replace(/\n/g, '<br>')}</p>`;
  }).join('\n');

  return h;
}
