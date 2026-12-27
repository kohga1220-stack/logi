# 提案 060: 注意の出ない誤りの直し（その3）

状態: **決定済み**。M1ko の「全て一任する」「おすすめどおりにやって」（2026-12-26 まで）と「さらに自己アップデートを続けて」（2026-12-27）により、Claude が選んで実装した（v0.65）。語は増やしていない。文法の変更もない。仕様は docs/grammar.md §7。

## 1. 何をしたか

Tatoeba の文（docs/review/tatoeba_ids_used.txt にある、調整用の文）から、**未登録の語も注意もないのに意味が違う訳**を乱数の順に820文読んで拾い、直した。直した形は、`tools/grid_check.js` の round3 で、別の語に替えても同じように訳せるかを確かめた。

## 2. 決めたこと

| 形 | 選んだもの | 理由・ほかの案 |
|---|---|---|
| 〜てほしい・〜てもらいたい（相手がない）| `wonuto tu tote komona`（あなたに来てほしい）。疑問は `mi`（来てほしいですか = 私に）| 相手がないと「〜したい」（`wonuto komona`）と同じ形になり、意味が変わる。許可・不要（提案006・059）で `tu`・`mi` を補うのと同じ決まりにそろえた |
| 〜が得意・苦手・お上手 | `pio sukile atute masa`・`pio unise atute …` | 英語の good at・bad at と同じ形 |
| 〜せずにはいられない・can't help 〜ing | `kani no alujo`（日本語）・`kani no sutopo`（英語）+ 動名詞 | 「やめられない」。どちらも「やめる」の語で、別の語になるのは、辞書の対応（やめる = `alujo`、stop = `sutopo`）による |
| どのNも・N は一人もいない | `epule N`・`epule N … no` | 提案027 と同じ |
| go swimming・fishing | `iko pote suwama` | 目的の `pote` + 名詞 |
| I was busy all day. | `ose teia` | be 動詞の後でも同じ |

## 3. 直した主なもの

| 文 | 前（v0.64）| 今 |
|---|---|---|
| It is going to rain. | `lena konu iko tote otuna`（雨が秋へ行く）| `lena putu pao` |
| He is going to fall. | `li konu iko tote otuna`（彼は秋へ行く）| `li putu pao` |
| I don't have a car, but my sister does. | `… patu mi sula topo`（妹はする）| `… patu mi sula oto kala` |
| He'd stolen the money. | `li wutu satilo mopa`（盗むだろう）| `li pasu pinu satilo mopa` |
| He's never told a lie. | `somena nepi juo lija tote li`（誰も彼にうそをつかない）| `li nepi pinu juo lija` |
| My brother put on his coat. | `mi pulata kio li kuta`（現在）| `mi pulata pasu kio li kuta` |
| She sang as she walked. | `…, kasolu li pasu wako`（歩いたように）| `…, wailu li pasu wako` |
| もしかすると彼が来るかも。 | `wenute topo, li mei komo`（するとき、…）| `li mei komo` |
| この国には日本人は一人もいませんでした。 | 注意つきで `Sapanu mana pasu no alo …` | `epule Sapanu mana pasu no alo atute iliu kanuta` |
| 春がやって来た。 | `supila pasu topo`（春がした）| `supila pasu komo` |
| 彼は働きすぎている。 | `pikosu li tui woko, li alo`（働きすぎるので、いる）| `li tui woko` |
| 彼女は勝つと信じている。 | `pipo li wino`（〔私は〕彼女が勝つと信じる）| `li pipo wino` |
| ジョンは次に何をするべきかわからない。 | `mi no weko Sonu sati …`（私には分からない）| `Sonu no weko sati topo wata nete taima ka` |
| 三日したら戻る。 | `ipu topo te teia, letulo`（もし三日をしたら）| `letulo te teia aputi` |
| I waited too long. | 訳せない | `mi pasu mato tui lote taima` |

ほかに、go there・stand for・call（電話する）・is missing・will do・carry on・far from・What … for?・tell A from B・Why is X loved by Y? と、名前は〜って言う・〜と彼に伝えて・いただけませんか・お越しください・〜でよろしいですか・二人とも などを直した。

## 4. 測った結果

- 読んだ820文のほかに、11,919組の日英で、訳が変わった文を全部読んだ（日本語133文・英語159文）。
- 未登録の語も注意もなく訳せた文の割合（**正しさの割合ではない**。調整に使っていない2,000文）: 日本語 46.9% → 47.0%、英語 65.0% → 64.9%。今回は意味の直しなので、割合はほとんど変わらない。
- 11,919組のうち、日本語からの訳と英語からの訳が両方とも注意なしの組（4,671組）で、2つの訳が完全に一致した割合: 15.2% → 15.6%。
- `tools/grid_check.js` に round3-ja（176文）・round3-en（98文）を足した（全部で68個）。落ちた文は 0。もとの66個は、`imp-en` から「Call your brother.」（電話する、に変えたため）の3文を外したほかは、悪くなっていない。
- 直したあとの正しさの割合は、測っていない。

## 5. 残っているもの

- 「私の誕生日は君の誕生日と日が近い」「誰か欲しい人にあげる」「この時計はどうかしたようだ」「気分が悪くて立っていられなかった」
- 春は冬と夏の間にやって来る（主語が落ちる）
- cast me as、made for the restaurant（向かった）、getting back together、played a trick on
- *Won't you come?* は `tu putu komo ka?`（来ますか）になり、誘いの気持ちは出ない
