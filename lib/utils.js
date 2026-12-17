import { createHash } from 'node:crypto'
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { dirname, isAbsolute, relative, resolve, sep } from 'node:path'
import { ZodError } from 'zod'

export class ToolError extends Error {
  constructor(message, hint) {
    super(message)
    this.name = 'ToolError'
    this.hint = hint
  }
}

export const PROJECT_DIRS = ['papers', 'analyses', 'reports']

export function projectRoot(projectPath) {
  if (typeof projectPath !== 'string' || !projectPath.trim()) {
    throw new ToolError('projectPath 必须是非空路径。')
  }
  return resolve(projectPath)
}

export async function ensureProject(projectPath) {
  const root = projectRoot(projectPath)
  await mkdir(root, { recursive: true })
  for (const dir of PROJECT_DIRS) await mkdir(resolve(root, dir), { recursive: true })
  const metadataPath = resolve(root, 'project.json')
  try {
    await readFile(metadataPath, 'utf8')
  } catch (error) {
    if (error.code !== 'ENOENT') throw error
    await writeJson(metadataPath, {
      schemaVersion: 1,
      plugin: 'dsh-paper2data',
      createdAt: new Date().toISOString(),
      note: '本目录保存论文原文、页级文本、深读分析、推理链与数据查询窗口；不下载或导入外部研究数据。',
    })
  }
  return root
}

export async function requireProject(projectPath) {
  const root = projectRoot(projectPath)
  try {
    const metadata = JSON.parse(await readFile(resolve(root, 'project.json'), 'utf8'))
    if (metadata.plugin !== 'dsh-paper2data') throw new Error('plugin mismatch')
  } catch {
    throw new ToolError('目录不是有效的 Paper2Data 项目。', '请先调用 paper2data_ingest。')
  }
  return root
}

/** Only project-relative artifact paths may pass through this guard. */
export function safeArtifactPath(root, artifactPath) {
  if (typeof artifactPath !== 'string' || !artifactPath.trim()) {
    throw new ToolError('产物路径不能为空。')
  }
  if (isAbsolute(artifactPath) || artifactPath.includes('\0')) {
    throw new ToolError(`产物路径必须是项目内相对路径：${artifactPath}`)
  }
  const target = resolve(root, artifactPath)
  const rel = relative(root, target)
  if (!rel || rel === '..' || rel.startsWith(`..${sep}`) || isAbsolute(rel)) {
    throw new ToolError(`产物路径越界：${artifactPath}`)
  }
  return target
}

export function safeName(value, fallback = 'artifact') {
  if (typeof value !== 'string') return fallback
  const cleaned = value.trim()
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, '-')
    .replace(/\s+/g, '-')
    .replace(/\.{2,}/g, '.')
    .replace(/^[-.]+|[-.]+$/g, '')
    .slice(0, 80)
  return cleaned || fallback
}

export async function writeJson(path, value) {
  await writeText(path, `${JSON.stringify(value, null, 2)}\n`)
}

export async function writeText(path, text) {
  await mkdir(dirname(path), { recursive: true })
  const temporary = `${path}.${process.pid}.${Date.now()}.tmp`
  await writeFile(temporary, text, 'utf8')
  await rename(temporary, path)
}

export async function readJson(path) {
  try {
    return JSON.parse(await readFile(path, 'utf8'))
  } catch (error) {
    throw new ToolError(`无法读取 JSON：${path}`, error.message)
  }
}

export function sha256(value) {
  return createHash('sha256').update(value).digest('hex')
}

export function normalizeEvidence(value) {
  return String(value ?? '')
    .normalize('NFKC')
    .replaceAll('­', '')
    .replace(/\s+/g, ' ')
    .trim()
}

export function displayPath(path) {
  return path.replaceAll('\\', '/')
}

export function parseWith(schema, args) {
  try {
    return schema.parse(args ?? {})
  } catch (error) {
    if (error instanceof ZodError) {
      const details = error.issues.map(issue => {
        const path = issue.path.length ? issue.path.join('.') : '输入'
        return `${path}: ${issue.message}`
      }).join('；')
      throw new ToolError(`参数校验失败：${details}`)
    }
    throw error
  }
}

export function success(text) {
  return { kind: 'success', text }
}

export function failure(error) {
  const text = error instanceof ToolError
    ? `【Paper2Data 错误】${error.message}${error.hint ? `\n处理建议：${error.hint}` : ''}`
    : `【Paper2Data 未预期错误】${error?.message ?? String(error)}`
  return { kind: 'error', text }
}

export function toolHandler(handler) {
  return async args => {
    try {
      return await handler(args)
    } catch (error) {
      return failure(error)
    }
  }
}

export function assertInside(root, target) {
  const rel = relative(root, target)
  if (rel === '..' || rel.startsWith(`..${sep}`) || isAbsolute(rel)) {
    throw new ToolError(`路径越界：${target}`)
  }
  return target
}
