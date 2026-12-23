![Blood 的红色吉祥物正把一根巨大的电缆插入配线架上发光的插孔。](../assets/signal-check.jpg)

# Blood Anything

找出值得移植到 [Blood](https://github.com/anomalyco/blood) 的函数，再检查移植后的原生代码与原程序的行为是否一致。

[![Node.js 24+](../assets/node.svg)](../../package.json) [![Blood 0.0.19](../assets/blood.svg)](https://github.com/anomalyco/blood/releases/tag/v0.0.19) [![赞助 vincentkoc](../assets/sponsor.svg)](https://github.com/sponsors/vincentkoc)

[English](../../README.md) · **简体中文** · [日本語](README.ja.md) · [한국어](README.ko.md) · [Español](README.es.md) · [Français](README.fr.md) · [Deutsch](README.de.md) · [Русский](README.ru.md)

## 安装并扫描项目

准备好 **Node.js 24+** 和 Git 后，在项目目录中运行以下命令：

```sh
npm install -g github:vincentkoc/blood-anything#v0.1.0
blood-anything plan .
```

npm 会从 GitHub 安装 CLI。`plan` 只读取源代码，不会运行代码或修改文件。无需编译器、模型或账号。请留意三种标记：`automatic`（有可用的移植草稿）、`needs_types`（需提供函数签名或示例）和 `manual`（需自行提供实现）。

[在项目中安装](../install.md#install-in-a-project) · [Homebrew](../install.md#install-with-homebrew) · [配置智能体](../agents.md) · [npx](../install.md#run-without-a-checkout) · [skills.sh](https://www.skills.sh/vincentkoc/blood-anything/blood-anything)

## 应该先移植哪些函数？

选一次有代表性的运行，分析它的性能。以 `bench.py` 中的 Python 基准测试为例：

```sh
blood-anything worth-it . bench.py
```

`worth-it` 会运行脚本，按每个函数自身及其调用的其他函数的总耗时排序。估算加速上限时，假设这段耗时能降到零。如果某个函数只占总运行时间的 2%，即使移植得再完美，也最多只能节省 2% 的时间。重写代码前，先[测量实际工作负载](../rollout.md#choose-and-record)。

## 原生代码的行为与原程序一致吗？

Python 的 `html.escape` 会把 `&amp;` 转换为 `&amp;amp;`。如果移植版试图保留已有的 HTML 实体，就会在不知不觉中改变结果。[Blood 实现](../../examples/escape/port.blood)还必须保留 Unicode 字符，并按 `quote` 标志的设置处理引号。

```python
html.escape("<a href='猫'>", quote=False)
# "&lt;a href='猫'&gt;"
```

我们用 6 次已记录的调用、200 个新输入和 200 个输入变体，对比了编译后的移植版和 [Python 标准库](../../examples/escape/escape.py)的运行结果。**406** 次结果全部一致。要[运行同样的对比测试](../gate.md#freeze-properties)，请准备好 Python 3.11+、[Blood 0.0.19 和 Clang 16+](../install.md#install-a-compiler-for-the-node-cli)。

验证通过只说明这些输入的结果一致。工具不会自动让调用方切换到移植版。**请只运行可信的代码。** 性能分析、调用记录和验证都会在没有沙箱隔离的情况下执行代码。请勿公开工作区。

## 下一步

- **移植自己的函数：** [查看支持的语法](../conversion.md)，涵盖 Python、JavaScript、TypeScript、Ruby、Go 和 Rust。你可以[修复未通过验证的移植版](../first-port.md)，也可以自行提供 Blood 实现。
- **移植应用程序：** 用两个函数[构建商店 CLI](../projects.md)，或对照已记录的测试用例[比较 CLI 和 HTTP 接口的行为](../apps.md)。
- **使用编程智能体：** [为项目安装技能](../install.md#add-a-skill-to-one-project)，或[连接只读 MCP 客户端](../agents.md)。
- **切换前的准备：** [检查已通过的验证是否可靠](../verifier.md)，然后了解如何[对比线上调用结果并回滚](../rollout.md)。

[全部指南](../README.md) · [命令参考](../commands.md) · [贡献指南](https://github.com/vincentkoc/blood-anything/blob/main/CONTRIBUTING.md)

本项目的灵感来自 [rust-anything](https://github.com/erkamyaman/rust-anything)、[lean-anything](https://github.com/saviorand/lean-anything) 和 [Mojo 验证器回顾文章](https://github.com/msaelices/mojo-anything/blob/main/docs/lessons-from-rust-anything.md)。本项目独立开发，与 Blood 的作者无隶属关系。

采用 [MIT 许可证](../../LICENSE)。请参阅[更新日志](../../CHANGELOG.md)和[发布流程](../releasing.md)。
