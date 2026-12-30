import { Worker, NativeConnection } from '@temporalio/worker'
import { fileURLToPath } from 'node:url'
import { postgres } from './store.ts'
const store = await postgres('proxy', 15432, true)
const connection = await NativeConnection.connect({ address: 'temporal:7233' })
const worker = await Worker.create({
  connection,
  taskQueue: 'deploylab',
  workflowsPath: fileURLToPath(new URL('./workflows.ts', import.meta.url)),
  activities: {
    async commit(id: string) {
      await store.put({
        key: 'acme/' + id,
        channel: '#engineering',
        text: 'New GitHub issue: Fix login',
      })
      return process.env.HOSTNAME!
    },
  },
})
await worker.run()
await store.close()
await connection.close()
