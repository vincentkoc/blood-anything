# Blood Anything

**コードを [Blood](https://blood-lang.org/) に移植する。まずは一つの関数から。**

Blood Anything は、対応する **Python、JavaScript、TypeScript、Ruby、Go、Rust** の関数を編集可能な `.blood` ファイルに変換します。移植したコードをコンパイルし、同じ入力で両方の実装を実行します。結果が異なれば、呼び出し側を変更する前に入力と双方の結果を確認できます。

[Blood](https://github.com/anomalyco/blood/tree/v0.0.19) は、Rust に似た構文を持つプレアルファ段階のシステムプログラミング言語です。コンパイル時に所有権を検査し、ガベージコレクタを使わないネイティブバイナリを生成します。

![Blood の赤いマスコットが、光るパッチベイに大きなケーブルを差し込んでいます。](../assets/signal-check.jpg)

[![Node.js 24+](../assets/node.svg)](../../package.json) [![Blood 0.0.19](../assets/blood.svg)](https://github.com/anomalyco/blood/releases/tag/v0.0.19) [![vincentkoc を支援する](../assets/sponsor.svg)](https://github.com/sponsors/vincentkoc)

[English](../../README.md) · [简体中文](README.zh-CN.md) · **日本語** · [한국어](README.ko.md) · [Español](README.es.md) · [Français](README.fr.md) · [Deutsch](README.de.md) · [Русский](README.ru.md)

## Blood に移植する理由

Node をインストールしていない人に TypeScript のコマンドを配布したいとします。[ショップの例](../projects.md) は、移植した JavaScript と TypeScript の関数を Blood のエントリーポイントと組み合わせます。単体で動くコマンドは、全八件のテストケースで元のプログラムと一致します。

Blood は WebAssembly も対象としています。この CLI が検証するのはネイティブビルドのみです。速度が重要なら、移植する関数を選ぶ前に[実際のワークロードを測定](../rollout.md#choose-and-record)してください。

## インストールしてプロジェクトをスキャンする

**Node.js 24+** と Git を用意し、プロジェクト内で次のコマンドを実行します。

```sh
npm install -g github:vincentkoc/blood-anything#v0.1.0
blood-anything plan .
```

npm は GitHub から CLI をインストールします。`plan` はソースを読むだけで、コードの実行やファイルの変更はしません。計画にはコンパイラ、モデル、アカウントは不要です。`automatic`（ドラフトを生成可能）、`needs_types`（シグネチャや例が必要）、`manual`（手動で実装）を確認してください。

[プロジェクト内にインストール](../install.md#install-in-a-project) · [Homebrew](../install.md#install-with-homebrew) · [エージェントの設定](../agents.md) · [npx](../install.md#run-without-a-checkout) · [skills.sh](https://www.skills.sh/vincentkoc/blood-anything/blood-anything)

## JavaScript から Blood へ

会員、または注文額が 50 ドル以上の場合は送料無料です。金額は整数のセント単位で表します。こちらが [JavaScript のソース](../../examples/pricing.mjs)です。

```js
export function shipping(subtotal, member) {
  return member || subtotal >= 5000 ? 0 : 795;
}
```

公開済みの CLI は、次の Blood 関数を生成します。`a0` は小計、`a1` は会員かどうかを表します。

```blood
pub fn port(a0: i64, a1: bool) -> i64 {
    return (if (a1 || (a0 >= 5000)) { 0 } else { 795 })
}
```

[Blood 0.0.19 と Clang 16+](../install.md#install-a-compiler-for-the-node-cli) を用意し、新しいディレクトリでインストール済みのデモを実行します。

```sh
blood-anything demo shipping
node shipping/check.mjs
```

デモはまず、`>=` を `>` にした[誤った移植](../../examples/wrong.blood)を試します。最初の三つの例はすべて通ります。しかし `[5000, false]` では、元の関数が `0` を返すのに対して、誤った実装は `795` を返します。注文額がちょうど 50 ドルの非会員に、誤って 7.95 ドルの送料を請求することになります。

生成された実装は**全 103 回の呼び出し**で一致し、**一つのネイティブテストと二つのサンプリングによる性質検査**を通過しました。`shipping/work/port.blood` と検証結果を確認してください。エクスポートされたクライアントは `Shipping boundary verified.` と表示します。

**信頼できるコードだけを実行してください。** プロファイリング、記録、検証はサンドボックスなしでコードを実行します。ワークスペースは非公開に保ってください。合格した検証が対象とするのはサンプリングした入力です。完全な正しさの証明でも、呼び出し側の切り替えでもありません。

二つ目の移植を始めるには、新しいワークスペースでデモのソースとケースを再利用します。

```sh
blood-anything convert shipping/pricing.mjs shipping .ports/fees --cases shipping/cases.json
```

ソースファイル、関数名、ケースを自分のものに置き換えてください。まず[対応範囲](../conversion.md)を確認します。[自分の関数を使う](../first-port.md#bring-your-own-function)こともできます。CLI がドラフトを生成できなければ、手動のブリッジから実装してください。

手書きの移植も使えます。[Python の `html.escape` を Blood で実装した例](../../examples/escape/port.blood)は、標準ライブラリとの **406 回の呼び出し**で一致しました。Unicode、引用符、`&amp;` の再エスケープを含みます。Python 3.11+ とネイティブツールチェーンで[比較を実行](../gate.md#freeze-properties)できます。

## 最初に何を移植するか

重視する処理をプロファイリングします。Python のベンチマークを `bench.py` に用意してください。

```sh
blood-anything worth-it . bench.py
```

`worth-it` はスクリプトを実行し、各関数とその呼び出し先で費やした時間を基に順位を付けます。高速化の見積もりは、その時間がゼロになると仮定します。全体の 2% しか占めない関数なら、完璧な移植でも短縮できるのは最大 2% です。書き換える前に[ワークロードを測定](../rollout.md#choose-and-record)してください。

## 次に進むには

- **自分の関数** — [対応する構文を確認](../conversion.md)し、[失敗した移植を修正](../first-port.md)するか、自分で Blood 実装を用意します。
- **アプリケーション** — [ショップ CLI を構築](../projects.md)するか、記録したフィクスチャで [CLI と HTTP の動作を比較](../apps.md)します。
- **コーディングエージェント** — [プロジェクトのスキルをインストール](../install.md#add-a-skill-to-one-project)するか、[読み取り専用 MCP クライアントを接続](../agents.md)します。
- **切り替えの前に** — [合格した結果を追加検証](../verifier.md)してから、[実際の呼び出しの比較とロールバック](../rollout.md)を確認します。

[ガイド一覧](../README.md) · [コマンドリファレンス](../commands.md) · [コントリビューションガイド](https://github.com/vincentkoc/blood-anything/blob/main/CONTRIBUTING.md)

[rust-anything](https://github.com/erkamyaman/rust-anything)、[lean-anything](https://github.com/saviorand/lean-anything)、[Mojo の検証ツールを振り返る記事](https://github.com/msaelices/mojo-anything/blob/main/docs/lessons-from-rust-anything.md)から着想を得ました。本プロジェクトは独立して開発されており、Blood の作者とは提携していません。

[MIT ライセンス](../../LICENSE)で提供しています。[変更履歴](../../CHANGELOG.md)と[リリース手順](../releasing.md)を参照してください。
