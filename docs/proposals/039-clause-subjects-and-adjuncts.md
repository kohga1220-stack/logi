# 提案 039: 節のつなぎと主語・述語に付く語・受け身や使役の続き

状態: **決定済み**。M1ko の「全てお任せで」「おすすめで」「自己アップデートを続けて」（2026-12-26）により、Claude がおすすめを選んで実装した（v0.45）。文法の語も、辞書の語も増やしていない。仕様は docs/grammar.md §7「節のつなぎと、述語に付く語」を参照。

作業は、M1ko の「claude codeの作業をあなたが引き継いで」「次の5時間あなたが作業をして」（2026-12-26）により Duet が行った。

## 1. 何が足りないか

提案038で、決まった言い方を1つずつ直しても、初めて見る文は良くならないと分かった。そこで、つなぎの言葉・主語の置き方・時や場所の語を、述語の型と機械で掛け合わせた。語が全部出ていても主語が入れ替わっている文を数えられる。

| 原文 | v0.43 | v0.45 |
|---|---|---|
| トムはメアリーが来るたびに、泣いた。 | `wenute Tomu komo Meali, …`（トムが来る）| `wenute Meali komo, Tomu aloi pasu kulaio.` |
| 三年前、彼は学生だった。 | 三年前 が落ちる | `li pasu pio sutua te ila pipolu.` |
| 彼は東京で医者だ。 | 東京 が落ちる | `li pio toka atute Tokio.` |
| 静かなとき、勉強する。 | `sutuko kue [とき?].` | `wenute pio kue, sutuko.` |
| 彼女が結婚すると聞いて、驚いた。 | 結婚する が落ちる | `pikosu pasu oo li malo, pio sulupe.` |
| この寺は五百年前に建てられた。 | 五百年を年号と読む | `… pe kupulu ila pipolu.` |
| Because Mary came, Tom had to work. | `… Tomu pasu oto tote soja.` | `… Tomu masi pasu woko.` |
| The book I want to read is here. | `pupa ta mi wonuto ta tote lotona …` | `pupa ta mi wonuto lotona ta ili alo.` |
| トムはメアリーに行かせたい。 | `Tomu [い?] ta li pasu koso …` | `Tomu wonuto kosona Meali tote ikona.` |
| 友達に本を貸してもらったことがある。 | `lenutona pupa tote pulena alo.` | `pulena pinu lenuto pupa pote mi.` |
| The book Tom bought is expensive. | `pupa Tomu pasu puo [is?] [expensive?].` | `pupa ta Tomu pasu puo ta pio ekepe.` |

## 2. 決めたこと

| 場面 | おすすめ（採ったもの）| 選ばなかった案 |
|---|---|---|
| 名詞の述語に付く時・場所・期間 | 文の最後に置く（動詞の文と同じ）| 落として注意を出す |
| たため、 | `pikosu`（ので と同じ）| 新しい語 |
| 〜限り・as long as + 節 | `wailu` | `ipu` |
| 〜たびに | `wenute …, … aloi` | - |
| 百年前・三百年後 | 100の倍数に 前・後 が続くときは期間 | いつも年号 |
| 〜と聞く・聞いた | 思う・言う と同じに、節を中身にする | - |
| 〜たいもの・what I want to buy | `sina ta mi wonuto puona ta` | `… wonuto ta tote puona` |
| 彼は父が医者だ | `li pama pio toka`（彼の父は）| 父 を落とす |
| 〜なさいと言う | 間接命令（`sati`）| 言葉をそのまま引く |
| 〜に褒められたい・want to be praised by X | `wonuto` + する人 + `tote` + 動名詞 + 本人: `Meali wonuto Tomu tote pelesona li.` | 受け身の動名詞を新しく作る |
| 使役 + たい・つもり | `wonuto kosona …`、`pulao kosona …` | `koso` だけにして、たい を落とす |
| 行かされた・食べさせられた | させた人（なければ `somena`）を主語にした `koso` | - |
| 〜てもらうつもりだ・〜てもらおう | `pulao` + する人 + `tote` + 動名詞 | - |
| 母に手伝ってもらって、終わらせた | 終わらせたのは母ではないので、母を引き継がない | 前の節の主語を引き継ぐ |
| The first thing I did was V | `mi pusi pasu …`（まず〜した）| - |
| at five every morning | `atute ula pe` | `atute pe` |

## 3. 測った結果

`tools/grid_check.js` に9つの点検を足した。落ちた文、主語がずれた文の数:

| 点検 | 文の数 | v0.43 | v0.45 |
|---|---|---|---|
| clause-ja（つなぎ × 主語の置き方）| 2,436 | 1,656 | 0 |
| clause-en | 3,552 | 552 | 16 |
| adjunct-ja（時や場所 × 述語の型）| 1,560 | 203 | 6 |
| adjunct-en | 1,710 | 174 | 0 |
| rel-ja（関係節 × 主節での役割）| 255 | 25 | 1 |
| rel-en | 270 | 67 | 2 |
| voice-ja（受け身・使役 × 続く形）| 201 | 80 | 0 |
| voice-en | 219 | 35 | 0 |
| benefit-ja（もらう・くれる × 続く形）| 152 | 32 | 0 |

点検の文を見ながら直したので、この数は、初めて見る文の成績ではない。初めて見る文では、節が2つ以上ある文を中心に、直す前に読んで、意味が保たれていたのは次のとおり（Duet の判断。文も判断も道具の作り手による）:

| | 文の数 | v0.43 | v0.45（途中の版）|
|---|---|---|---|
| 日本語 | 70 | 47 | 59 |
| 英語 | 30 | 24 | 26 |

そのあと、ふだんの短い文を200文新しく書いて、直す前に読むと、意味が保たれていたのは日本語 84/100、英語 90/100だった。見つかった誤りは、この版で直せるものを直した。直したあとの読み直しは、初めて見る文の成績には数えない。

提案038の決まった言い方の直しでは、初めて見る80文の訳が1文も変わらなかった。文型を掛け合わせて直すほうが、初めて見る文に効いた。

## 4. この提案に含まれないもの

- 省かれた主語を補うかどうか（提案034 §5。M1ko が決める）。
- 通り過ぎる・味噌汁 など、辞書にない語。
- 「友達と忙しい」のように、形容詞の述語に付く「と」。
