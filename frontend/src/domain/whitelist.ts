import type { EntryRow } from '@/data/types'

export const MODULE = 'whitelist'
export const ENTITY = '白名单项'
export const NAME = '白名单项'
export const OPERATION_TERM = "确认白名单"
export const FIELDS = ["标签名称", "允许属性", "匹配模式", "稿件标识", "经手编辑", "登记日期", "备注"]
export const REQUIRED_FIELDS = ["标签名称", "允许属性", "匹配模式"]
export const STATUS_ORDER = ["草稿", "待确认", "已确认", "已撤回"]
export const ACTION_RULES: Record<string, string> = {"确认白名单": "已确认", "提交确认": "待确认", "撤回记录": "已撤回"}

const ALLOWED_TAGS = ['a','abbr','article','b','blockquote','br','caption','cite','code','col','colgroup','dd','del','details','dfn','div','dl','dt','em','fieldset','figcaption','figure','footer','h1','h2','h3','h4','h5','h6','header','hgroup','hr','i','img','ins','kbd','li','main','mark','menu','nav','ol','p','pre','q','rp','rt','ruby','s','samp','section','small','span','strong','sub','summary','sup','table','tbody','td','th','thead','time','tr','u','ul','var','wbr']
const ALLOWED_ATTRS = ['href','src','alt','title','class','id','style','width','height','target','rel','type','data-*','aria-*','role','lang','dir','tabindex','hidden','disabled','checked','selected','readonly','placeholder','maxlength','min','max','step','pattern','autocomplete']

export function validate(values: Record<string, string>): string[] {
  const errors: string[] = []
  for (const field of REQUIRED_FIELDS) {
    if (!values[field]?.trim()) errors.push(field)
  }
  const tag = values['标签名称']?.trim()
  if (tag) {
    if (!ALLOWED_TAGS.includes(tag)) {
      errors.push(`标签名称"${tag}"不在预定义白名单标签中`)
    }
    if (['script','iframe','object','embed','form','link','meta','base','applet','frame','frameset'].includes(tag)) {
      errors.push(`标签"${tag}"属于禁止标签，不允许加入白名单`)
    }
  }
  const attrs = values['允许属性']?.trim()
  if (attrs) {
    const attrList = attrs.split(',').map((a) => a.trim()).filter(Boolean)
    if (attrList.length > 20) {
      errors.push('单次白名单允许属性数量不能超过20个')
    }
    for (const attr of attrList) {
      const isAllowed = ALLOWED_ATTRS.includes(attr) || attr.startsWith('data-') || attr.startsWith('aria-')
      if (!isAllowed) {
        errors.push(`属性"${attr}"不在预定义白名单中`)
      }
      if (attr.startsWith('on')) {
        errors.push(`事件处理器属性"${attr}"禁止加入白名单`)
      }
    }
  }
  return errors
}

export function actionTarget(action: string): string | undefined { return ACTION_RULES[action] }

export function domainSnapshot(rows: EntryRow[]) {
  return {
    module: MODULE, entity: ENTITY, artifact: `${ENTITY}状态记录`,
    count: rows.length, abnormal: rows.filter((row) => row.abnormal).length,
    byStatus: Object.fromEntries(
      STATUS_ORDER.map((status) => [status, rows.filter((row) => row.status === status).length])
    ),
  }
}

export interface WhitelistStats {
  totalEntries: number; confirmedEntries: number; uniqueTags: number; uniqueAttrs: number
  entriesWithDataAttrs: number; entriesWithAriaAttrs: number; avgAttrsPerEntry: number
  mostCommonTag: string; mostCommonTagCount: number
}

export function calculateStats(rows: EntryRow[]): WhitelistStats {
  const allTags = new Set<string>()
  const allAttrs = new Set<string>()
  let dataAttrCount = 0
  let ariaAttrCount = 0
  let attrTotalCount = 0
  const tagCounts = new Map<string, number>()
  for (const row of rows) {
    const tag = String(row['标签名称'] ?? '')
    if (tag) { allTags.add(tag); tagCounts.set(tag, (tagCounts.get(tag) ?? 0) + 1) }
    const attrs = String(row['允许属性'] ?? '')
    if (attrs) {
      const attrList = attrs.split(',').map((a) => a.trim()).filter(Boolean)
      attrTotalCount += attrList.length
      for (const attr of attrList) {
        allAttrs.add(attr)
        if (attr.startsWith('data-')) dataAttrCount++
        if (attr.startsWith('aria-')) ariaAttrCount++
      }
    }
  }
  let mostCommonTag = ''
  let mostCommonTagCount = 0
  for (const [tag, count] of tagCounts) {
    if (count > mostCommonTagCount) { mostCommonTag = tag; mostCommonTagCount = count }
  }
  return {
    totalEntries: rows.length,
    confirmedEntries: rows.filter((row) => row.status === '已确认').length,
    uniqueTags: allTags.size, uniqueAttrs: allAttrs.size,
    entriesWithDataAttrs: dataAttrCount, entriesWithAriaAttrs: ariaAttrCount,
    avgAttrsPerEntry: rows.length > 0 ? Math.round(attrTotalCount / rows.length) : 0,
    mostCommonTag, mostCommonTagCount,
  }
}

export function getTagDistribution(rows: EntryRow[]): { tag: string; count: number; attrs: string[] }[] {
  const map = new Map<string, { count: number; attrSet: Set<string> }>()
  for (const row of rows) {
    const tag = String(row['标签名称'] ?? '未知')
    const attrs = String(row['允许属性'] ?? '')
    const existing = map.get(tag) ?? { count: 0, attrSet: new Set<string>() }
    existing.count++
    if (attrs) { attrs.split(',').map((a) => a.trim()).filter(Boolean).forEach((a) => existing.attrSet.add(a)) }
    map.set(tag, existing)
  }
  return Array.from(map.entries())
    .map(([tag, data]) => ({ tag, count: data.count, attrs: Array.from(data.attrSet) }))
    .sort((a, b) => b.count - a.count)
}

export function getAttrFrequency(rows: EntryRow[]): { attr: string; tagCount: number }[] {
  const map = new Map<string, Set<string>>()
  for (const row of rows) {
    const tag = String(row['标签名称'] ?? '')
    const attrs = String(row['允许属性'] ?? '')
    if (attrs) {
      attrs.split(',').map((a) => a.trim()).filter(Boolean).forEach((attr) => {
        if (!map.has(attr)) map.set(attr, new Set())
        map.get(attr)!.add(tag)
      })
    }
  }
  return Array.from(map.entries())
    .map(([attr, tags]) => ({ attr, tagCount: tags.size }))
    .sort((a, b) => b.tagCount - a.tagCount)
}

export { ALLOWED_TAGS, ALLOWED_ATTRS }