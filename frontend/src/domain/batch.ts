import type { EntryRow } from '@/data/types'

export const MODULE = 'batch'
export const ENTITY = '批量审核'
export const NAME = '批量审核'
export const OPERATION_TERM = "批量审核"
export const FIELDS = ["审批范围", "审批结果", "审批时刻", "稿件标识", "经手编辑", "登记日期", "备注"]
export const REQUIRED_FIELDS = ["审批范围", "审批结果", "审批时刻"]
export const STATUS_ORDER = ["草稿", "待确认", "已确认", "已撤回"]
export const ACTION_RULES: Record<string, string> = {"批量审核": "已确认", "提交确认": "待确认", "撤回记录": "已撤回"}

const APPROVAL_RESULTS = ['通过', '驳回', '部分通过', '需修改', '加签']
const REVIEW_SCOPES = ['全部规则', '过滤规则', '白名单项', '净化记录', '转义规则', '事件属性', 'URL解析', 'DOM携带', '样式注入', 'SVG审查', 'MathML审查', 'DOM变更', '模板注入', '属性检查', '注释审查', 'JSONP检查', '盲注检测', '风险评分']

export function validate(values: Record<string, string>): string[] {
  const errors: string[] = []
  for (const field of REQUIRED_FIELDS) { if (!values[field]?.trim()) errors.push(field) }
  const scope = values['审批范围']?.trim()
  if (scope && !REVIEW_SCOPES.includes(scope)) {
    errors.push(`审批范围不合法，支持：${REVIEW_SCOPES.slice(0, 5).join('/')}等`)
  }
  const result = values['审批结果']?.trim()
  if (result && !APPROVAL_RESULTS.includes(result)) {
    errors.push('审批结果不合法(支持:通过/驳回/部分通过/需修改/加签)')
  }
  const timeStr = values['审批时刻']?.trim()
  if (timeStr) {
    const parsed = Date.parse(timeStr)
    if (isNaN(parsed)) errors.push('审批时刻格式无效(需为ISO日期格式)')
    if (parsed > Date.now() + 3600000) errors.push('审批时刻不能是未来时间')
  }
  return errors
}

export function actionTarget(action: string): string | undefined { return ACTION_RULES[action] }

export function domainSnapshot(rows: EntryRow[]) {
  return { module: MODULE, entity: ENTITY, artifact: `${ENTITY}状态记录`, count: rows.length, abnormal: rows.filter((row) => row.abnormal).length, byStatus: Object.fromEntries(STATUS_ORDER.map((status) => [status, rows.filter((row) => row.status === status).length])) }
}

export interface BatchStats {
  totalBatches: number; approvedBatches: number; rejectedBatches: number
  partialApprovals: number; avgReviewTime: number; approvalRate: number
  uniqueScopes: number; mostCommonScope: string; rejectRate: number
  dayDistribution: { date: string; count: number }[]
}

export function calculateStats(rows: EntryRow[]): BatchStats {
  const approved = rows.filter((row) => String(row['审批结果'] ?? '') === '通过').length
  const rejected = rows.filter((row) => String(row['审批结果'] ?? '') === '驳回').length
  const partial = rows.filter((row) => String(row['审批结果'] ?? '') === '部分通过').length
  const times = rows.map((row) => { const timeStr = String(row['审批时刻'] ?? ''); const parsed = Date.parse(timeStr); return isNaN(parsed) ? null : parsed }).filter((t): t is number => t !== null).sort((a, b) => a - b)
  let avgTime = 0
  if (times.length >= 2) { const diffs: number[] = []; for (let i = 1; i < times.length; i++) diffs.push(times[i] - times[i - 1]); avgTime = Math.round(diffs.reduce((s, v) => s + v, 0) / diffs.length / 1000) }
  const scopeCounts = new Map<string, number>()
  for (const row of rows) { const scope = String(row['审批范围'] ?? ''); scopeCounts.set(scope, (scopeCounts.get(scope) ?? 0) + 1) }
  let mostCommonScope = ''; let maxCount = 0
  for (const [scope, count] of scopeCounts) { if (count > maxCount) { mostCommonScope = scope; maxCount = count } }
  const dateMap = new Map<string, number>()
  for (const row of rows) { const date = String(row['登记日期'] ?? ''); dateMap.set(date, (dateMap.get(date) ?? 0) + 1) }
  return {
    totalBatches: rows.length, approvedBatches: approved, rejectedBatches: rejected,
    partialApprovals: partial, avgReviewTime: avgTime,
    approvalRate: rows.length > 0 ? Math.round((approved / rows.length) * 100) : 0,
    uniqueScopes: scopeCounts.size, mostCommonScope,
    rejectRate: rows.length > 0 ? Math.round((rejected / rows.length) * 100) : 0,
    dayDistribution: Array.from(dateMap.entries()).map(([date, count]) => ({ date, count })).sort((a, b) => a.date.localeCompare(b.date)),
  }
}

export function getApprovalDistribution(rows: EntryRow[]): { result: string; count: number; ratio: number }[] {
  const map = new Map<string, number>()
  for (const row of rows) { const r = String(row['审批结果'] ?? '未知'); map.set(r, (map.get(r) ?? 0) + 1) }
  return Array.from(map.entries()).map(([result, count]) => ({ result, count, ratio: rows.length > 0 ? Math.round((count / rows.length) * 100) : 0 })).sort((a, b) => b.count - a.count)
}

export function getScopeSummary(rows: EntryRow[]): { scope: string; count: number; approved: number; rejected: number }[] {
  const map = new Map<string, { count: number; approved: number; rejected: number }>()
  for (const row of rows) {
    const scope = String(row['审批范围'] ?? '未知')
    const isApproved = String(row['审批结果'] ?? '') === '通过'
    const isRejected = String(row['审批结果'] ?? '') === '驳回'
    const existing = map.get(scope) ?? { count: 0, approved: 0, rejected: 0 }
    existing.count++; if (isApproved) existing.approved++; if (isRejected) existing.rejected++
    map.set(scope, existing)
  }
  return Array.from(map.entries()).map(([scope, data]) => ({ scope, count: data.count, approved: data.approved, rejected: data.rejected })).sort((a, b) => b.count - a.count)
}

export function getReviewEfficiency(rows: EntryRow[]): { totalReviews: number; avgTimeHours: number; fastestHours: number; slowestHours: number } {
  const times = rows.map((row) => { const timeStr = String(row['审批时刻'] ?? ''); const parsed = Date.parse(timeStr); return isNaN(parsed) ? null : parsed }).filter((t): t is number => t !== null).sort((a, b) => a - b)
  if (times.length < 2) return { totalReviews: times.length, avgTimeHours: 0, fastestHours: 0, slowestHours: 0 }
  const diffs = times.map((t, i) => i > 0 ? t - times[i - 1] : 0).slice(1)
  return {
    totalReviews: times.length,
    avgTimeHours: Math.round(diffs.reduce((s, v) => s + v, 0) / diffs.length / 3600000),
    fastestHours: Math.round(Math.min(...diffs) / 3600000),
    slowestHours: Math.round(Math.max(...diffs) / 3600000),
  }
}