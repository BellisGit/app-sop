# SOP 项目 — Claude Code 会话

## 分支规范

| 类型 | 格式 | 说明 |
|------|------|------|
| 功能开发 | `feature/<name>` | 默认 |
| Bug 修复 | `fix-debug/<name>` | 修复功能分支中的 bug |
| 热修复 | `hotfix/<name>` | 上线前紧急修复 |
| 发版准备 | `release/<name>` | 固定版本号变更证据 |

主分支：`main`（生产）、`dev`（开发）

## 自动 Git 会话管理

每次会话开始时，`git-session-hook` 自动执行检查：

| 场景 | 处理方式 |
|------|---------|
| 主分支（main/master）有变更 | 自动创建 `feature/` 分支并提交 |
| 大量变更（>2000行） | 自动创建分支并提示运行 `/create-pr` |
| 开发分支（dev/develop） | 提示创建功能分支 |
| 未合并的 PR | 会话开始时提醒 |
| 不在 git 仓库 | 安全退出，不报错 |

## 工作流

```
新会话  →  钩子自动初始化 git 分支
/github-init feature/<名称>  →  手动创建功能分支
/github-init fix-debug/<名称> →  创建 bug 修复分支
/create-pr              →  创建 PR
```

<!-- git-session-hook: 下面的内容由钩子自动维护，请勿手动编辑 -->
<!-- BEGIN_HOOK_CONTENT -->
<!-- END_HOOK_CONTENT -->
