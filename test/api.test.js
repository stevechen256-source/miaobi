import { test } from 'node:test';
import assert from 'node:assert/strict';

// 必须在 import 业务模块前设置，确保使用内存库 + 固定密钥
process.env.DB_PATH = ':memory:';
process.env.JWT_SECRET = 'test-secret-miaobi';

const app = (await import('../src/server.js')).default;
const db = (await import('../src/db.js')).default;
const { attachWs } = await import('../src/ws.js');
const { WebSocket } = await import('ws');
const { hashPassword } = await import('../src/auth.js');
const request = (await import('supertest')).default;

function reg(username, password = 'pass123', email) {
  return request(app).post('/api/auth/register').send({
    username,
    email: email || `${username}@example.com`,
    password,
  });
}
function login(login, password) {
  return request(app).post('/api/auth/login').send({ login, password });
}
function auth(token) { return { Authorization: `Bearer ${token}` }; }

// ---------------- 基础鉴权 ----------------
test('健康检查', async () => {
  const res = await request(app).get('/api/health');
  assert.equal(res.status, 200);
  assert.equal(res.body.ok, true);
});

test('注册返回令牌与用户', async () => {
  const res = await reg('alice');
  assert.equal(res.status, 201);
  assert.ok(res.body.token);
  assert.equal(res.body.user.username, 'alice');
  assert.equal(res.body.user.role, 'user');
});

test('注册返回的用户不含密码哈希', async () => {
  const res = await reg('nopw');
  assert.equal(res.status, 201);
  assert.equal(res.body.user.password_hash, undefined);
});

test('缺字段注册被拒 (400)', async () => {
  const res = await request(app).post('/api/auth/register').send({ username: 'x' });
  assert.equal(res.status, 400);
});

test('密码过短注册被拒 (400)', async () => {
  const res = await reg('shortpw', '123');
  assert.equal(res.status, 400);
});

test('重复注册被拒 (409)', async () => {
  await reg('bob');
  const res = await reg('bob');
  assert.equal(res.status, 409);
});

test('可用邮箱登录', async () => {
  await reg('carol', 'rightpw', 'carol.email@example.com');
  const res = await login('carol.email@example.com', 'rightpw');
  assert.equal(res.status, 200);
  assert.ok(res.body.token);
});

test('密码错误登录失败 (401)', async () => {
  await reg('dave', 'rightpw');
  const res = await login('dave', 'wrongpw');
  assert.equal(res.status, 401);
});

test('非法 JWT 访问受保护接口 (401)', async () => {
  const res = await request(app).get('/api/spaces').set(auth('not-a-real-token'));
  assert.equal(res.status, 401);
});

test('无令牌访问受保护接口 (401)', async () => {
  const res = await request(app).get('/api/spaces');
  assert.equal(res.status, 401);
});

test('me 接口返回当前用户', async () => {
  const a = await reg('meuser');
  const res = await request(app).get('/api/auth/me').set(auth(a.body.token));
  assert.equal(res.status, 200);
  assert.equal(res.body.user.username, 'meuser');
  assert.equal(res.body.user.password_hash, undefined);
});

// ---------------- 空间 / 文档 / 权限 ----------------
test('空间 / 文档 / 权限 完整链路', async () => {
  const a = await reg('owner1');
  const tokenA = a.body.token;

  const sp = await request(app).post('/api/spaces').set(auth(tokenA)).send({ name: '研发空间', description: 'x' });
  assert.equal(sp.status, 201);
  const spaceId = sp.body.space.id;

  const b = await reg('viewer1');
  const tokenB = b.body.token;
  const noMember = await request(app).get(`/api/spaces/${spaceId}`).set(auth(tokenB));
  assert.equal(noMember.status, 403);

  const add = await request(app).post(`/api/spaces/${spaceId}/members`).set(auth(tokenA))
    .send({ username: 'viewer1', role: 'viewer' });
  assert.equal(add.status, 201);

  const denied = await request(app).post(`/api/spaces/${spaceId}/documents`).set(auth(tokenB))
    .send({ title: '机密', content: 'haha' });
  assert.equal(denied.status, 403);

  const doc = await request(app).post(`/api/spaces/${spaceId}/documents`).set(auth(tokenA))
    .send({ title: '设计文档', content: '# 标题\n正文内容 hello' });
  assert.equal(doc.status, 201);
  const docId = doc.body.document.id;

  const read = await request(app).get(`/api/spaces/${spaceId}/documents/${docId}`).set(auth(tokenB));
  assert.equal(read.status, 200);
  assert.equal(read.body.document.title, '设计文档');
  // 单篇文档接口应回传调用者角色
  assert.equal(read.body.role, 'viewer');

  const search = await request(app).get(`/api/search?q=${encodeURIComponent('hello')}`).set(auth(tokenB));
  assert.equal(search.status, 200);
  assert.ok(search.body.results.length >= 1);

  const upd = await request(app).put(`/api/spaces/${spaceId}/documents/${docId}`).set(auth(tokenA))
    .send({ title: '设计文档v2', content: 'updated' });
  assert.equal(upd.status, 200);
  assert.equal(upd.body.document.title, '设计文档v2');

  const del = await request(app).delete(`/api/spaces/${spaceId}/documents/${docId}`).set(auth(tokenA));
  assert.equal(del.status, 200);
});

test('成员(member)可创建并编辑文档', async () => {
  const owner = await reg('mowner');
  const space = await request(app).post('/api/spaces').set(auth(owner.body.token)).send({ name: 'S' });
  const sid = space.body.space.id;
  const mem = await reg('mmember');
  await request(app).post(`/api/spaces/${sid}/members`).set(auth(owner.body.token))
    .send({ username: 'mmember', role: 'member' });
  const create = await request(app).post(`/api/spaces/${sid}/documents`).set(auth(mem.body.token))
    .send({ title: '成员文档', content: 'abc' });
  assert.equal(create.status, 201);
  const did = create.body.document.id;
  const upd = await request(app).put(`/api/spaces/${sid}/documents/${did}`).set(auth(mem.body.token))
    .send({ title: '成员文档改', content: 'xyz' });
  assert.equal(upd.status, 200);
  assert.equal(upd.body.document.title, '成员文档改');
});

test('只读(viewer)不能更新 / 删除文档 (403)', async () => {
  const owner = await reg('vowner');
  const space = await request(app).post('/api/spaces').set(auth(owner.body.token)).send({ name: 'S' });
  const sid = space.body.space.id;
  const doc = await request(app).post(`/api/spaces/${sid}/documents`).set(auth(owner.body.token))
    .send({ title: 'D', content: 'c' });
  const did = doc.body.document.id;
  const viewer = await reg('vonly');
  await request(app).post(`/api/spaces/${sid}/members`).set(auth(owner.body.token))
    .send({ username: 'vonly', role: 'viewer' });
  const upd = await request(app).put(`/api/spaces/${sid}/documents/${did}`).set(auth(viewer.body.token))
    .send({ title: 'x', content: 'y' });
  assert.equal(upd.status, 403);
  const del = await request(app).delete(`/api/spaces/${sid}/documents/${did}`).set(auth(viewer.body.token));
  assert.equal(del.status, 403);
});

test('文档标题为空更新被拒 (400)', async () => {
  const owner = await reg('emptyowner');
  const space = await request(app).post('/api/spaces').set(auth(owner.body.token)).send({ name: 'S' });
  const sid = space.body.space.id;
  const doc = await request(app).post(`/api/spaces/${sid}/documents`).set(auth(owner.body.token))
    .send({ title: 'D', content: 'c' });
  const did = doc.body.document.id;
  const upd = await request(app).put(`/api/spaces/${sid}/documents/${did}`).set(auth(owner.body.token))
    .send({ title: '   ', content: 'y' });
  assert.equal(upd.status, 400);
});

test('不存在的文档返回 404', async () => {
  const owner = await reg('nfowner');
  const space = await request(app).post('/api/spaces').set(auth(owner.body.token)).send({ name: 'S' });
  const sid = space.body.space.id;
  const res = await request(app).get(`/api/spaces/${sid}/documents/999999`).set(auth(owner.body.token));
  assert.equal(res.status, 404);
});

test('非空间成员不能添加成员 (403)', async () => {
  const owner = await reg('addowner');
  const space = await request(app).post('/api/spaces').set(auth(owner.body.token)).send({ name: 'S' });
  const sid = space.body.space.id;
  const outsider = await reg('outsider');
  const res = await request(app).post(`/api/spaces/${sid}/members`).set(auth(outsider.body.token))
    .send({ username: 'outsider', role: 'viewer' });
  assert.equal(res.status, 403);
});

test('非法角色添加成员被拒 (400)', async () => {
  const owner = await reg('badroleowner');
  const space = await request(app).post('/api/spaces').set(auth(owner.body.token)).send({ name: 'S' });
  const sid = space.body.space.id;
  await reg('targetuser');
  const res = await request(app).post(`/api/spaces/${sid}/members`).set(auth(owner.body.token))
    .send({ username: 'targetuser', role: 'king' });
  assert.equal(res.status, 400);
});

test('不能移除 / 删除空间所有者', async () => {
  const owner = await reg('rmowner');
  const space = await request(app).post('/api/spaces').set(auth(owner.body.token)).send({ name: 'S' });
  const sid = space.body.space.id;
  const admin = await reg('rmadmin');
  await request(app).post(`/api/spaces/${sid}/members`).set(auth(owner.body.token))
    .send({ username: 'rmadmin', role: 'admin' });
  const res = await request(app).delete(`/api/spaces/${sid}/members/${owner.body.user.id}`).set(auth(admin.body.token));
  assert.equal(res.status, 400);
});

test('删除空间级联删除其文档', async () => {
  const owner = await reg('cascadeowner');
  const space = await request(app).post('/api/spaces').set(auth(owner.body.token)).send({ name: 'S' });
  const sid = space.body.space.id;
  await request(app).post(`/api/spaces/${sid}/documents`).set(auth(owner.body.token))
    .send({ title: 'D1', content: 'c' });
  await request(app).post(`/api/spaces/${sid}/documents`).set(auth(owner.body.token))
    .send({ title: 'D2', content: 'c' });
  const del = await request(app).delete(`/api/spaces/${sid}`).set(auth(owner.body.token));
  assert.equal(del.status, 200);
  const cnt = db.prepare('SELECT COUNT(*) AS c FROM documents WHERE space_id = ?').get(sid).c;
  assert.equal(cnt, 0);
});

test('非所有者不能删除空间 (403)', async () => {
  const owner = await reg('delowner');
  const space = await request(app).post('/api/spaces').set(auth(owner.body.token)).send({ name: 'S' });
  const sid = space.body.space.id;
  const admin = await reg('deladmin');
  await request(app).post(`/api/spaces/${sid}/members`).set(auth(owner.body.token))
    .send({ username: 'deladmin', role: 'admin' });
  const res = await request(app).delete(`/api/spaces/${sid}`).set(auth(admin.body.token));
  assert.equal(res.status, 403);
});

test('版本历史基础功能', async () => {
  const owner = await reg('verowner');
  const space = await request(app).post('/api/spaces').set(auth(owner.body.token)).send({ name: 'V' });
  const sid = space.body.space.id;
  const mem = await reg('vermem');
  await request(app).post(`/api/spaces/${sid}/members`).set(auth(owner.body.token))
    .send({ username: 'vermem', role: 'member' });
  const viewer = await reg('verviewer');
  await request(app).post(`/api/spaces/${sid}/members`).set(auth(owner.body.token))
    .send({ username: 'verviewer', role: 'viewer' });
  const noreg = await reg('noreg');

  // ① 更新文档后 versions 列表 total=1 且内容为旧值
  const doc = await request(app).post(`/api/spaces/${sid}/documents`).set(auth(mem.body.token))
    .send({ title: '访谈记录', content: '初始内容v1' });
  const did = doc.body.document.id;
  const upd = await request(app).put(`/api/spaces/${sid}/documents/${did}`).set(auth(mem.body.token))
    .send({ title: '访谈记录v2', content: '更新后的内容v2' });
  assert.equal(upd.status, 200);
  const verList = await request(app).get(`/api/spaces/${sid}/documents/${did}/versions`).set(auth(mem.body.token));
  assert.equal(verList.status, 200);
  assert.equal(verList.body.total, 1);
  assert.equal(verList.body.versions[0].version, 1);
  // 更新前的title被存入，旧标题为 '访谈记录'
  assert.equal(verList.body.versions[0].title, '访谈记录');
  // 列表不应包含 content
  assert.equal(typeof verList.body.versions[0].content, 'undefined');

  // ② 连续更新两次，第二次的旧值进版本库，version 递增
  const upd2 = await request(app).put(`/api/spaces/${sid}/documents/${did}`).set(auth(mem.body.token))
    .send({ title: '访谈记录v3', content: '更新后的内容v3' });
  assert.equal(upd2.status, 200);
  const verList2 = await request(app).get(`/api/spaces/${sid}/documents/${did}/versions`).set(auth(mem.body.token));
  assert.equal(verList2.body.total, 2);
  assert.equal(verList2.body.versions[0].version, 2);
  assert.equal(verList2.body.versions[1].version, 1);

  // ③ restore 后文档内容变回旧版本，且版本数 +1
  const restore = await request(app).post(`/api/spaces/${sid}/documents/${did}/versions/1/restore`).set(auth(mem.body.token));
  assert.equal(restore.status, 200);
  const docAfter = await request(app).get(`/api/spaces/${sid}/documents/${did}`).set(auth(mem.body.token));
  // 回滚前的内容存为新版本，然后变回版本1的内容
  assert.equal(docAfter.body.document.content, '初始内容v1');
  // 版本数应该+1（保存时留了快照）
  const verList3 = await request(app).get(`/api/spaces/${sid}/documents/${did}/versions`).set(auth(mem.body.token));
  assert.equal(verList3.body.total, 3);

  // ④ viewer 访问 versions 接口可看列表但 restore 返回 403
  await request(app).post(`/api/spaces/${sid}/members`).set(auth(owner.body.token))
    .send({ username: 'verviewer', role: 'viewer' });
  const vlist = await request(app).get(`/api/spaces/${sid}/documents/${did}/versions`).set(auth(viewer.body.token));
  assert.equal(vlist.status, 200);
  assert.equal(vlist.body.total, 3);
  const vrestore = await request(app).post(`/api/spaces/${sid}/documents/${did}/versions/1/restore`).set(auth(viewer.body.token));
  assert.equal(vrestore.status, 403);

  // ⑤ 非成员 403
  const nore = await request(app).get(`/api/spaces/${sid}/documents/${did}/versions`).set(auth(noreg.body.token));
  assert.equal(nore.status, 403);
  const norge = await request(app).post(`/api/spaces/${sid}/documents/${did}/versions/1/restore`).set(auth(noreg.body.token));
  assert.equal(norge.status, 403);
});

// Continue from here...

test('搜索仅返回自己可访问空间的文档（隔离）', async () => {
  const a = await reg('searchA');
  const sa = await request(app).post('/api/spaces').set(auth(a.body.token)).send({ name: 'SA' });
  const saId = sa.body.space.id;
  await request(app).post(`/api/spaces/${saId}/documents`).set(auth(a.body.token))
    .send({ title: 'A的秘密', content: 'secret-A' });
  const b = await reg('searchB');
  const sb = await request(app).post('/api/spaces').set(auth(b.body.token)).send({ name: 'SB' });
  const sbId = sb.body.space.id;
  await request(app).post(`/api/spaces/${sbId}/documents`).set(auth(b.body.token))
    .send({ title: 'B的文档', content: 'secret-B' });
  const res = await request(app).get(`/api/search?q=${encodeURIComponent('secret')}`).set(auth(b.body.token));
  assert.equal(res.status, 200);
  const titles = res.body.results.map((r) => r.title);
  assert.ok(!titles.includes('A的秘密'));
  assert.ok(titles.includes('B的文档'));
});

// ---------------- 后台管理 ----------------
test('后台：统计 / 用户列表 / 封禁', async () => {
  db.prepare('INSERT INTO users (username, email, password_hash, role) VALUES (?, ?, ?, ?)')
    .run('root', 'root@example.com', hashPassword('root123'), 'admin');
  const admin = await login('root', 'root123');
  assert.equal(admin.status, 200);
  const tokenAdmin = admin.body.token;
  const h = auth(tokenAdmin);

  const stats = await request(app).get('/api/admin/stats').set(h);
  assert.equal(stats.status, 200);
  assert.ok(stats.body.stats.users >= 1);

  const users = await request(app).get('/api/admin/users').set(h);
  assert.equal(users.status, 200);

  const a = await reg('plainuser');
  const noAdmin = await request(app).get('/api/admin/stats').set(auth(a.body.token));
  assert.equal(noAdmin.status, 403);

  const ban = await request(app).patch(`/api/admin/users/${a.body.user.id}/ban`).set(h).send({ banned: true });
  assert.equal(ban.status, 200);
  assert.equal(ban.body.status, 'banned');

  const bannedLogin = await login('plainuser', 'pass123');
  assert.equal(bannedLogin.status, 403);
});

test('管理员账号不可被封禁 (400)', async () => {
  db.prepare('INSERT INTO users (username, email, password_hash, role) VALUES (?, ?, ?, ?)')
    .run('root2', 'root2@example.com', hashPassword('root123'), 'admin');
  const admin = await login('root2', 'root123');
  const h = auth(admin.body.token);
  const victim = await reg('willbeadmin');
  // 先把它升为管理员
  db.prepare("UPDATE users SET role = 'admin' WHERE id = ?").run(victim.body.user.id);
  const res = await request(app).patch(`/api/admin/users/${victim.body.user.id}/ban`).set(h).send({ banned: true });
  assert.equal(res.status, 400);
});

// ---------------- R 轮增强 ----------------
test('封禁用户的旧令牌立即失效 (403)', async () => {
  const a = await reg('banme');
  const token = a.body.token;
  db.prepare('INSERT INTO users (username, email, password_hash, role) VALUES (?, ?, ?, ?)')
    .run('root3', 'root3@example.com', hashPassword('root123'), 'admin');
  const admin = await login('root3', 'root123');
  const ban = await request(app).patch(`/api/admin/users/${a.body.user.id}/ban`).set(auth(admin.body.token)).send({ banned: true });
  assert.equal(ban.status, 200);
  const res = await request(app).get('/api/spaces').set(auth(token));
  assert.equal(res.status, 403);
});

test('可修改成员角色 (PUT)', async () => {
  const owner = await reg('chro');
  const space = await request(app).post('/api/spaces').set(auth(owner.body.token)).send({ name: 'S' });
  const sid = space.body.space.id;
  const mem = await reg('chmem');
  await request(app).post(`/api/spaces/${sid}/members`).set(auth(owner.body.token))
    .send({ username: 'chmem', role: 'viewer' });
  const res = await request(app).put(`/api/spaces/${sid}/members/${mem.body.user.id}`).set(auth(owner.body.token))
    .send({ role: 'member' });
  assert.equal(res.status, 200);
  assert.equal(res.body.role, 'member');
  // 角色已生效：原 viewer 现在可写文档
  const create = await request(app).post(`/api/spaces/${sid}/documents`).set(auth(mem.body.token))
    .send({ title: 'M', content: 'c' });
  assert.equal(create.status, 201);
});

test('不能将成员提升为所有者 / 不能改所有者角色 (400)', async () => {
  const owner = await reg('ownx');
  const space = await request(app).post('/api/spaces').set(auth(owner.body.token)).send({ name: 'S' });
  const sid = space.body.space.id;
  const mem = await reg('memx');
  await request(app).post(`/api/spaces/${sid}/members`).set(auth(owner.body.token))
    .send({ username: 'memx', role: 'member' });
  const promote = await request(app).put(`/api/spaces/${sid}/members/${mem.body.user.id}`).set(auth(owner.body.token))
    .send({ role: 'owner' });
  assert.equal(promote.status, 400);
  const changeOwner = await request(app).put(`/api/spaces/${sid}/members/${owner.body.user.id}`).set(auth(owner.body.token))
    .send({ role: 'member' });
  assert.equal(changeOwner.status, 400);
});

test('文档列表支持分页与 total', async () => {
  const owner = await reg('pageowner');
  const space = await request(app).post('/api/spaces').set(auth(owner.body.token)).send({ name: 'S' });
  const sid = space.body.space.id;
  for (let i = 0; i < 5; i++) {
    await request(app).post(`/api/spaces/${sid}/documents`).set(auth(owner.body.token))
      .send({ title: `Doc${i}`, content: 'c' });
  }
  const page = await request(app).get(`/api/spaces/${sid}/documents?limit=2&offset=1`).set(auth(owner.body.token));
  assert.equal(page.status, 200);
  assert.equal(page.body.total, 5);
  assert.equal(page.body.documents.length, 2);
  assert.equal(page.body.limit, 2);
  assert.equal(page.body.offset, 1);
});

test('未匹配 API 路由返回 JSON 404', async () => {
  const res = await request(app).get('/api/this/route/does/not/exist');
  assert.equal(res.status, 404);
  assert.equal(typeof res.body.error, 'string');
});

// ---------------- WebSocket 实时协作 ----------------
test('WS: 两成员连接同一空间后收到 presence', async () => {
  const { createServer } = await import('node:http');

  const wa = await reg('wsalice');
  const wb = await reg('wsbob');
  const aToken = wa.body.token;
  const bToken = wb.body.token;

  const sp = await request(app).post('/api/spaces').set(auth(aToken)).send({ name: '协作空间', description: 'x' });
  const spaceId = sp.body.space.id;
  await request(app).post(`/api/spaces/${spaceId}/members`).set(auth(aToken))
    .send({ username: 'wsbob', role: 'member' });

  const srv = createServer(app);
  attachWs(srv, db);
  await new Promise(r => srv.listen(0, r));
  const port = srv.address().port;

const wsA = new WebSocket('ws://127.0.0.1:' + port + '/ws?token=' + aToken + '&spaceId=' + spaceId);
  const wsB = new WebSocket('ws://127.0.0.1:' + port + '/ws?token=' + bToken + '&spaceId=' + spaceId);

  await new Promise((resolve) => {
    wsA.on('open', resolve);
    wsB.on('open', resolve);
  });

  const receivedA = [];
  const receivedB = [];

  wsA.on('message', (data) => receivedA.push(JSON.parse(data)));
  wsB.on('message', (data) => receivedB.push(JSON.parse(data)));

  // 等待 joined + presence 消息
  await new Promise(r => setTimeout(r, 200));

  const hasJoinedA = receivedA.some(m => m.type === 'joined');
  const hasJoinedB = receivedB.some(m => m.type === 'joined');
  const hasPresenceA = receivedA.some(m => m.type === 'presence');
  const hasPresenceB = receivedB.some(m => m.type === 'presence');

  assert.ok(hasJoinedA, 'A 应收到 joined');
  assert.ok(hasJoinedB, 'B 应收到 joined');
  assert.ok(hasPresenceA, 'A 应收到 presence');
  assert.ok(hasPresenceB, 'B 应收到 presence');

  // 验证 presence 中包含两个人
  const presenceA = receivedA.find(m => m.type === 'presence');
  const presenceB = receivedB.find(m => m.type === 'presence');
  assert.ok(presenceA, 'A 应有 presence 消息');
  assert.ok(presenceB, 'B 应有 presence 消息');
  assert.equal(presenceA.users.length, 2, 'presence 中应有 2 个人');
  assert.equal(presenceB.users.length, 2, 'presence 中应有 2 个人');

  wsA.close();
  wsB.close();
  srv.close();
});
test('WS: A 编辑文档，B 收到 doc 消息', async () => {
  const { createServer } = await import('node:http');

  const wa = await reg('wsdoc1');
  const wb = await reg('wsdoc2');
  const aToken = wa.body.token;
  const bToken = wb.body.token;

  const sp = await request(app).post('/api/spaces').set(auth(aToken)).send({ name: '编辑测试空间', description: 'x' });
  const spaceId = sp.body.space.id;
  await request(app).post(`/api/spaces/${spaceId}/members`).set(auth(aToken))
    .send({ username: 'wsdoc2', role: 'member' });

  const srv = createServer(app);
  attachWs(srv, db);
  await new Promise(r => srv.listen(0, r));
  const port = srv.address().port;

  const wsA = new WebSocket('ws://127.0.0.1:' + port + '/ws?token=' + aToken + '&spaceId=' + spaceId);
  const wsB = new WebSocket('ws://127.0.0.1:' + port + '/ws?token=' + bToken + '&spaceId=' + spaceId);

  await new Promise((resolve) => {
    wsA.on('open', resolve);
    wsB.on('open', resolve);
  });

  let docMsgToB = null;
  wsB.on('message', (data) => {
    const msg = JSON.parse(data);
    if (msg.type === 'doc') docMsgToB = msg;
  });

  // A 发送编辑
  wsA.send(JSON.stringify({ type: 'edit', docId: 1, content: '# 标题\n远程内容', title: '测试文档' }));

  await new Promise(r => setTimeout(r, 100));

  assert.ok(docMsgToB, 'B 应收到 doc 消息');
  assert.equal(docMsgToB.docId, 1, 'docId 应为 1');
  assert.equal(docMsgToB.content, '# 标题\n远程内容', 'content 应正确');
  assert.equal(docMsgToB.title, '测试文档', 'title 应正确');
  assert.ok(docMsgToB.by, '应有 by 字段');
  assert.equal(docMsgToB.by.username, 'wsdoc1', 'by.username 应为 wsdoc1');

  wsA.close();
  wsB.close();
  srv.close();
});
test('WS: 非成员 token 连接被关闭', async () => {
  const { createServer } = await import('node:http');

  const insider = await reg('wsinside');
  const outsider = await reg('wsoutside');
  const insideToken = insider.body.token;
  const outsideToken = outsider.body.token;

  // insider 创建空间
  const sp = await request(app).post('/api/spaces').set(auth(insideToken)).send({ name: '测试空间', description: 'x' });
  const spaceId = sp.body.space.id;
  // 显式添加 insider 为成员（确保存在）
  await request(app).post(`/api/spaces/${spaceId}/members`).set(auth(insideToken))
    .send({ username: 'wsinside', role: 'member' });

  const srv = createServer(app);
  attachWs(srv, db);
  await new Promise(r => srv.listen(0, r));
  const port = srv.address().port;

  const ws = new WebSocket('ws://127.0.0.1:' + port + '/ws?token=' + outsideToken + '&spaceId=' + spaceId);

  await new Promise(r => {
    ws.onclose = () => r();
    setTimeout(r, 5000); // 最多等待 5s
  });

  assert.equal(ws.readyState, ws.CLOSED, '连接应被关闭');

  srv.close();
});

// ---------------- 文件上传与下载 ----------------

test('上传文件', async () => {
  const a = await reg('up_owner1');
  const tokenA = a.body.token;

  const sp = await request(app).post('/api/spaces').set(auth(tokenA)).send({ name: '测试空间', description: 'x' });
  assert.equal(sp.status, 201);
  const spaceId = sp.body.space.id;

  const buf = Buffer.from('hello world');
  const up = await request(app).post(`/api/spaces/${spaceId}/files`).set(auth(tokenA)).attach('file', buf, 'a.txt');
  assert.ok(up.status >= 200, `期望 200/201，实际 ${up.status}`);
  const list = await request(app).get(`/api/spaces/${spaceId}/files`).set(auth(tokenA));
  assert.equal(list.status, 200);
  assert.ok(list.body.files.length >= 1);
  const f = list.body.files[list.body.files.length - 1];
  assert.equal(f.original_name, 'a.txt');
  assert.ok(f.download_url !== undefined);

  const dl = await request(app).get(`/api/files/${f.id}/download`).set(auth(tokenA));
  assert.equal(dl.status, 200);
  assert.ok(dl.text.includes('hello world'));
});

test('viewer 上传被拒 (403)', async () => {
  const owner = await reg('fileowner1');
  const ownerToken = owner.body.token;

  const sp = await request(app).post('/api/spaces').set(auth(ownerToken)).send({ name: 'S' });
  const spaceId = sp.body.space.id;

  const viewer = await reg('fileviewer1');
  const viewerToken = viewer.body.token;
  await request(app).post(`/api/spaces/${spaceId}/members`).set(auth(ownerToken)).send({ username: 'fileviewer1', role: 'viewer' });

  const buf = Buffer.from('x');
  const res = await request(app).post(`/api/spaces/${spaceId}/files`).set(auth(viewerToken)).attach('file', buf, 'x.txt');
  assert.equal(res.status, 403);
});

test('非成员上传被拒 (403)', async () => {
  const a = await reg('nonmem_owner');
  const tokenA = a.body.token;

  const sp = await request(app).post('/api/spaces').set(auth(tokenA)).send({ name: 'S' });
  const spaceId = sp.body.space.id;

  const b = await reg('nonmem_outsider');
  const tokenB = b.body.token;
  const buf = Buffer.from('x');
  const res = await request(app).post(`/api/spaces/${spaceId}/files`).set(auth(tokenB)).attach('file', buf, 'x.txt');
  assert.equal(res.status, 403);
});

test('DELETE 权限：非 owner/admin/上传者 403', async () => {
  const a = await reg('del_owner');
  const tokenA = a.body.token;

  const sp = await request(app).post('/api/spaces').set(auth(tokenA)).send({ name: 'S' });
  const spaceId = sp.body.space.id;
  const buf = Buffer.from('x');
  const up = await request(app).post(`/api/spaces/${spaceId}/files`).set(auth(tokenA)).attach('file', buf, 'x.txt');
  const fId = up.body.file.id;

  const b = await reg('del_admin');
  const tokenB = b.body.token;
  await request(app).post(`/api/spaces/${spaceId}/members`).set(auth(tokenA)).send({ username: 'del_admin', role: 'admin' });
  const resB = await request(app).delete(`/api/spaces/${spaceId}/files/${fId}`).set(auth(tokenB));
  assert.equal(resB.status, 200);

  const c = await reg('del_member');
  const tokenC = c.body.token;
  await request(app).post(`/api/spaces/${spaceId}/members`).set(auth(tokenA)).send({ username: 'del_member', role: 'member' });
  const up2 = await request(app).post(`/api/spaces/${spaceId}/files`).set(auth(tokenA)).attach('file', buf, 'y.txt');
  const fId2 = up2.body.file.id;
  const resC = await request(app).delete(`/api/spaces/${spaceId}/files/${fId2}`).set(auth(tokenC));
  assert.equal(resC.status, 403);
});

test('上传者自身可删除', async () => {
  const a = await reg('del_uploader');
  const tokenA = a.body.token;

  const sp = await request(app).post('/api/spaces').set(auth(tokenA)).send({ name: 'S' });
  const spaceId = sp.body.space.id;
  const buf = Buffer.from('x');
  const up = await request(app).post(`/api/spaces/${spaceId}/files`).set(auth(tokenA)).attach('file', buf, 'x.txt');
  const fId = up.body.file.id;
  const res = await request(app).delete(`/api/spaces/${spaceId}/files/${fId}`).set(auth(tokenA));
  assert.equal(res.status, 200);
});

// ---------------- 空间公开分享 ----------------

test('owner 开 share 返回 token', async () => {
  const a = await reg('shareowner');
  const tokenA = a.body.token;

  const sp = await request(app).post('/api/spaces').set(auth(tokenA)).send({ name: '分享测试', description: 'x' });
  const spaceId = sp.body.space.id;

  const res = await request(app).post(`/api/spaces/${spaceId}/share`).set(auth(tokenA)).send({ enabled: true });
  assert.equal(res.status, 200);
  assert.ok(res.body.share.shareToken);
  assert.ok(res.body.share.publicUrl);
  assert.equal(res.body.share.enabled, true);
});

test('无 token 访问 /api/public/:token/space 404', async () => {
  const res = await request(app).get('/api/public/invalid-token/space');
  assert.equal(res.status, 404);
});

test('用 token 访问返回文档列表', async () => {
  const a = await reg('sharepub_owner');
  const tokenA = a.body.token;

  const sp = await request(app).post('/api/spaces').set(auth(tokenA)).send({ name: '内容库', description: '测试' });
  const spaceId = sp.body.space.id;
  await request(app).post(`/api/spaces/${spaceId}/documents`).set(auth(tokenA)).send({ title: '公开文档', content: '# 测试' });

  const share = await request(app).post(`/api/spaces/${spaceId}/share`).set(auth(tokenA)).send({ enabled: true });
  assert.equal(share.status, 200);
  const shareToken = share.body.share.shareToken;
  assert.ok(shareToken);

  const res = await request(app).get(`/api/public/${shareToken}/space`);
  assert.equal(res.status, 200);
  assert.ok(res.body.name);
  assert.ok(Array.isArray(res.body.documents));
  assert.ok(Array.isArray(res.body.files));
  assert.ok(res.body.documents.length >= 1);
});

test('停用后 404', async () => {
  const a = await reg('shareowner2');
  const tokenA = a.body.token;

  const sp = await request(app).post('/api/spaces').set(auth(tokenA)).send({ name: '将关闭', description: 'x' });
  const spaceId = sp.body.space.id;
  await request(app).post(`/api/spaces/${spaceId}/share`).set(auth(tokenA)).send({ enabled: true });

  await request(app).post(`/api/spaces/${spaceId}/share`).set(auth(tokenA)).send({ enabled: false });

  const res = await request(app).get(`/api/public/${tokenA}/space`);
  assert.equal(res.status, 404);
});

test('超大文件（>10MB）被拒', async () => {
  const a = await reg('bigfile_owner');
  const tokenA = a.body.token;

  const sp = await request(app).post('/api/spaces').set(auth(tokenA)).send({ name: 'S' });
  const spaceId = sp.body.space.id;
  const bigBuf = Buffer.alloc(11 * 1024 * 1024 + 1);
  const res = await request(app).post(`/api/spaces/${spaceId}/files`).set(auth(tokenA)).attach('file', bigBuf, 'big.txt');
  assert.equal(res.status, 413, `期望 413，实际 ${res.status}`);
});
