import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createTools } from './tools.js'

export const name = 'dsh-paper2data'
export const inject = ['tools', 'skills']

const PACKAGE_DIR = join(dirname(fileURLToPath(import.meta.url)), '..')
const DEFAULT_CONFIG = {
  maxPdfMb: 50,
  maxPapers: 20,
  maxRenderPages: 12,
  maxRenderPixels: 25000000,
}

function normalizeConfig(input) {
  const config = { ...DEFAULT_CONFIG }
  const maxPdfMb = Number(input?.maxPdfMb)
  if (Number.isFinite(maxPdfMb) && maxPdfMb >= 1) config.maxPdfMb = Math.min(maxPdfMb, 500)
  const maxRenderPages = Number(input?.maxRenderPages)
  if (Number.isInteger(maxRenderPages) && maxRenderPages >= 1) config.maxRenderPages = Math.min(maxRenderPages, 50)
  const maxRenderPixels = Number(input?.maxRenderPixels)
  if (Number.isInteger(maxRenderPixels) && maxRenderPixels >= 1000000) config.maxRenderPixels = Math.min(maxRenderPixels, 100000000)
  const maxPapers = Number(input?.maxPapers)
  if (Number.isInteger(maxPapers) && maxPapers >= 1) config.maxPapers = Math.min(maxPapers, 100)
  return config
}

function loadSkill() {
  const markdown = readFileSync(join(PACKAGE_DIR, 'skills', 'paper2data.md'), 'utf8')
  const match = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/.exec(markdown)
  if (!match) throw new Error('skills/paper2data.md 缺少 frontmatter')
  const metadata = {}
  for (const line of match[1].split(/\r?\n/)) {
    const index = line.indexOf(':')
    if (index > 0) metadata[line.slice(0, index).trim()] = line.slice(index + 1).trim()
  }
  return {
    name: metadata.name,
    description: metadata.description,
    whenToUse: metadata.whenToUse,
    source: 'runtime',
    content: markdown.slice(match[0].length),
    resourceBase: { kind: 'directory', path: PACKAGE_DIR },
  }
}

export function apply(ctx, rawConfig) {
  const config = normalizeConfig(rawConfig)
  const logger = ctx.logger ?? console
  const skill = loadSkill()
  ctx.effect(() => ctx.skills.register(skill), 'dsh-paper2data: register research workflow skill')
  for (const tool of createTools(config)) {
    ctx.effect(() => ctx.tools.register(tool), `dsh-paper2data: register ${tool.name}`)
    logger.info(`[dsh-paper2data] 工具已注册：${tool.name}`)
  }
  logger.info('[dsh-paper2data] 已挂载：论文故事线 → 概念/公式/推导 → 图表验证 → 数据查询窗口（不执行下载）')
}
