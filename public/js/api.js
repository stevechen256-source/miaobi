// 前端 API 封装：自动携带 JWT，统一错误处理
const TOKEN_KEY = 'miaobi_token';

export function getToken() { return localStorage.getItem(TOKEN_KEY); }
export function setToken(t) { localStorage.setItem(TOKEN_KEY, t); }
export function clearToken() { localStorage.removeItem(TOKEN_KEY); }

async function request(method, path, bodyOrFormData) {
  const token = getToken();
  const headers = {};
  if (token) headers['Authorization'] = `Bearer ${token}`;
  if (bodyOrFormData && !(bodyOrFormData instanceof FormData)) {
    headers['Content-Type'] = 'application/json';
  }
  const res = await fetch(path, {
    method,
    headers,
    body: bodyOrFormData instanceof FormData ? bodyOrFormData : (bodyOrFormData ? JSON.stringify(bodyOrFormData) : undefined),
  });
  let data = null;
  try { data = await res.json(); } catch { /* 可能无 body */ }
  if (!res.ok) {
    const err = new Error((data && data.error) || `请求失败 (${res.status})`);
    err.status = res.status;
    throw err;
  }
  return data;
}

export const api = {
  // 鉴权
  register: (u) => request('POST', '/api/auth/register', u),
  login: (u) => request('POST', '/api/auth/login', u),
  me: () => request('GET', '/api/auth/me'),
  // 空间
  listSpaces: () => request('GET', '/api/spaces'),
  createSpace: (b) => request('POST', '/api/spaces', b),
  getSpace: (id) => request('GET', `/api/spaces/${id}`),
  addMember: (id, b) => request('POST', `/api/spaces/${id}/members`, b),
  changeRole: (id, uid, role) => request('PUT', `/api/spaces/${id}/members/${uid}`, { role }),
  removeMember: (id, uid) => request('DELETE', `/api/spaces/${id}/members/${uid}`),
  deleteSpace: (id) => request('DELETE', `/api/spaces/${id}`),
  // 文件
  uploadFile: (sid, file) => {
    const formData = new FormData();
    formData.append('file', file);
    return request('POST', `/api/spaces/${sid}/files`, formData);
  },
  listFiles: (sid) => request('GET', `/api/spaces/${sid}/files`),
  deleteFile: (sid, fid) => request('DELETE', `/api/spaces/${sid}/files/${fid}`),
  // 分享
  setShare: (sid, enabled) => request('POST', `/api/spaces/${sid}/share`, { enabled }),
  getShare: (sid) => request('GET', `/api/spaces/${sid}/share`),
  // 文档
  listDocs: (sid, opts = {}) => request('GET', `/api/spaces/${sid}/documents${opts.limit ? `?limit=${opts.limit}&offset=${opts.offset || 0}` : ''}`),
  createDoc: (sid, b) => request('POST', `/api/spaces/${sid}/documents`, b),
  getDoc: (sid, did) => request('GET', `/api/spaces/${sid}/documents/${did}`),
  updateDoc: (sid, did, b) => request('PUT', `/api/spaces/${sid}/documents/${did}`, b),
  deleteDoc: (sid, did) => request('DELETE', `/api/spaces/${sid}/documents/${did}`),
  search: (q) => request('GET', `/api/search?q=${encodeURIComponent(q)}`),
  // 版本历史
  listVersions: (sid, did) => request('GET', `/api/spaces/${sid}/documents/${did}/versions`),
  getVersion: (sid, did, vid) => request('GET', `/api/spaces/${sid}/documents/${did}/versions/${vid}`),
  restoreVersion: (sid, did, vid) => request('POST', `/api/spaces/${sid}/documents/${did}/versions/${vid}/restore`),
  // 后台
  adminUsers: () => request('GET', '/api/admin/users'),
  adminBan: (id, banned) => request('PATCH', `/api/admin/users/${id}/ban`, { banned }),
  adminSpaces: () => request('GET', '/api/admin/spaces'),
  adminStats: () => request('GET', '/api/admin/stats'),
};
