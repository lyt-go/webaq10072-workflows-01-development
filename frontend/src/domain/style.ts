import type { EntryRow } from '@/data/types'

export const MODULE = 'style'; export const ENTITY = '样式注入'; export const NAME = '样式注入'; export const OPERATION_TERM = "确认样式"
export const FIELDS = ["样式来源", "注入方式", "安全判定", "稿件标识", "经手编辑", "登记日期", "备注"]
export const REQUIRED_FIELDS = ["样式来源", "注入方式", "安全判定"]
export const STATUS_ORDER = ["草稿", "待确认", "已确认", "已撤回"]
export const ACTION_RULES: Record<string, string> = {"确认样式": "已确认", "提交确认": "待确认", "撤回记录": "已撤回"}

const INJECTION_METHODS = ['style标签', 'link标签', '内联style', '@import', 'CSS-in-JS', 'style属性', 'Shadow DOM', 'Constructed Stylesheet']
const DANGEROUS_CSS = ['expression(', 'javascript:', 'behavior:', '-moz-binding', 'url(javascript:', '@import url(', 'url(data:', 'charset']
const CSS_SANITIZE_PATTERNS: Record<string, RegExp> = {
  'expression()': /expression\s*\(/gi,
  'javascript:': /javascript\s*:/gi,
  'behavior:': /behavior\s*:/gi,
  '-moz-binding': /-moz-binding\s*:/gi,
}

export function validate(values: Record<string, string>): string[] {
  const errors: string[] = []
  for (const field of REQUIRED_FIELDS) { if (!values[field]?.trim()) errors.push(field) }
  const source = values['样式来源']?.trim()
  if (source) {
    if (source.startsWith('http') && !source.startsWith('https://')) {
      errors.push('外部样式来源需使用HTTPS协议')
    }
    const sourceLower = source.toLowerCase()
    for (const d of DANGEROUS_CSS) {
      if (sourceLower.includes(d)) { errors.push(`检测到危险CSS表达式:${d}`); break }
    }
    for (const [name, pattern] of Object.entries(CSS_SANITIZE_PATTERNS)) {
      if (pattern.test(source)) { errors.push(`检测到CSS攻击模式:${name}`) }
    }
  }
  const method = values['注入方式']?.trim()
  if (method && !INJECTION_METHODS.includes(method)) {
    errors.push(`注入方式不合法，支持：${INJECTION_METHODS.join('/')}`)
  }
  const verdict = values['安全判定']?.trim()
  if (verdict && !['安全', '危险', '需审核'].includes(verdict)) {
    errors.push('安全判定需为 安全/危险/需审核')
  }
  return errors
}

export function actionTarget(action: string): string | undefined { return ACTION_RULES[action] }
export function domainSnapshot(rows: EntryRow[]) { return { module: MODULE, entity: ENTITY, artifact: `${ENTITY}状态记录`, count: rows.length, abnormal: rows.filter((r)=>r.abnormal).length, byStatus: Object.fromEntries(STATUS_ORDER.map((s)=>[s,rows.filter((r)=>r.status===s).length])) } }

export interface StyleStats { totalEntries: number; safeCount: number; dangerousCount: number; inlineCount: number; externalCount: number; cssInJsCount: number; threatDetectedCount: number; safeRate: number }

export function calculateStats(rows: EntryRow[]): StyleStats {
  const safe = rows.filter((r)=>String(r['安全判定']??'')==='安全').length
  const inline = rows.filter((r)=>{const m=String(r['注入方式']??'');return m.includes('内联')||m.includes('style属性')}).length
  const ext = rows.filter((r)=>{const m=String(r['注入方式']??'');return m.includes('link')||m.includes('@import')}).length
  const threats = rows.filter((r)=>DANGEROUS_CSS.some((d)=>String(r['样式来源']??'').toLowerCase().includes(d))).length
  return { totalEntries: rows.length, safeCount: safe, dangerousCount: rows.length-safe, inlineCount: inline, externalCount: ext, cssInJsCount: rows.filter((r)=>String(r['注入方式']??'').includes('CSS-in-JS')).length, threatDetectedCount: threats, safeRate: rows.length>0?Math.round((safe/rows.length)*100):0 }
}

export function getMethodDistribution(rows: EntryRow[]): { method: string; count: number; safeRate: number }[] {
  const map = new Map<string,{count:number;safe:number}>()
  for(const row of rows){ const m=String(row['注入方式']??'未知'); const isS=String(row['安全判定']??'')==='安全'; const e=map.get(m)??{count:0,safe:0}; e.count++; if(isS)e.safe++; map.set(m,e) }
  return Array.from(map.entries()).map(([method,data])=>({ method, count:data.count, safeRate:data.count>0?Math.round((data.safe/data.count)*100):0 })).sort((a,b)=>b.count-a.count)
}

export function detectThreats(rows: EntryRow[]): { source: string; pattern: string; severity: string }[] {
  const threats: { source: string; pattern: string; severity: string }[] = []
  for(const row of rows){
    const src = String(row['样式来源']??'').toLowerCase()
    for(const d of DANGEROUS_CSS){ if(src.includes(d)){ threats.push({ source: String(row['样式来源']??''), pattern: d, severity: d.includes('javascript:')?'critical':'high' }); break } }
  }
  return threats
}

export { INJECTION_METHODS }