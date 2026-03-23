#!/bin/bash
# git-session-hook.sh — 会话初始化钩子（每个会话只执行一次）
#
# 分支类型（强制格式）：
#   feature/<name>   功能开发（默认）
#   fix-debug/<name> Bug 修复（用于修复功能分支中的 bug）
#   hotfix/<name>    热修复（上线前紧急修复）
#   release/<name>   发版准备（固定版本号变更证据）
#
# 主分支：main / master
# 开发分支：dev / develop
#
# 行为：
#   1. 主分支 + 任何未提交变更 → 自动创建 feature 分支并提交
#   2. 大量变更（>2000行 diff）→ 提示创建 PR
#   3. 未合并 PR → 打印提醒
#   4. 主分支无变更 → 自动创建 feature 分支

# ---- 防重：每个会话只执行一次 ----
SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
SESSION_MARKER="$SCRIPT_DIR/.session-initialized"

if [ -f "$SESSION_MARKER" ]; then
  exit 0
fi

# ---- 安全退出：不在 git 仓库中时不执行任何操作 ----
WORKDIR="$(git rev-parse --show-toplevel 2>/dev/null)"
if [ -z "$WORKDIR" ] || [ ! -d "$WORKDIR/.git" ]; then
  mkdir -p "$SCRIPT_DIR"
  printf '%s\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" > "$SESSION_MARKER"
  exit 0
fi

mkdir -p "$SCRIPT_DIR"
printf '%s\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" > "$SESSION_MARKER"
cd "$WORKDIR"

# ---- 辅助函数 ----
is_main_branch() {
  case "$(git branch --show-current 2>/dev/null)" in
    main|master) return 0 ;;
    *) return 1 ;;
  esac
}

is_dev_branch() {
  case "$(git branch --show-current 2>/dev/null)" in
    dev|develop) return 0 ;;
    *) return 1 ;;
  esac
}

# 判断是否有未提交的变更（排除 .claude/ 目录）
has_uncommitted() {
  ! git diff --quiet 2>/dev/null || \
  ! git diff --cached --quiet 2>/dev/null || \
  [ -n "$(git ls-files --others --exclude-standard . 2>/dev/null | grep -v '^\.claude/')" ]
}

branch_exists() {
  git show-ref --verify --quiet "refs/heads/$1" 2>/dev/null
}

unmerged_pr_exists() {
  command -v gh &>/dev/null || return 1
  if gh pr list --state open --head "$(git branch --show-current)" \
     --json number --jq '.[] | .number' 2>/dev/null | grep -q .; then
    return 0
  else
    return 1
  fi
}

create_feature_branch() {
  local branch_name="$1"
  git checkout -b "$branch_name" 2>/dev/null || return 1
  git push -u origin "$branch_name" 2>/dev/null || true
  printf '%s\n' "$branch_name" > "$SCRIPT_DIR/.active-branch"
}

# ============================================================
# 主流程
# ============================================================
ACTIVE_BRANCH_FILE="$SCRIPT_DIR/.active-branch"
ACTION_FILE="$SCRIPT_DIR/session-needs-action.md"
NOTIFICATIONS=""
CURRENT_BRANCH=$(git branch --show-current 2>/dev/null || echo "none")
BRANCH_CHANGED=false

# ---- 1. 未提交变更处理 ----
if has_uncommitted; then
  DIFF_LINES=$(git diff --stat 2>/dev/null | tail -1 | awk '{print $4}' | tr -d ',')
  UNTRACKED=$(git ls-files --others --exclude-standard . 2>/dev/null | grep -v '^\.claude/' | wc -l)

  if is_main_branch || [ "${DIFF_LINES:-0}" -gt 2000 ] || [ "${UNTRACKED:-0}" -gt 30 ]; then
    # 主分支 或 大量变更 → 创建 feature 分支再提交
    FEATURE_BRANCH="feature/session-$(date +%Y%m%d-%H%M)"
    if ! branch_exists "$FEATURE_BRANCH"; then
      git add -A 2>/dev/null
      create_feature_branch "$FEATURE_BRANCH"
      git commit -m "chore: 暂存会话变更 ($(date +%Y%m%d-%H%M))

变更量：${DIFF_LINES:-0} 行 diff + ${UNTRACKED:-0} 个新文件

Co-Authored-By: Claude Sonnet 4.6 <noreply@anthropic.com>" 2>/dev/null
      BRANCH_CHANGED=true

      if [ "${DIFF_LINES:-0}" -gt 2000 ]; then
        NOTIFICATIONS="${NOTIFICATIONS}✅ 已创建分支 '$FEATURE_BRANCH' 并提交大量变更（${DIFF_LINES:-0} 行 diff）
💡 建议运行 /create-pr 创建 PR
"
      else
        NOTIFICATIONS="${NOTIFICATIONS}✅ 主分支禁止直接提交，已创建分支 '$FEATURE_BRANCH' 并提交变更
"
      fi
    fi
  else
    # 非主分支 + 小量变更 → 直接提交
    git add -A 2>/dev/null
    if git commit -m "chore: 暂存会话未提交变更 ($(date +%Y%m%d-%H%M))

Co-Authored-By: Claude Sonnet 4.6 <noreply@anthropic.com>" 2>/dev/null; then
      NOTIFICATIONS="${NOTIFICATIONS}✅ 自动提交未提交变更到 '$CURRENT_BRANCH'
"
    fi
  fi
fi

# ---- 2. 未合并 PR 检查 ----
if unmerged_pr_exists; then
  PR_NUM=$(gh pr list --state open --head "$CURRENT_BRANCH" --json number --jq '.[0].number' 2>/dev/null)
  PR_TITLE=$(gh pr list --state open --head "$CURRENT_BRANCH" --json title --jq '.[0].title' 2>/dev/null)
  if [ -n "$PR_NUM" ] && [ "$PR_NUM" != "null" ]; then
    NOTIFICATIONS="${NOTIFICATIONS}📋 当前分支有未合并 PR：#${PR_NUM} '${PR_TITLE}'
"
  fi
fi

# ---- 3. 主分支且无变更 → 自动创建 feature 分支 ----
if is_main_branch && [ ! "$BRANCH_CHANGED" = true ] && [ ! -f "$ACTIVE_BRANCH_FILE" ]; then
  FEATURE_BRANCH="feature/session-$(date +%Y%m%d-%H%M)"
  if ! branch_exists "$FEATURE_BRANCH"; then
    create_feature_branch "$FEATURE_BRANCH"
    NOTIFICATIONS="${NOTIFICATIONS}✅ 已自动创建并切换到功能分支 '$FEATURE_BRANCH'
"
  fi
fi

# ---- 4. 开发分支无活跃分支 → 提示 ----
if is_dev_branch && [ ! -f "$ACTIVE_BRANCH_FILE" ]; then
  NOTIFICATIONS="${NOTIFICATIONS}💡 当前在开发分支（$CURRENT_BRANCH）上。
建议创建功能分支：/github-init feature/<名称>
或 bug 修复分支：/github-init fix-debug/<名称>
"
fi

# ---- 5. 写通知文件 ----
if [ -n "$NOTIFICATIONS" ]; then
  cat > "$ACTION_FILE" << NOTIFY_EOF
<!-- git-session-hook $(date +%Y-%m-%d\ %H:%M) -->
$NOTIFICATIONS
NOTIFY_EOF
fi

exit 0
