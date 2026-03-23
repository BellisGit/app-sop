# SOP 项目 — Claude Code 会话

## 自动 Git 会话管理

每次会话开始时，`git-session-hook` 会自动执行以下检查：

| 场景 | 处理方式 |
|------|---------|
| 主分支有变更 | 自动创建 feature 分支并提交 |
| 大量变更（>2000行） | 自动创建分支并提交，提示提 PR |
| 未合并的 PR | 在会话开始时提醒 |
| 主分支无变更 | 自动创建 feature 分支，提示可开始工作 |

活跃分支记录在 `.claude/.active-branch` 文件中。

## 快捷工作流

```
新会话  →  钩子自动初始化 git 分支
/github-init <分支名>  →  手动创建新分支（如有需要）
/create-pr              →  创建 PR
```

<!-- git-session-hook: 下面的内容由钩子自动维护，请勿手动编辑 -->
<!-- BEGIN_HOOK_CONTENT -->
<!-- END_HOOK_CONTENT -->
