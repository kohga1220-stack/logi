# 提案 075: 注意が出ないまま意味が変わる会話の文、「二階の店で」、「〜できそうだ」

状態: **決定済み**。M1ko の「続けて」（2027-01-01、v0.79 の報告で次の案として提案075を示したあとの返事）と「全て一任する」（2026-12-26 までの発言）により、Claude（Log1）がおすすめを選んだ。変えたいものがあれば、番号で言ってもらえれば直す。
版: v0.80。見出し語も文法の語も増やしていない。

## 1. もとになったもの

- [会話の言いかえの候補](../review/rewordings_from_talk.md)（Antigravity、#254、Duet が点検ずみ）: 言いかえ35件（日本語31・英語4）と、**注意が出ないまま意味が変わる22文**。
- [v0.78 の点検](../review/probe_v078_conversation.md)（Duet、#251）の §4: 前の版より悪くなった2つの形。

## 2. 決めた言い方

| 番号 | 内容 | 選択肢 | 選んだもの | 理由 |
|---|---|---|---|---|
| 1 | 二階の店で食べる | A `ito atute sopa onute pupula semuna to.`（二階にある店で）/ B `ito atute pupula semuna to sopa.` / C いままでの `ito pupula semuna to atute sopa.` | **A** | C は「二階を食べる」と読める。A は英語の *the cafeteria on the second floor* の訳と同じ形 |
| 2 | 二番目の部屋の窓 | A `luma semuna to winuta` / B `winuta luma semuna to` | **A** | 持ち主を前に置く決まりのとおり。英語の *the window of the second room* の訳とも同じ |
| 3 | 一階 | A `pupula semuna pa` / B `aia pupula` | **A** | B は「目の床」。`mosi`（最も）も勝手に出ていた |
| 4 | 行けそうだ・使えそうだ | A `omo kani iko.`（行けると思う）/ B `simo kani iko.` | **A** | v0.79 までの「食べられそうだ」の訳と同じ形。「行けそうにない」は `omo kani no iko.` |
| 5 | 電車がこの駅を通過する／これは通過する | A 駅の名前があれば `paso`、なければ「止まらない」`no sutopo` / B いつも `paso` | **A** | 何を過ぎるのかがないと、`paso` は「合格する」と読める |
| 6 | My brother just started … | A 過去の時の語があれば `leseni`、なければ `naui` / B `onuli` | **A** | B は「兄だけが」に読める。He just left（`li naui pasu lepo`）と同じ形 |
| 7 | 料理の … to go | A 「家へ持って帰る」`pote tekona tote usa` / B `pote ikona` | **A** | B は「行くために」になる |

## 3. 直した形（例）

- 日本語: 最近どうしてる？、わかったわかった、傘いる？、無理のないペース、同窓会でも開いたら、週末にでも、大変そう。、〜に記載がございます、車内（電車の中）、届けるのは、ここでも大丈夫ですか、車が大きい通りを走る、紙コップ、また決め直した、もう売り切れだ、休日でもうるさい、彼との関係、いつごろ、つい、さっきの店、お持ちですか、オンにする・オフにする、帰りに、元気が出る、おかわり、二つ先の駅、どのあたり、切らしている、話し方は優しい、作り方は簡単だ、終電を逃した、「です、」「ます、」で続く文。
- 英語: leave a tip、pay at the counter、the last train back to、enough balance、missed the last part・your call・the end of the movie、organize a party、For here or to go?、Two tickets, please、What …, and which …?、the check、all weekend、Sunday works for me、this is Kenji calling。
- 言いかえ35件はすべて入れた。候補の表の105文は、すべて候補と同じ訳になる。

### 前の版より悪くなっていた2つ

- `I'm sorry I'm late.` = `mi pio moke, pikosu mi pio jame.`（v0.78 で壊れていた）
- `I remember the day when she got the letter.` = `mi upo teia, wenute li pasu leso sita.`（v0.79 で壊れていた）

## 4. 測った結果

| 文 | v0.79 | v0.80 |
|---|---|---|
| Tatoeba 2,000文（調整に使っていない）日 / 英 | 63.5% / 76.8% | 63.6% / 76.8% |
| Tatoeba 3,000文 日 / 英 | 63.3% / 79.2% | 63.4% / 79.2% |
| Tatoeba 11,919組 日 / 英 | 65.3% / 78.8% | 65.4% / 78.8% |
| 会話4場面の600文（注意が出ない文の数）| 261 | 316 |
| 規則を固めたあとに Claude が書いた会話30文（注意が出ない文の数）| 28 | 28 |

数は「未登録の語も注意もない文の割合・数」で、正しさの割合ではない。

- Tatoeba の約16,900組で、v0.79 と訳が変わったのは25組ほど。悪くなったものは見つかっていない（判定は Claude 1人）。
- **会話600文は、この版で直すときに読んだ文なので、伸びの証拠にはならない。**
- 新しく書いた30文では差が出なかった。この版の効き目は、上の形が出てくる文に限られる。
- 注意が出ないまま意味が変わっていた22文と、悪くなっていた2つの形は、読んですべて直ったことを確かめた（判定は Claude 1人）。

## 5. 残っているもの

- 会話600文のうち、注意が残る284文。多いのは、辞書にない語（URL、マナーモード、大盛り、内線 など）と、「〜派」「〜ほう」「〜ばっかり」。
- 「三十ページくらいで終わるところ」、「お先に」、「ボタンが取れそう」。
- `I forgot where I put my keys` の put（過去）、`How long does it take to get there` の形。
- 提案073 §5・074 §5 の残り。

`web/test/translator.test.js` の「提案075」のテストにある文と、会話4場面の600文は、直すのに使ったので、次の点検には使えない。
