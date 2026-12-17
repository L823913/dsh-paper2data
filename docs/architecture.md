# Paper2Data 0.2 架构与分析契约

## 1. 设计目标

0.2 版将插件从数据执行工具改为论文深读工具：

```text
PDF / TXT / Markdown
        │ PDF.js：页级文本、页码、SHA-256、扫描页警告
        ▼
论文抽取文本
        │ 可选：指定 PDF 页 → PNG，供真实视觉输入使用
        ▼
DeepSeek 逐页阅读
        │ 故事、概念、公式、推导、图表、结论验证、变量查询窗口
        ▼
证据与引用校验
        │ 页级引文 + id 唯一 + 引用存在 + 公式无循环 + ready 窗口完整
        ▼
深读指南 / 跨论文矩阵 / Mermaid 推理链 / 查询窗口 JSON+CSV
```

模型负责语义理解和解释，程序负责文件、校验和报告。插件没有数据搜索、网络下载、研究数据导入或外部数据处理模块。

## 2. 四个工具的职责

| 工具 | 输入 | 输出 |
|---|---|---|
| `paper2data_ingest` | 项目路径、多个论文路径 | 原文件、页级文本、元数据 |
| `paper2data_render_pages` | 项目、paperId、页码、scale | PNG 与渲染元数据 |
| `paper2data_save_analysis` | 项目、paperId、深读结构 | 通过证据和引用校验的分析 JSON |
| `paper2data_build_guide` | 项目 | 五类阅读与查询规划产物 |

原始 JSON Schema 工具在 `execute` 内再次通过 Zod 校验。项目产物路径统一经过越界保护，非导入工具不会创建不存在的新项目。

## 3. 深读结构

### readingGuide

- `oneSentence`、`problem`、`gap`、`coreIdea`、`narrative`；
- `prerequisites`；
- `storyBeats`：每一步做什么、为什么重要，以及关联的 claim/formula/exhibit id。

### concepts

概念 id、名称、定义、在故事中的作用、新颖性、常见混淆和原文证据。方法论文可以把 `variables` 留空。

### formulas

- 主公式：`expression`、`format`、`transcription`；
- 解释：`purpose`、`symbols`、`assumptions`；
- 结构：`dependsOn`、`variableIds`；
- 推导：`derivationSteps`，每步标 `paper_explicit` / `agent_derivation` / `standard_identity`；
- 证据：主公式页必须有同页引文。

公式依赖使用 DFS 检查循环；所有跨引用必须指向已存在对象。LaTeX 与推导属于分析结果，不能用引文存在性替代数学正确性检查。

### exhibits

支持 figure、table、algorithm、example，记录阅读方法、元素含义和公式/概念/结论/变量链接。

`visualStatus` 的语义：

- `caption_only`：仅图注；
- `text_only`：图注和正文文本；
- `visually_inspected`：确实查看视觉输入，并填写 `visualNotes`。

PNG 渲染只提供视觉输入，不自动改变该状态。没有视觉能力的模型不能声称看过图。

### validationChain

每一步记录要回答的问题、方法、关联公式/图表/结论、结果、局限和证据。验证链用于解释论证结构，不自动运行实验或回归。

## 4. 变量查询窗口契约

每个变量可以包含 `queryWindow`：

```json
{
  "status": "ready | partial | unknown | not_applicable",
  "source": "查询来源",
  "timeRange": { "start": "2011", "end": "2020", "frequency": "year" },
  "observationUnit": "城市—年份",
  "filters": [
    { "field": "行政级别", "operator": "eq", "values": ["地级市"], "reason": "匹配样本" }
  ],
  "returnFields": ["城市", "年份", "原始字段"],
  "joinKeys": ["城市", "年份"],
  "notes": ["版本与字段代码限制"],
  "evidence": [{ "page": 3, "quote": "窗口依据原文" }]
}
```

`ready` 只表示语义级窗口完整，强制要求来源、起止时间和返回字段；不表示已连接数据库、拥有权限、字段代码有效或查询已执行。缺失关键口径时使用 `partial` 并记录 `unresolved`。

## 5. 证据核验

程序递归收集分析中的所有 `evidence` 数组，包括故事、概念、公式、图表、验证、变量和查询窗口。核验方式：

1. 根据 `===== PAGE n =====` 拆分文本；
2. Unicode NFKC、软连字符移除、连续空白合并；
3. 引文必须是指定页规范化文本的精确子串；
4. 任一失败则本次不写入/更新分析。

这只能证明引文存在，不证明模型概括、公式重建、视觉判断或因果解释正确。

## 6. 报告生成

- `reading-guide.md`：逐篇完整深读指南；
- `evidence-matrix.md`：跨论文结论和变量对照；
- `reasoning-graph.md`：由 id 关系生成的 Mermaid 图；
- `query-windows.json`：保留完整筛选、证据和未解决项；
- `query-windows.csv`：便于表格审阅，仅序列化报告，不读取外部 CSV。

## 7. 安全与能力边界

- 不包含网络数据适配器，不请求 World Bank/FRED，不读取密钥；
- 不执行模型生成的任意代码；
- PDF 页面渲染有页数、scale、像素和文件大小限制；
- 扫描 PDF 需要 OCR，公式和视觉理解可能出错；
- 查询窗口只用于理解数据需求和后续人工查询，不是复现执行。
