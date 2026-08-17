# 妙笔 MiaoBi — 超级项目进度看板

> 项目方向：**团队知识库 & 协作文档 SaaS**（完整前后端 + 数据库 + 用户系统 + 后台管理 + 权限 + 前端 SPA + 测试）
> 主工程师/项目总监：WorkBuddy（小海搭档）｜执行团队：本机 Open Code 免费 AI 军团
> 技术栈：Node.js + Express + better-sqlite3（零配置自包含）+ jsonwebtoken + bcryptjs + 原生 ES Module 前端
> 运行方式：`npm install && npm start` → http://localhost:3000
> **交付态：✅ 已完成并通过最终验收（25/25 测试 + 默认端口 3000 端到端全绿）。详见 `交付报告.md`。**

## ⚠️ 执行方式变更（关键）

原计划由 Open Code（通道 A，`oc_run.py`）按四段式需求书接力实现。已验证 `oc_run.py` 管线本身可用（smoke-test 通过、`ok=true`），但**运行期 Open Code 免费后端 zen 出现持续性公网 IP 限流（`opencode.ai/zen` 连不上，curl 返回 `000`），后台任务 A 卡死**。

经小海拍板，切换为 skill 既定降级路径：**主 Agent 直接手写完成 MVP（自收尾）**，免费不花额度；待 Open Code 免费额度恢复后，再将「增强任务」交回 Open Code 继续磨合。

## 磨合纪律（已验证，对后续 Open Code 派单仍有效）
- `oc_run.py` 必须 `dangerouslyDisableSandbox: true`（opencode 需直连 zen:443，沙箱拦截出网会 SIGKILL 137）。
- 需求书铁律：**只准相对路径，禁绝对路径**；命令加 `--allow-path <真实项目目录>` 兜底（免费模型会 hallucinate 绝对路径被 `external_directory` 拒掉）。
- 每份需求书四段式：项目结构 / 功能规格 / 测试要求 / 边界约束（禁 git push、禁 rm、只在当前目录、相对路径）。
- 验收：看 `ok` / `failed_tools` / `permission_denied`；`git status`/`diff` 审改动；自己跑测试；不合格 `--reuse` 复用追问。

## 阶段清单（✅=完成 ⬜=待做）
- [x] **A. 脚手架 + 数据库层** — package.json / 目录结构 / db 连接 / DDL schema / server 启动 / npm install
- [x] **B. 鉴权模块** — 注册/登录 / bcrypt / JWT / 中间件
- [x] **C. 工作空间 + 文档 + 权限守卫** — spaces CRUD / 成员角色 / documents CRUD / 搜索 / 角色守卫
- [x] **D. 后台管理模块** — 用户列表 / 封禁 / 空间列表 / 统计（admin 专用）
- [x] **E. 前端 SPA** — 登录注册 / 空间列表 / 文档编辑器 / 管理后台页
- [x] **F. API 集成测试** — node:test + supertest，**25/25 通过**
- [x] **G. README + 最终验收** — 文档 + 交付报告
- [x] **H. 加固轮（零问题冲刺）** — 死代码清理 / 单篇文档回传角色 / 未匹配 API 返回 JSON 404 / 前端注册态隐藏冗余字段 / viewer 只读 UI 收敛 / 测试扩充至 25 项
- [x] **R. 自优化轮（自找 bug + 加功能）** — ① 安全修复：封禁用户旧令牌立即失效(authenticate 查库拦截) ② 成员改角色接口 PUT + UI ③ 文档列表分页 ④ 文档导出 .md + 深色模式 + 搜索安全高亮 ⑤ 测试扩至 29/29 全绿

## 模块依赖
```
A(脚手架/DB) ──> B(鉴权) ──> C(空间/文档/权限) ──> D(后台)
                                      │
                                      └──> E(前端) ──> F(测试) ──> G(交付)
```

## 数据模型
- `users`: id, username, email, password_hash, role('admin'|'user'), status('active'|'banned'), created_at
- `spaces`: id, name, description, owner_id, created_at
- `space_members`: space_id, user_id, role('owner'|'admin'|'member'|'viewer'), joined_at（联合主键）
- `documents`: id, space_id, title, content(markdown), author_id, created_at, updated_at

## 权限矩阵（空间内）
| 操作 | owner | admin | member | viewer |
|------|-------|-------|--------|--------|
| 读文档 | ✅ | ✅ | ✅ | ✅ |
| 写/改/删文档 | ✅ | ✅ | ✅ | ❌ |
| 管理成员/角色 | ✅ | ✅ | ❌ | ❌ |
| 删除空间 | ✅ | ❌ | ❌ | ❌ |

## 验收记录
| 任务 | 方式 | 结果 | 关键验证 |
|------|------|------|---------|
| 管线冒烟 | oc_run.py | ok=true | README 相对路径生成，无权限拒绝 |
| A–F 实现 | 主Agent自收尾 | 端到端通过 | `npm test` 7/7；curl 跑通 health/注册/空间/文档/搜索；前端 / 静态资源均 200；admin 自动种子并登录成功 |
| H 加固轮 | 主Agent自收尾 | 零问题 | `npm test` **25/25 全绿**；前端三模块 `node --check` 通过；真实服务器 e2e：viewer 读文档(role=viewer)正常、增改删均 403、未匹配 API 返回 JSON 404、SPA 兜底 / 静态资源均 200 |
| R 自优化轮 | 主Agent自收尾 | 零问题 | `npm test` **29/29 全绿**；修复封禁失效安全漏洞(authenticate 查库拦截 banned→403)、补成员改角色接口+UI、文档分页、导出.md/深色模式/搜索高亮；e2e 确认：改角色生效(v1→member 后可建文档 201)、封禁后旧令牌 403、分页 total=5/返回2 |

## 后续可增强（待 Open Code 恢复后派单）
富文本编辑器、文档版本历史、WebSocket 实时协作、文件上传、空间公开分享、操作审计日志、Postgres 适配。
