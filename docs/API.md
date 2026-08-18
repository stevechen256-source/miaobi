# 妙笔 MiaoBi — API 参考

所有接口（除特别标注「公开」外）均需请求头 `Authorization: Bearer <token>`。
登录/注册返回 `{ token }`，有效期 7 天。

错误统一为 JSON：`{ "error": "描述" }`。
鉴权失败 `401`；无权限 `403`；不存在 `404`；参数非法 `400`；文件超限 `413`。

---

## 1. 认证

### POST `/api/auth/register`
注册并直接返回 token。`username` 3-20 位，`password` ≥6 位，`email` 格式校验，三者均不可重复。

```json
{ "username": "alice", "email": "alice@x.com", "password": "secret1" }
```
→ `200 { "token": "...", "user": { "id": 1, "username": "alice", "email": "alice@x.com", "role": "user" } }`

### POST `/api/auth/login`
`login` 可用用户名或邮箱。

```json
{ "login": "alice", "password": "secret1" }
```
→ `200 { "token": "...", "user": { ... } }`

### GET `/api/auth/me`
→ `200 { "user": { "id": 1, "username": "alice", "role": "user", "status": "active", "created_at": "..." } }`

---

## 2. 空间

### POST `/api/spaces`
创建空间，创建者自动成为 `owner`。

```json
{ "name": "产品文档库", "description": "可选" }
```
→ `201 { "space": { "id": 1, "name": "产品文档库", "description": "", "owner_id": 1, "created_at": "..." } }`

### GET `/api/spaces`
→ `200 { "spaces": [ { "id", "name", "description", "role": "owner" } ] }`（`role` 为当前用户在该空间的角色）

### GET `/api/spaces/:id`
→ `200 { "space": { ... }, "role": "owner", "members": [ { "id", "username", "email", "role", "status", "joined_at" } ] }`

### POST `/api/spaces/:id/members`（owner/admin）
```json
{ "username": "bob", "role": "member" }
```
角色枚举：`owner` / `admin` / `member` / `viewer`。非 owner 不能添加 owner。
→ `201 { "ok": true }`

### PUT `/api/spaces/:id/members/:uid`（owner/admin）
```json
{ "role": "admin" }
```
禁止修改/提升 `owner` 本人。
→ `200 { "ok": true }`

### DELETE `/api/spaces/:id/members/:uid`（owner/admin）
→ `200 { "ok": true }`

### DELETE `/api/spaces/:id`（owner）
级联删除空间下所有文档/成员/文件记录。
→ `200 { "ok": true }`

---

## 3. 文档

### GET `/api/spaces/:sid/documents`
支持分页：`?limit=20&offset=40`，默认 `limit=50, offset=0`。
→ `200 { "documents": [ { "id", "title", "author_id", "author_name", "created_at", "updated_at" } ], "total": 12, "limit": 50, "offset": 0 }`

### POST `/api/spaces/:sid/documents`（非 viewer）
```json
{ "title": "需求文档", "content": "# 标题\n正文…" }
```
→ `201 { "document": { "id", "title", "content", "space_id", "author_id", "created_at", "updated_at" } }`

### GET `/api/spaces/:sid/documents/:docId`
→ `200 { "document": { ... }, "role": "member" }`（`role` 为调用者角色，前端据此控制只读）

### PUT `/api/spaces/:sid/documents/:docId`（非 viewer）
```json
{ "title": "新标题", "content": "新内容" }
```
**自动把更新前的版本存入版本历史**。
→ `200 { "document": { ... } }`

### DELETE `/api/spaces/:sid/documents/:docId`（非 viewer）
→ `200 { "ok": true }`

### GET `/api/spaces/:sid/documents/:docId/versions`
→ `200 { "versions": [ { "id", "version", "title", "author_id", "author_name", "created_at" } ], "total": 3 }`（不含 content）

### GET `/api/spaces/:sid/documents/:docId/versions/:vid`
→ `200 { "version": { "id", "version", "title", "content", "author_name", "created_at" } }`

### POST `/api/spaces/:sid/documents/:docId/versions/:vid/restore`（非 viewer）
回滚到该版本；**回滚前先把当前内容存为新版本**，可反复回退。
→ `200 { "document": { ... } }`

### GET `/api/search?q=关键词`
全站搜索当前用户可访问空间内的文档（标题+内容 LIKE）。
→ `200 { "results": [ { "id", "title", "space_id", "space_name" } ] }`

---

## 4. 文件

### POST `/api/spaces/:sid/files`（非 viewer，multipart/form-data）
字段名 `file`，单文件上限 **10MB**，超限返回 `413`。
保存文件名做防路径穿越清洗（`[A-Za-z0-9._-]`）。
→ `200 { "file": { "id", "original_name", "mime", "size", "created_at", "download_url": "/api/files/3/download" } }`

### GET `/api/spaces/:sid/files`
→ `200 { "files": [ { "id", "original_name", "mime", "size", "uploader_name", "created_at", "download_url" } ] }`

### GET `/api/files/:id/download`
以 `Content-Disposition: attachment` 返回文件内容。文件不存在 `404`。

### DELETE `/api/spaces/:sid/files/:id`
仅 `owner` / `admin` / **上传者本人**。删除磁盘文件与记录。
→ `200 { "ok": true }`

---

## 5. 公开分享

### POST `/api/spaces/:id/share`（owner/admin）
```json
{ "enabled": true }
```
→ `200 { "share": { "enabled": true, "shareToken": "abcd...", "publicUrl": "/p/abcd..." } }`
`{ "enabled": false }` 关闭并清空 token（立即失效）。

### GET `/api/spaces/:id/share`
→ `200 { "share": { "enabled": false, "shareToken": null, "publicUrl": null } }`

### GET `/api/public/:token/space`（公开）
→ `200 { "name", "description", "documents": [ { "id", "title", "updated_at" } ], "files": [ { "id", "original_name", "size" } ] }`
token 无效或已停用 → `404`。

### GET `/api/public/:token/documents/:did`（公开）
→ `200 { "title", "content" }`

### GET `/api/public/:token/files/:fid/download`（公开）
直接下载公开文件。

### GET `/p/:token`（公开，浏览器）
服务端渲染的公开只读页：文档列表（点击查看内容）+ 文件下载链接。

---

## 6. 后台管理（仅 `role=admin`）

### GET `/api/admin/users`
→ `200 { "users": [ { "id", "username", "email", "role", "status", "created_at" } ] }`

### PATCH `/api/admin/users/:id/ban`
```json
{ "banned": true }
```
`banned: true` 封禁（**已签发 token 立即失效**），`false` 解封。不能封禁 admin 自己。
→ `200 { "ok": true }`

### GET `/api/admin/spaces`
→ `200 { "spaces": [ { "id", "name", "owner_name", "created_at" } ] }`

### GET `/api/admin/stats`
→ `200 { "stats": { "users": 10, "spaces": 3, "documents": 42, "files": 5 } }`

---

## 7. WebSocket 实时协作

连接：`ws://host/ws?token=<jwt>&spaceId=<id>`（token 校验失败或非空间成员 → 关闭，code 4001）。

协议（JSON 文本帧）：

| 方向 | 消息 | 说明 |
|------|------|------|
| 服务端 → 客户端 | `{ "type": "joined", "users": [{ "id", "username" }] }` | 加入房间成功 |
| 服务端 → 客户端 | `{ "type": "presence", "users": [...] }` | 在线成员变化 |
| 客户端 → 服务端 | `{ "type": "edit", "docId", "content", "title" }` | 编辑内容（前端防抖 800ms） |
| 服务端 → 客户端 | `{ "type": "doc", "docId", "content", "title", "by": { "id", "username" } }` | 转发他人编辑 |
| 客户端 → 服务端 | `{ "type": "ping" }` → `{ "type": "pong" }` | 心跳 |
| 服务端 → 客户端 | `{ "type": "error", "message" }` | 错误 |

前端约定：收到 `doc` 且文档与当前打开一致、发送者非本人、且用户 2 秒内无本地输入时才应用远端内容（防互相覆盖）。

---

## 8. 错误码速查

| 状态码 | 含义 |
|--------|------|
| 400 | 参数缺失 / 格式错误 / 重复注册 |
| 401 | 未带 token / token 无效或过期 / 被封禁用户 |
| 403 | 非空间成员 / 角色权限不足（viewer 写操作等） |
| 404 | 资源不存在 / 分享链接失效 / 未匹配 API |
| 413 | 上传文件超过 10MB |
| 500 | 服务器内部错误 |
