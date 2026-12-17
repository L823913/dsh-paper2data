# 第三方开源组件

Paper2Data 直接复用以下组件；本文件不是其完整许可证的替代品，依赖安装后请同时查阅各依赖包内的许可证。

| 组件 | 用途 | 许可证 | 项目 |
|---|---|---|---|
| PDF.js (`pdfjs-dist`) | PDF 文本抽取与页面渲染 | Apache-2.0 | https://github.com/mozilla/pdf.js |
| `@napi-rs/canvas` | Node 原生画布，将 PDF 页输出为 PNG | MIT | https://github.com/Brooooooklyn/canvas |
| csv-stringify | 仅生成查询窗口 CSV 报告，不读取外部数据 | MIT | https://github.com/adaltas/node-csv |
| Zod | 深读结构、证据、引用参数与工具输入校验 | MIT | https://github.com/colinhacks/zod |

插件 API 设计参考：

- https://github.com/deepseek-ai/deepseek-harness
- https://deepseek-harness.github.io/deepseek-harness/
- https://github.com/Pasumao/dsh-plugin-dev-kb

0.2 版不包含 World Bank、FRED 或其他数据服务适配器，不执行外部数据查询，也不需要相关密钥或许可证声明。论文文件和 PDF 页面图像仅保存在用户指定项目中。
