![两台监视器上的波形几乎完全相同。Blood 的红色吉祥物指着其中一台上较高的波峰。](../assets/signal-check.jpg)

# Blood Anything

把函数移植到 [Blood](https://github.com/anomalyco/blood)，编译后先对照原函数检查运行结果，再让调用方切换到新版本。

[![Node.js 24+](../assets/node.svg)](../../package.json) [![Blood 0.0.19](../assets/blood.svg)](https://github.com/anomalyco/blood/releases/tag/v0.0.19) [![赞助 vincentkoc](../assets/sponsor.svg)](https://github.com/sponsors/vincentkoc)

[English](../../README.md) · **简体中文** · [日本語](README.ja.md) · [한국어](README.ko.md) · [Español](README.es.md) · [Français](README.fr.md) · [Deutsch](README.de.md) · [Русский](README.ru.md)

**一笔刚好 50 美元的订单，你会收取 7.95 美元的运费吗？** 按照[原函数](../../examples/pricing.mjs)的规则，订单满 50 美元就免运费。[移植版少写了一个 `=`](../../examples/wrong.blood)，却照样能编译，还通过了全部三个已记录的用例。因为这三个用例里，没有一笔订单正好是 50 美元。

Blood Anything 会用一批新输入分别运行两个版本，其中也包括与示例金额相近的数值。演示结果如下：

> `Wrong port matched 3 examples, then failed at [5000,false] (expected 0, got 795).`
>
> `Generated port matched 103 calls, passed 1 native test and 2 properties.`

`5000` 是以美分为单位的订单小计，`false` 表示顾客不是会员。这个错误会让非会员在订单金额刚好达到免运费门槛时多付 7.95 美元。

## 无需克隆仓库即可安装

试用时可以使用 npx，日常使用可以通过 Homebrew 安装命令。skills 命令只会为当前项目添加操作说明，CLI 需要单独安装。

```sh
npx --yes --package=git+https://github.com/vincentkoc/blood-anything.git#v0.1.0 blood-anything demo study --prepare-only
```

```sh
brew tap vincentkoc/blood-anything https://github.com/vincentkoc/blood-anything.git
brew install --formula vincentkoc/blood-anything/blood-anything
```

```sh
npx skills add vincentkoc/blood-anything --skill blood-anything
```

计划使用的 npm 包名为 `@vincentkoc/blood-anything`，尚未发布到注册表。编译器设置和离线使用方式请参阅[安装指南](../install.md)。

## 在本地仓库中试用

准备好 **Node.js 24 或更高版本**和 Git，然后下载依赖并准备示例。这一步不需要编译器，也不会运行示例代码。

```sh
git clone https://github.com/vincentkoc/blood-anything.git
cd blood-anything
npm ci --ignore-scripts
node bin/blood-anything.mjs demo .ports/study --prepare-only
```

打开 `.ports/study/README.md` 查看命令。要运行演示，请安装 **Clang 16 或更高版本**，然后在同一个 shell 中执行以下命令。前两行会下载 [Blood 0.0.19](../install.md#install-a-compiler-for-the-node-cli)，并将其添加到当前 shell 的搜索路径中。如果已安装该版本及其标准库，可以跳过这两行。

```sh
node bin/blood-anything.mjs toolchain install .ports/compiler
export PATH="$PWD/.ports/compiler:$PATH"
node bin/blood-anything.mjs doctor --build --language javascript
node bin/blood-anything.mjs demo .ports/first
node .ports/first/check.mjs
```

最后一条命令会调用导出的客户端，并输出 `Shipping boundary verified.`。每次演示都请使用新目录。更习惯用 [npx](../install.md#run-without-a-checkout) 或 [Homebrew](../install.md#install-with-homebrew)？这两种方式都能直接运行示例，无需克隆仓库。

## 移植并运行函数

**只运行你信任的代码。** CLI 会在没有沙箱隔离的情况下执行源模块、构建步骤、测试和原生二进制程序。工作区中包含路径、输入和对应的结果，请勿公开。

在同一个本地仓库中，直接转换运费计算函数，然后用[原来的三个用例](../../examples/cases.json)调用它：

```sh
node bin/blood-anything.mjs convert examples/pricing.mjs shipping .ports/shipping \
  --cases examples/cases.json --tests examples/port_tests.blood \
  --props examples/properties.json --seed 42
node bin/blood-anything.mjs call .ports/shipping examples/cases.json
```

预期匹配数为 `103/103`，输出中应有 `results [795,0,0]`。请检查 `.ports/shipping/port.blood` 中的代码和 `.ports/shipping/gate.json` 中的判定结果。通过验证只说明抽样输入的结果一致，不能保证所有可能的调用都一致。工具不会自动让调用方切换到新版本。

## 下一步

- **移植自己的函数：** [查看支持的语法](../conversion.md)，涵盖 Python、JavaScript、TypeScript、Ruby、Go 和 Rust。你可以[修复未通过验证的移植版](../first-port.md)，也可以自行提供 Blood 实现。
- **移植应用程序：** 用两个函数[构建商店 CLI](../projects.md)，或对照已记录的测试用例[比较 CLI 和 HTTP 接口的行为](../apps.md)。
- **使用编程智能体：** [为项目安装技能](../install.md#add-a-skill-to-one-project)，或[连接只读 MCP 客户端](../agents.md)。
- **切换前的准备：** [检查已通过的验证是否可靠](../verifier.md)，然后了解如何[对比线上调用结果并回滚](../rollout.md)。

[全部指南](../README.md) · [命令参考](../commands.md) · [贡献指南](https://github.com/vincentkoc/blood-anything/blob/main/CONTRIBUTING.md)

本项目的灵感来自 [rust-anything](https://github.com/erkamyaman/rust-anything)、[lean-anything](https://github.com/saviorand/lean-anything) 和 [Mojo 验证器回顾文章](https://github.com/msaelices/mojo-anything/blob/main/docs/lessons-from-rust-anything.md)。本项目独立开发，与 Blood 的作者无隶属关系。

采用 [MIT 许可证](../../LICENSE)。请参阅[更新日志](../../CHANGELOG.md)和[发布流程](../releasing.md)。
