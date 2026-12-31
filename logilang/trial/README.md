# 試作: 条件を文で書く形と、文に付ける確かさの印

ここには2つの試作があります。1つ目は「条件を Logi の文で書く形」（すぐ下）、2つ目は「[証明の結果に応じた印を、Logi の文に付ける](#証明の結果に応じた印をlogi-の文に付ける)」です。

最小版（[`logilang/`](../README.md)）を土台に、Logi らしい強みが出る書き方を試して比べました。確かさの印と契約の点検もここで試し、よかったので最小版に移しました（使い方は最小版の README）。Logi 本体の文法（`docs/grammar.md`）と辞書は変えていません。経過と捨てた案は [`LOG.md`](LOG.md) にあります。

## 結論

**条件は記号の式のまま書き、確かさの印と契約の点検を足す形を採りました。** 条件を Logi の文で書く形は、書くための形としてはすすめません。式から文を機械で作れるので、読み上げ用に残す価値はあります。

| 比べたこと（例題15本、条件59個） | 式で書く（最小版） | 文で書く |
|---|---|---|
| 正しい8本が証明され、間違えた7本が止まる | ○ | ○（15本とも同じ判定） |
| 条件の長さ（字句の数） | 403 | 680（1.69倍） |
| 条件の長さ（文字の数、空白を除く） | 1,680 | 2,988（1.78倍） |
| 例題の条件を書けるか | 59 / 59 | 59 / 59 |
| でたらめに作った条件3,000個を書けるか | 3,000 | 844（28%） |
| 文で書いて初めて見つかった間違い | — | なし |

- 文にすると長くなり、見つかる間違いは増えませんでした。`>=` は `no pio moli sumole tanute`（〜より小さくない）の5語になります。「以上」「以下」を1語ずつ足した場合を計算すると、680 は 612（1.52倍）になる見込みです（足してはいません）。
- 比べたのは、配列を足す前の版です。配列の例題は、比べる対象から外しています。配列の条件（`epule`・`alo` など）の言い方は、2つ目の試作で足しました。下の 3,000 個も、配列を足す前の `tests/logilang_random.py` で数えたので、いまの版で数えると違う数になります。
- でたらめな条件は、`tests/logilang_random.py` の `assertions`（種 0〜99、30個ずつ）で作りました。書けない理由は、計算の中に条件や `ipu` がある 1,254、節のまとまりを否定する言い方がない 413、`tulue` などの値がそのまま条件になる 376、括弧がない 113 です。
- 計算は Logi の語では言えないので、`2 * ano_leta` のように記号が残ります。括弧もないので、書けない条件があります。
- 印と点検は、式で書いても文で書いても同じように使えます。文にしなくても強みは出ます。

## 書き方

コロンのあとに文を書き、`.` で終えます。使う語は、どれも辞書にあります。

```
kuawo: ipu ila % 4 pio seme tote ni e ila % 100 no pio seme tote ni o ila % 400 pio seme tote ni, leta_ekate_ila pio tulue.
```

| 言い方 | 意味 |
|---|---|
| `A pio moli sumole tanute B` / `A pio moli lase tanute B` | A < B / A > B |
| `A no pio moli sumole tanute B` / `A no pio moli lase tanute B` | A >= B / A <= B |
| `A pio seme tote B` / `A no pio seme tote B` | A == B / A != B |
| `A pio tulue` / `A pio lone` | A が真 / 偽 |
| `… e …`、`… o …`、`ipu …, …` | かつ、または、もし〜なら |
| `pote epule i inute 0..5, …` | 0..5 の中のすべての i について、… |
| `i ta … alo inute 0..5` | …である i が、0..5 の中にある |

番号（`i` など）を使わない言い方も、読めます。配列の中身や、自分で作った型の値について、ふだんの言い方に近い形で書けます。

| 言い方 | 意味 |
|---|---|
| `x alo inute sa` / `x no alo inute sa` | x は、sa の中にある / ない |
| `epule numa inute sa alo inute su` | sa の中のすべての数は、su の中にある |
| `epule numa inute sa pio tipe` | sa の中の数は、すべて違う |
| `epule numa inute sa pio moli lase tanute ni e alo inute su` | sa の中のすべての数は、0 より大きく、su の中にある |
| `x pio moli lase tanute epule numa inute sa` | x は、sa の中のすべての数より大きい |
| `sa pio eme` / `sa no pio eme` | sa は空だ / 空でない |
| `epule lula numa inute sa alo inute su` | sa の中の、`lula` な数はすべて、su の中にある |
| `x pio lula` | x は `lula` だ |
| `leta_ila pio tulue, ipu e onuli ipu …` | leta_ila が真なのは、…のとき、そのときだけ |

`epule lula …` と `x pio lula` の `lula` は、自分で作った条件（引数が1つで、結果が真偽の関数）の名前です。`lunaja lula(ila: numa): pemija { ila % 2 == 1 }` と決めれば、「奇数」のように使えます。「すべてより大きい」を打ち消した文は、2通りに取れるので読みません。

`python -m logilang.trial.compare` は、式で書いた条件から文を作って比べます。文で書いたファイルは、`python -m logilang.trial run ファイル.logi` のように、最小版と同じコマンドで使えます。例は `examples/sentences/` にあります。

## 一通りに読めるか

作れる木をすべて作って数えました（`python -m logilang.trial.ambiguity`）。

- 例題の条件からできた文は、重なりを除いて40文です。`e` と `o` のどちらを先に結ぶかを決めないと、**3文が二通り以上**に読めました（最大5通り）。`e` を先に結び、`ipu` を文の全体にかけると決めると、すべて一通りになります。
- 話し言葉の側では、例文19（`mi sio mana ta li pasu kipo apa tote mi`）が3通りに読めました。関係節は文の終わりまで続くと決め、途中で終える印を1語足すと、一通りになります。**文法書のうち、ここで要る部分だけを表にして数えたもの**で、Logi の文法の全体は調べていません。
- いまの例文集（v0.32、190文）で数え直すと、`e` と `o` が両方出る文は0、関係節の文は2（18・19）です。`kani no` は2文（50「走れない」、87「食べなくてもいい」）で、別の意味に同じ形を使っています。分けるなら、直すのは例文50の1文です。

## 条件を、日本語で読み返す

`python -m logilang.trial nihongo ファイル.logi` は、契約を日本語で読み返し、証明の結果も付けます。

```
$ python -m logilang.trial nihongo logilang/examples/ok/9_apano.logi
apano: 受け取るもの = ole_semuna（数の表）、返すもの = nue_semuna（数の表）
  約束: nue_semuna は、小さい順に並んでいる（同じ値が続いてもよい）。［証明済み］
  約束: nue_semuna と ole_semuna は、順番を見なければ、中身が同じ。［証明済み］
```

- 式の形から、決まった言い方で組み立てます。翻訳機も、AI も使いません。計算の式と、番号を使うところは、式のまま残ります。
- 名前に使われている辞書の語（`satuso` = 探す、など）の意味も、終わりに並べます。
- いちばん困るのは、意味の違う条件が同じ日本語になることです。形の違う958個の条件を日本語にし、同じ日本語になったものは、どの小さな値でも真偽が同じことを確かめています（`tests/test_logilang_nihongo.py`）。

## 条件を、日本語で書く

`complete` に渡す文章の行は、日本語でも書けます。大きな言語モデルは使わず、決まった言い方だけを規則で読みます（[`kikitoru.py`](kikitoru.py)）。読めない文は、当て推量をせずに断ります。

| 言い方 | 例 |
|---|---|
| 大きさを比べる | `ila は 0 より大きい。` `ila は 0 以上で、sa の長さより小さい。` `ila は 0 か 1。` `ila は 0 ではない。` `ila は 偶数。` `po[0] は sa[0] の 2 倍。` |
| 中にある・ない | `ila は sa の中にある。` `ila は sa の中にあり、su の中にない。` |
| 表のすべての値 | `sa の中の値は、すべて 0 より大きい。` `sa の中のどの値も、su の中にある。` `ila は、sa の中のどの値よりも大きい。` `ila は、sa の最大の値。` |
| 表のようす | `sa は空。` `sa は小さい順に並んでいる。` `sa の値は、すべて違う。`（`sa に重複はない。`） `sa と su は、中身が同じ。` `sa の最初の値は 0。` `po の長さは sa の長さと同じ。` `po は、sa を逆順にしたもの。` |
| 自分で作った条件（`lula`） | `ila は lula。` `sa の中の lula な値は、すべて su の中にある。` |
| つなぐ | `A、かつ、B。` `A、または、B。` `もし A なら、B。` `A のとき、B。` `leta が真なのは、A のときだけ。` |
| 番号や値に名前を付ける | `0 以上 sa の長さ未満のどの番号 i についても、po[i] は sa[i] * 2 と同じ。` `sa の中のある値 x について、x は ila より大きい。` |
| 前提 | `前もって要ること: sa は空ではない。` （`asumu` になる。何も付けなければ `pulonu`） |

- まとまりは `「 」` で示せます。`かつ` は `または` より先に結び、`なら` がいちばん後です。
- 読めないときは、どこが読めなかったかと、近い言い方を3つ見せます。
- `sa の中の値は 0 より大きい。` は断ります。「すべて」なのか「どれか」なのか、書いていないからです。
- 読み返しの958個の日本語は、全部そのまま読め、もう一度読み返すと同じ日本語になります。読み返しにない言い方は、たくさんの小さな値で、意図した条件と真偽が同じことを確かめています（`tests/test_logilang_kikitoru.py`）。
- 人が書いた頼みごと38件（英語の教科書の問題）を、Claude がこの言い方で書くと、日本語の文だけから、37件が証明まで通りました（[記録](LOG.md)の26巡目）。
- **人が自由に書いた日本語でどれだけ通じるかは、測っていません。** 言い方を選んだのは作り手です。

**日本語で尋ねることもできます**（`ask`。くわしくは[下](#かと尋ねるとlogi-で答える)）。

```
$ cat 問い.txt
satuso:
前提: pona_semuna は小さい順に並んでいる。
posipa は pona_semuna の長さより大きいか？

$ python -m logilang.trial ask logilang/examples/ok/10_satuso.logi 問い.txt
posipa は pona_semuna の長さより大きいか？
posipa pio moli lase tanute |pona_semuna| ka?
  no, posipa no pio moli lase tanute |pona_semuna| pulonu.
  pikosu pote epule i inute 0..|pona_semuna|, … asumu.
  → いいえ。posipa は pona_semuna の長さ以下。［証明済み］
     なぜなら: pona_semuna は、小さい順に並んでいる（同じ値が続いてもよい）。［仮定］
```

決まった形の英語でプログラムの仕様や説明を書く研究は、前からあります（Kuhn & Bergel, 2014; Gordon & Matskevich, 2023）。日本語で同じことをしたものがあるかは、調べきれていません。

## 自由な日本語で頼む

`python -m logilang.trial tanomu 頼み.txt` は、頼みの文と例から、Logi のプログラムを作ります（使い方は [`HAJIMETE.md`](HAJIMETE.md#手順も書かずに頼むだけ)）。上の「決まった言い方」と違い、読めるとは限りません。

1. 文の読み方の候補を全部作ります。候補は「リストの中の正の数」「その合計」のような、値を言う式です。
2. 例に合わない候補を捨てます。
3. 残った候補で答えが分かれる入力を探します。見つかれば、作らずに、その入力を見せて尋ねます。
4. 残った1つを Logi のプログラムにし、日本語で読み返し、どの入力でも答えが決まることを証明します。

文の並べ方が読めないときは、出てくる語だけを部品にして、例に合う小さい式を探します。並べ方を見ずに部品から組み立てる考え方は、Pasupat と Liang（2015）の floating parser から借りました。これは推測なので、いつも「推測」と出ます。

人が書いた頼みの文で測りました。直す組は、文を読みながら規則を足した組です。最後の組は、規則を止めてから1度だけ使いました。

| 題材（最後の組） | 件数 | 正しく作れた | 間違えた | 推測して合った | 推測して間違えた | 読めないと断った |
|---|---|---|---|---|---|---|
| JHumanEval（人が直した訳文） | 56 | 1 | 0 | 1 | 2 | 52 |
| mbpp-ja（機械の訳文） | 387 | 55 | 1 | 6 | 2 | 323 |

- 正しく作れたのは、443件のうち56件（13%）です。直す組では471件のうち191件（41%）だったので、規則の多くは、見た文に合わせただけでした。
- 「作れた」と言った57件のうち、56件は正しい答えでした。読めない文は、ほとんどの場合、間違えずに断っています。
- 推測は、11件のうち7件しか合っていません。読み返しを見ずに使わないでください。
- 自由な文を広く読む役は、文章を読む AI のほうが向いています。この道具は、短い頼みを AI なしで読むことと、作ったものが何をするかを日本語で確かめることに使えます。

## 証明の結果に応じた印を、Logi の文に付ける

話す言葉の印は、ふつう**話し手の申告**です。言っただけで付きます。ここでは、文末に `pulonu`（証明済み）と書いても信じず、文を1つずつ検証器に尋ねて、証明できたときだけ認めます。

```
$ cat 文章.txt
satuso:
apano(pona_semuna) pio tulue asumu.
ipu posipa pio moli lase tanute ni, pona_semuna[0] pio moli sumole tanute talosa_numa pulonu.
ipu posipa pio moli sumole tanute |pona_semuna|, pona_semuna[posipa] pio seme tote talosa_numa pulonu.
iliu puwoja pio pasute pulonu.

$ python -m logilang.trial tell logilang/examples/ok/10_satuso.logi 文章.txt
```

| 文 | 認められる印 | 理由（道具が出すもの）|
|---|---|---|
| 点は順に並んでいる | `asumu` | 書き手が仮定した |
| 場所が0より後ろなら、最初の点は目当ての数より小さい | `pulonu` | 証明できた。**プログラムのどこにも、この文は書かれていない**。契約から導かれた |
| 場所が配列の中なら、その点は目当ての数と同じ | `unusu` | 間違い。プログラムを動かして、同じでない例を具体的な値で示す |
| このプログラムは速い | `unusu` | プログラムの条件として読めない |

使い方は4つです。

- `python -m logilang.trial say ファイル.logi`: 契約を文にして読み上げ、証明の結果の印を付ける。書くのは式のままでよい。例題13本の契約の条件37個は、すべて文になる。1個（真偽の値が、比較の結果と同じ、という条件）は、「本当なら〜」「間違いなら〜」の2文に分ける。
- `python -m logilang.trial complete ファイル.logi 文章.txt`: 契約のないプログラムと文章から、契約と証明の行が入ったプログラムを書き出す（下の「文章から、契約に足りない行を見つける」）。
- `python -m logilang.trial ask ファイル.logi 問い.txt`: 「〜か？」（`… ka?`）に、証明の結果の印を付けて Logi で答える（下の「『〜か？』と尋ねると」）。
- `python -m logilang.trial tell ファイル.logi 文章.txt`: 人が書いた文章の印を確かめる。`--write` で、認められる印に直す。

### 印の決まり

文章は、`手順の名前:` の行で始まる段落に分けます。`pulonu` の意味は、「**この段落で仮定（`asumu`）と言ったことが成り立つときに手順を呼べば、必ず成り立つ**、と証明できた」です。

1. プログラムの条件として、ただ1通りに読めない文は、証明済みにならない。
2. 手順の前提条件を、段落の中で言っていなければ、証明済みにならない（足りない前提を示す）。**隠れた仮定があるまま「証明済み」と言えない**、ということです。
3. 段落の仮定が矛盾していれば、証明済みにならない（矛盾からは何でも証明できるので）。
4. 使えるのは、証明できた結果の条件だけ。プログラムの中の仮定に頼る条件を使ったら `asumu` になる。
5. 代名詞（`li` など）は、同じ名前の値があっても、プログラムの話とは読まない。
6. 手順が何をしても成り立つ文（`leta_numa pio seme tote leta_numa` など）は、証明済みになるが、「何も言っていない」と注意を出す。

印のない文は、これまでどおりの Logi の文です。`unusu` と `asumu` は、控えめに言う印なので、いつ付けてもかまいません。

### 嘘にならないか

| 試したこと | 数 | 「証明済み」なのに、動かすと破れた |
|---|---|---|
| 例題の契約の文を1か所ずつ変えて、全部に `pulonu` と書いた | 324文（認めたのは111） | 0 |
| プログラムのほうを壊して、もとの契約の文に `pulonu` と書いた | 81文（認めたのは9） | 0 |
| 例文集の、プログラムと関係のない文に `pulonu` と書いた | 160文（認めたのは0） | — |

1行目で認めなかった213文のうち、195文には具体的な反例が出ました（`python tests/fuzz_speech.py`）。試した範囲の結果で、嘘が起きないことの証明ではありません。

### 文章から、契約に足りない行を見つける

契約から証明できない文について、`tell` は次のどれかを言います。

| 言うこと | 確かめ方 |
|---|---|
| 間違い。動かすと破れる: `pona_semuna = [0]、…` | 小さな値でプログラムを動かして、破れる例を見つけた。前提条件を足せば正しくなるときは、その行も示す |
| 契約に書いていないだけ。次の1行を足すと、検証を通る: `kuawo …` | その行を足したプログラムを、Dafny で実際に検証した |
| 手順そのものが破れる。先にプログラムを直す | 文より先に、もとの契約か不変条件が破れた |
| 契約に足しても証明は通らない | どちらでもない。正しいかどうか分からない |

```
$ python -m logilang.trial tell logilang/trial/examples/prose/koto_pona.logi logilang/trial/examples/prose/koto_pona.txt
…:4:1: unusu |pona_pemija| pio seme tote |pona_semuna|
    契約に書いていないだけ。「koto_pona」の結果の条件の最後に次の1行を足すと、検証を通る: kuawo |pona_pemija| == |pona_semuna|
…:5:1: unusu leta_numa pio moli lase tanute ni
    間違い。動かすと破れる: pona_semuna = []、totale_numa = 0、leta_numa = 0、pona_pemija = []
```

これで、**契約を書かずに、文章から始められます**。プログラムと「結果は〜だ」という文を書けば、正しい文は証明つきの契約の行になり、間違った文には反例が出ます。文を式に直すのは、決まった文法で、読み方が1通りの文だけです。推測はしません。

確かめたこと（`python tests/restore_contracts.py 0 1`、`python tests/fuzz_speech.py text`）:

- 例題13本から結果の条件を1つずつ消し、その文だけを言った。文にできない1つを除く28個のうち、2個は残りの契約から証明でき、26個には足す行を示した。その行を足すと、26個とも本当に検証を通った。
- 結果の条件を**全部**消し、全部を文で言った。28個すべてに、足す行を示した。
- 文を1語ずつ変えた321個のうち、動かすと破れるのは203個。その203個だけを「間違い」と言った（言いすぎも、見逃しも0）。

**くり返しの不変条件がなくても**、足りない不変条件を道具が探し、契約の行と一緒に示します（`python -m logilang loops` と同じしくみ。1つの手順に数十秒かかります）。結果の条件も不変条件も全部消し、結果の条件を文で言うだけにして試しました（`python tests/drop_invariants.py prose 0 4`）。

- 例題と `tests/loops/` の、くり返しのある手順36個のうち、**32個は、手順の中身と文章だけから証明まで通った**。二分探索（文3つと仮定1つ）も、挿入ソート（文2つ）もその中にある。
- 残る4個は、不変条件を見つけられない（選択ソートなど。どこまで通じるかは `logilang/README.md`）。
- この数は、候補の作り方を直しながら測ったので、高めに出ている。直す前に、初めて見るプログラムで通ったのは、あとから書いた26個のうち17個だった。

たとえば、2倍にした配列を作る手順（`tests/loops/nipai.logi`）は、契約と証明の行をすべて消しても、「`|nue|` は `|sa|` と同じだ」「すべての `i` について、`nue[i]` は `2 * sa[i]` と同じだ」の2文だけで、証明つきになります。

**プログラム全体を書き出す**こともできます。文章の仮定（`asumu`）は `nijo` に、正しい文は `kuawo` に、くり返しに要る条件は `aloi` になります。間違った文は入れず、反例を言います。書き出す前に、全体をもう一度検証します。

```
$ python -m logilang.trial complete 中身.logi 文章.txt > できた.logi
文章.txt:6:1: 足していない: posipa pio moli sumole tanute |pona_semuna|
    間違い。動かすと破れる: pona_semuna = []、talosa_numa = 0、posipa = 0
検証: 合格（Dafny program verifier finished with 4 verified, 0 errors）
```

まとまった例が `logilang/trial/examples/prose/` にあります。1クラスの点の合計・いちばん高い点・全員が合格点以上かを求める3つの手順（`pona_ano.logi`、契約なし）と、8つの文（`pona_ano.txt`、1つはわざと間違い）から、18行の契約・不変条件・手がかりが足されました（`pona_ano_leta.logi`）。1分ほどかかり、動かすと `236 75 2 tulue` と出ます。

同じ36個で、前提条件・結果の条件・不変条件を全部消し、文章だけから作り直すと、できたプログラムの全体が検証を通ったのは33個でした（`python tests/drop_invariants.py complete 0 4`）。

部品ごとの成績は甘く見えるので、ふつうの題材を文章つきで新しく書いて、直す前の成績も残しています（[`tests/prose/`](../../tests/prose/)、`python tests/prose_programs.py 0 4`）。

| 新しく書いた題材 | 初めて試したとき、全部の文が通った数 | いま |
|---|---|---|
| 1回目の7個 | 3 | 7 |
| 2回目の8個 | 3 | 8 |
| 3回目の8個 | 6 | 8 |
| 4回目の8個 | 8 | 8 |
| 5回目の8個（公約数、両端からの入れかえ、いちばん高い点の人数など、形を変えた） | 4 | 8 |
| 6回目の8個（階乗、各けたの合計、買い物の合計、両端からの逆順など。関数を使うものを増やした） | 6 | 8 |
| 7回目の8個（中央の値、3段の成績、順位、平均からのずれなど、点の集計） | 6 | 8 |
| 8回目の6個（手順が2つ以上つながるもの、選択ソートなど、少し長めのもの） | 5 | 6 |

**ほかの人が書いた題材でも測りました**（2026-12-26）。上の題材は、道具と同じ作り手が書いたので、成績が甘く出ます。そこで、公開されている Dafny のプログラムの集まり DafnyBench（Loughridge ら, 2024）の782件から、この言語で書ける347件を機械で直し、2組に分けました。一方を見て道具を直し、もう一方は最後まで開かず、1度だけ測りました。

| 開かずに取り分けた170件で、通った数 | 直す前の道具 | 直したあと |
|---|---|---|
| 証明の手がかりを消して、Dafny だけ | — | 39（23%） |
| 手がかりを道具が探す | 125（74%） | **143（84%）** |
| 条件も消して、文章から作り直す | 118（69%） | **141（83%）** |
| 元の人が書いた手がかりつき（目安） | — | 160（94%） |

「通った」は、元の条件を1つも変えずに、全体が検証を通ったものだけです。10分で時間切れにしました。気をつけることが3つあります。

- このときは、782件のうち292件を、文字列・クラス・小数など、この言語にない書き方があるので除きました。「世の中のプログラムの8割が通る」という意味ではありません。
- 文章は、条件の式から機械で作りました。人が書いた文章で同じように通るかは、確かめていません。
- 元のプログラムのライセンスがまちまちなので、プログラムはこのリポジトリに入れていません。入れたのは、直す道具と、番号ごとの結果（[`tests/outside_results.csv`](../../tests/outside_results.csv)）だけです。

規則、除いた数と理由、悪くなったもの、通らなかったものは [`LOG.md`](LOG.md) の21巡目にあります。

**除いた292件のうち、107件を書けるようにしました**（2026-12-27）。文字・分数・配列の配列・どの型でもよい手順・途中で抜けるくり返しを足したためです。50件を見て直し、57件は最後まで開かずに、1度だけ測りました。

| 開かずに取り分けた57件で、通った数 | 直す前の道具 | 直したあと |
|---|---|---|
| 証明の手がかりを消して、Dafny だけ | — | 12（21%） |
| 手がかりを道具が探す | 44（77%） | **47（82%）** |
| 条件も消して、文章から作り直す | 44（77%） | **47（82%）** |
| 元の人が書いた手がかりつき（目安） | — | 53（93%） |

- 残りの185件は、いまも書けません。多いのは、中身が書きかわるクラスと集合です。自分で作る型は、24巡目に書けるようにしました。
- 直した効果は、開かない組では小さめです。新しく書けるようになった題材の多くが、直す前の道具でも通るものだったためです。
- 題材の選び方が違うので、上の170件の割合と並べて、よくなった・悪くなったとは言えません。

くわしくは [`LOG.md`](LOG.md) の22巡目にあります。

**関数の性質も探します。** 「いちばん高い点を取った人の数」のような題材では、「表に無い数は、数えると0個」という性質が要ります。これは関数の定義をたどる帰納法でしか出てこないので、くり返しの条件をいくら探しても通りません。文が証明できずに残ったときだけ、関数（`lunaja`）の結果の条件の候補を決まった形で作り、小さい値で試し、Dafny が証明できたものを足します。要らなかったものは消します。

```
lunaja totala(i: numa): numa nijo i >= 0
  kuawo 2 * totala(i) == i * i + i        ← 道具が見つけて足した行
```

試して予想し、帰納法で証明して、ほかの証明に使うやり方は、HipSpec（Claessen ら, 2013）に先例があります。あちらは関数どうしの等式を広く探します。ここでは、題材に出てきた形（数え上げ、合計、1つの数の2次式）だけです。

**足りない補題も、自分で考えます。** 自分で作った型（リストや自然数など）の性質は、別の性質を先に証明しておかないと通らないことがよくあります。`complete` は、証明できなかった補題について、足りない補題を考え、証明の中身と一緒に足します。

```
mutosa kisa_ojosa(a: nato, sa: saluna)          「逆順にしても、a の個数は同じ」
  kuawo koto(a, sa) == koto(a, ojosa(sa))
{                                               ← 中身は空のまま渡す
}
```

足す補題は「後ろに1つ足した表の個数は、前に1つ足した表の個数と同じ」です。案は、①行きづまったところの式と、②小さい式を順に作って、小さい値で計算した結果がいつも同じものから出します。見込みを確かめるのは速い書きかえの道具（[`rewrite.py`](../rewrite.py)）ですが、**使う補題は、1つずつ Dafny が証明したものだけです**。

どれくらい見つかるかを、帰納法の証明のためにほかの人が集めた問題集 TIP（Claessen et al., 2015）で測りました。1問に、関数の定義と「どのリストでも成り立つ」という文が1つだけあり、手がかりはありません（1問10分まで。[`tests/tip_results.csv`](../../tests/tip_results.csv)）。

| | 直すときに見た72問 | 最後に1度だけ測った79問 |
|---|---|---|
| Dafny だけ（中身が空のまま） | 35 | 37 |
| 道具が補題を探す | 68 | **75** |

- 最後の79問で通らなかったのは4問です（時間切れ3、見つからない1）。Dafny だけで通ったのに、道具を使うと通らなくなった問題は、ありません。
- 問題の行は1行も変えていません。仮定も足していません。
- 考え方は、どちらも前からあるもの（Ireland & Bundy, 1996; Claessen et al., 2013 など）で、この問題集は、その考え方を試すために作られたり、集められたりしたものです。新しい方法ではありません。ほかの道具の成績とは、条件が違うので比べていません。

仮定の文が読めないときは、「使っていない仮定」としてその文を示し、その手順の「間違い」は仮定なしで調べた結果だと言います。

ほかの手順を呼ぶ手順は、呼ばれる側の契約ができてから、もう一度調べます。いちばん高い点と低い点の差を求める例（[`examples/prose/pona_tawa.txt`](examples/prose/pona_tawa.txt)）では、2つの手順の文から2つの契約ができ、それを使って差の文が証明できます。呼ばれる側の文が足りないときは、どの手順の、どんな場合かを言います。

```
呼んだ手順「lase_pona」について、文が足りないのかもしれない: pona = [0, 1] のとき、lase_leta = 0 でもよいことになっている
```

文章が言っていないことも、終わりに教えます。いちばん高い点とその場所を返す手順で、場所についての文を書き忘れると、次のように返します。

```
言い足りない（ゆるい）: 「lase_pona」の契約だけでは、結果が1つに決まらない。例: pona_semuna = [-1] のとき、lase_leta = -1, posipa = -1 も lase_leta = -1, posipa = 0 も契約を満たす
    次の文を足すと、1つに決まりそう（プログラムについて正しいことは証明できた）。いまのプログラムの動きから作った文なので、言いたいことに合うかは、人が決める:
      ni no pio moli lase tanute posipa pulonu.
      posipa pio moli sumole tanute |pona_semuna| pulonu.
      pona_semuna[posipa] pio seme tote lase_leta pulonu.
      pote epule i inute 0..posipa, pona_semuna[i] pio moli sumole tanute lase_leta pulonu.
```

最後の文は「それより前には、同じ高さの点がない」、つまり「最初の場所を返す」です。書き手が決めていなかったことを、プログラムのほうが決めていたと分かります。

**証明のための行は、1つも書きません**。配列を切り出して関数に渡すときに要る手がかり（`jejo sa[..koto + 1][..koto] == sa[..koto];` など）も、道具が見つけて足します。例題と `tests/loops/` で手がかりを書いていた5本では、消しても5本とも見つかりました。くり返しが止まることの証明に要る減る値（`tekupo`）も同じで、Dafny が自分で思いつかない最大公約数の例では `tekupo lemeno_numa + leta_numa` を見つけます。

できないこと: 文にしなかったことは、足りないとは言いません。何を保証したいかを決めるのは、人です。

### 「〜か？」と尋ねると、Logi で答える

`ask` は、プログラムについての疑問文（`… ka?`）に、Logi の文で答えます。答えの文にも印が付き、`pulonu`（証明済み）は、答える側の道具が検証器に尋ねて、証明できたときだけ付きます。

```
$ cat 問い.txt
satuso:
apano(pona_semuna) pio tulue asumu.
|pona_semuna| pio moli lase tanute ni asumu.
posipa pio moli lase tanute |pona_semuna| ka?
ipu posipa pio moli lase tanute ni, pona_semuna[0] pio moli sumole tanute talosa_numa ka?
posipa pio seme tote ni ka?
iliu puwoja pio pasute ka?

$ python -m logilang.trial ask logilang/examples/ok/10_satuso.logi 問い.txt
```

| 問い | 答え方 | 答え |
|---|---|---|
| 場所は、列の長さより大きいか | いつも成り立たない | `no, posipa no pio moli lase tanute \|pona_semuna\| pulonu.` |
| 場所が0より後ろなら、最初の点は目当ての数より小さいか | いつも成り立つ | `jesu, ipu posipa … pulonu.` |
| 場所は0か | 場合による | `ipu 値, posipa pio seme tote ni …` と、反対の例を1つずつ |
| このプログラムは速いか | 分からない | `mi no mo unusu.` |

- 証明できた答えには、`pikosu`（なぜなら）で、**段落の仮定のうち、その証明に本当に要るものだけ**を付けます。1つずつ外して証明し直し、通らなくなるものだけを残します。上の例では「点が順に並んでいる」だけが残り、「列は空でない」は「この答えに要らない仮定」と出ます。
- 「場合による」の2つの例は、プログラムを動かして見つけたものです。例の値を入れた文も検証器に尋ね、証明できたものだけが `pulonu` になります。
- 前提を言っていないとき、プログラムそのものが間違っているときは、「はい」とも「いいえ」とも言わず、足りないものを言います。

決まった英語で書いた文章に、決まった英語の問いで尋ね、証明して答える道具には、先例があります。Attempto Controlled English の証明器 RACE は、答えの理由も同じ英語で示します（Fuchs, 2012）。言語モデルがコードについて出した答えを、形式的な証明で確かめる研究もあります（Sistla et al., 2025）。ここで違うのは、答えの根拠がプログラムの動きの証明であることと、確かさが、答えの文の中の語（`pulonu` など）で言われることです。調べたのは一部で、「初めて」とは言えません。

### 得るものはあるか

**あります。ただし、広く話すための印にはなりません。**

- 得たもの: 契約に書かれていない言い方でも、契約から導けるかを確かめられる。言い足りない前提と、言いすぎを、具体的な例つきで指摘できる。プログラムの説明文が、プログラムとずれたら分かる。
- 届かないもの: 証明できるのは、手順の引数と結果についての文だけ。「私はリンゴを食べた」に付けられるのは `unusu` か `asumu` だけで、これは話し手の申告と変わらない。速さ・使いやすさ・意図についても言えない。
- 文は長く、計算は記号のまま残る。読みやすいかは、人で確かめていない。

### 先例との違い

新しいと言えるかは、控えめに見ています。部品にも、**「文に、証明の結果で決まる印を付ける」という中心の考えにも、先例があります**（2026-12-26 に調べ直して、下の表に3つ足しました）。

| 先例 | あちらがすること | ここと同じ点 | ここと違う点 |
|---|---|---|---|
| Thermite（Corvidae Coding Projects, n.d.） | 条件ごとに、どの強さで確かめたかを L0〜L4 で記録する | 条件ごとの確かさ | 印が付くのはプログラムの条件で、文章ではない |
| Dafny の `--warn-contradictory-assumptions`（Tomb, 2023） | 矛盾した仮定で通った証明を警告する | 中身のない証明を見つける | ここでは「来ない場所か」を条件ごとに尋ねる |
| MutDafny（Amaral et al., 2025） | プログラムを壊しても通る、弱い仕様を探す | 弱い契約を見つける | ここの点検は、違う結果が2つある例を総当たりで探す |
| DafnyCert（Silva et al., n.d.） | 結果が1つに決まることを Dafny で証明し、`assert false` で空の証明を除く | **契約の点検の考え方が、ほぼ同じ** | あちらは、証明の手がかりを足してまで決着をつける。ここは「不明」で止まる |
| 形式的な自然言語の仕様（Gordon & Matskevich, 2023） | 英語の一部で書いた仕様を、Lean の命題に変え、読み方の証拠も残す | 決まった文法の文を、命題として読む | 証明の結果を、文の印にはしない |
| claimcheck（Amster et al., n.d.） | 形式的な仕様を、言語モデルが英語に戻し、もとの要求と比べる | 仕様を文に戻す | あちらは意味のずれを調べる。印は付けない |
| 証拠性の印をもつ人工言語 Lojban（The Logical Language Group, n.d.） | `ja'o`（結論する）、`ru'a`（仮定する）などを文に付ける | 確かさの出どころを、文の印にする | あちらは話し手の申告で、確かめる仕組みはない |
| Elfe（Doré & Broda, 2018） | 決まった英語で書いた数学の証明を、証明器で確かめ、**1行ずつ、通れば緑、通らなければ赤で示す** | **文ごとの印を、証明の結果で決める** | 対象は数学の証明で、プログラムの動きではない。印は画面の色で、文の中の語ではない |
| Isabelle/Naproche（De Lon et al., 2021; Wenzel, 2019） | ふつうの数学の文章に近い言葉を読み、証明器で確かめ、結果の知らせを文章に付けて見せる | 話す言葉に近い文と、証明の結果をつなぐ | 同上 |
| 確かめられるソースコードの説明文（Kuhn & Bergel, 2014） | 決まった英語で書いたプログラムの説明文を、コードと矛盾しないか確かめる | プログラムについての文を、機械で確かめる | 確かめるのはクラスの関係などの作りで、動かした結果ではない |

**言えること**（先例との比べから）:

- 手順の引数と結果についての Logi の文に、プログラムの証明の結果で決まる印が付く。書き手が `pulonu`（証明済み）と書いても、証明できなければ誤りになる。
- その印は、画面の色ではなく、文の中に書いて声に出せる語である。Lojban の証拠の印は語だが、話し手の申告で、確かめない。Elfe の印は証明で決まるが、語ではない。この2つを合わせたものは、調べた範囲では見つからなかった。

**言えないこと**:

- 「文と証明の結果を印でつなぐ考えは、ここが初めて」とは言えない。Elfe が、数学の証明の文について先にしている。
- 「同じものはない」とも言えない。Web 検索と、上の資料の要約・本文の一部を見ただけで、網羅的には調べていない。
- 印が語であることに、色や別の欄より良い点があるかは、確かめていない。人に読んでもらう試験がいる。
- 広く話すための印にはならない（上の「得るものはあるか」）。

**文章から契約を作ること**は、いま盛んに研究されています。Lahiri（2026）は、ふつうの言葉で書いた意図を、検査できる仕様に直すことを大きな課題とし、直した仕様が正しいかを確かめる基準が使い手のほかにないこと、ふつうの言葉があいまいなことを、難しさに挙げています。Li と Song（2026）は、文章のままの仕様を言語モデルに確かめさせ、それだけでは健全な検証器にならないと書いています。この試作は、あいまいさを推測で解かず、1通りに読める文だけを受け付けて、確かめるのは証明器と実行に任せる点が違います。そのかわり、言えることは狭くなります。

## 限界

- [最小版の限界](../README.md#限界何が証明され何が証明されないか)は、すべてここにも当てはまります。
- 確かめたのは、例題も外の題材も、1つの手順が数十行までの小さなプログラムです。大きなプログラムでどうなるかは分かりません。
- 式と文のどちらが読みやすいかは、人で確かめていません。比べたのは、長さ・書ける範囲・判定です。

## 出典

Lahiri, S. K. (2026). *Intent Formalization: A Grand Challenge for Reliable Coding in the Age of AI Agents*. arXiv. https://arxiv.org/abs/2603.17150

Li, Z., & Song, C. (2026). *Natural Language based Specification and Verification*. arXiv. https://arxiv.org/abs/2605.11315

- Austin, J., Odena, A., Nye, M., Bosma, M., Michalewski, H., Dohan, D., Jiang, E., Cai, C., Terry, M., Le, Q., & Sutton, C. (2021). *Program Synthesis with Large Language Models*. arXiv. https://arxiv.org/abs/2108.07732
- Amaral, I., Mendes, A., & Campos, J. (2025). *MutDafny: A Mutation-Based Approach to Assess Dafny Specifications*. arXiv. https://arxiv.org/abs/2511.15403
- Amster, M., Baker, H., Henniger, S., An, O., Graciolli, F., & Amin, N. (n.d.). *claimcheck: Measuring and Improving Specification Faithfulness*. arXiv. https://arxiv.org/pdf/2610.17358
- Claessen, K., Johansson, M., Rosén, D., & Smallbone, N. (2013). Automating Inductive Proofs using Theory Exploration. *Lecture Notes in Computer Science, 7898*, 392–406. https://research.chalmers.se/en/publication/175485
- Claessen, K., Johansson, M., Rosén, D., & Smallbone, N. (2015). TIP: Tons of Inductive Problems. *Lecture Notes in Computer Science, 9150*, 332–336. https://doi.org/10.1007/978-3-319-20615-8_23
- Corvidae Coding Projects. (n.d.). *Thermite*. GitHub. https://github.com/Corvidae-Coding-Projects/Thermite
- De Lon, A., Koepke, P., Lorenzen, A., Marti, A., Schütz, M., & Wenzel, M. (2021). The Isabelle/Naproche Natural Language Proof Assistant. *Automated Deduction – CADE 28*, 614–624. https://doi.org/10.1007/978-3-030-79876-5_36
- Doré, M., & Broda, K. (2018). *The Elfe System: Verifying mathematical proofs of undergraduate students*. arXiv. https://arxiv.org/abs/1801.10513
- Fuchs, N. E. (2012). First-Order Reasoning for Attempto Controlled English. *Controlled Natural Language (CNL 2010)*, Springer.
- Gordon, C. S., & Matskevich, S. (2023). *Trustworthy Formal Natural Language Specifications*. arXiv. https://arxiv.org/abs/2310.03885
- Ireland, A., & Bundy, A. (1996). Productive use of failure in inductive proof. *Journal of Automated Reasoning, 16*(1–2), 79–111. https://researchportal.hw.ac.uk/en/publications/productive-use-of-failure-in-inductive-proof/
- Johansson, M., Dixon, L., & Bundy, A. (2010). Case-Analysis for Rippling and Inductive Proof. *Interactive Theorem Proving (ITP 2010), Lecture Notes in Computer Science, 6172*. https://doi.org/10.1007/978-3-642-14052-5_21
- Kuhn, T., & Bergel, A. (2014). *Verifiable Source Code Documentation in Controlled Natural Language*. arXiv. https://arxiv.org/abs/1311.2702
- Loughridge, C., Sun, Q., Ahrenbach, S., Cassano, F., Sun, C., Sheng, Y., Mudide, A., Misu, M. R. H., Amin, N., & Tegmark, M. (2024). *DafnyBench: A Benchmark for Formal Software Verification*. arXiv. https://arxiv.org/abs/2406.08467
- LLM-jp. (n.d.). *mbpp-ja* [Data set]. Hugging Face. https://huggingface.co/datasets/llm-jp/mbpp-ja
- Pasupat, P., & Liang, P. (2015). *Compositional Semantic Parsing on Semi-Structured Tables*. arXiv. https://arxiv.org/abs/1508.00305
- 佐藤美唯・髙野志歩・梶浦照乃・倉光君郎 (2024). LLM は日本語追加学習により言語間知識転移を起こすのか？ *言語処理学会第30回年次大会発表論文集*. https://www.anlp.jp/proceedings/annual_meeting/2024/pdf_dir/P10-9.pdf
- Silva, Á., Amaral, I., Martins, R., & Mendes, A. (n.d.). *DafnyCert: Certifying Specification Strength in Dafny*. arXiv. https://arxiv.org/pdf/2611.15548
- Sistla, M., Balakrishnan, G., Rondon, P., Cambronero, J., Tufano, M., & Chandra, S. (2025). *Towards Verified Code Reasoning by LLMs*. arXiv. https://arxiv.org/abs/2509.26546
- Sun, C., Sheng, Y., Padon, O., & Barrett, C. (2024). *Clover: Closed-Loop Verifiable Code Generation*. arXiv. https://arxiv.org/abs/2310.17807
- The Logical Language Group. (n.d.). *The Complete Lojban Language* (v1.1), 13.11 Evidentials. https://lojban.org/publications/cll/cll_v1.1_xhtml-section-chunks/section-evidentials.html
- Wenzel, M. (2019). *Interaction with Formal Mathematical Documents in Isabelle/PIDE*. arXiv. https://arxiv.org/abs/1905.01735
- Tomb, A. (2023, October 27). *Identifying specification problems in Dafny programs*. Dafny Blog. https://dafny.org/blog/2023/10/27/proof-dependencies/
