import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'
import { parse } from 'yaml'
import { flatten } from '../src/values.ts'

const sha = 'bec66eda0cc09198ae0391f52e6ff4e3ca1fcaa1'
const pins = {
  '0.1.0': 'c64582de77fedada551ed28b3ad3718f9e7c471b1add06b06d5ac9895240c732',
  '1.1.0': '8c6ff78ca1a459475b7e92249ae3d2da14a2b70c729f6a1a78f41e6a17c90705',
}
for (const [version, digest] of Object.entries(pins)) {
  const file = 'composio-' + version + '.tgz'
  const url =
    'https://raw.githubusercontent.com/ComposioHQ/helm-charts/' + sha + '/helm-release/' + file
  const bytes = process.argv[2]
    ? readFileSync(process.argv[2] + '/' + file)
    : execFileSync('curl', ['-fsSL', url])
  if (createHash('sha256').update(bytes).digest('hex') !== digest)
    throw Error('Chart checksum mismatch')
  const extract = (path: string) =>
    parse(
      execFileSync('tar', ['-xzOf', '-', 'composio/' + path], { input: bytes, encoding: 'utf8' }),
      { uniqueKeys: false },
    )
  const meta = extract('Chart.yaml')
  if (meta.version !== version) throw Error('Incorrect chart version')
  const bundled: Record<string, string> = {}
  for (const path of execFileSync('tar', ['-tzf', '-'], { input: bytes, encoding: 'utf8' }).split(
    '\n',
  )) {
    if (/^composio\/charts\/[^/]+\/Chart.yaml$/.test(path)) {
      const chart = extract(path.slice(9))
      bundled[chart.name] = chart.version
    }
  }
  const defaults = flatten(extract('values.yaml'))
  // Only copy reviewed, non-sensitive scalar defaults. Drop array contents and free text.
  const values = Object.fromEntries(
    Object.entries(defaults).map(([path, value]) => [
      path,
      {
        type: Array.isArray(value) ? 'array' : value === null ? 'null' : typeof value,
        value:
          /\.(image\.tag|enabled|replicaCount|sslmode|backend)$/.test(path) &&
          value !== null &&
          typeof value !== 'object'
            ? value
            : undefined,
      },
    ]),
  )
  writeFileSync(
    'fixtures/' + version + '.json',
    JSON.stringify(
      { version, url, digest, dependencies: meta.dependencies, bundled, values },
      null,
      2,
    ) + '\n',
  )
}
