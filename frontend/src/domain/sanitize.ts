import type { EntryRow } from '@/data/types'

export const MODULE = 'sanitize'; export const ENTITY = '净化记录'; export const NAME = '净化记录'; export const OPERATION_TERM = "记录净化"
export const FIELDS = ["输入片段", "命中规则", "净化结果", "稿件标识", "经手编辑", "登记日期", "备注"]
export const REQUIRED_FIELDS = ["输入片段", "命中规则", "净化结果"]
export const STATUS_ORDER = ["草稿", "待确认", "已确认", "已撤回"]
export const ACTION_RULES: Record<string, string> = {"记录净化": "已确认", "提交确认": "待确认", "撤回记录": "已撤回"}

export function validate(values: Record<string, string>): string[] {
  const errors: string[] = []
  for (const field of REQUIRED_FIELDS) { if (!values[field]?.trim()) errors.push(field) }
  const input = values['输入片段']?.trim()
  if (input) {
    if (input.length < 3) errors.push('输入片段过短，至少需要3个字符')
    if (input.length > 10000) errors.push('输入片段过长，超过10000字符限制')
  }
  const rule = values['命中规则']?.trim()
  if (rule) {
    if (rule.length < 2) errors.push('命中规则标识过短')
    if (!/^[A-Za-z0-9_-]+$/.test(rule)) errors.push('命中规则标识格式无效')
  }
  const result = values['净化结果']?.trim()
  if (result && input === result) {
    errors.push('净化结果与输入片段相同，可能净化未生效')
  }
  if (input && result && result.length > input.length * 2) {
    errors.push('净化结果异常增长，可能存在注入')
  }
  return errors
}

export function actionTarget(action: string): string | undefined { return ACTION_RULES[action] }

export function domainSnapshot(rows: EntryRow[]) {
  return { module: MODULE, entity: ENTITY, artifact: `${ENTITY}状态记录`, count: rows.length, abnormal: rows.filter((row) => row.abnormal).length, byStatus: Object.fromEntries(STATUS_ORDER.map((status) => [status, rows.filter((row) => row.status === status).length])) }
}

export interface SanitizeStats {
  totalRecords: number; cleanedRecords: number; uncleanedRecords: number
  uniqueRules: number; avgInputLength: number; avgOutputLength: number
  sanitizeRate: number; falseNegativeRate: number; confirmedRate: number
}

export function calculateStats(rows: EntryRow[]): SanitizeStats {
  const cleaned = rows.filter((row) => {
    const input = String(row['输入片段'] ?? ''); const result = String(row['净化结果'] ?? '')
    return input !== result && result.length > 0
  }).length
  const falseNegatives = rows.filter((row) => {
    const input = String(row['输入片段'] ?? ''); const result = String(row['净化结果'] ?? '')
    return input === result && input.length > 0
  }).length
  const inputLengths = rows.map((row) => String(row['输入片段'] ?? '').length).filter((l) => l > 0)
  const outputLengths = rows.map((row) => String(row['净化结果'] ?? '').length)
  return {
    totalRecords: rows.length, cleanedRecords: cleaned, uncleanedRecords: rows.length - cleaned,
    uniqueRules: new Set(rows.map((row) => String(row['命中规则'] ?? ''))).size,
    avgInputLength: inputLengths.length > 0 ? Math.round(inputLengths.reduce((s, v) => s + v, 0) / inputLengths.length) : 0,
    avgOutputLength: outputLengths.length > 0 ? Math.round(outputLengths.reduce((s, v) => s + v, 0) / outputLengths.length) : 0,
    sanitizeRate: rows.length > 0 ? Math.round((cleaned / rows.length) * 100) : 0,
    falseNegativeRate: rows.length > 0 ? Math.round((falseNegatives / rows.length) * 100) : 0,
    confirmedRate: rows.length > 0 ? Math.round((rows.filter((r) => r.status === '已确认').length / rows.length) * 100) : 0,
  }
}

export function getRuleHitDistribution(rows: EntryRow[]): { rule: string; count: number; sanitizeRate: number; falseNegativeRate: number }[] {
  const map = new Map<string, { count: number; sanitized: number; falseNeg: number }>()
  for (const row of rows) {
    const rule = String(row['命中规则'] ?? '未知')
    const input = String(row['输入片段'] ?? ''); const result = String(row['净化结果'] ?? '')
    const existing = map.get(rule) ?? { count: 0, sanitized: 0, falseNeg: 0 }
    existing.count++
    if (input !== result && result.length > 0) existing.sanitized++
    if (input === result && input.length > 0) existing.falseNeg++
    map.set(rule, existing)
  }
  return Array.from(map.entries()).map(([rule, data]) => ({
    rule, count: data.count,
    sanitizeRate: data.count > 0 ? Math.round((data.sanitized / data.count) * 100) : 0,
    falseNegativeRate: data.count > 0 ? Math.round((data.falseNeg / data.count) * 100) : 0,
  })).sort((a, b) => b.count - a.count)
}

export function detectFalseNegatives(rows: EntryRow[]): { input: string; result: string; rule: string; reason: string }[] {
  return rows.filter((row) => {
    const input = String(row['输入片段'] ?? ''); const result = String(row['净化结果'] ?? '')
    return input === result && input.length > 0
  }).map((row) => ({
    input: String(row['输入片段'] ?? '').substring(0, 80),
    result: String(row['净化结果'] ?? '').substring(0, 80),
    rule: String(row['命中规则'] ?? ''),
    reason: '疑似未净化：输入与结果相同',
  }))
}

export function getDateDistribution(rows: EntryRow[]): { date: string; count: number; cleaned: number }[] {
  const map = new Map<string, { count: number; cleaned: number }>()
  for (const row of rows) {
    const date = String(row['登记日期'] ?? '')
    const input = String(row['输入片段'] ?? ''); const result = String(row['净化结果'] ?? '')
    const existing = map.get(date) ?? { count: 0, cleaned: 0 }
    existing.count++
    if (input !== result && result.length > 0) existing.cleaned++
    map.set(date, existing)
  }
  return Array.from(map.entries()).map(([date, data]) => ({ date, count: data.count, cleaned: data.cleaned })).sort((a, b) => a.date.localeCompare(b.date))
}

export function analyzeSanitizeEffectiveness(rows: EntryRow[]): { effective: boolean; confidence: number; recommendation: string } {
  const stats = calculateStats(rows)
  if (stats.totalRecords === 0) return { effective: false, confidence: 0, recommendation: '无记录' }
  if (stats.sanitizeRate >= 80 && stats.falseNegativeRate <= 10) {
    return { effective: true, confidence: stats.sanitizeRate, recommendation: '净化效果优秀，规则覆盖全面' }
  }
  if (stats.falseNegativeRate > 20) {
    return { effective: false, confidence: 100 - stats.falseNegativeRate, recommendation: '存在大量漏杀，需补充过滤规则' }
  }
  return { effective: stats.sanitizeRate >= 50, confidence: stats.sanitizeRate, recommendation: '净化效果一般，建议优化规则' }
}