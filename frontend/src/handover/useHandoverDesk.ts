import { ref } from 'vue'
import {
  deploymentPageDefs,
  dispatchDeploymentClaim,
  findReceipt as findDeploymentReceipt,
  pageStatus,
  receiveDeploymentClaim,
  resolveDeploymentClaim,
  type Claim as DeploymentClaim,
  type Deployment,
  type DeploymentPageKey,
  type DeploymentReceipt,
} from './deployment'
import { receivingDesks, type Desk } from './ledger'
import { useDeployments } from './useDeployments'

/** 接班办理页里“部署件领取”部分的数据与动作。 */
export function useDeploymentDesk() {
  const { ledger, refresh } = useDeployments()
  const notice = ref('')
  const error = ref('')

  function run<T>(operation: () => T, message: string): T | undefined {
    notice.value = ''
    error.value = ''
    try {
      const value = operation()
      refresh()
      if (!error.value) notice.value = message
      return value
    } catch (cause) {
      error.value = cause instanceof Error ? cause.message : '部署件领取失败'
    }
  }

  function deploymentsFor(desk: string): { deployment: Deployment; claim: DeploymentClaim }[] {
    return ledger.value.deployments.flatMap(deployment =>
      deployment.claims.filter(claim => claim.desk === desk).map(claim => ({ deployment, claim })))
  }

  /** 接班席可自行发起的领取范围：入口齐、已验收、且还没有本席位的待领取请求。 */
  function claimablePages(deployment: Deployment, desk: string): DeploymentPageKey[] {
    return deployment.pages
      .filter(page => pageStatus(deployment, page) === '已验收')
      .map(page => page.key)
      .filter(key => !deployment.claims.some(claim => claim.desk === desk && claim.state === '待领取' && claim.scope.includes(key)))
  }

  function request(deployment: Deployment, desk: string, scope: DeploymentPageKey[]) {
    if (!receivingDesks.includes(desk as Desk)) { error.value = '接班席无效'; return }
    return run(() => dispatchDeploymentClaim(deployment.id, desk as Desk, scope), '领取请求已登记，等待本席位领取')
  }

  function receive(deployment: Deployment, claim: DeploymentClaim) {
    return run(() => receiveDeploymentClaim(deployment.id, claim.id), '已领取并生成部署收货凭据')
  }

  function resolve(deployment: Deployment, claim: DeploymentClaim, next: '已办结' | '已退回', explanation: string) {
    return run(() => resolveDeploymentClaim(deployment.id, claim.id, next, explanation), next === '已办结' ? '领取已办结' : '已退回')
  }

  function receiptOf(claim: DeploymentClaim): DeploymentReceipt | undefined {
    return claim.receiptId ? findDeploymentReceipt(ledger.value, claim.receiptId) : undefined
  }

  const pageName = (key: string) => deploymentPageDefs.find(def => def.key === key)?.label ?? key

  return { ledger, notice, error, refresh, deploymentsFor, claimablePages, request, receive, resolve, receiptOf, pageName }
}
