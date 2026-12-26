# 提案 045: 事実を言う文・比べる文・並んだ動詞の主語

状態: **決定済み**。M1ko の「全てお任せで」「おすすめで」「自己アップデートを続けて」（2026-12-26）により、Claude がおすすめを選んで実装した（v0.50）。文法の語も、辞書の見出し語も増やしていない。仕様は docs/grammar.md §7「事実を言う文・比べる文・並んだ動詞の主語」を参照。

作業は、M1ko の「claude codeの作業をあなたが引き継いで」「次の5時間あなたが作業をして」（2026-12-26）により Duet が行った。

## 1. 何が足りないか

提案044 のあと、新しい文を日英90文ずつ読み、文型の掛け合わせを6つ足して、落ちた形を直した。

| 原文 | v0.49 | v0.50 |
|---|---|---|
| He was scolded and got angry. | `…, e somena pasu pekomo ane.`（怒ったのは叱った人）| `…, e li pasu pekomo ane.` |
| He let the children play and eat. | `…, e li ito.`（食べたのは彼）| `…, e li pasu koso mene silupa tote itona.` |
| 皿を洗わせた。 | `pasu koso pula tote wasona.`（皿に洗わせた）| `pasu koso somena tote wasona pula.` |
| 彼は褒められた。 | `li kani pasu peleso.`（褒めることができた）| `somena pasu peleso li.` |
| Thank you for being kind. | `… pote piona sola.`（種類）| `… pote piona kaie.` |
| 正直であることは大切だ。 | `pio palese.`（正直が落ちる）| `piona one pio palese.` |
| あの家より大きい家を買った。 | `pasu puo lase usa.`（あの家より が落ちる）| `pasu puo usa ta li pio moli lase tanute teliu usa.` |
| It is strange that he came. | 訳せない語が残る | `li pio sutape ta li pasu komo ta.` |

上の5つは、注意が出ないまま意味が変わっていた。

## 2. 決めたこと

| 場面 | おすすめ（採ったもの）| 選ばなかった案 |
|---|---|---|
| It is ADJ that S・〜のは本当だ（過去・否定・形容詞）| `li pio ADJ ta S ta`。It is a pity that S と同じ形 | 節を主語にして文頭に置く |
| 現在の動詞の 〜のは | これまでどおり動名詞（`li komona pio sule`）| - |
| 彼が言ったことは本当だ | 言った内容（`sina ta li pasu juo ta`）| 言ったという事実 |
| being kind・正直であること | `piona` + 形容詞 | 形容詞の名詞形（`kaia`）。辞書にない語が多い |
| 良いこと・大きいの | 形容詞 + `sina` | - |
| X より大きい家 | 関係節 `ta li pio moli lase tanute X` | 形容詞だけを前に置く（比べる相手の置き場がない）|
| than it looks・見た目より | `tanute (li) ajiwa` | - |
| would rather A than B | `laiko A-na moli tanute B-na` | `wutu` を使う形 |
| 受け身のあとの能動の動詞 | 主語は、受け身を受けた人 | 直前の Logi の主語（`somena`）|
| let・make・help・see + 人 + V1 and V2 | 両方の動詞に、同じ人を付ける | V2 を主節の主語にかける |
| 使役で、する人が文にない | `somena` | を の物を、する人の位置に置く |
| 助けられた・褒められた など、人を目的語にする動詞の過去 | 受け身 | 可能（助けることができた）。否定（助けられなかった）は可能のまま |
| 「…て…」と言った | かぎの中は、全部言った内容 | 最初の て までを主節にかける |

work（名詞）は、`woka` でなく `soja`（仕事）にした。`woka` は動詞 `woko` の名詞形として残る。

## 3. 測った結果

新しい点検6つ。v0.49 の数は、同じ点検を v0.49 の翻訳機にかけたもの。

| 点検 | 文の数 | v0.49 で落ちた数 | v0.50 |
|---|---|---|---|
| than-en | 78 | 26 | 0 |
| than-ja | 66 | 18 | 0 |
| fact-en | 412 | 235 | 0 |
| fact-ja | 48 | 48 | 1 |
| share-en | 228 | 87 | 2 |
| share-ja | 75 | 33 | 0 |

6つとも `tools/grid_check.js` に入れた（全部で42個）。ほかの36個は、polite-en が 10 → 0。work を `soja` にした分だけ、words-en が 39 → 41、short-en が 33 → 35 に増えた（点検が `woka` を待っているため）。ほかは変わっていない。点検の文を見ながら直したので、この数は、初めて見る文の成績ではない。訳の正しさの割合でもない。

初めて見る文を、直す前に読んで意味が保たれていた数（Duet の判断。文も判断も道具の作り手による）。

| 文（30文ずつ）| 日本語 | 英語 |
|---|---|---|
| 会話（v0.49）| 22 | 25 |
| ふだんの文（v0.50 の途中）| 23 | 24 |
| 節や受け身の入った文（v0.50 の途中）| 17 | 20 |
| 計 | 62/90 | 69/90 |

節や受け身の入った文は、日本語の4割ほどがまだ外れる。

## 4. この提案に含まれないもの

- 辞書にない語: goodbye・さよなら、elect、会長、patient（我慢強い）など。patient は病人と訳す。注意は出ない。
- twice as many books as I do（数の倍）。
- 新しいことは大切だ（新しい物、と読む）。
- 父は日曜日に車を使わせてくれる の「日曜日に」と「私に」。
