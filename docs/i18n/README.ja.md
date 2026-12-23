![Blood の赤いマスコットが、光るパッチベイに大きなケーブルを差し込んでいます。](../assets/signal-check.jpg)

# Blood Anything

[Blood](https://github.com/anomalyco/blood) に移植する価値のある関数を見つけ、移植後のネイティブコードが元のプログラムと同じように動作するかを確認できます。

[![Node.js 24+](../assets/node.svg)](../../package.json) [![Blood 0.0.19](../assets/blood.svg)](https://github.com/anomalyco/blood/releases/tag/v0.0.19) [![vincentkoc を支援する](../assets/sponsor.svg)](https://github.com/sponsors/vincentkoc)

[English](../../README.md) · [简体中文](README.zh-CN.md) · **日本語** · [한국어](README.ko.md) · [Español](README.es.md) · [Français](README.fr.md) · [Deutsch](README.de.md) · [Русский](README.ru.md)

## インストールしてプロジェクトをスキャンする

**Node.js 24+** と Git を用意し、プロジェクトのディレクトリで次のコマンドを実行します。

```sh
npm install -g github:vincentkoc/blood-anything#v0.1.0
blood-anything plan .
```

npm が GitHub から CLI をインストールします。`plan` はソースコードを読み取るだけで、コードの実行もファイルの変更もしません。コンパイラもモデルもアカウントも不要です。結果には、`automatic`（移植案あり）、`needs_types`（関数のシグネチャか実例が必要）、`manual`（自分で実装を用意）の 3 種類の判定が表示されます。

[プロジェクト内にインストール](../install.md#install-in-a-project) · [Homebrew](../install.md#install-with-homebrew) · [エージェントの設定](../agents.md) · [npx](../install.md#run-without-a-checkout) · [skills.sh](https://www.skills.sh/vincentkoc/blood-anything/blood-anything)

## どの関数から移植すればよいですか？

高速化したい処理を実行してプロファイルを取ります。たとえば、`bench.py` にある Python のベンチマークを使う場合は、次のように実行します。

```sh
blood-anything worth-it . bench.py
```

`worth-it` はスクリプトを実行し、呼び出し先での処理も含めて実行時間が長い順に関数を並べます。高速化の上限は、この時間がゼロになると仮定して見積もります。全体の実行時間の 2% しか占めない関数なら、どれほど完璧に移植しても短縮できるのは最大で 2% です。コードを書き換える前に、[実際の処理にかかる時間を測りましょう](../rollout.md#choose-and-record)。

## ネイティブコードは元のプログラムと同じように動作しますか？

Python の `html.escape` は `&amp;` を `&amp;amp;` に変換します。移植版で既存の HTML 文字参照をそのまま残そうとすると、気づかないうちに結果が変わってしまいます。[Blood での実装](../../examples/escape/port.blood)では、Unicode 文字をそのまま保持し、`quote` フラグの設定に従って引用符を処理する必要もあります。

```python
html.escape("<a href='猫'>", quote=False)
# "&lt;a href='猫'&gt;"
```

記録済みの呼び出し 6 件、新しい入力 200 件、入力に変化を加えた 200 件について、コンパイルした移植版と [Python 標準ライブラリ](../../examples/escape/escape.py)の実行結果を比較しました。全 **406** 件で結果が一致しました。[同じ比較を実行する](../gate.md#freeze-properties)には、Python 3.11+、[Blood 0.0.19 と Clang 16+](../install.md#install-a-compiler-for-the-node-cli) が必要です。

検証に合格しても、結果の一致を確認できたのは検証に使った入力だけです。呼び出し先が自動的に切り替わることはありません。**信頼できるコードだけを実行してください。** プロファイリング、呼び出しの記録、検証では、サンドボックスで隔離せずにコードを実行します。ワークスペースは非公開にしてください。

## 次のステップ

- **自分の関数を移植する：** Python、JavaScript、TypeScript、Ruby、Go、Rust で[対応している構文](../conversion.md)を確認します。[検証に失敗した移植版を修正する](../first-port.md)ことも、自分で Blood の実装を用意することもできます。
- **アプリケーションを移植する：** 2 つの関数から[ショップ用の CLI を作成する](../projects.md)か、記録済みのテストデータと [CLI や HTTP の挙動を照合します](../apps.md)。
- **コーディングエージェントを使う：** [プロジェクトにスキルをインストールする](../install.md#add-a-skill-to-one-project)か、[読み取り専用の MCP クライアントを接続します](../agents.md)。
- **切り替える前に：** [合格判定が妥当かを確かめて](../verifier.md)から、[実際の呼び出し結果の比較方法とロールバックの手順](../rollout.md)を確認します。

[ガイド一覧](../README.md) · [コマンドリファレンス](../commands.md) · [コントリビューションガイド](https://github.com/vincentkoc/blood-anything/blob/main/CONTRIBUTING.md)

[rust-anything](https://github.com/erkamyaman/rust-anything)、[lean-anything](https://github.com/saviorand/lean-anything)、[Mojo の検証ツールを振り返る記事](https://github.com/msaelices/mojo-anything/blob/main/docs/lessons-from-rust-anything.md)から着想を得ました。本プロジェクトは独立して開発されており、Blood の作者とは提携していません。

[MIT ライセンス](../../LICENSE)で提供しています。[変更履歴](../../CHANGELOG.md)と[リリース手順](../releasing.md)を参照してください。
