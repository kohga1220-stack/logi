# 提案 042: 並んだ動詞にかかる助動詞と、日常語の別の言い方

状態: **決定済み**。M1ko の「全てお任せで」「おすすめで」「自己アップデートを続けて」（2026-12-26）により、Claude がおすすめを選んで実装した（v0.47）。文法の語も、辞書の見出し語も増やしていない。仕様は docs/grammar.md §7「並んだ動詞にかかる助動詞」を参照。

作業は、M1ko の「claude codeの作業をあなたが引き継いで」「次の5時間あなたが作業をして」（2026-12-26）により Duet が行った。

## 1. 何が足りないか

「できる・したい・しなければならない」や can・must・want to は、並んだ動詞の全部にかかる。v0.46 は最後か最初の1つにしかかけていなかった。注意が出ないので、間違いに気づきにくい。

| 原文 | v0.46 | v0.47 |
|---|---|---|
| You should not drink and drive. | `tu sati no liko, e tu tulao.`（君は運転する）| `tu sati no liko, e tu sati no tulao.` |
| I want to eat and sleep. | `mi wonuto itona, e mi neo.` | `mi wonuto itona e neona.` |
| The shirt was washed and dried. | 2つ目が「彼が乾かした」になる | `somena pasu waso sota, e somena pasu tulaio sota.` |
| 京都に行ってお寺を見たい。 | `iko tote Kioto, e wonuto siona temeta.` | `wonuto ikona tote Kioto e siona temeta.` |
| お酒を飲んで車を運転するな。 | `liko kikua, e no tulao kala!`（酒を飲め）| `no tulao kala aputi likona kikua!` |
| 彼は読んだり書いたりできる。 | 訳せない | `li kani loto, e li kani kako.` |
| 本を読むか、音楽を聞く。 | 「読む」が落ちる | `loto pupa, o oo musa.` |

## 2. 決めたこと

| 場面 | おすすめ（採ったもの）| 選ばなかった案 |
|---|---|---|
| kani・masi・sati・putu・konu・pinu と、並んだ動詞 | 節ごとにくり返す: `li kani loto, e li kani kako` | 1度だけ置いて、後ろの動詞にもかかると決める（どこまでかかるかが、文を見ても決まらない）|
| wonuto・pulao・laiko など、動名詞を取る動詞 | 動名詞を `e`・`o` で並べる: `wonuto itona e neona` | 節ごとにくり返す（長い）|
| can't A or B | 両方を否定し、`e` でつなぐ: `kani no loto, e … kani no kako` | `o` でつなぐ（どちらか1つだけ、と読める）|
| A て B てはいけない・A て B するな | B を禁じ、A は `aputi` + 動名詞で条件にする | A も禁じる |
| A たり B たり + てはいけない | どちらも禁じる | - |
| A か、B（する）| 節を `o` でつなぐ | - |
| A か B か 決める・分からない | 中身を `o` で並べ、最後に `ka` を1つ: `poso wako o iko ka` | - |
| 〜なくなった | `naui no V`（もう〜ない）| `pekomo` を使う |
| X がなくなった | お金・時間など → `X oleti no alo`、物 → `X pasu panaso` | - |

「風邪をひいて休みたい」のように、したいことではない動詞が前にあるときは、助動詞をかけない（`leso kolata, e wonuto lesunona`）。どの動詞かは翻訳機の一覧で決めているので、一覧にない動詞では外れることがある。

## 3. 日常語の別の言い方

ふだん使う語を日英で約1,500語書き出して、1語ずつ訳せるかを調べた。足りないものの多くは、語ではなく別の言い方だった（キッチン・お手洗い・彼氏・部下、grandma・cab・chef・girlfriend など）。

- 既存の語に、日本語80個と英語119個を併記した。語の形と品詞は変えず、消した意味もない。
- 大学生・居酒屋・バス停・横断歩道・運動会・味噌汁・サングラスなどは、辞書の語を2つ並べて言う（提案035 と同じ形）。例: `unipa sutua`、`kikua sopa`、`puwa sutea`。
- イギリス式のつづり（colour・centre・travelled）も読む。

## 4. 測った結果

| 点検 | 文の数 | v0.45 | v0.47 |
|---|---|---|---|
| 助動詞が2つの動詞にかかるか（日英）| 240 | 240 | 4 |
| coord-ja（動詞を並べる形と、助動詞・句）| 246 | 12 | 0 |
| coord-en | 264 | 43 | 0 |

残りの4文は Tom is going to work and wait. の形で、「仕事に行く」とも読める。coord-ja・coord-en は `tools/grid_check.js` に入れた。点検の文を見ながら直したので、この数は、初めて見る文の成績ではない。

初めて見る日常文を、直す前に読んで意味が保たれていたのは、日本語 47/60、英語 49/60（v0.47 の途中の版。Duet の判断で、文も判断も道具の作り手による）。

## 5. この提案に含まれないもの

- 辞書に当てはまる語がない日常語（電子レンジ・カラオケ・ジーンズ・納豆、printer・ankle など）。出典の確かめられる一覧から選んで足すのがよい。
- He used to drink and smoke. の2つ目の動詞。
