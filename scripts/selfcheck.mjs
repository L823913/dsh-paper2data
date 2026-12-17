import { existsSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { analysisSchema } from '../lib/analysis.js'
import { createTools } from '../lib/tools.js'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const required = [
  'lib/index.js', 'lib/tools.js', 'lib/render.js', 'skills/paper2data.md', 'cordis.patch.yml',
  'README.md', 'README.en.md', 'CHANGELOG.md', 'LICENSE', 'THIRD_PARTY_NOTICES.md',
  'examples/paper-a.txt', 'examples/paper-b.txt', 'examples/analysis-p001.json',
  'examples/analysis-p002.json', 'docs/architecture.md', 'docs/verification.md',
]
const removed = ['lib/fetch.js', 'lib/http.js', 'lib/process.js', 'lib/operations.js', 'lib/adapters']
const failures = []
const check = (condition, message) => {
  if (condition) console.log(`✓ ${message}`)
  else { failures.push(message); console.error(`✗ ${message}`) }
}
for (const path of required) check(existsSync(join(root, path)), `存在 ${path}`)
for (const path of removed) check(!existsSync(join(root, path)), `已移除数据执行模块 ${path}`)
const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'))
check(pkg.name === 'dsh-paper2data' && pkg.version === '0.2.0', '包名与深读版版本正确')
check(pkg.type === 'module' && pkg.main === './lib/index.js', 'ESM 入口符合规范')
check(pkg.dsh?.bundle?.patch === './cordis.patch.yml', '声明 dsh.bundle.patch 自动挂载')
check(pkg.files.includes('lib') && pkg.files.includes('skills') && pkg.files.includes('cordis.patch.yml'), '发布清单包含入口、技能和 Bundle')
check(Boolean(pkg.engines?.dsh) && Boolean(pkg.engines?.node), '声明 DSH 与 Node 兼容闸门')
check(pkg.keywords.includes('dsh-plugin') && pkg.keywords.includes('deepseek-harness'), '包含插件检索 topics')
check(!pkg.dependencies['csv-parse'], '已移除外部 CSV 导入解析依赖')
check(readFileSync(join(root, 'cordis.patch.yml'), 'utf8').includes('id: dsh-paper2data'), 'Bundle id 与包名一致')
for (const file of ['analysis-p001.json', 'analysis-p002.json']) {
  const value = JSON.parse(readFileSync(join(root, 'examples', file), 'utf8'))
  const result = analysisSchema.safeParse(value)
  check(result.success, `${file} 符合深读分析契约`)
  if (!result.success) console.error(result.error)
}
const tools = createTools({ maxPdfMb: 50, maxPapers: 20, maxRenderPages: 12, maxRenderPixels: 25000000 })
check(tools.length === 4, '注册三个深读工具与一个 PDF 视觉渲染工具')
check(new Set(tools.map(tool => tool.name)).size === tools.length, '工具名称唯一')
check(tools.every(tool => tool.parameters.type === 'object' && typeof tool.execute === 'function'), '工具 JSON Schema 与 execute 完整')
const skill = readFileSync(join(root, 'skills', 'paper2data.md'), 'utf8')
check(skill.includes('name: paper2data') && skill.includes('description:'), '技能 frontmatter 完整')
check(skill.includes('storyBeats') && skill.includes('derivationSteps') && skill.includes('queryWindow'), '技能覆盖故事、推导和查询窗口')
if (failures.length) {
  console.error(`\nSELF-CHECK FAILED: ${failures.length} 项失败`)
  process.exitCode = 1
} else {
  console.log('\nSELF-CHECK OK：深读结构、证据/引用契约、四个工具与发布清单完整，数据执行模块已移除。')
  console.log('发布到 GitHub/npm 前仍需填写真实 repository/homepage，并在目标 DSH 版本做挂载验证。')
}
