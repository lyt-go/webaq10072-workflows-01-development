import { readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'

// 送往公开环境的目录不能带内部调试映射：构建后若出现 .map 或 sourceMappingURL 引用，直接失败。
const root = new URL('../dist/', import.meta.url).pathname
const offenders = []

function walk(directory) {
  for (const name of readdirSync(directory)) {
    const path = join(directory, name)
    if (statSync(path).isDirectory()) walk(path)
    else if (name.endsWith('.map')) offenders.push(path)
  }
}

walk(root)
if (offenders.length) {
  console.error('公开构建目录不能包含内部调试映射：')
  for (const file of offenders) console.error(`  ${file}`)
  process.exit(1)
}
console.log('公开构建目录检查通过：未包含内部调试映射')
