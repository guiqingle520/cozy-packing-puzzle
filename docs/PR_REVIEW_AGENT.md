# 自动 PR 审核智能体使用指南

本项目已内置基于 **GitHub Actions + OpenAI 兼容接口** 的自动 PR 审核智能体，实现零额外 npm 依赖，结合 `npm test`、静态规范检查与 AI 代码审查，围绕 [docs/CODING_STANDARDS.md](CODING_STANDARDS.md) 与 [AGENTS.md](../AGENTS.md) 输出中文评审意见。

## 核心能力

- **仅发表建议（Comment-only）**：自动在 PR 提交行内批注与汇总评论，不会主动 `Request Changes` 或拦截合并。
- **先测后审**：自动执行 `npm test` 与静态规范检查（`.editorconfig`、`import *`、`export let`、纯逻辑模块边界、`build-www.mjs` 同步提醒等），再将完整上下文汇总给大模型做深度审查。
- **自动 + 手动双触发**：
  - 向 `main` 发起非草稿 PR 或推送新提交时自动运行。
  - 在 PR 评论中输入 `/review` 可手动重新触发（仅限仓库 `OWNER` / `MEMBER` / `COLLABORATOR`）。
  - 可在 GitHub Actions 页面通过 **Run workflow** 输入 PR 编号手动运行。
- **本地命令行模式**：开发阶段可直接通过 `npm run review:pr` 审核当前分支改动。

---

## GitHub 仓库配置

在 GitHub 仓库进入 **Settings → Secrets and variables → Actions**：

### 1. 必填密钥（Secrets）

| 名称 | 说明 |
| --- | --- |
| `PR_REVIEW_API_KEY` | OpenAI 兼容服务的 API Key（也兼容直接复用 `OPENAI_API_KEY`） |

> 未配置密钥时，工作流不会崩溃，而是自动降级输出 `npm test` + 静态规范检查报告。

### 2. 可选配置（Variables 或 Secrets）

| 名称 | 默认值 | 说明 |
| --- | --- | --- |
| `PR_REVIEW_BASE_URL` | `https://api.openai.com/v1` | OpenAI 兼容接口基础地址（兼容 `OPENAI_BASE_URL`） |
| `PR_REVIEW_MODEL` | `gpt-4.1-mini` | 审核使用的模型名称（兼容 `OPENAI_MODEL`） |

### 常见服务配置示例

| 服务商 | `PR_REVIEW_BASE_URL` | `PR_REVIEW_MODEL` 示例 |
| --- | --- | --- |
| **DeepSeek** | `https://api.deepseek.com/v1` | `deepseek-flash` 或 `deepseek-v4-pro` |
| **OpenAI** | `https://api.openai.com/v1` | `gpt-4.1-mini` 或 `gpt-4.1` |
| **OpenRouter** | `https://openrouter.ai/api/v1` | `openai/gpt-4.1-mini` / `deepseek/deepseek-flash` |
| **通义千问（DashScope 兼容模式）** | `https://dashscope.aliyuncs.com/compatible-mode/v1` | `qwen-plus` / `qwen-max` |
| **硅基流动（SiliconFlow）** | `https://api.siliconflow.cn/v1` | `deepseek-ai/DeepSeek-V3` |

---

## 本地命令行审核

在本地提交 PR 前，可直接运行脚本审核当前分支与基准分支的差异：

```bash
# 仅执行 npm test + 静态规范检查（不需要 API Key）
npm run review:pr -- --static-only

# 调用 DeepSeek 对当前分支相对 main 的改动做完整 AI 审核
PR_REVIEW_API_KEY="你的Key" \
PR_REVIEW_BASE_URL="https://api.deepseek.com/v1" \
PR_REVIEW_MODEL="deepseek-flash" \
npm run review:pr -- --base main

# 仅审查已 git add 的暂存区改动，并跳过测试
PR_REVIEW_API_KEY="你的Key" npm run review:pr -- --staged --skip-tests
```

查看全部选项：

```bash
npm run review:pr -- --help
```

---

## 模块结构与安全说明

- [.github/workflows/pr-review.yml](../.github/workflows/pr-review.yml)：GitHub Actions 触发、权限与安全隔离配置。
- [.github/scripts/pr-review-checks.mjs](../.github/scripts/pr-review-checks.mjs)：Unified Diff 解析、行号映射与 Cozy Pack 静态规范检查。
- [.github/scripts/pr-review-llm.mjs](../.github/scripts/pr-review-llm.mjs)：Prompt 组装、OpenAI 兼容接口调用、JSON 解析与 Markdown 渲染。
- [.github/scripts/pr-review-agent.mjs](../.github/scripts/pr-review-agent.mjs)：GitHub Actions 与本地 CLI 统一入口。
- **Fork PR 安全隔离**：来自外部 Fork 的 PR 在工作流中不会执行不受信任分支的代码与测试，且 `/review` 仅允许仓库协作者触发，避免密钥滥用。
