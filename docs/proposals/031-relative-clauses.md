# 提案 031: 関係節（トムが作った本）と、内容の節（〜したこと・泳ぎ方）

状態: **決定済み**。M1ko の「全てお任せで」「おすすめで」「自己アップデートを続けて」（2026-12-26）により、Claude がおすすめ（下の表の「おすすめ」）を選んで実装した（v0.37）。仕様は docs/grammar.md §7「関係節」「内容の節」を参照。

## 1. 何が足りないか

文法書 §7 の関係節は、「走っている人」（`mana ta li lano`）のように、**名詞が節の主語になる形**しか決めていませんでした。次の形は、書き方がありません。

- 名詞が節の目的語: トムが作った本・the book I bought
- 名詞が節の場所や時: 彼が住んでいる家・彼が生まれた日・the house he lives in
- 〜したこと、〜するのを見た、〜という手紙
- 泳ぎ方・何をすればいいか・how to swim・what to do

## 2. 提案

### Q1. 名詞が節の目的語・場所のとき

| 案 | 内容 | 例（トムが作った本／助ける人・助けられる人）|
|---|---|---|
| A | 空けたままにする | `pupa ta Tomu pasu meko`。ただし `mana ta li elupo` が「助ける人」なのか「彼が助ける人」なのか、分からない |
| B | その場所に `li` を残す | `pupa ta Tomu pasu meko li`。`mana ta li pasu sio li` は、どちらの `li` が元の名詞か分からない |
| **C（おすすめ）** | その場所に `ta` を置く | `pupa ta Tomu pasu meko ta` / `mana ta li elupo ta`（彼が助ける人）/ `mana ta li elupo`（助ける人）|

C は、新しい語を作らずに、紛れなく書けます。名詞のすぐあとの `ta` は「ここから節」、動詞・前置詞のあとの `ta` は「元の名詞」です。置く場所が違うので、見分けられます。

名詞が節の主語のときは、いままでどおり `ta li …` です（変えません）。

- 場所・時: `usa ta li lipo atute ta`（彼が住んでいる家）、`teia ta li pasu poleno atute ta`（彼が生まれた日）
- 行き先: `paka ta misu pasu iko tote ta`（私たちが行った公園）
- 英語の前置詞はそのまま: the house he lives in → `usa ta li lipo inute ta`

### Q2. 持ち物・受け身が入る関係節

| 言い方 | おすすめ |
|---|---|
| 庭がある家・人気のある店 | `usa ta li oto kaloma`（ある は `oto`）。形容詞があれば形容詞（`popule sopa`）|
| 盗まれた車 | 能動文に直す（提案030）: `kala ta somena pasu satilo ta` |
| 財布を盗まれた人 | 持ち主の場所に `ta`: `mana ta somena pasu satilo ta waleka` |

別の案（受け身の印を作る）は、§7 の「受動態は禁止」に反するので選びません。

### Q3. 〜したこと・〜するのを見た

| 案 | 内容 | 例 |
|---|---|---|
| **A（おすすめ）** | 節をそのまま目的語にする（「〜と思う」と同じ形）| 彼が来たことを知っている → `mi mo li pasu komo.` トムが走るのを見た → `mi pasu sio Tomu lano.` |
| B | こと に当たる名詞 + `ta` + 節 | `mi mo sina ta li pasu komo.`。「来たもの」とも読める |

「〜することは確かだ」のように主語になるときは、動名詞にします（提案018・020 と同じ）: `li komona pio sule.`

### Q4. 言ったこと・食べるもの・what he said

`sina`（もの）+ 関係節にします: `sina ta li pasu juo ta`。何か食べるもの → `sema ta ito ta`、何も食べるもの（がない）→ `aja ta ito ta`。英語の Everything he says → `eja ta li juo ta`。

### Q5. 〜という手紙・〜という理由

名詞 + `ta` + 節。節の中に `ta` の空きを置かない: `sita ta wonuto mitona tu`（v0.38 で 会う の「に」を目的語にしたため `tote` を取った。提案032 Q9）（君に会いたいという手紙）。「トムという男」は `Tomu mata`（提案029 の、名前を前に置く形）。

### Q6. 泳ぎ方・何をすればいいか・how to swim・what to do

| 案 | 内容 |
|---|---|
| **A（おすすめ）** | 主語のない間接疑問（v0.18）にする。泳ぎ方・how to swim → `aua suwimo ka`、何をすればいいか・what to do → `sati topo wata ka` |
| B | 方・やり方 に当たる名詞（`weia`）+ 動名詞 |

A なら、新しい規則は「主語を省いてよい」だけです。

### Q7. 〜ばいい・〜たらいい、〜ばよかった、〜たらいいな

| 日本語 | おすすめ | 例 |
|---|---|---|
| 〜ばいい・〜たらいい（助言）| `sati` | 薬を飲めばいい → `sati liko metisa.` |
| 〜ばよかった | `sati pasu` | もっと早く来ればよかった → `sati moli ewi pasu komo.` |
| 〜たらいいな・〜といいな（願い）| `opo` + 節 | 雨が降ったらいいな → `opo lena pao.` |

これまでは `ipu …, pio kute`（もし〜なら、良い）と直訳していました。

## 3. 一緒に直したこと（文法は変えていない）

- 名詞で終わる文は `pio` を補う: これは骨。→ `iliu pio puna.`
- 本を何冊か買った → `some pupa`。友達の何人か → `some pulena`
- Who are you? → `tu pio kua ka?`、What should I do? → `mi sati topo wata ka?`、This book is mine → `… pio mi`
- 文の終わりの 〜のに は訳さない（提案030 の、文末の気持ちと同じ）。雨なのに・静かなので は `oluto`・`pikosu`。

## 4. 測った結果

対訳文（Tatoeba）のうち、未登録語も注意もなく訳せた文の割合。訳の正しさの割合ではない。

| | 日本語 | 英語 |
|---|---|---|
| v0.36（3,000文）| 22.0% | 35.1% |
| v0.37（同じ 3,000文）| 23.0% | 36.8% |
| v0.36（直すのに使っていない 2,000文）| 22.2% | 35.6% |
| v0.37（同じ 2,000文）| 23.2% | 37.3% |

伸びは小さい。残りの訳せない文は、多くが未登録語で止まっている（ケーキ・女性・男・本当 など）。次は、日常語の併記と追加をする。

## 5. この提案に含まれないもの

- 〜そうだ・〜らしい・〜みたいだ・〜ようだ、もう〜ない、〜たり〜たり、疑問詞 + ても。
- whose・whatever・「〜する限り」。
- 関係節の中の進行形は、`konu` を書かない（`mana ta li lano` = 走っている人。`corpus/examples.csv` id 18 と同じ）。区別したいときは `konu` を入れてよい。
