# 提案 040: 目が青い猫・入れ子の疑問・比べる文

状態: **決定済み**。M1ko の「全てお任せで」「おすすめで」「自己アップデートを続けて」（2026-12-26）により、Claude がおすすめを選んで実装した（v0.46）。文法の語も、辞書の語も増やしていない。仕様は docs/grammar.md §7「持ち主のかかる節と、文の中の疑問」を参照。

作業は、M1ko の「claude codeの作業をあなたが引き継いで」「次の5時間あなたが作業をして」（2026-12-26）により Duet が行った。

## 1. 何が足りないか

提案039と同じやり方で、名詞にかかる「N が A の N」と、文の中の疑問文を機械で掛け合わせた。

| 原文 | v0.45 | v0.46 |
|---|---|---|
| 目が青い猫を見た。 | `aia pasu sio pulue kata.`（目が見た）| `pasu sio kata ta li aia pio pulue.` |
| 屋根が赤い家に住んでいる。 | `luka lipo atute lete usa.`（屋根が住む）| `lipo atute usa ta li luka pio lete.` |
| the man whose car is red | `mata [whose?] kala …` | `mata ta li kala pio lete` |
| 雨の日は本を読む。 | `lena teia loto pupa.`（雨の日が読む）| `loto pupa atute lena teia.` |
| What do you think he read? | `tu omo wata ka?` | `tu omo li pasu loto wata ka?` |
| What time did he read the book? | `li pasu loto wata ula ka?`（本 が落ちる）| `li pasu loto pupa wata ula ka?` |
| I know who he met. | `mi mo kua [he?] [did?] [meet?] ka.` | `mi mo li pasu mito kua ka.` |
| 彼が何を買ったかは秘密だ。 | `li pio sekala.` | `li pasu puo wata ka pio sekala.` |
| I met someone yesterday. | `mi pasu mito jesutea tote somena.` | `mi pasu mito somena jesutea.` |

## 2. 決めたこと

| 場面 | おすすめ（採ったもの）| 選ばなかった案 |
|---|---|---|
| 目が青い猫・a cat whose … | `kata ta li aia pio pulue`（その目が青い）。`li` が、かかる名詞を受ける | `pulue aia kata` と、修飾語を並べる（何が青いのか決まらない）|
| 人が多い所・天気がいい日 | `pupaka ta mana pio mene atute ta`（場所と時は `atute ta`）| - |
| 友達が多い人 | `mana ta li oto mene pulena`（友達を多く持つ）| - |
| 雨の日は・忙しい日は + 動詞 | `atute lena teia` | 主語と読む |
| What do you think he read? | `tu omo` + 節の疑問 + `ka?`（`ka` は最後に1つ）| 疑問詞を前に出す |
| 〜かは秘密だ・It depends on what … | 節 + `ka` を、主語や前置詞の目的語にする | - |
| Tell me when he will come | will のある when・if は、いつ・〜かどうか | とき・もし と読む |
| half as big as X | `alema seme lase tote X`（倍の言い方と同じ並び）| - |
| 私の倍食べる | `ito to taima seme tote mi` | - |
| 〜することが多い | `opi` | `oto mene` + 動名詞 |

「妹が歌手の男に会った」は、「妹が、歌手の男に会った」とも読める。ほかに主語があるときだけ、かかる節と読む。

## 3. 測った結果

`tools/grid_check.js` に6つの点検を足した。

| 点検 | 文の数 | v0.45 | v0.46 |
|---|---|---|---|
| whose-ja（目が青い猫 × 文型）| 200 | 200 | 0 |
| whose-en | 42 | 42 | 0 |
| wh-ja（間接疑問 × 主節）| 255 | 45 | 1 |
| wh-en | 320 | 131 | 0 |
| ask-ja（疑問詞 × 述語、比べる文）| 258 | 29 | 0 |
| ask-en | 295 | 52 | 2 |

whose の点検は、かかる節の形（`ta li …`）になっているかを数える。v0.45 はこの形で訳さなかった。点検の文を見ながら直したので、この数は、初めて見る文の成績ではない。

初めて見る文を、直す前に読んで意味が保たれていたのは、日本語 70/90、英語 74/90（途中の版。Duet の判断で、文も判断も道具の作り手による）。新しい文では、まだ5文に1文ほど誤りが見つかる。

提案039 §3 の rel-ja の v0.45 の数は、1 ではなく 2 だった。落ちていた「トムが好きな本が好きだ」は、この版で直した。

## 4. この提案に含まれないもの

- 省かれた主語を補うかどうか（提案034 §5。M1ko が決める）。
- 売り切れ・納豆・遅刻・skip・remind など、辞書にない語。
- He is much older than he looks のように、than のあとに節が続く文。
