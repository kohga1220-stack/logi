# 提案 054: 引用が2重の文・N倍の大きさ・N割引き・文頭の過去分詞

状態: **決定済み**。M1ko の「全てお任せで」「おすすめで」（2026-12-26）、「あと15時間作業を続けて」「自己アップデートを続けて」（2026-12-26）により、Claude がおすすめを選んで実装した（v0.59）。語は増やしていない。仕様は docs/grammar.md §7。

## 1. もとになった抜け

提案051 §4 に「含まれないもの」として残していた形。

| 文 | v0.58 | v0.59 |
|---|---|---|
| トムはメアリーが来ると思ったと言った | `Tomu pasu juo Meali komo`（「思った」が落ちる。注意は出ていた）| `Tomu pasu juo li pasu omo Meali komo` |
| この箱はあの箱の2倍の大きさだ | `iliu peka pio kisa`（比べる相手が落ちる。注意は出ていた）| `iliu peka pio to taima seme lase tote teliu peka` |
| この本を1割引きで買った | `pasu puo iliu pupa atute [き?] pa tiwuka` | `pasu puo iliu pupa atute pa pulu pepuka tiwuka` |
| Boiled eggs are good | `pasu poiwo mene eka [are?] [good?]!` | `mene eka ta somena pasu poiwo ta pio kute` |

## 2. 決めたこと

| 場面 | おすすめ（採ったもの）| 選ばなかった案 | 理由 |
|---|---|---|---|
| A は〔S と思った〕と言った | 言った人と思った人は同じ: `A pasu juo li pasu omo S` | 思った人を書かない | 日本語では、主語が1つなら、ふつう同じ人のこと。英語の Tom said he thought … と同じ形になる |
| 主語のない「S と思ったと言った」| `pasu juo pasu omo S` | `mi` などを補う | **省かれた主語は補わない**（M1ko の「おすすめで」、2026-12-27）|
| A は B の2倍の大きさだ | `A pio to taima seme lase tote B` | `kisa`（大きさ）を使う | 「B より2倍大きい」と同じ意味なので、同じ形にする（提案017）|
| N割引き | N0パーセントの割引: `pa pulu pepuka tiwuka` | 語を造る | 提案051 の「N割」と同じ数え方 |
| 文頭の Boiled eggs … | 関係節（提案051 の the broken window と同じ）| `Boil eggs`（命令）と読む | あとに動詞が続けば、命令ではない |

## 3. 測った結果

未登録の語も注意もなく訳せた文の割合。**訳の正しさの割合ではない。**

| Tatoeba の対訳文 | v0.58 日 / 英 | v0.59 日 / 英 |
|---|---|---|
| 調整に使った 3,000文 | 47.2% / 68.6% | 47.2% / 68.6% |
| 調整に使っていない 2,000文 | 46.7% / 65.0% | 46.7% / 65.0% |

- 11,919組で訳が変わったのは、日本語2文だけ（どちらも良くなった）。めったに出ない形で、割合は変わらない。
- `tools/grid_check.js` に2つ足した（全部で59個）: nest-en 21文（v0.58 で 17 落ち → 0）、nest-ja 69文（69 → 0）。もとの57個の結果は変わらない。

## 4. この提案に含まれないもの

- 引用が3重以上の文、内側と外側で主語が違う文（「トムは、彼女が正しいと彼が思ったと言った」）。
- 逆接の入った引用（「疲れたけど大丈夫だと言った」は、「疲れた」が引用の外に出る）。
- used・mashed で始まる文（Used cars are …）。
