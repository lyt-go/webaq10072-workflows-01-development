import type { EntryRow } from '@/data/types'

export const MODULE = 'filter'
export const ENTITY = '过滤规则'
export const NAME = '过滤规则'
export const OPERATION_TERM = "启用规则"
export const FIELDS = ["规则标识", "匹配模式", "替换策略", "稿件标识", "经手编辑", "登记日期", "备注"]
export const REQUIRED_FIELDS = ["规则标识", "匹配模式", "替换策略"]
export const STATUS_ORDER = ["草稿", "待确认", "已确认", "已撤回"]
export const ACTION_RULES: Record<string, string> = {"启用规则": "已确认", "提交确认": "待确认", "撤回记录": "已撤回"}

export function validate(values: Record<string, string>): string[] {
  const errors: string[] = []
  for (const field of REQUIRED_FIELDS) {
    if (!values[field]?.trim()) errors.push(field)
  }
  // 规则标识校验：字母开头，支持字母数字下划线和连字符
  const ruleId = values['规则标识']?.trim()
  if (ruleId) {
    if (!/^[A-Za-z][A-Za-z0-9_-]{0,63}$/.test(ruleId)) {
      errors.push('规则标识仅支持字母开头加字母数字下划线，长度不超过64字符')
    }
  }
  // 匹配模式校验：正则表达式格式
  const pattern = values['匹配模式']?.trim()
  if (pattern) {
    if (!/^\/.*\/[gimsu]*$/.test(pattern) && !/^\$/.test(pattern)) {
      errors.push('匹配模式需为正则表达式格式(以/开头并以/gi等标志结尾)')
    }
    if (pattern.length < 3) {
      errors.push('匹配模式过短，建议至少3个字符以精确匹配')
    }
  }
  // 替换策略校验
  const strategy = values['替换策略']?.trim()
  const validStrategies = ['replace', 'remove', 'encode', 'strip', 'sanitize', 'escape_html', 'strip_tags', 'remove_attr', 'allowlist']
  if (strategy && !validStrategies.includes(strategy)) {
    errors.push(`替换策略不合法，支持：${validStrategies.join('/')}`)
  }
  return errors
}

export function actionTarget(action: string): string | undefined {
  return ACTION_RULES[action]
}

export function domainSnapshot(rows: EntryRow[]) {
  return {
    module: MODULE,
    entity: ENTITY,
    artifact: `${ENTITY}状态记录`,
    count: rows.length,
    abnormal: rows.filter((row) => row.abnormal).length,
    byStatus: Object.fromEntries(
      STATUS_ORDER.map((status) => [status, rows.filter((row) => row.status === status).length]),
    ),
  }
}

export interface FilterStats {
  totalRules: number
  activeRules: number
  inactiveRules: number
  strategyDistribution: Record<string, number>
  uniquePatterns: number
  avgPatternLength: number
  draftRules: number
  parallelConfirmRate: number
}

export function calculateStats(rows: EntryRow[]): FilterStats {
  const active = rows.filter((row) => row.status === '已确认').length
  const stratMap: Record<string, number> = {}
  for (const row of rows) {
    const s = String(row['替换策略'] ?? '未知')
    stratMap[s] = (stratMap[s] ?? 0) + 1
  }
  const patternLengths = rows
    .map((row) => String(row['匹配模式'] ?? '').length)
    .filter((l) => l > 0)
  return {
    totalRules: rows.length,
    activeRules: active,
    inactiveRules: rows.length - active,
    strategyDistribution: stratMap,
    uniquePatterns: new Set(rows.map((row) => String(row['匹配模式'] ?? ''))).size,
    avgPatternLength: patternLengths.length > 0 ? Math.round(patternLengths.reduce((s, v) => s + v, 0) / patternLengths.length) : 0,
    draftRules: rows.filter((row) => row.status === '草稿').length,
    parallelConfirmRate: rows.length > 0 ? Math.round((active / rows.length) * 100) : 0,
  }
}

export function detectAnomalies(rows: EntryRow[]): { ruleId: string; pattern: string; reason: string; severity: string }[] {
  const anomalies: { ruleId: string; pattern: string; reason: string; severity: string }[] = []
  const ids = new Set<string>()
  for (const row of rows) {
    const ruleId = String(row['规则标识'] ?? '')
    // 重复标识检测
    if (ids.has(ruleId)) {
      anomalies.push({ ruleId, pattern: String(row['匹配模式'] ?? ''), reason: '规则标识重复', severity: 'high' })
    }
    ids.add(ruleId)
    // 模式过短检测
    const pattern = String(row['匹配模式'] ?? '')
    if (pattern.length < 5 && pattern.length > 0) {
      anomalies.push({ ruleId, pattern, reason: '匹配模式过短，可能过于宽泛导致过度替换', severity: 'medium' })
    }
    // 检查是否使用了危险的宽泛匹配
    if (pattern.includes('.*') || pattern.includes('[\\s\\S]*')) {
      anomalies.push({ ruleId, pattern, reason: '使用了贪婪匹配模式，可能影响性能', severity: 'low' })
    }
  }
  return anomalies.sort((a, b) => {
    const order = { high: 0, medium: 1, low: 2 }
    return (order[a.severity as keyof typeof order] ?? 9) - (order[b.severity as keyof typeof order] ?? 9)
  })
}

export function getStrategyDistributionDetail(rows: EntryRow[]): { strategy: string; count: number; active: number; ratio: number }[] {
  const map = new Map<string, { count: number; active: number }>()
  for (const row of rows) {
    const s = String(row['替换策略'] ?? '未知')
    const existing = map.get(s) ?? { count: 0, active: 0 }
    existing.count++
    if (row.status === '已确认') existing.active++
    map.set(s, existing)
  }
  return Array.from(map.entries())
    .map(([strategy, data]) => ({
      strategy,
      count: data.count,
      active: data.active,
      ratio: data.count > 0 ? Math.round((data.active / data.count) * 100) : 0,
    }))
    .sort((a, b) => b.count - a.count)
}

export function groupByEditor(rows: EntryRow[]): { editor: string; rules: number; active: number }[] {
  const map = new Map<string, { count: number; active: number }>()
  for (const row of rows) {
    const editor = String(row['经手编辑'] ?? '未知')
    const existing = map.get(editor) ?? { count: 0, active: 0 }
    existing.count++
    if (row.status === '已确认') existing.active++
    map.set(editor, existing)
  }
  return Array.from(map.entries())
    .map(([editor, data]) => ({ editor, rules: data.count, active: data.active }))
    .sort((a, b) => b.rules - a.rules)
}

export function getRuleByStatusSummary(rows: EntryRow[]): Record<string, number> {
  const summary: Record<string, number> = {}
  for (const status of STATUS_ORDER) {
    summary[status] = rows.filter((row) => row.status === status).length
  }
  return summary
}