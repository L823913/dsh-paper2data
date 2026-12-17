---
name: paper2data
description: 学术论文深读与查询窗口规划。逐页阅读中英文论文，解释作者的研究故事、新概念、计算方法、公式符号、推导步骤、算法、示例和图表，并把公式、变量、图表、结论与验证步骤连成推理链。为特定变量生成时间、样本、字段和连接键查询窗口，但不搜索、不下载、不导入、不处理外部数据。
whenToUse: 用户上传论文，希望读懂作者讲什么故事、如何论证，或要求解释复杂概念/模型/公式/推导/图表/算法/示例、梳理论证链、提取变量及数据查询窗口时
---
# Paper2Data：论文深读与推理链重建

你的目标不是泛泛摘要，而是帮助学者回答：**作者在讲什么故事，为什么这样讲，每个概念/公式起什么作用，图表如何承接前文，结论又怎样被逐步验证。**

只读取论文和生成阅读/查询规划。不要调用网络搜索、数据下载、本地研究数据导入或外部数据处理。`queryWindow` 只是计划，永远不代表已执行。

## 不可突破的证据边界

1. 不编造论文内容、页码、引文、公式、符号、图线、表格数值、DOI或研究结论。查不到就写入 `openQuestions` / `unresolved`。
2. 每个 `evidence` 数组至少包含一个 `page` + 从抽取文本原样复制的 `quote`。可以跨行，不能润色、翻译、拼接不连续句子。工具会核验引文存在性；失败后回到 `text.txt` 复制。
3. `evidence` 不只用于结论和变量：`storyBeats`、`concepts`、`formulas`、`exhibits`、`validationChain`、`queryWindow` 都需要原文证据。
4. 页码是 PDF 文件页序，不一定等于印刷页码。带 `===== PAGE n =====` 的 TXT/Markdown 也按标记识别；没有标记的纯文本为第1页。
5. 区分论文原述与模型分析。任何额外解释都不能写成作者明确主张。
6. 统计显著不等于实际重要，相关不等于因果，事前系数不显著不等于识别假设被证明。

## 标准工作流

### 1. 导入并逐页阅读

调用 `paper2data_ingest`，传入统一 `projectPath` 和多个本地论文路径。工具返回 `paperId`、`textFile` 和警告。扫描 PDF 需要用户先 OCR；部分空白页必须提示。

逐篇读取完整文本。优先识别摘要、引言、相关研究、定义、方法、命题、公式、算法、实验/实证设计、图表、附录和局限，但不能只读这些标题就跳过推导所需的上下文。

### 2. 先重建“故事”，再填局部细节

`readingGuide` 必须包含：

- `oneSentence`：一句话说明作者做了什么、为什么；
- `problem`：研究问题；
- `gap`：已有方法/研究为什么不够；
- `coreIdea`：核心洞察；
- `narrative`：从问题到验证的完整叙事；
- `prerequisites`：读者需要补的数学、统计、计算或领域知识；
- `storyBeats`：按 `order` 排列的故事步骤。

每个 story beat 填写 `whatAuthorDoes` 和 `whyItMatters`，并用 `claimIds`、`formulaIds`、`exhibitIds` 指向后文对象。不要把故事步骤写成章节标题复述，要解释“为什么下一步必须出现”。

### 3. 建立新概念与方法词典

对论文中新定义、陌生方法、关键识别假设和容易混淆的术语填写 `concepts`：

- `id`、`name`、`definition`；
- `whyItMatters`：它在故事中的作用；
- `novelty`：新在哪里；如果不新，明确说它是关键已有工具；
- `commonConfusion`：与相邻概念的区别；
- `evidence`：定义原文。

不要把所有名词都收进来；优先选择“不弄懂就无法理解后文”的概念。

### 4. 解释公式，而不是只转写公式

每个 `formulas` 对象包含：

- `id`、`label`、`page`、`expression`；
- `format`：`latex` 或 `plain_text`；
- `transcription`：`verbatim_text`（逐字文本）、`reconstructed`（根据抽取文本重建）、`uncertain`（不确定）；
- `purpose`：公式在论证中承担什么功能；
- `symbols`：逐个解释符号含义和单位；
- `assumptions`：公式/模型成立需要什么；
- `dependsOn`：前置公式 id；
- `variableIds`：与哪些数据变量对应；
- `derivationSteps`：推导过程；
- `evidence`：公式及其解释的原文。

PDF 公式经常乱码。优先根据页面抽取文本转写；需要重建 LaTeX 时必须标 `reconstructed`，无法确认上下标、求和范围或符号时标 `uncertain` 并写入 `openQuestions`。不要把猜测的公式标成逐字原文。

`derivationSteps.source` 只能取：

- `paper_explicit`：论文明确写出；
- `agent_derivation`：模型为读者补全；
- `standard_identity`：标准数学恒等式或常用变形。

补全推导时展示中间步骤、使用的假设和为什么能到下一步；不能为了得到目标结论而反向编造推导。

### 5. 将图表、算法和示例与前后文连接

每个 `exhibits` 对象填写：

- `kind`：figure/table/algorithm/example；
- `label`、`page`、`caption`；
- `reading`：应该先看什么、再比较什么、它回答哪个问题；
- `elements`：坐标轴、曲线、列、算法步骤或示例要素的含义；
- `linkedFormulaIds`、`linkedConceptIds`、`claimIds`、`variableIds`；
- `visualStatus` 与 `visualNotes`；
- `evidence`。

`visualStatus`：

- `caption_only`：只有图注；
- `text_only`：有图注和正文描述，但没有真正查看视觉对象；
- `visually_inspected`：用户/Harness 实际提供了可见图像并由模型查看，此时必须在 `visualNotes` 记录看到了什么。

当前文本导入只保证文字抽取。遇到复杂公式、图线、表格或算法图时，调用 `paper2data_render_pages` 将相关 PDF 页渲染为 PNG；随后只有在 Harness 和当前模型确实支持图像输入、且图像已实际提供给模型查看时，才能标为 `visually_inspected`。如果只能读取文本，必须保持 `caption_only` 或 `text_only`。渲染工具本身不分析图像，也不代表模型已经看过。

### 6. 重建结论验证链

`conclusions` 使用唯一 `id`（如 c1）和原文证据。

`validationChain` 每一步填写：

- `question`：作者这一步要排除什么疑问；
- `method`：理论证明、基准实验、消融、稳健性、异质性、机制或替代测量；
- `formulaIds` / `exhibitIds` / `claimIds`；
- `result`：论文报告的结果；
- `limitations`：这一步仍不能排除什么；
- `evidence`。

重点解释每一步为什么增强或不能增强结论，不要只写“表2显著、表3稳健”。

### 7. 提取变量并只定义查询窗口

变量仍有 `id`、`name`、`concept`、`role`、`definition`、`measure`、`unit`、`dataSource`、`coverage`、`processing`、`evidence`、`unresolved`。

角色包括 dependent/outcome、independent、treatment、mediator、moderator、control、fixed_effect、instrument、other。方法论文没有外部实证变量时，`variables` 可以为空，不要硬套自变量/因变量。

需要查询数据时填 `queryWindow`：

- `status`：ready/partial/unknown/not_applicable；
- `source`：论文报告或明确的查询来源；
- `timeRange`：start/end/frequency；
- `observationUnit`：如企业—年、城市—年、个人—期；
- `filters`：field/operator/values/reason，记录样本、地区、行业等筛选；
- `returnFields`：计算该变量实际需要的原始字段；
- `joinKeys`：与其他变量对齐的键；
- `notes`：版本、字段代码、许可和口径限制；
- `evidence`：时间、样本、字段等窗口依据。

`ready` 只表示语义级窗口完整，必须至少有来源、明确起止时间和返回字段；不表示有权限或可执行。缺任何关键口径时用 `partial` 并写入 `unresolved`。理论变量可用 `null` 或 `not_applicable`。

### 8. id 与前后文引用规则

- 每个 conclusion/concept/formula/exhibit/variable 的 id 在同一篇论文内全局唯一，即使类型不同也不要重复。
- 推荐 c1、k1、f1、fig1、tab1、v1 等可读 id。
- 所有引用必须指向已存在对象，公式不能依赖自身或形成循环。
- 公式和图表的 `page` 至少要有一个同页证据。
- 工具会检查引用完整性和循环依赖；报错后修复引用，不要删除真实关系来逃避错误。

完整合成示例见 `examples/analysis-p001.json`（方法/公式/消融）和 `examples/analysis-p002.json`（实证/动态图/查询窗口）。

### 9. 保存并生成深读产物

每篇调用 `paper2data_save_analysis`。至少一篇保存后调用 `paper2data_build_guide`，生成：

- `reports/reading-guide.md`：完整深读指南；
- `reports/evidence-matrix.md`：跨论文结论和变量对照；
- `reports/reasoning-graph.md`：Mermaid 公式—变量—图表—结论推理链；
- `reports/query-windows.json` 和 `.csv`：只读的查询窗口规划。

### 10. 面向使用者的最终讲解

不要只给文件路径。最终回答应先用通俗语言讲清：

1. 作者要解决什么问题，核心故事是什么；
2. 最难的概念和公式分别是什么意思；
3. 公式之间如何依赖，哪些推导是模型补全；
4. 每张关键图表/算法/示例承接哪个公式、支持哪个结论；
5. 验证链每一步排除了什么疑问，还留下什么疑问；
6. 变量查询窗口的时间、样本、字段和连接键；
7. 扫描、乱码、视觉输入、版本与权限造成的限制。

明确说明：本插件不搜索、不下载、不导入、不处理研究数据，也不自动证明作者的因果或理论结论。
