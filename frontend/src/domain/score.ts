import type { EntryRow } from '@/data/types'

export const MODULE = 'score'
export const ENTITY = '风险评分'
export const NAME = '风险评分'
export const OPERATION_TERM = "计算评分"
export const FIELDS = ["评估对象", "命中规则", "评分结果", "稿件标识", "经手编辑", "登记日期", "备注"]
export const REQUIRED_FIELDS = ["评估对象", "命中规则", "评分结果"]
export const STATUS_ORDER = ["草稿", "待确认", "已确认", "已撤回"]
export const ACTION_RULES: Record<string, string> = {"计算评分": "已确认", "提交确认": "待确认", "撤回记录": "已撤回"}

export function validate(values: Record<string, string>): string[] {
  const errors: string[] = []
  for (const field of REQUIRED_FIELDS) { if (!values[field]?.trim()) errors.push(field) }
  const target = values['评估对象']?.trim()
  if (target && target.length < 3) errors.push('评估对象名称过短')
  if (target && target.length > 200) errors.push('评估对象名称过长')
  const rule = values['命中规则']?.trim()
  if (rule && rule.length < 3) errors.push('命中规则描述过短')
  const scoreStr = values['评分结果']?.trim()
  if (scoreStr) {
    const num = parseFloat(scoreStr)
    if (isNaN(num) || num < 0 || num > 100) {
      errors.push('评分结果需为0-100之间的数字')
    }
    if (!/^\d+(\.\d{1,2})?$/.test(scoreStr)) {
      errors.push('评分结果最多保留两位小数')
    }
  }
  return errors
}

export function actionTarget(action: string): string | undefined { return ACTION_RULES[action] }

export function domainSnapshot(rows: EntryRow[]) {
  return { module: MODULE, entity: ENTITY, artifact: `${ENTITY}状态记录`, count: rows.length, abnormal: rows.filter((row) => row.abnormal).length, byStatus: Object.fromEntries(STATUS_ORDER.map((status) => [status, rows.filter((row) => row.status === status).length])) }
}

export interface ScoreStats {
  totalEntries: number; avgScore: number; medianScore: number
  highRiskCount: number; lowRiskCount: number
  maxScore: number; minScore: number
  severeScore: number; mediumScore: number
  scoreVariance: number; overallRiskLevel: string
}

export function calculateStats(rows: EntryRow[]): ScoreStats {
  const scores = rows.map((row) => parseFloat(String(row['评分结果'] ?? '0'))).filter((s) => !isNaN(s) && s >= 0).sort((a, b) => a - b)
  const high = scores.filter((s) => s >= 70).length
  const low = scores.filter((s) => s <= 30).length
  const severe = scores.filter((s) => s >= 80).length
  const medium = scores.filter((s) => s >= 40 && s <= 59).length
  const avg = scores.length > 0 ? scores.reduce((s, v) => s + v, 0) / scores.length : 0
  const variance = scores.length > 1 ? scores.reduce((s, v) => s + (v - avg) ** 2, 0) / scores.length : 0
  let overallRiskLevel = '未知'
  if (avg >= 70) overallRiskLevel = '严重'
  else if (avg >= 50) overallRiskLevel = '高危'
  else if (avg >= 30) overallRiskLevel = '中危'
  else overallRiskLevel = '低危'
  return {
    totalEntries: rows.length,
    avgScore: Math.round(avg), medianScore: scores.length > 0 ? scores[Math.floor(scores.length / 2)] : 0,
    highRiskCount: high, lowRiskCount: low, maxScore: scores[scores.length - 1] ?? 0, minScore: scores[0] ?? 0,
    severeScore: severe, mediumScore: medium,
    scoreVariance: Math.round(variance),
    overallRiskLevel,
  }
}

export function getRiskDistribution(rows: EntryRow[]): { level: string; count: number; range: string; color: string }[] {
  const levels = [
    { level: '严重', min: 80, max: 100, color: '#dc2626' },
    { level: '高危', min: 60, max: 79, color: '#ea580c' },
    { level: '中危', min: 40, max: 59, color: '#ca8a04' },
    { level: '低危', min: 20, max: 39, color: '#16a34a' },
    { level: '安全', min: 0, max: 19, color: '#2563eb' },
  ]
  return levels.map(({ level, min, max, color }) => ({
    level,
    count: rows.filter((row) => {
      const s = parseFloat(String(row['评分结果'] ?? '0'))
      return !isNaN(s) && s >= min && s <= max
    }).length,
    range: `${min}-${max}`,
    color,
  }))
}

export function classifyRisk(score: number): 'severe' | 'high' | 'medium' | 'low' | 'safe' {
  if (score >= 80) return 'severe'
  if (score >= 60) return 'high'
  if (score >= 40) return 'medium'
  if (score >= 20) return 'low'
  return 'safe'
}

export function getTargetRiskSummary(rows: EntryRow[]): { target: string; score: number; level: string; rules: string }[] {
  return rows.map((row) => ({
    target: String(row['评估对象'] ?? ''),
    score: parseFloat(String(row['评分结果'] ?? '0')),
    level: classifyRisk(parseFloat(String(row['评分结果'] ?? '0'))),
    rules: String(row['命中规则'] ?? ''),
  })).sort((a, b) => b.score - a.score)
}

export function calculateTrend(rows: EntryRow[], days: number = 30): { trend: 'rising' | 'falling' | 'stable'; changeRate: number } {
  if (rows.length < 2) return { trend: 'stable', changeRate: 0 }
  const sorted = rows.slice().sort((a, b) => {
    const d1 = String(a['登记日期'] ?? ''); const d2 = String(b['登记日期'] ?? '')
    return d1.localeCompare(d2)
  })
  const half = Math.floor(sorted.length / 2)
  const firstHalf = sorted.slice(0, half)
  const secondHalf = sorted.slice(half)
  const firstAvg = firstHalf.reduce((s, r) => s + parseFloat(String(r['评分结果'] ?? '0')), 0) / Math.max(1, firstHalf.length)
  const secondAvg = secondHalf.reduce((s, r) => s + parseFloat(String(r['评分结果'] ?? '0')), 0) / Math.max(1, secondHalf.length)
  const changeRate = firstAvg !== 0 ? Math.round(((secondAvg - firstAvg) / firstAvg) * 100) : 0
  if (changeRate >= 10) return { trend: 'rising', changeRate }
  if (changeRate <= -10) return { trend: 'falling', changeRate }
  return { trend: 'stable', changeRate }
}