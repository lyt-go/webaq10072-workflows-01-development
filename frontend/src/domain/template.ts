import type { EntryRow } from '@/data/types'

export const MODULE = 'template'
export const ENTITY = '模板注入'
export const NAME = '模板注入'
export const OPERATION_TERM = '确认模板'
export const FIELDS = ['模板标记', '插值内容', '绑定目标', '稿件标识', '经手编辑', '登记日期', '备注']
export const REQUIRED_FIELDS = ['模板标记', '插值内容', '绑定目标']
export const STATUS_ORDER = ['草稿', '待确认', '已确认', '已撤回']
export const ACTION_RULES: Record<string, string> = {'确认模板': '已确认', '提交确认': '待确认', '撤回记录': '已撤回'}

const TEMPLATE_SYNTAX = ['{{', '${', '<%=', '{%', '{%=', '#{', '#[', '${{', '<?=', '<?php echo']
const SENSITIVE_BINDINGS = ['innerHTML', 'v-html', 'dangerouslySetInnerHTML', 'bypassSecurityTrustHtml', 'outerHTML', 'insertAdjacentHTML', 'document.write', 'eval']
const DANGEROUS_INTERPOLATION = ['<script', 'javascript:', 'vbscript:', 'onerror=', 'onclick=', 'eval(', 'Function(', 'setTimeout(', 'setInterval(', '__proto__', 'constructor']

export function validate(values: Record<string, string>): string[] {
  const errors: string[] = []
  for (const field of REQUIRED_FIELDS) { if (!values[field]?.trim()) errors.push(field) }
  const marker = values['模板标记']?.trim()
  if (marker) {
    if (!TEMPLATE_SYNTAX.some((s) => marker.startsWith(s))) {
      errors.push('模板标记需以{{/${/<%/{%等模板语法开头')
    }
    if (marker.includes('__proto__') || marker.includes('constructor')) {
      errors.push('模板标记包含原型链污染风险')
    }
  }
  const interpolation = values['插值内容']?.trim()
  if (interpolation) {
    for (const d of DANGEROUS_INTERPOLATION) {
      if (interpolation.toLowerCase().includes(d)) { errors.push('插值内容包含危险注入:' + d); break }
    }
    if (interpolation.length > 5000) errors.push('插值内容过长')
  }
  const binding = values['绑定目标']?.trim()
  if (binding) {
    for (const s of SENSITIVE_BINDINGS) {
      if (binding.toLowerCase().includes(s.toLowerCase())) { errors.push('绑定目标使用了不安全方式:' + s); break }
    }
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

export interface TemplateStats {
  totalEntries: number
  unsafeBindings: number
  doubleBraceCount: number
  scriptInjectionCount: number
  safeRate: number
  uniqueMarkers: number
}

export function calculateStats(rows: EntryRow[]): TemplateStats {
  const unsafe = rows.filter((r) =>
    SENSITIVE_BINDINGS.some((s) => String(r['绑定目标'] ?? '').toLowerCase().includes(s.toLowerCase()))
  ).length
  const dbb = rows.filter((r) => String(r['模板标记'] ?? '').includes('{{')).length
  const script = rows.filter((r) => String(r['插值内容'] ?? '').includes('<script')).length
  return {
    totalEntries: rows.length,
    unsafeBindings: unsafe,
    doubleBraceCount: dbb,
    scriptInjectionCount: script,
    safeRate: rows.length > 0 ? Math.round(((rows.length - unsafe) / rows.length) * 100) : 0,
    uniqueMarkers: new Set(rows.map((r) => String(r['模板标记'] ?? ''))).size,
  }
}

export function detectTemplateIssues(rows: EntryRow[]): { marker: string; binding: string; issue: string; severity: string }[] {
  return rows.filter((r) => {
    const b = String(r['绑定目标'] ?? '')
    const i = String(r['插值内容'] ?? '')
    return SENSITIVE_BINDINGS.some((s) => b.toLowerCase().includes(s.toLowerCase())) || DANGEROUS_INTERPOLATION.some((d) => i.toLowerCase().includes(d))
  }).map((r) => {
    const b = String(r['绑定目标'] ?? '')
    const i = String(r['插值内容'] ?? '')
    const m = String(r['模板标记'] ?? '')
    let issue = '检测到模板注入风险'
    let sev = 'medium'
    if (i.includes('<script')) { issue = '插值内容包含script标签'; sev = 'critical' }
    else if (b.includes('innerHTML')) { issue = '使用innerHTML不安全绑定'; sev = 'high' }
    else if (b.includes('v-html')) { issue = '使用v-html绑定'; sev = 'high' }
    return { marker: m, binding: b, issue, severity: sev }
  })
}

export function groupByEngine(rows: EntryRow[]): { engine: string; count: number; unsafeRate: number }[] {
  const map = new Map<string, { count: number; unsafe: number }>()
  for (const row of rows) {
    const b = String(row['绑定目标'] ?? '').toLowerCase()
    let engine = '其他'
    if (b.includes('v-')) engine = 'Vue'
    else if (b.includes('dangerously')) engine = 'React JSX'
    else if (b.includes('innerHTML')) engine = 'Vanilla JS'
    const e = map.get(engine) ?? { count: 0, unsafe: 0 }
    e.count++
    if (SENSITIVE_BINDINGS.some((s) => b.includes(s.toLowerCase()))) e.unsafe++
    map.set(engine, e)
  }
  return Array.from(map.entries()).map(([engine, data]) => ({
    engine, count: data.count,
    unsafeRate: data.count > 0 ? Math.round((data.unsafe / data.count) * 100) : 0,
  })).sort((a, b) => b.count - a.count)
}

export { TEMPLATE_SYNTAX, SENSITIVE_BINDINGS }