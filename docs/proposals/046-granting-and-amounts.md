# 提案 046: 使わせてくれる・節を目的語にする動詞・数の比べ方

状態: **決定済み**。M1ko の「全てお任せで」「おすすめで」「自己アップデートを続けて」（2026-12-26）により、Claude がおすすめを選んで実装した（v0.51）。文法の語も、辞書の見出し語も増やしていない。仕様は docs/grammar.md §7「使わせてくれる・数の比べ方」を参照。

作業は、M1ko の「claude codeの作業をあなたが引き継いで」「次の5時間あなたが作業をして」（2026-12-26）により Duet が行った。

## 1. 何が足りないか

提案045 のあと、使役 × 授受と、数の比べ方を掛け合わせて、落ちた形を直した。

| 原文 | v0.50 | v0.51 |
|---|---|---|
| 父は車を使わせてくれた。 | 訳せない語が残る | `pama pasu koso mi tote jusona kala.` |
| 車を使わせてもらえますか。 | 訳せない語が残る | `pilisu, koso mi tote jusona kala!` |
| Tom has twice as many books as I do. | 訳せない語が残る | `Tomu oto to taima seme mene pupa tote mi.` |
| Tom has the most books. | `Tomu oto elumi epule pupa.`（ほとんど全部）| `Tomu mosi oto pupa.` |
| 私は妹が歌うのを止めた。 | `mi pasu alujo sinona.`（妹が落ちる）| `mi pasu alujo sula sinona.` |

## 2. 決めたこと

| 場面 | おすすめ（採ったもの）| 選ばなかった案 |
|---|---|---|
| 〜させてくれる・あげる・もらう | 使役 `koso` だけにする。もらう は、させた人を主語にする | 授受の `kipo`・`leso` を重ねる |
| させてもらえますか | 頼みの形 `pilisu, koso mi tote …!` | 質問（できるか）|
| させてくれてありがとう | `mi tanako tu pote kosona mi tote …` | - |
| させてくれる で、する人が文にない | `mi` | `somena` |
| 同じくらい多くの N・as many N as X | `seme mene` N `tote` X。倍は前に `to taima` | - |
| have the most N・一番 N を持つ | `mosi` + 動詞 | `mosi mene` + N |
| 〜するように言われた | `somena` を、言った人にする | 言われた人を主語にする |
| A as well as B（目的語）| `A e B` | - |

## 3. 測った結果

| 点検 | 文の数 | v0.50 で落ちた数 | v0.51 |
|---|---|---|---|
| grant-ja（使役 × 授受、節 × のを）| 90 | 37 | 0 |
| amount-en | 36 | 30 | 0 |
| amount-ja | 18 | 9 | 0 |

3つとも `tools/grid_check.js` に入れた（全部で45個）。ほかの42個は変わっていない。点検の文を見ながら直したので、この数は、初めて見る文の成績ではない。訳の正しさの割合でもない。

初めて見る文を、直す前に読んで意味が保たれていた数は、日本語 25/30、英語 26/30（v0.51 の途中。Duet の判断で、文も判断も道具の作り手による）。この30文は、使役や数の比べ方など、直したばかりの形を多く含む。提案045 の同じ測り方では 62/90 と 69/90 で、上がったと言える比べ方ではない。

## 4. この提案に含まれないもの

- Who has the most points?、彼女ほど経験を持っている人はいない、前ほど読まない。
- as much as I used to。
