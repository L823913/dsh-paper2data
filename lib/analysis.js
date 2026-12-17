import { readFile, readdir } from 'node:fs/promises'
import { resolve } from 'node:path'
import { stringify } from 'csv-stringify/sync'
import { z } from 'zod'
import {
  normalizeEvidence, readJson, requireProject, safeArtifactPath, success, ToolError, writeJson, writeText,
} from './utils.js'

const evidenceSchema = z.object({
  page: z.number().int().positive(),
  quote: z.string().trim().min(8).max(3000),
  section: z.string().max(200).optional().default(''),
}).strict()
const evidenceList = z.array(evidenceSchema).min(1).max(30)
const id = z.string().regex(/^[A-Za-z][A-Za-z0-9_-]{0,49}$/)
const idList = z.array(id).max(100).optional().default([])
const strings = z.array(z.string().max(3000)).max(100).optional().default([])
const optionalText = z.string().max(10000).optional().default('')
const claimSchema = z.object({
  id,
  statement: z.string().trim().min(1).max(5000),
  evidence: evidenceList,
  confidence: z.number().min(0).max(1).optional().default(0.5),
}).strict()

const storyBeatSchema = z.object({
  order: z.number().int().positive(),
  title: z.string().trim().min(1).max(500),
  whatAuthorDoes: z.string().trim().min(1).max(5000),
  whyItMatters: z.string().max(5000).optional().default(''),
  claimIds: idList,
  formulaIds: idList,
  exhibitIds: idList,
  evidence: evidenceList,
}).strict()

const conceptSchema = z.object({
  id,
  name: z.string().trim().min(1).max(500),
  definition: z.string().trim().min(1).max(5000),
  whyItMatters: optionalText,
  novelty: optionalText,
  commonConfusion: optionalText,
  evidence: evidenceList,
}).strict()

const formulaSchema = z.object({
  id,
  label: z.string().max(200).optional().default(''),
  page: z.number().int().positive(),
  expression: z.string().trim().min(1).max(10000),
  format: z.enum(['latex', 'plain_text']).optional().default('latex'),
  transcription: z.enum(['verbatim_text', 'reconstructed', 'uncertain']),
  purpose: z.string().trim().min(1).max(5000),
  symbols: z.array(z.object({
    symbol: z.string().max(500), meaning: z.string().max(3000), unit: z.string().max(200).optional().default(''),
  }).strict()).max(100).optional().default([]),
  assumptions: strings,
  derivationSteps: z.array(z.object({
    order: z.number().int().positive(),
    expression: z.string().max(10000),
    explanation: z.string().max(5000),
    source: z.enum(['paper_explicit', 'agent_derivation', 'standard_identity']),
  }).strict()).max(100).optional().default([]),
  dependsOn: idList,
  variableIds: idList,
  evidence: evidenceList,
}).strict()

const exhibitSchema = z.object({
  id,
  kind: z.enum(['figure', 'table', 'algorithm', 'example']),
  label: z.string().max(200),
  page: z.number().int().positive(),
  caption: optionalText,
  reading: z.string().trim().min(1).max(10000),
  elements: z.array(z.object({ name: z.string().max(500), meaning: z.string().max(3000) }).strict()).max(100).optional().default([]),
  linkedFormulaIds: idList,
  linkedConceptIds: idList,
  claimIds: idList,
  variableIds: idList,
  visualStatus: z.enum(['caption_only', 'text_only', 'visually_inspected']),
  visualNotes: optionalText,
  evidence: evidenceList,
}).strict().superRefine((exhibit, context) => {
  if (exhibit.visualStatus === 'visually_inspected' && !exhibit.visualNotes.trim()) {
    context.addIssue({ code: 'custom', path: ['visualNotes'], message: '声称已查看图像时必须记录实际视觉检查内容' })
  }
})

const validationSchema = z.object({
  step: z.number().int().positive(),
  question: z.string().trim().min(1).max(5000),
  method: z.string().trim().min(1).max(5000),
  formulaIds: idList,
  exhibitIds: idList,
  claimIds: idList,
  result: z.string().trim().min(1).max(5000),
  limitations: strings,
  evidence: evidenceList,
}).strict()

const queryWindowSchema = z.object({
  status: z.enum(['ready', 'partial', 'unknown', 'not_applicable']),
  source: z.string().max(3000),
  timeRange: z.object({
    start: z.string().max(100).optional().default(''),
    end: z.string().max(100).optional().default(''),
    frequency: z.enum(['year', 'quarter', 'month', 'week', 'day', 'irregular', 'event', 'unknown']).optional().default('unknown'),
  }).strict(),
  observationUnit: z.string().max(1000).optional().default(''),
  filters: z.array(z.object({
    field: z.string().max(500),
    operator: z.enum(['eq', 'neq', 'in', 'between', 'gte', 'lte', 'contains', 'exists', 'other']),
    values: z.array(z.string().max(1000)).max(100).optional().default([]),
    reason: z.string().max(2000).optional().default(''),
  }).strict()).max(100).optional().default([]),
  returnFields: z.array(z.string().max(500)).max(200).optional().default([]),
  joinKeys: z.array(z.string().max(500)).max(50).optional().default([]),
  notes: strings,
  evidence: evidenceList,
}).strict().superRefine((query, context) => {
  if (query.status === 'ready') {
    if (!query.source.trim()) context.addIssue({ code: 'custom', path: ['source'], message: 'ready 查询窗口必须明确数据来源' })
    if (!query.timeRange.start || !query.timeRange.end) context.addIssue({ code: 'custom', path: ['timeRange'], message: 'ready 查询窗口必须明确起止时间；缺失时改用 partial' })
    if (!query.returnFields.length) context.addIssue({ code: 'custom', path: ['returnFields'], message: 'ready 查询窗口必须明确返回字段' })
  }
})

const variableSchema = z.object({
  id,
  name: z.string().trim().min(1).max(300),
  concept: z.string().trim().max(200).optional().default(''),
  role: z.enum(['dependent', 'independent', 'mediator', 'moderator', 'control', 'fixed_effect', 'instrument', 'treatment', 'outcome', 'other']),
  definition: optionalText,
  measure: optionalText,
  unit: z.string().max(200).optional().default(''),
  dataSource: z.string().max(3000).optional().default(''),
  coverage: z.string().max(1000).optional().default(''),
  processing: strings,
  queryWindow: queryWindowSchema.nullable().optional().default(null),
  evidence: evidenceList,
  confidence: z.number().min(0).max(1).optional().default(0.5),
  unresolved: strings,
}).strict()

export const analysisSchema = z.object({
  title: z.string().trim().min(1).max(1000),
  authors: z.array(z.string().max(300)).max(100).optional().default([]),
  year: z.number().int().min(1000).max(2100).nullable().optional().default(null),
  doi: z.string().max(500).optional().default(''),
  researchQuestion: optionalText,
  design: optionalText,
  sample: optionalText,
  readingGuide: z.object({
    oneSentence: z.string().trim().min(1).max(5000),
    problem: z.string().trim().min(1).max(5000),
    gap: z.string().trim().min(1).max(5000),
    coreIdea: z.string().trim().min(1).max(5000),
    narrative: z.string().trim().min(1).max(15000),
    prerequisites: strings,
    storyBeats: z.array(storyBeatSchema).min(1).max(100),
  }).strict(),
  conclusions: z.array(claimSchema).min(1).max(100),
  concepts: z.array(conceptSchema).max(300).optional().default([]),
  formulas: z.array(formulaSchema).max(300).optional().default([]),
  exhibits: z.array(exhibitSchema).max(300).optional().default([]),
  validationChain: z.array(validationSchema).max(300).optional().default([]),
  variables: z.array(variableSchema).max(300).optional().default([]),
  dataAvailability: optionalText,
  limitations: strings,
  openQuestions: strings,
  notes: optionalText,
}).strict()

export function splitPages(text) {
  const pages = new Map()
  const marker = /^===== PAGE (\d+) =====$/gm
  const matches = [...text.matchAll(marker)]
  for (let index = 0; index < matches.length; index += 1) {
    const match = matches[index]
    const start = match.index + match[0].length
    const end = index + 1 < matches.length ? matches[index + 1].index : text.length
    pages.set(Number(match[1]), text.slice(start, end).trim())
  }
  return pages
}

function collectEvidence(value, path = 'analysis', output = []) {
  if (Array.isArray(value)) {
    value.forEach((item, index) => collectEvidence(item, `${path}.${index}`, output))
  } else if (value && typeof value === 'object') {
    for (const [key, child] of Object.entries(value)) {
      if (key === 'evidence' && Array.isArray(child)) {
        child.forEach((item, index) => output.push({ evidence: item, path: `${path}.evidence.${index}` }))
      } else collectEvidence(child, `${path}.${key}`, output)
    }
  }
  return output
}

function verifyReferences(analysis) {
  const failures = []
  const groups = {
    claim: analysis.conclusions,
    concept: analysis.concepts,
    formula: analysis.formulas,
    exhibit: analysis.exhibits,
    variable: analysis.variables,
  }
  const maps = {}
  const globalIds = new Map()
  for (const [kind, items] of Object.entries(groups)) {
    const map = new Map()
    for (const item of items) {
      if (map.has(item.id)) failures.push(`${kind} id 重复：${item.id}`)
      if (globalIds.has(item.id)) failures.push(`跨类型 id 重复：${item.id}（${globalIds.get(item.id)} 与 ${kind}）`)
      map.set(item.id, item)
      globalIds.set(item.id, kind)
    }
    maps[kind] = map
  }
  const links = (ids, kind, path) => ids.forEach((item, index) => {
    if (!maps[kind].has(item)) failures.push(`${path}.${index}: 引用了不存在的 ${kind} id「${item}」`)
  })
  analysis.formulas.forEach((item, index) => {
    links(item.dependsOn, 'formula', `formulas.${index}.dependsOn`)
    links(item.variableIds, 'variable', `formulas.${index}.variableIds`)
    if (item.dependsOn.includes(item.id)) failures.push(`formulas.${index}: 公式不能依赖自身`)
    if (!item.evidence.some(evidence => evidence.page === item.page)) failures.push(`formulas.${index}: 主公式页码 ${item.page} 没有对应证据`)
    const orders = item.derivationSteps.map(step => step.order)
    if (new Set(orders).size !== orders.length) failures.push(`formulas.${index}: derivationSteps.order 重复`)
  })
  analysis.exhibits.forEach((item, index) => {
    links(item.linkedFormulaIds, 'formula', `exhibits.${index}.linkedFormulaIds`)
    links(item.linkedConceptIds, 'concept', `exhibits.${index}.linkedConceptIds`)
    links(item.claimIds, 'claim', `exhibits.${index}.claimIds`)
    links(item.variableIds, 'variable', `exhibits.${index}.variableIds`)
    if (!item.evidence.some(evidence => evidence.page === item.page)) failures.push(`exhibits.${index}: 图表页码 ${item.page} 没有对应证据`)
  })
  analysis.readingGuide.storyBeats.forEach((item, index) => {
    links(item.claimIds, 'claim', `readingGuide.storyBeats.${index}.claimIds`)
    links(item.formulaIds, 'formula', `readingGuide.storyBeats.${index}.formulaIds`)
    links(item.exhibitIds, 'exhibit', `readingGuide.storyBeats.${index}.exhibitIds`)
  })
  analysis.validationChain.forEach((item, index) => {
    links(item.claimIds, 'claim', `validationChain.${index}.claimIds`)
    links(item.formulaIds, 'formula', `validationChain.${index}.formulaIds`)
    links(item.exhibitIds, 'exhibit', `validationChain.${index}.exhibitIds`)
  })
  const beatOrders = analysis.readingGuide.storyBeats.map(item => item.order)
  if (new Set(beatOrders).size !== beatOrders.length) failures.push('readingGuide.storyBeats.order 不能重复')
  const validationOrders = analysis.validationChain.map(item => item.step)
  if (new Set(validationOrders).size !== validationOrders.length) failures.push('validationChain.step 不能重复')

  const visiting = new Set()
  const visited = new Set()
  const visit = formulaId => {
    if (visiting.has(formulaId)) { failures.push(`公式依赖存在循环：${formulaId}`); return }
    if (visited.has(formulaId)) return
    visiting.add(formulaId)
    for (const dependency of maps.formula.get(formulaId)?.dependsOn ?? []) {
      if (maps.formula.has(dependency)) visit(dependency)
    }
    visiting.delete(formulaId)
    visited.add(formulaId)
  }
  analysis.formulas.forEach(item => visit(item.id))
  if (failures.length) throw new ToolError(`推理链引用校验失败（${failures.length} 处）。`, failures.slice(0, 30).join('\n'))
  return { linkedObjects: globalIds.size }
}

async function verifyEvidence(root, paper, analysis) {
  const text = await readFile(safeArtifactPath(root, paper.textFile), 'utf8')
  const pages = splitPages(text)
  const failures = []
  const entries = collectEvidence(analysis)
  for (const { evidence, path } of entries) {
    const page = pages.get(evidence.page)
    if (page === undefined) failures.push(`${path}: 页码 ${evidence.page} 不存在`)
    else if (!normalizeEvidence(page).includes(normalizeEvidence(evidence.quote))) {
      failures.push(`${path}: 第 ${evidence.page} 页未找到该引文，请从 text.txt 原样复制（可跨行，不要改写）`)
    }
  }
  if (failures.length) throw new ToolError(`证据核验失败（${failures.length} 处）。`, failures.slice(0, 30).join('\n'))
  return { verifiedEvidence: entries.length }
}

export async function saveAnalysis(args) {
  const root = await requireProject(args.projectPath)
  let paper
  try {
    paper = await readJson(safeArtifactPath(root, `papers/${args.paperId}/metadata.json`))
  } catch {
    throw new ToolError(`论文 ${args.paperId} 不存在。`, '请先调用 paper2data_ingest。')
  }
  const references = verifyReferences(args.analysis)
  const verification = await verifyEvidence(root, paper, args.analysis)
  const record = {
    schemaVersion: 2,
    paperId: args.paperId,
    ...args.analysis,
    evidenceVerification: {
      status: 'verified',
      method: 'NFKC + whitespace-normalized exact substring within the cited extracted page',
      quotesChecked: verification.verifiedEvidence,
      verifiedAt: new Date().toISOString(),
    },
    referenceVerification: { status: 'verified', ...references },
  }
  await writeJson(safeArtifactPath(root, `analyses/${args.paperId}.json`), record)
  return success([
    `【深读分析已保存】${args.paperId}｜${record.title}`,
    `故事步骤 ${record.readingGuide.storyBeats.length}；结论 ${record.conclusions.length}；概念 ${record.concepts.length}；公式 ${record.formulas.length}；图表/示例 ${record.exhibits.length}；验证步骤 ${record.validationChain.length}；变量 ${record.variables.length}。`,
    `已核验引文 ${verification.verifiedEvidence} 处；已检查 ${references.linkedObjects} 个对象的 id 与跨引用。`,
    `文件：analyses/${args.paperId}.json`,
    '引文存在性和对象链接已验证；公式转写、模型补推导、图表视觉判断和语义概括仍需研究者复核。',
  ].join('\n'))
}

async function loadAnalyses(root) {
  const entries = await readdir(resolve(root, 'analyses'), { withFileTypes: true })
  const records = []
  for (const entry of entries) {
    if (entry.isFile() && entry.name.endsWith('.json')) records.push(await readJson(resolve(root, 'analyses', entry.name)))
  }
  return records.sort((a, b) => a.paperId.localeCompare(b.paperId))
}

function md(value) {
  return String(value ?? '').replaceAll('|', '\\|').replace(/\s+/g, ' ').trim() || '—'
}
function evidenceLabel(evidence) {
  return evidence.map(item => `p.${item.page} “${item.quote}”`).join('<br>')
}
function refs(ids) {
  return ids.length ? ids.map(item => `\`${item}\``).join('、') : '—'
}
function block(lines, heading, content, level = 3) {
  if (content === undefined || content === null || content === '' || (Array.isArray(content) && !content.length)) return
  lines.push(`${'#'.repeat(level)} ${heading}`, '', Array.isArray(content) ? content.map(item => `- ${item}`).join('\n') : content, '')
}

function renderPaper(record) {
  const guide = record.readingGuide
  const lines = [
    `# ${record.title}｜论文深读指南`, '',
    `论文编号：${record.paperId}｜作者：${record.authors.join('、') || '未提取'}｜年份：${record.year ?? '未提取'}｜DOI：${record.doi || '未提取'}`, '',
    '> 所有原文引文已通过页级存在性核验。公式 LaTeX、模型补全推导、图表含义和故事线概括属于分析结果，不等于作者原文。', '',
    '## 1. 一句话读懂这篇论文', '', guide.oneSentence, '',
    '## 2. 作者要讲一个什么故事', '',
    `- **研究问题**：${guide.problem}`,
    `- **已有研究缺口**：${guide.gap}`,
    `- **核心洞察**：${guide.coreIdea}`,
    `- **研究设计**：${record.design || '未提取'}`,
    `- **样本/对象**：${record.sample || '未提取'}`, '',
    '### 完整叙事', '', guide.narrative, '',
    '### 建议先修知识', '', guide.prerequisites.length ? guide.prerequisites.map(item => `- ${item}`).join('\n') : '未记录', '',
    '### 故事如何一步步展开', '',
  ]
  for (const beat of [...guide.storyBeats].sort((a, b) => a.order - b.order)) {
    lines.push(`#### ${beat.order}. ${beat.title}`, '', beat.whatAuthorDoes, '')
    if (beat.whyItMatters) lines.push(`**为什么这一步重要**：${beat.whyItMatters}`, '')
    lines.push(`**关联**：结论 ${refs(beat.claimIds)}｜公式 ${refs(beat.formulaIds)}｜图表/示例 ${refs(beat.exhibitIds)}`, '', `**原文证据**：${evidenceLabel(beat.evidence)}`, '')
  }

  lines.push('## 3. 新概念与方法词典', '')
  if (!record.concepts.length) lines.push('未提取独立概念；这不代表论文没有新概念。', '')
  for (const concept of record.concepts) {
    lines.push(`### ${concept.id}｜${concept.name}`, '', concept.definition, '')
    block(lines, '它在故事中的作用', concept.whyItMatters)
    block(lines, '新在哪里', concept.novelty)
    block(lines, '容易与什么混淆', concept.commonConfusion)
    lines.push(`**原文证据**：${evidenceLabel(concept.evidence)}`, '')
  }

  lines.push('## 4. 公式、符号与推导', '')
  if (!record.formulas.length) lines.push('未提取公式；如果原文含公式，应检查是否因 PDF 抽取乱码而遗漏。', '')
  for (const formula of record.formulas) {
    lines.push(`### ${formula.id}｜${formula.label || '未编号公式'}`, '',
      `页码：${formula.page}｜转写状态：${formula.transcription}｜格式：${formula.format}`, '',
      `\`\`\`${formula.format === 'latex' ? 'latex' : 'text'}`, formula.expression, '```', '',
      `**在论证中的作用**：${formula.purpose}`, '')
    if (formula.symbols.length) {
      lines.push('| 符号 | 含义 | 单位 |', '|---|---|---|')
      formula.symbols.forEach(symbol => lines.push(`| ${md(symbol.symbol)} | ${md(symbol.meaning)} | ${md(symbol.unit)} |`))
      lines.push('')
    }
    block(lines, '成立假设', formula.assumptions)
    lines.push(`**前置公式**：${refs(formula.dependsOn)}｜**涉及数据变量**：${refs(formula.variableIds)}`, '')
    if (formula.derivationSteps.length) {
      lines.push('#### 推导步骤', '')
      for (const step of [...formula.derivationSteps].sort((a, b) => a.order - b.order)) {
        const source = { paper_explicit: '论文明确写出', agent_derivation: '模型补全推导', standard_identity: '标准数学恒等式' }[step.source]
        lines.push(`**${step.order}. ${source}**`, '', step.explanation, '')
        if (step.expression) lines.push('```text', step.expression, '```', '')
      }
    }
    lines.push(`**原文证据**：${evidenceLabel(formula.evidence)}`, '')
  }

  lines.push('## 5. 图表、算法与示例如何承接公式', '')
  if (!record.exhibits.length) lines.push('未提取图表、算法或示例。', '')
  for (const exhibit of record.exhibits) {
    lines.push(`### ${exhibit.id}｜${exhibit.kind} ${exhibit.label}`, '',
      `页码：${exhibit.page}｜视觉状态：${exhibit.visualStatus}`, '',
      `**标题/说明**：${exhibit.caption || '未提取'}`, '',
      `**如何阅读**：${exhibit.reading}`, '')
    if (exhibit.elements.length) {
      lines.push('| 图中/表中元素 | 含义 |', '|---|---|')
      exhibit.elements.forEach(element => lines.push(`| ${md(element.name)} | ${md(element.meaning)} |`))
      lines.push('')
    }
    lines.push(`**反向链接**：公式 ${refs(exhibit.linkedFormulaIds)}｜概念 ${refs(exhibit.linkedConceptIds)}｜结论 ${refs(exhibit.claimIds)}｜变量 ${refs(exhibit.variableIds)}`, '')
    if (exhibit.visualNotes) lines.push(`**视觉检查说明**：${exhibit.visualNotes}`, '')
    if (exhibit.visualStatus !== 'visually_inspected') lines.push('> 当前只依据正文/标题等文本分析，不能声称已检查图中曲线、柱形、颜色或图像细节。', '')
    lines.push(`**原文证据**：${evidenceLabel(exhibit.evidence)}`, '')
  }

  lines.push('## 6. 作者如何一步步验证结论', '')
  for (const conclusion of record.conclusions) {
    lines.push(`- **${conclusion.id}**：${conclusion.statement}  \n  证据：${evidenceLabel(conclusion.evidence)}`)
  }
  lines.push('')
  if (!record.validationChain.length) lines.push('未提取独立验证链。', '')
  for (const step of [...record.validationChain].sort((a, b) => a.step - b.step)) {
    lines.push(`### 验证 ${step.step}：${step.question}`, '',
      `- **方法**：${step.method}`,
      `- **使用公式**：${refs(step.formulaIds)}`,
      `- **对应图表/示例**：${refs(step.exhibitIds)}`,
      `- **检验结论**：${refs(step.claimIds)}`,
      `- **结果**：${step.result}`,
      `- **局限**：${step.limitations.join('；') || '未记录'}`,
      `- **原文证据**：${evidenceLabel(step.evidence)}`, '')
  }

  lines.push('## 7. 特定变量的数据查询窗口（只规划，不执行）', '')
  if (!record.variables.length) lines.push('未提取数据变量。', '')
  for (const variable of record.variables) {
    lines.push(`### ${variable.id}｜${variable.name}（${variable.role}）`, '',
      `- **定义/测量**：${variable.definition || '未提取'}；${variable.measure || '未提取'}${variable.unit ? `；单位：${variable.unit}` : ''}`,
      `- **论文数据源**：${variable.dataSource || '未提取'}｜**论文覆盖**：${variable.coverage || '未提取'}`,
      `- **论文处理方法**：${variable.processing.join('；') || '未提取'}`,
      `- **原文证据**：${evidenceLabel(variable.evidence)}`, '')
    const query = variable.queryWindow
    if (!query) {
      lines.push('查询窗口：未建立。', '')
      continue
    }
    lines.push(`- **窗口状态**：${query.status}｜**查询来源**：${query.source || '未明确'}`,
      `- **时间范围**：${query.timeRange.start || '未明确'} → ${query.timeRange.end || '未明确'}｜**频率**：${query.timeRange.frequency}`,
      `- **观测单位**：${query.observationUnit || '未明确'}`,
      `- **返回字段**：${query.returnFields.join('、') || '未明确'}`,
      `- **连接键**：${query.joinKeys.join('、') || '未明确'}`)
    if (query.filters.length) {
      lines.push('', '| 筛选字段 | 操作符 | 值 | 原因 |', '|---|---|---|---|')
      query.filters.forEach(filter => lines.push(`| ${md(filter.field)} | ${filter.operator} | ${md(filter.values.join('、'))} | ${md(filter.reason)} |`))
    }
    lines.push('', `- **查询说明**：${query.notes.join('；') || '无'}`,
      `- **窗口证据**：${evidenceLabel(query.evidence)}`,
      `- **尚未解决**：${variable.unresolved.join('；') || '未记录；不代表没有缺口'}`, '')
  }
  block(lines, '8. 数据可得性', record.dataAvailability, 2)
  block(lines, '9. 阅读与复现局限', [...record.limitations, ...record.openQuestions], 2)
  if (record.notes) block(lines, '10. 备注', record.notes, 2)
  return lines.join('\n')
}

function renderComparison(records) {
  const lines = [
    '# 跨论文结论与变量对照', '',
    '> 本报告用于辅助阅读。概念对齐、语义概括和查询窗口需要研究者复核；插件不下载或导入数据。', '',
    '## 结论对照', '', '| 论文 | 结论 | 证据 |', '|---|---|---|',
  ]
  for (const record of records) for (const conclusion of record.conclusions) {
    lines.push(`| ${md(record.paperId)}: ${md(record.title)} | ${md(conclusion.id)}: ${md(conclusion.statement)} | ${md(evidenceLabel(conclusion.evidence))} |`)
  }
  lines.push('', '## 变量与查询窗口对照', '', '| 论文 | 变量 | 角色 | 测量 | 论文来源 | 时间窗口 | 观测单位 | 状态 |', '|---|---|---|---|---|---|---|---|')
  for (const record of records) for (const variable of record.variables) {
    const query = variable.queryWindow
    lines.push(`| ${md(record.paperId)} | ${md(variable.name)} | ${variable.role} | ${md(variable.measure)} | ${md(variable.dataSource)} | ${md(query ? `${query.timeRange.start} → ${query.timeRange.end} / ${query.timeRange.frequency}` : '未建立')} | ${md(query?.observationUnit)} | ${query?.status ?? 'unknown'} |`)
  }
  lines.push('')
  return lines.join('\n')
}

function queryWindowReport(records) {
  const windows = records.flatMap(record => record.variables.filter(variable => variable.queryWindow).map(variable => ({
    paperId: record.paperId,
    paperTitle: record.title,
    variableId: variable.id,
    variable: variable.name,
    concept: variable.concept,
    role: variable.role,
    paperReportedSource: variable.dataSource,
    processingDescribedInPaper: variable.processing,
    ...variable.queryWindow,
    unresolved: variable.unresolved,
    executionStatus: 'not_executed_by_design',
  })))
  return {
    schemaVersion: 2,
    generatedAt: new Date().toISOString(),
    purpose: '只定义特定变量的数据查询窗口，不搜索、不下载、不导入、不处理外部数据。',
    readyCount: windows.filter(item => item.status === 'ready').length,
    incompleteCount: windows.filter(item => item.status !== 'ready' && item.status !== 'not_applicable').length,
    windows,
  }
}

function mermaidLabel(value) {
  return String(value).replaceAll('"', "'").replaceAll('[', '(').replaceAll(']', ')').replace(/\s+/g, ' ').slice(0, 100)
}
function renderGraph(records) {
  const lines = ['# 公式—变量—图表—结论推理链图', '', '> 箭头表示分析中声明的关系，不自动证明逻辑或因果成立。', '']
  for (const record of records) {
    lines.push(`## ${record.paperId}｜${record.title}`, '', '```mermaid', 'flowchart LR')
    record.variables.forEach(item => lines.push(`  ${item.id}["变量: ${mermaidLabel(item.name)}"]`))
    record.formulas.forEach(item => lines.push(`  ${item.id}["公式: ${mermaidLabel(item.label || item.id)}"]`))
    record.exhibits.forEach(item => lines.push(`  ${item.id}["${item.kind}: ${mermaidLabel(item.label)}"]`))
    record.conclusions.forEach(item => lines.push(`  ${item.id}["结论: ${mermaidLabel(item.statement)}"]`))
    record.formulas.forEach(item => {
      item.dependsOn.forEach(dependency => lines.push(`  ${dependency} -->|推导为| ${item.id}`))
      item.variableIds.forEach(variable => lines.push(`  ${variable} -->|进入| ${item.id}`))
    })
    record.exhibits.forEach(item => {
      item.linkedFormulaIds.forEach(formula => lines.push(`  ${formula} -->|在图表中呈现/检验| ${item.id}`))
      item.claimIds.forEach(claim => lines.push(`  ${item.id} -->|支持或展示| ${claim}`))
    })
    record.validationChain.forEach((item, index) => {
      const node = `validation_${index + 1}`
      lines.push(`  ${node}["验证 ${item.step}: ${mermaidLabel(item.question)}"]`)
      item.formulaIds.forEach(formula => lines.push(`  ${formula} --> ${node}`))
      item.exhibitIds.forEach(exhibit => lines.push(`  ${exhibit} --> ${node}`))
      item.claimIds.forEach(claim => lines.push(`  ${node} -->|验证| ${claim}`))
    })
    lines.push('```', '')
  }
  return lines.join('\n')
}

export async function buildGuide(args) {
  const root = await requireProject(args.projectPath)
  const records = await loadAnalyses(root)
  if (!records.length) throw new ToolError('尚未保存任何论文分析。', '请先调用 paper2data_save_analysis。')
  await writeText(safeArtifactPath(root, 'reports/reading-guide.md'), records.map(renderPaper).join('\n\n---\n\n'))
  await writeText(safeArtifactPath(root, 'reports/evidence-matrix.md'), renderComparison(records))
  await writeText(safeArtifactPath(root, 'reports/reasoning-graph.md'), renderGraph(records))
  const queries = queryWindowReport(records)
  await writeJson(safeArtifactPath(root, 'reports/query-windows.json'), queries)
  const csvRows = queries.windows.map(item => ({
    paper_id: item.paperId, variable_id: item.variableId, variable: item.variable, role: item.role,
    source: item.source, start: item.timeRange.start, end: item.timeRange.end, frequency: item.timeRange.frequency,
    observation_unit: item.observationUnit, filters: JSON.stringify(item.filters), return_fields: item.returnFields.join('|'),
    join_keys: item.joinKeys.join('|'), status: item.status, notes: item.notes.join(' | '), execution_status: item.executionStatus,
  }))
  await writeText(safeArtifactPath(root, 'reports/query-windows.csv'), stringify(csvRows, { header: true }))
  return success([
    `【论文深读产物已生成】论文 ${records.length} 篇；公式 ${records.reduce((n, record) => n + record.formulas.length, 0)} 个；图表/示例 ${records.reduce((n, record) => n + record.exhibits.length, 0)} 个。`,
    '深读指南：reports/reading-guide.md',
    '跨论文对照：reports/evidence-matrix.md',
    '推理链图：reports/reasoning-graph.md',
    `查询窗口：reports/query-windows.json / .csv（ready ${queries.readyCount} 项，待补充 ${queries.incompleteCount} 项）`,
    '本次只生成阅读与查询规划，不搜索、不下载、不导入、不处理任何外部数据。',
  ].join('\n'))
}
