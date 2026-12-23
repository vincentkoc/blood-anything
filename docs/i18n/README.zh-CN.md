# Blood Anything

**将你的代码迁移到 [Blood](https://blood-lang.org/)，从一个函数开始。**

Blood Anything 将受支持的 **Python、JavaScript、TypeScript、Ruby、Go 和 Rust** 函数转换为可编辑的 `.blood` 文件。它编译移植后的代码，并用相同输入运行两个版本。如果结果不同，你会先看到输入和双方结果，再决定是否修改调用方。

[Blood](https://github.com/anomalyco/blood/tree/v0.0.19) 是一门处于 pre-alpha 阶段的系统编程语言，语法类似 Rust。它在编译时检查所有权，生成不需要垃圾回收器的原生二进制程序。

![Blood 的红色吉祥物正把一根巨大的电缆插入配线架上发光的插孔。](../assets/signal-check.jpg)

[![Node.js 24+](../assets/node.svg)](../../package.json) [![Blood 0.0.19](../assets/blood.svg)](https://github.com/anomalyco/blood/releases/tag/v0.0.19) [![赞助 vincentkoc](../assets/sponsor.svg)](https://github.com/sponsors/vincentkoc)

[English](../../README.md) · **简体中文** · [日本語](README.ja.md) · [한국어](README.ko.md) · [Español](README.es.md) · [Français](README.fr.md) · [Deutsch](README.de.md) · [Русский](README.ru.md)

## 为什么要迁移到 Blood？

假设你想把一个 TypeScript 命令交给没有安装 Node 的人使用。[商店示例](../projects.md) 将移植后的 JavaScript 和 TypeScript 函数与 Blood 入口程序组合起来。生成的独立命令在全部八个测试用例中都与原程序一致。

Blood 也支持 WebAssembly 目标。本工具只检查原生构建。如果你关心速度，请先[测量真实工作负载](../rollout.md#choose-and-record)，再选择要移植的函数。

## 安装并扫描项目

使用 **Node.js 24+** 和 Git，在你的项目中运行以下命令。

```sh
npm install -g github:vincentkoc/blood-anything#v0.1.1
blood-anything plan .
```

npm 从 GitHub 安装 CLI。`plan` 只读取源码，不执行代码，也不修改文件。规划阶段不需要编译器、模型或账号。关注 `automatic`（可以生成草稿）、`needs_types`（需要签名或示例）和 `manual`（手动编写移植代码）。

[在项目中安装](../install.md#install-in-a-project) · [Homebrew](../install.md#install-with-homebrew) · [配置智能体](../agents.md) · [npx](../install.md#run-without-a-checkout) · [skills.sh](https://www.skills.sh/vincentkoc/blood-anything/blood-anything)

## 从 JavaScript 到 Blood

会员或订单金额达到 50 美元即可免运费。金额使用整数美分。下面是 [JavaScript 源码](../../examples/pricing.mjs)。

```js
export function shipping(subtotal, member) {
  return member || subtotal >= 5000 ? 0 : 795;
}
```

已发布的 CLI 会生成以下 Blood 函数。`a0` 是订单小计，`a1` 表示是否为会员。

```blood
pub fn port(a0: i64, a1: bool) -> i64 {
    return (if (a1 || (a0 >= 5000)) { 0 } else { 795 })
}
```

准备好 [Blood 0.0.19 和 Clang 16+](../install.md#install-a-compiler-for-the-node-cli) 后，在一个新目录中运行已安装的示例。

```sh
blood-anything demo shipping
node shipping/check.mjs
```

示例先测试一个把 `>=` 写成 `>` 的[错误实现](../../examples/wrong.blood)。最初的三个示例都能通过。输入为 `[5000, false]` 时，原函数返回 `0`，错误实现却返回 `795`。订单金额恰好为 50 美元的非会员会被错误收取 7.95 美元运费。

生成的实现匹配了**全部 103 次调用**，并通过了**一个原生测试和两个采样属性检查**。查看 `shipping/work/port.blood` 及其验证结果。导出的客户端会输出 `Shipping boundary verified.`

**只运行可信代码。** 性能分析、录制和验证都会执行代码，且没有沙箱。请保持工作区私密。检查通过只覆盖采样输入，既不证明程序完全正确，也不会切换调用方。

要创建第二个移植工作区，可以在新工作区中复用示例源码和用例。

```sh
blood-anything convert shipping/pricing.mjs shipping .ports/fees --cases shipping/cases.json
```

将源文件、函数名和用例替换为你自己的内容。先检查[支持的边界](../conversion.md)。你可以[使用自己的函数](../first-port.md#bring-your-own-function)。如果 CLI 无法生成草稿，就通过手动桥接编写实现。

也可以直接提供手写移植代码。我们的 [Python `html.escape` 的 Blood 实现](../../examples/escape/port.blood) 在 **406 次调用**中与标准库一致。用例覆盖 Unicode、引号处理和对 `&amp;` 再次转义。使用 Python 3.11+ 和原生工具链[运行比较](../gate.md#freeze-properties)。

## 应该先移植什么？

对你关心的运行过程进行性能分析。例如，将 Python 基准测试放在 `bench.py` 中。

```sh
blood-anything worth-it . bench.py
```

`worth-it` 执行脚本，并按函数自身及其调用的函数所花费的时间排序。加速估算假设这部分时间降为零。如果一个函数只占总运行时间的 2%，即使移植后完全不耗时，也最多节省 2%。重写之前先[测量工作负载](../rollout.md#choose-and-record)。

## 接下来做什么

- **自己的函数** — [检查支持的语法](../conversion.md)、[修复失败的移植](../first-port.md)，或提供自己的 Blood 实现。
- **整个应用** — [构建商店 CLI](../projects.md)，或用录制的测试数据[比较 CLI 和 HTTP 行为](../apps.md)。
- **编程智能体** — [安装项目技能](../install.md#add-a-skill-to-one-project)，或[连接只读 MCP 客户端](../agents.md)。
- **切换之前** — [挑战已通过的结果](../verifier.md)，然后[比较真实调用并准备回滚](../rollout.md)。

[全部指南](../README.md) · [命令参考](../commands.md) · [贡献指南](https://github.com/vincentkoc/blood-anything/blob/main/CONTRIBUTING.md)

本项目的灵感来自 [rust-anything](https://github.com/erkamyaman/rust-anything)、[lean-anything](https://github.com/saviorand/lean-anything) 和 [Mojo 验证器回顾文章](https://github.com/msaelices/mojo-anything/blob/main/docs/lessons-from-rust-anything.md)。本项目独立开发，与 Blood 的作者无隶属关系。

采用 [MIT 许可证](../../LICENSE)。请参阅[更新日志](../../CHANGELOG.md)和[发布流程](../releasing.md)。
