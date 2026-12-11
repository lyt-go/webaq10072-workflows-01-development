import { receivingDesks, type Desk } from './ledger'

/**
 * 公开部署件的收货办理。
 *
 * 一份公开发布物通常带两个 HTML 入口：工作台（index.html，打开后是运营概览）
 * 与现场简报（desk.html）。收货时按页面分别验货：工作台要实际打开运营概览并
 * 下载安全报告，现场简报要实际保存后重新打开。两个页面各自留凭据，互不顶替。
 */
export const deploymentPageDefs = [
  {
    key: 'workbench',
    label: '工作台',
    title: '工作台 · 运营概览',
    entry: 'index.html',
    checks: [
      { key: 'opened', label: '已实际打开运营概览' },
      { key: 'report', label: '已实际下载安全报告' },
    ],
  },
  {
    key: 'bulletin',
    label: '现场简报',
    title: '现场简报',
    entry: 'desk.html',
    checks: [
      { key: 'saved', label: '已实际保存现场简报' },
      { key: 'reopened', label: '已重新打开并读到保存内容' },
    ],
  },
] as const

export type DeploymentPageKey = typeof deploymentPageDefs[number]['key']
export type PageStatus = '已验收' | '待处理' | '缺件'
export type ClaimState = '待领取' | '已领取' | '已办结' | '已退回'
export type CheckSource = 'actual' | 'manual'

export type ArtifactFile = { path: string; size: number; digest: string; content?: string; debugMap?: boolean }
export type StoredFile = { path: string; size: number; digest: string; debugMap?: boolean }
export type PageAsset = { path: string; present: boolean; digest: string; size: number }
export type PageCheck = { at: string; source: CheckSource }
export type DeploymentPage = {
  key: DeploymentPageKey
  entry: string
  entryPresent: boolean
  entryDigest: string
  assets: PageAsset[]
  missing: string[]
  fingerprint: string
  materialAt: string
  acceptedAt: string | null
  acceptedNote: string
  checks: Record<string, PageCheck>
}
export type Deployment = {
  id: string
  label: string
  revision: number
  rootUrl: string
  createdAt: string
  updatedAt: string
  files: StoredFile[]
  pages: DeploymentPage[]
  debugMaps: string[]
  claims: Claim[]
  receipts: DeploymentReceipt[]
}
export type Claim = {
  id: string
  desk: Desk
  scope: DeploymentPageKey[]
  state: ClaimState
  createdAt: string
  receivedAt?: string
  receiptId?: string
  resolution?: string
}
export type ReceiptPage = {
  key: DeploymentPageKey
  title: string
  entry: string
  status: PageStatus
  acceptedAt: string | null
  checks: { label: string; at: string; source: CheckSource }[]
  missing: string[]
}
export type ReceiptProgress = { key: DeploymentPageKey; title: string; status: PageStatus }
export type DeploymentReceipt = {
  id: string
  number: string
  deploymentId: string
  label: string
  deploymentRevision: number
  desk: Desk
  scope: DeploymentPageKey[]
  pages: ReceiptPage[]
  acceptedFiles: string[]
  pendingFiles: string[]
  progress: ReceiptProgress[]
  receivedAt: string
  note: string
}
export type DeploymentLedger = {
  version: 1
  deployments: Deployment[]
  receipts: DeploymentReceipt[]
  sequence: number
}

const storageKey = 'inject-filter-desk:deployment:v1'
const now = () => new Date().toISOString()
const id = () => globalThis.crypto?.randomUUID?.() ?? `local-${Date.now()}-${Math.random().toString(36).slice(2)}`

function emptyLedger(): DeploymentLedger {
  return { version: 1, deployments: [], receipts: [], sequence: 0 }
}

export function readDeploymentLedger(): DeploymentLedger {
  const data = localStorage.getItem(storageKey)
  if (!data) return emptyLedger()
  const loaded = JSON.parse(data) as Partial<DeploymentLedger>
  if (loaded.version !== 1 || !Array.isArray(loaded.deployments)) {
    throw new Error('部署收货台账格式无法读取')
  }
  return {
    version: 1,
    deployments: loaded.deployments,
    receipts: Array.isArray(loaded.receipts) ? loaded.receipts : [],
    sequence: typeof loaded.sequence === 'number' ? loaded.sequence : 0,
  }
}

function update<T>(operation: (ledger: DeploymentLedger) => T): T {
  const ledger = readDeploymentLedger()
  const result = operation(ledger)
  localStorage.setItem(storageKey, JSON.stringify(ledger))
  return result
}

function deploymentAt(ledger: DeploymentLedger, key: string) {
  const item = ledger.deployments.find(row => row.id === key)
  if (!item) throw new Error('没有找到此部署件')
  return item
}

export function pageDef(key: DeploymentPageKey) {
  const def = deploymentPageDefs.find(row => row.key === key)
  if (!def) throw new Error('部署页面无效')
  return def
}

export function isDeploymentPageKey(value: string): value is DeploymentPageKey {
  return deploymentPageDefs.some(row => row.key === value)
}

/* ============================ 目录分析 ============================ */

export function normalizePath(input: string): string {
  const parts = input.replace(/\\/g, '/').split('/')
  const stack: string[] = []
  for (const part of parts) {
    if (!part || part === '.') continue
    if (part === '..') {
      if (stack.length) stack.pop()
      continue
    }
    stack.push(part)
  }
  return stack.join('/')
}

function resolveRef(entry: string, ref: string): string | null {
  const value = ref.trim()
  if (!value || /^(?:[a-z][a-z0-9+.-]*:|\/\/|#)/i.test(value)) return null
  const clean = value.split('#')[0].split('?')[0]
  if (!clean) return null
  if (clean.startsWith('/')) return normalizePath(clean)
  const base = entry.includes('/') ? entry.slice(0, entry.lastIndexOf('/')) : ''
  return normalizePath(base ? `${base}/${clean}` : clean)
}

function referencedAssets(entry: string, text: string): string[] {
  const found = new Set<string>()
  const patterns = [
    /<script\b[^>]*\bsrc\s*=\s*["']([^"']+)["']/gi,
    /<link\b[^>]*\bhref\s*=\s*["']([^"']+)["']/gi,
  ]
  for (const pattern of patterns) {
    let match: RegExpExecArray | null
    while ((match = pattern.exec(text)) !== null) {
      const path = resolveRef(entry, match[1])
      if (path) found.add(path)
    }
  }
  return [...found].sort()
}

function fingerprintOf(entryDigest: string, assets: PageAsset[]): string {
  return [entryDigest, ...assets.map(asset => `${asset.path}:${asset.present ? asset.digest : 'MISSING'}:${asset.size}`)].join('|')
}

export function analyzePages(
  files: StoredFile[],
  entryTexts: Partial<Record<DeploymentPageKey, string>>,
  previous?: Map<DeploymentPageKey, DeploymentPage>,
): {
  pages: DeploymentPage[]
  debugMaps: string[]
} {
  const byPath = new Map(files.map(file => [file.path, file]))
  const pages: DeploymentPage[] = deploymentPageDefs.map(def => {
    const entryFile = byPath.get(def.entry)
    const text = entryTexts[def.key] ?? ''
    const before = previous?.get(def.key)
    // 补交时常常只交缺失的脚本/样式，入口本身没有重新提交。只要入口摘要没变，
    // 就沿用上次从入口里解析出的引用清单，避免把缺件误判成“已齐全”。
    const refs = entryFile
      ? (text ? referencedAssets(def.entry, text)
        : before && before.entryDigest === entryFile.digest ? before.assets.map(asset => asset.path) : [])
      : []
    const assets: PageAsset[] = refs.map(path => {
      const file = byPath.get(path)
      return { path, present: Boolean(file), digest: file?.digest ?? '', size: file?.size ?? 0 }
    })
    const missing = assets.filter(asset => !asset.present).map(asset => asset.path)
    const entryDigest = entryFile?.digest ?? ''
    return {
      key: def.key,
      entry: def.entry,
      entryPresent: Boolean(entryFile),
      entryDigest,
      assets,
      missing,
      fingerprint: fingerprintOf(entryDigest, assets),
      materialAt: now(),
      acceptedAt: null,
      acceptedNote: '',
      checks: {},
    }
  })
  const debugMaps = [...new Set(files
    .filter(file => file.debugMap || file.path.endsWith('.map'))
    .map(file => file.path))].sort()
  return { pages, debugMaps }
}

/* ============================ 台账操作 ============================ */

export function listDeployments(): Deployment[] {
  return readDeploymentLedger().deployments.slice().sort((a, b) => b.createdAt.localeCompare(a.createdAt))
}

function stripContent(files: ArtifactFile[]): StoredFile[] {
  const byPath = new Map<string, StoredFile>()
  for (const file of files) byPath.set(file.path, { path: file.path, size: file.size, digest: file.digest, debugMap: file.debugMap })
  return [...byPath.values()].sort((a, b) => a.path.localeCompare(b.path))
}

function entryTextsOf(files: ArtifactFile[]): Partial<Record<DeploymentPageKey, string>> {
  const byPath = new Map(files.map(file => [file.path, file]))
  const texts: Partial<Record<DeploymentPageKey, string>> = {}
  for (const def of deploymentPageDefs) texts[def.key] = byPath.get(def.entry)?.content ?? ''
  return texts
}

function requireLabel(label: string) {
  const value = label.trim()
  if (!value || value.length > 80) throw new Error('部署件名称须为 1 至 80 字符')
  return value
}

export function registerDeployment(
  label: string,
  files: ArtifactFile[],
  rootUrl = '',
): string {
  const name = requireLabel(label)
  const stored = stripContent(files)
  const { pages, debugMaps } = analyzePages(stored, entryTextsOf(files))
  return update(ledger => {
    const deployment: Deployment = {
      id: id(),
      label: name,
      revision: 1,
      // 目录登记时也保留验货地址：文件清单来自目录，实际打开页面走这个地址。
      rootUrl: rootUrl.trim(),
      createdAt: now(),
      updatedAt: now(),
      files: stored,
      pages,
      debugMaps,
      claims: [],
      receipts: [],
    }
    ledger.deployments.push(deployment)
    return deployment.id
  })
}

export type SupplementResult = {
  revision: number
  pages: { key: DeploymentPageKey; preserved: boolean; status: PageStatus }[]
}

/**
 * 补交同一部署件的文件。入口或引用文件没有变化的页面保留此前的验收结果，
 * 变化过的页面回到待处理，必须重新验货。
 */
export function supplementDeployment(key: string, files: ArtifactFile[]): SupplementResult {
  return update(ledger => {
    const deployment = deploymentAt(ledger, key)
    const merged = new Map<string, ArtifactFile>()
    for (const file of deployment.files) merged.set(file.path, { ...file })
    for (const file of files) merged.set(file.path, file)
    const all = [...merged.values()]
    const stored = stripContent(all)
    const previous = new Map(deployment.pages.map(page => [page.key, page]))
    const { pages, debugMaps } = analyzePages(stored, entryTextsOf(all), previous)
    const summary: SupplementResult['pages'] = []
    for (const page of pages) {
      const before = previous.get(page.key)
      const preserved = Boolean(before && before.fingerprint === page.fingerprint)
      if (preserved && before) {
        page.acceptedAt = before.acceptedAt
        page.acceptedNote = before.acceptedNote
        page.checks = { ...before.checks }
        page.materialAt = before.materialAt
      }
      summary.push({ key: page.key, preserved, status: pageStatus({ ...deployment, pages }, page) })
    }
    deployment.files = stored
    deployment.pages = pages
    deployment.debugMaps = debugMaps
    deployment.revision += 1
    deployment.updatedAt = now()
    return { revision: deployment.revision, pages: summary }
  })
}

export function markDeploymentCheck(key: string, pageKey: DeploymentPageKey, checkKey: string, source: CheckSource = 'manual'): void {
  const def = pageDef(pageKey)
  if (!def.checks.some(check => check.key === checkKey)) throw new Error('验货步骤无效')
  return update(ledger => {
    const page = deploymentAt(ledger, key).pages.find(row => row.key === pageKey)
    if (!page) throw new Error('没有找到此部署页面')
    page.checks[checkKey] = { at: now(), source }
  })
}

export function clearDeploymentCheck(key: string, pageKey: DeploymentPageKey, checkKey: string): void {
  return update(ledger => {
    const page = deploymentAt(ledger, key).pages.find(row => row.key === pageKey)
    if (!page) throw new Error('没有找到此部署页面')
    delete page.checks[checkKey]
  })
}

export function pageStatus(deployment: Deployment, page: DeploymentPage): PageStatus {
  if (!page.entryPresent || page.missing.length > 0) return '缺件'
  if (page.acceptedAt) return '已验收'
  return '待处理'
}

export function acceptanceBlockers(deployment: Deployment, page: DeploymentPage): string[] {
  const blockers: string[] = []
  if (deployment.debugMaps.length) blockers.push(`目录含内部调试映射：${deployment.debugMaps.join('、')}`)
  if (!page.entryPresent) blockers.push(`缺少入口 ${page.entry}`)
  if (page.missing.length) blockers.push(`缺少文件：${page.missing.join('、')}`)
  return blockers
}

/** 尚未实际核验的动作，只作为验收说明里的提醒，不阻断登记。 */
export function evidenceGaps(page: DeploymentPage): string[] {
  return pageDef(page.key).checks.filter(check => !page.checks[check.key]).map(check => check.label)
}

export function acceptDeploymentPage(key: string, pageKey: DeploymentPageKey, note: string): void {
  const explanation = note.trim()
  if (explanation.length > 300) throw new Error('验收说明不能超过 300 字符')
  return update(ledger => {
    const deployment = deploymentAt(ledger, key)
    const page = deployment.pages.find(row => row.key === pageKey)
    if (!page) throw new Error('没有找到此部署页面')
    const blockers = acceptanceBlockers(deployment, page)
    if (blockers.length) throw new Error(blockers[0])
    page.acceptedAt = now()
    page.acceptedNote = explanation
    deployment.updatedAt = now()
  })
}

export function revokeDeploymentPage(key: string, pageKey: DeploymentPageKey): void {
  return update(ledger => {
    const deployment = deploymentAt(ledger, key)
    const page = deployment.pages.find(row => row.key === pageKey)
    if (!page) throw new Error('没有找到此部署页面')
    page.acceptedAt = null
    page.acceptedNote = ''
  })
}

/* ============================ 领取与凭据 ============================ */

export function dispatchDeploymentClaim(key: string, desk: Desk, scope: DeploymentPageKey[]): string {
  if (!receivingDesks.includes(desk)) throw new Error('接班席无效')
  const unique = [...new Set(scope)]
  if (!unique.length) throw new Error('请选择要领取的页面')
  for (const pageKey of unique) pageDef(pageKey)
  return update(ledger => {
    const deployment = deploymentAt(ledger, key)
    if (deployment.debugMaps.length) throw new Error(`目录含内部调试映射（${deployment.debugMaps.join('、')}），不能送往公开环境`)
    for (const pageKey of unique) {
      const page = deployment.pages.find(row => row.key === pageKey)
      if (!page) throw new Error('没有找到此部署页面')
      const status = pageStatus(deployment, page)
      if (status === '缺件') throw new Error(`${pageDef(pageKey).title}仍缺文件，不能领取部署`)
      if (status !== '已验收') throw new Error(`${pageDef(pageKey).title}尚未验收，不能领取部署`)
    }
    const claim: Claim = { id: id(), desk, scope: unique, state: '待领取', createdAt: now() }
    deployment.claims.push(claim)
    deployment.updatedAt = now()
    return claim.id
  })
}

function nextReceiptNumber(ledger: DeploymentLedger): { number: string; sequence: number } {
  const sequence = ledger.sequence + 1
  const day = new Date().toISOString().slice(0, 10).replace(/-/g, '')
  return { number: `DR-${day}-${String(sequence).padStart(4, '0')}`, sequence }
}

/**
 * 接班人领取自己发起（或已送到本席位）的请求，并生成部署收货凭据。
 * 凭据只记录本次领取范围内页面的实际验货结果，不沿用其他页面的验收。
 */
export function receiveDeploymentClaim(key: string, claimId: string, note = ''): string {
  return update(ledger => {
    const deployment = deploymentAt(ledger, key)
    const claim = deployment.claims.find(row => row.id === claimId)
    if (!claim) throw new Error('没有找到此领取请求')
    if (claim.state !== '待领取') throw new Error('此领取请求已经受理')
    const { number, sequence } = nextReceiptNumber(ledger)
    ledger.sequence = sequence
    const pages: ReceiptPage[] = claim.scope.map(pageKey => {
      const page = deployment.pages.find(row => row.key === pageKey)
      const def = pageDef(pageKey)
      if (!page) throw new Error('没有找到此部署页面')
      return {
        key: pageKey,
        title: def.title,
        entry: page.entry,
        status: pageStatus(deployment, page),
        acceptedAt: page.acceptedAt,
        checks: def.checks.filter(check => page.checks[check.key]).map(check => ({
          label: check.label,
          at: page.checks[check.key].at,
          source: page.checks[check.key].source,
        })),
        missing: [...page.missing],
      }
    })
    // 本次已验收 = 领取范围内已验收页面的文件；仍待处理 = 部署件其余全部文件
    // （包括未纳入本次领取的页面），两者的并集正好是整份部署件的文件。
    const acceptedFiles = new Set<string>()
    const allFiles = new Set<string>()
    for (const page of pages) {
      if (page.status !== '已验收') continue
      const detail = deployment.pages.find(row => row.key === page.key)!
      for (const file of [detail.entry, ...detail.assets.map(asset => asset.path)]) acceptedFiles.add(file)
    }
    for (const detail of deployment.pages) {
      for (const file of [detail.entry, ...detail.assets.map(asset => asset.path), ...detail.missing]) allFiles.add(file)
    }
    const pendingFiles = new Set([...allFiles].filter(file => !acceptedFiles.has(file)))
    // 标准化的凭据里只留文件路径，方便与目录清单逐条核对。

    const receipt: DeploymentReceipt = {
      id: id(),
      number,
      deploymentId: deployment.id,
      label: deployment.label,
      deploymentRevision: deployment.revision,
      desk: claim.desk,
      scope: [...claim.scope],
      pages,
      acceptedFiles: [...acceptedFiles].sort(),
      pendingFiles: [...pendingFiles].sort(),
      progress: deployment.pages.map(page => ({
        key: page.key,
        title: pageDef(page.key).title,
        status: pageStatus(deployment, page),
      })),
      receivedAt: now(),
      note: note.trim().slice(0, 300),
    }
    deployment.receipts.push(receipt)
    ledger.receipts.push(JSON.parse(JSON.stringify(receipt)))
    claim.state = '已领取'
    claim.receivedAt = receipt.receivedAt
    claim.receiptId = receipt.id
    deployment.updatedAt = now()
    return receipt.id
  })
}

export function resolveDeploymentClaim(key: string, claimId: string, next: '已办结' | '已退回', explanation: string): void {
  const reason = explanation.trim()
  if (!reason || reason.length > 300) throw new Error('办理说明须为 1 至 300 字符')
  return update(ledger => {
    const deployment = deploymentAt(ledger, key)
    const claim = deployment.claims.find(row => row.id === claimId)
    if (!claim) throw new Error('没有找到此领取请求')
    if (claim.state !== '已领取') throw new Error('只有已领取的请求可以办结或退回')
    claim.state = next
    claim.resolution = reason
    const receipt = deployment.receipts.find(row => row.id === claim.receiptId)
    if (receipt) receipt.note = reason
    deployment.updatedAt = now()
  })
}

/* ============================ 收货凭据文档 ============================ */

export function findReceipt(ledger: DeploymentLedger, receiptId: string): DeploymentReceipt | undefined {
  return ledger.receipts.find(row => row.id === receiptId)
}

export function receiptBody(receipt: DeploymentReceipt): string {
  const lines = [
    `部署件：${receipt.label} · 第 ${receipt.deploymentRevision} 版`,
    `领取席位：${receipt.desk}`,
    `凭据编号：${receipt.number}`,
    `领取时刻：${receipt.receivedAt}`,
    '',
    '本次领取范围：',
  ]
  for (const page of receipt.pages) {
    lines.push(`  ${page.title}（${page.entry}）：${page.status}`)
    if (page.acceptedAt) lines.push(`    验收时刻：${page.acceptedAt}`)
    for (const check of page.checks) lines.push(`    已核验：${check.label}（${check.source === 'actual' ? '实际页面核验' : '人工核对'}）`)
    if (page.missing.length) lines.push(`    仍缺文件：${page.missing.join('、')}`)
  }
  lines.push('', '本次已验收材料：')
  lines.push(...(receipt.acceptedFiles.length ? receipt.acceptedFiles.map(file => `  ${file}`) : ['  无']))
  lines.push('', '本次仍待处理部分：')
  lines.push(...(receipt.pendingFiles.length ? receipt.pendingFiles.map(file => `  ${file}`) : ['  无']))
  lines.push('', '部署件整体进度（不并入本次领取）：')
  for (const page of receipt.progress) lines.push(`  ${page.title}：${page.status}`)
  return lines.join('\n')
}

export function deploymentReceiptDocument(receipt: DeploymentReceipt) {
  return {
    version: 1,
    kind: 'deployment-receipt',
    receipt: {
      materialTitle: `${receipt.label} · 部署收货`.slice(0, 80),
      body: receiptBody(receipt),
      revision: Number(receipt.number.split('-').pop()) || 1,
      receivedAt: receipt.receivedAt,
      deploymentReceipt: receipt,
    },
  }
}
