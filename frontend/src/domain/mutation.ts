import type { EntryRow } from '@/data/types'

export const MODULE = 'mutation'
export const ENTITY = 'DOM变更'
export const NAME = 'DOM变更'
export const OPERATION_TERM = '确认变更'
export const FIELDS = ['变更类型', '目标元素', '安全判定', '稿件标识', '经手编辑', '登记日期', '备注']
export const REQUIRED_FIELDS = ['变更类型', '目标元素', '安全判定']
export const STATUS_ORDER = ['草稿', '待确认', '已确认', '已撤回']
export const ACTION_RULES: Record<string, string> = {'确认变更': '已确认', '提交确认': '待确认', '撤回记录': '已撤回'}

const MUTATION_TYPES = ['attributes', 'characterData', 'childList', 'subtree']
const SENSITIVE_ELEMENTS = ['html', 'head', 'body', 'script', 'iframe', 'object', 'embed', 'link', 'meta', 'base', 'style', 'title', 'noscript']
const DANGEROUS_ATTR_CHANGES = ['src', 'href', 'action', 'formaction', 'srcdoc', 'data', 'innerHTML', 'outerHTML']

export function validate(values: Record<string, string>): string[] {
  const errors: string[] = []
  for (const field of REQUIRED_FIELDS) { if (!values[field]?.trim()) errors.push(field) }
  const mType = values['变更类型']?.trim()
  if (mType) {
    if (!MUTATION_TYPES.includes(mType)) {
      errors.push('变更类型不合法(支持:attributes/childList/characterData/subtree)')
    }
  }
  const elem = values['目标元素']?.trim()
  if (elem) {
    if (SENSITIVE_ELEMENTS.includes(elem.toLowerCase())) {
      errors.push('目标元素"' + elem + '"为敏感DOM节点，需重点关注')
    }
    if (elem.length > 200) errors.push('目标元素名称过长')
    if (elem.startsWith('#')) {
      const id = elem.substring(1)
      if (id.length < 2) errors.push('目标元素ID过短')
    }
  }
  const verdict = values['安全判定']?.trim()
  if (verdict && !['安全', '危险', '需审核'].includes(verdict)) {
    errors.push('安全判定需为 安全/危险/需审核')
  }
  return errors
}

export function actionTarget(action: string): string | undefined { return ACTION_RULES[action] }

export function domainSnapshot(rows: EntryRow[]) {
  const count = rows.length; const abnormal = rows.filter((r) => r.abnormal).length
  const byStatus: Record<string, number> = {}
  STATUS_ORDER.forEach((s) => { byStatus[s] = rows.filter((r) => r.status === s).length })
  return { module: MODULE, entity: ENTITY, artifact: ENTITY + '状态记录', count, abnormal, byStatus }
}

export interface MutationStats {
  totalEntries: number; safeCount: number; dangerousCount: number
  attrChanges: number; childChanges: number; charDataChanges: number; subtreeChanges: number
  sensitiveElementChanges: number; safeRate: number
}

export function calculateStats(rows: EntryRow[]): MutationStats {
  const safe = rows.filter((r) => String(r['安全判定'] ?? '') === '安全').length
  const attr = rows.filter((r) => String(r['变更类型'] ?? '') === 'attributes').length
  const child = rows.filter((r) => String(r['变更类型'] ?? '') === 'childList').length
  const charData = rows.filter((r) => String(r['变更类型'] ?? '') === 'characterData').length
  const subtree = rows.filter((r) => String(r['变更类型'] ?? '') === 'subtree').length
  const sensitive = rows.filter((r) => SENSITIVE_ELEMENTS.includes(String(r['目标元素'] ?? '').toLowerCase())).length
  return {
    totalEntries: rows.length, safeCount: safe, dangerousCount: rows.length - safe,
    attrChanges: attr, childChanges: child, charDataChanges: charData, subtreeChanges: subtree,
    sensitiveElementChanges: sensitive, safeRate: rows.length > 0 ? Math.round((safe / rows.length) * 100) : 0,
  }
}

export function getMutationTypeDistribution(rows: EntryRow[]): { type: string; count: number; safeRate: number }[] {
  const map = new Map<string, { count: number; safe: number }>()
  for (const row of rows) {
    const t = String(row['变更类型'] ?? '未知')
    const isS = String(row['安全判定'] ?? '') === '安全'
    const e = map.get(t) ?? { count: 0, safe: 0 }
    e.count++; if (isS) e.safe++; map.set(t, e)
  }
  return Array.from(map.entries())
    .map(([type, data]) => ({ type, count: data.count, safeRate: data.count > 0 ? Math.round((data.safe / data.count) * 100) : 0 }))
    .sort((a, b) => b.count - a.count)
}

export function getSensitiveElementChanges(rows: EntryRow[]): { element: string; type: string; verdict: string }[] {
  return rows.filter((r) => SENSITIVE_ELEMENTS.includes(String(r['目标元素'] ?? '').toLowerCase()))
    .map((r) => ({
      element: String(r['目标元素'] ?? ''),
      type: String(r['变更类型'] ?? ''),
      verdict: String(r['安全判定'] ?? ''),
    }))
    .sort((a, b) => b.element.localeCompare(a.element))
}

export function detectMutationAnomalies(rows: EntryRow[]): { element: string; type: string; reason: string }[] {
  const anomalies: { element: string; type: string; reason: string }[] = []
  for (const row of rows) {
    const elem = String(row['目标元素'] ?? '').toLowerCase()
    const mType = String(row['变更类型'] ?? '')
    const verdict = String(row['安全判定'] ?? '')
    if (verdict === '危险') {
      anomalies.push({ element: String(row['目标元素'] ?? ''), type: mType, reason: '安全判定为危险' })
    } else if (SENSITIVE_ELEMENTS.includes(elem)) {
      anomalies.push({ element: String(row['目标元素'] ?? ''), type: mType, reason: '变更了敏感DOM元素:' + elem })
    }
  }
  return anomalies
}

export function getElementTagDistribution(rows: EntryRow[]): { tag: string; count: number }[] {
  const map = new Map<string, number>()
  for (const row of rows) {
    const elem = String(row['目标元素'] ?? '')
    let tag = elem
    const dotIndex = elem.indexOf('.')
    const hashIndex = elem.indexOf('#')
    if (dotIndex >= 0) tag = elem.substring(0, dotIndex)
    else if (hashIndex >= 0) tag = elem.substring(0, hashIndex)
    if (!tag) tag = '未知'
    map.set(tag, (map.get(tag) ?? 0) + 1)
  }
  return Array.from(map.entries()).map(([tag, count]) => ({ tag, count })).sort((a, b) => b.count - a.count)
}

export { MUTATION_TYPES }