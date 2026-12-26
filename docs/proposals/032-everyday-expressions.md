# 提案 032: 日常の言い回し（〜ようだ・〜だけ・机の上の本・could・感嘆文など）と日常語50語

状態: **決定済み**。M1ko の「全てお任せで」「おすすめで」「あと15時間作業を続けて」「自己アップデートを続けて」「あとしばらく並行してAntigravityへの指示は出さずにあなたでやって」（2026-12-26）により、Claude がおすすめ（下の表の「おすすめ」）を選んで実装した（v0.38）。仕様は docs/grammar.md §7「日常の言い回し」を参照。

## 1. 何が足りないか

v0.37 で、対訳文（Tatoeba）3,000文を訳すと、未登録語も注意もなく訳せたのは、日本語 23.0%、英語 36.8% でした。訳せない文を調べると、次の3つに分かれました。

1. **語がないのではなく、別の言い方で引けないだけ**（ケーキ・女性・男 など、日常の言い方が辞書の見出しと違う）
2. **日常語が本当にない**（物語・冗談・他の・似合う など）
3. **言い回しの決めごとがない**（〜ようだ、机の上の本、どちらが好きか、could、感嘆文 など）

## 2. 提案（語）

| 案 | 内容 |
|---|---|
| A | 足りない言い方を、すべて新しい語にする |
| **B（おすすめ）** | 既にある語と同じ意味なら**併記**する。無いものだけを新しい語にする（1回50語まで）|

B なら、同じ意味の語が増えません（WORKFLOW §2 手順1）。日本語の言い方を224（既存の183語）、英語の言い方を134（124語）、既存の語に併記しました。語の形・品詞は変えていません。新しい語は50語です（一覧は `dictionary/anti_additions.csv` の末尾50行）。

- 動作の名詞（運転・勉強・助け）は、**動名詞**を使う。新しい名詞は作らない: 運転ができる → `kani tulao`、the smell → `sumeona`、his help → `li elupona`。
- どちら・どれ・which は `wata`。使い分ける語は作らない。

## 3. 提案（言い回し）

### Q1. 〜ようだ・〜らしい・〜みたいだ・look/seem

| 案 | 内容 | 例 |
|---|---|---|
| **A（おすすめ）** | 見たようす = `simo` + 形容詞・名詞・動名詞。伝え聞き = `lisu juo` + 節 | 病気のようだ → `li simo sike.` 雨が降るそうだ → `lisu juo lena pao.` |
| B | 推量の `mei`（かもしれない）で済ませる | `li mei pio sike.`。見た目なのか想像なのか分からない |

### Q2. 体や気持ちの変化（疲れる・怒る）と、結果の状態

| 案 | 内容 | 例 |
|---|---|---|
| **A（おすすめ）** | 変化は `pekomo` + 形容詞、状態は `pio` + 形容詞 | got angry → `li pasu pekomo ane.` 疲れた → `li pio tilete.` |
| B | 動詞を1つずつ作る | 語が増える |

見つかる・決まる のように「誰が」を言わない自動詞で、辞書に他動詞しかないものは、`somena` を主語にする: 鍵が見つかった → `somena pasu paino kia.`（受け身の直し方と同じ。提案030）。

### Q3. 机の上の本・the book on the desk

| 案 | 内容 | 例 |
|---|---|---|
| **A（おすすめ）** | 前置詞句を、名詞の後ろに置く | `pupa onute tesuka pio ole.`（机の上の本は古い）|
| B | 関係節にする | `pupa ta li alo onute tesuka`。長い |

「〜への手紙」「〜からの手紙」「〜についての本」「髪の長い女の子」の英語（with long hair）も同じです。

### Q4. 比べる・好き

- 夏より冬が好き → `laiko winapa moli tanute sumela`（主語があるとき）。どの教科が好き → `laiko wata sumusa ka`。
- ずっと大きい・much larger → `suti pio moli lase`。〜より速く走る → `lano moli pasuti tanute …`。
- 三歳年上・three years older → 差を、文の最後に置く: `sula pio moli ole tanute mi te ila.`
- もっと多くの・more + 名詞 → `moli` + 名詞: `li oto moli pupa tanute mi.`

### Q5. 二重の主語・〜が必要だ・〜が上手だ

象は鼻が長い → `eleka nosa pio lote.`（象の鼻が長い）、友達が多い → `oto mene pulena`、お金が必要だ（私は）→ `nijo mopa`、歌が上手だ → `pio sukile atute soma`。

### Q6. 限る・もう〜ない・立場・原因

| 言い方 | おすすめ |
|---|---|
| 〜しか〜ない・nothing but・only | `onuli` |
| もう〜ない・no longer | `naui no` |
| 〜として・as a teacher・like a bird | `kasolu` + 名詞 |
| 〜にとって | `pote` |
| 〜のせいで・〜のおかげで・because of | `pikosu` + 名詞句 |
| 〜すぎて…ない・too … to・enough to | `tui` / `nipi` + `pote` + 動名詞 |
| 昔は〜した・used to | `poluli pasu` |
| anything but（まったく〜でない）| `no` |

### Q7. could・I wish

| 言い方 | おすすめ | 例 |
|---|---|---|
| could（できた）| `kani pasu` | I couldn't sleep. → `mi kani pasu no neo.` |
| could be（かもしれない）| `mei` | He could be sick. → `li mei pio sike.` |
| if 〜, … could | `kani wutu` | `ipu mi wutu pio lise, mi kani wutu puo li.` |
| I wish S（事実と違う願い）| `weso` + 節（節に `wutu`）| I wish I were rich. → `mi weso mi wutu pio lise.` |

〜たらいいな（かなうかもしれない願い）は、これまでどおり `opo` + 節（提案031）です。

### Q8. 呼びかけ・謝り・感嘆文・省略

- 呼びかけは文の頭に置き、読点で切る: `Tomu, mi pio wuje.`（I'm busy, Tom.）
- Sorry, … は `moke, …`。Oh・Hey・Well などの声は訳さない。
- 感嘆文（How …! / What a …!）は `peli` + 形容詞にし、文末を `!` にする: `tu peli pio kaie!`、`peli piete pulaua!`
- We will go, but he won't. は、動詞を補う: `misu putu iko, patu li putu no iko.`

### Q9. 目的語の「に」・多義の動詞

- 会う・乗る・入る・触る の「に」は、前置詞なしの目的語: 彼に会った → `pasu mito li`、バスに乗った → `pasu laio puwa`、君に会いたい → `wonuto mitona tu`。
- かける・出す・ひく・とる・入れる のような多義の動詞は、前の名詞で意味を選ぶ: 電話をかける → `pono`、風邪をひく → `leso kolata`、写真を撮る → `teko popa`、お茶を入れる → `meko tia`。**合う動詞が辞書にないときは、未登録語として見せる**（近い語で間違って訳さない）。英語の熟語（give up・look for など）も同じ。

### Q10. 世紀・時刻・期間

19世紀 → `senuka pa pulu ja`（単位 + 数 = 暦）、2:30 → `ula to minuta te pulu`、長い間・for a long time → `lote taima`（前置詞なし）。

## 4. 一緒に直した誤り（文法は変えていない）

- 「箱に本を入れた」を「入ることができた」と読んでいた（v0.36 からの誤り）。同じ形の動詞が辞書にあるときは、可能形と読まない。「旗を立てた」も、合う動詞がないので未登録として見せる。
- 「三日間寒かった」の「三日間」が落ちていた。
- 「彼は親切だ」を名詞の `kaia`（親切）で訳していた → 形容詞の `kaie`。
- Open the door.（形容詞と同じ形の動詞で始まる命令）、Everybody …、There are many …（辞書にない名詞）が「未対応の文型」になっていた。

## 5. 測った結果

対訳文（Tatoeba、CC BY）のうち、未登録語も注意もなく訳せた文の割合。**訳の正しさの割合ではない。**

| | 日本語 | 英語 |
|---|---|---|
| v0.37（調整用 3,000文）| 23.0% | 36.8% |
| v0.38（同じ 3,000文）| 35.5% | 56.4% |
| v0.37（調整に使っていない 2,000文）| 23.2% | 37.3% |
| v0.38（同じ 2,000文）| 34.4% | 52.8% |

日本語と英語の両方が訳せた文のうち、訳が同じ語の組になったのは、調整用で 798文中139文 でした。残りは、対訳の言い方の違い（I / 主語の省略 など）と、訳の誤りの両方を含みます。割合は分けて測っていません。

## 6. この提案に含まれないもの

- 〜たり〜たり、疑問詞 + ても（whatever・wherever）、名詞だけの文、instead of・in front of、have + 物 + 過去分詞、比べる疑問文（Which is larger, A or B?）。
- 第32弾の語の候補（後で・約・目指す など）。
