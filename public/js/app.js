import { api, getToken, setToken, clearToken } from './api.js';
import { escapeHtml, renderMarkdown } from './md.js';

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];

const authView = $('#auth-view');
const appView = $('#app-view');
const authForm = $('#auth-form');
const authError = $('#auth-error');
const authSubmit = $('#auth-submit');
const content = $('#content');
const spacesListEl = $('#spaces-list');
const meBadge = $('#me-badge');
const onlineBadge = document.createElement('span');
onlineBadge.id = 'online-badge';
onlineBadge.style.cssText = 'color:var(--muted);font-size:12px';
meBadge.parentNode.insertBefore(onlineBadge, meBadge.nextSibling);
const btnAdmin = $('#btn-admin');
const searchInput = $('#search-input');

const state = { user: null, spaceId: null, docId: null, mode: 'spaces' };
let authMode = 'login';
let ws = null;
let wsSpaceId = null;
let reconnectDelay = 1000;
let localTypingTimeout = null;

// ---------------- 工具 ----------------
function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.hidden = false;
  clearTimeout(toast._t);
  toast._t = setTimeout(() => { t.hidden = true; }, 2200);
}

function openModal(innerHtml) {
  const mask = document.createElement('div');
  mask.className = 'modal-mask';
  mask.innerHTML = `<div class="modal">${innerHtml}</div>`;
  document.body.appendChild(mask);
  mask.addEventListener('click', (e) => { if (e.target === mask) mask.remove(); });
  return {
    el: mask,
    close: () => mask.remove(),
  };
}

async function guard(fn) {
  try { return await fn(); }
  catch (e) {
    if (e.status === 401) { clearToken(); showAuth(); toast('登录已失效，请重新登录'); }
    else toast(e.message || '操作失败');
    return null;
  }
}

const ROLE_LABEL = { owner: '所有者', admin: '管理员', member: '成员', viewer: '只读' };

function connectWs(spaceId) {
  // 关闭旧连接（不同空间或强制重连）
  if (ws && ws.spaceId !== spaceId && ws.readyState === ws.OPEN) {
    ws.close();
    ws = null;
  }
  if (ws && ws.spaceId === spaceId && ws.readyState === ws.OPEN) {
    ws.send(JSON.stringify({ type: 'join' }));
    return;
  }

  const token = getToken();
  ws = new WebSocket(`ws://127.0.0.1:${location.port}/ws?token=${token}&spaceId=${spaceId}`);
  ws.spaceId = spaceId;

  ws.onopen = () => {
    ws.send(JSON.stringify({ type: 'join' }));
  };

  ws.onmessage = (event) => {
    const msg = JSON.parse(event.data);
    handleWsMessage(msg);
  };

  ws.onclose = () => {
    setTimeout(() => {
      reconnectDelay = Math.min(reconnectDelay * 2, 10000);
      connectWs(spaceId);
    }, 1000);
  };

  ws.onerror = (err) => console.error('WS error', err);
}

function markLocalTyping() {
  localTypingTimeout = Date.now();
}

function handleWsMessage(msg) {
  const { type } = msg;

  if (type === 'joined') {
    const users = msg.users.map(u => `${u.username}`).join('、');
    onlineBadge.textContent = `在线：${users || '--'}`;
  } else if (type === 'presence') {
    const users = msg.users.map(u => u.username).filter((u, i, arr) => arr.indexOf(u) === i);
    onlineBadge.textContent = `在线：${users.length > 0 ? users.join('、') : '--'}`;
  } else if (type === 'doc') {
    const { docId, content, title, by } = msg;
    if (docId !== state.docId) return;
    if (by.id === state.user.id) return; // 自己发的，忽略

    // 只有在用户 2 秒内无本地输入时应用远端内容
    if (localTypingTimeout && Date.now() - localTypingTimeout < 2000) {
      return; // 正在打字，忽略远端内容
    }

    const ta = $('#doc-content');
    if (ta && ta.value !== content) {
      ta.value = content;
      $('#doc-preview').innerHTML = renderMarkdown(content);
    }
  }
}

// 安全高亮：先转义再在已转义文本上包裹 <mark>，杜绝 XSS 与正则注入
function highlight(text, q) {
  const safe = escapeHtml(text || '');
  if (!q) return safe;
  const safeQ = escapeHtml(q);
  try {
    const re = new RegExp(safeQ.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi');
    return safe.replace(re, (m) => `<mark>${m}</mark>`);
  } catch {
    return safe;
  }
}

// ---------------- 鉴权视图 ----------------
$$('.tab').forEach((btn) => {
  btn.addEventListener('click', () => {
    $$('.tab').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    authMode = btn.dataset.tab;
    authError.hidden = true;
    // 注册态：填用户名 + 邮箱；登录态：只填登录名
    $('#field-username').hidden = authMode !== 'register';
    $('#field-email').hidden = authMode !== 'register';
    $('#field-login').hidden = authMode === 'register';
    authSubmit.textContent = authMode === 'register' ? '注 册' : '登 录';
  });
});

authForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  authError.hidden = true;
  const fd = new FormData(authForm);
  const payload = Object.fromEntries(fd.entries());
  const res = await guard(async () => {
    if (authMode === 'register') {
      if (!payload.username || !payload.email || !payload.password) throw new Error('请填写所有字段');
      return api.register(payload);
    }
    if (!payload.login || !payload.password) throw new Error('请填写登录名与密码');
    return api.login(payload);
  });
  if (!res) return;
  setToken(res.token);
  state.user = res.user;
  showApp();
});

$('#btn-logout').addEventListener('click', () => {
  clearToken();
  state.user = null; state.spaceId = null; state.docId = null;
  showAuth();
});

// ---------------- 深色模式 ----------------
const THEME_KEY = 'miaobi_theme';
function applyTheme(t) {
  if (t === 'dark') {
    document.documentElement.dataset.theme = 'dark';
    $('#btn-theme').textContent = '☀️';
  } else {
    delete document.documentElement.dataset.theme;
    $('#btn-theme').textContent = '🌙';
  }
}
applyTheme(localStorage.getItem(THEME_KEY) || 'light');
$('#btn-theme').addEventListener('click', () => {
  const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
  localStorage.setItem(THEME_KEY, next);
  applyTheme(next);
});

// ---------------- 应用骨架 ----------------
function showAuth() {
  authView.hidden = false;
  appView.hidden = true;
}
function showApp() {
  authView.hidden = true;
  appView.hidden = false;
  meBadge.textContent = `${state.user.username} · ${state.user.role === 'admin' ? '管理员' : '成员'}`;
  btnAdmin.hidden = state.user.role !== 'admin';
  loadSpaces();
  content.innerHTML = '<div class="placeholder">从左侧选择一个空间，或新建一个开始协作 ✨</div>';
}

async function loadSpaces() {
  const data = await guard(() => api.listSpaces());
  if (!data) return;
  state.spaces = data.spaces;
  spacesListEl.innerHTML = '';
  if (data.spaces.length === 0) {
    spacesListEl.innerHTML = '<li style="color:var(--muted);font-size:13px;cursor:default">还没有空间，点右上角 + 新建</li>';
    return;
  }
  data.spaces.forEach((sp) => {
    const li = document.createElement('li');
    if (sp.id === state.spaceId) li.classList.add('active');
    li.innerHTML = `<span class="sp-name">${escapeHtml(sp.name)}</span><span class="sp-role">${ROLE_LABEL[sp.my_role] || sp.my_role}</span>`;
    li.addEventListener('click', () => openSpace(sp.id));
    spacesListEl.appendChild(li);
  });
}

$('#btn-new-space').addEventListener('click', () => {
  const m = openModal(`
    <h3>新建空间</h3>
    <div class="field"><label>空间名称</label><input class="inline" id="ns-name" placeholder="例如：市场部知识库" /></div>
    <div class="field"><label>简介（可选）</label><input class="inline" id="ns-desc" placeholder="一句话说明用途" /></div>
    <div class="modal-actions"><button class="btn btn-ghost" id="ns-cancel">取消</button><button class="btn btn-primary" id="ns-ok">创建</button></div>
  `);
  $('#ns-cancel', m.el).addEventListener('click', m.close);
  $('#ns-ok', m.el).addEventListener('click', async () => {
    const name = $('#ns-name', m.el).value.trim();
    if (!name) return toast('请填写空间名称');
    const res = await guard(() => api.createSpace({ name, description: $('#ns-desc', m.el).value.trim() }));
    if (!res) return;
    m.close();
    await loadSpaces();
    openSpace(res.space.id);
    toast('空间已创建');
  });
});

// ---------------- 空间详情 ----------------
async function openSpace(id) {
  state.spaceId = id;
  state.docId = null;
  state.mode = 'space';
  $$('.spaces-list li').forEach((li) => li.classList.remove('active'));
  await loadSpaces();
  const data = await guard(() => api.getSpace(id));
  if (!data) return;
  state.role = data.role;
  renderSpace(data);
}

async function renderSpace(data) {
  const { space, role, members } = data;
  const canManage = (role === 'owner' || role === 'admin');
  const canWrite = (role === 'owner' || role === 'admin' || role === 'member');

  let html = `
    <div class="panel">
      <div class="spread">
        <h2>📁 ${escapeHtml(space.name)}</h2>
        ${role === 'owner' ? '<button class="btn btn-danger btn-sm" id="del-space">删除空间</button>' : ''}
      </div>
      <p style="color:var(--muted);margin:0">${escapeHtml(space.description || '暂无简介')} · 你的角色：<b>${ROLE_LABEL[role]}</b></p>
      ${canManage ? `
        <div style="margin-top:8px">
          <label style="font-size:12px;color:var(--muted)">公开分享</label>
          <input type="checkbox" id="share-switch" ${role === 'owner' ? 'checked' : ''} disabled style="margin-left:4px">
          <span style="color:var(--muted);font-size:12px; margin-left:4px" id="share-status">已关闭</span>
        </div>
      ` : ''}
    </div>
    <div class="panel">
      <div class="spread"><h3>成员（${members.length}）</h3>${canManage ? '<button class="btn btn-primary btn-sm" id="add-member">+ 添加成员</button>' : ''}</div>
      <ul class="list">
        ${members.map((m) => `
          <li data-uid="${m.id}">
            <span>${escapeHtml(m.username)} <span class="muted" style="color:var(--muted);font-size:12px">${escapeHtml(m.email)}</span> ${m.status === 'banned' ? '<span class="tag banned">已封禁</span>' : ''} <span class="tag ${m.role}">${ROLE_LABEL[m.role]}</span></span>
            ${canManage && m.role !== 'owner' ? `
              <span class="row">
                <select class="inline role-sel" data-uid="${m.id}">
                  <option value="admin" ${m.role === 'admin' ? 'selected' : ''}>管理员</option>
                  <option value="member" ${m.role === 'member' ? 'selected' : ''}>成员</option>
                  <option value="viewer" ${m.role === 'viewer' ? 'selected' : ''}>只读</option>
                </select>
                <button class="btn btn-sm btn-danger rm-member" data-uid="${m.id}">移除</button>
              </span>` : ''}
          </li>`).join('')}
      </ul>
    </div>
    <div class="panel">
      <div class="spread"><h3>文档</h3>${canWrite ? '<button class="btn btn-primary btn-sm" id="new-doc">+ 新建文档</button>' : ''}</div>
      <div id="doc-list"><p class="muted" style="color:var(--muted)">加载中…</p></div>
    </div>
    <div class="panel">
      <div class="spread"><h3>文件</h3><input type="file" id="file-upload" style="display:none"><button class="btn btn-primary btn-sm" style="margin-right:4px" id="upload-btn">上传</button></div>
      <div id="file-list"><p class="muted" style="color:var(--muted)">加载中…</p></div>
    </div>
  `;
  content.innerHTML = html;

  if (role === 'owner') {
    $('#del-space').addEventListener('click', async () => {
      if (!confirm(`确定删除空间「${space.name}」？该空间下所有文档将一并删除。`)) return;
      const res = await guard(() => api.deleteSpace(space.id));
      if (!res) return;
      state.spaceId = null;
      await loadSpaces();
      content.innerHTML = '<div class="placeholder">空间已删除</div>';
      toast('空间已删除');
    });
  }

  const addBtn = $('#add-member');
  if (addBtn) {
    addBtn.addEventListener('click', () => {
      const m = openModal(`
        <h3>添加成员到「${escapeHtml(space.name)}」</h3>
        <div class="field"><label>用户名</label><input class="inline" id="am-user" placeholder="目标用户用户名" /></div>
        <div class="field"><label>角色</label>
          <select class="inline" id="am-role">
            <option value="admin">管理员（可管理成员）</option>
            <option value="member" selected>成员（可编辑文档）</option>
            <option value="viewer">只读（仅查看）</option>
          </select>
        </div>
        <div class="modal-actions"><button class="btn btn-ghost" id="am-cancel">取消</button><button class="btn btn-primary" id="am-ok">添加</button></div>
      `);
      $('#am-cancel', m.el).addEventListener('click', m.close);
      $('#am-ok', m.el).addEventListener('click', async () => {
        const username = $('#am-user', m.el).value.trim();
        const role2 = $('#am-role', m.el).value;
        if (!username) return toast('请填写用户名');
        const res = await guard(() => api.addMember(space.id, { username, role: role2 }));
        if (!res) return;
        m.close();
        openSpace(space.id);
        toast('成员已添加');
      });
    });
  }

  const newDocBtn = $('#new-doc');
  if (newDocBtn) {
    newDocBtn.addEventListener('click', async () => {
      const res = await guard(() => api.createDoc(space.id, { title: '未命名文档', content: '' }));
      if (!res) return;
      openDoc(space.id, res.document.id, true);
    });
  }

  if (canManage) {
    $$('#content .role-sel').forEach((sel) => {
      sel.addEventListener('change', async () => {
        const uid = Number(sel.dataset.uid);
        const res = await guard(() => api.changeRole(space.id, uid, sel.value));
        if (!res) return;
        toast('角色已更新');
        openSpace(space.id);
      });
    });
    $$('#content .rm-member').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const uid = Number(btn.dataset.uid);
        if (!confirm('确定将该成员移出空间？')) return;
        const res = await guard(() => api.removeMember(space.id, uid));
        if (!res) return;
        toast('成员已移除');
        openSpace(space.id);
      });
    });
  }

  loadDocs(space.id);

  // 文件上传按钮
  $('#upload-btn').addEventListener('click', () => $('#file-upload').click());
  $('#file-upload').addEventListener('change', async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const res = await guard(() => api.uploadFile(space.id, file));
    if (!res) return;
    toast('文件上传成功');
    loadFiles(space.id);
    e.target.value = '';
  });

  // 公开分享开关
  const shareData = await guard(() => api.getShare(space.id));
  if (shareData) {
    updateShareUI(shareData.enabled, shareData.shareToken);
  }
  $('#share-switch').addEventListener('change', async (e) => {
    const enabled = e.target.checked;
    const res = await guard(() => api.setShare(space.id, enabled));
    if (!res) {
      e.target.checked = !e.target.checked; // revert
      return;
    }
    updateShareUI(res.enabled, res.shareToken);
  });
}

async function loadDocs(sid) {
  const data = await guard(() => api.listDocs(sid));
  const box = $('#doc-list');
  if (!data || !box) return;
  if (data.documents.length === 0) {
    box.innerHTML = '<p class="muted" style="color:var(--muted)">还没有文档，点「+ 新建文档」。</p>';
    return;
  }
  box.innerHTML = `<ul class="list">${data.documents.map((d) => `
    <li data-doc="${d.id}">
      <span>${escapeHtml(d.title)} <span class="muted" style="color:var(--muted);font-size:12px">· ${escapeHtml(d.author_name || '未知')}</span></span>
      <span class="tag">打开</span>
    </li>`).join('')}</ul>`;
  $$('#doc-list li').forEach((li) => {
    li.addEventListener('click', () => openDoc(sid, Number(li.dataset.doc)));
  });
}

async function loadFiles(sid) {
  const data = await guard(() => api.listFiles(sid));
  const box = $('#file-list');
  if (!data || !box) return;
  const role = state.role;
  if (data.files.length === 0) {
    box.innerHTML = '<p class="muted" style="color:var(--muted)">还没有文件。</p>';
    return;
  }
  box.innerHTML = `<ul class="list">${data.files.map((f) => `
    <li data-fid="${f.id}" style="display:flex;align-items:center;justify-content:space-between">
      <span>${escapeHtml(f.original_name)} <span class="muted" style="color:var(--muted);font-size:12px">· ${escapeHtml(f.uploader_name || '未知')} · ${f.size} 字节</span></span>
      <span>${role === 'owner' || role === 'admin' || f.uploader_id === state.user.id ? `<button class="btn btn-sm btn-danger">删除</button>` : ''}</span>
    </li>`).join('')}</ul>`;
  $$('#file-list li').forEach((li) => {
    li.addEventListener('click', () => {
      const fid = Number(li.dataset.fid);
    });
    const delBtn = li.querySelector('button');
    if (delBtn) {
      delBtn.addEventListener('click', async (e) => {
        e.stopPropagation();
        if (!confirm('确定删除该文件？')) return;
        const res = await guard(() => api.deleteFile(sid, Number(li.dataset.fid)));
        if (!res) return;
        toast('文件已删除');
        loadFiles(sid);
      });
    }
  });
}

function updateShareUI(enabled, shareToken) {
  const switchEl = $('#share-switch');
  const statusEl = $('#share-status');
  if (enabled && shareToken) {
    switchEl.checked = true;
    statusEl.textContent = `分享链接: <a href="/p/${shareToken}" target="_blank" style="color:var(--brand);text-decoration:underline">/p/${shareToken}</a>`;
  } else {
    switchEl.checked = false;
    statusEl.textContent = '已关闭';
  }
}

// ---------------- 文档编辑器 ----------------
async function openDoc(sid, did, isNew = false) {
  state.spaceId = sid;
  state.docId = did;
  state.mode = 'doc';
  const data = await guard(() => api.getDoc(sid, did));
  if (!data) return;
  const doc = data.document;
  const role = data.role;
  const canWrite = (role === 'owner' || role === 'admin' || role === 'member');
  content.innerHTML = `
    <div class="panel">
      <div class="spread">
        <input class="inline" id="doc-title" value="${escapeHtml(doc.title)}" ${canWrite ? '' : 'readonly'} style="font-size:16px;font-weight:600;min-width:260px" />
        <div class="row">
          ${canWrite ? '<button class="btn btn-primary btn-sm" id="doc-save">保存</button>' : ''}
          ${canWrite ? '<button class="btn btn-danger btn-sm" id="doc-del">删除</button>' : ''}
          <button class="btn btn-ghost btn-sm" id="doc-export">导出 .md</button>
          ${canWrite ? '<button class="btn btn-ghost btn-sm" id="doc-history">历史</button>' : ''}
          <button class="btn btn-ghost btn-sm" id="doc-back">返回</button>
        </div>
      </div>
    </div>
    <div class="panel">
      <div class="editor-grid">
        <textarea id="doc-content" placeholder="在此用 Markdown 写作…" ${canWrite ? '' : 'readonly'}>${escapeHtml(doc.content)}</textarea>
        <div class="preview" id="doc-preview">${renderMarkdown(doc.content)}</div>
      </div>
    </div>
    <div id="version-panel" class="panel" style="margin-top:12px;max-height:400px;overflow:auto;">
      <div class="spread">
        <h3>版本历史</h3>
        <div class="list" id="version-list"></div>
        <div style="margin-top:8px;text-align:right">
          <button class="btn btn-primary" id="btn-cancel-restore">取消</button>
        </div>
      </div>
    </div>
  `;
  let sendEditTimeout = null;
  const ta = $('#doc-content');
  ta.addEventListener('input', () => {
    clearTimeout(sendEditTimeout);
    markLocalTyping();
    sendEditTimeout = setTimeout(() => {
      const docId = state.docId;
      if (docId && ws?.readyState === ws.OPEN) {
        ws.send(JSON.stringify({
          type: 'edit',
          docId,
          content: ta.value,
          title: $('#doc-title').value.trim() || '未命名文档',
        }));
      }
    }, 800);
    $('#doc-preview').innerHTML = renderMarkdown(ta.value);
  });

  // WebSocket join 房间（已在 connectWs 中通过 send({type:'join'}) 完成）
// 保持连接存活；切换空间时重连
if (ws?.spaceId === state.spaceId && ws.readyState === ws.OPEN) {
  ws.send(JSON.stringify({ type: 'join' }));
} else {
  connectWs(state.spaceId);
}

$('#doc-back').addEventListener('click', () => {
  if (ws) {
    ws.onmessage = null;
    ws.onclose = null;
    ws.close();
    ws = null;
  }
  openSpace(sid);
});
  const expBtn = $('#doc-export');
  if (expBtn) expBtn.addEventListener('click', () => {
    const name = (doc.title || '未命名文档').replace(/[\\/:*?"<>|]/g, '_');
    const blob = new Blob([ta.value], { type: 'text/markdown;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `${name}.md`;
    a.click();
    URL.revokeObjectURL(a.href);
    toast('已导出 Markdown');
  });
  const saveBtn = $('#doc-save');
  if (saveBtn) saveBtn.addEventListener('click', async () => {
    const res = await guard(() => api.updateDoc(sid, did, {
      title: $('#doc-title').value.trim() || '未命名文档',
      content: ta.value,
    }));
    if (!res) return;
    toast('已保存');
    loadDocs(sid);
  });
  const historyBtn = $('#doc-history');
  const versionPanel = $('#version-panel');
  const versionList = $('#version-list');
  const cancelRestore = $('#btn-cancel-restore');
  let currentVersions = [];

  if (historyBtn) {
    historyBtn.addEventListener('click', async () => {
      const res = await guard(() => api.listVersions(sid, did));
      if (!res) return;
      currentVersions = res.versions;
      renderVersionList(currentVersions);
      versionPanel.hidden = false;
    });
  }

  function renderVersionList(versions) {
    const html = versions.map((v) => `
      <div class="list-item" style="padding:6px 12px;margin:4px 0;background:var(-- bg-subtle);border-radius:4px">
        <div style="font-weight:600;margin-right:12px">v${v.version}</div>
        <div style="font-size:12px;color:var(--muted)">${v.created_at}</div>
        <div style="font-size:12px;color:var(--muted)">作者：${v.author_name || '未知'}</div>
        <button class="btn btn-sm btn-danger float-right" data-vid="${v.id}">回滚</button>
      </div>
    `).join('');
    versionList.innerHTML = html || '<div style="color:var(--muted)">暂无版本</div>';
    $$('.list-item .float-right', versionPanel).forEach((btn) => {
      btn.addEventListener('click', () => {
        const vid = Number(btn.dataset.vid);
        if (!confirm('确定要回滚到该版本吗？')) return;
        restoreAndRefresh(vid);
      });
    });
    cancelRestore.addEventListener('click', () => {
      versionPanel.hidden = true;
    });
  }

  async function restoreAndRefresh(vid) {
    const res = await guard(() => api.restoreVersion(sid, did, vid));
    if (!res) return;
    versionPanel.hidden = true;
    toast('已回滚');
    loadDocs(sid);
    const vres = await guard(() => api.getDoc(sid, did));
    if (!vres) return;
    const vdoc = vres.document;
    const vrole = vres.role;
    const vcanWrite = (vrole === 'owner' || vrole === 'admin' || vrole === 'member');
    $('#doc-title').value = escapeHtml(vdoc.title);
    $('#doc-content').value = vdoc.content;
    $('#doc-preview').innerHTML = renderMarkdown(vdoc.content);
  }

  const delBtn = $('#doc-del');
  if (delBtn) delBtn.addEventListener('click', async () => {
    if (!confirm('确定删除该文档？')) return;
    const res = await guard(() => api.deleteDoc(sid, did));
    if (!res) return;
    openSpace(sid);
    toast('文档已删除');
  });
}

// ---------------- 搜索 ----------------
let searchTimer = null;
searchInput.addEventListener('input', () => {
  clearTimeout(searchTimer);
  const q = searchInput.value.trim();
  if (!q) { if (state.mode === 'search') { content.innerHTML = '<div class="placeholder">从左侧选择一个空间，或新建一个开始协作 ✨</div>'; state.mode = 'spaces'; } return; }
  searchTimer = setTimeout(() => doSearch(q), 300);
});

async function doSearch(q) {
  const data = await guard(() => api.search(q));
  if (!data) return;
  state.mode = 'search';
  if (data.results.length === 0) {
    content.innerHTML = `<div class="panel"><h2>🔍 搜索「${escapeHtml(q)}」</h2><p class="muted" style="color:var(--muted)">没有匹配的文档。</p></div>`;
    return;
  }
  content.innerHTML = `
    <div class="panel">
      <h2>🔍 搜索「${escapeHtml(q)}」· ${data.results.length} 条结果</h2>
      <ul class="list">${data.results.map((r) => `
        <li data-sid="${r.space_id}" data-did="${r.id}">
          <span>${highlight(r.title, q)} <span class="muted" style="color:var(--muted);font-size:12px">· 来自 ${highlight(r.space_name, q)}</span></span>
          <span class="tag">打开</span>
        </li>`).join('')}</ul>
    </div>`;
  $$('#content li').forEach((li) => li.addEventListener('click', () => openDoc(Number(li.dataset.sid), Number(li.dataset.did))));
}

// ---------------- 后台管理 ----------------
btnAdmin.addEventListener('click', renderAdmin);

async function renderAdmin() {
  state.mode = 'admin';
  const [stats, users, spaces] = await Promise.all([
    guard(() => api.adminStats()),
    guard(() => api.adminUsers()),
    guard(() => api.adminSpaces()),
  ]);
  if (!stats || !users || !spaces) return;
  content.innerHTML = `
    <div class="panel">
      <h2>🛠️ 后台管理</h2>
      <div class="stats">
        <div class="stat"><div class="num">${stats.stats.users}</div><div class="lbl">用户</div></div>
        <div class="stat"><div class="num">${stats.stats.spaces}</div><div class="lbl">空间</div></div>
        <div class="stat"><div class="num">${stats.stats.documents}</div><div class="lbl">文档</div></div>
        <div class="stat"><div class="num">${stats.stats.files || 0}</div><div class="lbl">文件</div></div>
        <div class="stat"><div class="num">${stats.stats.banned}</div><div class="lbl">已封禁</div></div>
      </div>
    </div>
    <div class="panel">
      <h3>用户管理</h3>
      <ul class="list" id="admin-users">${users.users.map((u) => `
        <li data-uid="${u.id}">
          <span>${escapeHtml(u.username)} <span class="muted" style="color:var(--muted);font-size:12px">${escapeHtml(u.email)}</span> ${u.role === 'admin' ? '<span class="tag admin">管理员</span>' : ''} ${u.status === 'banned' ? '<span class="tag banned">已封禁</span>' : ''}</span>
          ${u.role === 'admin' ? '<span class="tag">—</span>' : `<button class="btn btn-sm ${u.status === 'banned' ? 'btn-primary' : 'btn-danger'}" data-ban="${u.id}">${u.status === 'banned' ? '解封' : '封禁'}</button>`}
        </li>`).join('')}</ul>
    </div>
    <div class="panel">
      <h3>全部空间</h3>
      <ul class="list">${spaces.spaces.map((s) => `
        <li><span>${escapeHtml(s.name)} <span class="muted" style="color:var(--muted);font-size:12px">· 所有者 ${escapeHtml(s.owner_name)} · ${s.member_count} 成员 · ${s.doc_count} 文档</span></span></li>`).join('')}</ul>
    </div>
  `;
  $$('#admin-users [data-ban]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const uid = Number(btn.dataset.ban);
      const banned = btn.textContent.trim() === '封禁';
      const res = await guard(() => api.adminBan(uid, banned));
      if (!res) return;
      renderAdmin();
      toast(banned ? '已封禁' : '已解封');
    });
  });
}

// ---------------- 启动 ----------------
async function boot() {
  if (getToken()) {
    try {
      const { user } = await api.me();
      state.user = user;
      showApp();
      return;
    } catch {
      clearToken();
    }
  }
  showAuth();
}

boot();
