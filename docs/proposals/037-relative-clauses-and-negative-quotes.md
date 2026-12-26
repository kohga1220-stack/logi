# 提案 037: 関係節・否定の「と」・誰も〜ない・形容詞の文型

状態: **決定済み**。M1ko の「全てお任せで」「おすすめで」「自己アップデートを続けて」（2026-12-26）により、Claude がおすすめを選んで実装した（v0.43）。文法の語も、辞書の語も増やしていない。仕様は docs/grammar.md §7「関係節の補い・否定の と・誰も〜ない」を参照。

作業は、M1ko の「claude codeの作業をあなたが引き継いで」「次の5時間あなたが作業をして」（2026-12-26）により Duet が行った。

## 1. 何が足りないか

新しい日英の日常文を約540文書いて訳を1文ずつ読み、辞書の形容詞すべてを、日英それぞれ20〜25の文型に入れて点検した。意味の違う訳と、訳せない基本の型が見つかった。

| 原文 | v0.42 まで | v0.43 |
|---|---|---|
| 彼は来ないと思う。 | `ipu li no komo, li omo.`（来なければ、思う）| `omo li no komo.` |
| 私は誰も知らない。 | `awa no mo mi.`（誰も私を知らない）| `mi no mo awa.` |
| 何も食べていない人がいる。 | `… no alo.`（人がいない）| `mana ta li no ito aja alo.` |
| 私は先生に褒められて嬉しかった。 | `… titusa pasu pio kulate.`（先生が嬉しい）| `… mi pasu pio kulate.` |
| 起きたら雪が積もっていた。 | `ipu oko, …`（もし起きれば）| `wenute pasu oko, …` |
| 一日中テレビを見ていた。 | `… epule teia.`（毎日）| `… ose teia.` |
| The book you gave me was good. | 訳せない | `pupa ta tu pasu kipo ta tote mi pasu pio kute.` |
| I have two hundred books. | `to [hundred?] pupa` | `mi oto to kupulu pupa.` |
| Three years ago, there was a castle here. | 訳せない | `kasuma ili pasu alo te ila pipolu.` |
| It is dangerous to swim there. | 訳せない | `suwimona teli pio tene.` |

## 2. 決めたこと

| 場面 | おすすめ（採ったもの）| 選ばなかった案 |
|---|---|---|
| 〜ないと + 思う・言う・答える など | 否定の文を、思う・言う の中身にする | 条件（〜なければ）と読む。「早く行かないと遅れる」は、これまでどおり条件 |
| 私は誰も〜ない（他動詞）| 誰も は目的語（`awa` を動詞のあと）| 誰も を主語にする |
| 〜たら + 過去の文 | `wenute`（〜たとき）。もし・のに・だろう があるとき、安かったら・私だったら は、これまでどおり `ipu` | いつも `ipu` |
| 〜られて + 気持ちや結果 | 受けた人が主語。言っていなければ、主語を置かない | した人を引き継ぐ |
| この本は難しくて読めない | は の語は、後ろの節では目的語 | 主語（本が読めない）|
| 昨日は疲れた | `pasu` を付け、it にあたる `li` は置かない | `li pio tilete jesutea` |
| 帰ろうと思う / 食べようとした | `pulao letulona` / `pasu tolo itona` | 新しい語 |
| 一日中・all day | `ose teia`（まる一日）| `epule teia`（毎日 と区別できない）|
| the man standing near the door | `mata ta li tato …`（who is を補う）| 動名詞の修飾を新しく作る |
| the book you gave me | `pupa ta tu pasu kipo ta tote mi`（空いた所に `ta`、受け手は `tote`）| - |
| turn down the music / run out of milk / as far as I know | `koso musa kue` / `naui no oto miluka` / `mi omo …`（ある語で言い換える）| 熟語を1語で足す |

## 3. 測った結果

`tools/grid_check.js` に、形容詞の点検（`adj-en`・`adj-ja`）を足した。語か印が落ちた文の数:

| | 文の数 | v0.42 | v0.43 |
|---|---|---|---|
| 英語の形容詞 × 25の文型 | 11,350 | 507 | 73 |
| 日本語の形容詞 × 23（な形容詞は20）の文型 | 7,348 | 588 | 42 |

ほかの6つの点検（約7.6万文）は、v0.42 と同じか、わずかな増減（語の点検で英語 39→37、日本語 316→317）。

自分で書いた日常文（日英各100文。直しの途中では中身を見ていない）のうち、未登録語も注意もなく訳せた文は、日本語93%・英語97%（v0.42 は93%・96%）。**どれも訳の正しさの割合ではない。** この版の直しは、注意が出ないまま意味の違っていた訳が中心なので、この割合にはほとんど表れない。

## 4. この提案に含まれないもの

- 省かれた主語を補うかどうか（提案034 §5。M1ko が決める）。「彼は来ないと思う」の思う人も、いまは置かない。
- 「明日か明後日」の か、「隣に座る」の 隣（前の語がないとき）。
- `awa`（誰でも）と `no` で「誰も〜ない」を表すこと自体は、提案025のまま。
