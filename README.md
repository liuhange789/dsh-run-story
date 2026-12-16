# Run Story — turn one working session into a page you can send

The best bug report is the session that produced the bug; the best tutorial is the session where it finally worked. Run Story exports one session as a single offline HTML page — what was asked, what was answered, every tool call with its result, files touched, duration — with API keys, tokens, emails, IPs and absolute paths stripped before anything is written.

## Install

```bash
dsh plugin --profile web add dsh-run-story
```

Then just ask in plain language, or run the slash command:

- `/story`  export the newest session
- or ask in words and let the model pick the tool

## What it gives you

- One self-contained HTML file: no external CSS, no fonts, no scripts, no network at open time.
- Redaction happens before writing, and the report counts what it removed.
- `story_redact_preview` shows what would be stripped, without writing a file.
- Timeline keeps tool calls paired with their results, which is what makes a report reproducible.

## Tools the model can call

| Tool | What it does | Risk |
| --- | --- | --- |
| `story_export` | export one session as offline HTML | R1 local write |
| `story_redact_preview` | what would be stripped, without writing | R0 read-only |

## Commands you can type

| Command | What it does |
| --- | --- |
| `/story` | export the newest session |

## What you actually see

```text
Exported session session-2e104e03… to plugin-data/dsh-run-story/exports/story-….html (6 KB)
21 events · 1 tool calls · 4 messages · 3 redaction(s)
Removed before writing: path×3

Open it in any browser; it loads nothing from the network. Share it as a bug report or a tutorial.
```

## Compatibility

- `dsh` >= 0.2.2-rc.5 < 0.3.0, tested on 0.2.2-rc.5. Node >= 20.
- Ships as a DSH bundle (`dsh.bundle.patch` + `cordis.patch.yml`), so `--dump-config` shows a `# == dsh-run-story` layer.
- MIT. No account, no telemetry, no backend, and no API key of its own: it uses the model DSH already has.

## Safety and data

Writes one HTML file into its own data directory (or the path you give). Redaction runs before the write; the file loads nothing from the network when opened.

## Limits

Redaction is pattern-based: it catches common key, email, IP and path shapes, not every secret. Read the preview before you publish a story that contains something private.

---

[中文说明](./README.zh.md)
