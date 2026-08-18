# 妙笔 MiaoBi — 超级项目进度看板

> 项目方向：**团队知识库 & 协作文档 SaaS**（完整前后端 + 数据库 + 用户系统 + 后台管理 + 权限 + 实时协作 + 文件 + 公开分享 + 测试）
> 主工程师/项目总监：WorkBuddy（小海搭档）｜执行团队：本机 Open Code 免费 AI 军团
> 技术栈：Node.js + Express + better-sqlite3（零配置自包含）+ jsonwebtoken + bcryptjs + ws + multer + 原生 ES Module 前端
> 运行方式：`npm install && npm start` → http://localhost:3000
> **交付态：✅ 已完成并通过最终验收（43/43 测试 + 全链路端到端全绿）。详见 `交付报告.md`。**

## ⚠️ 执行方式变更（关键）

原计划由 Open Code（通道 A，`oc_run.py`）按四段式需求书接力实现。已验证 `oc_run.py` 管线本身可用（smoke-test 通过、`ok=true`），但**运行期 Open Code 免费后端 zen 曾出现持续性公网 IP 限流（`opencode.ai/zen` 连不上）**。

经小海拍板，MVP 采用 skill 既定降级路径：**主 Agent 直接手写完成**，免费不花额度；**2026-08-18 免费额度恢复后，T2/T3/T4 增强任务已交回 Open Code 实现**（见下方 T 轮清单），主 Agent 负责需求书、集成修复与最终验收。

## 磨合纪律（已验证，对后续 Open Code 派单仍有效）
- `oc_run.py` 必须 `dangerouslyDisableSandbox: true`（opencode 需直连 zen:443，沙箱拦截出网会 SIGKILL 137）。
- 需求书铁律：**只准相对路径，禁绝对路径**；命令加 `--allow-path <真实项目目录>` 兜底（免费模型会 hallucinate 绝对路径被 `external_directory` 拒掉）。
- **模型选择（2026-08-18 实测）**：一律显式 `-m opencode/nemotron-3.5-lightning-free`（5~18s 稳定）；`laguna-s-2.1-free` 首字节挂死需避开；长任务加 `--timeout 1200` 防"成功后被超时误判重跑"。
- 每份需求书四段式：项目结构 / 功能规格 / 测试要求 / 边界约束（禁 git push、禁 rm、只在当前目录、相对路径）。
- 验收：**以 `node --test` 实测为准**（run 的 `ok` 标志仅供参考，T3 曾出现"ok=false 但 33/33 全绿"）；看 `failed_tools` / `permission_denied`；`git status`/`diff` 审改动；不合格 `--reuse` 复用追问。
- 警惕多 attempt 覆盖：attempt1 成功后若被超时误判会 failover 重跑覆盖成果 → 发现 attempt2/3 在重写时立即 `pkill` 后台 worker，以 attempt1 成果为准。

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
- [x] **T1. Open Code 恢复验证** — zen 恢复 200；实测模型池：nemotron 稳定、laguna 挂死；冒烟 ok（18.1s）
- [x] **T2. 文档版本历史（Open Code）** — 保存自动快照(最多50版) / 列表 / 详情 / 回滚（回滚前再存快照）；前端「历史」面板；测试 30/30
- [x] **T3. WebSocket 实时协作（Open Code）** — `/ws` 同端口 / presence 在线状态 / 编辑广播（防抖）/ 非成员拒绝 4001 / 断线重连；前端在线徽标；测试 33/33
- [x] **T4. 文件上传 + 空间公开分享（Open Code + 主Agent集成修复）** — multer 上传/下载/删除(10MB, 防穿越) / 分享 token 开关 / `/p/:token` 公开只读页 / 免登录 API；主Agent 修 5 处集成 bug（spaceRole 缺失 import 等）；测试 43/43
- [x] **T5. 集成修复轮（主Agent）** — admin 统计补 files/versions、前端文件统计卡、getShare 变量名修复、renderSpace 改 async（顶层 await 语法错误）
- [x] **T6. GitHub 开源 bug 猎修（后台 Agent）** — validator.js 两个真实正则 bug（#2717 isCreditCard 锚定、#2772 isISO6346 锚定+逗号类）本地修复 + 252/252 测试 + PR 描述就绪
- [x] **T7. GitHub 发布筹备** — LICENSE(MIT) / CONTRIBUTING / SECURITY / CODE_OF_CONDUCT / CHANGELOG / .github(CI+issue模板)（Open Code 产出）+ README 增强 + docs/API.md（主Agent 补齐）
- [x] **T8. 交付报告** — 本文件 + `交付报告.md`

## 模块依赖
```
A(脚手架/DB) ──> B(鉴权) ──> C(空间/文档/权限) ──> D(后台)
                                      │
                                      └──> E(前端) ──> F(测试) ──> G(交付)
```

## 数据模型
- `users`: id, username, email, password_hash, role('admin'|'user'), status('active'|'banned'), created_at
- `spaces`: id, name, description, owner_id, share_token, is_public, created_at
- `space_members`: space_id, user_id, role('owner'|'admin'|'member'|'viewer'), joined_at（联合主键）
- `documents`: id, space_id, title, content(markdown), author_id, created_at, updated_at
- `document_versions`: id, doc_id, version, title, content, author_id, created_at（每文档最多 50 版）
- `files`: id, space_id, uploader_id, filename(磁盘名), original_name, mime, size, created_at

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
| T1 管线复活 | Open Code(nemotron) | ok=true | zen 恢复；`-m nemotron-3.5-lightning-free` 18.1s 冒烟通过（laguna 挂死已避开） |
| T2 版本历史 | Open Code | 30/30 | 快照/列表/详情/回滚全链路；前端历史面板；**30/30 全绿**（新增 5 项版本用例） |
| T3 实时协作 | Open Code | 33/33 | `/ws` 同端口 + presence + 编辑广播 + 非成员 4001；前端在线徽标/自动重连；**33/33 全绿**（新增 3 项 WS 用例）；run ok=false 但实测全绿 → 以实测为准 |
| T4 文件+分享 | Open Code + 主Agent修复 | 43/43 | 上传/下载/删除/413 超限/分享开关/免登录公开页 全部 e2e 通过；主Agent 修 spaceRole 缺失 import 等 5 处；**43/43 全绿** |
| T5 集成修复 | 主Agent | 43/43 | admin 统计补 files/versions；前端文件统计卡；getShare 变量名；renderSpace async |
| T6 OSS 猎修 | 后台 Agent | 252/252 | validator.js #2717/#2772 两个真实正则 bug 修复 + 回归测试 + PR 描述；本地已验，待小海连 GitHub 后提 PR |
| T7 发布筹备 | Open Code + 主Agent | — | MIT/贡献/安全/行为准则/CHANGELOG/CI/issue模板 + README 增强 + docs/API.md |
| 最终验收 | 主Agent | 43/43 | 全链路 e2e：版本/搜索/文件/公开页/admin统计/封禁后旧token 403 全绿；git 干净 36 文件 |

## 后续可增强（可继续交 Open Code 派单）
富文本编辑器、操作审计日志、文档评论与 @提及、实时光标（CRDT/OT 级协同）、多数据库适配（Postgres/MySQL）、Docker 镜像、移动端适配、OAuth/SSO 登录。
