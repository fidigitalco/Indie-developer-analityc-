// Verifies every locale file has exactly the keys of en.ts with the same {placeholders}.
// Usage: node scripts/check-locales.mjs [code ...]
import { readFileSync, readdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const dir = join(dirname(fileURLToPath(import.meta.url)), '../src/i18n/locales')
const parse = (file) => {
  const src = readFileSync(join(dir, file), 'utf8')
  const out = new Map()
  // 'key': 'value' or "value", possibly on the next line; handles escaped quotes.
  const re = /^\s*'([^']+)':\s*(?:\n\s*)?('(?:[^'\\]|\\.)*'|"(?:[^"\\]|\\.)*")\s*,?\s*$/gm
  for (const m of src.matchAll(re)) out.set(m[1], m[2].slice(1, -1))
  return out
}
const ph = (s) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join(',')
const en = parse('en.ts')
const wanted = process.argv.slice(2)
const files = readdirSync(dir).filter((f) => f !== 'en.ts' && f.endsWith('.ts') && (!wanted.length || wanted.includes(f.slice(0, -3))))
let bad = 0
for (const f of files) {
  const loc = parse(f)
  const missing = [...en.keys()].filter((k) => !loc.has(k))
  const extra = [...loc.keys()].filter((k) => !en.has(k))
  const phBad = [...en.keys()].filter((k) => loc.has(k) && ph(loc.get(k)) !== ph(en.get(k)))
  const same = [...en.keys()].filter((k) => loc.get(k) === en.get(k)).length
  const ok = !missing.length && !extra.length && !phBad.length
  if (!ok) bad++
  console.log(`${ok ? 'OK  ' : 'FAIL'} ${f.padEnd(8)} keys=${loc.size}/${en.size} identical-to-en=${same}` +
    (missing.length ? `\n     missing: ${missing.slice(0, 15).join(', ')}${missing.length > 15 ? ' …' : ''}` : '') +
    (extra.length ? `\n     extra: ${extra.join(', ')}` : '') +
    (phBad.length ? `\n     placeholder mismatch: ${phBad.join(', ')}` : ''))
}
console.log(`en.ts has ${en.size} keys`)
process.exit(bad ? 1 : 0)
