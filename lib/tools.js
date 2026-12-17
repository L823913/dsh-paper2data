import { z } from 'zod'
import { analysisSchema, buildGuide, saveAnalysis } from './analysis.js'
import { ingestPapers } from './ingest.js'
import { renderPages } from './render.js'
import { parseWith, toolHandler } from './utils.js'

const projectPath = z.string().trim().min(1).describe('Paper2Data 项目目录；不存在时由 ingest 创建，其他工具复用同一路径。')
const ingestSchema = z.object({
  projectPath,
  files: z.array(z.string().trim().min(1)).min(1).max(20).describe('本地 PDF/TXT/Markdown 论文路径，可一次多篇。'),
}).strict()
const saveSchema = z.object({ projectPath, paperId: z.string().regex(/^p\d{3,}$/), analysis: analysisSchema }).strict()
const guideSchema = z.object({ projectPath }).strict()
const renderSchema = z.object({
  projectPath,
  paperId: z.string().regex(/^p\d{3,}$/),
  pages: z.array(z.number().int().positive()).min(1).max(50),
  scale: z.number().min(0.5).max(3).optional().default(1.5),
}).strict()

const outputDefinition = {
  schema: {
    type: 'object', additionalProperties: false, required: ['kind', 'text'],
    properties: { kind: { type: 'string', enum: ['success', 'error'] }, text: { type: 'string' } },
  },
  render: (_args, value) => [{ type: 'text', text: value.text }],
}

function define(name, description, schema, handler) {
  const parameters = z.toJSONSchema(schema, { target: 'draft-07', io: 'input' })
  return {
    name, description,
    parameters: { type: 'object', ...parameters },
    output: outputDefinition,
    execute: toolHandler(async args => handler(parseWith(schema, args))),
  }
}

export function createTools(config) {
  return [
    define('paper2data_ingest',
      '导入一篇或多篇本地学术论文（PDF/TXT/Markdown），创建深读项目，按页抽取文本并记录文件哈希。扫描 PDF 会提示需要 OCR。只读取论文，不导入任何研究数据。',
      ingestSchema, args => ingestPapers(args, config)),
    define('paper2data_render_pages',
      '将已导入 PDF 的指定页渲染为 PNG 和带哈希的元数据，供支持视觉输入的 Harness/模型实际检查复杂公式、图线、表格与示例。渲染不等于模型已查看；没有视觉能力时必须保持 text_only。只处理论文页面，不读取研究数据。',
      renderSchema, args => renderPages(args, config)),
    define('paper2data_save_analysis',
      '保存单篇论文的深读结构：故事主线 storyBeats、概念词典 concepts、公式与符号 formulas、模型推导步骤、图表/算法/示例 exhibits、结论验证链 validationChain，以及变量和 queryWindow 数据查询窗口。所有 evidence 都会做页级原文核验；公式/图表/结论/变量之间做 id 引用和循环依赖检查。只规划查询，不下载数据。',
      saveSchema, saveAnalysis),
    define('paper2data_build_guide',
      '汇总项目内论文，生成 reading-guide.md（故事—概念—公式—推导—图表—验证）、evidence-matrix.md、reasoning-graph.md（Mermaid 推理链图）和 query-windows.json/.csv（时间、样本筛选、观测粒度、字段、连接键）。不搜索、不下载、不导入、不处理外部数据。',
      guideSchema, buildGuide),
  ]
}
