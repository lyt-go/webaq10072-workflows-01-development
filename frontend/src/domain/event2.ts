import type { EntryRow } from '@/data/types'

export const MODULE = 'event2'; export const ENTITY = '事件属性'; export const NAME = '事件属性'; export const OPERATION_TERM = "确认属性"
export const FIELDS = ["元素标签", "属性名称", "安全判定", "稿件标识", "经手编辑", "登记日期", "备注"]
export const REQUIRED_FIELDS = ["元素标签", "属性名称", "安全判定"]
export const STATUS_ORDER = ["草稿", "待确认", "已确认", "已撤回"]
export const ACTION_RULES: Record<string, string> = {"确认属性": "已确认", "提交确认": "待确认", "撤回记录": "已撤回"}

const EVENT_ATTRS = ['onclick','ondblclick','onmousedown','onmouseup','onmouseover','onmouseout','onmousemove','onkeydown','onkeyup','onkeypress','onload','onunload','onerror','onscroll','onresize','onfocus','onblur','onchange','onsubmit','oninput','ontouchstart','ontouchend','ontouchmove','onpointerdown','onpointerup','onpointermove','ondragstart','ondrag','ondrop','oncontextmenu','onwheel','onanimationend','ontransitionend','oncopy','oncut','onpaste']
const DANGEROUS_EVENT_ATTRS = ['onload','onunload','onerror','onfocus','onblur','onsubmit','onchange']
const COMMON_TAGS = ['div','span','a','button','input','form','img','table','tr','td','body','html','head']

export function validate(values: Record<string, string>): string[] {
  const errors: string[] = []
  for (const field of REQUIRED_FIELDS) { if (!values[field]?.trim()) errors.push(field) }
  const tag = values['元素标签']?.trim()
  if (tag && tag.length > 50) errors.push('元素标签名称过长')
  const attr = values['属性名称']?.trim()
  if (attr) {
    if (!attr.startsWith('on')) errors.push('事件属性名称需以"on"开头')
    if (!EVENT_ATTRS.includes(attr)) errors.push(`事件属性"${attr}"不在已知事件列表中`)
    if (DANGEROUS_EVENT_ATTRS.includes(attr)) errors.push(`"${attr}"为高危事件属性，需重点关注`)
  }
  const verdict = values['安全判定']?.trim()
  if (verdict && !['安全','危险','需审核','放行','阻断'].includes(verdict)) errors.push('安全判定需为 安全/危险/需审核/放行/阻断')
  return errors
}

export function actionTarget(action: string): string | undefined { return ACTION_RULES[action] }
export function domainSnapshot(rows: EntryRow[]) { return { module: MODULE, entity: ENTITY, artifact: `${ENTITY}状态记录`, count: rows.length, abnormal: rows.filter((r)=>r.abnormal).length, byStatus: Object.fromEntries(STATUS_ORDER.map((s)=>[s,rows.filter((r)=>r.status===s).length])) } }

export interface EventAttrStats { totalEntries: number; safeCount: number; dangerousCount: number; pendingReview: number; uniqueAttrs: number; uniqueTags: number; highRiskEventCount: number }
export function calculateStats(rows: EntryRow[]): EventAttrStats {
  const safe = rows.filter((r)=>{const v=String(r['安全判定']??'');return v==='安全'||v==='放行'}).length
  const danger = rows.filter((r)=>{const v=String(r['安全判定']??'');return v==='危险'||v==='阻断'}).length
  const hr = rows.filter((r)=>DANGEROUS_EVENT_ATTRS.includes(String(r['属性名称']??''))).length
  return { totalEntries: rows.length, safeCount: safe, dangerousCount: danger, pendingReview: rows.filter((r)=>String(r['安全判定']??'')==='需审核').length, uniqueAttrs: new Set(rows.map((r)=>String(r['属性名称']??''))).size, uniqueTags: new Set(rows.map((r)=>String(r['元素标签']??''))).size, highRiskEventCount: hr }
}

export function getSafetyDistribution(rows: EntryRow[]): { verdict: string; count: number }[] {
  const map = new Map<string,number>()
  for(const row of rows){ const v=String(row['安全判定']??'未知'); map.set(v,(map.get(v)??0)+1) }
  return Array.from(map.entries()).map(([v,c])=>({ verdict:v, count:c })).sort((a,b)=>b.count-a.count)
}

export function getEventAttrSummary(rows: EntryRow[]): { attr: string; count: number; dangerous: number; safe: number }[] {
  const map = new Map<string,{count:number;danger:number;safe:number}>()
  for(const row of rows){ const a=String(row['属性名称']??'未知'); const isD=String(row['安全判定']??'')==='危险'; const isS=String(row['安全判定']??'')==='安全'; const e=map.get(a)??{count:0,danger:0,safe:0}; e.count++; if(isD)e.danger++; if(isS)e.safe++; map.set(a,e) }
  return Array.from(map.entries()).map(([a,d])=>({ attr:a, count:d.count, dangerous:d.danger, safe:d.safe })).sort((a,b)=>b.count-a.count)
}

export { EVENT_ATTRS }