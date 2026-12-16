/** Single-file offline HTML: no scripts, no external assets, no fonts to fetch. */

function escapeHtml(text) {
  return String(text ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

function formatDuration(ms) {
  if (!ms && ms !== 0) return '—'
  if (ms < 1000) return `${ms} ms`
  const seconds = Math.round(ms / 100) / 10
  if (seconds < 60) return `${seconds} s`
  const minutes = Math.floor(seconds / 60)
  return `${minutes} min ${Math.round(seconds % 60)} s`
}

function formatTime(at) {
  if (!at) return ''
  const date = new Date(at)
  if (Number.isNaN(date.getTime())) return ''
  return date.toISOString().slice(11, 19)
}

const STYLE = `
:root { color-scheme: light dark; --fg:#111; --muted:#5b6470; --bg:#fff; --line:#e3e8ef; --accent:#1f6feb; --warn:#b42318; --ok:#0f7b3f; }
@media (prefers-color-scheme: dark) { :root { --fg:#e8eaed; --muted:#9aa4b2; --bg:#0f1216; --line:#232a33; --accent:#7aa2ff; --warn:#ff8a80; --ok:#5ddc9a; } }
* { box-sizing: border-box; }
body { margin:0; padding:40px 20px 80px; background:var(--bg); color:var(--fg); font:16px/1.65 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,"Helvetica Neue",Arial,"PingFang SC","Microsoft YaHei",sans-serif; }
main { max-width: 860px; margin: 0 auto; }
h1 { font-size:28px; line-height:1.25; margin:0 0 6px; }
h2 { font-size:19px; margin:36px 0 12px; padding-bottom:6px; border-bottom:1px solid var(--line); }
.sub { color:var(--muted); margin:0 0 24px; }
.stats { display:flex; flex-wrap:wrap; gap:10px; margin:0 0 8px; padding:0; list-style:none; }
.stats li { border:1px solid var(--line); border-radius:8px; padding:8px 12px; font-size:14px; }
.stats b { display:block; font-size:17px; }
.msg { border-left:3px solid var(--line); padding:2px 0 2px 14px; margin:0 0 18px; }
.msg.user { border-color:var(--accent); }
.msg.assistant { border-color:var(--ok); }
.role { font-size:12px; letter-spacing:.08em; text-transform:uppercase; color:var(--muted); }
pre { background:rgba(127,127,127,.08); padding:12px; border-radius:8px; overflow:auto; font-size:13px; line-height:1.5; white-space:pre-wrap; word-break:break-word; }
table { width:100%; border-collapse:collapse; font-size:14px; }
th, td { text-align:left; padding:8px 10px; border-bottom:1px solid var(--line); vertical-align:top; }
th { color:var(--muted); font-weight:600; font-size:12px; letter-spacing:.04em; text-transform:uppercase; }
.ok { color:var(--ok); } .bad { color:var(--warn); }
footer { margin-top:48px; color:var(--muted); font-size:13px; border-top:1px solid var(--line); padding-top:14px; }
code { font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace; font-size:13px; }
`

/** Render the story as one self-contained HTML page. */
export function renderStoryHtml(story, options = {}) {
  const title = story.title || `Session ${story.id ?? ''}`.trim() || 'Session story'
  const summary = options.summary ?? ''
  const redactions = options.redactions ?? null
  const parts = []
  parts.push('<!doctype html>')
  parts.push('<html lang="en">')
  parts.push('<head>')
  parts.push('<meta charset="utf-8">')
  parts.push('<meta name="viewport" content="width=device-width, initial-scale=1">')
  parts.push('<meta name="generator" content="dsh-run-story">')
  parts.push(`<title>${escapeHtml(title)}</title>`)
  parts.push(`<style>${STYLE}</style>`)
  parts.push('</head>')
  parts.push('<body><main>')
  parts.push(`<h1>${escapeHtml(title)}</h1>`)
  parts.push(
    `<p class="sub">${escapeHtml(story.workspace ?? 'workspace hidden')} · ${story.startedAt ? new Date(story.startedAt).toISOString().slice(0, 16).replace('T', ' ') : 'unknown start'}</p>`,
  )
  const stats = [
    ['turns', story.turns],
    ['tool calls', story.tools.length],
    ['duration', formatDuration(story.durationMs)],
    ['tokens', `${story.tokens.input} in / ${story.tokens.output} out`],
    ['files touched', story.files.length],
    ['errors', story.errors],
  ]
  parts.push('<ul class="stats">')
  for (const [label, value] of stats) parts.push(`<li>${escapeHtml(label)}<b>${escapeHtml(value)}</b></li>`)
  parts.push('</ul>')
  if (summary) parts.push(`<p>${escapeHtml(summary)}</p>`)

  parts.push('<h2>What was asked and answered</h2>')
  if (!story.messages.length) {
    parts.push('<p class="sub">No messages were recorded in this session.</p>')
  } else {
    for (const message of story.messages) {
      parts.push(`<div class="msg ${message.role}">`)
      parts.push(`<div class="role">${escapeHtml(message.role)}${message.at ? ` · ${escapeHtml(formatTime(message.at))}` : ''}</div>`)
      parts.push(`<pre>${escapeHtml(message.text)}</pre>`)
      parts.push('</div>')
    }
  }

  parts.push('<h2>Tool calls</h2>')
  if (!story.tools.length) {
    parts.push('<p class="sub">No tool calls in this session.</p>')
  } else {
    parts.push('<table><thead><tr><th>#</th><th>tool</th><th>result</th><th>arguments</th></tr></thead><tbody>')
    story.tools.forEach((tool, index) => {
      const result = tool.ok === null ? 'no result' : tool.ok ? '<span class="ok">ok</span>' : '<span class="bad">error</span>'
      parts.push(
        `<tr><td>${index + 1}</td><td><code>${escapeHtml(tool.name)}</code></td><td>${result}</td><td><pre>${escapeHtml(tool.args.slice(0, 600))}</pre></td></tr>`,
      )
      if (tool.result) parts.push(`<tr><td></td><td colspan="3"><pre>${escapeHtml(tool.result.slice(0, 1200))}</pre></td></tr>`)
    })
    parts.push('</tbody></table>')
  }

  if (story.files.length) {
    parts.push('<h2>Files the session touched</h2>')
    parts.push('<table><thead><tr><th>path</th></tr></thead><tbody>')
    for (const file of story.files) parts.push(`<tr><td><code>${escapeHtml(file)}</code></td></tr>`)
    parts.push('</tbody></table>')
  }

  parts.push('<footer>')
  parts.push(
    `Exported by dsh-run-story from ${story.eventCount} session events. ${
      redactions && redactions.total
        ? `${redactions.total} sensitive value(s) were removed before writing: ${escapeHtml(Object.entries(redactions.counts).filter(([, count]) => count > 0).map(([key, count]) => `${key}×${count}`).join(', '))}.`
        : 'No credential-shaped value, email or absolute path was found by the redactor.'
    }`,
  )
  parts.push('')
  parts.push('This page is offline: it loads no script, no font and no image from anywhere.')
  parts.push('</footer>')
  parts.push('</main></body></html>')
  return parts.join('\n')
}
