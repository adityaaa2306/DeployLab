import Fastify from 'fastify'
import { createHmac, timingSafeEqual } from 'node:crypto'
import { z } from 'zod'
import type { Store } from './store.ts'

export const release = z.enum(['stable', 'faulty', 'fixed', 'unsafe'])
export type Release = z.infer<typeof release>
export const setup = z.strictObject({
  token: z.enum(['valid', 'expired', 'revoked']),
  scope: z.boolean(),
  interrupt: z.boolean(),
})
export type Setup = z.infer<typeof setup>
const event = z.strictObject({
  id: z.string(),
  delivery: z.string(),
  tenant: z.string(),
  issue: z.string(),
  channel: z.string(),
})
export type Event = z.infer<typeof event>
export interface Receipt {
  success: boolean
  provider?: number
  refreshes: number
  action: string
}

class Account {
  refreshes = 0
  flight?: Promise<void>
  constructor(public state: Setup) {}
  async authorize() {
    if (this.state.token === 'expired') {
      this.flight ??= new Promise<void>((resolve) =>
        setTimeout(() => {
          this.refreshes++
          this.state.token = 'valid'
          resolve()
        }, 15),
      )
      await this.flight
    }
    return this.state.token !== 'revoked'
  }
}
// Isolated lab surface. The setup route deliberately controls a synthetic provider.
export function service(version: Release, store: Store, key: string) {
  let account = new Account({ token: 'valid', scope: true, interrupt: false })
  const app = Fastify({ bodyLimit: 8192 })
  const faulty = version === 'faulty'
  app.get('/ready', async () => ({ ready: true, version }))
  app.post('/setup', async (req) => {
    account = new Account(setup.parse(req.body))
    return { ok: true }
  })
  app.post<{ Body: string }>('/hook', async (req, reply) => {
    const respond = (status: number, action: string, provider?: number) =>
      reply
        .code(status)
        .send({
          success: status === 200,
          refreshes: account.refreshes,
          action,
          provider,
        } satisfies Receipt)
    const expected = createHmac('sha256', key).update(req.body).digest()
    const signature = Buffer.from(String(req.headers['x-signature'] ?? ''), 'hex')
    if (signature.length !== expected.length || !timingSafeEqual(signature, expected))
      return respond(401, 'Signature rejected')
    const parsed = event.safeParse(JSON.parse(req.body))
    if (!parsed.success) return respond(422, 'Tool input rejected')
    const e = parsed.data
    if (e.tenant !== 'acme' || !account.state.scope) return respond(403, 'Policy denied')
    if (account.state.interrupt) {
      account.state.interrupt = false
      return respond(503, 'Interrupted before commit')
    }
    if (!(await account.authorize()))
      return respond(faulty ? 200 : 401, 'Provider rejected consent', 401)
    // The faulty adapter confuses a transport attempt with a logical event.
    const id = faulty ? e.delivery : e.id
    try {
      const inserted = await store.put({
        key: e.tenant + '/' + id,
        channel: e.channel,
        text: 'New GitHub issue: ' + e.issue,
      })
      return respond(200, inserted ? 'Slack message committed' : 'Duplicate suppressed', 200)
    } catch {
      return respond(503, 'Storage unavailable')
    }
  })
  return app
}
