<script setup lang="ts">
import { computed, ref } from 'vue'
import { internalReceipt, receivingDesks, receiveHandover, resolveHandover, type Desk } from '@/handover/ledger'
import { useLedger } from '@/handover/useLedger'
import { useDeploymentDesk } from '@/handover/useHandoverDesk'
import { deploymentPageDefs, deploymentReceiptDocument, type Claim as DeploymentClaim, type DeploymentPageKey } from '@/handover/deployment'
import { downloadJson } from '@/handover/download'

const { ledger, notice, error, run } = useLedger()
const deploymentDesk = useDeploymentDesk()
const desk = ref<Desk>('早班')
const selected = ref('')
const explanation = ref('')
const selectedDeployment = ref('')
const deploymentExplanation = ref('')
const transfers = computed(() => ledger.value.handovers.filter(r => r.desk === desk.value))
const active = computed(() => transfers.value.find(r => r.id === selected.value))
const title = (key: string) => ledger.value.materials.find(r => r.id === key)?.title ?? '已归档材料'
const deploymentClaims = computed(() => deploymentDesk.deploymentsFor(desk.value))
const activeDeployment = computed(() => deploymentClaims.value.find(row => row.claim.id === selectedDeployment.value))
const requestedScope = ref<DeploymentPageKey[]>([])
const allDeployments = computed(() => deploymentDesk.ledger.value.deployments.slice().sort((a, b) => b.createdAt.localeCompare(a.createdAt)))
const requestDeploymentId = ref('')
const requestDeployment = computed(() => allDeployments.value.find(row => row.id === requestDeploymentId.value))
const requestable = computed(() => requestDeployment.value ? deploymentDesk.claimablePages(requestDeployment.value, desk.value) : [])

function selectDesk() {
  selected.value = ''
  explanation.value = ''
  selectedDeployment.value = ''
  requestDeploymentId.value = ''
  requestedScope.value = []
}

function startRequest(deploymentId: string) {
  requestDeploymentId.value = deploymentId
  requestedScope.value = deploymentDesk.claimablePages(
    allDeployments.value.find(row => row.id === deploymentId)!, desk.value)
}

function toggleRequested(key: DeploymentPageKey) {
  requestedScope.value = requestedScope.value.includes(key)
    ? requestedScope.value.filter(item => item !== key)
    : [...requestedScope.value, key]
}

function sendRequest() {
  if (!requestDeployment.value) return
  deploymentDesk.request(requestDeployment.value, desk.value, requestedScope.value)
  requestedScope.value = []
  requestDeploymentId.value = ''
}

function resolve(next: '已办结' | '已退回') {
  if (run(() => { resolveHandover(selected.value, next, explanation.value); return true }, '办理结果已登记')) explanation.value = ''
}

async function exportReceipt() {
  const { downloadJson } = await import('@/handover/download')
  run(() => downloadJson('handover-receipt.json', internalReceipt(ledger.value, selected.value)), '内部回执已生成')
}

function selectDeployment(deploymentId: string, claimId: string) {
  selectedDeployment.value = claimId
  deploymentExplanation.value = ''
  deploymentDesk.error.value = ''
  deploymentDesk.notice.value = ''
}

function receiveDeployment(claim: DeploymentClaim) {
  const row = activeDeployment.value
  if (!row) return
  deploymentDesk.receive(row.deployment, claim)
}

async function exportDeploymentReceipt(claim: DeploymentClaim) {
  const receipt = deploymentDesk.receiptOf(claim)
  if (!receipt) { deploymentDesk.error.value = '尚无部署收货凭据'; return }
  try {
    downloadJson(`deployment-receipt-${receipt.number}.json`, deploymentReceiptDocument(receipt))
    deploymentDesk.notice.value = '部署收货凭据已下载'
  } catch (cause) {
    deploymentDesk.error.value = cause instanceof Error ? cause.message : '凭据下载失败'
  }
}

function resolveDeployment(claim: DeploymentClaim, next: '已办结' | '已退回') {
  const row = activeDeployment.value
  if (!row) return
  if (deploymentDesk.resolve(row.deployment, claim, next, deploymentExplanation.value)) deploymentExplanation.value = ''
}
</script>

<template>
  <section class="page handover-page">
    <header class="page-head"><div><h2>接班办理</h2><p class="page-desc">领取已核发材料、核对实收正文，再办结或退回。</p></div></header>
    <label>值守席 <select v-model="desk" @change="selectDesk"><option v-for="name in receivingDesks" :key="name">{{ name }}</option></select></label>
    <ul class="handover-list">
      <li v-for="item in transfers" :key="item.id">
        <button class="btn" @click="selected = item.id; explanation = ''">{{ title(item.materialId) }} · 第 {{ item.revision }} 版</button>
        <span>{{ item.state }}</span>
      </li>
      <li v-if="!transfers.length">这个席位暂无交接</li>
    </ul>
    <section v-if="active" class="handover-card" aria-label="本次交接">
      <h3>{{ title(active.materialId) }} · {{ active.state }}</h3>
      <button v-if="active.state === '待领取'" class="btn primary" @click="run(() => receiveHandover(selected), '已领取材料')">领取材料</button>
      <template v-if="active.receipt">
        <h4>第 {{ active.receipt.revision }} 版实收正文</h4>
        <p class="handover-body">{{ active.receipt.body }}</p>
        <p v-if="active.receipt.source">来源 {{ active.receipt.source.title }} · {{ active.receipt.source.state }}</p>
        <p v-if="active.receipt.resolution">办理说明 {{ active.receipt.resolution }}</p>
        <button class="btn" @click="exportReceipt">下载内部回执</button>
      </template>
      <div v-if="active.state === '已领取'" class="handover-form">
        <label>办理说明 <input v-model="explanation" maxlength="300" /></label>
        <div><button class="btn primary" @click="resolve('已办结')">办结交接</button><button class="btn" @click="resolve('已退回')">退回交接</button></div>
      </div>
    </section>
    <section class="handover-card deployment-desk" aria-label="部署件领取">
      <h3>部署件领取</h3>
      <p class="page-desc">公开部署件按页面分别收货。领取时只认本次范围内的实际验货结果，不沿用其他页面的收货。</p>
      <section aria-label="发起领取请求">
        <label>部署件 <select v-model="requestDeploymentId" @change="startRequest(requestDeploymentId)">
          <option value="">选择已验收的部署件</option>
          <option v-for="item in allDeployments" :key="item.id" :value="item.id">{{ item.label }}</option>
        </select></label>
        <template v-if="requestDeployment">
          <label v-for="def in deploymentPageDefs" :key="def.key" class="scope-item">
            <input type="checkbox" :disabled="!requestable.includes(def.key)" :checked="requestedScope.includes(def.key)" @change="toggleRequested(def.key)" />
            领取{{ def.label }}<span v-if="!requestable.includes(def.key)" class="page-desc">（未验收或无可用请求）</span>
          </label>
          <div class="page-actions">
            <button class="btn primary" type="button" :disabled="!requestedScope.length" @click="sendRequest">发起领取请求</button>
          </div>
        </template>
      </section>
      <ul class="handover-list">
        <li v-for="row in deploymentClaims" :key="row.claim.id">
          <button class="btn" type="button" @click="selectDeployment(row.deployment.id, row.claim.id)">
            {{ row.deployment.label }} · {{ row.claim.scope.map(deploymentDesk.pageName).join('、') }}
          </button>
          <span>{{ row.claim.desk }} · {{ row.claim.state }}</span>
        </li>
        <li v-if="!deploymentClaims.length">这个席位暂无部署件领取</li>
      </ul>
      <section v-if="activeDeployment" class="handover-card" aria-label="本次部署件领取">
        <h4>{{ activeDeployment.deployment.label }} · {{ activeDeployment.claim.state }}</h4>
        <p class="page-desc">领取范围：{{ activeDeployment.claim.scope.map(deploymentDesk.pageName).join('、') }}</p>
        <button v-if="activeDeployment.claim.state === '待领取'" class="btn primary" type="button" @click="receiveDeployment(activeDeployment.claim)">领取并生成凭据</button>
        <template v-if="deploymentDesk.receiptOf(activeDeployment.claim)">
          <h4>部署收货凭据 {{ deploymentDesk.receiptOf(activeDeployment.claim)!.number }}</h4>
          <p class="handover-body">{{ deploymentDesk.receiptOf(activeDeployment.claim)!.pages.map(page => `${page.title}：${page.status}`).join('　') }}</p>
          <p v-if="deploymentDesk.receiptOf(activeDeployment.claim)!.acceptedFiles.length">本次已验收材料：{{ deploymentDesk.receiptOf(activeDeployment.claim)!.acceptedFiles.join('、') }}</p>
          <p v-if="deploymentDesk.receiptOf(activeDeployment.claim)!.pendingFiles.length">仍待处理部分：{{ deploymentDesk.receiptOf(activeDeployment.claim)!.pendingFiles.join('、') }}</p>
          <button class="btn" type="button" @click="exportDeploymentReceipt(activeDeployment.claim)">下载部署收货凭据</button>
        </template>
        <div v-if="activeDeployment.claim.state === '已领取'" class="handover-form">
          <label>办理说明 <input v-model="deploymentExplanation" maxlength="300" /></label>
          <div>
            <button class="btn primary" type="button" @click="resolveDeployment(activeDeployment.claim, '已办结')">办结</button>
            <button class="btn" type="button" @click="resolveDeployment(activeDeployment.claim, '已退回')">退回</button>
          </div>
        </div>
      </section>
      <p v-if="deploymentDesk.notice.value" role="status">{{ deploymentDesk.notice.value }}</p>
      <p v-if="deploymentDesk.error.value" role="alert" class="error-text">{{ deploymentDesk.error.value }}</p>
    </section>
    <p v-if="notice" role="status">{{ notice }}</p>
    <p v-if="error" role="alert" class="error-text">{{ error }}</p>
  </section>
</template>
