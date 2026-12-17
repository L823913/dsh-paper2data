import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { createCanvas } from '@napi-rs/canvas'
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs'
import {
  readJson, requireProject, safeArtifactPath, sha256, success, ToolError, writeJson,
} from './utils.js'

function createCanvasFactory() {
  return {
    create(width, height) {
      if (width <= 0 || height <= 0) throw new ToolError('PDF 页面画布尺寸无效。')
      const canvas = createCanvas(Math.ceil(width), Math.ceil(height))
      return { canvas, context: canvas.getContext('2d') }
    },
    reset(target, width, height) {
      if (!target?.canvas) throw new ToolError('PDF 画布 reset 参数无效。')
      target.canvas.width = Math.ceil(width)
      target.canvas.height = Math.ceil(height)
    },
    destroy(target) {
      if (!target?.canvas) throw new ToolError('PDF 画布 destroy 参数无效。')
      target.canvas.width = 0
      target.canvas.height = 0
      target.canvas = null
      target.context = null
    },
  }
}

export async function renderPages(args, config) {
  const root = await requireProject(args.projectPath)
  const metadata = await readJson(safeArtifactPath(root, `papers/${args.paperId}/metadata.json`)).catch(() => {
    throw new ToolError(`论文 ${args.paperId} 不存在。`)
  })
  if (metadata.format !== '.pdf') {
    throw new ToolError(`${args.paperId} 不是 PDF，无法渲染页面。`, 'TXT/Markdown 请直接阅读文本；需要视觉检查时请提供原始 PDF。')
  }
  const pages = [...new Set(args.pages)].sort((a, b) => a - b)
  if (pages.length > config.maxRenderPages) throw new ToolError(`单次最多渲染 ${config.maxRenderPages} 页。`)
  const invalid = pages.find(page => page > metadata.pageCount)
  if (invalid) throw new ToolError(`页码 ${invalid} 超出 PDF 总页数 ${metadata.pageCount}。`)
  const sourceArtifact = metadata.sourceFile
  const source = safeArtifactPath(root, sourceArtifact)
  const buffer = await readFile(source)
  if (sha256(buffer) !== metadata.sha256) throw new ToolError('论文原文件哈希与导入记录不一致，请重新导入。')
  const outputDir = safeArtifactPath(root, `papers/${args.paperId}/rendered`)
  await mkdir(outputDir, { recursive: true })
  const artifacts = []
  let loadingTask
  try {
    loadingTask = getDocument({ data: new Uint8Array(buffer), isEvalSupported: false, disableFontFace: true, verbosity: 0 })
    const document = await loadingTask.promise
    for (const pageNumber of pages) {
      const page = await document.getPage(pageNumber)
      const viewport = page.getViewport({ scale: args.scale })
      if (viewport.width * viewport.height > config.maxRenderPixels) {
        throw new ToolError(`第 ${pageNumber} 页渲染像素超过 ${config.maxRenderPixels} 上限，请降低 scale。`)
      }
      const canvasFactory = createCanvasFactory()
      const target = canvasFactory.create(viewport.width, viewport.height)
      await page.render({
        canvas: target.canvas,
        canvasContext: target.context,
        viewport,
        canvasFactory,
      }).promise
      const png = target.canvas.toBuffer('image/png')
      if (png.byteLength > config.maxPdfMb * 1024 * 1024) {
        throw new ToolError(`第 ${pageNumber} 页 PNG 超过 ${config.maxPdfMb} MiB 上限，请降低 scale。`)
      }
      const imageArtifact = `papers/${args.paperId}/rendered/page-${String(pageNumber).padStart(4, '0')}.png`
      const metadataArtifact = imageArtifact.replace(/\.png$/, '.json')
      await writeFile(safeArtifactPath(root, imageArtifact), png)
      await writeJson(safeArtifactPath(root, metadataArtifact), {
        paperId: args.paperId,
        page: pageNumber,
        sourceFile: sourceArtifact,
        sourceSha256: metadata.sha256,
        imageFile: imageArtifact,
        imageSha256: sha256(png),
        scale: args.scale,
        width: target.canvas.width,
        height: target.canvas.height,
        renderedAt: new Date().toISOString(),
        note: '渲染只提供视觉输入，不代表模型已经查看或正确理解该页。',
      })
      artifacts.push({ page: pageNumber, imageArtifact, metadataArtifact, bytes: png.byteLength })
      canvasFactory.destroy(target)
      page.cleanup()
    }
  } catch (error) {
    if (error instanceof ToolError) throw error
    throw new ToolError(`PDF 页面渲染失败：${args.paperId}`, error?.message ?? String(error))
  } finally {
    if (loadingTask) await loadingTask.destroy()
  }
  return success([
    `【PDF 页面已渲染】${args.paperId}｜${artifacts.length} 页｜scale=${args.scale}`,
    ...artifacts.map(item => `第 ${item.page} 页：${item.imageArtifact}（${item.bytes} bytes）`),
    '下一步：仅当 Harness 和当前模型实际支持图像输入时，用图像读取/附件能力查看这些 PNG；查看后才能把 exhibits.visualStatus 标为 visually_inspected，并填写 visualNotes。',
    '如果没有视觉能力，必须保持 caption_only 或 text_only；渲染文件本身不等于模型已经看过。',
  ].join('\n'))
}
