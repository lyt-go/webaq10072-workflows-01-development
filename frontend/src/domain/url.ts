import type { EntryRow } from '@/data/types'

export const MODULE = 'url'; export const ENTITY = 'URL解析'; export const NAME = 'URL解析'; export const OPERATION_TERM = "解析URL"
export const FIELDS = ["输入URL", "解析协议", "安全判定", "稿件标识", "经手编辑", "登记日期", "备注"]
export const REQUIRED_FIELDS = ["输入URL", "解析协议", "安全判定"]
export const STATUS_ORDER = ["草稿", "待确认", "已确认", "已撤回"]
export const ACTION_RULES: Record<string, string> = {"解析URL": "已确认", "提交确认": "待确认", "撤回记录": "已撤回"}

const SAFE_PROTOCOLS = ['https:', 'http:', 'mailto:', 'tel:', 'ftp:', 'data:', 'blob:']
const DANGEROUS_PROTOCOLS = ['javascript:', 'vbscript:', 'data:text/html']

export function validate(values: Record<string, string>): string[] {
  const errors: string[] = []
  for (const field of REQUIRED_FIELDS) { if (!values[field]?.trim()) errors.push(field) }
  const url = values['输入URL']?.trim()
  if (url) {
    if (url.split('\n').length > 1) errors.push('输入URL不应包含多行(可能的CRLF注入)')
    if (url.includes('\r') || url.includes('\n')) errors.push('输入URL包含特殊控制字符')
    if (DANGEROUS_PROTOCOLS.some((p) => url.toLowerCase().startsWith(p))) {
      errors.push('检测到危险协议:javascript/vbscript/data:text/html')
    }
    if (url.length > 2083) errors.push('URL长度超过2083字符限制')
    // 检查URL编码注入
    if (/%3C/i.test(url) || /%3E/i.test(url)) errors.push('URL包含HTML标签的URL编码')
  }
  const protocol = values['解析协议']?.trim()
  if (protocol && ![...SAFE_PROTOCOLS, ...DANGEROUS_PROTOCOLS].includes(protocol)) {
    errors.push('解析协议不合法')
  }
  const verdict = values['安全判定']?.trim()
  if (verdict && !['安全', '危险', '可疑'].includes(verdict)) {
    errors.push('安全判定需为 安全/危险/可疑')
  }
  return errors
}

export function actionTarget(action: string): string | undefined { return ACTION_RULES[action] }

export function domainSnapshot(rows: EntryRow[]) {
  return { module: MODULE, entity: ENTITY, artifact: `${ENTITY}状态记录`, count: rows.length, abnormal: rows.filter((row) => row.abnormal).length, byStatus: Object.fromEntries(STATUS_ORDER.map((status) => [status, rows.filter((row) => row.status === status).length])) }
}

export interface UrlStats { totalUrls: number; safeUrls: number; dangerousUrls: number; suspiciousUrls: number; httpsCount: number; dataUrlCount: number; httpCount: number; safeRate: number; dangerousRate: number }

export function calculateStats(rows: EntryRow[]): UrlStats {
  const safe = rows.filter((row) => ['安全'].includes(String(row['安全判定'] ?? ''))).length
  const danger = rows.filter((row) => ['危险'].includes(String(row['安全判定'] ?? ''))).length
  const suspicious = rows.filter((row) => ['可疑'].includes(String(row['安全判定'] ?? ''))).length
  const https = rows.filter((row) => String(row['解析协议'] ?? '') === 'https:').length
  const http = rows.filter((row) => String(row['解析协议'] ?? '') === 'http:').length
  const data = rows.filter((row) => String(row['解析协议'] ?? '').startsWith('data:')).length
  return {
    totalUrls: rows.length, safeUrls: safe, dangerousUrls: danger, suspiciousUrls: suspicious,
    httpsCount: https, dataUrlCount: data, httpCount: http,
    safeRate: rows.length > 0 ? Math.round((safe / rows.length) * 100) : 0,
    dangerousRate: rows.length > 0 ? Math.round((danger / rows.length) * 100) : 0,
  }
}

export function getProtocolDistribution(rows: EntryRow[]): { protocol: string; count: number; safeRate: number; dangerousRate: number }[] {
  const map = new Map<string, { count: number; safe: number; danger: number }>()
  for (const row of rows) {
    const protocol = String(row['解析协议'] ?? '未知')
    const isSafe = String(row['安全判定'] ?? '') === '安全'
    const isDanger = String(row['安全判定'] ?? '') === '危险'
    const existing = map.get(protocol) ?? { count: 0, safe: 0, danger: 0 }
    existing.count++; if (isSafe) existing.safe++; if (isDanger) existing.danger++
    map.set(protocol, existing)
  }
  return Array.from(map.entries()).map(([protocol, data]) => ({
    protocol, count: data.count,
    safeRate: data.count > 0 ? Math.round((data.safe / data.count) * 100) : 0,
    dangerousRate: data.count > 0 ? Math.round((data.danger / data.count) * 100) : 0,
  })).sort((a, b) => b.count - a.count)
}

export function detectDangerousUrls(rows: EntryRow[]): { url: string; protocol: string; reason: string; verdict: string }[] {
  return rows.filter((row) => String(row['安全判定'] ?? '') === '危险').map((row) => {
    const urlStr = String(row['输入URL'] ?? '')
    const protocol = String(row['解析协议'] ?? '')
    let reason = '安全判定为危险'
    if (DANGEROUS_PROTOCOLS.some((p) => urlStr.toLowerCase().startsWith(p))) reason = '使用危险协议'
    if (/%3C/i.test(urlStr) || /%3E/i.test(urlStr)) reason = 'URL编码HTML注入'
    return { url: urlStr.substring(0, 100), protocol, reason, verdict: '危险' }
  })
}

export function getDateAnalysis(rows: EntryRow[]): { date: string; total: number; safe: number; danger: number }[] {
  const map = new Map<string, { total: number; safe: number; danger: number }>()
  for (const row of rows) {
    const date = String(row['登记日期'] ?? '')
    const existing = map.get(date) ?? { total: 0, safe: 0, danger: 0 }
    existing.total++
    if (String(row['安全判定'] ?? '') === '安全') existing.safe++
    if (String(row['安全判定'] ?? '') === '危险') existing.danger++
    map.set(date, existing)
  }
  return Array.from(map.entries()).map(([date, data]) => ({ date, total: data.total, safe: data.safe, danger: data.danger })).sort((a, b) => a.date.localeCompare(b.date))
}

export { SAFE_PROTOCOLS, DANGEROUS_PROTOCOLS }