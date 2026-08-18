# 贡献指南

感谢你对妙笔 MiaoBi 的关注！我们欢迎任何形式的贡献。

## 如何提 Issue

1. 在 [Issues](../../issues) 页面点击 **New Issue**。
2. 选择合适的模板（Bug 报告 / 功能请求）。
3. 尽量填写完整信息，便于维护者理解和复现。

## 如何提 PR

1. Fork 本仓库并在本地克隆。
2. 创建特性分支：`git checkout -b feature/your-feature`
3. 提交代码并编写清晰的 commit message。
4. 推送到远程：`git push origin feature/your-feature`
5. 在 GitHub 上发起 Pull Request，描述改动内容和动机。

## 开发环境准备

```bash
# 安装依赖
npm install

# 启动开发服务器（带文件监听）
npm run dev

# 或直接启动
npm start
```

默认管理员账号：`admin` / `admin123`

## 运行测试

```bash
npm test
```

所有测试基于 `node:test` + `supertest`，位于 `test/api.test.js`。提交 PR 前请确保所有测试通过。

## 代码风格

- 使用 ES Module（`import/export`）。
- 保持现有代码风格，缩进 2 空格。
- 不要在 `src/`、`public/`、`test/` 下引入新的构建工具或打包步骤。
- 遵循项目已有的命名和组织方式。

## 行为准则

参与本项目即表示你同意遵守 [行为准则](CODE_OF_CONDUCT.md)。
