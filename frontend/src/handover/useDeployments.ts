import { onMounted, onUnmounted, ref } from 'vue'
import { readDeploymentLedger, type DeploymentLedger } from './deployment'

export function useDeployments() {
  const ledger = ref<DeploymentLedger>({ version: 1, deployments: [], receipts: [], sequence: 0 })
  const error = ref('')
  const notice = ref('')
  function refresh() {
    try { ledger.value = readDeploymentLedger() }
    catch (cause) { error.value = cause instanceof Error ? cause.message : '无法读取部署收货台账' }
  }
  function run<T>(operation: () => T, message: string): T | undefined {
    notice.value = ''
    error.value = ''
    try {
      const value = operation()
      refresh()
      if (!error.value) notice.value = message
      return value
    } catch (cause) {
      error.value = cause instanceof Error ? cause.message : '部署收货办理失败'
    }
  }
  async function runAsync<T>(operation: () => Promise<T>, message: (value: T) => string): Promise<T | undefined> {
    notice.value = ''
    error.value = ''
    try {
      const value = await operation()
      refresh()
      if (!error.value) notice.value = message(value)
      return value
    } catch (cause) {
      error.value = cause instanceof Error ? cause.message : '部署收货办理失败'
    }
  }
  onMounted(() => { refresh(); window.addEventListener('storage', refresh) })
  onUnmounted(() => window.removeEventListener('storage', refresh))
  return { ledger, notice, error, refresh, run, runAsync }
}
