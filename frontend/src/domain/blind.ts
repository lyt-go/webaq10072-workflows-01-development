import type { EntryRow } from '@/data/types'

export const MODULE = 'blind'
export const ENTITY = '盲注检测'
export const NAME = '盲注检测'
export const OPERATION_TERM = '检测盲注'
export const FIELDS = ['注入字符串', '响应特征', '判定结论', '稿件标识', '经手编辑', '登记日期', '备注']
export const REQUIRED_FIELDS = ['注入字符串', '响应特征', '判定结论']
export const STATUS_ORDER = ['草稿', '待确认', '已确认', '已撤回']
export const ACTION_RULES: Record<string, string> = {'检测盲注': '已确认', '提交确认': '待确认', '撤回记录': '已撤回'}

const BLIND_PATTERNS = [
  "' OR '1'='1",
  '" OR "1"="1',
  "1' AND SLEEP(5)",
  '1; WAITFOR DELAY',
  "' OR 1=1--",
  '/**/OR/**/1=1',
  "1' AND 1=CONVERT(int,(SELECT))",
  'admin\'--',
  "' UNION SELECT NULL--",
  "' AND 1=2--",
  "1' ORDER BY 1--",
  '1; DROP TABLE users--',
]
const RESPONSE_INDICATORS = ['timeout', 'error', 'exception', 'data_leak', 'different_length', 'delayed', 'stack_trace', 'syntax_error', 'database_error', 'divulged_data', 'stress_response']

export function validate(values: Record<string, string>): string[] {
  const errors: string[] = []
  for (const field of REQUIRED_FIELDS) { if (!values[field]?.trim()) errors.push(field) }
  const injection = values['注入字符串']?.trim()
  if (injection) {
    if (injection.length < 5) errors.push('注入字符串过短，至少需要5个字符')
    if (injection.length > 1000) errors.push('注入字符串过长')
    if (injection.match(/['"]/) && !BLIND_PATTERNS.some((p) => injection.includes(p.replace(/['"]/g, '')))) {
      errors.push('注入字符串可能不包含已知盲注模式')
    }
  }
  const response = values['响应特征']?.trim()
  if (response) {
    if (!RESPONSE_INDICATORS.some((r) => response.toLowerCase().includes(r))) {
      errors.push('响应特征描述不明确，需包含timeout/error/delayed等指标')
    }
  }
  const conclusion = values['判定结论']?.trim()
  if (conclusion && !['存在注入', '未发现注入', '疑似注入', '误报'].includes(conclusion)) {
    errors.push('判定结论需为 存在注入/未发现注入/疑似注入/误报')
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

export interface BlindStats {
  totalTests: number; foundInjections: number; falsePositives: number; suspectedCount: number
  cleanCount: number; foundRate: number; falsePositiveRate: number
}

export function calculateStats(rows: EntryRow[]): BlindStats {
  const found = rows.filter((r) => String(r['判定结论'] ?? '') === '存在注入').length
  const fp = rows.filter((r) => String(r['判定结论'] ?? '') === '误报').length
  const suspected = rows.filter((r) => String(r['判定结论'] ?? '') === '疑似注入').length
  const clean = rows.filter((r) => String(r['判定结论'] ?? '') === '未发现注入').length
  return {
    totalTests: rows.length, foundInjections: found, falsePositives: fp, suspectedCount: suspected,
    cleanCount: clean,
    foundRate: rows.length > 0 ? Math.round((found / rows.length) * 100) : 0,
    falsePositiveRate: rows.length > 0 ? Math.round((fp / rows.length) * 100) : 0,
  }
}

export function getConclusionDistribution(rows: EntryRow[]): { conclusion: string; count: number; ratio: number }[] {
  const map = new Map<string, number>()
  for (const row of rows) { const c = String(row['判定结论'] ?? '未知'); map.set(c, (map.get(c) ?? 0) + 1) }
  return Array.from(map.entries())
    .map(([conclusion, count]) => ({ conclusion, count, ratio: rows.length > 0 ? Math.round((count / rows.length) * 100) : 0 }))
    .sort((a, b) => b.count - a.count)
}

export function getInjectionPatternDistribution(rows: EntryRow[]): { pattern: string; count: number; found: number }[] {
  const map = new Map<string, { count: number; found: number }>()
  for (const row of rows) {
    const injection = String(row['注入字符串'] ?? '')
    let pattern = '其他'
    for (const bp of BLIND_PATTERNS) {
      if (injection.includes(bp)) { pattern = bp; break }
    }
    const existing = map.get(pattern) ?? { count: 0, found: 0 }
    existing.count++
    if (String(row['判定结论'] ?? '') === '存在注入') existing.found++
    map.set(pattern, existing)
  }
  return Array.from(map.entries())
    .map(([pattern, data]) => ({ pattern, count: data.count, found: data.found }))
    .sort((a, b) => b.count - a.count)
}

export { BLIND_PATTERNS, RESPONSE_INDICATORS }