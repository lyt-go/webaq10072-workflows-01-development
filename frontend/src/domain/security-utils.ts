/**
 * 安全工具函数集合 - 注入过滤管理台安全检测工具
 * 提供 XSS 检测、SQL 注入检测、HTML 编码解码、危险字符串检测等功能
 */

// ========== XSS 检测 ==========

const XSS_PATTERNS = [
  /<script[\s\S]*?>[\s\S]*?<\/script>/gi,
  /javascript\s*:/gi,
  /vbscript\s*:/gi,
  /on\w+\s*=\s*["'][^"']*["']/gi,
  /<iframe[\s\S]*?>/gi,
  /<object[\s\S]*?>/gi,
  /<embed[\s\S]*?>/gi,
  /expression\s*\(/gi,
  /-moz-binding\s*:/gi,
  /data\s*:\s*text\/html/gi,
  /eval\s*\(/gi,
  /document\.cookie/gi,
  /document\.write/gi,
  /window\.location/gi,
]

export function detectXSS(input: string): { detected: boolean; patterns: string[] } {
  const matched: string[] = []
  for (const pattern of XSS_PATTERNS) {
    if (pattern.test(input)) {
      matched.push(pattern.source)
    }
  }
  return { detected: matched.length > 0, patterns: matched }
}

// ========== HTML 编解码 ==========

const HTML_ENTITIES: Record<string, string> = {
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  '/': '&#x2F;', '`': '&#x60;', '=': '&#x3D;',
}

const HTML_ENTITIES_REV: Record<string, string> = Object.fromEntries(
  Object.entries(HTML_ENTITIES).map(([k, v]) => [v, k])
)

export function htmlEncode(str: string): string {
  return str.replace(/[&<>"'`=/]/g, (char) => HTML_ENTITIES[char] || char)
}

export function htmlDecode(str: string): string {
  return str.replace(/&[#\w]+;/g, (entity) => {
    if (entity in HTML_ENTITIES_REV) return HTML_ENTITIES_REV[entity]
    const match = entity.match(/^&#(\d+);$/)
    if (match) return String.fromCharCode(parseInt(match[1], 10))
    const hexMatch = entity.match(/^&#x([0-9a-f]+);$/i)
    if (hexMatch) return String.fromCharCode(parseInt(hexMatch[1], 16))
    return entity
  })
}

// ========== URL 编码 ==========

export function urlEncode(str: string): string {
  return encodeURIComponent(str)
}

export function fullUrlEncode(str: string): string {
  return str.split('').map((c) => '%' + c.charCodeAt(0).toString(16).toUpperCase().padStart(2, '0')).join('')
}

// ========== 危险字符串检测 ==========

const DANGEROUS_STRINGS = [
  'javascript:', 'vbscript:', 'data:text/html', 'data:image/svg+xml',
  'eval(', 'atob(', 'btoa(', 'Function(', 'setTimeout(', 'setInterval(',
  '__proto__', 'constructor', 'prototype',
  '<script', '<iframe', '<object', '<embed', '<link', '<meta', '<base',
  'onerror=', 'onclick=', 'onload=', 'onmouseover=',
]

export function detectDangerousStrings(input: string): { found: boolean; strings: string[] } {
  const lower = input.toLowerCase()
  const found = DANGEROUS_STRINGS.filter((s) => lower.includes(s))
  return { found: found.length > 0, strings: found }
}

// ========== 输入净化 ==========

export function sanitizeInput(input: string, allowedTags?: string[]): string {
  if (!allowedTags || allowedTags.length === 0) {
    return input.replace(/<[^>]*>/g, '')
  }
  const tagPattern = allowedTags.join('|')
  const stripRegex = new RegExp(`<(?!\/?(?:${tagPattern})(?:\\s[^>]*)?>)[^>]*>`, 'gi')
  return input.replace(stripRegex, '')
}

export function stripEventHandlers(html: string): string {
  return html.replace(/\s+on\w+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]*)/gi, '')
}

export function stripDangerousProtocols(html: string): string {
  return html
    .replace(/(href|src|action|formaction)\s*=\s*["']\s*javascript\s*:[^"']*["']/gi, '$1="#"')
    .replace(/(href|src|action|formaction)\s*=\s*["']\s*vbscript\s*:[^"']*["']/gi, '$1="#"')
    .replace(/(href|src|action|formaction)\s*=\s*["']\s*data\s*:\s*text\/html[^"']*["']/gi, '$1="#"')
}

// ========== SQL 注入检测 ==========

const SQL_INJECTION_PATTERNS = [
  /(\s|^)(SELECT|INSERT|UPDATE|DELETE|DROP|UNION|ALTER|CREATE|TRUNCATE|EXEC|EXECUTE)\s/i,
  /(\s|^)OR\s+['"]?\d+['"]?\s*=\s*['"]?\d+['"]?/i,
  /(\s|^)AND\s+['"]?\d+['"]?\s*=\s*['"]?\d+['"]?/i,
  /--$/m,
  /\/\*[\s\S]*?\*\//,
  /;\s*(DROP|DELETE|INSERT|UPDATE|SELECT)/i,
  /WAITFOR\s+DELAY/i,
  /SLEEP\s*\(\s*\d+\s*\)/i,
  /BENCHMARK\s*\(/i,
  /CONVERT\s*\(\s*int\s*,/i,
  /information_schema/i,
]

export function detectSQLInjection(input: string): { detected: boolean; patterns: string[] } {
  const matched = SQL_INJECTION_PATTERNS
    .filter((p) => p.test(input))
    .map((p) => p.source)
  return { detected: matched.length > 0, patterns: matched }
}

// ========== 风险评分工具 ==========

export function calculateRiskScore(
  findings: { severity: 'critical' | 'high' | 'medium' | 'low'; name: string }[]
): { score: number; level: string } {
  const weights = { critical: 25, high: 15, medium: 8, low: 3 }
  const total = findings.reduce((acc, f) => acc + (weights[f.severity] || 0), 0)
  const score = Math.min(100, total)
  let level = 'safe'
  if (score >= 80) level = 'severe'
  else if (score >= 60) level = 'high'
  else if (score >= 40) level = 'medium'
  else if (score >= 20) level = 'low'
  return { score, level }
}

// ========== 字符串脱敏 ==========

export function maskSensitive(str: string): string {
  return str
    .replace(/([a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})/g, '***@***.***')
    .replace(/(\d{3})\d{4}(\d{4})/g, '$1****$2')
    .replace(/password\s*[=:]\s*\S+/gi, 'password=***')
    .replace(/token\s*[=:]\s*\S+/gi, 'token=***')
}

// ========== 内容摘要 ==========

export function summarize(html: string, maxLength: number = 200): string {
  const text = html.replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim()
  if (text.length <= maxLength) return text
  return text.substring(0, maxLength) + '...'
}

// ========== 标签白名单校验 ==========

const DEFAULT_ALLOWED_TAGS = [
  'a','abbr','article','b','blockquote','br','caption','cite','code',
  'col','colgroup','dd','del','details','dfn','div','dl','dt','em',
  'fieldset','figcaption','figure','footer','h1','h2','h3','h4','h5','h6',
  'header','hgroup','hr','i','img','ins','kbd','li','main','mark',
  'menu','nav','ol','p','pre','q','rp','rt','ruby','s','samp',
  'section','small','span','strong','sub','summary','sup','table',
  'tbody','td','th','thead','time','tr','u','ul','var','wbr',
]

export function validateHtmlTags(html: string): { valid: boolean; invalidTags: string[] } {
  const tagRegex = /<\/?(\w+)[^>]*>/g
  const invalidTags: string[] = []
  let match: RegExpExecArray | null
  while ((match = tagRegex.exec(html)) !== null) {
    const tag = match[1].toLowerCase()
    if (!DEFAULT_ALLOWED_TAGS.includes(tag)) {
      invalidTags.push(tag)
    }
  }
  return { valid: invalidTags.length === 0, invalidTags }
}

// ========== 属性白名单校验 ==========

const DEFAULT_ALLOWED_ATTRS = [
  'href','src','alt','title','class','id','style','width','height',
  'target','rel','type','name','value','placeholder','disabled','readonly',
  'checked','selected','maxlength','autocomplete','autofocus','required',
  'pattern','step','min','max','tabindex','role','aria-label','data-*',
]

export function validateHtmlAttrs(html: string): { valid: boolean; invalidAttrs: string[] } {
  const attrRegex = /\s(\w[\w-]*)\s*=\s*["'][^"']*["']/g
  const invalidAttrs: string[] = []
  let match: RegExpExecArray | null
  while ((match = attrRegex.exec(html)) !== null) {
    const attr = match[1].toLowerCase()
    if (attr.startsWith('data-') || attr.startsWith('aria-')) continue
    if (!DEFAULT_ALLOWED_ATTRS.includes(attr)) {
      invalidAttrs.push(attr)
    }
  }
  return { valid: invalidAttrs.length === 0, invalidAttrs }
}

// ========== 编码检测 ==========

export function detectEncoding(input: string): { type: string; confidence: number }[] {
  const results: { type: string; confidence: number }[] = []
  if (/^[A-Za-z0-9+/]+=*$/.test(input)) results.push({ type: 'Base64', confidence: 0.8 })
  if (/%[0-9A-Fa-f]{2}/.test(input)) results.push({ type: 'URL编码', confidence: 0.7 })
  if (/&#[xX]?[0-9A-Fa-f]+;/.test(input)) results.push({ type: 'HTML实体', confidence: 0.6 })
  if (/\\x[0-9A-Fa-f]{2}/.test(input)) results.push({ type: 'JS十六进制', confidence: 0.5 })
  if (/\\u[0-9A-Fa-f]{4}/.test(input)) results.push({ type: 'JS Unicode', confidence: 0.5 })
  return results.sort((a, b) => b.confidence - a.confidence)
}

// ========== 多层级解码 ==========

export function multiDecode(input: string, maxRounds: number = 5): { result: string; rounds: number } {
  let current = input
  let rounds = 0
  for (let i = 0; i < maxRounds; i++) {
    let changed = false
    try {
      const decoded = decodeURIComponent(current)
      if (decoded !== current) { current = decoded; changed = true }
    } catch { /* noop */ }
    try {
      const decoded = htmlDecode(current)
      if (decoded !== current) { current = decoded; changed = true }
    } catch { /* noop */ }
    const base64Match = current.match(/^[A-Za-z0-9+/]+=*$/)
    if (base64Match) {
      try {
        const decoded = atob(current)
        if (decoded !== current) { current = decoded; changed = true }
      } catch { /* noop */ }
    }
    if (!changed) break
    rounds++
  }
  return { result: current, rounds }
}

// ========== CSP 策略生成 ==========

export function generateCSP(sources: { default?: string[]; script?: string[]; style?: string[]; img?: string[]; font?: string[]; connect?: string[] }): string {
  const directives: string[] = []
  if (sources.default) directives.push(`default-src ${sources.default.join(' ')}`)
  if (sources.script) directives.push(`script-src ${sources.script.join(' ')}`)
  if (sources.style) directives.push(`style-src ${sources.style.join(' ')}`)
  if (sources.img) directives.push(`img-src ${sources.img.join(' ')}`)
  if (sources.font) directives.push(`font-src ${sources.font.join(' ')}`)
  if (sources.connect) directives.push(`connect-src ${sources.connect.join(' ')}`)
  directives.push("object-src 'none'")
  directives.push("frame-ancestors 'self'")
  directives.push("base-uri 'self'")
  directives.push("form-action 'self'")
  return directives.join('; ')
}

export const SECURITY_UTILS_VERSION = '1.0.0'