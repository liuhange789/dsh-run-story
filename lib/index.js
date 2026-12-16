import path from 'node:path'
import { mkdir, writeFile } from 'node:fs/promises'
import { createI18n } from './kit/i18n.js'
import { pluginDataDir, sessionsRoot } from './kit/paths.js'
import { createLogger, registerCommand, registerTool } from './kit/host.js'
import { listSessions, readSessionEvents, resolveSession } from './kit/sessionlog.js'
import { buildStory, redactStory } from './core/story.js'
import { redactText } from './core/redact.js'
import { renderStoryHtml } from './core/html.js'
import { en, zh } from './i18n.js'

export const name = 'dsh-run-story'
export const inject = ['tools', 'commands']

const DEFAULT_CONFIG = {
  locale: 'auto',
  offsiteDir: '',
  redact: true,
  maxMessages: 60,
}

export function apply(ctx, config = {}) {
  const settings = { ...DEFAULT_CONFIG, ...config }
  const t = createI18n({ en, zh }, { locale: settings.locale }).t
  const log = createLogger(ctx, name)
  const dataDir = settings.offsiteDir || pluginDataDir(name)
  const disposers = []

  const exportSession = async (options = {}) => {
    const session = await resolveSession(options.session, process.env)
    if (!session) {
      const available = (await listSessions(process.env, { limit: 5 })).map((item) => item.id).join(', ')
      throw new Error(
        options.session
          ? t('sessionMissing', { id: options.session, available: available || '—' })
          : t('noSession', { root: sessionsRoot() }),
      )
    }
    const events = await readSessionEvents(session.file)
    if (!events.length) throw new Error(t('emptySession', { id: session.id }))
    const rawStory = buildStory(events, {
      id: session.id,
      workspace: session.workspace,
      title: options.title ?? null,
    })
    const shouldRedact = options.redact ?? settings.redact
    const { story, counts, total } = shouldRedact
      ? redactStory(rawStory, { env: process.env })
      : { story: rawStory, counts: {}, total: 0 }
    const html = renderStoryHtml(story, { summary: options.summary, redactions: { counts, total } })
    const target = options.out
      ? path.resolve(options.out)
      : path.join(dataDir, 'exports', `story-${session.id.replace(/[^A-Za-z0-9._-]/g, '_')}.html`)
    if (!target.toLowerCase().endsWith('.html')) throw new Error(t('outInvalid', { path: target }))
    await mkdir(path.dirname(target), { recursive: true })
    await writeFile(target, html, 'utf8')
    log.info(`exported ${session.id} → ${target} (${total} redactions)`)
    const lines = [t('headline', { id: session.id, file: target, kb: Math.max(1, Math.round(Buffer.byteLength(html) / 1024)) })]
    lines.push(t('stats', { events: story.eventCount, tools: story.tools.length, messages: story.messages.length, redactions: total }))
    lines.push(total ? t('redactionCounts', { counts: formatCounts(counts) }) : t('redactionNone'))
    lines.push('', t('openHint'))
    return { text: lines.join('\n'), file: target, story, counts, total }
  }

  const preview = (text) => {
    const result = redactText(String(text ?? ''), { env: process.env })
    const counts = result.total ? t('previewCounts', { total: result.total, counts: formatCounts(result.counts) }) : t('previewNone')
    return [t('preview', { count: String(text ?? '').length }), '', '```', result.text, '```', '', counts].join('\n')
  }

  const parseExportOptions = (raw) => {
    const tokens = raw.split(/\s+/).filter(Boolean)
    const options = {}
    let index = 0
    while (index < tokens.length) {
      const token = tokens[index]
      if (token === '--out') {
        options.out = tokens[index + 1]
        index += 2
        continue
      }
      if (token === '--raw') {
        options.raw = true
        index += 1
        continue
      }
      if (!token.startsWith('--') && !options.session) options.session = token
      index += 1
    }
    return options
  }

  disposers.push(
    registerCommand(ctx, {
      name: 'story',
      description: 'Export one session as a single offline HTML page with keys, emails and absolute paths stripped.',
      input: '[session] [--out file.html] [--raw]',
      handler: async (raw) => {
        if (!raw.trim()) return t('usage')
        const options = parseExportOptions(raw)
        return (await exportSession({ ...options, redact: options.raw ? false : undefined })).text
      },
    }),
  )

  disposers.push(
    registerTool(ctx, {
      name: 'story_export',
      description:
        'Export one DSH session as a single offline HTML page: what was asked, what was answered, every tool call with its result, files touched, duration and token cost. API keys, tokens, emails, IPs and absolute paths are stripped before anything is written. Use for a tutorial, a bug report or a shareable record of how a task was done.',
      parameters: {
        type: 'object',
        additionalProperties: false,
        properties: {
          session: { type: 'string', description: 'Session id or prefix; default is the newest session' },
          out: { type: 'string', description: 'Output .html path; default is the plugin data directory' },
          title: { type: 'string', description: 'Page title, e.g. "How I cleaned a 4 GB profile"' },
          summary: { type: 'string', description: 'One paragraph to show under the title' },
          redact: { type: 'boolean', description: 'Strip keys, emails and paths, default true' },
        },
      },
      async execute(args) {
        return (await exportSession({ session: args.session, out: args.out, title: args.title, summary: args.summary, redact: args.redact })).text
      },
    }),
  )

  disposers.push(
    registerTool(ctx, {
      name: 'story_redact_preview',
      description:
        'Show exactly what the redactor would remove from a piece of text before it goes into an export: API keys, bearer tokens, private keys, emails, IPs and absolute paths. Use when the user wants to paste a log or prompt into a public page and needs to know what would leak.',
      parameters: {
        type: 'object',
        additionalProperties: false,
        properties: {
          text: { type: 'string', description: 'Text to preview' },
        },
        required: ['text'],
      },
      async execute(args) {
        return preview(args.text)
      },
    }),
  )

  return () => {
    for (const dispose of disposers) {
      try {
        dispose?.()
      } catch {
        // Disposal is best effort.
      }
    }
  }
}

function formatCounts(counts) {
  return Object.entries(counts)
    .filter(([, count]) => count > 0)
    .map(([key, count]) => `${key}×${count}`)
    .join(', ')
}
