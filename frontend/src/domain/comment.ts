import type { EntryRow } from '@/data/types'

export const MODULE = 'comment'; export const ENTITY = '注释审查'; export const NAME = '注释审查'; export const OPERATION_TERM = "审查注释"
export const FIELDS = ["注释片段", "包含语句", "安全判定", "稿件标识", "经手编辑", "登记日期", "备注"]
export const REQUIRED_FIELDS = ["注释片段", "包含语句", "安全判定"]
export const STATUS_ORDER = ["草稿", "待确认", "已确认", "已撤回"]
export const ACTION_RULES: Record<string, string> = {"审查注释": "已确认", "提交确认": "待确认", "撤回记录": "已撤回"}

const COMMENT_DELIMITERS = ['<!--', '/*', '//', '#', '--', '"""', "'''", '<!--#', '<?php', 'rem ']
const SUSPICIOUS_IN_COMMENT = ['<script','javascript:','eval(','innerHTML','document.write','onerror=','onclick=','<iframe','<object','<embed','atob(','btoa(','Function(','setTimeout(','setInterval(','new Function']

export function validate(values: Record<string, string>): string[] {
  const errors: string[] = []
  for (const field of REQUIRED_FIELDS) { if (!values[field]?.trim()) errors.push(field) }
  const fragment = values['注释片段']?.trim()
  if (fragment) {
    if (!COMMENT_DELIMITERS.some((d) => fragment.startsWith(d))) {
      errors.push('注释片段需以注释语法开头(<!-- /* // # --)')
    }
    if (fragment.length < 5) errors.push('注释片段过短')
    if (fragment.length > 5000) errors.push('注释片段过长')
  }
  const statement = values['包含语句']?.trim()
  if (statement) {
    for (const s of SUSPICIOUS_IN_COMMENT) {
      if (statement.toLowerCase().includes(s)) { errors.push(`包含语句疑似恶意代码:${s}`); break }
    }
  }
  const verdict = values['安全判定']?.trim()
  if (verdict && !['安全','危险','需审核'].includes(verdict)) errors.push('安全判定需为 安全/危险/需审核')
  return errors
}

export function actionTarget(action: string): string | undefined { return ACTION_RULES[action] }
export function domainSnapshot(rows: EntryRow[]) { return { module: MODULE, entity: ENTITY, artifact: `${ENTITY}状态记录`, count: rows.length, abnormal: rows.filter((r)=>r.abnormal).length, byStatus: Object.fromEntries(STATUS_ORDER.map((s)=>[s,rows.filter((r)=>r.status===s).length])) } }

export interface CommentStats { totalEntries: number; safeCount: number; dangerousCount: number; htmlComments: number; jsComments: number; pythonComments: number; suspiciousStatementCount: number }

export function calculateStats(rows: EntryRow[]): CommentStats {
  const safe = rows.filter((r)=>String(r['安全判定']??'')==='安全').length
  const html = rows.filter((r)=>String(r['注释片段']??'').startsWith('<!--')).length
  const js = rows.filter((r)=>{const f=String(r['注释片段']??'');return f.startsWith('//')||f.startsWith('/*')}).length
  const py = rows.filter((r)=>String(r['注释片段']??'').startsWith('#')).length
  const susp = rows.filter((r)=>SUSPICIOUS_IN_COMMENT.some((s)=>String(r['包含语句']??'').toLowerCase().includes(s))).length
  return { totalEntries: rows.length, safeCount: safe, dangerousCount: rows.length-safe, htmlComments: html, jsComments: js, pythonComments: py, suspiciousStatementCount: susp }
}

export function detectCommentThreats(rows: EntryRow[]): { statement: string; threat: string; severity: string }[] {
  return rows.filter((r)=>String(r['安全判定']??'')!=='安全').map((r)=>{const stmt=String(r['包含语句']??'');let threat='安全判定为危险';let severity='medium';for(const s of SUSPICIOUS_IN_COMMENT){if(stmt.toLowerCase().includes(s)){threat=`包含可疑代码:${s}`;severity=s.includes('script')||s.includes('eval')?'high':'medium';break}}return{statement:stmt.substring(0,100),threat,severity}})
}

export function getDelimiterDistribution(rows: EntryRow[]): { type: string; count: number }[] {
  const map = new Map<string,number>()
  for(const row of rows){ const f=String(row['注释片段']??''); let type='其他'; if(f.startsWith('<!--')) type='HTML注释'; else if(f.startsWith('//')) type='JS单行注释'; else if(f.startsWith('/*')) type='JS多行注释'; else if(f.startsWith('#')) type='Python/Bash注释'; else if(f.startsWith('--')) type='SQL注释'; map.set(type,(map.get(type)??0)+1) }
  return Array.from(map.entries()).map(([t,c])=>({ type:t, count:c })).sort((a,b)=>b.count-a.count)
}

export { COMMENT_DELIMITERS, SUSPICIOUS_IN_COMMENT }