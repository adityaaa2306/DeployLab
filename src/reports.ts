import type { Report } from './engine.ts'
export function xml(value: string) {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
}
export function artifacts(r: Report) {
  const phases = [r.baseline, r.candidate, ...(r.rollback ? [r.rollback] : [])]
  const verdict = r.blocked ? 'BLOCKED' : 'APPROVED'
  const tests: { phase: string; name: string; error: string }[] = phases.flatMap((p) =>
    p.results.map((c) => ({
      phase: p.phase,
      name: c.name,
      error: c.passed
        ? ''
        : c.mismatches
            .map(
              (k) =>
                k +
                ' expected ' +
                Reflect.get(c.expect, k) +
                ' observed ' +
                Reflect.get(c.observed, k),
            )
            .join(', '),
    })),
  )
  tests.push({
    phase: 'gate',
    name: 'Release acceptance',
    error: r.blocked ? (r.reason ?? 'Release blocked by acceptance criteria') : '',
  })
  const junit = junitReport(tests)
  const md = [
    '# DeployLab · ' + verdict,
    '',
    'Synthetic ' +
      r.mode +
      ' run · public charts ' +
      r.diff.baseline.version +
      ' → ' +
      r.diff.candidate.version,
    '',
    'Rollback: ' + (r.reason ?? (r.verified ? 'verified' : 'failed')),
    '',
    ...phases.flatMap((p) => [
      '## ' + p.phase + ' · ' + p.version,
      '',
      'State retained: ' + p.state.intact + ' · ready: ' + p.healthy,
      '',
      ...p.results.flatMap((c) => [
        '- ' + (c.passed ? 'PASS' : 'FAIL') + ' · ' + xml(c.name) + ' (' + c.severity + ')',
        ...(c.diagnosis
          ? [
              '  - ' + c.diagnosis.detail + ' ' + c.diagnosis.fix,
              '  - Expected ' +
                JSON.stringify(c.expect) +
                ' / observed ' +
                JSON.stringify(c.observed),
            ]
          : []),
      ]),
      '',
    ]),
  ].join('\n')
  return { 'report.json': JSON.stringify(r, null, 2), 'junit.xml': junit, 'report.md': md }
}

export function junitReport(tests: { phase: string; name: string; error: string }[]) {
  return (
    '<testsuite name="DeployLab" tests="' +
    tests.length +
    '" failures="' +
    tests.filter((t) => t.error).length +
    '">\n' +
    tests
      .map(
        (t) =>
          '<testcase classname="' +
          xml(t.phase) +
          '" name="' +
          xml(t.name) +
          '">' +
          (t.error ? '<failure message="' + xml(t.error) + '"/>' : '') +
          '</testcase>',
      )
      .join('\n') +
    '\n</testsuite>'
  )
}
