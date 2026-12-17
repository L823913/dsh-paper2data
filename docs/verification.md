# Paper2Data 0.2 验证记录

验证日期：2026-12-17。环境：Windows 11、Node.js 26.13.1、官方 DSH 0.3.0-rc.2。

## 1. 离线自动化

```bash
npm run check
```

结果：

- 结构自检通过：ESM 入口、`dsh.bundle.patch`、Bundle id、兼容闸门、发布清单、技能 frontmatter、深读示例契约和四个工具 Schema 完整。
- 数据执行模块检查通过：`fetch/http/process/operations/adapters` 已移除，不再声明 CSV 导入解析依赖。
- 离线测试：6 项通过、0 项失败、0 项跳过。
- 模拟 Cordis 生命周期：四个工具与一个技能注册/释放成功。
- 深读流程：两篇合成论文→42处引文核验→故事/概念/公式/图表/验证链→五类报告；未创建数据执行目录。

测试覆盖：

1. 两篇论文完整深读和报告；
2. PDF.js 真实 PDF 文本抽取；
3. PDF 指定页真实 PNG 渲染、PNG 文件签名和图像哈希；
4. 伪造公式引文拒绝；
5. 不存在的公式引用拒绝；
6. 公式循环依赖拒绝；
7. ready 查询窗口缺少年限时拒绝；
8. 同批重复论文去重；
9. 非导入工具不创建错误项目；
10. 原始工具非法参数在 execute 内被拦截。

## 2. 离线演示

```bash
npm run demo
```

合成论文 A：3个公式、2个概念、2个图表对象、3步验证链；用于展示方法、推导、对照和消融。

合成论文 B：1个公式、2个概念、3个图表对象、3步验证链、3个变量查询窗口；其中2个 ready、1个 partial。

输出：

- `reading-guide.md`；
- `evidence-matrix.md`；
- `reasoning-graph.md`；
- `query-windows.json`；
- `query-windows.csv`。

演示不联网、不需要模型密钥，不搜索、不下载、不导入、不处理研究数据。

## 3. 真实 DSH 宿主

在已有隔离 `paper2data-sandbox` Web profile 中，通过文件安装加载当前源码，使用官方 DSH 0.3.0-rc.2 直接启动。0.2 版在延长启动窗口后成功输出本地 Web 地址，未出现 Paper2Data 激活失败或服务缺失。测试未上传论文、未调用外部模型、未修改用户主 profile。

新增 `@napi-rs/canvas` 已在离线测试中实际完成 PDF 页面渲染，而非仅检查模块导入。

## 4. 打包

```bash
npm pack --dry-run
npm pack --pack-destination release
```

0.2.0 发布包包含运行源码、技能、合成示例、文档、脚本、Bundle 与许可证，不包含测试沙箱、用户论文、外部研究数据或 node_modules。

## 5. 未宣称验证的部分

- 没有用真实用户论文评估 DeepSeek 的故事、公式或图表理解准确率；
- 没有声称当前模型一定支持视觉输入；PNG 只提供视觉输入，是否实际查看由 Harness 和模型能力决定；
- 没有执行 OCR、数据库查询、实验、回归或稳健性检验；
- 合成示例的引用和推理链用于验证程序契约，不构成真实研究发现；
- 其他 DSH 版本仍需重新验证。
