/**
 * 页面验货回执。
 *
 * 发布物里的两个入口在真正发生动作时各自留痕：
 *   工作台：打开运营概览、下载安全报告；
 *   现场简报：保存简报、重新打开后读回保存内容。
 * 收货方导入这些页面回执，只把本次实际发生过的动作记为验收依据。
 */
export const evidenceStorageKey = 'inject-filter-desk:page-evidence'

export type EvidenceActionKey = 'opened' | 'report' | 'saved' | 'reopened'
export type PageEvidence = {
  version: 1
  kind: 'page-inspection'
  entry: string
  page: string
  recordedAt: string
  actions: Partial<Record<EvidenceActionKey, string>>
  resources: string[]
}

const actionLabels: Record<EvidenceActionKey, string> = {
  opened: '打开页面',
  report: '下载安全报告',
  saved: '保存简报',
  reopened: '重新打开并读到保存内容',
}

export function evidenceActionLabel(key: EvidenceActionKey): string {
  return actionLabels[key]
}

export function requiredActionsFor(entry: string): EvidenceActionKey[] {
  return entry === 'index.html' ? ['opened', 'report'] : ['saved', 'reopened']
}

function pageNameOf(entry: string): string {
  return entry === 'index.html' ? '工作台 · 运营概览' : '现场简报'
}

function readAll(): Record<string, Partial<Record<EvidenceActionKey, string>>> {
  try {
    const parsed = JSON.parse(localStorage.getItem(evidenceStorageKey) || '{}')
    return parsed && typeof parsed === 'object' ? parsed : {}
  } catch { return {} }
}

export function recordEvidence(action: EvidenceActionKey): void {
  if (typeof window === 'undefined') return
  const entry = currentEntry()
  if (!entry) return
  const all = readAll()
  all[entry] = { ...(all[entry] ?? {}), [action]: new Date().toISOString() }
  try { localStorage.setItem(evidenceStorageKey, JSON.stringify(all)) } catch { /* 存不下也不影响页面 */ }
}

export function currentEntry(): string {
  const leaf = location.pathname.split('/').pop() || ''
  return leaf === 'desk.html' ? 'desk.html' : 'index.html'
}

/** 页面实际加载的同源资源路径，用来核对页面确实来自本次收到的目录。 */
export function loadedResources(): string[] {
  const resources = performance.getEntriesByType('resource')
    .map(entry => entry.name)
    .filter(name => name.startsWith(location.origin))
    .map(name => {
      try { return new URL(name).pathname.replace(/^\/+/, '') } catch { return '' }
    })
    .filter(Boolean)
  return [...new Set(resources)].sort()
}

export function buildPageEvidence(): PageEvidence {
  const entry = currentEntry()
  return {
    version: 1,
    kind: 'page-inspection',
    entry,
    page: pageNameOf(entry),
    recordedAt: new Date().toISOString(),
    actions: readAll()[entry] ?? {},
    resources: loadedResources(),
  }
}

export function downloadPageEvidence(): void {
  const evidence = buildPageEvidence()
  const blob = new Blob([JSON.stringify(evidence, null, 2)], { type: 'application/json;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = `page-inspection-${evidence.entry.replace(/[^\w.-]+/g, '_')}.json`
  document.body.append(anchor)
  anchor.click()
  anchor.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export type EvidenceValidation = {
  entry: string
  actions: Partial<Record<EvidenceActionKey, string>>
  resources: string[]
  missing: EvidenceActionKey[]
  matchedResources: string[]
  unknownResources: string[]
  stale: boolean
}

export function readEvidenceDocument(value: unknown, expectedEntry: string, knownFiles: string[], materialAt: string): EvidenceValidation {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('页面回执格式无法识别')
  const raw = value as Record<string, unknown>
  if (raw.kind !== 'page-inspection' || raw.version !== 1) throw new Error('不是可识别的页面验货回执')
  if (typeof raw.entry !== 'string' || !raw.entry) throw new Error('页面回执缺少入口')
  if (raw.entry !== expectedEntry) throw new Error(`这份回执来自 ${raw.entry}，不能作为 ${expectedEntry} 的验收依据`)
  const actionsRaw = raw.actions && typeof raw.actions === 'object' ? raw.actions as Record<string, unknown> : {}
  const actions: Partial<Record<EvidenceActionKey, string>> = {}
  for (const key of ['opened', 'report', 'saved', 'reopened'] as EvidenceActionKey[]) {
    const at = actionsRaw[key]
    if (typeof at === 'string' && Number.isFinite(Date.parse(at))) actions[key] = new Date(Date.parse(at)).toISOString()
  }
  const resources = Array.isArray(raw.resources)
    ? [...new Set(raw.resources.filter((item): item is string => typeof item === 'string'))].sort()
    : []
  const known = new Set(knownFiles)
  const matchedResources = resources.filter(path => known.has(path))
  const unknownResources = resources.filter(path => !known.has(path) && !path.endsWith('.html'))
  const required = requiredActionsFor(expectedEntry)
  const missing = required.filter(key => !actions[key])
  const latest = Object.values(actions).sort().pop() ?? ''
  const stale = Boolean(latest) && Date.parse(latest) < Date.parse(materialAt)
  return { entry: raw.entry, actions, resources, missing, matchedResources, unknownResources, stale }
}
