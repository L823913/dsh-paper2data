# Paper2Data 0.2 · 论文深读与查询窗口

**一个 DeepSeek Harness（DSH）论文深读插件：帮助学者读懂作者在讲什么故事、为什么这样讲、概念和公式如何连接、图表如何承接前文，以及结论如何被一步步验证。**

0.2 版已彻底移除数据搜索、下载、本地研究数据导入和 CSV 数据处理。变量部分只生成**数据查询窗口**：来源、时间范围、频率、观测单位、样本筛选、返回字段和连接键。包名 `dsh-paper2data` 为兼容已有安装而保留。

## 功能

### 1. 重建作者的研究故事

- 一句话说明研究问题、核心洞察和回答；
- 分析已有研究缺口、叙事主线和先修知识；
- 用 `storyBeats` 解释作者每一步做什么、为什么下一步必须出现；
- 将故事步骤与结论、公式和图表互相链接。

### 2. 建立概念与方法词典

对陌生定义、新计算方法、关键识别假设和易混概念记录：定义、在故事中的作用、新颖性、常见混淆和原文证据。方法论文没有实证变量时可以不为变量套模板。

### 3. 公式、符号与推导

- 支持 LaTeX 或纯文本表达；
- 逐个解释符号、单位、公式用途和成立假设；
- 用 `dependsOn` 表示前后公式依赖；
- 用 `variableIds` 将数学符号与实证变量对应；
- 推导步骤区分 `paper_explicit`（论文明确写出）、`agent_derivation`（模型补全）、`standard_identity`（标准数学恒等式）；
- 公式转写标记为 `verbatim_text`、`reconstructed` 或 `uncertain`，避免把重建公式冒充原文。

### 4. 图表、算法和示例

记录坐标轴、曲线、表格列、算法步骤或示例要素的含义，并链接到相关公式、概念、变量和结论。

`paper2data_render_pages` 使用 PDF.js 与 `@napi-rs/canvas` 将指定 PDF 页渲染为 PNG。支持视觉输入的 Harness/模型可以实际查看页面；没有视觉能力时必须保持 `caption_only` 或 `text_only`，不能臆测曲线、颜色、柱形、显著性星号或置信区间。

### 5. 结论验证链

把论文拆成可审查的验证步骤：每个步骤要回答什么疑问，使用哪个公式和图表，得到什么结果，还有什么替代解释没有排除。适用于理论证明、基准实验、消融、稳健性、机制、异质性和替代测量。

### 6. 只生成变量查询窗口

`queryWindow` 包含：

- `source`：查询来源；
- `timeRange`：起止时间与频率；
- `observationUnit`：企业—年、城市—年、个人—期等；
- `filters`：样本、地区、行业、行政调整等筛选及理由；
- `returnFields`：计算变量真正需要的原始字段；
- `joinKeys`：变量之间对齐的连接键；
- `notes` 与 `unresolved`：版本、字段代码、许可和口径缺口；
- `evidence`：查询窗口的原文依据。

`ready` 只表示语义级窗口完整，必须明确来源、起止时间和返回字段；不表示已经连接数据库或拥有权限。插件不会执行查询。

## 证据与推理链校验

所有故事步骤、概念、公式、图表、验证步骤、变量和查询窗口都必须附页码与原文引文。保存时程序会：

1. 按页拆分抽取文本；
2. 进行 Unicode NFKC、软连字符和连续空白规范化；
3. 检查引文确实存在于指定页；
4. 检查对象 id 唯一、跨引用目标存在；
5. 检查公式主页面有对应证据；
6. 检查公式依赖不存在自引用或循环；
7. 检查 ready 查询窗口的来源、时间和字段完整。

引文存在性和引用完整性可以通过程序证明；公式转写、模型补推导、视觉理解和语义概括仍需研究者复核。

## 四个工具

| 工具 | 作用 |
|---|---|
| `paper2data_ingest` | 多篇论文导入、PDF 页级文本、页码标记、哈希与扫描页警告 |
| `paper2data_render_pages` | 将指定 PDF 页渲染为 PNG 和带来源的元数据，供视觉模型查看 |
| `paper2data_save_analysis` | 校验并保存故事、概念、公式、推导、图表、验证链和查询窗口 |
| `paper2data_build_guide` | 生成深读指南、跨论文矩阵、Mermaid 推理链图和查询窗口 JSON/CSV |

## 安装

### 环境

- DSH 0.2–0.3 开发者预览系列；
- Node.js `^24.22.3 || >=26.13.1`；
- CLI 插件管理器需要 pnpm，本作品使用 11.7.0 验证；
- 不需要 World Bank、FRED 或任何数据服务密钥；DeepSeek 模型按 Harness 的正常方式配置。

### 从 GitHub 安装（推荐）

在 DeepSeek Harness 的第三方插件地址栏填写：

```text
github:L823913/dsh-paper2data#v0.2.0
```

如果输入框要求完整 GitHub URL，则填写：

```text
https://github.com/L823913/dsh-paper2data
```

CLI 安装命令：

```powershell
npx --yes @deepseek-ai/dsh@0.3.0-rc.2 plugin --profile web add "github:L823913/dsh-paper2data#v0.2.0"
npx --yes @deepseek-ai/dsh@0.3.0-rc.2 web
```

仓库地址：https://github.com/L823913/dsh-paper2data

### 安装 tarball

```powershell
npx --yes @deepseek-ai/dsh@0.3.0-rc.2 plugin --profile web add "file:D:/vibe coding训练/简历/dsh-paper2data/release/dsh-paper2data-0.2.0.tgz"
npx --yes @deepseek-ai/dsh@0.3.0-rc.2 web
```

也可以从源码安装：

```bash
git clone https://github.com/L823913/dsh-paper2data.git
cd dsh-paper2data
npm install
npm run check
dsh plugin --profile web add "file:/绝对路径/dsh-paper2data"
```

Bundle 通过 `dsh.bundle.patch` 自动挂载，不要用另一个 id 重复 insert。安装后新建会话。

## 使用示例

```text
请使用 paper2data 深读 D:\papers\method.pdf 和 D:\papers\empirical.pdf，项目保存到 D:\research\paper-reading。

先讲清作者要解决的问题、研究缺口和完整故事。逐个解释新概念、公式符号、成立假设和推导步骤，并区分作者原推导与你补全的推导。

将公式与后文图表、算法、示例和结论验证步骤双向链接。复杂公式和图表所在页请渲染出来；如果没有视觉能力，不要假装看过图。

最后只给出特定变量的数据查询窗口，包括来源、时间、样本筛选、观测单位、返回字段和连接键。不要搜索、下载、导入或处理任何研究数据。
```

## 输出

```text
paper-reading/
├── project.json
├── papers/p001/
│   ├── source.pdf
│   ├── text.txt
│   ├── metadata.json
│   └── rendered/
│       ├── page-0008.png
│       └── page-0008.json
├── analyses/p001.json
└── reports/
    ├── reading-guide.md
    ├── evidence-matrix.md
    ├── reasoning-graph.md
    ├── query-windows.json
    └── query-windows.csv
```

`reading-guide.md` 按以下顺序组织：

```text
一句话读懂
→ 作者的研究故事
→ 先修知识
→ 故事步骤
→ 概念词典
→ 公式、符号与推导
→ 图表/算法/示例
→ 结论验证链
→ 变量查询窗口
→ 局限与待解决问题
```

## 离线演示与测试

```bash
npm install
npm run check
npm run demo
npm pack --dry-run
```

演示包含两篇合成论文：

- 方法论文：Sigmoid 可靠性、自适应权重、加权损失、权重曲线、对照与消融；
- 实证论文：双向固定效应、动态趋势、替代测量和三个变量查询窗口。

全程不联网，不需要模型密钥，不读取外部研究数据。测试覆盖 PDF 文本与真实 PNG 渲染、证据拒绝、无效引用、循环公式依赖、ready 窗口完整性、同批去重和非法参数。

## 配置

```yaml
- id: dsh-paper2data
  config:
    maxPdfMb: 50
    maxPapers: 20
    maxRenderPages: 12
    maxRenderPixels: 25000000
```

配置层按 id 整体覆盖，修改时写全四项。`maxRenderPages` 是单次调用页数上限，`maxRenderPixels` 是单页像素上限；页面 scale 可在工具参数中设置 0.5–3，默认 1.5。

## 验证状态

截至 2026-12-17：

- 离线测试 6 项通过、0 项失败；
- 真实 PDF 文本抽取和 PNG 页面渲染通过；
- 模拟 Cordis 生命周期注册/释放通过；
- 新版已在官方 DSH 0.3.0-rc.2 隔离 Web profile 中启动，未出现插件激活失败；
- 合成示例用于验证结构，不等于已经评估所有真实论文的理解准确率。

详见 [验证记录](docs/verification.md)。

## 能力边界

- 扫描 PDF 仍需先 OCR；
- 复杂公式可能因 PDF 文本编码而乱码，视觉模型也并非不会读错；
- 页面渲染不等于模型已实际查看；
- 推理链链接表示分析中声明的关系，不证明数学推导或因果关系正确；
- 查询窗口不是可执行数据库查询，不验证账号、权限、字段代码或数据版本；
- 不自动运行实验、回归或稳健性检验。

## 架构与开源复用

详见 [架构说明](docs/architecture.md) 和 [第三方声明](THIRD_PARTY_NOTICES.md)。直接复用：

- [PDF.js](https://github.com/mozilla/pdf.js)：PDF 文本和页面渲染；
- [@napi-rs/canvas](https://github.com/Brooooooklyn/canvas)：Node 原生画布；
- [csv-stringify](https://github.com/adaltas/node-csv)：仅用于生成查询窗口 CSV 报告；
- [Zod](https://github.com/colinhacks/zod)：结构与工具参数校验。

## AI 生成声明

本作品的需求分析、代码与文档由 AI 辅助生成，并经过自动化测试和真实 DSH 启动验证。研究者仍须核查论文语义、公式转写、推导、图表视觉内容、结论解释与数据查询窗口。

## License

MIT，见 [LICENSE](LICENSE)。
