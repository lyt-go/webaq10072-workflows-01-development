import type { EntryRow } from '@/data/types'

export const MODULE = 'attr'; export const ENTITY = '属性检查'; export const NAME = '属性检查'; export const OPERATION_TERM = "检查属性"
export const FIELDS = ["属性名称", "属性值", "安全判定", "稿件标识", "经手编辑", "登记日期", "备注"]
export const REQUIRED_FIELDS = ["属性名称", "属性值", "安全判定"]
export const STATUS_ORDER = ["草稿", "待确认", "已确认", "已撤回"]
export const ACTION_RULES: Record<string, string> = {"检查属性": "已确认", "提交确认": "待确认", "撤回记录": "已撤回"}

const DANGEROUS_ATTRS = ['onclick','ondblclick','onload','onerror','onfocus','onblur','onmouseover','onkeydown','onchange','onsubmit','href=javascript:','src=javascript:','style=expression(','formaction','action','srcdoc']
const DANGEROUS_VALUES = ['javascript:','vbscript:','data:text/html','expression(','eval(','document.','window.','<script','onerror=','onclick=']
const SAFE_ATTRS = ['href','src','alt','title','class','id','style','width','height','target','rel','type','name','value','placeholder','disabled','readonly','checked','selected','maxlength','minlength','autocomplete','autofocus','form','for','required','pattern','step','min','max','multiple','accept','capture','crossorigin','decoding','dir','draggable','hidden','lang','loading','role','spellcheck','tabindex','translate']

export function validate(values: Record<string, string>): string[] {
  const errors: string[] = []
  for (const field of REQUIRED_FIELDS) { if (!values[field]?.trim()) errors.push(field) }
  const name = values['属性名称']?.trim()?.toLowerCase()
  if (name) {
    if (DANGEROUS_ATTRS.some((d) => name.startsWith(d) || d.includes(name))) {
      errors.push(`属性名称"${name}"为高风险HTML属性`)
    }
    if (name.startsWith('on') && name.length > 2) {
      errors.push(`"${name}"为事件处理器属性，应单独在事件属性模块登记`)
    }
    if (name.length > 100) errors.push('属性名称过长')
  }
  const value = values['属性值']?.trim()?.toLowerCase()
  if (value) {
    if (DANGEROUS_VALUES.some((d) => value.includes(d))) {
      errors.push('属性值包含危险协议或表达式')
    }
    if (value.length > 2000) errors.push('属性值过长')
  }
  const verdict = values['安全判定']?.trim()
  if (verdict && !['安全','危险','需审核'].includes(verdict)) {
    errors.push('安全判定需为 安全/危险/需审核')
  }
  return errors
}

export function actionTarget(action: string): string | undefined { return ACTION_RULES[action] }
export function domainSnapshot(rows: EntryRow[]) { return { module: MODULE, entity: ENTITY, artifact: `${ENTITY}状态记录`, count: rows.length, abnormal: rows.filter((r)=>r.abnormal).length, byStatus: Object.fromEntries(STATUS_ORDER.map((s)=>[s,rows.filter((r)=>r.status===s).length])) } }

export interface AttrStats { totalEntries: number; safeCount: number; dangerousCount: number; eventAttrCount: number; urlAttrCount: number; uniqueAttrs: number; dangerousValueCount: number; safeRate: number }

export function calculateStats(rows: EntryRow[]): AttrStats {
  const safe = rows.filter((r)=>String(r['安全判定']??'')==='安全').length
  const eventA = rows.filter((r)=>String(r['属性名称']??'').toLowerCase().startsWith('on')).length
  const urlA = rows.filter((r)=>{const v=String(r['属性值']??'').toLowerCase();return v.includes('http')||v.includes('javascript:')}).length
  const dangerV = rows.filter((r)=>DANGEROUS_VALUES.some((d)=>String(r['属性值']??'').toLowerCase().includes(d))).length
  return { totalEntries: rows.length, safeCount: safe, dangerousCount: rows.length-safe, eventAttrCount: eventA, urlAttrCount: urlA, uniqueAttrs: new Set(rows.map((r)=>String(r['属性名称']??''))).size, dangerousValueCount: dangerV, safeRate: rows.length>0?Math.round((safe/rows.length)*100):0 }
}

export function getAttrNameViolations(rows: EntryRow[]): { name: string; value: string; reason: string }[] {
  return rows.filter((r)=>DANGEROUS_ATTRS.some((d)=>{const n=String(r['属性名称']??'').toLowerCase(); return n.startsWith(d)||d.includes(n)})||DANGEROUS_VALUES.some((d)=>String(r['属性值']??'').toLowerCase().includes(d))).map((r)=>({ name: String(r['属性名称']??''), value: String(r['属性值']??'').substring(0,80), reason: '属性或值包含危险内容' }))
}

export function getAttrNameDistribution(rows: EntryRow[]): { name: string; count: number; safeRate: number }[] {
  const map = new Map<string,{count:number;safe:number}>()
  for(const row of rows){ const n=String(row['属性名称']??'未知'); const isS=String(row['安全判定']??'')==='安全'; const e=map.get(n)??{count:0,safe:0}; e.count++; if(isS)e.safe++; map.set(n,e) }
  return Array.from(map.entries()).map(([name,data])=>({ name, count:data.count, safeRate:data.count>0?Math.round((data.safe/data.count)*100):0 })).sort((a,b)=>b.count-a.count)
}

export { DANGEROUS_ATTRS, DANGEROUS_VALUES }