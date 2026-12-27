# 提案 062: 道具の「で」・わけの「で」・分詞で始まる文と、第39弾の50語

状態: **決定済み**。M1ko の「全て一任する」「おすすめどおりにやって」（2026-12-26 まで）と「さらに自己アップデートを続けて」（2026-12-27）により、Claude が選んで実装した（v0.67）。既存の語は変えていない。仕様は docs/grammar.md §7。

## 1. もとになった抜け

- 提案034・035 に「道具の「で」（`atute`）と英語の with（`witute`）が別の訳になる」と残していた。`kato atute naipa` は「ナイフのところで切る」と読める。
- 提案061 の続きとして、調整用の文（docs/review/tatoeba_ids_used.txt）を乱数の順に通し番号 2010〜2889 まで読み、**未登録の語も注意もないのに意味が違う訳**を直した。

## 2. 決めたこと

「で」は、日本語では1つの助詞だが、意味が分かれている。英語で別の前置詞になるところは、Logi でも分ける。

| 形 | 選んだもの | 理由・ほかの案 |
|---|---|---|
| 道具・材料の「で」（ナイフで・手で・ペンで）| `witute` | 英語の with と同じ。日英で同じ訳になる。`juso`（使う）の節にする案は長い。`atute` のままの案は、場所と区別できない |
| 〜でいっぱい・〜で覆われている | `witute`: `luma pio pule witute mana.` | full of・covered with。前は「人のところで」だった |
| わけの「で」（病気で・雪で・寒さで）| `pikosu` + 名詞: `tulena pasu telo pikosu sunoa.` | because of と同じ。*die of*・*shiver with cold* も同じ形にする。事故で・火事で は、場所や出来事とも読めるので `atute` のまま |
| 値段の「で」（5ドルで）| `pote`: `puo pupa pote pe tokapa.` | for five dollars と同じ |
| 場所・乗り物・電話・言語の「で」 | `atute`（変えない）| これまでどおり |
| 〜でできている | `somena meko` N `pulomute` 材料 | 受け身を使わない決まり（v0.17）に合わせる |
| 日曜日でも働く・日本でも人気だ | `olusi`: `li olusi woko onute sunuta.` | 前は「日曜日だが働く」（`sunuta, patu woko`）だった |
| 私は行こう・私が払いましょう | `mi putu` + 動詞 | 前は `mi iko!`（命令の形）。「私たちは行こう」は `misu` のまま |
| How many people came? | 数を聞く語も主語の位置: `aua mene mana pasu komo ka?` | 前の `mene mana aua pasu komo ka?` は「どうやって来たか」と読める |
| Which window was broken?・Who was elected? | `somena pasu` V + 聞く語 + `ka` | 動作主を言わない受け身と同じ |
| Seeing me, he ran away. | `When`・`While`・`Because`・`After` の節にする: `wenute li pasu sio mi, li pasu esako.` | 前は命令文 `sio mi, …!` だった。sick・knowing・being などは「わけ」、having + 過去分詞は「あと」、walking・listening などは「間」、ほかは「とき」。**どれになるかは動詞で決めているので、文によっては外れる** |
| 彼に賞が与えられた・彼は賞を与えられた | `somena pasu kunano oala tote li.` | 前は「彼が与えた」だった |
| 食べてみたら？・休んではどうですか | `sati` + 動詞 | 勧めの should と同じ（〜たほうがいい と同じ形）|
| so far・until now・これまで | `utilu naua` | |

## 3. 第39弾（50語）

Tatoeba の対訳文に残る未登録語から選んだ（考慮・イメージ・救急車・避難所・子供時代・平均・記念日・害・指導者・やる気・直面する・社会的な・不可欠な・毎日の・腐った・裸足で など）。50語とも `tools/coin_words.py` で造語し、出典に日本語の例文の番号を付けた。既存の語は変えていない。確かめは `python tools/overlap_check.py --all-new 50 --table` と `python tools/check_sources.py --last 50`（注意 0行）。

重なりの表で「強い重なり」と出た語のうち、意味の近いものの判断:

| 新しい語 | 近い既存語 | 判断 |
|---|---|---|
| 考慮 `wonana` | 考え `aita`、遠慮 `losuta` | 別。よく考えに入れること。「考え」は中身 |
| イメージ `imaka` | 絵 `pika` | 別。心の中の像や印象の形 |
| 信念 `jelona` | 信用 `tukusa`、意見 `poka` | 別。固く信じている考え |
| 子供時代 `nilaja` | 子供 `silupa` + 時代 `uka` | 2語でも言えるが、「子供の頃の夢」のように名詞の前に置くので1語にした |
| ダンサー `tawopa` | 踊り `tanusa` | 別。踊る人 |
| 平均 `apela` | 標準 `satana` | 別。計算した値 |
| 記念日 `anipa` | 記念 `memola` | 別。毎年来る日 |
| 害 `aluwa` | 障害 `tijana`、怪我 `inila` | 別。悪い影響の全体 |
| 寒さ `nojula` | 風邪 `kolata`（cold）| 別。英語の cold が2つの意味を持つだけ |
| やる気 `motawa` | 動機 `mopipa` | 別。動機は理由、やる気は気持ち |
| 投函する `posapo` | 送る `seno` | 別。ポストに入れる動作 |
| さらす `okijo` | 陳列する `uwuso` | 別。守りのない所に置く |
| 割り当てる `ojiko` | 任せる `eneno`、指定する `tesimo` | 別。分けて渡す |
| 直面する `pamo` | 対立する `kowulo`、顔 `pesa` | 別。困難に向き合う |
| 肉体的な・太りすぎの・腐った | 太った `pake`、悪い `male` | 別 |
| 不可欠な `eseke` | 必要な `nese`、重要な `ime` | 別。欠けると成り立たない |
| いらいらした `iliwe` | 怒った `ane` | 別。怒りより弱い |

残りは、漢字や音の一部が同じだけ。**ボールペン**は、前に「`pena`（ペン）と重なる」として外していたので語にせず、ペンと同じ `pena` で訳す（ボールペン・万年筆とも）。

## 4. 直した主なもの

「前」は、v0.66 を動かして確かめた訳。

| 文 | 前（v0.66）| 今 |
|---|---|---|
| 部屋は人でいっぱいだ。 | `luma pio pule atute mana` | `luma pio pule witute mana` |
| 病気で学校を休んだ。 | `pasu no iko atute wisisa tote sukula` | `pasu no iko pikosu wisisa tote sukula` |
| 日曜日でも働く。 | `sunuta, patu woko`（日曜日だが）| `olusi woko onute sunuta` |
| トムはまだ起きている。 | `Tomu jeti konu oko`（起き上がる）| `Tomu naui konu no neo`（今は寝ていない）|
| 何が起きているの？ | `wata konu oko ka`（起き上がる）| `wata konu apo ka` |
| ここにいてほしい。 | `alo atute ili, e wonuto`（いて、そして欲しい）| `wonuto tu tote suteona atute ili` |
| チーズは牛乳でできるんだよ。 | `kani topo tisa atute miluka`（〜することができる）| `somena meko tisa pulomute miluka` |
| 彼は賞を与えられた。 | `li kani pasu kunano oala`（与えることができた）| `somena pasu kunano oala tote li` |
| Seeing me, he ran away. | `sio mi, li pasu esako!`（命令）| `wenute li pasu sio mi, li pasu esako` |
| How many people came? | `mene mana aua pasu komo ka` | `aua mene mana pasu komo ka` |
| I want to live here. | `mi ili wonuto lipona` | `mi wonuto lipona atute ili` |
| May comes after April. | `mei komo aputi monata ku!`（〜かもしれない）| `monata pe komo aputi monata ku` |

*Being tired,*・*become / get + 形容詞*（want to become famous）・*Just wait.*・*If it rains I will …*（カンマなし）は、訳せずに未登録の語として残っていたのを直した。

## 5. 測った結果

- 11,919組の日英で、v0.65 と訳が変わった文を全部読んだ（v0.66 の分を含む）。未登録の語か注意が増えたのは2文（「間に誤解がある」「静かにしていましょう。」。意味は悪くなっていない）。
- 未登録の語も注意もなく訳せた文の割合（**正しさの割合ではない**。調整に使っていない2,000文）: 日本語 47.6% → 47.8%、英語 65.6% → 66.0%。
- 11,919組のうち、日英の訳が両方とも注意なしの組（4,974組）で、2つの訳が完全に一致した割合: 15.9% → 16.4%。
- `tools/grid_check.js` に round5-ja（69文）・round5-en（51文）を足した（全部で72個）。同じ型の**別の文**で確かめる検査で、v0.66 で落ちた 56文・24文が、どちらも 0 になった。足した直後には *Just wait.*・*Having read the book,* の2つの型に効いていないことが見つかり、直した。
- 直したあとの正しさの割合は、測っていない。

## 6. 残っているもの

- 分詞構文の「間・とき・わけ」の選び分け（動詞の表で決めている）
- 冬には枯れる植物もある、とてもそこまで手が回らない、何か腐った臭いがする、結婚してるって本当？
- I called my brother Ken、He is inside、The can is empty、judging from
- 「事故で」「火事で」を、わけと読むか場所と読むか
