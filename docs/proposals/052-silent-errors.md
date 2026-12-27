# 提案 052: 注意の出ない誤りの直し

状態: **決定済み**。M1ko の「全てお任せで」「おすすめで」（2026-12-26）、「あと15時間作業を続けて」「自己アップデートを続けて」（2026-12-26）により、Claude がおすすめを選んで実装した（v0.57）。語は増やしていない。仕様は docs/grammar.md §7。

## 1. もとになった誤り

これまで測ってきた「未登録の語も注意もない文の割合」には、**注意が出ないのに意味が違う訳**が出ない。そこで、これまで使っていない Tatoeba の対訳文から1,500組を無作為に選び、注意の出ない訳を順に読んで、同じ型で繰り返しそうな誤りを拾った。

| 文 | v0.56 | v0.57 |
|---|---|---|
| 彼女はコンサートへいった | `li pasu juo …`（言った）| `li pasu iko tote konusa` |
| 日本では地震がよく起きます | `ijuta poni oko …`（目を覚ます）| `ijuta opi apo atute Sapanu` |
| 今私のこと呼んだ？ | `pasu topo mi, e pasu kolo ka`（私をして、呼んだ）| `naui pasu kolo mi ka` |
| お釣りは取っておいて | `teko nisina`（魚釣り）| `teko mopa ta li pasu lemeno`（残ったお金）|
| 朝御飯ができています | `putika pasu komo`（来た）| `putika pio lipe` |
| 鍵がないと。 | `kia.`（後ろが落ちる）| `kia pio nese` |
| I suspect Tom and Mary are broke | `… e somena puleko Meali`（だれかが壊す）| `… e Meali no oto mopa` |
| Camels are often used to travel | `somena opi poluli tupapo …`（昔は旅した）| `somena opi juso mene kamisa pote tupapona …` |
| There were a good many people | `kute mene mana`（よい人がたくさん）| `mene mana` |

## 2. 決めたこと

| 場面 | おすすめ（採ったもの）| 選ばなかった案 | 理由 |
|---|---|---|---|
| もう少しで・危うく 〜するところだった | `noki pasu V` | `suni` も残す | `noki`（nearly）だけで「しなかった」が伝わる。英語の nearly fell（`noki pasu pao`）と同じ形。almost は、これまでどおり `elumi` |
| is broken（人が出てこない）| `sanelo`（故障する）| `somena puleko` | だれかが壊したとは言っていない。`by Tom` があれば、これまでどおり `Tomu pasu puleko …` |
| 事故・地震・問題 が起きる | `apo`（起こる）| `oko`（起きる・目を覚ます）| 日本語の「起きる」は2つの意味を持つ。主語の名詞で分ける |
| pick me up・迎えに行く | `iko pote welukona` | `piko`（拾う）| 人を迎えることと、物を拾うことは別。`pick up the pen` は `piko` のまま |
| in a week・in an hour | `inute pa wika` | 数を落とす | 「1週間で」の長さが消える |
| be broke | `no oto mopa` | 語を造る | 既存の語で言える |
| be used to V（道具・手段）| `somena juso … pote Vna` | `poluli`（昔は〜した）| used to cook（昔は料理した）、is used to cooking（慣れている）と分ける |
| 〜ないように。（文の終わり）| 禁止: `no V!` | `kasolu no V` | 人に言う決まった形 |
| 〜からだ。（文の終わり）| `pikosu …`（わけだけの文）| 後ろに `pio` を残す | 主節がないので、つなぐ相手がない |

ほかに、〜をやる（あげる）、〜の面倒を見る、〜と決心する、〜とは驚きだ、腹を抱えて笑う、恋人の意味の彼女、ring（電話する）、turn down the TV、short cut、as a matter of fact、keep the change、I'm done with などを、それぞれの意味に直した。

## 3. 測った結果

未登録の語も注意もなく訳せた文の割合。**訳の正しさの割合ではない。**

| Tatoeba の対訳文 | v0.56 日 / 英 | v0.57 日 / 英 |
|---|---|---|
| 調整に使った 3,000文 | 47.2% / 68.7% | 47.2% / 68.7% |
| 調整に使っていない 2,000文 | 46.6% / 65.0% | 46.7% / 65.0% |

- 11,919組で訳が変わったのは、日本語24文・英語21文。目で見て、悪くなった文はなかった。
- `tools/grid_check.js` に2つ足した（全部で57個）: silent-en 75文（v0.56 で 59 落ち → 0）、silent-ja 95文（67 → 0）。直した形を集めた点検なので、初めて見る文の成績ではない。もとの55個の結果は変わらない。

### 直したあとに読んだ結果

直しに使っていない並びの続き（1,201番目から）で、**注意の出ない訳**を日英100文ずつ、v0.57 で読んだ。意味が違うと数えたのは、**日本語 14文・英語 11文**。

- 判定したのは、この直しをした Claude 自身で、元の文を見ながら読んだ。訳だけを先に読む点検（[第1回、v0.51](../review/translation_check_v051.md)）とは、読み方も、読んだ人も、文も違う。**第1回の18%と比べて、良くなった・悪くなったとは言えない。**
- 分母は注意の出ない訳だけ。注意の出た訳（日本語・英語とも、読んだ範囲で3〜5割）は入っていない。
- 不自然でも言いたいことが伝わる訳は、違うと数えていない。境目の文があるので、2〜3文の幅はある。
- この200文は、まだ直していない。

## 4. この提案に含まれないもの（読んで見つけた残り）

- 日本語: 〜と比べる前後の主語、呼びかけ（「トム、着いたよ」が、トムが着いた になる）、〜するのを見て取る、「今に」（そのうち）、「元気がなくなる」、「無駄だった」の主語、「帰っておいで」、〜の考えでは、もっと〜させたい の副詞の位置。
- 英語: pick on・drive at・lose heart・have had it with などの慣用句、see that … の形、Mr. Hill のように名前がふつうの名詞と同じ形のもの、keep a dog、a fair mark、read several ways。
- 「食べる用意ができている」（`komo` になる）と、義理の母（mother-in-law）。
