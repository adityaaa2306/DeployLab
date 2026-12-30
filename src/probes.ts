import type { Contract, Observation } from './contracts.ts'
import type { Lab, Log } from './lab.ts'
import type { Diff } from './chart.ts'

export async function probe(
  lab: Lab,
  c: Contract,
  id: string,
  chart: Diff['baseline'],
  log: Log,
): Promise<Observation> {
  const f = c.fault
  if (f === 'overrides' || f === 'dependencies') {
    const issues = chart.issues.filter(
      (i) => i.startsWith('Missing dependency') === (f === 'dependencies'),
    )
    log(
      'Helm',
      'Analyzed composio ' + chart.version + ' • ' + chart.dependencies.length + ' dependencies',
    )
    for (const issue of issues) log('Values', issue)
    return { issues: issues.length }
  }
  const ledger = async () => {
    const rows = (await lab.store.list()).filter((m) => m.key.includes('/' + id + '/'))
    log('Ledger', rows.length + ' Slack message' + (rows.length === 1 ? '' : 's') + ' observed')
    return {
      messages: rows.length,
      payload:
        rows.length > 0 &&
        rows.every(
          (m) =>
            m.key.startsWith('acme/') &&
            m.channel === '#engineering' &&
            m.text === 'New GitHub issue: Fix login',
        ),
    }
  }
  if (f === 'restart') {
    const recovered = await lab.restart(id + '/job', log)
    return { recovered, ...(await ledger()) }
  }
  const token = f === 'race' || f === 'expiry' ? 'expired' : f === 'revoke' ? 'revoked' : 'valid'
  await lab.setup({ token, scope: f !== 'scope', interrupt: f === 'interrupt' })
  log('GitHub', 'Issue opened • Fix login')
  if (token !== 'valid') log('OAuth', 'Token ' + token)
  const send = (event: number, attempt: number) =>
    lab.hook(
      JSON.stringify({
        id: id + '/' + event,
        delivery: id + '/' + event + '/' + attempt,
        issue: 'Fix login',
        tenant: f === 'tenant' ? 'another-org' : 'acme',
        channel: f === 'schema' ? 42 : '#engineering',
      }),
      f === 'tamper',
    )
  const trace = (r: Awaited<ReturnType<typeof send>>) =>
    log(
      'Adapter',
      r.action + ' • HTTP ' + r.status + (r.provider ? ' • upstream ' + r.provider : ''),
    )
  const count = f === 'race' ? 8 : 1
  if (f === 'outage') {
    await lab.cut(true)
    log('Network', 'Storage connection disabled')
  }
  let results
  try {
    results = await Promise.all(Array.from({ length: count }, (_, n) => send(n, 1)))
  } finally {
    if (f === 'outage') await lab.cut(false)
  }
  results.forEach(trace)
  let last = results[0]
  const first = last.status
  if (f === 'retry' || f === 'replay' || (first === 503 && (f === 'interrupt' || f === 'outage'))) {
    log(
      'Fault',
      f === 'retry'
        ? 'Acknowledgment dropped • new delivery ID'
        : f === 'replay'
          ? 'Identical signed request replayed'
          : 'Retry after HTTP 503',
    )
    last = await send(0, f === 'replay' ? 1 : 2)
    results.push(last)
    trace(last)
  }
  return {
    ...(await ledger()),
    deliveries: results.length,
    status: last.status,
    success: last.success,
    provider: last.provider,
    refreshes: Math.max(...results.map((r) => r.refreshes)),
    completed: results.filter((r) => r.success).length,
    ...(['interrupt', 'outage'].includes(f)
      ? { recovered: first === 503 && last.status === 200 }
      : {}),
  }
}
