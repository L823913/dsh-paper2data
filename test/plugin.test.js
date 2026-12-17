import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm, stat } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { createHarness, example, expectSuccess, invoke } from '../test-utils/helpers.mjs'

async function loadExample(name) {
  return JSON.parse(await readFile(example(name), 'utf8'))
}

test('完整深读流程：故事、概念、公式、图表、验证链和查询窗口', async t => {
  const directory = await mkdtemp(join(tmpdir(), 'paper2data-reader-'))
  t.after(() => rm(directory, { recursive: true, force: true }))
  const harness = createHarness()
  assert.equal(harness.tools.size, 4)
  assert.equal(harness.skills.length, 1)
  assert.equal(harness.skills[0].name, 'paper2data')

  const ingested = expectSuccess(await invoke(harness, 'paper2data_ingest', {
    projectPath: directory,
    files: [example('paper-a.txt'), example('paper-b.txt')],
  }))
  assert.match(ingested.text, /p001/)
  assert.match(ingested.text, /p002/)
  assert.match(ingested.text, /2 页/)
  const text = await readFile(join(directory, 'papers', 'p001', 'text.txt'), 'utf8')
  assert.match(text, /===== PAGE 2 =====/)

  expectSuccess(await invoke(harness, 'paper2data_save_analysis', {
    projectPath: directory, paperId: 'p001', analysis: await loadExample('analysis-p001.json'),
  }))
  expectSuccess(await invoke(harness, 'paper2data_save_analysis', {
    projectPath: directory, paperId: 'p002', analysis: await loadExample('analysis-p002.json'),
  }))
  const saved = JSON.parse(await readFile(join(directory, 'analyses', 'p002.json'), 'utf8'))
  assert.equal(saved.schemaVersion, 2)
  assert.equal(saved.referenceVerification.status, 'verified')
  assert.ok(saved.evidenceVerification.quotesChecked >= 20)

  expectSuccess(await invoke(harness, 'paper2data_build_guide', { projectPath: directory }))
  const guide = await readFile(join(directory, 'reports', 'reading-guide.md'), 'utf8')
  assert.match(guide, /作者要讲一个什么故事/)
  assert.match(guide, /公式\(2\)：自适应权重/)
  assert.match(guide, /模型补全推导/)
  assert.match(guide, /Figure 1/)
  assert.match(guide, /只规划，不执行/)
  assert.match(guide, /GDP平减指数/)
  const graph = await readFile(join(directory, 'reports', 'reasoning-graph.md'), 'utf8')
  assert.match(graph, /flowchart LR/)
  assert.ok(graph.includes('f1 -->|推导为| f2'))
  assert.ok(graph.includes('tab2 -->|支持或展示| c1'))

  const queries = JSON.parse(await readFile(join(directory, 'reports', 'query-windows.json'), 'utf8'))
  assert.equal(queries.readyCount, 2)
  assert.equal(queries.incompleteCount, 1)
  assert.equal(queries.windows.length, 3)
  assert.ok(queries.windows.every(item => item.executionStatus === 'not_executed_by_design'))
  assert.equal(queries.windows[0].timeRange.start, '2011')
  assert.match(await readFile(join(directory, 'reports', 'query-windows.csv'), 'utf8'), /v_broadband/)
  await assert.rejects(stat(join(directory, 'data')), { code: 'ENOENT' })
})

test('伪造引文、无效公式引用和循环依赖都会被拒绝', async t => {
  const directory = await mkdtemp(join(tmpdir(), 'paper2data-validation-'))
  t.after(() => rm(directory, { recursive: true, force: true }))
  const harness = createHarness()
  expectSuccess(await invoke(harness, 'paper2data_ingest', { projectPath: directory, files: [example('paper-a.txt')] }))
  const valid = await loadExample('analysis-p001.json')

  const fake = structuredClone(valid)
  fake.formulas[0].evidence[0].quote = 'This formula evidence was invented and does not occur in the paper.'
  const fakeResult = await invoke(harness, 'paper2data_save_analysis', { projectPath: directory, paperId: 'p001', analysis: fake })
  assert.equal(fakeResult.kind, 'error')
  assert.match(fakeResult.text, /证据核验失败/)

  const missing = structuredClone(valid)
  missing.formulas[2].dependsOn = ['missing_formula']
  const missingResult = await invoke(harness, 'paper2data_save_analysis', { projectPath: directory, paperId: 'p001', analysis: missing })
  assert.equal(missingResult.kind, 'error')
  assert.match(missingResult.text, /不存在的 formula id/)

  const cyclic = structuredClone(valid)
  cyclic.formulas[0].dependsOn = ['f3']
  const cyclicResult = await invoke(harness, 'paper2data_save_analysis', { projectPath: directory, paperId: 'p001', analysis: cyclic })
  assert.equal(cyclicResult.kind, 'error')
  assert.match(cyclicResult.text, /循环/)

  const emptyStory = structuredClone(valid)
  emptyStory.readingGuide.narrative = '   '
  const emptyResult = await invoke(harness, 'paper2data_save_analysis', { projectPath: directory, paperId: 'p001', analysis: emptyStory })
  assert.equal(emptyResult.kind, 'error')
  assert.match(emptyResult.text, /参数校验失败/)
})

test('ready 查询窗口缺少年限或返回字段时降级要求校验', async t => {
  const directory = await mkdtemp(join(tmpdir(), 'paper2data-query-'))
  t.after(() => rm(directory, { recursive: true, force: true }))
  const harness = createHarness()
  expectSuccess(await invoke(harness, 'paper2data_ingest', { projectPath: directory, files: [example('paper-b.txt')] }))
  const analysis = await loadExample('analysis-p002.json')
  analysis.variables[0].queryWindow.timeRange.start = ''
  const result = await invoke(harness, 'paper2data_save_analysis', { projectPath: directory, paperId: 'p001', analysis })
  assert.equal(result.kind, 'error')
  assert.match(result.text, /ready 查询窗口必须明确起止时间/)
})

test('同批重复论文去重，非导入工具不会意外创建新项目', async t => {
  const directory = await mkdtemp(join(tmpdir(), 'paper2data-duplicates-'))
  t.after(() => rm(directory, { recursive: true, force: true }))
  const project = join(directory, 'project')
  const harness = createHarness()
  const result = expectSuccess(await invoke(harness, 'paper2data_ingest', {
    projectPath: project, files: [example('paper-a.txt'), example('paper-a.txt')],
  }))
  assert.match(result.text, /已存在，跳过重复导入/)
  assert.doesNotMatch(result.text, /p002/)
  const missing = join(directory, 'must-not-be-created')
  const guide = await invoke(harness, 'paper2data_build_guide', { projectPath: missing })
  assert.equal(guide.kind, 'error')
  assert.match(guide.text, /不是有效的 Paper2Data 项目/)
  await assert.rejects(readFile(join(missing, 'project.json'), 'utf8'), { code: 'ENOENT' })
})

test('原始 JSON Schema 工具的非法输入在 execute 内被拦截', async () => {
  const harness = createHarness()
  const result = await invoke(harness, 'paper2data_ingest', { projectPath: '', files: 'not-an-array' })
  assert.equal(result.kind, 'error')
  assert.match(result.text, /参数校验失败/)
  for (const tool of harness.tools.values()) {
    assert.equal(tool.parameters.type, 'object')
    assert.equal(tool.output.schema.required.includes('text'), true)
  }
})
