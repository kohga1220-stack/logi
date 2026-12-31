# はじめての1本: 文章で頼み、証明つきで動かす

いちばん高い点を返すプログラムを、3つの手で作ります。書くのは、手順の中身と、守ってほしいことの文章だけです。証明のための行は書きません。
入れ方は [`logilang/README.md`](../README.md) にあります（Mac で動くかは、まだ確かめていません）。ファイルは [`examples/hajimete/`](examples/hajimete/) にあります。

## 1. 手順と文章を書く

`lase.logi`（手順の中身）

```
mutosa lase_pona(pona: semuna<numa>) leta (lase_leta: numa)
{
  lase_leta := 0;
  nekulo koto := 0;
  wailu koto < |pona| {
    ipu pona[koto] > lase_leta { lase_leta := pona[koto]; }
    koto := koto + 1;
  }
}

mutosa puwoja() {
  nekulo leta_numa := lase_pona([62, 40, 75, 59]);
  mowo leta_numa;
}
```

`lase.txt`（守ってほしいこと。Logi の文）

```
lase_pona:
|pona| pio moli lase tanute ni asumu.
pote epule i inute 0..|pona|, pona[i] no pio moli lase tanute lase_leta pulonu.
i ta pona[i] pio seme tote lase_leta alo inute 0..|pona| pulonu.
```

| 文 | 意味 |
|---|---|
| 1つ目（`asumu` = 仮定） | 点は1つ以上あるものとする |
| 2つ目（`pulonu` = 証明してほしい）| どの点も、答えより高くない |
| 3つ目（`pulonu`）| 答えと同じ点が、表の中にある |

## 2. 作らせる

```
$ python -m logilang.trial complete lase.logi lase.txt > dekita.logi
lase.txt:4:1: 足していない: i ta pona[i] pio seme tote lase_leta alo inute 0..|pona|
    間違い。動かすと破れる: pona = [-1]、lase_leta = 0
```

手順に間違いが見つかりました。0 から比べ始めているので、点が全部 0 より小さいと、表にない 0 を返します。`lase_leta := 0;` を `lase_leta := pona[0];` に直して（`lase_nue.logi`）、もう一度作らせると、`検証: 合格` と出ます。

`dekita.logi` には、足りなかった行が全部入っています（`nijo` = 前提、`kuawo` = 結果の約束、`aloi` = くり返しの途中でいつも成り立つこと）。

```
mutosa lase_pona(pona: semuna<numa>) leta (lase_leta: numa)
  nijo |pona| > 0
  kuawo epule i: 0..|pona| { pona[i] <= lase_leta }
  kuawo alo i: 0..|pona| { pona[i] == lase_leta }
{
  lase_leta := pona[0];
  nekulo koto := 0;
  wailu koto < |pona|
    aloi koto <= |pona|
    aloi alo i: 0..|pona| { pona[i] == lase_leta }
    aloi epule i: 0..koto { pona[i] <= lase_leta }
  {
    ...
```

証明されるのは「書いた文のとおりに動く」ことなので、文が言いたかったことと違えば、違うまま証明されます。そこで、できた約束を日本語でも出します。

```
日本語で読み返すと（言いたかったことと合うか、確かめてください）:
lase_pona: 受け取るもの = pona（数の表）、返すもの = lase_leta（数）
  前もって要ること: pona は空ではない。
  約束: pona の中のどの値 x についても、x は lase_leta 以下。
  約束: lase_leta は、pona の中にある。
```

あとから見るときは、`python -m logilang.trial nihongo dekita.logi` です。1つずつ［証明済み］かどうかも付きます。

## 3. 動かす

```
$ python -m logilang run dekita.logi
…
検証: 合格（Dafny program verifier finished with 3 verified, 0 errors）
75
```

## 文章が足りないとき

3つ目の文を書き忘れると、証明は通りますが、言い足りないと教えてくれます。

```
言い足りない（ゆるい）: 「lase_pona」の契約だけでは、結果が1つに決まらない。例: pona = [-1] のとき、lase_leta = -1 も lase_leta = 0 も契約を満たす
    次の文を足すと、1つに決まりそう（プログラムについて正しいことは証明できた）。いまのプログラムの動きから作った文なので、言いたいことに合うかは、人が決める:
      i ta pona[i] pio seme tote lase_leta alo inute 0..|pona| pulonu.
```

## 番号を使わない文章でもよい

「奇数だけを取り出す」手順（[`examples/prose/sutape.logi`](examples/prose/sutape.logi)）では、`sutape`（奇数）を自分で決めておくと、文の中でそのまま使えます。辞書の `sutape` は「奇妙な」で、奇数にあたる語は辞書にまだないので、この例の中だけの使い方です。

```
lunaja sutape(ila: numa): pemija { ila % 2 == 1 }
```

```
pilu_sutape:
epule numa inute sutape_nu pio sutape pulonu.              ← 結果の中の数は、すべて奇数だ
epule numa inute sutape_nu alo inute numa_nu pulonu.       ← 結果の中の数は、すべて元の表の中にある
epule sutape numa inute numa_nu alo inute sutape_nu pulonu.  ← 元の表の奇数は、すべて結果の中にある
```

`complete` は、この3文だけから、くり返しの途中の条件まで足して、検証を通します（1分から2分）。言い方の一覧は [`README.md`](README.md#書き方) にあります。

## 日本語で書いてもよい

文章の行は、決まった言い方の日本語でも書けます。はじめの「いちばん高い点」の文章は、日本語なら2行で済みます（[`examples/hajimete/nihongo.txt`](examples/hajimete/nihongo.txt)）。

```
lase_pona:
前提: pona は空ではない。
lase_leta は、pona の最大の値。
```

間違いのある `lase.logi` に使うと、同じように「間違い。動かすと破れる: pona = [-1]、lase_leta = 0」と出ます。直した `lase_nue.logi` に使うと、くり返しの条件まで足して、検証を通します。

「奇数だけを取り出す」文章は、次の3行と同じです（[`examples/prose/nihongo.txt`](examples/prose/nihongo.txt)）。

```
pilu_sutape:
sutape_nu の中の値は、すべて sutape。
sutape_nu の中のどの値も、numa_nu の中にある。
numa_nu の中の sutape な値は、すべて sutape_nu の中にある。
```

`complete` は、はじめに日本語の行を Logi の文に直し、その文も見せます。直した文だけを見るときは `python -m logilang.trial logi sutape.logi nihongo.txt` です。使える言い方は、[`README.md`](README.md#条件を日本語で書く) にあります。自由な日本語は、この書き方では読めません（短い頼みごとなら、[下の `tanomu`](#手順も書かずに頼むだけ) で読めることがあります）。読めないときは、どこが読めなかったかと、近い言い方を3つ見せます。

計算の決まりごとも、1文で頼めます。[`examples/prose/ojosa_ojosa.logi`](examples/prose/ojosa_ojosa.logi) には、リストと「逆順にする」関数だけがあり、証明は書いてありません。文章は1行です。

```
ojosa_ojosa:
ojosa(ojosa(sa)) は sa と同じ。
```

`complete` は、途中で要る別の決まりごと（「後ろに1つ足してから逆順にすると、その1つが先頭に来る」）を自分で考え、それも証明して足し、20秒ほどで検証を通します。

できたプログラムに、日本語で尋ねることもできます。`問い.txt` に `sutape_nu の中の値は、すべて numa_nu の中にあるか？` のように書き、`python -m logilang.trial ask dekita.logi 問い.txt` とすると、「はい」「いいえ」「場合による」と、証明できたかどうかを答えます。

## 知っておくこと

- 証明されるのは「文章に書いたとおりに動く」ことです。書いていないことは、約束されません。
- 1つの手順に10秒から1分ほどかかります。
- 正しいのに証明できない文もあります。そのときは「間違い」とは言わず、証明できなかったとだけ言います。

## 手順も書かずに、頼むだけ

短い頼みごとなら、手順を書かなくても作れることがあります。文と、例を1つ以上書きます（[`examples/hajimete/tanomi.txt`](examples/hajimete/tanomi.txt)）。

```
平均点(点, 合格点)
点のうち、合格点以上のものの平均を返す。
例: [90, 50, 70], 60 → 80
```

1行目の「呼び方（値, 値）」は、書かなくてもかまいません。

```
$ python -m logilang.trial tanomu tanomi.txt > dekita.logi
読み返すと: （点の中の値 x のうち、xは合格点以上であるもの）の平均（小数は切り下げ）。
前もって要ること: （点の中の値 x のうち、xは合格点以上であるもの）の個数は0と違う
名前: 点 = numa_nu_pa、合格点 = numa_to
検証: 合格。前もって要ることが成り立つ、どの入力でも、答えが1つに決まる。頼みごとに合うかは、読み返しで確かめてください（…）
```

検証が確かめるのは「途中で止まらず、答えが1つに決まる」ことまでです。頼みを正しく読めたかは、読み返しを見て確かめてください。

2通りに読めるときは、作らずに尋ねます。「2番目に大きい数」は、同じ数が2つあるときの答えが決まっていないので、こうなります。

```
2通りに読めて、答えが分かれるので、作らない。どちらが正しいかを、例として1行足してください。
  例: [1, 0, 0, 1] → 1
  例: [1, 0, 0, 1] → 0
```

読めない言い方は、まだたくさんあります。人が書いた文を使った測定では、初めて見る443件のうち、正しく作れたのは56件でした（ほとんどは「読めない」と断り、間違えたのは1件）。短く、「何の、どれを、どうする」が1文に入っていると読めやすくなります。
「推測」と出たときは、読めない部分があったということです。推測は間違いも多いので、読み返しを必ず見てください。使える値は、整数・文字・真偽と、それらのリストです。小数はまだ使えません。
