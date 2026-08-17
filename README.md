# 妙笔 MiaoBi — 团队知识库 & 协作文档 SaaS

一个开箱即用的团队知识沉淀与协作文档平台：注册登录 → 建工作空间 → 拉成员分角色 → 写 Markdown 文档 → 全文搜索 → 后台管理。后端 Node + Express + SQLite，前端原生 ES Module SPA，**零构建、零外部服务依赖、自包含**。

> 本项目是「超级项目提示词_OpenCode磨合」的产出物。原计划由本机 Open Code 免费 AI 军团按需求书接力实现；因 Open Code 免费后端（zen）临时公网限流不可达，按既定降级路径由主 Agent（WorkBuddy）直接手写完成 MVP，并保留了完整的 Open Code 磨合纪律与进度看板（`PLAN.md`）。

## ✨ 特性

- **用户系统**：注册 / 登录，bcrypt 密码哈希，JWT（Bearer）鉴权，`/me` 续期；**封禁即时生效**（被封禁用户的已签发令牌立即失效，无需等待过期）。
- **工作空间**：创建空间、邀请成员、四种角色 `owner / admin / member / viewer`，支持**改角色 / 移除成员**。
- **文档协作**：Markdown 文档 CRUD、按空间隔离的全文搜索（前端安全高亮命中词）、前端实时预览、**可导出 `.md` 文件**、列表**分页**（`?limit=&offset=`）。
- **后台管理**（仅 `admin`）：用户列表、封禁 / 解封、全空间概览、全站统计。
- **精美前端**：原生 HTML/CSS/JS 单页应用，左侧空间栏 + 文档编辑器 + 管理后台，**深色模式**一键切换并记忆偏好，无打包步骤。

## 🧱 技术栈

| 层 | 选型 |
|----|------|
| 运行时 | Node.js (>=18, ESM) |
| Web 框架 | Express 4 |
| 数据库 | better-sqlite3（文件型，零配置） |
| 鉴权 | jsonwebtoken + bcryptjs |
| 前端 | 原生 ES Module + 手写安全 Markdown 渲染 |
| 测试 | 内置 `node:test` + supertest |

## 🚀 快速开始

```bash
npm install
npm run seed    # 可选：注入演示数据（demo / demo123）
npm start       # 默认 http://localhost:3000
```

首次启动若库内无用户，会自动创建默认管理员：

- **管理员**：`admin` / `admin123`
- **演示用户**（需先 `npm run seed`）：`demo` / `demo123`

## ⚙️ 环境变量

| 变量 | 默认 | 说明 |
|------|------|------|
| `PORT` | `3000` | 监听端口 |
| `JWT_SECRET` | `dev-secret-miaobi-change-in-prod` | **生产务必改成强随机值** |
| `DB_PATH` | `./data/miaobi.db` | SQLite 文件路径（测试用 `:memory:`） |

## 📁 目录结构

```
miaobi/
├── package.json
├── PLAN.md                  # 项目进度看板与磨合纪律
├── src/
│   ├── config.js            # 路径 / 端口 / 密钥
│   ├── db.js                # SQLite 连接 + 建表
│   ├── auth.js              # 密码哈希 / JWT 签发校验
│   ├── middleware.js        # authenticate / requireSiteRole
│   ├── acl.js               # 空间角色权限判定
│   ├── routes/
│   │   ├── auth.js          # 注册/登录/me/verify
│   │   ├── spaces.js        # 空间 CRUD + 成员管理
│   │   ├── documents.js     # 文档 CRUD + 搜索
│   │   └── admin.js         # 后台管理
│   ├── server.js            # Express 装配 + 静态托管 + 兜底
│   └── seed.js             # 演示数据
├── public/                  # 前端 SPA
│   ├── index.html
│   ├── css/style.css
│   └── js/{api,md,app}.js
└── test/
    └── api.test.js          # API 集成测试
```

## 🔌 API 速览

| 方法 | 路径 | 说明 | 权限 |
|------|------|------|------|
| POST | `/api/auth/register` | 注册 | 公开 |
| POST | `/api/auth/login` | 登录 | 公开 |
| GET | `/api/auth/me` | 当前用户 | 登录 |
| POST | `/api/spaces` | 建空间（自动成 owner） | 登录 |
| GET | `/api/spaces` | 我的空间列表 | 登录 |
| GET | `/api/spaces/:id` | 空间详情 + 成员 | 成员 |
| POST | `/api/spaces/:id/members` | 加成员 | owner/admin |
| PUT | `/api/spaces/:id/members/:uid` | 改成员角色（禁改/提所有者） | owner/admin |
| DELETE | `/api/spaces/:id/members/:uid` | 移除成员 | owner/admin |
| DELETE | `/api/spaces/:id` | 删空间 | owner |
| GET/POST | `/api/spaces/:sid/documents` | 列（支持 `?limit=&offset=`）/ 建文档 | 成员(写需非 viewer) |
| GET/PUT/DELETE | `/api/spaces/:sid/documents/:docId` | 读/改/删文档 | 成员(写需非 viewer) |
| GET | `/api/search?q=` | 全文搜索 | 登录 |
| GET | `/api/admin/users` `/stats` `/spaces` | 后台 | admin |
| PATCH | `/api/admin/users/:id/ban` | 封禁/解封 | admin |

## 🔐 空间内权限矩阵

| 操作 | owner | admin | member | viewer |
|------|:-----:|:-----:|:------:|:------:|
| 读文档 | ✅ | ✅ | ✅ | ✅ |
| 写/改/删文档 | ✅ | ✅ | ✅ | ❌ |
| 管理成员/角色 | ✅ | ✅ | ❌ | ❌ |
| 删除空间 | ✅ | ❌ | ❌ | ❌ |

## 🧪 测试

```bash
npm test     # 运行 test/api.test.js（node --test）
```

覆盖：注册/登录（含邮箱登录、缺字段、弱密码、重复）、JWT 鉴权拦截、**封禁用户旧令牌立即失效(403)**、空间-成员-文档完整权限链路（owner/admin/member/viewer 四方矩阵）、**成员角色修改**、搜索隔离、后台统计/封禁/管理员保护、级联删除、文档列表分页、边界（404/400/非法角色/未匹配路由）。当前 **29/29 全部通过**。

## ✅ 质量保障

- 后端集成测试 `node --test` 全绿（29/29）。
- 前端三个 JS 模块均通过 `node --check` 语法校验。
- 真实服务器端到端冒烟：注册/登录/建空间/拉成员/改角色/建文档/搜索/分页/静态资源/JSON 404/SPA 兜底 全部 200；viewer 读文档正常、增改删均 403；封禁后原令牌立即 403。

## ⚠️ 边界与下一步

- 单文件 SQLite，适合中小团队与演示；高并发需换 Postgres/MySQL。
- 演示用默认密钥，生产务必设 `JWT_SECRET` 并置于反向代理之后。
- 可增强项（后续可继续磨合）：富文本编辑器、文档版本历史、实时协作(WebSocket)、文件上传、空间公开分享、操作审计日志。
