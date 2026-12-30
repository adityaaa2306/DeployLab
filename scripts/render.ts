import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdtempSync, readFileSync, writeFileSync, rmSync, mkdirSync } from 'node:fs'
import { parseAllDocuments } from 'yaml'
import { snapshot } from '../src/chart.ts'

// Never stream Helm output to the terminal. It can contain rendered Secret objects,
// customer-supplied values, or error snippets containing the input.
mkdirSync('.cache', { recursive: true })
const dir = mkdtempSync('.cache/render-')
const values = process.argv[2] ?? 'fixtures/customer.yaml'
function render(version: '0.1.0' | '1.1.0') {
  const { url, digest } = snapshot(version)
  const file = dir + '/composio-' + version + '.tgz'
  const download = spawnSync('curl', ['-fsSL', url, '-o', file])
  if (
    download.status !== 0 ||
    createHash('sha256').update(readFileSync(file)).digest('hex') !== digest
  )
    throw Error('Could not verify public chart ' + version)
  const result = spawnSync('helm', ['template', 'lab', file, '-f', values], {
    encoding: 'utf8',
    maxBuffer: 32 * 1024 * 1024,
  })
  const kinds: Record<string, number> = Object.create(null)
  const errors: string[] = []
  if (result.status !== 0) errors.push('HELM_TEMPLATE_FAILED')
  else
    for (const doc of parseAllDocuments(result.stdout, { prettyErrors: false })) {
      const kind = doc.get('kind')
      const type = typeof kind === 'string' && /^[A-Za-z]{1,50}$/.test(kind) ? kind : 'Unknown'
      if (kind) kinds[type] = (kinds[type] ?? 0) + 1
      for (const error of doc.errors) errors.push(type + ': ' + error.code)
    }
  return {
    version,
    digest,
    resources: Object.values(kinds).reduce((a, b) => a + b, 0),
    kinds,
    errors,
  }
}
try {
  const results = [render('0.1.0'), render('1.1.0')]
  const summary = JSON.stringify(results, null, 2)
  mkdirSync('reports', { recursive: true })
  writeFileSync('reports/render.json', summary + '\n')
  console.log(summary)
  if (results.some((r) => r.errors.length)) process.exitCode = 1
} finally {
  rmSync(dir, { recursive: true, force: true })
}
