import { MODULE_BY_KEY } from '@/data/modules'
import { allRows } from '@/data/local-store'

export interface SecurityTrend {
  date: string
  totalChecks: number
  safe: number
  dangerous: number
  newThreats: number
}

export interface ModuleSecurityScore {
  module: string
  name: string
  score: number
  grade: 'A' | 'B' | 'C' | 'D' | 'F'
  totalEntries: number
  safeEntries: number
  dangerousEntries: number
  recommendations: string[]
}

export interface ThreatCategoryBreakdown {
  category: string
  count: number
  severity: 'Critical' | 'High' | 'Medium' | 'Low'
  affectedModules: string[]
}

export function analyzeSecurityTrends(): SecurityTrend[] {
  const data = allRows()
  const dateMap = new Map<string, { total: number; safe: number; dangerous: number }>()
  for (const [key, rows] of Object.entries(data)) {
    const meta = MODULE_BY_KEY.get(key)
    if (!meta) continue
    for (const row of rows) {
      const date = String(row['登记日期'] ?? '').split('T')[0]
      if (!date) continue
      const entry = dateMap.get(date) ?? { total: 0, safe: 0, dangerous: 0 }
      entry.total++
      if (String(row['安全判定'] ?? '') === '安全') entry.safe++
      if (['危险', '阻断'].includes(String(row['安全判定'] ?? ''))) entry.dangerous++
      dateMap.set(date, entry)
    }
  }
  return Array.from(dateMap.entries())
    .map(([date, d]) => ({ date, totalChecks: d.total, safe: d.safe, dangerous: d.dangerous, newThreats: d.dangerous }))
    .sort((a, b) => a.date.localeCompare(b.date))
}

export function calculateModuleSecurityScores(): ModuleSecurityScore[] {
  const data = allRows()
  const scores: ModuleSecurityScore[] = []
  for (const [, meta] of MODULE_BY_KEY) {
    const entries = data[meta.key] ?? []
    const safe = entries.filter((r: { [x: string]: unknown }) => String(r['安全判定'] ?? '') === '安全').length
    const dangerous = entries.filter((r: { [x: string]: unknown }) => ['危险', '阻断'].includes(String(r['安全判定'] ?? ''))).length
    const total = entries.length
    const score = total > 0 ? Math.round((safe / total) * 100) : 100
    const grade: 'A' | 'B' | 'C' | 'D' | 'F' = score >= 90 ? 'A' : score >= 70 ? 'B' : score >= 50 ? 'C' : score >= 30 ? 'D' : 'F'
    const recommendations: string[] = []
    if (dangerous > 0) recommendations.push('存在危险项，建议立即审查')
    if (total === 0) recommendations.push('暂无数据，建议开始安全审查')
    if (grade === 'D' || grade === 'F') recommendations.push('安全评分过低，需加强过滤规则')
    if (grade === 'C') recommendations.push('安全评分中等，建议优化审查规则')
    scores.push({ module: meta.key, name: meta.name, score, grade, totalEntries: total, safeEntries: safe, dangerousEntries: dangerous, recommendations })
  }
  return scores.sort((a, b) => a.score - b.score)
}

export function detectThreatCategories(): ThreatCategoryBreakdown[] {
  const data = allRows()
  const categoryMap = new Map<string, { count: number; severity: 'Critical' | 'High' | 'Medium' | 'Low'; modules: Set<string> }>()
  const dangerousInCategory = (cat: string, rows: { [x: string]: unknown }[], severity: 'Critical' | 'High' | 'Medium' | 'Low') => {
    if (rows.length === 0) return
    const existing = categoryMap.get(cat) ?? { count: 0, severity, modules: new Set<string>() }
    existing.count += rows.length
    categoryMap.set(cat, existing)
  }
  for (const [key, rows] of Object.entries(data)) {
    const meta = MODULE_BY_KEY.get(key)
    if (!meta) continue
    const xssRows = rows.filter((r: { [x: string]: unknown }) => {
      const v = String(r['安全判定'] ?? '')
      const input = String(r['输入片段'] ?? r['样式来源'] ?? r['SVG路径'] ?? '')
      return v === '危险' && (input.includes('<script') || input.includes('javascript:') || input.includes('onerror'))
    })
    dangerousInCategory('XSS注入攻击', xssRows, 'Critical')
    const sqlRows = rows.filter((r: { [x: string]: unknown }) => {
      const v = String(r['判定结论'] ?? '')
      return v === '存在注入'
    })
    dangerousInCategory('SQL注入攻击', sqlRows, 'Critical')
    const cssRows = rows.filter((r: { [x: string]: unknown }) => {
      const v = String(r['安全判定'] ?? '')
      const src = String(r['样式来源'] ?? '')
      return v === '危险' && (src.includes('expression') || src.includes('behavior'))
    })
    dangerousInCategory('CSS注入攻击', cssRows, 'High')
    const svgRows = rows.filter((r: { [x: string]: unknown }) => {
      const v = String(r['安全判定'] ?? '')
      const elem = String(r['嵌入元素'] ?? '')
      return v === '危险' && (elem.includes('script') || elem.includes('foreignObject'))
    })
    dangerousInCategory('SVG威胁', svgRows, 'High')
    const templateRows = rows.filter((r: { [x: string]: unknown }) => {
      const v = String(r['安全判定'] ?? '')
      const bind = String(r['绑定目标'] ?? '')
      return v === '危险' && (bind.includes('innerHTML') || bind.includes('v-html'))
    })
    dangerousInCategory('模板注入', templateRows, 'High')
  }
  return Array.from(categoryMap.entries()).map(([category, d]) => ({
    category, count: d.count, severity: d.severity, affectedModules: Array.from(d.modules),
  })).sort((a, b) => b.count - a.count)
}

export function generateSecurityReport(): string {
  const scores = calculateModuleSecurityScores()
  const trends = analyzeSecurityTrends()
  const threats = detectThreatCategories()
  let report = '=== 安全态势报告 ===\n\n'
  report += '模块安全评分:\n'
  for (const s of scores) {
    report += `  ${s.name} (${s.module}): ${s.score}分 [${s.grade}级] - 安全${s.safeEntries}/危险${s.dangerousEntries}/总量${s.totalEntries}\n`
    if (s.recommendations.length > 0) {
      report += '    建议: ' + s.recommendations.join('; ') + '\n'
    }
  }
  report += '\n威胁类别分布:\n'
  for (const t of threats) {
    report += `  ${t.category}: ${t.count}项 [${t.severity}]\n`
  }
  report += '\n安全趋势:\n'
  for (const t of trends) {
    report += `  ${t.date}: 总计${t.totalChecks}次检查, 危险${t.dangerous}项\n`
  }
  return report
}

export interface DetailedCheckSummary {
  module: string
  name: string
  dangerousItems: { id: number; detail: string; reason: string }[]
  totalChecks: number
  dangerRate: number
}

export function getDetailedCheckSummary(): DetailedCheckSummary[] {
  const data = allRows()
  return [...MODULE_BY_KEY.values()].map((meta) => {
    const entries = data[meta.key] ?? []
    const dangerous = entries.filter((r: { [x: string]: unknown }) => {
      const v = String(r['安全判定'] ?? '')
      return v === '危险' || v === '阻断'
    }).map((r: { [x: string]: unknown }) => ({
      id: Number(r.id) || 0,
      detail: String(r[meta.fields[0]] ?? '').substring(0, 60),
      reason: String(r['备注'] ?? ''),
    }))
    return {
      module: meta.key, name: meta.name,
      dangerousItems: dangerous,
      totalChecks: entries.length,
      dangerRate: entries.length > 0 ? Math.round((dangerous.length / entries.length) * 100) : 0,
    }
  })
}