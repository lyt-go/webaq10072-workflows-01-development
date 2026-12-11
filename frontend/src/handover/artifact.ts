import type { ArtifactFile } from './deployment'

/**
 * 把一份目录（构建目录或它的临时副本）读成部署件文件清单。
 * 目录仅作为收货对象被读取，不会被修改。
 */
export const maxArtifactFiles = 4000
export const maxArtifactBytes = 64 * 1024 * 1024
export const maxEntryBytes = 512 * 1024

async function sha256(buffer: ArrayBuffer): Promise<string> {
  const digest = await globalThis.crypto.subtle.digest('SHA-256', buffer)
  return [...new Uint8Array(digest)].map(byte => byte.toString(16).padStart(2, '0')).join('')
}

/** <input webkitdirectory> 选中目录后按相对路径还原文件。 */
export async function readArtifactFromInput(fileList: FileList): Promise<{ label: string; files: ArtifactFile[] }> {
  const list = [...fileList]
  if (!list.length) throw new Error('所选目录里没有文件')
  const root = ((list[0] as File & { webkitRelativePath?: string }).webkitRelativePath || '').split('/')[0]
  const entries = new Map<string, File[]>()
  for (const file of list) {
    const path = relativePathOf(file, root)
    if (!path) continue
    entries.set(path, [...(entries.get(path) ?? []), file])
  }
  return { label: root || '部署件', files: await readFiles(entries) }
}

function relativePathOf(file: File, root: string): string {
  const raw = (file as File & { webkitRelativePath?: string }).webkitRelativePath || file.name
  const parts = raw.replace(/\\/g, '/').split('/')
  if (root && parts[0] === root) parts.shift()
  return parts.join('/')
}

async function readFiles(entries: Map<string, File[]>): Promise<ArtifactFile[]> {
  if (entries.size > maxArtifactFiles) throw new Error(`部署件文件过多（上限 ${maxArtifactFiles} 个）`)
  let total = 0
  const files: ArtifactFile[] = []
  for (const [path, group] of entries) {
    // 同一路径出现多份时无法确定收到的是哪一份，直接拒收。
    if (group.length > 1) throw new Error(`目录内存在重复路径：${path}`)
    const file = group[0]
    total += file.size
    if (total > maxArtifactBytes) throw new Error('部署件总大小超过 64 MiB')
    const buffer = await file.arrayBuffer()
    const record: ArtifactFile = { path, size: file.size, digest: await sha256(buffer) }
    const text = /(?:html?|js|mjs|css)$/i.test(path) && file.size <= maxEntryBytes
      ? new TextDecoder().decode(buffer)
      : ''
    // 引用调试映射的脚本同样算内部调试映射，要挡在公开目录之外。
    if (/\.map$/i.test(path) || /[#@]\s*sourceMappingURL=/.test(text)) record.debugMap = true
    if (/\.html?$/i.test(path) && file.size <= maxEntryBytes) {
      record.content = text
    }
    files.push(record)
  }
  return files.sort((a, b) => a.path.localeCompare(b.path))
}
