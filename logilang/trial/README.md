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

`python -m logilang.trial.compare` は、式で書いた条件から文を作って比べます。文で書いたファイルは、`python -m logilang.trial run ファイル.logi` のように、最小版と同じコマンドで使えます。例は `examples/sentences/` にあります。

## 一通りに読めるか

作れる木をすべて作って数えました（`python -m logilang.trial.ambiguity`）。

- 例題の条件からできた文は、重なりを除いて40文です。`e` と `o` のどちらを先に結ぶかを決めないと、**3文が二通り以上**に読めました（最大5通り）。`e` を先に結び、`ipu` を文の全体にかけると決めると、すべて一通りになります。
- 話し言葉の側では、例文19（`mi sio mana ta li pasu kipo apa tote mi`）が3通りに読めました。関係節は文の終わりまで続くと決め、途中で終える印を1語足すと、一通りになります。**文法書のうち、ここで要る部分だけを表にして数えたもの**で、Logi の文法の全体は調べていません。
- いまの例文集（v0.32、190文）で数え直すと、`e` と `o` が両方出る文は0、関係節の文は2（18・19）です。`kani no` は2文（50「走れない」、87「食べなくてもいい」）で、別の意味に同じ形を使っています。分けるなら、直すのは例文50の1文です。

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
| 場所が配列の中なら、その点は目当ての数と同じ | `unusu` | 契約からは証明できない。同じでない例を、具体的な値で示す |
| このプログラムは速い | `unusu` | プログラムの条件として読めない |

使い方は2つです。

- `python -m logilang.trial say ファイル.logi`: 契約を文にして読み上げ、証明の結果の印を付ける。書くのは式のままでよい。例題13本の契約の条件37個のうち36個が文になった（残りは、真偽の値と比較の結果が同じ、という条件）。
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

### 得るものはあるか

**あります。ただし、広く話すための印にはなりません。**

- 得たもの: 契約に書かれていない言い方でも、契約から導けるかを確かめられる。言い足りない前提と、言いすぎを、具体的な例つきで指摘できる。プログラムの説明文が、プログラムとずれたら分かる。
- 届かないもの: 証明できるのは、手順の引数と結果についての文だけ。「私はリンゴを食べた」に付けられるのは `unusu` か `asumu` だけで、これは話し手の申告と変わらない。速さ・使いやすさ・意図についても言えない。
- 文は長く、計算は記号のまま残る。読みやすいかは、人で確かめていない。

### 先例との違い

新しいと言えるかは、控えめに見ています。部品には、どれも先例があります。

| 先例 | あちらがすること | ここと同じ点 | ここと違う点 |
|---|---|---|---|
| Thermite（Corvidae Coding Projects, n.d.） | 条件ごとに、どの強さで確かめたかを L0〜L4 で記録する | 条件ごとの確かさ | 印が付くのはプログラムの条件で、文章ではない |
| Dafny の `--warn-contradictory-assumptions`（Tomb, 2023） | 矛盾した仮定で通った証明を警告する | 中身のない証明を見つける | ここでは「来ない場所か」を条件ごとに尋ねる |
| MutDafny（Amaral et al., 2025） | プログラムを壊しても通る、弱い仕様を探す | 弱い契約を見つける | ここの点検は、違う結果が2つある例を総当たりで探す |
| DafnyCert（Silva et al., n.d.） | 結果が1つに決まることを Dafny で証明し、`assert false` で空の証明を除く | **契約の点検の考え方が、ほぼ同じ** | あちらは、証明の手がかりを足してまで決着をつける。ここは「不明」で止まる |
| 形式的な自然言語の仕様（Gordon & Matskevich, 2023） | 英語の一部で書いた仕様を、Lean の命題に変え、読み方の証拠も残す | 決まった文法の文を、命題として読む | 証明の結果を、文の印にはしない |
| claimcheck（Amster et al., n.d.） | 形式的な仕様を、言語モデルが英語に戻し、もとの要求と比べる | 仕様を文に戻す | あちらは意味のずれを調べる。印は付けない |
| 証拠性の印をもつ人工言語 Lojban（The Logical Language Group, n.d.） | `ja'o`（結論する）、`ru'a`（仮定する）などを文に付ける | 確かさの出どころを、文の印にする | あちらは話し手の申告で、確かめる仕組みはない |

残る違いは、「**話すための文法で書いた文に付く証拠の印を、証明の結果で決める**」という組み合わせです。調べた範囲（2026-12-25 の Web 検索と、上の資料の要約・本文の一部）では同じものは見つかりませんでしたが、網羅的に調べたわけではありません。

## 限界

- [最小版の限界](../README.md#限界何が証明され何が証明されないか)は、すべてここにも当てはまります。
- 例題は小さなものが15本です。大きなプログラムでどうなるかは分かりません。
- 式と文のどちらが読みやすいかは、人で確かめていません。比べたのは、長さ・書ける範囲・判定です。

## 出典

- Amaral, I., Mendes, A., & Campos, J. (2025). *MutDafny: A Mutation-Based Approach to Assess Dafny Specifications*. arXiv. https://arxiv.org/abs/2511.15403
- Amster, M., Baker, H., Henniger, S., An, O., Graciolli, F., & Amin, N. (n.d.). *claimcheck: Measuring and Improving Specification Faithfulness*. arXiv. https://arxiv.org/pdf/2610.17358
- Corvidae Coding Projects. (n.d.). *Thermite*. GitHub. https://github.com/Corvidae-Coding-Projects/Thermite
- Gordon, C. S., & Matskevich, S. (2023). *Trustworthy Formal Natural Language Specifications*. arXiv. https://arxiv.org/abs/2310.03885
- Silva, Á., Amaral, I., Martins, R., & Mendes, A. (n.d.). *DafnyCert: Certifying Specification Strength in Dafny*. arXiv. https://arxiv.org/pdf/2611.15548
- The Logical Language Group. (n.d.). *The Complete Lojban Language* (v1.1), 13.11 Evidentials. https://lojban.org/publications/cll/cll_v1.1_xhtml-section-chunks/section-evidentials.html
- Tomb, A. (2023, October 27). *Identifying specification problems in Dafny programs*. Dafny Blog. https://dafny.org/blog/2023/10/27/proof-dependencies/
