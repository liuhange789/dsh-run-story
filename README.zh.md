# 跑通记录（Run Story）— 把一次成功，变成能发出去的一页

最好的 bug 报告是复现出问题的那次会话，最好的教程是终于跑通的那次会话。跑通记录把一次会话导出成单个离线 HTML：问了什么、答了什么、每次工具调用和结果、碰过哪些文件、花了多久——写盘之前先把 API key、令牌、邮箱、IP 和绝对路径抹掉。

## 安装

```bash
dsh plugin --profile web add dsh-run-story
```

装好之后直接用一句话问，或者敲斜杠命令：

- `/story`  导出最新一次会话
- 或者直接说需求，让模型调用工具

## 它给你什么

- 单个自包含 HTML：不引外部 CSS、字体或脚本，打开时不联网。
- 脱敏在写盘之前完成，报告里会列出抹掉了多少处。
- `story_redact_preview` 只预览会被抹掉的内容，不写文件。
- 时间线把工具调用和结果配对保留，这正是报告可复现的关键。

## 模型可调用的工具

| 工具 | 作用 | 风险 |
| --- | --- | --- |
| `story_export` | 把一次会话导出为离线 HTML | R1 local write |
| `story_redact_preview` | 预览会被抹掉什么，不写文件 | R0 read-only |

## 你可以敲的命令

| 命令 | 作用 |
| --- | --- |
| `/story` | 导出最新一次会话 |

## 实际输出长这样

```text
Exported session session-2e104e03… to plugin-data/dsh-run-story/exports/story-….html (6 KB)
21 events · 1 tool calls · 4 messages · 3 redaction(s)
Removed before writing: path×3

Open it in any browser; it loads nothing from the network. Share it as a bug report or a tutorial.
```

## 兼容性

- `dsh` >= 0.2.2-rc.5 < 0.3.0，实测版本 0.2.2-rc.5；Node >= 20。
- 以 DSH bundle 形式发布（`dsh.bundle.patch` + `cordis.patch.yml`），`--dump-config` 里能看到 `# == dsh-run-story` 这一层。
- MIT。不要账号、不发遥测、没有后端、也不要求自己的 API key：用 DSH 已配好的模型。

## 安全与数据

只往自己的数据目录（或你指定的路径）写一个 HTML。脱敏在写盘前执行；打开该文件时不加载任何网络资源。

## 限制

脱敏基于模式匹配：能抓住常见的 key、邮箱、IP 和路径形态，但抓不住所有秘密。要公开发布含隐私内容的记录前，先看预览。

---

[English README](./README.md) · 其他插件：[dsh-doctor](../dsh-doctor) 等本套十件
