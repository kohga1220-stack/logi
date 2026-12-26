# 提案 038: 前の節の主語・引き継がない主語・日常の決まった言い方

状態: **決定済み**。M1ko の「全てお任せで」「おすすめで」「自己アップデートを続けて」（2026-12-26）により、Claude がおすすめを選んで実装した（v0.44）。文法の語も、辞書の語も増やしていない。仕様は docs/grammar.md §7「前の節の主語・A か B・知りたい」を参照。

作業は、M1ko の「claude codeの作業をあなたが引き継いで」「次の5時間あなたが作業をして」（2026-12-26）により Duet が行った。

## 1. 何が足りないか

新しい日常文を日本語330文・英語340文書き、出た訳を1文ずつ読んだ。注意が出ないまま意味が変わる訳のうち、多くの文に効くものは次の2つだった。

| 原文 | v0.43 まで | v0.44 |
|---|---|---|
| 私は彼が来るまで待つ。 | `utilu mi komo li, mi mato.`（私が来るまで）| `utilu li komo, mi mato.` |
| 彼は雨が降ったので家にいた。 | `pikosu li pasu pao lena, …`（彼が降った）| `pikosu lena pasu pao, …` |
| 空は暗いので、家で本を読む。 | `…, suka loto pupa …`（空が本を読む）| `…, loto pupa atute usa.` |
| 犬か猫を飼いたい。 | 片方が落ちる | `wonuto pupitona tuka o kata.` |
| 彼女は医者ではなく看護師だ。 | `li pio nulusa.`（医者ではない が落ちる）| `li no pio toka, patu li pio nulusa.` |
| 何が起こったか知りたい。 | `mi wonuto wata pasu apo ka.` | `mi wonuto mona wata pasu apo ka.` |
| She said that he would help me. | `li wutu juo li wutu …` | `li pasu juo li putu elupo mi.` |
| This building is fifty meters tall. | `… metela [tall?]` | `… pe pulu metela inute esa.` |

## 2. 決めたこと

| 場面 | おすすめ（採ったもの）| 選ばなかった案 |
|---|---|---|
| X は Y が 〜する ＋ まで・前に・とき・ので・たら など | Y が前の節の主語、X が後ろの節の主語。頭が痛い・猫が好き・お金がある の が は、これまでどおり | X を両方の節の主語にする |
| 物の様子 ＋ ので・から ＋ 人がすること（読む・買う・閉める）| 物を後ろの節の主語に引き継がない | 引き継ぐ（空が本を読む）|
| この服は高いから買わない | 服は、後ろの節の目的語 | 主語 |
| A か B（名詞）| `A o B` | か を疑問と読む |
| A ではなく B だ | `no pio A, patu … pio B` | A を落とす |
| 〜か知りたい・want to know why | `wonuto mona … ka` | `wonuto … ka` |
| N のように V | `kasolu N` | 新しい語 |
| もう一杯・another cup | `aki … pa kapa` | `otese`（ほかの）|
| 二日に一回・一日おきに・every other day | `pa taima epule to teia` | - |
| since I was born | `aputi mi pasu poleno` | `pikosu`（理由と紛れる）|
| 友達ができた・本屋ができた | `ojopo`（得る）・`somena pasu meko …` | `pulena alo` |
| 晴れ・雨・雪・風、be good at A but bad at B、so … that、spend … -ing、prefer A to B、食べすぎないで など | ある語で言い換える | 熟語を1語で足す |

## 3. 測った結果

新しい文を書いた直後、直す前に読んで、意味が保たれていた文の数（Duet の判断。文も判断も、道具の作り手による）:

| | 読んだ文 | 意味が保たれていた文 |
|---|---|---|
| 日本語 | 330 | 252（76%）|
| 英語 | 340 | 277（81%）|

読んだ文の誤りは、そのつど直した。最後の組（日英各40文）は、それまでの直しが全部入った状態で初めて読み、日本語33・英語34だった。**この組の80文では、v0.43 と訳が1文も変わらなかった。** 決まった言い方を1つずつ直しても、初めて見る文の訳はほとんど良くならない。上の2つのような、多くの文に効く直しに時間を使うほうがよい（「物を引き継がない」は、この組を読んだあとに入れた）。

`tools/grid_check.js` の8つの点検で落ちた文の数は、v0.43 と同じか、わずかな増減（語の点検で英語 37→38、日本語 317→321、日本語の動詞 74→73）。

## 4. この提案に含まれないもの

- 省かれた主語を補うかどうか（提案034 §5。M1ko が決める）。
- 「私より背が高い人は少ない」（比べる相手が、関係節の中にある文）。
- scary と afraid の区別（いまは scary が未登録語のまま）。
- `ka ka`（中身の疑問と、文の疑問が重なる形）。
