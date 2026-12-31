import {
  BasicTracerProvider,
  InMemorySpanExporter,
  SimpleSpanProcessor,
} from '@opentelemetry/sdk-trace-base'
import { SpanStatusCode } from '@opentelemetry/api'
import { probes, type Contract, type Suite, type Observation } from './contracts.ts'
import { probe } from './probes.ts'
import type { Lab, Phase } from './lab.ts'
import type { Release } from './service.ts'
import type { Diff } from './chart.ts'
import type { Message } from './store.ts'

export function diagnose(c: Contract, o: Observation) {
  if (c.fault === 'retry' && (o.messages ?? 0) > 1)
    return {
      component: 'Webhook adapter',
      cause: 'Duplicate downstream action',
      detail:
        o.deliveries +
        ' deliveries of one issue produced ' +
        o.messages +
        ' Slack messages after acknowledgment loss.',
      fix: 'Use a tenant-scoped event ID as the durable idempotency key. Commit the receipt and action atomically before acknowledgment.',
    }
  if (o.provider === 401 && o.success)
    return {
      component: 'OAuth adapter',
      cause: 'False success after revocation',
      detail:
        'The provider returned 401 while the adapter reported success (HTTP ' + o.status + ').',
      fix: 'Propagate the denial, invalidate the connection and require renewed consent.',
    }
  if (c.fault === 'overrides' && o.issues)
    return {
      component: 'Helm values',
      cause: 'Incompatible customer configuration',
      detail:
        'The chart check found ' +
        o.issues +
        ' override or deployment risk(s). See the values trace.',
      fix: 'Map removed keys to supported configuration and validate external storage before upgrade.',
    }
  return {
    component: probes[c.fault],
    cause: 'Unexpected workload outcome',
    detail: 'Observed evidence contradicts the contract.',
    fix: 'Compare the first divergent step against baseline and replay the fault in isolation.',
  }
}
export function assess(c: Contract, observed: Observation) {
  const mismatches = Object.keys(c.expect).filter(
    (k) => c.expect[k as keyof Observation] !== observed[k as keyof Observation],
  )
  return {
    ...c,
    group: probes[c.fault],
    observed,
    mismatches,
    passed: !mismatches.length,
    diagnosis: mismatches.length ? diagnose(c, observed) : null,
  }
}
export function accepted(
  rows: Pick<ReturnType<typeof assess>, 'severity' | 'passed'>[],
  policy: Suite['acceptance'],
) {
  const failures = rows.filter((r) => !r.passed)
  return (
    rows.length > 0 &&
    !failures.some((r) => r.severity === 'critical') &&
    failures.length <= policy.maxFailures &&
    (rows.length - failures.length) / rows.length >= policy.minPassRate
  )
}
export function retained(before: Message[], after: Message[]) {
  const index = new Map(after.map((m) => [m.key, m]))
  return before.every(
    (m) => index.get(m.key)?.channel === m.channel && index.get(m.key)?.text === m.text,
  )
}
const labels = { stable: '1.4.0', faulty: '1.5.0-rc.1', fixed: '1.5.0-rc.2', unsafe: '2.0.0-rc.1' }
export async function qualify(lab: Lab, suite: Suite, diff: Diff, candidate: Release = 'faulty') {
  const exporter = new InMemorySpanExporter()
  const provider = new BasicTracerProvider({ spanProcessors: [new SimpleSpanProcessor(exporter)] })
  const tracer = provider.getTracer('deploylab')
  let prior: Message[] = []
  const execute = async (phase: Phase, version: Release) => {
    const live = await lab.deploy(phase, version)
    const persisted = retained(prior, await lab.store.list())
    const chart = phase === 'candidate' ? diff.candidate : diff.baseline
    const results = []
    for (const c of suite.scenarios) {
      const span = tracer.startSpan(c.id, { attributes: { phase, version } })
      const log = (component: string, detail: string) => {
        span.addEvent(component, { detail })
      }
      log('Contract', c.name)
      const observed = await probe(lab, c, phase + '/' + c.id, chart, log)
      const row = assess(c, observed)
      log(
        'Assertion',
        row.passed ? 'All expectations met' : 'Mismatch • ' + row.mismatches.join(', '),
      )
      span.setStatus({ code: row.passed ? SpanStatusCode.OK : SpanStatusCode.ERROR })
      span.end()
      await provider.forceFlush()
      const events = exporter
        .getFinishedSpans()
        .at(-1)!
        .events.map((e, i) => ({
          step: i + 1,
          component: e.name,
          detail: String(e.attributes?.detail),
        }))
      results.push({ ...row, events })
    }
    const saved = await lab.store.list()
    const intact = persisted && retained(prior, saved)
    const state = { intact, previous: prior.length, total: saved.length }
    prior = saved
    return {
      phase,
      version: labels[version],
      chart: chart.version,
      healthy: live === version,
      state,
      results,
      accepted: live === version && intact && accepted(results, suite.acceptance),
    }
  }
  try {
    const baseline = await execute('baseline', 'stable')
    const next = await execute('candidate', candidate)
    // A migration marked forward-only must never be reversed automatically.
    const reason =
      candidate === 'unsafe'
        ? 'Forward-only migration declared. Restore a compatible snapshot before downgrading.'
        : !next.state.intact
          ? 'Durable state changed or disappeared. Halt and reconcile.'
          : null
    const rollback = reason ? null : await execute('rollback', 'stable')
    const verified = Boolean(rollback?.accepted && rollback.results.every((r) => r.passed))
    const blocked = !baseline.accepted || !next.accepted || !verified
    return {
      mode: lab.mode,
      acceptance: suite.acceptance,
      baseline,
      candidate: next,
      rollback,
      reason,
      verified,
      blocked,
      diff,
    }
  } finally {
    await provider.shutdown()
    await lab.close()
  }
}
export type Report = Awaited<ReturnType<typeof qualify>>
export type Result = Report['baseline']['results'][number]
