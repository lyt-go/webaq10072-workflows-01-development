import type { EntryRow } from '@/data/types'

export const MODULE = 'svg'; export const ENTITY = 'SVG审查'; export const NAME = 'SVG审查'; export const OPERATION_TERM = "审查SVG"
export const FIELDS = ["SVG路径", "嵌入元素", "安全判定", "稿件标识", "经手编辑", "登记日期", "备注"]
export const REQUIRED_FIELDS = ["SVG路径", "嵌入元素", "安全判定"]
export const STATUS_ORDER = ["草稿", "待确认", "已确认", "已撤回"]
export const ACTION_RULES: Record<string, string> = {"审查SVG": "已确认", "提交确认": "待确认", "撤回记录": "已撤回"}

const DANGEROUS_SVG_ELEMENTS = ['script','foreignObject','use','animate','set','handler','iframe','image','a','style','animateTransform','animateMotion','audio','video','source','switch','metadata']
const SVG_EVENT_ATTRS = ['onload','onclick','onmouseover','onfocusin','onfocusout','onactivate','onbegin','onend','onrepeat','onzoom']

export function validate(values: Record<string, string>): string[] {
  const errors: string[] = []
  for (const field of REQUIRED_FIELDS) { if (!values[field]?.trim()) errors.push(field) }
  const path = values['SVG路径']?.trim()
  if (path) {
    if (!path.endsWith('.svg') && !path.startsWith('<svg') && !path.startsWith('<SVG')) {
      errors.push('SVG路径需以.svg结尾或为SVG标记')
    }
    if (path.startsWith('data:')) errors.push('SVG不应使用data:URI格式')
  }
  const elements = values['嵌入元素']?.trim()
  if (elements) {
    const elemList = elements.split(',').map((e)=>e.trim()).filter(Boolean)
    for (const el of DANGEROUS_SVG_ELEMENTS) {
      if (elemList.some((e)=>e.toLowerCase()===el)) {
        errors.push(`嵌入元素包含危险SVG标签:${el}`)
        break
      }
    }
  }
  const verdict = values['安全判定']?.trim()
  if (verdict && !['安全','危险','需审核'].includes(verdict)) errors.push('安全判定需为 安全/危险/需审核')
  return errors
}

export function actionTarget(action: string): string | undefined { return ACTION_RULES[action] }
export function domainSnapshot(rows: EntryRow[]) { return { module: MODULE, entity: ENTITY, artifact: `${ENTITY}状态记录`, count: rows.length, abnormal: rows.filter((r)=>r.abnormal).length, byStatus: Object.fromEntries(STATUS_ORDER.map((s)=>[s,rows.filter((r)=>r.status===s).length])) } }

export interface SvgStats { totalEntries: number; safeCount: number; dangerousCount: number; scriptEmbedCount: number; foreignObjectCount: number; animatedSvgCount: number; uniqueElements: number; safeRate: number }

export function calculateStats(rows: EntryRow[]): SvgStats {
  const safe = rows.filter((r)=>String(r['安全判定']??'')==='安全').length
  const scripts = rows.filter((r)=>String(r['嵌入元素']??'').toLowerCase().includes('script')).length
  const fObj = rows.filter((r)=>String(r['嵌入元素']??'').toLowerCase().includes('foreignobject')).length
  const anim = rows.filter((r)=>{const e=String(r['嵌入元素']??'').toLowerCase();return e.includes('animate')||e.includes('set')}).length
  const allElements = new Set<string>()
  for(const row of rows){ String(row['嵌入元素']??'').split(',').map((e)=>e.trim()).filter(Boolean).forEach((e)=>allElements.add(e.toLowerCase())) }
  return { totalEntries: rows.length, safeCount: safe, dangerousCount: rows.length-safe, scriptEmbedCount: scripts, foreignObjectCount: fObj, animatedSvgCount: anim, uniqueElements: allElements.size, safeRate: rows.length>0?Math.round((safe/rows.length)*100):0 }
}

export function detectSvgThreats(rows: EntryRow[]): { path: string; threat: string; severity: string }[] {
  const threats: { path: string; threat: string; severity: string }[] = []
  for(const row of rows){ const elements=String(row['嵌入元素']??'').toLowerCase(); for(const el of DANGEROUS_SVG_ELEMENTS){ if(elements.includes(el)){ threats.push({ path: String(row['SVG路径']??''), threat: `包含危险元素:${el}`, severity: el==='script'||el==='foreignObject'?'critical':'high' }); break } } }
  return threats
}

export function getSvgSourceDistribution(rows: EntryRow[]): { source: string; count: number }[] {
  const map = new Map<string,number>()
  for(const row of rows){ const p=String(row['SVG路径']??''); let src='其他'; if(p.startsWith('/assets/')) src='内部资源'; else if(p.startsWith('/uploads/')) src='用户上传'; else if(p.startsWith('http')) src='外部URL'; else if(p.startsWith('<svg')) src='内联SVG'; map.set(src,(map.get(src)??0)+1) }
  return Array.from(map.entries()).map(([source,count])=>({ source, count })).sort((a,b)=>b.count-a.count)
}

export { DANGEROUS_SVG_ELEMENTS }