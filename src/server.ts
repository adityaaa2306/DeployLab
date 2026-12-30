import { service, release } from './service.ts'
import { postgres } from './store.ts'
const key = process.env.SIGNING_KEY
if (!key) throw Error('Missing signing key')
const db = await postgres('proxy', 15432, true)
const app = service(release.parse(process.env.RELEASE), db, key)
await app.listen({ host: '0.0.0.0', port: 8080 })
process.on('SIGTERM', async () => {
  await app.close()
  await db.close()
})
