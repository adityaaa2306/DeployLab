import {
  condition,
  defineQuery,
  defineSignal,
  proxyActivities,
  setHandler,
} from '@temporalio/workflow'
const { commit } = proxyActivities<{ commit(id: string): Promise<string> }>({
  startToCloseTimeout: '10s',
  retry: { maximumAttempts: 3 },
})
export async function dispatch(id: string) {
  let resume = false
  setHandler(defineSignal('resume'), () => {
    resume = true
  })
  setHandler(defineQuery('checkpoint'), () => true)
  await condition(() => resume)
  return await commit(id)
}
