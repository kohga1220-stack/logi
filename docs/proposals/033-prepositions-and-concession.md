# 提案 033: 残りの前置詞（〜以外・〜の前・〜の代わり）、数の範囲、〜ても、〜ば〜ほど と日常語50語

状態: **決定済み**。M1ko の「全てお任せで」「おすすめで」「あと15時間作業を続けて」「自己アップデートを続けて」「あとしばらく並行してAntigravityへの指示は出さずにあなたでやって」（2026-12-26）により、Claude がおすすめ（下の表の「おすすめ」）を選んで実装した（v0.39）。仕様は docs/grammar.md §7「前置詞の残り・数の範囲・譲歩」を参照。

## 1. 何が足りないか

提案032（v0.38）の §6 に「含まれないもの」として残した言い方と、翻訳機が間違えて訳していた言い方です。たとえば、次の誤りがありました。

- 「家の前に木がある」が `pipolu usa`（時間の「前」）になっていた。
- 「少なくとも3人」が `sukati olusi`（少なく + 〜も）になっていた。「10人以上」の「以上」は訳せなかった。
- 「AとBのどちらが大きいか」が「AとBで、どれが大きいか」になり、英語の Which is larger, A or B? は訳せなかった。
- Will you …, if …? のように条件の節がつく疑問文は、訳せないか、語順が崩れていた。

## 2. 提案

### Q1. 〜を除いて・〜以外・except

| 案 | 内容 | 例 |
|---|---|---|
| **A（おすすめ）** | 前置詞を1つ作る: `etete` | `ewa etete Tomu pasu komo.`（トム以外はみんな来た。Everyone except Tom came.）|
| B | `patu`（しかし）+ 否定の節で言う | `ewa pasu komo, patu Tomu pasu no komo.`。長く、名詞にかけられない（「トム以外の人」が言えない）|

この提案で造る文法の語は、`etete` だけです。

### Q2. 〜の前に（場所）・〜の代わりに・〜に沿って・〜の隣に

| 言い方 | おすすめ | 選ばなかった案 |
|---|---|---|
| 家の前に・in front of the house | `atute usa pukona`（家の前面で）| `pipolu`（時間の「前」と混ざる）、新しい前置詞（`pukona`〔前〕があるので要らない）|
| 父の代わりに・instead of my father | `kasolu mi pama suwuka`（父の代わりとして）| 新しい前置詞（`suwuka`〔代わり〕があるので要らない）|
| テレビを見る代わりに・instead of watching TV | `kasolu siona tipia suwuka`（動名詞）| 同上 |
| 川に沿って・along the river、学校の隣に・next to | `pesate lipa`、`pesate sukula` | 語を分ける |

「〜の前に」は、行動や時の名詞（食事の前に・3時の前に）なら時間（`pipolu`）、ある・いる・立つ などの場所の動詞が続けば場所と読みます。

### Q3. 数の範囲

| 言い方 | おすすめ | 例 |
|---|---|---|
| 約・〜くらい・about | `luwi` + 数 | `luwi te ula`（約3時間）|
| ほぼ・nearly・almost | `elumi` + 数 | `elumi pe kupulu mana` |
| 〜より多い・〜を超える・more than・over | `moli tanute` + 数 | `moli tanute pa pulu mana`（10人を超える人）|
| 〜未満・less than | `lese tanute` + 数 | `lese tanute pa pulu mana` |
| 以上・少なくとも・at least | 数 + `o moli` | `te o moli mana`（3人か、それより多い人）|
| 以下・多くても・at most | 数 + `o lese` | `pe o lese mana` |

以上・以下は、その数を**含みます**。「より多い」（含まない）と区別するため、`o`（または）で「その数か、もっと」と言います。はじめは `no lese tanute te mana`（3人より少なくない）を考えましたが、長いうえに、文の頭の `no` が文全体の否定に見えるので、やめました。

### Q4. 〜ても（疑問詞つき）・whatever・no matter

`oluto`（〜だが）+ 節。疑問詞のところには「誰でも・何でも・すべての場所」の語を置く。

| 言い方 | おすすめ |
|---|---|
| 誰が来ても・whoever comes | `oluto awa komo, …` |
| 何を言っても・whatever he says | `oluto li juo aja, …` |
| どこに行っても・wherever you go | `oluto tu iko tote epule pupaka, …` |
| どんなに忙しくても・no matter how busy | `oluto peli pio wuje, …` |
| 〜するときはいつも・whenever | `wenute … aloi …` |

主語や目的語になる whoever・whatever（Whoever comes first wins.）は、関係節（提案031）: `awa ta li pusi komo wino.`

### Q5. 〜ば〜ほど・the more … the more

`ipu` + `moli` の節、`moli` の節: `ipu tu moli ito, tu moli wonuto.`（食べれば食べるほど、欲しくなる）。

### Q6. AとBのどちら

`wata A o B` を、1つの名詞として、答えの入る場所に置く: `wata Tokio o Osaka pio moli lase ka?`、`tu laiko wata tia o kupa ka?`

### Q7. そのほか

| 言い方 | おすすめ | 例 |
|---|---|---|
| 〜たり〜たり | `e` でつなぐ | `ito, e pasu liko.` |
| 〜てもむだだ・It's no use 〜ing | 動名詞 + `pio usule` | `kulaiona pio usule.` |
| 会えてうれしい・Nice to meet you | 理由の `pikosu` | `mi pio kulate, pikosu mi mito tu.` |
| 〜をください・A coffee, please | `pilisu, eno/kipo … tote mi!` | `pilisu, eno tia tote mi!` |
| 〜によると・according to | 言う人・物を主語にした `juo` + 節 | `nota juo li pasu taio.` |
| 人を主語にした「〜してもらう」・have my hair cut | する人を主語に（提案030 と同じ）| `somena pasu kato mi upa pote mi.` |
| was made to V | 使役の能動文 | `somena pasu koso li tote ikona.` |
| まるで〜のように・as if | `kasolu` + 節 | `li toko, kasolu li pasu mo eja.` |
| 〜のふりをする・pretend to | `puweto` + `selu` の節 | `li pasu puweto selu pio sike.` |
| 許されている・be allowed to | `kani` | `li kani pasu iko.` |
| neither of them | `pope` + 否定 | `pope lisu pasu no komo.` |

### Q8. 否定と、進行・完了の順

時制 → 相 → `no` → 動詞 の順に決める: `li pasu konu no neo.`（寝ていなかった）、`jeti pinu no ito.`（まだ食べていない。hasn't eaten yet）。翻訳機は前からこの順で出していましたが、「仕様が未確定」という注意をつけていました。注意を消します。

「まだ〜ていない」は、進行（`konu`）ではなく完了（`pinu`）です。まだ終わっていない・起きていないことを言うからです。

## 3. 一緒に直した誤り（文法は変えていない）

- 条件の節がつく疑問文（`If it rains, will you stay?`）は、主節を疑問の語順から戻して読む。
- Which book is larger? が「larger」を落としていた。Has he come? が「持っている」と読まれていた。
- I met her an hour ago の her を「彼女の」と読んでいた。
- 雨が降り始めた を、「降りる」と読んでいた。
- 命令の形（守れ・使え・行け）、話し言葉の終わり方（〜なのよ・〜だからね・〜かい）、話題の「って」（アメリカって広い）を読む。

## 4. 新しい語

- 文法の語 1（`etete`）と、日常語50語（第32弾。一覧は `dictionary/anti_additions.csv` の末尾50行）。
- 既存の語に、日本語と英語の言い方を併記した。語の形・品詞は変えていない。

## 5. 測った結果

対訳文（Tatoeba、CC BY）のうち、未登録語も注意もなく訳せた文の割合。**訳の正しさの割合ではない。**

| | 日本語 | 英語 |
|---|---|---|
| v0.38（調整用 3,000文）| 35.5% | 56.4% |
| v0.39（同じ 3,000文）| 37.6% | 59.5% |
| v0.38（調整に使っていない 2,000文）| 34.4% | 52.8% |
| v0.39（同じ 2,000文）| 36.1% | 55.0% |

伸びは、この提案の言い回しと、第32弾の語・併記を合わせたものです。両方の言語が訳せた文のうち、訳が同じ語の組になったのは、調整用で 868文中148文でした。

## 6. この提案に含まれないもの

- 〜たまま（窓を開けたまま寝た）、〜そうにない、名詞だけの文、Which club do you belong to?（「属する」の語がない）。
- 〜くらい（程度: 泣きたいくらい）は、数のあと以外は含めない。
