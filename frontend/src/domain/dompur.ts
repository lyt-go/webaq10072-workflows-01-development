import type { EntryRow } from '@/data/types'

export const MODULE = 'dompur'; export const ENTITY = 'DOM携带'; export const NAME = 'DOM携带'; export const OPERATION_TERM = "确认DOM"
export const FIELDS = ["片段来源", "携带节点", "安全判定", "稿件标识", "经手编辑", "登记日期", "备注"]
export const REQUIRED_FIELDS = ["片段来源", "携带节点", "安全判定"]
export const STATUS_ORDER = ["草稿", "待确认", "已确认", "已撤回"]
export const ACTION_RULES: Record<string, string> = {"确认DOM": "已确认", "提交确认": "待确认", "撤回记录": "已撤回"}

const SOURCES = ['innerHTML','outerHTML','insertAdjacentHTML','document.write','createContextualFragment','Range.createContextualFragment','DOMParser','setHTMLUnsafe','createHTMLDocument']
const DANGEROUS_NODES = ['script','iframe','object','embed','form','link','meta','applet','base','frame','frameset','portal','slot']
const DANGEROUS_NODE_ATTRS: Record<string,string[]> = { script: ['src','type'], iframe: ['src','srcdoc','sandbox'], object: ['data','type'], embed: ['src','type'], form: ['action','method'], link: ['href','rel','type'] }

export function validate(values: Record<string, string>): string[] {
  const errors: string[] = []
  for (const field of REQUIRED_FIELDS) { if (!values[field]?.trim()) errors.push(field) }
  const source = values['片段来源']?.trim()
  if (source) {
    if (!SOURCES.includes(source)) errors.push('片段来源不合法')
    if (source === 'document.write') errors.push('document.write是已知高风险API，可能被用于注入攻击')
  }
  const node = values['携带节点']?.trim()
  if (node) {
    if (DANGEROUS_NODES.includes(node.toLowerCase())) errors.push(`携带节点"${node}"为高危节点类型，需重点关注`)
    if (node.length > 50) errors.push('携带节点名称过长')
  }
  const verdict = values['安全判定']?.trim()
  if (verdict && !['安全','危险','需审核'].includes(verdict)) errors.push('安全判定需为 安全/危险/需审核')
  return errors
}

export function actionTarget(action: string): string | undefined { return ACTION_RULES[action] }
export function domainSnapshot(rows: EntryRow[]) { return { module: MODULE, entity: ENTITY, artifact: `${ENTITY}状态记录`, count: rows.length, abnormal: rows.filter((r)=>r.abnormal).length, byStatus: Object.fromEntries(STATUS_ORDER.map((s)=>[s,rows.filter((r)=>r.status===s).length])) } }

export interface DompurStats { totalEntries: number; safeCount: number; dangerousCount: number; innerHtmlCount: number; uniqueSources: number; uniqueNodes: number; sourceRiskMap: Record<string,number> }

export function calculateStats(rows: EntryRow[]): DompurStats {
  const safe = rows.filter((r)=>String(r['安全判定']??'')==='安全').length
  const inner = rows.filter((r)=>String(r['片段来源']??'')==='innerHTML').length
  const sourceRisk: Record<string,number> = {}
  for(const row of rows){ const s=String(row['片段来源']??''); const isD=String(row['安全判定']??'')!=='安全'; sourceRisk[s]=(sourceRisk[s]??0)+(isD?1:0) }
  return { totalEntries: rows.length, safeCount: safe, dangerousCount: rows.length-safe, innerHtmlCount: inner, uniqueSources: new Set(rows.map((r)=>String(r['片段来源']??''))).size, uniqueNodes: new Set(rows.map((r)=>String(r['携带节点']??''))).size, sourceRiskMap: sourceRisk }
}

export function getDangerousNodeSummary(rows: EntryRow[]): { node: string; count: number; dangerous: number }[] {
  const map = new Map<string,{count:number;danger:number}>()
  for(const row of rows){ const node=String(row['携带节点']??'未知').toLowerCase(); const isD=String(row['安全判定']??'')!=='安全'; const e=map.get(node)??{count:0,danger:0}; e.count++; if(isD)e.danger++; map.set(node,e) }
  return Array.from(map.entries()).map(([n,d])=>({ node:n, count:d.count, dangerous:d.danger })).sort((a,b)=>b.count-a.count)
}

export function getSourceSafetySummary(rows: EntryRow[]): { source: string; total: number; safe: number; danger: number }[] {
  const map = new Map<string,{total:number;safe:number;danger:number}>()
  for(const row of rows){ const s=String(row['片段来源']??'未知'); const isS=String(row['安全判定']??'')==='安全'; const isD=String(row['安全判定']??'')==='危险'; const e=map.get(s)??{total:0,safe:0,danger:0}; e.total++; if(isS)e.safe++; if(isD)e.danger++; map.set(s,e) }
  return Array.from(map.entries()).map(([s,d])=>({ source:s, total:d.total, safe:d.safe, danger:d.danger })).sort((a,b)=>b.total-a.total)
}

export { SOURCES, DANGEROUS_NODES }