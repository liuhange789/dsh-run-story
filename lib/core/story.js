import { redactText, extractPaths } from './redact.js'

const MAX_TEXT = 4000

function timeOf(event) {
  const raw = event?.time ?? event?.data?.time ?? event?.timestamp
  if (typeof raw === 'number') return raw
  if (typeof raw === 'string') {
    const parsed = Date.parse(raw)
    if (!Number.isNaN(parsed)) return parsed
  }
  return null
}

function textOf(message) {
  if (typeof message === 'string') return message
  if (Array.isArray(message)) return message.map(textOf).join('\n')
  if (message && typeof message === 'object') {
    if (typeof message.text === 'string') return message.text
    if (typeof message.content === 'string') return message.content
    if (message.content) return textOf(message.content)
    if (message.message?.content) return textOf(message.message.content)
  }
  return ''
}

function clip(text) {
  const value = String(text ?? '')
  return value.length > MAX_TEXT ? `${value.slice(0, MAX_TEXT)}\n… (${value.length - MAX_TEXT} chars cut)` : value
}

/** Turn raw session events into the story a reader can follow. */
export function buildStory(events, options = {}) {
  const story = {
    id: options.id ?? null,
    workspace: options.workspace ?? null,
    title: options.title ?? null,
    startedAt: null,
    endedAt: null,
    turns: 0,
    steps: 0,
    messages: [],
    tools: [],
    tokens: { input: 0, output: 0 },
    files: [],
    errors: 0,
    eventCount: events.length,
  }
  const paths = new Set()
  for (const event of events) {
    const type = String(event?.type ?? '')
    const at = timeOf(event)
    if (at && (!story.startedAt || at < story.startedAt)) story.startedAt = at
    if (at && (!story.endedAt || at > story.endedAt)) story.endedAt = at
    const data = event?.data ?? {}
    if (type === 'turn/start') story.turns += 1
    else if (type === 'step/start') story.steps += 1
    else if (type === 'user/message') {
      const text = clip(textOf(data.message ?? data.text ?? data))
      story.messages.push({ role: 'user', text, at })
      for (const found of extractPaths(text)) paths.add(found)
    } else if (type === 'assistant/message') {
      const text = clip(textOf(data.message ?? data.text ?? data))
      const usage = data.usage ?? data.message?.usage ?? {}
      story.tokens.input += Number(usage.inputTokens ?? usage.input_tokens ?? 0)
      story.tokens.output += Number(usage.outputTokens ?? usage.output_tokens ?? 0)
      if (text.trim()) story.messages.push({ role: 'assistant', text, at })
    } else if (type === 'tool/call') {
      const name = String(data.name ?? data.tool ?? '(unnamed tool)')
      const args = clip(typeof data.arguments === 'string' ? data.arguments : JSON.stringify(data.arguments ?? {}))
      for (const found of extractPaths(args)) paths.add(found)
      story.tools.push({ name, args, at, ok: null, result: '' })
    } else if (type === 'tool/result') {
      const text = clip(textOf(data.message?.content ?? data.result ?? data.message ?? data))
      const last = [...story.tools].reverse().find((tool) => tool.ok === null)
      const failed = /error|failed|exception/i.test(text.slice(0, 400)) && !/^\s*(ok|success)/i.test(text)
      if (failed) story.errors += 1
      if (last) {
        last.result = text
        last.ok = !failed
      } else {
        story.tools.push({ name: '(result without call)', args: '', at, ok: !failed, result: text })
      }
      for (const found of extractPaths(text)) paths.add(found)
    }
  }
  story.files = [...paths].sort().slice(0, 40)
  story.messages = story.messages.slice(0, 60)
  story.tools = story.tools.slice(0, 80)
  story.durationMs = story.startedAt && story.endedAt ? story.endedAt - story.startedAt : null
  return story
}

/** Redact a whole story in one pass and report what was removed. */
export function redactStory(story, options = {}) {
  let totals = 0
  const counts = {}
  const clean = (text) => {
    const result = redactText(text, options)
    totals += result.total
    for (const [key, count] of Object.entries(result.counts)) counts[key] = (counts[key] ?? 0) + count
    return result.text
  }
  return {
    story: {
      ...story,
      title: story.title ? clean(story.title) : story.title,
      workspace: story.workspace ? clean(story.workspace) : story.workspace,
      messages: story.messages.map((message) => ({ ...message, text: clean(message.text) })),
      tools: story.tools.map((tool) => ({ ...tool, args: clean(tool.args), result: clean(tool.result) })),
      files: story.files.map((file) => clean(file)),
    },
    counts,
    total: totals,
  }
}
