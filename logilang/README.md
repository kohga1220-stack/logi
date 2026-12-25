# logilang — Logi の語で書いて、証明してから動かす（最小版）

Logi の語で書いたプログラムを [Dafny](https://dafny.org/) に変換し、Dafny の検証器で証明し、**証明が通ったものだけ** Python に変換して動かします。
英語キーワードの統計用ミニ言語 `ngsl/` とは別のものです。
条件を文で書く形と、確かさの印の試作は [`trial/`](trial/README.md) にあります。

```
.logi ──(logilang)──▶ .dfy ──(Dafny の検証)──▶ 合格 ──(Dafny の変換)──▶ Python ──▶ 実行
                                  └──▶ 不合格: Logi の行を示して止まる（Python は作らない）
```

## 例

```
// 2つの数の、大きいほうを返す。
mutosa lase(pa_numa: numa, to_numa: numa) leta (lase_numa: numa)
  kuawo lase_numa >= pa_numa && lase_numa >= to_numa
  kuawo lase_numa == pa_numa || lase_numa == to_numa
{
  ipu pa_numa >= to_numa {
    lase_numa := pa_numa;
  } otepi {
    lase_numa := to_numa;
  }
}

mutosa puwoja() {
  nekulo leta_numa := lase(3, 8);
  jejo leta_numa == 8;
  mowo leta_numa;
}
```

```
$ python -m logilang run logilang/examples/ok/1_lase.logi
検証: 合格（Dafny program verifier finished with 2 verified, 0 errors）
8
```

`examples/ok/` は証明が通って動く例、`examples/stop/` は条件かプログラムが間違っていて、動かす前に止まる例です。

```
$ python -m logilang run logilang/examples/stop/3_nijo.logi
logilang/examples/stop/3_nijo.logi:10:8: 呼び出しの前提条件（nijo）が成り立つと証明できない（Dafny: function precondition could not be proved）
      mowo tipito(10, 0);
logilang/examples/stop/3_nijo.logi:3:20: 証明できなかった条件
      nijo patala_numa != 0
検証: 不合格。Python には変換せず、実行もしていません
```

## 使い方

| コマンド | すること |
|---|---|
| `python -m logilang verify ファイル.logi` | 検証だけ |
| `python -m logilang run ファイル.logi` | 検証し、通ったときだけ動かす |
| `python -m logilang run ファイル.logi --keep フォルダ` | 途中の Dafny と Python を残す |
| `python -m logilang dafny ファイル.logi` | 変換した Dafny を見る（Dafny がなくても動く）|
| `python -m logilang words ファイル.logi` | 名前に使った語が辞書にあるかを見る（Dafny がなくても動く）|

環境変数 `LOGI_DAFNY` で dafny の場所、`LOGI_Z3` で Z3（Dafny が使う証明器）の場所を指定できます。

## 入れ方

Python 3.11 以上と、Dafny が要ります。

**確かめた入れ方（Linux x86_64、2026-12-25）** — Dafny 4.11.0、.NET SDK 8.0.134、Z3 4.12.1、Python 3.13.18 で、例と試験が動きました。

```
sudo apt-get install dotnet-sdk-8.0
dotnet tool install --global dafny --version 4.11.0
python3 -m venv ~/z3env && ~/z3env/bin/pip install z3-solver==4.12.1.0
export PATH="$HOME/.dotnet/tools:$PATH" LOGI_Z3="$HOME/z3env/bin/z3"
```

（試したときの Dafny の置き場所は `--global` ではなく `--tool-path` で指定したフォルダです。）

**Mac（未確認。Mac では一度も動かしていません）** — Dafny の公式の案内（Dafny Project, n.d.）は、次の1行です。

```
brew install dafny
```

Homebrew の版は公式の最新版より遅れることがある、と同じ案内にあります。Apple Silicon で動くかは、案内に書かれておらず、こちらでも確かめていません。入れたあとは、次の2つで確かめられます。

```
dafny --version
python -m pytest tests/test_logilang.py     # dafny があれば、本物の Dafny を使う試験も動く
```

## 書き方

括弧と記号は Dafny に近い形のまま、キーワードと名前だけを Logi の語にします。

- 名前は、Logi の音の規則（子音 `p t k m n s l w j` + 母音）に合う語。`_` でつなげます（`lase_numa`）。辞書にない語でも書けますが、`words` で確かめられます。
- 数は `0`〜`9` の数字、注釈は `//` から行末まで。
- 型は整数と真偽値だけ。配列・文字列・小数はまだありません。
- 演算子: `+ - * / %`、`== != < <= > >=`（`0 <= i <= numa` のように続けられる）、`&& || ! ==>`。`&&` と `||` を混ぜるときは括弧が要ります。`==>` は「左が成り立つなら右も成り立つ」。
- `/` と `%` は Dafny と同じで、余りがいつも 0 以上になる割り算です（`-7 / 2` は `-4`、`-7 % 2` は `1`）。
- 変数は、宣言するときに最初の値を入れます。引数には代入できません。手順の結果は、結果の名前に代入して返します。
- `letulo;` のあとに文は書けません（決して動かないので）。
- 式の中の条件は `ipu 条件 { 値 } otepi { 値 }`。
- 手順（`mutosa`）は式の中では呼べません。関数（`lunaja`）は、条件の中でも使えます。

### キーワードの対応表

正本は [`keywords.csv`](keywords.csv) です。語を変えるときは、このファイルの `word` 列だけを直します（変換器は直しません）。例と、この表も合わせて直してください。

| Dafny | Logi | 出どころ | 辞書の意味 | 英語 | 選んだ理由・注意 |
|---|---|---|---|---|---|
| `method` | `mutosa` | 辞書 | 手順 | procedure | 上から順に実行する手順なので、そのまま使える |
| `function` | `lunaja` | 仮の語 | （関数） | function | 辞書に「関数」がない。証明の条件の中でも使える式だけの計算。手順とは別の語にする必要がある |
| `returns` | `leta` | 辞書 | 結果 | result | 手順の「結果」に名前をつける場所に置く |
| `requires` | `nijo` | 辞書 | 必要とする | need | 呼ぶ前に成り立つ必要がある条件（前提条件） |
| `ensures` | `kuawo` | 辞書 | 保証する | guarantee | 終わったときに保証する条件（結果の条件） |
| `invariant` | `aloi` | 辞書 | いつも | always | ループの条件を確かめる時点で、いつも成り立つ条件（ループ不変条件）。ループの本体の途中では、一時的に崩れてもよい |
| `decreases` | `tekupo` | 辞書 | 減る | decrease | くり返すたびに減る値。止まることの証明に使う |
| `if` | `ipu` | 辞書 | もし | if | 文法書 §7 の条件文と同じ語 |
| `else` | `otepi` | 辞書 | さもなければ/さもないと | otherwise | 条件が成り立たない側 |
| `while` | `wailu` | 辞書 | 間 | while | 条件が成り立つ間、くり返す |
| `var` | `nekulo` | 辞書 | 宣言する | declare | 変数の宣言。「変数」という名詞は辞書にない |
| `return` | `letulo` | 辞書 | 戻る | return | 手順を終えて、呼んだところへ戻る。値は渡さない（値は結果の名前に入れる） |
| `assert` | `jejo` | 辞書 | 確認する | check | その場所で成り立つことを、検証器に確認させる。実行時には何もしない |
| `print` | `mowo` | 辞書 | 見せる | show | 値を画面に見せる |
| `int` | `numa` | 辞書 | 数 | number | 辞書の意味は「数」。この版では整数だけを扱う。小数を足すときは見直しがいる |
| `bool` | `pemija` | 仮の語 | （真偽値） | boolean | 辞書に「真偽値」がない。真実（tuluta）は「真」だけを指すので使わない |
| `true` | `tulue` | 辞書 | 本当の | true | 真 |
| `false` | `lone` | 辞書 | 間違った | wrong | 偽。辞書に「偽」がない。嘘（lija）は話し手の意図を含むので使わない |
| `Main` | `puwoja` | 辞書 | プログラム | program | この名前の手順から実行を始める |

**仮の語は `lunaja` と `pemija` の2つ**です。`tools/pending_words.py` が、`tools/coin_words.py` と同じ規則で出した形です。辞書には登録していません。正式な登録は、これまでどおり Antigravity の追加と M1ko の決定を経ます。登録のときに形が変わったら、表を合わせます。

かつ・または・ではない は、記号（`&& || !`）のままにしました。辞書の `e`（と）・`o`（または）・`no` は使っていません。

## 限界（何が証明され、何が証明されないか）

- **証明されるのは、変換後の Dafny のプログラムです。** Logi から Dafny への変換が正しいことは、Dafny では証明されません。代わりに、次の3つで確かめています（間違いがないことの証明ではありません）。
  - でたらめに作ったプログラムを、変換器とは別に Python で計算した値と突き合わせる（`tests/logilang_random.py`）。条件の意味も、値の決まった60個の条件で、真なら証明でき、偽なら証明できないことを見る。
  - 変換器をわざと壊して、試験が気づくかを見る（`python tests/mutate_logilang.py`。2026-12-25 の時点で、最小版の31通りと試作の15通りのすべてに気づく。最小版では、うち12通りは本物の Dafny がないと気づかない）。
  - `dafny` コマンドで、変換結果を目で見る。
- **証明されるのは、書いた条件だけです。** 結果の条件が弱ければ、弱いことしか保証されません。条件を書かなければ、0 で割らないこと・止まることなど、Dafny がいつも調べることだけになります。
- Dafny・Z3 と、Dafny から Python への変換、Python 自体は、正しいものとして信頼しています。
- 「証明できない」は「間違い」とは限りません。正しいプログラムでも、不変条件が足りないときや時間切れのときは止まります。
- 証明を飛ばす Dafny の書き方（`assume` など）は、Logi からは書けません。

## 出典

Dafny Project. (n.d.). *Installation*. https://dafny.org/latest/Installation （2026-12-25 閲覧）
