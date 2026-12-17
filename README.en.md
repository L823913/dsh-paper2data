# Paper2Data 0.2 · Deep paper reading

**A DeepSeek Harness plugin for reconstructing a paper's story, concepts, formulas, derivations, exhibits, and validation chain, with evidence-linked data query windows for selected variables.**

Version 0.2 removes data search, download, research-data import, and CSV transformation. It only plans query windows; it never executes them. The package name remains `dsh-paper2data` for installation compatibility.

## Features

- Reconstruct the research problem, gap, core insight, narrative, prerequisites, and ordered story beats.
- Build an evidence-linked glossary for novel concepts, methods, assumptions, and commonly confused ideas.
- Explain formulas, symbols, units, assumptions, dependencies, and derivation steps.
- Distinguish paper-explicit derivations, model-supplied derivations, and standard mathematical identities.
- Mark formula transcription as verbatim text, reconstructed, or uncertain.
- Link figures, tables, algorithms, and examples to formulas, concepts, variables, and claims.
- Render selected PDF pages as PNG files for actual inspection when the Harness and model support visual input; otherwise retain an explicit text-only status.
- Reconstruct baseline tests, ablations, robustness checks, mechanisms, and their remaining limitations.
- Export query windows containing source, time range, frequency, observation unit, filters, return fields, join keys, notes, and evidence.

Every evidence array is checked against the cited extracted page. Object ids, cross-references, formula pages, query-window completeness, and formula dependency cycles are also validated.

## Tools

1. `paper2data_ingest` — import papers and preserve page-level text and hashes.
2. `paper2data_render_pages` — render selected PDF pages to PNG with source/image hashes.
3. `paper2data_save_analysis` — validate and save the deep-reading structure.
4. `paper2data_build_guide` — generate the reading guide, comparison matrix, Mermaid reasoning graph, and query-window JSON/CSV.

## Installation

Requirements: Node.js `^24.22.3 || >=26.13.1`, a compatible DSH 0.2–0.3 preview, and pnpm for the CLI plugin manager.

Repository: https://github.com/L823913/dsh-paper2data

```powershell
npx --yes @deepseek-ai/dsh@0.3.0-rc.2 plugin --profile web add "github:L823913/dsh-paper2data#v0.2.0"
npx --yes @deepseek-ai/dsh@0.3.0-rc.2 web
```

For the third-party plugin field in DeepSeek Harness, use `github:L823913/dsh-paper2data#v0.2.0` or the full repository URL.

The Bundle mounts through `dsh.bundle.patch`. Start a new session after installation and do not mount the same package under another id.

## Example prompt

> Deep-read method.pdf and empirical.pdf. Explain the problem, gap, story, concepts, formulas, symbols, assumptions, derivations, figures, tables, and validation chain. Distinguish paper text from model-supplied derivation. Render pages containing complex figures and inspect them only if visual input is actually available. Finally, define variable query windows without searching, downloading, importing, or processing any research data.

## Outputs

```text
reports/
├── reading-guide.md
├── evidence-matrix.md
├── reasoning-graph.md
├── query-windows.json
└── query-windows.csv
```

A ready query window is semantically complete, not executed or authorized. Missing time bounds or return fields are rejected when status is `ready`.

## Validation

```bash
npm run check
npm run demo
npm pack --dry-run
```

Six offline tests pass, including real PDF text extraction and PNG rendering. The refactored plugin also starts in an isolated official DSH 0.3.0-rc.2 Web profile without an activation failure. The bundled papers are synthetic fixtures, not research findings.

## Configuration

```yaml
- id: dsh-paper2data
  config:
    maxPdfMb: 50
    maxPapers: 20
    maxRenderPages: 12
    maxRenderPixels: 25000000
```

## Limitations

Scanned PDFs require OCR. Formula extraction and visual understanding can be wrong. Rendering does not prove that a model inspected an image. Evidence and link checks do not prove mathematical or causal validity. Query windows are plans only, and no experiments or regressions are executed.

## Open-source components and license

PDF.js, `@napi-rs/canvas`, csv-stringify, and Zod. See [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md). MIT; see [LICENSE](LICENSE).

## AI-assisted development notice

Requirements, code, and documentation were developed with AI assistance and validated by automated tests and real DSH startup. Researchers must review interpretation, transcription, derivations, visuals, and query windows.
