![2 台のモニターにほぼ同じ波形が表示され、Blood の赤いマスコットが片方だけ高くなっている波の山を指しています。](../assets/signal-check.jpg)

# Blood Anything

関数を [Blood](https://github.com/anomalyco/blood) に移植し、呼び出し先を切り替える前に、コンパイルした移植版の実行結果を元の関数と照合できます。

[![Node.js 24+](../assets/node.svg)](../../package.json) [![Blood 0.0.19](../assets/blood.svg)](https://github.com/anomalyco/blood/releases/tag/v0.0.19) [![vincentkoc を支援する](../assets/sponsor.svg)](https://github.com/sponsors/vincentkoc)

[English](../../README.md) · [简体中文](README.zh-CN.md) · **日本語** · [한국어](README.ko.md) · [Español](README.es.md) · [Français](README.fr.md) · [Deutsch](README.de.md) · [Русский](README.ru.md)

**ちょうど 50 ドルの注文に、送料 7.95 ドルを請求しますか？** [元の関数](../../examples/pricing.mjs)では、注文額が 50 ドル以上なら送料は無料です。[`=` が 1 つ抜けた移植版](../../examples/wrong.blood)でもコンパイルは成功し、記録済みの 3 件のテストケースをすべて通過します。どのケースも、ちょうど 50 ドルの注文を試していないからです。

Blood Anything は、サンプルの金額に近い値も含め、新しい入力で両方の実装を実行します。デモでは次の結果が得られます。

> `Wrong port matched 3 examples, then failed at [5000,false] (expected 0, got 795).`
>
> `Generated port matched 103 calls, passed 1 native test and 2 properties.`

`5000` はセント単位の注文小計、`false` は購入者が会員ではないことを表します。このミスのせいで、会員でない人は注文額がちょうど送料無料の条件を満たしたときに、7.95 ドル余計に支払うことになります。

## クローンせずにインストールする

試す場合は npx、常用するコマンドには Homebrew を使います。skills コマンドは現在のプロジェクトに手順を追加します。CLI は別途インストールしてください。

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

npm パッケージ名は `@vincentkoc/blood-anything` を予定しています。レジストリへの公開はまだです。コンパイラの設定とオフライン利用は[インストールガイド](../install.md)を参照してください。

## ローカルにクローンして試す

**Node.js 24 以上**と Git を用意し、依存パッケージをダウンロードしてサンプルを準備します。この段階ではコンパイラは不要で、サンプルコードも実行されません。

```sh
git clone https://github.com/vincentkoc/blood-anything.git
cd blood-anything
npm ci --ignore-scripts
node bin/blood-anything.mjs demo .ports/study --prepare-only
```

`.ports/study/README.md` を開いてコマンドを確認してください。デモを実行するには、**Clang 16 以上**をインストールし、先ほどと同じシェルで以下のコマンドを実行します。最初の 2 行で [Blood 0.0.19](../install.md#install-a-compiler-for-the-node-cli) をダウンロードし、現在のシェルの検索パスに追加します。このバージョンと標準ライブラリがすでにインストールされていれば、最初の 2 行は省略できます。

```sh
node bin/blood-anything.mjs toolchain install .ports/compiler
export PATH="$PWD/.ports/compiler:$PATH"
node bin/blood-anything.mjs doctor --build --language javascript
node bin/blood-anything.mjs demo .ports/first
node .ports/first/check.mjs
```

最後のコマンドは、エクスポートされたクライアントを呼び出し、`Shipping boundary verified.` と表示します。デモを実行するたびに新しいディレクトリを使ってください。[npx](../install.md#run-without-a-checkout) や [Homebrew](../install.md#install-with-homebrew) を使えば、リポジトリをクローンせずにサンプルを実行できます。

## 関数を移植して実行する

**信頼できるコードだけを実行してください。** CLI は、ソースモジュール、ビルド手順、テスト、ネイティブバイナリをサンドボックスなしで実行します。ワークスペースにはパスや入力値、実行結果が含まれるため、公開しないでください。

先ほどクローンしたリポジトリで送料計算の関数を直接変換し、[元の 3 件のテストケース](../../examples/cases.json)で呼び出します。

```sh
node bin/blood-anything.mjs convert examples/pricing.mjs shipping .ports/shipping \
  --cases examples/cases.json --tests examples/port_tests.blood \
  --props examples/properties.json --seed 42
node bin/blood-anything.mjs call .ports/shipping examples/cases.json
```

一致件数が `103/103` となり、`results [795,0,0]` と表示されるはずです。`.ports/shipping/port.blood` のコードと `.ports/shipping/gate.json` の判定結果を確認してください。検証に合格しても、結果の一致を確認できたのは抽出した入力だけで、あらゆる呼び出しでの一致を保証するものではありません。呼び出し先が自動的に切り替わることもありません。

## 次のステップ

- **自分の関数を移植する：** Python、JavaScript、TypeScript、Ruby、Go、Rust で[対応している構文](../conversion.md)を確認します。[検証に失敗した移植版を修正する](../first-port.md)ことも、自分で Blood の実装を用意することもできます。
- **アプリケーションを移植する：** 2 つの関数から[ショップ用の CLI を作成する](../projects.md)か、記録済みのテストデータと [CLI や HTTP の挙動を照合します](../apps.md)。
- **コーディングエージェントを使う：** [プロジェクトにスキルをインストールする](../install.md#add-a-skill-to-one-project)か、[読み取り専用の MCP クライアントを接続します](../agents.md)。
- **切り替える前に：** [合格判定が妥当かを確かめて](../verifier.md)から、[実際の呼び出し結果の比較方法とロールバックの手順](../rollout.md)を確認します。

[ガイド一覧](../README.md) · [コマンドリファレンス](../commands.md) · [コントリビューションガイド](https://github.com/vincentkoc/blood-anything/blob/main/CONTRIBUTING.md)

[rust-anything](https://github.com/erkamyaman/rust-anything)、[lean-anything](https://github.com/saviorand/lean-anything)、[Mojo の検証ツールを振り返る記事](https://github.com/msaelices/mojo-anything/blob/main/docs/lessons-from-rust-anything.md)から着想を得ました。本プロジェクトは独立して開発されており、Blood の作者とは提携していません。

[MIT ライセンス](../../LICENSE)で提供しています。[変更履歴](../../CHANGELOG.md)と[リリース手順](../releasing.md)を参照してください。
