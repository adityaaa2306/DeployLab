import { readFileSync } from 'node:fs'
import { parse } from 'yaml'
import { flatten } from './values.ts'

export interface Chart {
  version: string
  url: string
  digest: string
  dependencies: { name: string; version: string; condition?: string }[]
  bundled: Record<string, string>
  values: Record<string, { type: string; value?: string | number | boolean }>
}
export function snapshot(version: '0.1.0' | '1.1.0'): Chart {
  return JSON.parse(readFileSync('fixtures/' + version + '.json', 'utf8'))
}
export function analyze(chart: Chart, overrides: Record<string, unknown>) {
  const issues: string[] = []
  const effective = (path: string) =>
    Object.hasOwn(overrides, path) ? overrides[path] : chart.values[path]?.value
  for (const [path, v] of Object.entries(overrides)) {
    const field = Object.hasOwn(chart.values, path) ? chart.values[path] : undefined
    if (!field) issues.push('Undeclared override: ' + path)
    else if (field.type !== 'null' && field.type !== (Array.isArray(v) ? 'array' : typeof v))
      issues.push('Type mismatch: ' + path)
  }
  for (const d of chart.dependencies) {
    if (d.condition && effective(d.condition) === false) continue
    if (chart.bundled[d.name] !== d.version)
      issues.push('Missing dependency or incorrect version: ' + d.name + '@' + d.version)
  }
  if (!effective('redis.enabled') && !effective('externalRedis.enabled'))
    issues.push('No Redis provider')
  for (const path of Object.keys(chart.values)) {
    const v = effective(path)
    if (path.endsWith('.replicaCount') && v === 0) issues.push('Zero replicas: ' + path)
    if (path.endsWith('.image.tag') && v === 'latest') issues.push('Mutable image: ' + path)
    if (path.endsWith('.sslmode') && v === 'disable') issues.push('Database TLS disabled: ' + path)
  }
  return issues
}
export function compare(customer = 'fixtures/customer.yaml') {
  const a = snapshot('0.1.0'),
    b = snapshot('1.1.0')
  const raw = parse(readFileSync(customer, 'utf8'), { maxAliasCount: 0 })
  if (!raw || typeof raw !== 'object' || Array.isArray(raw))
    throw Error('Expected a values mapping')
  const overrides = flatten(raw)
  const changes = [...new Set([...Object.keys(a.values), ...Object.keys(b.values)])]
    .sort()
    .filter((path) => JSON.stringify(a.values[path]) !== JSON.stringify(b.values[path]))
    .map((path) => ({
      path,
      before: a.values[path] ?? null,
      after: b.values[path] ?? null,
      overridden: Object.hasOwn(overrides, path),
    }))
  const describe = ({ values, ...chart }: Chart) => ({
    ...chart,
    issues: analyze({ ...chart, values }, overrides),
  })
  return { baseline: describe(a), candidate: describe(b), changes }
}
export type Diff = ReturnType<typeof compare>
