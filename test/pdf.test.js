import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { createHarness, expectSuccess, invoke } from '../test-utils/helpers.mjs'

function makePdf(text) {
  const escaped = text.replaceAll('\\', '\\\\').replaceAll('(', '\\(').replaceAll(')', '\\)')
  const stream = `BT /F1 12 Tf 72 720 Td (${escaped}) Tj ET`
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 5 0 R >> >> /Contents 4 0 R >>',
    `<< /Length ${Buffer.byteLength(stream)} >>\nstream\n${stream}\nendstream`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ]
  let pdf = '%PDF-1.4\n'
  const offsets = [0]
  objects.forEach((object, index) => {
    offsets.push(Buffer.byteLength(pdf))
    pdf += `${index + 1} 0 obj\n${object}\nendobj\n`
  })
  const xref = Buffer.byteLength(pdf)
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`
  for (const offset of offsets.slice(1)) pdf += `${String(offset).padStart(10, '0')} 00000 n \n`
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`
  return Buffer.from(pdf)
}

test('PDF.js 导入保留页码，证据核验可定位 PDF 文本', async t => {
  const directory = await mkdtemp(join(tmpdir(), 'paper2data-pdf-'))
  t.after(() => rm(directory, { recursive: true, force: true }))
  const pdfPath = join(directory, 'paper.pdf')
  const projectPath = join(directory, 'project')
  await writeFile(pdfPath, makePdf('Paper2Data PDF extraction evidence.'))
  const harness = createHarness()
  expectSuccess(await invoke(harness, 'paper2data_ingest', { projectPath, files: [pdfPath] }))
  const rendered = expectSuccess(await invoke(harness, 'paper2data_render_pages', { projectPath, paperId: 'p001', pages: [1], scale: 1 }))
  assert.match(rendered.text, /page-0001.png/)
  const png = await readFile(join(projectPath, 'papers', 'p001', 'rendered', 'page-0001.png'))
  assert.equal(png.subarray(0, 8).toString('hex'), '89504e470d0a1a0a')
  const renderMetadata = JSON.parse(await readFile(join(projectPath, 'papers', 'p001', 'rendered', 'page-0001.json'), 'utf8'))
  assert.equal(renderMetadata.page, 1)
  assert.equal(renderMetadata.imageSha256.length, 64)
  const extracted = await readFile(join(projectPath, 'papers', 'p001', 'text.txt'), 'utf8')
  assert.match(extracted, /===== PAGE 1 =====/)
  assert.match(extracted, /Paper2Data PDF extraction evidence/)
  const saved = await invoke(harness, 'paper2data_save_analysis', {
    projectPath,
    paperId: 'p001',
    analysis: {
      title: 'PDF parser test',
      readingGuide: {
        oneSentence: 'A synthetic PDF parser test.',
        problem: 'Verify extraction.',
        gap: 'None.',
        coreIdea: 'Preserve page evidence.',
        narrative: 'The test extracts one page and cites it.',
        storyBeats: [{
          order: 1,
          title: 'Extract page',
          whatAuthorDoes: 'The synthetic text provides a page-level evidence target.',
          claimIds: ['c1'], formulaIds: [], exhibitIds: [],
          evidence: [{ page: 1, quote: 'Paper2Data PDF extraction evidence.' }],
        }],
      },
      conclusions: [{ id: 'c1', statement: 'PDF text was extracted.', evidence: [{ page: 1, quote: 'Paper2Data PDF extraction evidence.' }] }],
      variables: [],
    },
  })
  assert.equal(saved.kind, 'success', saved.text)
})
