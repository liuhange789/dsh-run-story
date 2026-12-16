import os from 'node:os'
import path from 'node:path'

/** Shapes that must never leave the machine in an exported session. */
export const RULES = [
  { name: 'apiKey', re: /\b(sk-[A-Za-z0-9_-]{12,}|npm_[A-Za-z0-9]{20,}|ghp_[A-Za-z0-9]{20,}|gho_[A-Za-z0-9]{20,}|xox[baprs]-[A-Za-z0-9-]{10,}|AKIA[0-9A-Z]{16})\b/g, replacement: '[redacted-key]' },
  { name: 'bearer', re: /\b(Bearer|Basic)\s+[A-Za-z0-9._~+/-]{16,}=*/gi, replacement: '$1 [redacted-token]' },
  { name: 'email', re: /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g, replacement: '[redacted-email]' },
  { name: 'privateKey', re: /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----/g, replacement: '[redacted-private-key]' },
  { name: 'ipv4', re: /\b(?:\d{1,3}\.){3}\d{1,3}\b/g, replacement: '[redacted-ip]' },
  { name: 'longHex', re: /\b[0-9a-f]{32,}\b/gi, replacement: '[redacted-hex]' },
]

/** Absolute paths, replaced with a stable label so the page stays readable. */
export function pathRules(env = process.env) {
  const out = []
  const home = env.USERPROFILE || env.HOME || os.homedir()
  if (home) out.push({ re: new RegExp(escapeRegExp(home).replace(/\\\\/g, '\\\\'), 'gi'), replacement: '<home>' })
  const temp = os.tmpdir()
  if (temp) out.push({ re: new RegExp(escapeRegExp(temp), 'gi'), replacement: '<temp>' })
  out.push({ re: /\b[A-Za-z]:[\\/](?:[^\s"'`<>|]+[\\/])*[^\s"'`<>|]*/g, replacement: '<path>' })
  out.push({ re: /(^|\s)\/(?:Users|home|root|var|tmp|opt|etc)\/[^\s"'`<>)]*/g, replacement: '$1<path>' })
  return out
}

function escapeRegExp(text) {
  return String(text).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

/**
 * Redact one string. Returns the text plus a count per rule so the export can
 * say what it removed instead of claiming to be clean.
 */
export function redactText(text, options = {}) {
  let value = String(text ?? '')
  const counts = Object.fromEntries([...RULES, ...pathRules(options.env)].map((rule) => [rule.name ?? String(rule.re), 0]))
  const apply = (rule, key) => {
    value = value.replace(rule.re, (...args) => {
      counts[key] = (counts[key] ?? 0) + 1
      const replacement = rule.replacement
      if (typeof replacement !== 'string') return replacement
      return replacement.replace(/\$(\d)/g, (_match, index) => args[Number(index)] ?? '')
    })
  }
  for (const rule of RULES) apply(rule, rule.name)
  for (const rule of pathRules(options.env)) apply(rule, rule.name ?? 'path')
  return { text: value, counts, total: Object.values(counts).reduce((sum, count) => sum + count, 0) }
}

/** Redact every string field of a JSON-ish record, recursively. */
export function redactDeep(value, options = {}) {
  const totals = {}
  const walk = (input) => {
    if (typeof input === 'string') {
      const result = redactText(input, options)
      for (const [key, count] of Object.entries(result.counts)) totals[key] = (totals[key] ?? 0) + count
      return result.text
    }
    if (Array.isArray(input)) return input.map(walk)
    if (input && typeof input === 'object') {
      const out = {}
      for (const [key, item] of Object.entries(input)) out[key] = walk(item)
      return out
    }
    return input
  }
  const text = walk(value)
  return { value: text, counts: totals, total: Object.values(totals).reduce((sum, count) => sum + count, 0) }
}

/** Absolute paths found in a text, for the "files touched" section. */
export function extractPaths(text) {
  const out = new Set()
  for (const match of String(text ?? '').match(/\b[A-Za-z]:[\\/][^\s"'`<>|]+/g) ?? []) out.add(match.replace(/[.,;:]+$/, ''))
  return [...out]
}
