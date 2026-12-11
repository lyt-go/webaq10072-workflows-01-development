<script setup lang="ts">
import { computed, ref } from 'vue'
import {
  acceptDeploymentPage, acceptanceBlockers, clearDeploymentCheck, deploymentPageDefs, evidenceGaps, markDeploymentCheck,
  deploymentReceiptDocument, dispatchDeploymentClaim, findReceipt as findReceiptIn, isDeploymentPageKey,
  pageStatus, receiveDeploymentClaim, registerDeployment,
  resolveDeploymentClaim, revokeDeploymentPage, supplementDeployment,
  type Claim, type Deployment, type DeploymentPage, type DeploymentPageKey, type StoredFile,
} from '@/handover/deployment'
import { readArtifactFromInput } from '@/handover/artifact'
import { receivingDesks, type Desk } from '@/handover/ledger'
import { useDeployments } from '@/handover/useDeployments'
import { evidenceActionLabel, readEvidenceDocument } from '@/handover/pageEvidence'

const { ledger, notice, error, refresh, run, runAsync } = useDeployments()

const label = ref('')
const rootUrl = ref('')
const pickedFiles = ref<{ path: string; size: number; digest: string; debugMap?: boolean }[]>([])
const pickedLabel = ref('')
const selected = ref('')
const busy = ref(false)
const acceptanceNote = ref('')
const evidenceMessage = ref<Partial<Record<DeploymentPageKey, string>>>({})
const desk = ref<Desk>('发布值守')
const scope = ref<DeploymentPageKey[]>(['bulletin'])
const explanation = ref('')

const deployments = computed(() => ledger.value.deployments.slice().sort((a, b) => b.createdAt.localeCompare(a.createdAt)))
const current = computed(() => deployments.value.find(row => row.id === selected.value))
const pageName = (key: DeploymentPageKey) => deploymentPageDefs.find(row => row.key === key)?.label ?? key
const pageTitle = (key: DeploymentPageKey) => deploymentPageDefs.find(row => row.key === key)?.title ?? key
const statusOf = (deployment: Deployment, page: DeploymentPage) => pageStatus(deployment, page)
const statusClass = (status: string) => status === '已验收' ? 'pass-tag' : status === '缺件' ? 'fail-tag' : 'warn-tag'

function selectDeployment(key: string) {
  selected.value = key
  acceptanceNote.value = ''
  explanation.value = ''
}

async function pickDirectory(event: Event) {
  const input = event.target as HTMLInputElement
  const files = input.files
  if (!files?.length) return
  busy.value = true
  await runAsync(async () => {
    const artifact = await readArtifactFromInput(files)
    pickedFiles.value = artifact.files
    pickedLabel.value = artifact.label
    if (!label.value.trim()) label.value = artifact.label
    return artifact
  }, artifact => `已读取 ${artifact.files.length} 个文件`)
  busy.value = false
  input.value = ''
}

function register() {
  if (!pickedFiles.value.length) { error.value = '请先选择或读取一份部署件目录'; return }
  const key = run(() => registerDeployment(label.value, pickedFiles.value, rootUrl.value), '部署件已登记，等待分页面验货')
  if (key) {
    selected.value = key
    pickedFiles.value = []
    pickedLabel.value = ''
    label.value = ''
    rootUrl.value = ''
  }
}

async function supplement(event: Event) {
  const input = event.target as HTMLInputElement
  const files = input.files
  if (!files?.length || !current.value) return
  busy.value = true
  await runAsync(async () => {
    const artifact = await readArtifactFromInput(files)
    const summary = supplementDeployment(current.value!.id, artifact.files)
    return { count: artifact.files.length, summary }
  }, result => {
    const kept = result.summary.pages.filter(page => page.preserved).map(page => pageName(page.key))
    return `已补交 ${result.count} 个文件（第 ${result.summary.revision} 版）${kept.length ? `；未变化的${kept.join('、')}保留原验收结果` : ''}`
  })
  busy.value = false
  input.value = ''
}

async function importEvidence(page: DeploymentPage, event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  const deployment = current.value
  if (!file || !deployment) return
  evidenceMessage.value = { ...evidenceMessage.value, [page.key]: '' }
  try {
    const raw = JSON.parse(await file.text()) as unknown
    const knownFiles = deployment.files.map(row => row.path)
    const validation = readEvidenceDocument(raw, page.entry, knownFiles, page.materialAt)
    if (validation.stale) throw new Error('这份页面回执早于当前页面材料，需重新打开页面验货')
    if (validation.missing.length) throw new Error(`页面回执还缺：${validation.missing.map(evidenceActionLabel).join('、')}`)
    if (validation.unknownResources.length) throw new Error(`页面加载了本次目录之外的文件：${validation.unknownResources.join('、')}，不能作为本次验收依据`)
    const def = deploymentPageDefs.find(row => row.key === page.key)
    for (const check of def?.checks ?? []) {
      const action = actionForCheck(page.key, check.key)
      if (action && validation.actions[action]) {
        markDeploymentCheck(deployment.id, page.key, check.key, 'actual')
      }
    }
    refresh()
    evidenceMessage.value = {
      ...evidenceMessage.value,
      [page.key]: `已按页面回执核验：${validation.matchedResources.length} 个页面资源与本次目录一致`,
    }
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : '页面回执无法读取'
  } finally {
    input.value = ''
  }
}

function actionForCheck(pageKey: DeploymentPageKey, checkKey: string) {
  const map: Record<string, 'opened' | 'report' | 'saved' | 'reopened'> = {
    'workbench-opened': 'opened', 'workbench-report': 'report',
    'bulletin-saved': 'saved', 'bulletin-reopened': 'reopened',
  }
  return map[`${pageKey}-${checkKey}`]
}

function toggleCheck(page: DeploymentPage, checkKey: string) {
  const deployment = current.value
  if (!deployment) return
  if (page.checks[checkKey]) {
    run(() => clearDeploymentCheck(deployment.id, page.key, checkKey), '已取消该项核对')
  } else {
    run(() => markDeploymentCheck(deployment.id, page.key, checkKey, 'manual'), '已记录核验动作')
  }
}

function accept(page: DeploymentPage) {
  const deployment = current.value
  if (!deployment) return
  const key = deployment.id
  if (run(() => acceptDeploymentPage(key, page.key, acceptanceNote.value), `${pageTitle(page.key)}已登记验收`)) acceptanceNote.value = ''
}

function revoke(page: DeploymentPage) {
  const deployment = current.value
  if (!deployment) return
  run(() => revokeDeploymentPage(deployment.id, page.key), `${pageTitle(page.key)}的验收已撤销`)
}

function dispatch() {
  const deployment = current.value
  if (!deployment) return
  const key = deployment.id
  run(() => dispatchDeploymentClaim(key, desk.value, scope.value), '领取请求已登记，等待接班席领取')
}

function openEntry(path: string) {
  const deployment = current.value
  if (!deployment) return
  const base = deployment.rootUrl || document.baseURI
  let url: string
  try { url = new URL(path, base).href } catch { error.value = '入口地址无法解析，请先填写验货地址'; return }
  window.open(url, '_blank', 'noopener')
}

function claimOf(deployment: Deployment): Claim[] {
  return deployment.claims.slice().sort((a, b) => b.createdAt.localeCompare(a.createdAt))
}

function receive(claim: Claim) {
  const deployment = current.value
  if (!deployment) return
  run(() => receiveDeploymentClaim(deployment.id, claim.id), '已领取并生成部署收货凭据')
}

async function downloadReceipt(deployment: Deployment, claim: Claim) {
  if (!claim.receiptId) return
  const { downloadJson } = await import('@/handover/download')
  const receipt = findReceiptIn(ledger.value, claim.receiptId)
  if (!receipt) { error.value = '尚无部署收货凭据'; return }
  run(() => downloadJson(`deployment-receipt-${receipt.number}.json`, deploymentReceiptDocument(receipt)), '部署收货凭据已生成')
}

function resolve(claim: Claim, next: '已办结' | '已退回') {
  const deployment = current.value
  if (!deployment) return
  if (run(() => resolveDeploymentClaim(deployment.id, claim.id, next, explanation.value), next === '已办结' ? '领取已办结' : '已退回')) explanation.value = ''
}

const receiptHistory = computed(() => ledger.value.receipts.slice().sort((a, b) => b.receivedAt.localeCompare(a.receivedAt)))
const receiptOfClaim = (claim: Claim) => ledger.value.receipts.find(row => row.id === claim.receiptId)
const scopeLabel = (claim: Claim) => claim.scope.map(pageName).join('、')
const candidateFiles = computed<StoredFile[]>(() => current.value?.files ?? [])
const pendingFiles = computed(() => current.value ? current.value.pages.flatMap(page => page.missing) : [])
const pageBlockers = (deployment: Deployment, page: DeploymentPage) => acceptanceBlockers(deployment, page)

function toggleScope(key: DeploymentPageKey) {
  scope.value = scope.value.includes(key) ? scope.value.filter(item => item !== key) : [...scope.value, key]
}

function claimScopeValid() {
  return scope.value.length > 0 && scope.value.every(key => isDeploymentPageKey(key))
}
</script>

<template>
  <section class="page handover-page deployment-page">
    <header class="page-head">
      <div>
        <h2>部署收货</h2>
        <p class="page-desc">接收公开部署件，按页面实际验货，再把收货凭据交给接班席。</p>
      </div>
      <RouterLink class="btn" to="/handover/desk">接班办理</RouterLink>
    </header>

    <section class="handover-card" aria-label="登记部署件">
      <h3>登记公开部署件</h3>
      <p class="page-desc">选择构建目录（或它的临时副本），登记后按工作台、现场简报分别验货；目录不会被修改。</p>
      <label>部署件名称 <input v-model="label" maxlength="80" placeholder="例如 nailing-trail-1211" /></label>
      <label>目录 <input type="file" webkitdirectory multiple :disabled="busy" @change="pickDirectory" /></label>
      <p v-if="pickedLabel">已选目录 {{ pickedLabel }} · {{ pickedFiles.length }} 个文件<span v-if="pickedFiles.some(file => file.debugMap)" class="error-text">（含内部调试映射，不能送往公开环境）</span></p>
      <label>验货地址（临时副本的静态服务地址，用于实际打开页面）<input v-model="rootUrl" placeholder="http://127.0.0.1:4180/" /></label>
      <p class="page-desc">文件清单取自上面的目录；打开页面走验货地址。两者应指向同一份发布物的临时副本。</p>
      <div class="page-actions">
        <button class="btn primary" type="button" :disabled="busy || !pickedFiles.length" @click="register">登记所选目录</button>
      </div>
    </section>

    <ul class="handover-list">
      <li v-for="item in deployments" :key="item.id">
        <button class="btn" type="button" @click="selectDeployment(item.id)">{{ item.label }}</button>
        <span>第 {{ item.revision }} 版 · {{ item.files.length }} 个文件</span>
        <span v-for="page in item.pages" :key="page.key" :class="statusClass(statusOf(item, page))">{{ pageName(page.key) }}：{{ statusOf(item, page) }}</span>
      </li>
      <li v-if="!deployments.length">暂无已登记的部署件</li>
    </ul>

    <section v-if="current" class="handover-card" aria-label="验货与收货">
      <header class="page-head">
        <div>
          <h3>{{ current.label }} · 第 {{ current.revision }} 版</h3>
          <p class="page-desc">共 {{ current.files.length }} 个文件<span v-if="current.rootUrl"> · 验货地址 {{ current.rootUrl }}</span></p>
        </div>
        <label class="inline-file">补交文件 <input type="file" webkitdirectory multiple :disabled="busy" @change="supplement" /></label>
      </header>
      <p v-if="current.debugMaps.length" role="alert" class="error-text">目录含内部调试映射（{{ current.debugMaps.join('、') }}），不能登记为公开部署件，也不能验收。</p>
      <p v-if="pendingFiles.length" class="warn-text">仍缺文件：{{ [...new Set(pendingFiles)].join('、') }}</p>

      <article v-for="page in current.pages" :key="page.key" class="handover-card" :aria-label="`${pageTitle(page.key)}验货`">
        <h4>{{ pageTitle(page.key) }}（{{ page.entry }}）· <span :class="statusClass(statusOf(current, page))">{{ statusOf(current, page) }}</span></h4>
        <p class="page-desc">
          <template v-if="!page.entryPresent">缺少入口文件 {{ page.entry }}，这份部署件打不开该页面。</template>
          <template v-else-if="page.missing.length">入口引用的 {{ page.missing.length }} 个文件没有随目录交齐，页面无法完整运行。</template>
          <template v-else>入口与 {{ page.assets.length }} 个引用文件均已随目录交齐。</template>
        </p>
        <p v-if="page.acceptedAt">验收时刻 {{ new Date(page.acceptedAt).toLocaleString() }}<span v-if="page.acceptedNote"> · {{ page.acceptedNote }}</span></p>
        <ul class="file-list">
          <li v-for="asset in page.assets" :key="asset.path">
            <code>{{ asset.path }}</code>
            <span :class="asset.present ? 'pass-tag' : 'fail-tag'">{{ asset.present ? `${asset.size} B` : '缺件' }}</span>
          </li>
        </ul>
        <div class="page-actions">
          <button class="btn" type="button" @click="openEntry(page.entry)">打开{{ pageName(page.key) }}</button>
          <label class="inline-file">导入页面回执 <input type="file" accept="application/json,.json" @change="importEvidence(page, $event)" /></label>
          <button v-for="check in (deploymentPageDefs.find(def => def.key === page.key)?.checks ?? [])" :key="check.key"
            class="btn" :class="page.checks[check.key] ? 'primary' : ''" type="button"
            :data-check="`${page.key}-${check.key}`" @click="toggleCheck(page, check.key)">
            {{ page.checks[check.key] ? '已核验' : '核对' }}：{{ check.label }}
          </button>
        </div>
        <p class="page-desc">先实际打开该页面完成动作，再导入页面回执核验；也可以手动核对后勾选。</p>
        <p v-if="evidenceMessage[page.key]" role="status">{{ evidenceMessage[page.key] }}</p>
        <p v-if="pageBlockers(current, page).length" class="page-desc">尚不能验收：{{ pageBlockers(current, page).join('；') }}</p>
        <p v-else-if="evidenceGaps(page).length" class="page-desc">验收前建议先完成：{{ evidenceGaps(page).join('、') }}（可手动核对后登记）。</p>
        <label v-if="!page.acceptedAt">验收说明（可选）<input v-model="acceptanceNote" maxlength="300" /></label>
        <div class="page-actions">
          <button v-if="!page.acceptedAt" class="btn primary" type="button" :disabled="pageBlockers(current, page).length > 0" @click="accept(page)">登记{{ pageName(page.key) }}验收</button>
          <button v-else class="btn" type="button" @click="revoke(page)">撤销{{ pageName(page.key) }}验收</button>
        </div>
      </article>

      <section aria-label="领取部署件">
        <h4>交给接班席</h4>
        <label>接班席 <select v-model="desk"><option v-for="name in receivingDesks" :key="name">{{ name }}</option></select></label>
        <label v-for="def in deploymentPageDefs" :key="def.key" class="scope-item">
          <input type="checkbox" :checked="scope.includes(def.key)" @change="toggleScope(def.key)" />
          领取{{ def.label }}
        </label>
        <div class="page-actions">
          <button class="btn primary" type="button" :disabled="!claimScopeValid()" @click="dispatch">登记领取请求</button>
        </div>
        <ul class="handover-list">
          <li v-for="claim in claimOf(current)" :key="claim.id">
            <strong>{{ scopeLabel(claim) }}</strong>
            <span>{{ claim.desk }} · {{ claim.state }}</span>
            <button v-if="claim.state === '待领取'" class="btn" type="button" @click="receive(claim)">领取并生成凭据</button>
            <template v-if="claim.state === '已领取'">
              <button class="btn" type="button" @click="downloadReceipt(current, claim)">下载部署收货凭据</button>
              <label>办理说明 <input v-model="explanation" maxlength="300" /></label>
              <button class="btn primary" type="button" @click="resolve(claim, '已办结')">办结</button>
              <button class="btn" type="button" @click="resolve(claim, '已退回')">退回</button>
            </template>
            <span v-if="claim.resolution">办理说明 {{ claim.resolution }}</span>
            <span v-if="receiptOfClaim(claim)">凭据 {{ receiptOfClaim(claim)!.number }} · 已验收 {{ receiptOfClaim(claim)!.acceptedFiles.length }} 项 · 待处理 {{ receiptOfClaim(claim)!.pendingFiles.length }} 项</span>
          </li>
          <li v-if="!current.claims.length">这个部署件还没有领取请求</li>
        </ul>
      </section>
    </section>

    <section aria-label="部署收货凭据">
      <h3>最近的部署收货凭据</h3>
      <div class="table-scroll">
        <table class="data-table">
          <thead><tr><th>凭据编号</th><th>部署件</th><th>接班席</th><th>领取范围与页面结果</th><th>领取时刻</th></tr></thead>
          <tbody>
            <tr v-for="receipt in receiptHistory" :key="receipt.id">
              <td>{{ receipt.number }}</td>
              <td>{{ receipt.label }} · 第 {{ receipt.deploymentRevision }} 版</td>
              <td>{{ receipt.desk }}</td>
              <td>
                <span v-for="page in receipt.pages" :key="page.key" class="legend-item">{{ page.title }}：{{ page.status }}　</span>
              </td>
              <td>{{ new Date(receipt.receivedAt).toLocaleString() }}</td>
            </tr>
            <tr v-if="!receiptHistory.length"><td colspan="5" class="empty-state">暂无部署收货凭据</td></tr>
          </tbody>
        </table>
      </div>
    </section>

    <p v-if="candidateFiles.length && current" class="page-desc">本次目录共 {{ candidateFiles.length }} 个文件，验收结果只认页面实际核验过的内容。</p>
    <p v-if="notice" role="status">{{ notice }}</p>
    <p v-if="error" role="alert" class="error-text">{{ error }}</p>
  </section>
</template>
