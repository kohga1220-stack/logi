# 訳の正しさの点検 第8回（v0.74）

v0.73（[提案068](../proposals/068-same-as-and-remaining-forms.md)）と v0.74（[提案069](../proposals/069-letter-names-and-conversation-leftovers.md)）で、会話の訳がどれだけよくなったかを、直した本人でない担当（Duet）が、新しい文で調べた記録です。

## 1. 決まり（訳を見る前に固定）

この節は、点検する文を1つも訳していない時点で書き、コミットした。書いていないことは、[第7回](translation_check_round7.md) §1 と同じ（読みも判定も、版を伏せて行う）。

### 1.1 対象

- 新: 5df6446（v0.74）。旧: 0b09975（v0.72）。あいだの b72fbd4（v0.73）も同じ文で見る。

### 1.2 文

- [第6回](translation_check_round6.md) §1.2 で分けた第8回の組（SHA-256 の先頭 d2b6ba0077897526）。これまで、1文も訳さず、見ていない。v0.74 の時点のリポジトリにある文と指紋の一覧に当たる文を外したあとの数は、T 日1,196・T 英1,199・B 日1,199・B 英1,200（先頭 4de90ac03e5c559c）。
- **B（会話）を主な物差しにする**。T（日常文）は、Log1 が調整に使った対訳を含む見込みで、甘く出る。B も、直した形を私が同じ対訳のほかの文から選んだので、少し甘い見込み。
- 標本は、組の先頭から T 日50・T 英50・B 日150・B 英150、計400文。追加の標本は取らない。
- 新しく注意が出なくなった訳を、別に読む。標本より後ろの文から、v0.72 で注意が出て v0.74 で出ない文を、先頭から各25（足りなければあるだけ）。400文の数には入れない。

### 1.3 見る数

- 主: B の A（保たれた）の数の、v0.72 と v0.74 の差（符号検定、両側）。v0.73 との差、T、計は参考。
- 注意なしの訳の、重い誤り（C・D）の割合。新しく注意が出なくなった文でも同じ。
- 迷ったら低いほうに付ける。割合の高さはほかの回と比べず、版の差だけを読む。

### 1.4 前に渡した形の確かめ

[会話の言いかえの候補](conversation_rewordings.md) §5 の25、第7回 §3・§4 の28、[最後の測定その2](translation_check_final2.md) §3 の14の、計67の形について、別の文を1つずつ書いた（v0.74 の訳は見ていない。SHA-256 の先頭は 9daa6caf51422127）。

## 2. 結果

### 2.1 まとめ

- **会話の訳は、また少しよくなった**。会話（B）300文で、意味が保たれたのは v0.72 の 104文（35%）から v0.74 の **111文（37%、32〜43%）** へ。良くなったのが7文、悪くなった文はない（符号検定、両側 p = 0.016）。
- **伸びは、v0.72 のとき（15文）の半分ほど**。版ごとには v0.73 が2文、v0.74 が5文で、どちらも1つの版だけでは確かめられない（p = 0.5 と 0.06）。形を1つずつ直しても、300文のうち訳が変わるのは23文しかない。会話に残る形は種類が多く、1つの形が当たる文は少ない。
- **言いかえで新しく注意が消えた訳の、重い誤りは 14%**（14/100、9〜22%）。第7回の v0.72 では 27%（19〜36%）だった。別の文なので、はっきり減ったとまでは言えない。
- 前に渡した67の形（別の文）は、正しいものが 6 → **40**。ただし、[最後の測定その2](translation_check_final2.md) §3 の14の形は 1 → 1 で、**まだ手が付いていない**。§4 に並べ直した。

### 2.2 意味が保たれた割合（400文。注意の有無を問わない）

| A の数 | v0.72 | v0.73 | v0.74 | v0.74 の B・C・D |
|---|---|---|---|---|
| B 日本語（150） | 42 | 42 | 45 = 30%（23〜38%）| 37・14・54 |
| B 英語（150） | 62 | 64 | 66 = 44%（36〜52%）| 16・5・63 |
| **B 計（300）** | **104 = 35%（30〜40%）** | **106 = 35%（30〜41%）** | **111 = 37%（32〜43%）** | 53・19・117 |
| T 日本語（50） | 30 | 32 | 33 | 7・1・9 |
| T 英語（50） | 30 | 30 | 30 | 6・3・11 |
| T 計（100、甘く出る） | 60 | 62 | 63 | 13・4・20 |

| v0.72 → v0.74 | 訳が変わった文 | A が増えた・減った | p | D 以外が増えた・減った | p |
|---|---|---|---|---|---|
| B 日本語 | 14 | 3 対 0 | 0.25 | 8 対 0 | 0.008 |
| B 英語 | 9 | 4 対 0 | 0.13 | 2 対 0 | 0.50 |
| **B 計** | 23 | **7 対 0** | 0.016 | 10 対 0 | 0.002 |
| T 計 | 8 | 3 対 0 | 0.25 | 3 対 0 | 0.25 |

### 2.3 注意が出ない訳

| | 文 | A | B | **C・D** |
|---|---|---|---|---|
| B 計 v0.72 | 115 | 97 = 84% | 10 | 8 = 7%（4〜13%）|
| B 計 v0.74 | 122 | 104 = 85% | 10 | 8 = 7%（3〜12%）|
| 新しく注意が消えた訳（日常文と会話、各50） | 100 | 69 = 69%（59〜77%）| 17 | **14 = 14%（9〜22%）** |

会話の、注意なしの重い誤りは、前回の測定（21%）より低い。版の中では変わっていないので、**文のちがいか、判定のゆれ**と見ている。割合の高さは、ほかの回と比べない。

### 2.4 訳せる量（組の全部。正しさではない）

| 注意なしの文 | v0.72 | v0.73 | v0.74 | 空の訳（v0.72 → v0.74） |
|---|---|---|---|---|
| B 日本語（1,199） | 395 | 410 | 433 | 0 → 0 |
| B 英語（1,200） | 581 | 598 | 618 | 95 → 92 |
| T 日本語（1,196） | 603 | 630 | 632 | 0 → 0 |
| T 英語（1,199） | 809 | 835 | 835 | 39 → 40 |

### 2.5 会話で訳せていない文（D）の内わけ（v0.74）

| 訳の中に残った語 | 0（意味が落ちた） | 1つ | 2つ | 3つ以上 | 訳が空 |
|---|---|---|---|---|---|
| B 日本語（54文） | 4 | 23 | 21 | 6 | 0 |
| B 英語（63文） | 0 | 23 | 10 | 17 | 13 |

日本語は、語が2つ以上残る文が半分（27文）。1つずつ直しても届かないので、提案069 §5 の見立て（文の区切り方を直すほうが効く）と合う。英語は、空の訳と3つ以上残る訳で半分近く（30文）あり、文の組み立てで止まっている。

## 3. 新しく見つけた形

例文は、別に作ったもの。会話の対訳の文は写していない。訳は v0.74。

| 番号 | 形 | 例 | v0.74 | 何が起きたか |
|---|---|---|---|---|
| 1 | 〜て(い)ただけますか（動詞が辞書にないとき） | この荷物を預かっていただけますか。 | `kani oto iliu lukapa, e kani ito ka?`**（注意なし）** | 「食べることができるか」になる |
| 2 | 連絡をいただいています | 先生から連絡をいただいています。 | `konu ito kenuna pulomute titusa.`**（注意なし）** | 「連絡を食べている」になる。受け取る `leso` |
| 3 | ちょっと興味あるな（が が落ちた形） | その映画、ちょっと興味あるな。 | `teliu mupa sumoli no alo inuta!`**（注意なし）** | **逆の意味**「興味がない」になる |
| 4 | 〜さん、〜に行かれますよね（呼びかけ + 敬語） | 田中さん、明日学校に行かれますよね。 | `somena iko atute sukula Tanaka moloa.`**（注意なし）** | 「誰かが田中へ行く」になる。敬語を受け身に読む |
| 5 | 〜が分かる気がします | 彼の言うことが分かる気がします。 | `li omo weko juona.`**（注意なし）** | 「彼は、言うことを分かると思う」に組みかわる |
| 6 | 仰る通り（漢字） | あなたの仰る通りです。 | `pio sutala.` | 「道だ」になる。おっしゃる通り は正しい |
| 7 | N時間ほどいただきたい | 一時間ほどいただきたいです。 | `pio [い?] ta li pasu komo luwi pa ula.` | 「1時ごろに来る」になる |
| 8 | don't really have to | You don't really have to wait. | `tu masi leai no mato.`**（注意なし）** | **逆の意味**「待ってはならない」になる。don't have to は正しい |
| 9 | Oh, like a 〜 | Oh, like a hotel. | `laiko ota!`**（注意なし）** | 「好き」になる。`simo` |
| 10 | put 〜 in order | Please put these books in order. | `pilisu, puto mene iliu pupa inute oleja!`**（注意なし）** | 「注文の中に置け」になる |
| 11 | can't be helped | It can't be helped. | `somena kani no elupo li.`**（注意なし）** | 「助けられない」になる。仕方がない |
| 12 | shortly | I will call you shortly. | `mi nameli putu kolo tu.`**（注意なし）** | 「つまり」になる。もうすぐ `suni` |
| 13 | 言語 + -speaking（名詞の前） | Is there an English-speaking doctor? | `emula konu toko toka ka?`**（注意なし）** | 「英語が医者を話す」になる |
| 14 | go with（案） | Let's go with your plan. | `misu iko witute tu puloa!`**（注意なし）** | 「計画といっしょに行く」になる。選ぶ `tuso` |
| 15 | yield（結果） | This field yielded good results. | `iliu pilusa pasu jilato mene kute leta.`**（注意なし）** | 「譲る」になる |
| 16 | quote（値段） | I am waiting for a quote from the shop. | `mi konu mato pote kuojona pulomute sopa.`**（注意なし）** | 「引用」になる。見積もり |
| 17 | cover（費用） | Will the company cover the hotel? | `komapa putu pulo ota ka?`**（注意なし）** | 「かぶせる」になる。払う `pako` |
| 18 | charge（支払い） | Can I charge it to my room? | `mi kani sawuko li tote mi luma ka?`**（注意なし）** | 「充電する」になる |
| 19 | absence of（物） | We stopped because of the absence of water. | `misu pasu sutopo pikosu jeta awuka.`**（注意なし）** | 「欠席」になる。ないこと |
| 20 | How have things been | How have things been at school? | `mene sina aua alo atute sukula ka?`**（注意なし）** | 「物はどうあるか」になる |
| 21 | Were I 〜（倒置） | Were I rich, I would buy it. | `pasu pio mi [rich?], mi wutu puo li!` | If I were に直して訳す。rich・clever が辞書で引けない（`〜な` の英語を足すか、言いかえる） |

**3 と 8 を先に**直すのがよい。注意が出ないまま、逆の意味になる。

## 4. 前に渡した形で、まだ残っているもの（別の文）

| 前の番号 | 文 | v0.74 |
|---|---|---|
| 会話 18 | Hello, this is Mary speaking. | `kelosu, iliu pio Meali [speaking?].` |
| 会話 24 | Compared to my brother, I am short. | `pasu kumo tote mi pulata, mi pio solume!` |
| 第7回 2 | 明後日によろしくお願いします。 | `pilisu, topo li to teia aputi!` |
| 第7回 3 | タクシー代は経費で出る。 | `takuta mopa emepo atute kosa.` |
| 第7回 5 | 弟は授業の予習をしない。 | `pulata no sutuko pipolu lekika lekika.` |
| 第7回 6 | この本を読んだら、五冊読んだことになる。 | `wenute pasu loto iliu pupa, pasu loto.` |
| 第7回 10 | Our cat gave birth to three kittens. | `misu kata pasu oto te silupa kata.` |
| 第7回 13 | Looking back, I was very lucky. | `mi peli pasu pio mume.` |
| 第7回 15 | The dinner comes with soup. | `tinepa komo witute suma.` |
| 第7回 16 | Hello Mr. Fukushima, how are you? | `kelosu, Pukusima [how?] [are?] tu ka?` |
| 第7回 17 | 朝早くにすみません。 | `ewi no sio [す?] inute mola.` |
| 第7回 18 | He is holding back his anger. | `li pio [holding back?] [his?] [anger?].` |
| 第7回 20 | Is your father off on Sunday? | `tu pama alo otate onute sunuta ka?` |
| 第7回 24 | The delay was my fault. | `telona pasu pio mi polosa.` |
| 測定その2 1 | 何回来ることになりますか。 | `somena poso komona aua mene taima ka?` |
| 測定その2 2 | この箱を開けていただいてもいいですか。 | `mi kani alo iliu peka ka?` |
| 測定その2 3 | 社長から名前は伺っています。 | `nema konu wiso pulomute putesa.` |
| 測定その2 4 | 必要があれば、手伝います。 | `pio nese, patu ipu alo, elupo.` |
| 測定その2 5 | Wash the dishes when you're done. | `waso mene pula, wenute somena topo tu!` |
| 測定その2 6 | What's up, Ken? | `Kenu, wata upi pio ka?` |
| 測定その2 7 | How is your homework coming along? | `tu omua aua konu komo ka?` |
| 測定その2 8 | How do you think your mother is doing? | `tu omo tu mama aua konu topo ka?` |
| 測定その2 9 | We want to switch seats. | `misu wonuto tote mene juwesa seta.` |
| 測定その2 10 | Please hold while I check. | `pilisu, olako, wailu mi jejo!` |
| 測定その2 11 | This area is very quiet. | `iliu ala peli pio kue.` |
| 測定その2 13 | He bought a trial ticket. | `li pasu puo tuwua tikata.` |
| 測定その2 14 | How familiar are you with this song? | `tu alo aua pamile witute iliu soma ka?` |

正しくなった数は、会話の候補 §5 の25形が 3 → 23、第7回の28形が 2 → 16、測定その2の14形が 1 → 1。何が起きたかは、それぞれの文書の表のとおり。

## 5. 気をつけること

- 判定は Duet 1人。人が確かめた正しさではない。
- 読みは判定の前に（SHA-256 の先頭 bf6aa8d061621561）、判定は版との対応を開く前に（先頭 4b3499ed52f1fba6）保存した。
- 判定の全部は [translation_check_round8.csv](translation_check_round8.csv)（対訳の番号と判定だけ。`set` が new_quiet の100文は、新しく注意が消えた訳）。

## 6. 同じ人がもう一度判定したら、どれだけ変わるか

会話の文から120文を選び（固定した種の乱数）、前の判定を見ずに、v0.74 の訳だけを、もう一度読んで判定した（2026-12-31、最初の判定と同じ日）。

| くらべ方 | 一致 | κ |
|---|---|---|
| A・B・C・D の4つ | 108/120（90%）| 0.85 |
| A か、そうでないか | 111/120（93%）| 0.85 |

- 正しい（A）は、1回目 47文、2回目 52文。**同じ訳でも、判定だけで120文に5文（4ポイント）動いた**。回をまたいだ率の差が数ポイントなら、訳がよくなったとは言えない。
- 版どうしの比較は、同じ回の中で、同じ訳には同じ判定をつけるので、このぶれの影響は小さい。訳が変わった文の判定には、同じぶれがある。
- 分かれた12文のうち7文は、A と B の間（訳のことばが足りないが、意味は通るもの）。
- 2回とも Duet が判定した。ほかの人とどれだけ合うかは、これでは分からない。

## 出典

- Rikters, M., Ri, R., Li, T., & Nakazawa, T. (2019). Designing the Business Conversation Corpus. *Proceedings of the 6th Workshop on Asian Translation*. https://www.aclweb.org/anthology/D19-5204.pdf （再配布: https://huggingface.co/datasets/ryo0634/bsd_ja_en 、CC BY-NC-SA 4.0）
- Tatoeba. https://tatoeba.org （CC BY 2.0 FR）
