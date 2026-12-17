import { readFile, rm, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { apply } from '../lib/index.js'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const outputRoot = join(root, 'demo-output')
await rm(outputRoot, { recursive: true, force: true })
const projectPath = join(outputRoot, 'paper2data-workspace')
const tools = new Map()
const context = {
  logger: { info() {}, warn() {} },
  effect(callback) { return callback() },
  tools: { register(tool) { tools.set(tool.name, tool); return () => {} } },
  skills: { register() { return () => {} } },
}
apply(context)
const call = async (name, args) => {
  const result = await tools.get(name).execute(args)
  if (result.kind !== 'success') throw new Error(result.text)
  return result.text
}
const example = name => join(root, 'examples', name)
const log = []
log.push(await call('paper2data_ingest', { projectPath, files: [example('paper-a.txt'), example('paper-b.txt')] }))
for (const paperId of ['p001', 'p002']) {
  const analysis = JSON.parse(await readFile(example(`analysis-${paperId}.json`), 'utf8'))
  log.push(await call('paper2data_save_analysis', { projectPath, paperId, analysis }))
}
log.push(await call('paper2data_build_guide', { projectPath }))
const summary = [
  '# Paper2Data 0.2 论文深读演示', '',
  '> 两篇论文均为合成示例：A 展示新方法、公式、图表和消融验证；B 展示实证故事、动态趋势、稳健性和变量查询窗口。全程不联网，不下载、导入或处理研究数据。', '',
  ...log.map(text => `\`\`\`text\n${text}\n\`\`\``), '',
  '## 请查看', '',
  '- `paper2data-workspace/reports/reading-guide.md`：故事、概念、公式、推导、图表与验证链',
  '- `paper2data-workspace/reports/reasoning-graph.md`：公式—变量—图表—结论 Mermaid 图',
  '- `paper2data-workspace/reports/evidence-matrix.md`：跨论文对照',
  '- `paper2data-workspace/reports/query-windows.json`：变量查询窗口',
  '- `paper2data-workspace/reports/query-windows.csv`：查询窗口表格', '',
].join('\n')
await writeFile(join(outputRoot, 'demo-summary.md'), summary)
console.log(summary)
