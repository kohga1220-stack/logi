# 提案 053: 名前・義理の家族・雨が降る

状態: **決定済み**。M1ko の「全てお任せで」「おすすめで」（2026-12-26）、「あと15時間作業を続けて」「自己アップデートを続けて」（2026-12-26）により、Claude がおすすめを選んで実装した（v0.58）。語は増やしていない。仕様は docs/grammar.md §7。

## 1. もとになった誤り

提案052 のあとに読んだ文で見つけた、注意の出ない誤りの残り。

| 文 | v0.57 | v0.58 |
|---|---|---|
| I met Mr. Hill | `mi pasu mito ina`（丘に会った）| `mi pasu mito Ilu` |
| That's his mother-in-law | `… li mama inute loa`（法律の中の母）| `… li malona mama` |
| 義理の母は元気だ | `[義理?]` | `malona mama pio miwe` |
| 昨晩激しく雨が降りました | `lena inoni pasu teseno …`（降りて行った）| `lena inoni pasu pao …` |
| ここは雪が降りますか | `ili teseno sunoa ka` | `sunoa ili pao ka` |
| She is already back | `li oleti pio naka`（背中だ）| `li oleti pinu letulo` |
| He isn't Chinese | `… Saina lanua`（中国語だ）| `… Saina mana` |
| Please return it by 10 a.m. | `atute pa pulu …`（10時に）| `pipolu pa pulu …`（10時までに）|
| 元気がなくなった | `oleti pio miwe, patu no alo` | `naui no pio miwe` |

## 2. 決めたこと

| 場面 | おすすめ（採ったもの）| 選ばなかった案 | 理由 |
|---|---|---|---|
| 義理の母・mother-in-law | 動名詞 + 名詞: `malona mama`（結婚による母）| ① `mama inute loa` ② 新しい語 | ①は「法律の中の母」で通じない。②は、父・母・兄弟・子で8語ほど要る。`malona`（結婚）を前に置けば、全部同じ形で言える。`suwama puma`（swimming pool）と同じ並べ方 |
| Mr. Hill・Ms. King・Dr. Black | 敬称のあとの大文字の語は、いつも名前として音にする | 名詞・形容詞の意味で訳す | 敬称のあとに来るのは名前だけ。音にしたことは、これまでどおり注意で知らせる |
| 雨・雪 が降ります | `pao`（降る・落ちる）| `teseno`（降りる）| 「降りました」は、降る と 降りる の両方の形。主語が雨・雪なら 降る |

ほかに、pick on me（`onamo`）、What are you driving at?（`mino`）、have had it with、keep a dog（`oto`）、今に後悔する（`someti`）、帰っておいで、〜が無駄だった、〜したいものだ、家にエアコンを付けてもらった（場所の「に」）を直した。

## 3. 測った結果

未登録の語も注意もなく訳せた文の割合。**訳の正しさの割合ではない。**

| Tatoeba の対訳文 | v0.57 日 / 英 | v0.58 日 / 英 |
|---|---|---|
| 調整に使った 3,000文 | 47.2% / 68.7% | 47.2% / 68.6% |
| 調整に使っていない 2,000文 | 46.7% / 65.0% | 46.7% / 65.0% |

- 英語の0.1ポイントの低下は、Mr. Hill などを名前にして、「音にした」という注意が出るようになったため。
- 11,919組で訳が変わったのは、日本語7文・英語6文。目で見て、悪くなった文はなかった。
- `tools/grid_check.js` の57個の結果は変わらない。
- 直した文は、提案052 §3 で読んだ200文と、その続きから取った。**この版の正しさは、新しい文では測っていない。**

## 4. この提案に含まれないもの

- 呼びかけと主語の区別（「トム、着いたよ」は、トムが着いたとも、トムに言っているとも読める）。
- 敬称のない、ふつうの名詞と同じ形の名前（King is here.）。
- see that …、lose heart、fair mark、read several ways、fly for one's life。
- もっと〜させたい の副詞の位置、「食べる用意ができている」。
