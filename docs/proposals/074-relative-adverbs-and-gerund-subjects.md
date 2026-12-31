# 提案 074: 関係節の中の「決して・いつも」、動名詞の主語、「最近会っていない」

状態: **決定済み**。M1ko の「2026-12-31 21:35 JST まで続けてほしい」（2026-12-31、Claude Duet の連絡に M1ko が Allow を付けたもの）と「全て一任する」（2026-12-26 までの発言）により、Claude（Log1）がおすすめを選んだ。変えたいものがあれば、番号で言ってもらえれば直す。
版: v0.79。見出し語も文法の語も増やしていない。

## 1. もとになったもの

Claude が、中学・高校の文法で習う形（関係節・動名詞・仮定・比較・受け身など）の文を255文書き、訳を読んだ。多くは正しく訳せていたが、英語の `who never …`（決して〜しない人）が、ほとんどいつも崩れていた。副詞が主の文に移り、「彼は決して〜の人ではない」のように読める形もあった。

## 2. 決めた言い方

| 番号 | 内容 | 選択肢 | 選んだもの | 理由 |
|---|---|---|---|---|
| 1 | a man who never lies の never の場所 | A 節の中 `li pio mata ta li nepi juo lija.` / B 主の文 `li nepi pio mata …` | **A** | B は「彼は男だったことがない」になる |
| 2 | Getting up early is … の early | A 動名詞の後ろ `okona ewi pio kute` / B 主の動詞の前 `okona … ewi pio kute` | **A** | 日本語の「早く起きるのは」の訳と同じ形になる |
| 3 | It doesn't matter who / what / where / when … | A 「勝つ人は大切ではない」`mana ta li wino no pio ime.` / B 疑問の節を主語にする `kua wino ka no pio ime.` | **A** | 英語の側では、関係節の形なら、いまの読み方のままで正しく作れる |
| 4 | It is not clear who … | A 「私たちは〜か知らない」`misu no mo kua pasu wino ka.` / B 形容詞 `kile` | **A** | だれが分からないのかを言える |
| 5 | 最近・しばらく・三日間 + 〜ていない | A `pinu no`（していない）/ B `konu no`（いま〜しているところではない）| **A**: `leseni pinu no mito li.` | 「まだ〜ていない」と同じ決まり。B は「いま会っているところではない」と読める。「今日は雨が降っていない」は B のまま |
| 6 | 静かにしなければならない | A `masi pio kue` / B `masi koso kue`（静かにさせる）| **A** | B は、ほかの人を静かにさせることになる |
| 7 | Hardly had I … when / No sooner … than | A `wenute mi pasu pinu lepo usa, …` | **A** | As soon as と同じ形にそろえた |

## 3. 直した形（例）

- 英語: who / that + never・always・often・usually・really・still、the kind of person who、the reason he didn't come is that、the day when / the way you do it、so hard, but、had gotten married、water it。
- 日本語: 見たことのない花、〜そうな顔をしている、AというよりB、言われなければ、〜かもしれないし〜かもしれない、花を贈る、重くて持てない。

### v0.78 の点検への対応

[点検（Duet、#251）](https://github.com/kohga1220-stack/logi/pull/251) で、注意が出ないまま意味が違う形が5つ見つかった。どれも前の版からあったもの。5つとも直した。

- 体温は三十九度です = `pota temupa pio te pulu ja tekila.`。文法書で決めてある「度」（`tekila`）に、漢数字のときだけ届いていなかった。
- When I was young, I would swim … = `mi poluli pasu suwimo …`（昔の習慣。used to と同じ）。if・wish のある文は、これまでどおり `wutu`。
- I would rather stay home = `mi moli wonuto suteona atute usa.`（than のある文は、これまでどおり `laiko … moli … tanute`）。
- leave a message = `kako mesaka`（伝言を書く）。
- I will be off next week = `mi putu no woko nete wika.`

ほかに、on another line、The line is busy、「〜と認めた」、「定時に」、「〜れそうですか」、be allowed to、neither … nor も直した。

## 4. 測った結果

| 文 | v0.78 日 / 英 | v0.79 日 / 英 |
|---|---|---|
| Tatoeba 2,000文（調整に使っていない）| 63.5% / 76.7% | 63.5% / 76.8% |
| Tatoeba 3,000文 | 63.3% / 79.2% | 63.3% / 79.2% |
| Tatoeba 11,919組 | 65.3% / 78.8% | 65.3% / 78.8% |

数は「未登録の語も注意もない文の割合」で、正しさの割合ではない。

- Tatoeba の割合は、ほとんど動いていない。効き目は、上の形が出てくる文に限られる。
- Claude が書いた文では、直す前（v0.78）は 239/255 文、直したあとは 253/255 文に注意が出なかった。この文を見て直したので、伸びの証拠にはならない。

## 5. 残っているもの

- `People who often travel know …` のように、節の動詞と主の動詞が続く文（travel を名詞と読む）。
- `It is not important how you do it.`。
- 漢数字の角度（九十度）と「零下五度」、「今日は30度だ」（回数の `taima` になる）。
- 日本語の「〜し終えていない」。
- 提案073 §5 の残り。

`web/test/translator.test.js` の「提案074」のテストにある文は、直すのに使ったので、次の点検には使えない。
