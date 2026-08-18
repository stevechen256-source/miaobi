# 妙笔 MiaoBi — 团队知识库 & 协作文档 SaaS

![Node](https://img.shields.io/badge/Node-%3E%3D18-339933?logo=node.js&logoColor=white)
![Express](https://img.shields.io/badge/Express-4-000000?logo=express)
![SQLite](https://img.shields.io/badge/SQLite-better--sqlite3-003B57?logo=sqlite)
![Tests](https://img.shields.io/badge/tests-43%2F43-green)
![License](https://img.shields.io/badge/License-MIT-blue)
[![CI](https://github.com/stevechen256-source/miaobi/actions/workflows/ci.yml/badge.svg)](https://github.com/stevechen256-source/miaobi/actions/workflows/ci.yml)

一个开箱即用的团队知识沉淀与协作文档平台：注册登录 → 建工作空间 → 拉成员分角色 → 写 Markdown 文档 → 实时协作 → 全文搜索 → 文件分享 → 后台管理。后端 Node + Express + SQLite，前端原生 ES Module SPA，**零构建、零外部服务依赖、自包含**。

> 本项目源于「超级项目提示词_OpenCode磨合」：由本机 Open Code 免费 AI 军团按需求书实现（T2 版本历史 / T3 WebSocket 实时协作 / T4 文件与公开分享由 Open Code 完成），主 Agent 负责拆解需求书、集成修复与最终验收；进度看板见 `PLAN.md`。

## ✨ 特性

- **用户系统**：注册 / 登录，bcrypt 密码哈希，JWT（Bearer）鉴权，`/me` 续期；**封禁即时生效**（被封禁用户的已签发令牌立即失效，无需等待过期）。
- **工作空间**：创建空间、邀请成员、四种角色 `owner / admin / member / viewer`，支持**改角色 / 移除成员**。
- **文档协作**：Markdown 文档 CRUD、按空间隔离的全文搜索（前端安全高亮命中词）、前端实时预览、**可导出 `.md` 文件**、列表**分页**（`?limit=&offset=`）。
- **版本历史**：每次保存自动留快照，按版本回滚（回滚前再存当前版，可反复回退），每文档最多保留 50 版。
- **实时协作**：WebSocket 同端口（`/ws`），在线成员 presence 广播、编辑内容实时同步（防抖、本地输入优先不互相覆盖）、断线自动重连。
- **文件管理**：空间内文件上传 / 下载 / 删除（10MB 上限，防路径穿越），仅成员可见，owner/admin/上传者可删。
- **公开分享**：空间一键开启分享链接，`/p/:token` 公开只读页无需登录即可浏览文档与下载文件，可随时关闭（立即失效）。
- **后台管理**（仅 `admin`）：用户列表、封禁 / 解封、全空间概览、全站统计。
- **精美前端**：原生 HTML/CSS/JS 单页应用，左侧空间栏 + 文档编辑器 + 管理后台，**深色模式**一键切换并记忆偏好，无打包步骤。

## 🧱 技术栈

| 层 | 选型 |
|----|------|
| 运行时 | Node.js (>=18, ESM) |
| Web 框架 | Express 4 |
| 数据库 | better-sqlite3（文件型，零配置） |
| 实时 | ws（WebSocket，同端口 `/ws`） |
| 文件上传 | multer 2（磁盘存储，10MB 上限） |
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
├── LICENSE                  # MIT
├── CHANGELOG.md
├── .github/workflows/ci.yml # GitHub Actions CI
├── src/
│   ├── config.js            # 路径 / 端口 / 密钥 / 上传目录
│   ├── db.js                # SQLite 连接 + 建表
│   ├── auth.js              # 密码哈希 / JWT 签发校验
│   ├── middleware.js        # authenticate / requireSiteRole
│   ├── acl.js               # 空间角色权限判定
│   ├── ws.js                # WebSocket 实时协作（attachWs）
│   ├── lib/sanitize.js      # 文件名清洗（防路径穿越）
│   ├── routes/
│   │   ├── auth.js          # 注册/登录/me/verify
│   │   ├── spaces.js        # 空间 CRUD + 成员管理 + 分享开关
│   │   ├── documents.js     # 文档 CRUD + 搜索 + 版本历史
│   │   ├── files.js         # 文件上传/下载/删除
│   │   ├── public.js        # 公开分享 API + /p/:token 只读页
│   │   └── admin.js         # 后台管理
│   ├── server.js            # Express 装配 + WS + 静态托管 + 兜底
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
| GET | `/api/spaces/:sid/documents/:docId/versions` | 版本列表 | 成员 |
| GET | `/api/spaces/:sid/documents/:docId/versions/:vid` | 版本详情 | 成员 |
| POST | `/api/spaces/:sid/documents/:docId/versions/:vid/restore` | 回滚到某版本 | 成员(非 viewer) |
| GET/POST | `/api/spaces/:sid/files` | 文件列表 / 上传（multipart `file`） | 成员(上传非 viewer) |
| GET | `/api/files/:id/download` | 下载文件 | 成员 |
| DELETE | `/api/spaces/:sid/files/:id` | 删除文件 | owner/admin/上传者 |
| POST | `/api/spaces/:id/share` | 开启/关闭公开分享 `{enabled}` | owner/admin |
| GET | `/api/spaces/:id/share` | 查询分享状态 | 成员 |
| GET | `/api/public/:token/space` | 公开空间概览（免登录） | 公开 |
| GET | `/api/public/:token/documents/:did` | 公开文档内容（免登录） | 公开 |
| GET | `/p/:token` | 公开只读页面（免登录） | 公开 |
| WS | `/ws?token=&spaceId=` | 实时协作（presence/编辑广播） | 空间成员 |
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

覆盖：注册/登录（含邮箱登录、缺字段、弱密码、重复）、JWT 鉴权拦截、**封禁用户旧令牌立即失效(403)**、空间-成员-文档完整权限链路（owner/admin/member/viewer 四方矩阵）、**成员角色修改**、搜索隔离、后台统计/封禁/管理员保护、级联删除、文档列表分页、**版本历史（快照/回滚/权限）**、**WebSocket（presence/编辑广播/非成员拒绝）**、**文件（上传/下载/删除/权限/超大拒绝）**、**公开分享（开关/免登录访问/停用失效）**、边界（404/400/非法角色/未匹配路由）。当前 **43/43 全部通过**。

## ✅ 质量保障

- 后端集成测试 `node --test` 全绿（43/43）。
- 前端三个 JS 模块均通过 `node --check` 语法校验；Markdown 渲染先转义后渲染、链接协议白名单（XSS 安全）。
- 真实服务器端到端冒烟：注册/登录/建空间/成员/文档/搜索/分页/上传/下载/分享/公开页/静态资源/JSON 404/SPA 兜底 全部 200；viewer 读文档正常、增改删 403；封禁后原令牌立即 403；文件超大 413；分享停用后 404。
- 详细 API 文档见 [`docs/API.md`](docs/API.md)。

## 🗺️ Roadmap

- [x] MVP：用户 / 空间 / 文档 / 搜索 / 后台
- [x] 版本历史 / WebSocket 实时协作 / 文件上传 / 公开分享
- [ ] 富文本编辑器（替代/增强 Markdown）
- [ ] 操作审计日志（谁在何时改了文档）
- [ ] 文档评论与 @提及
- [ ] 多数据库后端（Postgres / MySQL）
- [ ] Docker 一键部署镜像
- [ ] 移动端适配

## 📄 License

[MIT](LICENSE) © 2026 WorkBuddy
