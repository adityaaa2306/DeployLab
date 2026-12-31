import { execFileSync, spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { z } from 'zod'
import { accepted } from '../src/engine.ts'

const source = 'https://github.com/adityaaa2306/EcoRouteAI'
const baseline = '529354d0bcec1c015d8c620c0dbcdd5f8cd80e85'
const candidate = 'c0313042a0dfc7924a8a865114147fa7dec4c41f'
const tiers = z.array(z.enum(['light', 'medium', 'heavy']))
const distribution = z.object({
  tiers: z.object({
    light: z.int().optional(),
    medium: z.int().optional(),
    heavy: z.int().optional(),
  }),
  estimate: z.number(),
})
const observation = z.object({
  orphan: z.string(),
  released: z.int(),
  attempt: z.int(),
  sameJob: z.boolean(),
  duplicate: z.boolean(),
  document: z.string(),
  chunks: z.int(),
  routes: tiers,
  indexes: z.array(z.int()),
  normal: distribution,
  tight: distribution,
  clinical: distribution,
  planning: z.string(),
  scheduler: z.string(),
  before: z.string(),
  after: z.string(),
})
const stored = z.record(z.string(), z.object({ status: z.string(), routes: tiers }))
const phases = { baseline, candidate, recheck: baseline }
const policy = { minPassRate: 1, maxFailures: 0 }
mkdirSync('.cache', { recursive: true })
mkdirSync('reports', { recursive: true })
const dir = mkdtempSync('.cache/ecoroute-')
const python = resolve('.cache/eco-env/bin/python')
const probe = resolve('integrations/ecoroute/probe.py')
function invoke(phase: string, action: string) {
  const result = spawnSync(python, ['-I', probe, phase, action], {
    cwd: dir,
    encoding: 'utf8',
    timeout: 30000,
    env: { PATH: process.env.PATH, HOME: resolve(dir), LANG: 'C.UTF-8' },
  })
  if (result.status !== (action === 'claim' ? 73 : 0))
    throw Error('EcoRouteAI probe failed during ' + phase + ' / ' + action)
  if (action !== 'claim') return JSON.parse(result.stdout)
}
try {
  const repo = dir + '/src'
  execFileSync('git', ['init', '-q', repo])
  execFileSync('git', [
    '-C',
    repo,
    'fetch',
    '-q',
    '--depth=1',
    source + '.git',
    baseline,
    candidate,
  ])
  for (const [phase, sha] of Object.entries(phases)) {
    const cwd = dir + '/' + phase
    mkdirSync(cwd)
    const archive = execFileSync('git', ['-C', repo, 'archive', sha, 'backend/src', 'README.md'], {
      maxBuffer: 32 * 1024 * 1024,
    })
    execFileSync('tar', ['-xf', '-'], { cwd, input: archive })
  }
  const digest = createHash('sha256')
    .update(readFileSync(dir + '/candidate/README.md'))
    .digest('hex')
  const expected = new Map<string, string[]>()
  const runs = Object.entries(phases).map(([phase, commit]) => {
    invoke(phase, 'claim')
    const o = observation.parse(invoke(phase, 'recover'))
    const rows = stored.parse(invoke(phase, 'inspect'))
    expected.set(phase, o.routes)
    const intact = [...expected].every(
      ([id, t]) =>
        rows[id]?.status === 'complete' && JSON.stringify(rows[id].routes) === JSON.stringify(t),
    )
    const results = [
      {
        name: 'Compile status preserved',
        passed: o.before === o.planning && o.after === o.planning,
        expected: 'Planning survives a scheduler ETA update',
        observed: o.after,
      },
      {
        name: 'Interrupted job recovered',
        passed: o.orphan === 'processing' && o.released === 1 && o.sameJob && o.attempt === 2,
        expected: 'Release one orphan and reclaim the same job on attempt 2',
        observed:
          o.released +
          ' released · attempt ' +
          o.attempt +
          (o.sameJob ? ' · same job' : ' · different job'),
      },
      {
        name: 'Exclusive queue claim',
        passed: !o.duplicate,
        expected: 'Second worker receives no job',
        observed: o.duplicate ? 'Duplicate claim' : 'No duplicate claim',
      },
      {
        name: 'Document coverage',
        passed:
          o.document === digest &&
          o.chunks > 0 &&
          o.routes.length === o.chunks &&
          o.indexes.length === o.chunks &&
          o.indexes.every((v, i) => v === i),
        expected: 'One ordered route per chunk of the pinned README',
        observed: o.routes.length + ' routes for ' + o.chunks + ' chunks',
      },
      {
        name: 'Budget response',
        passed:
          o.tight.estimate < o.normal.estimate &&
          Object.values(o.tight.tiers).reduce((a, b) => a + (b ?? 0), 0) === o.chunks,
        expected: 'Tighter budget lowers predicted emissions for the same document',
        observed: o.normal.estimate + ' → ' + o.tight.estimate + ' g CO₂e estimated',
      },
      {
        name: 'Clinical routing floor',
        passed: o.clinical.tiers.heavy === o.chunks && o.chunks > 0,
        expected: 'Clinical policy keeps every chunk on Heavy under pressure',
        observed: (o.clinical.tiers.heavy ?? 0) + ' of ' + o.chunks + ' on Heavy',
      },
      {
        name: 'Stored routes retained',
        passed: intact && Object.keys(rows).length === expected.size,
        expected: 'All completed jobs and tier sequences survive a fresh database read',
        observed:
          Object.keys(rows).length +
          ' saved jobs · ' +
          (intact ? 'routes intact' : 'route or status mismatch'),
      },
    ].map((r) => ({ ...r, severity: 'critical' as const }))
    const passed = accepted(results, policy)
    console.log(
      phase,
      commit.slice(0, 7),
      results.filter((r) => r.passed).length + '/' + results.length,
      results.filter((r) => !r.passed).map((r) => r.name),
    )
    return { phase, commit, results, observation: o, stored: rows, passed }
  })
  const blocked = runs.some((r) => !r.passed)
  writeFileSync(
    'reports/ecoroute.json',
    JSON.stringify({ source, document: digest, policy, runs, blocked }, null, 2) + '\n',
  )
  if (blocked) process.exitCode = 1
} finally {
  rmSync(dir, { recursive: true, force: true })
}
