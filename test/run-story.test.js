import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { apply, name, inject } from '../src/index.js'
import { buildStory } from '../src/core/story.js'
import { redactText } from '../src/core/redact.js'

function mockCtx() {
  const commands = new Map()
  const tools = new Map()
  return {
    commands,
    tools,
    log() {},
    commandsApi: {
      register(definition) {
        commands.set(definition.name, definition)
        return () => commands.delete(definition.name)
      },
    },
    toolsApi: {
      register(definition) {
        tools.set(definition.name, definition)
        return () => tools.delete(definition.name)
      },
    },
  }
}

const EVENTS = [
  { type: 'session', seq: 0, time: '2026-12-16T08:00:00.000Z', data: { id: 'session-abc123' } },
  { type: 'turn/start', seq: 1, time: '2026-12-16T08:00:01.000Z', data: {} },
  { type: 'step/start', seq: 2, time: '2026-12-16T08:00:01.100Z', data: {} },
  { type: 'user/message', seq: 3, time: '2026-12-16T08:00:02.000Z', data: { message: { content: 'Clean up C:\\Users\\dev\\work\\project and mail me at dev@example.com' } } },
  {
    type: 'assistant/message',
    seq: 4,
    time: '2026-12-16T08:00:05.000Z',
    data: { message: { content: 'Scanning now.' }, usage: { inputTokens: 1200, outputTokens: 240 } },
  },
  { type: 'tool/call', seq: 5, time: '2026-12-16T08:00:06.000Z', data: { name: 'clean_scan', arguments: { scope: 'home' } } },
  {
    type: 'tool/result',
    seq: 6,
    time: '2026-12-16T08:00:09.000Z',
    data: { message: { content: [{ content: [{ type: 'text', text: 'Found 3 groups. token=sk-livekey1234567890abcdef' }] }] } },
  },
  { type: 'step/end', seq: 7, time: '2026-12-16T08:00:09.500Z', data: {} },
  { type: 'turn/end', seq: 8, time: '2026-12-16T08:00:10.000Z', data: {} },
]

async function makeHome() {
  const home = await mkdtemp(path.join(os.tmpdir(), 'dsh-story-'))
  const dir = path.join(home, 'sessions', '--d-work-project--', 'session-abc123')
  await mkdir(dir, { recursive: true })
  await writeFile(path.join(dir, 'session.jsonl'), `${EVENTS.map((event) => JSON.stringify(event)).join('\n')}\n`)
  return home
}

test('plugin exposes the DSH contract', () => {
  assert.equal(name, 'dsh-run-story')
  assert.deepEqual([...inject], ['tools', 'commands'])
})

test('the redactor removes keys, emails, tokens and absolute paths', () => {
  const result = redactText(
    'key sk-livekey1234567890abcdef mail dev@example.com path C:\\Users\\dev\\work\\project.md ip 10.1.2.3 bearer Bearer abcdefghijklmnopqrstuvwx',
    { env: { USERPROFILE: 'C:\\Users\\dev' } },
  )
  assert.ok(!result.text.includes('sk-livekey'))
  assert.ok(!result.text.includes('dev@example.com'))
  assert.ok(!result.text.includes('10.1.2.3'))
  assert.ok(!result.text.includes('abcdefghijklmnopqrstuvwx'))
  assert.ok(!/C:\\Users\\dev/.test(result.text))
  assert.ok(result.total >= 4)
})

test('events become a story with turns, tools, tokens and files', () => {
  const story = buildStory(EVENTS, { id: 'session-abc123', workspace: 'project' })
  assert.equal(story.turns, 1)
  assert.equal(story.steps, 1)
  assert.equal(story.messages.length, 2)
  assert.equal(story.tools.length, 1)
  assert.equal(story.tools[0].name, 'clean_scan')
  assert.equal(story.tools[0].ok, true)
  assert.deepEqual(story.tokens, { input: 1200, output: 240 })
  assert.ok(story.files.some((file) => file.includes('project')))
  assert.equal(story.durationMs, 10000)
})

test('export writes one offline HTML page with nothing sensitive in it', async () => {
  const home = await makeHome()
  const previous = process.env.DSH_HOME
  process.env.DSH_HOME = home
  try {
    const state = mockCtx()
    const ctx = { ...state, commands: state.commandsApi, tools: state.toolsApi }
    const dispose = apply(ctx, { locale: 'en', offsiteDir: path.join(home, 'plugin-data', 'dsh-run-story') })
    const out = path.join(home, 'exports', 'story.html')

    const result = await state.tools.get('story_export').execute({ session: 'abc123', out, title: 'Cleanup run' }, {})
    assert.match(result, /Exported session/)
    const html = await readFile(out, 'utf8')
    assert.match(html, /<!doctype html>/)
    assert.match(html, /Cleanup run/)
    assert.match(html, /clean_scan/)
    assert.match(html, /1200 in \/ 240 out/)
    assert.ok(!html.includes('sk-livekey'), 'api key must not survive')
    assert.ok(!html.includes('dev@example.com'), 'email must not survive')
    assert.ok(!/C:\\Users\\dev/.test(html), 'absolute path must not survive')
    assert.match(html, /sensitive value\(s\) were removed/)
    assert.ok(!/<script/i.test(html), 'no scripts in an exported page')

    const preview = await state.tools.get('story_redact_preview').execute({ text: 'token sk-livekey1234567890abcdef for dev@example.com' }, {})
    assert.match(preview, /\[redacted-key\]/)
    assert.match(preview, /\[redacted-email\]/)

    const command = await state.commands.get('story').handler({ rawInput: `abc123 --out ${path.join(home, 'exports', 'again.html')}` })
    assert.equal(command.kind, 'success')
    assert.match(command.text, /Exported session/)

    const missing = await state.commands.get('story').handler({ rawInput: 'no-such-session-id' })
    assert.equal(missing.kind, 'error')
    assert.match(missing.text, /No session matches/)

    dispose()
    assert.equal(state.tools.size, 0)
  } finally {
    if (previous === undefined) delete process.env.DSH_HOME
    else process.env.DSH_HOME = previous
    await rm(home, { recursive: true, force: true })
  }
})
