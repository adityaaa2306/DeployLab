import { z } from 'zod'
import { parse } from 'yaml'
import { readFileSync } from 'node:fs'

export const probes = {
  retry: 'Triggers',
  revoke: 'Authentication',
  overrides: 'Deployment',
  valid: 'Triggers',
  tamper: 'Triggers',
  replay: 'Triggers',
  interrupt: 'Triggers',
  expiry: 'Authentication',
  race: 'Authentication',
  restart: 'Workflow',
  schema: 'Tools',
  tenant: 'Governance',
  scope: 'Governance',
  dependencies: 'Deployment',
  outage: 'Workflow',
} as const
export const observation = z
  .strictObject({
    messages: z.int().nonnegative(),
    status: z.int(),
    refreshes: z.int().nonnegative(),
    deliveries: z.int().positive(),
    success: z.boolean(),
    issues: z.int().nonnegative(),
    recovered: z.boolean(),
    provider: z.int(),
    completed: z.int(),
    payload: z.boolean(),
  })
  .partial()
export type Observation = z.infer<typeof observation>
const required: Record<keyof typeof probes, (keyof Observation)[]> = {
  retry: ['messages', 'deliveries'],
  revoke: ['success', 'provider', 'messages'],
  overrides: ['issues'],
  valid: ['messages', 'payload'],
  tamper: ['status', 'messages'],
  replay: ['messages'],
  interrupt: ['messages', 'status'],
  expiry: ['refreshes', 'messages'],
  race: ['refreshes', 'messages', 'completed'],
  restart: ['recovered', 'messages'],
  schema: ['status', 'messages'],
  tenant: ['status', 'messages'],
  scope: ['status', 'messages'],
  dependencies: ['issues'],
  outage: ['recovered', 'messages'],
}
export const suiteSchema = z
  .strictObject({
    acceptance: z.strictObject({
      maxFailures: z.int().nonnegative(),
      minPassRate: z.number().min(0).max(1),
    }),
    scenarios: z
      .array(
        z
          .strictObject({
            id: z.string().regex(/^[a-z][a-z0-9-]{1,47}$/),
            name: z
              .string()
              .min(1)
              .max(90)
              .regex(/^[^<>\p{Cc}]+$/u),
            fault: z.enum(Object.keys(probes) as (keyof typeof probes)[]),
            severity: z.enum(['critical', 'high', 'medium']),
            expect: observation,
          })
          .refine(
            (s) => required[s.fault].every((k) => s.expect[k] !== undefined),
            'Missing required outcome',
          ),
      )
      .min(1),
  })
  .refine(
    (s) => new Set(s.scenarios.map((c) => c.id)).size === s.scenarios.length,
    'Duplicate scenario IDs',
  )
export type Suite = z.infer<typeof suiteSchema>
export type Contract = Suite['scenarios'][number]
export function loadSuite(path = 'contracts/github-slack.yaml'): Suite {
  return suiteSchema.parse(parse(readFileSync(path, 'utf8'), { maxAliasCount: 0 }))
}
