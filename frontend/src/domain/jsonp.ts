import type { EntryRow } from '@/data/types'

export const MODULE = 'jsonp'
export const ENTITY = 'JSONP检查'
export const NAME = 'JSONP检查'
export const OPERATION_TERM = '检查JSONP'
export const FIELDS = ['回调名称', '参数结构', '安全判定', '稿件标识', '经手编辑', '登记日期', '备注']
export const REQUIRED_FIELDS = ['回调名称', '参数结构', '安全判定']
export const STATUS_ORDER = ['草稿', '待确认', '已确认', '已撤回']
export const ACTION_RULES: Record<string, string> = {'检查JSONP': '已确认', '提交确认': '待确认', '撤回记录': '已撤回'}

export function validate(values: Record<string, string>): string[] {
  const errors: string[] = []
  for (const field of REQUIRED_FIELDS) { if (!values[field]?.trim()) errors.push(field) }
  const callback = values['回调名称']?.trim()
  if (callback) {
    if (!/^[A-Za-z_$][A-Za-z0-9_.$[\]]*$/.test(callback)) {
      errors.push('回调名称含非法字符，仅支持字母/数字/下划线/美元符/点号/方括号')
    }
    if (callback.length > 200) errors.push('回调名称过长')
  }
  const params = values['参数结构']?.trim()
  if (params) {
    try {
      const parsed = JSON.parse(params)
      if (typeof parsed !== 'object' || parsed === null) {
        errors.push('参数结构需为有效的JSON对象')
      }
      const str = JSON.stringify(parsed)
      if (str.includes('<script') || str.includes('javascript:') || str.includes('eval(')) {
        errors.push('参数结构包含危险注入代码')
      }
      if (str.length > 10000) errors.push('参数结构数据量过大')
    } catch {
      errors.push('参数结构需为有效JSON格式')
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
  const count = rows.length
  const abnormal = rows.filter((r) => r.abnormal).length
  const byStatus: Record<string, number> = {}
  STATUS_ORDER.forEach((s) => { byStatus[s] = rows.filter((r) => r.status === s).length })
  return { module: MODULE, entity: ENTITY, artifact: ENTITY + '状态记录', count, abnormal, byStatus }
}

export interface JsonpStats { totalEntries: number; safeCount: number; dangerousCount: number; validJsonParams: number; invalidJsonParams: number; uniqueCallbacks: number; safeRate: number }

export function calculateStats(rows: EntryRow[]): JsonpStats {
  const safe = rows.filter((r) => String(r['安全判定'] ?? '') === '安全').length
  let valid = 0
  let invalid = 0
  for (const row of rows) {
    try { JSON.parse(String(row['参数结构'] ?? '{}')); valid++ } catch { invalid++ }
  }
  const uniqueCallbacks = new Set(rows.map((r) => String(r['回调名称'] ?? ''))).size
  return { totalEntries: rows.length, safeCount: safe, dangerousCount: rows.length - safe, validJsonParams: valid, invalidJsonParams: invalid, uniqueCallbacks, safeRate: rows.length > 0 ? Math.round((safe / rows.length) * 100) : 0 }
}

export function detectJsonpThreats(rows: EntryRow[]): { callback: string; threat: string; severity: string }[] {
  return rows.filter((r) => String(r['安全判定'] ?? '') !== '安全').map((r) => {
    const params = String(r['参数结构'] ?? '')
    let threat = '安全判定为危险'
    let severity = 'medium'
    if (params.includes('<script') || params.includes('javascript:')) { threat = '参数包含XSS注入'; severity = 'critical' }
    else if (params.includes('eval(')) { threat = '参数包含eval调用'; severity = 'high' }
    return { callback: String(r['回调名称'] ?? ''), threat, severity }
  })
}

export function getCallbackPrefixDistribution(rows: EntryRow[]): { prefix: string; count: number }[] {
  const map = new Map<string, number>()
  for (const row of rows) {
    const cb = String(row['回调名称'] ?? '')
    let prefix = '其他'
    if (cb.includes('angular.')) prefix = 'Angular'
    else if (cb.includes('jQuery')) prefix = 'jQuery'
    else if (cb.startsWith('jsonp')) prefix = 'jsonp'
    else if (cb.startsWith('callback')) prefix = 'callback'
    else if (cb.includes('.')) prefix = '自定义(含点号)'
    else if (cb.startsWith('_')) prefix = '下划线开头'
    map.set(prefix, (map.get(prefix) ?? 0) + 1)
  }
  return Array.from(map.entries()).map(([prefix, count]) => ({ prefix, count })).sort((a, b) => b.count - a.count)
}