import type { EntryRow } from '@/data/types'

export const MODULE = 'escape'; export const ENTITY = '转义规则'; export const NAME = '转义规则'; export const OPERATION_TERM = "确认转义"
export const FIELDS = ["字符类别", "转义序列", "适用上下文", "稿件标识", "经手编辑", "登记日期", "备注"]
export const REQUIRED_FIELDS = ["字符类别", "转义序列", "适用上下文"]
export const STATUS_ORDER = ["草稿", "待确认", "已确认", "已撤回"]
export const ACTION_RULES: Record<string, string> = {"确认转义": "已确认", "提交确认": "待确认", "撤回记录": "已撤回"}

const CHAR_CATEGORIES = ['HTML实体', 'URL编码', 'JS字符', 'CSS字符', 'XML实体', '属性值', '标签内容', '脚本上下文', '样式上下文', 'Data属性', 'SVG属性']
const CONTEXTS = ['HTML', 'JavaScript', 'CSS', 'URL', 'XML', '属性', '文本节点', 'SVG', 'MathML']
const ESCAPE_PATTERNS: Record<string, RegExp> = {
  'HTML实体': /^&#?[0-9A-Za-z]+;$/,
  'URL编码': /^%[0-9A-Fa-f]{2}$/,
  'JS字符': /^(\\x[0-9A-Fa-f]{2}|\\u[0-9A-Fa-f]{4}|\\\\|\\b|\\f|\\n|\\r|\\t|\\v|\\0|\\')$/,
  'CSS字符': /^\\[0-9A-Fa-f]{1,6}\s?$/,
}

export function validate(values: Record<string, string>): string[] {
  const errors: string[] = []
  for (const field of REQUIRED_FIELDS) { if (!values[field]?.trim()) errors.push(field) }
  const cat = values['字符类别']?.trim()
  if (cat) {
    if (!CHAR_CATEGORIES.some((c) => cat.includes(c))) errors.push('字符类别不合法(支持:HTML实体/URL编码/JS字符等)')
    const seq = values['转义序列']?.trim()
    if (seq && cat in ESCAPE_PATTERNS) {
      if (!ESCAPE_PATTERNS[cat].test(seq)) errors.push(`转义序列格式不符合${cat}标准格式`)
    }
  }
  const ctx = values['适用上下文']?.trim()
  if (ctx && !CONTEXTS.includes(ctx)) errors.push('适用上下文不合法(支持:HTML/JavaScript/CSS/URL/XML等)')
  if (cat && ctx) {
    const validPairs: Record<string, string[]> = { 'HTML实体': ['HTML','XML','属性','文本节点'], 'URL编码': ['URL','HTML','属性'], 'JS字符': ['JavaScript'], 'CSS字符': ['CSS','样式上下文'] }
    const allowedCtxs = validPairs[cat]
    if (allowedCtxs && !allowedCtxs.includes(ctx)) {
      errors.push(`${cat}不适用于${ctx}上下文`)
    }
  }
  return errors
}

export function actionTarget(action: string): string | undefined { return ACTION_RULES[action] }

export function domainSnapshot(rows: EntryRow[]) { return { module: MODULE, entity: ENTITY, artifact: `${ENTITY}状态记录`, count: rows.length, abnormal: rows.filter((row) => row.abnormal).length, byStatus: Object.fromEntries(STATUS_ORDER.map((status) => [status, rows.filter((row) => row.status === status).length])) } }

export interface EscapeStats { totalRules: number; htmlRules: number; jsRules: number; cssRules: number; urlRules: number; xmlRules: number; otherRules: number; contextCoverageRate: number }

export function calculateStats(rows: EntryRow[]): EscapeStats {
  const html = rows.filter((r) => String(r['字符类别']??'').includes('HTML')).length
  const js = rows.filter((r) => String(r['字符类别']??'').includes('JS')).length
  const css = rows.filter((r) => String(r['字符类别']??'').includes('CSS')).length
  const url = rows.filter((r) => String(r['字符类别']??'').includes('URL')).length
  const xml = rows.filter((r) => String(r['字符类别']??'').includes('XML')).length
  const covered = new Set(rows.map((r) => String(r['适用上下文']??''))).size
  return { totalRules: rows.length, htmlRules: html, jsRules: js, cssRules: css, urlRules: url, xmlRules: xml, otherRules: rows.length - html - js - css - url - xml, contextCoverageRate: Math.round((covered / CONTEXTS.length) * 100) }
}

export function getContextDistribution(rows: EntryRow[]): { context: string; count: number; categories: string[] }[] {
  const map = new Map<string, { count: number; cats: Set<string> }>()
  for (const row of rows) { const ctx = String(row['适用上下文']??'未知'); const cat = String(row['字符类别']??''); const e = map.get(ctx)??{ count: 0, cats: new Set<string>() }; e.count++; if(cat) e.cats.add(cat); map.set(ctx, e) }
  return Array.from(map.entries()).map(([ctx,d])=>({ context:ctx, count:d.count, categories:Array.from(d.cats) })).sort((a,b)=>b.count-a.count)
}

export function getCategoryDistribution(rows: EntryRow[]): { category: string; count: number }[] {
  const map = new Map<string,number>()
  for(const row of rows){ const c=String(row['字符类别']??'未知'); map.set(c,(map.get(c)??0)+1) }
  return Array.from(map.entries()).map(([category,count])=>({ category, count })).sort((a,b)=>b.count-a.count)
}