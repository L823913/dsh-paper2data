import { copyFile, readFile, readdir, stat } from 'node:fs/promises'
import { basename, extname, resolve } from 'node:path'
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs'
import {
  displayPath, ensureProject, safeArtifactPath, sha256, success, ToolError, writeJson, writeText,
} from './utils.js'

const TEXT_EXTENSIONS = new Set(['.txt', '.md', '.markdown'])

async function extractPdf(buffer, sourcePath) {
  let document
  let loadingTask
  try {
    loadingTask = getDocument({
      data: new Uint8Array(buffer),
      isEvalSupported: false,
      disableFontFace: true,
      verbosity: 0,
    })
    document = await loadingTask.promise
    const pages = []
    const emptyPages = []
    for (let pageNumber = 1; pageNumber <= document.numPages; pageNumber += 1) {
      const page = await document.getPage(pageNumber)
      const content = await page.getTextContent()
      let text = ''
      for (const item of content.items) {
        if (!('str' in item)) continue
        text += item.str
        text += item.hasEOL ? '\n' : ' '
      }
      const cleaned = text.replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim()
      if (!cleaned) emptyPages.push(pageNumber)
      pages.push(`===== PAGE ${pageNumber} =====\n${cleaned}\n`)
      page.cleanup()
    }
    let metadata = {}
    try {
      const result = await document.getMetadata()
      metadata = {
        title: result.info?.Title || null,
        author: result.info?.Author || null,
        subject: result.info?.Subject || null,
      }
    } catch {
      // Metadata is optional; page text remains usable.
    }
    const warnings = []
    if (emptyPages.length) {
      warnings.push(`第 ${emptyPages.join(', ')} 页未抽取到文本，可能是扫描页或图片页；这些页需要 OCR。`)
    }
    if (!pages.some(page => page.split('\n').slice(1).join('\n').trim())) {
      throw new ToolError(`PDF 未抽取到任何文本：${sourcePath}`, '请先做 OCR，再导入可搜索 PDF 或 UTF-8 文本。')
    }
    return { text: pages.join('\n'), pageCount: document.numPages, metadata, warnings }
  } catch (error) {
    if (error instanceof ToolError) throw error
    throw new ToolError(`PDF 解析失败：${sourcePath}`, `${error?.message ?? error}；加密或扫描 PDF 请先解密/OCR。`)
  } finally {
    if (loadingTask) await loadingTask.destroy()
  }
}

async function existingPapers(root) {
  const entries = await readdir(resolve(root, 'papers'), { withFileTypes: true })
  const papers = []
  for (const entry of entries) {
    if (!entry.isDirectory() || !/^p\d{3,}$/.test(entry.name)) continue
    try {
      papers.push(JSON.parse(await readFile(resolve(root, 'papers', entry.name, 'metadata.json'), 'utf8')))
    } catch {
      // Ignore an incomplete import; a later import gets a fresh id.
    }
  }
  return papers.sort((a, b) => a.paperId.localeCompare(b.paperId))
}

export async function ingestPapers(args, config) {
  const root = await ensureProject(args.projectPath)
  const existing = await existingPapers(root)
  const results = []
  const seenHashes = new Set(existing.map(paper => paper.sha256))

  for (const input of args.files) {
    const sourcePath = resolve(input)
    const extension = extname(sourcePath).toLowerCase()
    if (extension !== '.pdf' && !TEXT_EXTENSIONS.has(extension)) {
      throw new ToolError(`不支持的论文格式：${basename(sourcePath)}`, '仅支持 .pdf、.txt、.md、.markdown。')
    }
    const fileStat = await stat(sourcePath).catch(error => {
      throw new ToolError(`论文文件不可读：${sourcePath}`, error.message)
    })
    if (!fileStat.isFile()) throw new ToolError(`不是文件：${sourcePath}`)
    if (fileStat.size > config.maxPdfMb * 1024 * 1024) {
      throw new ToolError(`论文超过 ${config.maxPdfMb} MiB 上限：${basename(sourcePath)}`)
    }
    if (fileStat.size === 0) throw new ToolError(`论文文件为空：${sourcePath}`)

    const buffer = await readFile(sourcePath)
    const hash = sha256(buffer)
    if (seenHashes.has(hash)) {
      const duplicate = [...existing, ...results].find(paper => paper.sha256 === hash)
      results.push({ ...duplicate, duplicate: true })
      continue
    }
    if (existing.length + results.filter(result => !result.duplicate).length >= config.maxPapers) {
      throw new ToolError(`单个项目最多导入 ${config.maxPapers} 篇论文。`)
    }

    const extracted = extension === '.pdf'
      ? await extractPdf(buffer, sourcePath)
      : (() => {
          const raw = buffer.toString('utf8').trim()
          const hasPageMarkers = /^===== PAGE 1 =====$/m.test(raw)
          const pageCount = hasPageMarkers ? (raw.match(/^===== PAGE \d+ =====$/gm) ?? []).length : 1
          return {
            text: hasPageMarkers ? `${raw}\n` : `===== PAGE 1 =====\n${raw}\n`,
            pageCount,
            metadata: {},
            warnings: raw.includes('�') ? ['文本含 Unicode 替换字符，原文件可能不是 UTF-8 编码；请检查乱码。'] : [],
          }
        })()

    const sequence = Math.max(0, ...existing.map(paper => Number(paper.paperId.slice(1))), ...results.map(result => Number(result.paperId.slice(1)))) + 1
    const paperId = `p${String(sequence).padStart(3, '0')}`
    const sourceArtifact = `papers/${paperId}/source${extension}`
    const textArtifact = `papers/${paperId}/text.txt`
    await writeText(safeArtifactPath(root, textArtifact), extracted.text)
    await copyFile(sourcePath, safeArtifactPath(root, sourceArtifact))
    const metadata = {
      paperId,
      titleFromMetadata: extracted.metadata.title || null,
      originalName: basename(sourcePath),
      sourceFile: sourceArtifact,
      textFile: textArtifact,
      format: extension,
      sha256: hash,
      bytes: fileStat.size,
      pageCount: extracted.pageCount,
      extractedCharacters: extracted.text.length,
      warnings: extracted.warnings,
      importedAt: new Date().toISOString(),
    }
    await writeJson(safeArtifactPath(root, `papers/${paperId}/metadata.json`), metadata)
    results.push({ ...metadata, duplicate: false })
    seenHashes.add(hash)
  }

  const text = [
    `【论文导入完成】项目：${displayPath(root)}`,
    ...results.map(paper => [
      `${paper.paperId}｜${paper.originalName}｜${paper.pageCount} 页｜${paper.duplicate ? '已存在，跳过重复导入' : '新导入'}`,
      `文本：${paper.textFile}`,
      ...paper.warnings.map(warning => `警告：${warning}`),
    ].join('\n')),
    '下一步：逐篇读取 textFile，按技能重建故事、概念、公式、图表和验证链；所有 evidence 使用原页码与原文引文。复杂 PDF 页可调用 paper2data_render_pages。',
  ].join('\n\n')
  return success(text)
}
