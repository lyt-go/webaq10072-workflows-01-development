import type { EntryRow } from '@/data/types'

export const MODULE = 'mathml'; export const ENTITY = 'MathML审查'; export const NAME = 'MathML审查'; export const OPERATION_TERM = "审查MathML"
export const FIELDS = ["公式片段", "嵌套标签", "安全判定", "稿件标识", "经手编辑", "登记日期", "备注"]
export const REQUIRED_FIELDS = ["公式片段", "嵌套标签", "安全判定"]
export const STATUS_ORDER = ["草稿", "待确认", "已确认", "已撤回"]
export const ACTION_RULES: Record<string, string> = {"审查MathML": "已确认", "提交确认": "待确认", "撤回记录": "已撤回"}

const DANGEROUS_MATHML = ['maction','maligngroup','malignmark','mglyph','mprescripts','none','semantics','annotation-xml','annotation','csymbol','declare','condition','bvar','domainofapplication']
const SAFE_MATHML = ['math','mrow','mi','mo','mn','msqrt','mfrac','msup','msub','mover','munder','munderover','mtable','mtr','mtd','mfenced','mspace','mphantom','merror','mpadded']

export function validate(values: Record<string, string>): string[] {
  const errors: string[] = []
  for (const field of REQUIRED_FIELDS) { if (!values[field]?.trim()) errors.push(field) }
  const fragment = values['公式片段']?.trim()
  if (fragment) {
    if (!fragment.startsWith('<math')) errors.push('公式片段需以<math>标签开头')
    if (fragment.length > 5000) errors.push('公式片段过长')
  }
  const tags = values['嵌套标签']?.trim()
  if (tags) {
    const tagList = tags.split(',').map((t) => t.trim()).filter(Boolean)
    for (const dt of DANGEROUS_MATHML) {
      if (tagList.some((t) => t.toLowerCase() === dt)) { errors.push(`嵌套标签包含危险MathML元素:${dt}`); break }
    }
  }
  const verdict = values['安全判定']?.trim()
  if (verdict && !['安全','危险','需审核'].includes(verdict)) errors.push('安全判定需为 安全/危险/需审核')
  return errors
}

export function actionTarget(action: string): string | undefined { return ACTION_RULES[action] }
export function domainSnapshot(rows: EntryRow[]) { return { module: MODULE, entity: ENTITY, artifact: `${ENTITY}状态记录`, count: rows.length, abnormal: rows.filter((r)=>r.abnormal).length, byStatus: Object.fromEntries(STATUS_ORDER.map((s)=>[s,rows.filter((r)=>r.status===s).length])) } }

export interface MathmlStats { totalEntries: number; safeCount: number; dangerousCount: number; annotationCount: number; semanticsCount: number; uniqueTags: number }

export function calculateStats(rows: EntryRow[]): MathmlStats {
  const safe = rows.filter((r)=>String(r['安全判定']??'')==='安全').length
  const annotations = rows.filter((r)=>String(r['嵌套标签']??'').toLowerCase().includes('annotation')).length
  const semantics = rows.filter((r)=>String(r['嵌套标签']??'').toLowerCase().includes('semantics')).length
  const allTags = new Set<string>()
  for(const row of rows){ String(row['嵌套标签']??'').split(',').map((t)=>t.trim()).filter(Boolean).forEach((t)=>allTags.add(t.toLowerCase())) }
  return { totalEntries: rows.length, safeCount: safe, dangerousCount: rows.length-safe, annotationCount: annotations, semanticsCount: semantics, uniqueTags: allTags.size }
}

export function detectMathmlThreats(rows: EntryRow[]): { fragment: string; threat: string; severity: string }[] {
  return rows.filter((r)=>String(r['安全判定']??'')!=='安全').map((r)=>{const tags=String(r['嵌套标签']??'').toLowerCase();let threat='安全判定为危险';let sev='medium';for(const dt of DANGEROUS_MATHML){if(tags.includes(dt)){threat=`包含危险元素:${dt}`;sev=dt==='annotation-xml'?'critical':'high';break}}return{fragment:String(r['公式片段']??'').substring(0,60),threat,severity:sev}})
}

export { DANGEROUS_MATHML }