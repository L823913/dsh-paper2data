import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm, stat } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { apply } from '../lib/index.js'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const directory = await mkdtemp(join(tmpdir(), 'paper2data-smoke-'))
const tools = new Map()
const skills = []
const disposers = []
const context = {
  logger: { info() {}, warn() {} },
  effect(callback) { const dispose = callback(); if (typeof dispose === 'function') disposers.push(dispose) },
  tools: { register(tool) { tools.set(tool.name, tool); return () => tools.delete(tool.name) } },
  skills: { register(skill) { skills.push(skill); return () => skills.splice(skills.indexOf(skill), 1) } },
}

try {
  apply(context)
  assert.equal(tools.size, 4)
  assert.equal(skills.length, 1)
  const project = join(directory, 'project')
  const call = async (name, args) => {
    const result = await tools.get(name).execute(args)
    assert.equal(result.kind, 'success', `${name}: ${result.text}`)
    return result
  }
  await call('paper2data_ingest', { projectPath: project, files: [join(root, 'examples', 'paper-b.txt')] })
  const analysis = JSON.parse(await readFile(join(root, 'examples', 'analysis-p002.json'), 'utf8'))
  await call('paper2data_save_analysis', { projectPath: project, paperId: 'p001', analysis })
  await call('paper2data_build_guide', { projectPath: project })
  const guide = await readFile(join(project, 'reports', 'reading-guide.md'), 'utf8')
  assert.match(guide, /双向固定效应模型/)
  assert.match(guide, /只规划，不执行/)
  const queries = JSON.parse(await readFile(join(project, 'reports', 'query-windows.json'), 'utf8'))
  assert.equal(queries.readyCount, 2)
  assert.equal(queries.incompleteCount, 1)
  await assert.rejects(stat(join(project, 'data')), { code: 'ENOENT' })
  for (const dispose of disposers.reverse()) dispose()
  assert.equal(tools.size, 0)
  console.log('SMOKE OK：四个工具和技能注册/释放成功；故事、公式、图表、验证链与查询窗口流程成功；未创建任何数据执行目录。')
} finally {
  await rm(directory, { recursive: true, force: true })
}
