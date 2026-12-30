import { describe, it, expect } from 'vitest'
import { analyze, compare, snapshot } from '../src/chart.ts'
import { suiteSchema, loadSuite } from '../src/contracts.ts'
import { accepted, assess, qualify, retained } from '../src/engine.ts'
import { fixture } from '../src/lab.ts'
import { artifacts } from '../src/reports.ts'
import { flatten } from '../src/values.ts'

const suite = loadSuite()
const diff = compare()
const migrated = compare('fixtures/migrated.yaml')
describe('chart evidence', () => {
  it('observes a removed override in real defaults', () => {
    expect(diff.baseline.issues).toEqual([])
    expect(diff.candidate.issues).toEqual(['Undeclared override: minio.enabled'])
    expect(diff.changes.find((c) => c.path === 'minio.enabled')).toMatchObject({
      before: { type: 'boolean', value: false },
      after: null,
      overridden: true,
    })
    expect(migrated.candidate.issues).toEqual([])
  })
  it('checks conditional dependency and exact package version', () => {
    const chart = snapshot('1.1.0')
    chart.bundled = {}
    const missing = analyze(chart, {}).join()
    expect(missing).toContain('temporal@0.68.1')
    expect(missing).not.toContain('redis@')
    expect(analyze(chart, { 'redis.enabled': true }).join()).toContain('redis@17.11.3')
  })
  it('detects type changes, external provider loss and zero replicas without values in evidence', () => {
    const issues = analyze(
      snapshot('1.1.0'),
      flatten({
        apollo: { replicaCount: 0 },
        externalRedis: { enabled: false },
        redis: { enabled: false },
        frontend: { replicaCount: 'sensitive' },
      }),
    ).join()
    expect(issues).toContain('Type mismatch')
    expect(issues).toContain('Zero replicas')
    expect(issues).toContain('No Redis provider')
    expect(issues).not.toContain('sensitive')
  })
})
describe('release gate', () => {
  it('qualifies healthy controls while catching independent failure evidence', async () => {
    const r = await qualify(fixture(), suite, diff)
    expect(r.baseline.accepted).toBe(true)
    expect(r.candidate.healthy).toBe(true)
    expect(r.candidate.results.filter((c) => !c.passed).map((c) => c.id)).toEqual([
      'lost-ack',
      'consent',
      'customer',
    ])
    expect(r.candidate.results[0].observed.messages).toBe(2)
    expect(r.candidate.results[1].observed).toMatchObject({
      provider: 401,
      success: true,
      messages: 0,
    })
    expect(r.verified).toBe(true)
    expect(r.rollback?.state.previous).toBe(r.candidate.state.total)
    expect(r.blocked).toBe(true)
    expect(artifacts(r)['junit.xml']).toContain('failures="4"')
  })
  it('passes a corrected adapter and migrated values', async () => {
    const r = await qualify(fixture(), suite, migrated, 'fixed')
    expect(r.blocked).toBe(false)
    expect(r.candidate.results.find((c) => c.fault === 'race')?.observed).toMatchObject({
      refreshes: 1,
      messages: 8,
      completed: 8,
    })
  })
  it('replays deterministically including traces', async () => {
    const small = { ...suite, scenarios: suite.scenarios.slice(0, 5) }
    expect(artifacts(await qualify(fixture(), small, diff))).toEqual(
      artifacts(await qualify(fixture(), small, diff)),
    )
  })
  it('refuses to downgrade after a forward-only migration', async () => {
    const r = await qualify(fixture(), suite, migrated, 'unsafe')
    expect(r.blocked).toBe(true)
    expect(r.reason).toMatch(/Forward-only/)
    expect(r.rollback).toBeNull()
  })
  it('rejects lost or modified state, even at equal row counts', () => {
    const row = { key: 'event', channel: '#eng', text: 'before' }
    expect(retained([row], [{ ...row, text: 'after' }])).toBe(false)
    expect(retained([row], [])).toBe(false)
  })
  it('stops automatic rollback on data loss', async () => {
    const lab = fixture()
    const list = lab.store.list.bind(lab.store)
    const deploy = lab.deploy.bind(lab)
    lab.deploy = async (phase, v) => {
      if (phase === 'candidate')
        lab.store.list = async () => (await list()).filter((m) => !m.key.includes('baseline'))
      return deploy(phase, v)
    }
    const r = await qualify(lab, suite, migrated, 'fixed')
    expect(r.reason).toMatch(/state/)
    expect(r.rollback).toBeNull()
  })
  it('enforces critical invariants even under permissive thresholds', () => {
    const fail = assess(suite.scenarios[0], {})
    const policy = { maxFailures: 1, minPassRate: 0 }
    expect(accepted([fail], policy)).toBe(false)
    expect(accepted([{ ...fail, severity: 'medium' }], policy)).toBe(true)
    expect(accepted([{ ...fail, severity: 'medium' }], { ...policy, minPassRate: 0.95 })).toBe(
      false,
    )
  })
  it('honors modified expectations and escapes JUnit names', async () => {
    const c = { ...suite.scenarios[0], name: 'A & "B"', expect: { messages: 3, deliveries: 2 } }
    const r = await qualify(fixture(), { ...suite, scenarios: [c] }, diff)
    expect(r.verified).toBe(false)
    expect(artifacts(r)['junit.xml']).toContain('A &amp; &quot;B&quot;')
  })
  it('rejects ambiguous, empty, or vacuous definitions', () => {
    const c = suite.scenarios[0]
    for (const scenarios of [
      [],
      [c, c],
      [{ ...c, expect: {} }],
      [{ ...c, fault: 'typo' }],
      [{ ...c, expect: { typo: true } }],
    ]) {
      expect(suiteSchema.safeParse({ ...suite, scenarios }).success).toBe(false)
    }
  })
})
