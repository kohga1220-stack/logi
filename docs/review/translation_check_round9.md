# 訳の正しさの点検 第9回（v0.75）

v0.75（提案070: 節ごとに訳してつなぐ、逆の意味になる形、会話に多い語）で、会話の訳がどれだけよくなったかを、直した本人でない担当（Duet）が、新しい文で調べた記録です。

## 1. 決まり（訳を見る前に固定）

この節は、点検する文を1つも訳していない時点で書き、コミットした。書いていないことは、[第8回](translation_check_round8.md) §1 と同じ（読みも判定も、版を伏せて行う）。

### 1.1 対象

- 新: a51561c（v0.75、#240 の先頭）。旧: 5df6446（v0.74）。

### 1.2 文

- 第6・7・8回と最後の測定の組から、標本に選ばれず、だれも読んでいない文（SHA-256 の先頭 4ef4f0d50414648b）。**一度、注意が出るかどうかだけは機械で数えたことがある**（読んではいない）。v0.75 の時点のリポジトリにある文と指紋の一覧に当たる文を外したあとの数は、T 日1,449・T 英1,488・B 日1,259・B 英1,350（先頭 9bde9c6fab1f11d4）。
- 「注意なしになった文」を前の回で選び出した残りなので、割合の高さは、ほかの回とくらべない。版の差だけを見る。
- 第6回で分けた第9回の組は、期限前の最後の版のために、まだ訳さずに残す。
- B（会話）を主な物差しにする。T（日常文）は甘く出る。
- 標本は、組の先頭から B 日100・B 英100、計200文。割合を見るためのもの。
- **差は、組の全部で見る**。2つの版で訳が違う文（B 日75・B 英66・T 日8・T 英14、計163文）を、標本の外のものも含めて、全部読む。訳が同じ文は、判定も同じになるので、読まなくても差に入らない。
- この節は、はじめ「標本350文 + 新しく注意が消えた文」と書いてコミットした。数を機械で出したら、訳の変わる文が20文に1つしかなく、350文では差がほとんど見えないと分かったので、**1文も読む前に**いまの形に直した。

### 1.3 見る数

- 主: B の組の全部（2,609文）で、A（保たれた）になった文と、A でなくなった文の数（符号検定、両側）。D 以外の数、T は参考。
- 注意なしの訳の、重い誤り（C・D）の割合。
- 迷ったら低いほうに付ける。

### 1.4 前に渡した形の確かめ

第8回 §3 の21、[作った文の点検](probe_negation_and_clauses_v074.md)の47、[言いかえの語](conversation_words_to_reword.md)から52、[区切りと組み立て](conversation_structure_v074.md)から22の、計142の形について、別の文を1つずつ書いた（v0.75 が出る前に書いた。SHA-256 の先頭は 80ed86d7faa4efc2）。

## 2. 結果

### 2.1 まとめ

- **会話の訳は、はっきりよくなった**。会話の組の全部（2,609文）で、訳が変わったのは141文。そのうち、意味が保たれるようになったのが **43文**、保たれなくなったのが **8文**（符号検定、両側 p < 0.00001）。差し引き35文で、会話の文の **1.3%** にあたる。
- 訳せない（D）だった文から、D でなくなったのが51文、逆はない。
- **悪くなった8文は、6つの新しいまちがいから来ている**（§3）。Hi there が2文、then を「そして遅れた」と読むものが2文、Mr. で文を切るもの・〜のようなのです・〜の方だったんですが・〜中に が1文ずつ。Mr. と then は、前から外れていた文も、別のまちがいに変えている。
- 正しい訳の割合は、標本200文で v0.74 69文 → v0.75 73文（37%、30〜43%）。**会話の6割は、まだ意味が保たれていない**。
- 前に渡した142の形（別の文）は、正しいものが14 → **123**（87%）。渡した形はよく直るが、会話に当たるのは20文に1つしかない。

### 2.2 訳が変わった文（組の全部）

| | 組 | 変わった文 | A が増えた・減った | p | D から出た・D になった |
|---|---|---|---|---|---|
| B 日本語 | 1,259 | 75 | 20 対 3 | 0.0005 | 23 対 0 |
| B 英語 | 1,350 | 66 | 23 対 5 | 0.0009 | 28 対 0 |
| **B 計** | 2,609 | **141** | **43 対 8** | < 0.00001 | 51 対 0 |
| T 計 | 2,937 | 22 | 6 対 0 | 0.03 | 6 対 0 |

### 2.3 標本（B 200文）

| | A | B | C | D | 注意なし | うち C |
|---|---|---|---|---|---|---|
| v0.74 | 69 = 35% | 37 | 19 | 75 | 86 | 13 |
| v0.75 | 73 = 37%（30〜43%）| 35 | 20 | 72 | 90 | 14 = 16%（9〜24%）|

割合の高さは、ほかの回とくらべない（文の選び方がちがう）。

### 2.4 新しく注意が出なくなった訳

会話で、v0.75 で新しく注意が出なくなった訳は51文。正しい36（71%）、一部が欠ける6、**意味が違う9（18%、10〜30%）**。節ごとに訳してつなぐので、残る語は消えるが、中の節が違うままのことがある。第8回の言いかえのとき（14%、9〜22%）と、差があるとは言えない。

### 2.5 前に渡した形（別の文）

| | 文 | v0.74 | v0.75 |
|---|---|---|---|
| 第8回 §3 | 21 | 2 | 17 |
| 逆の意味・語尾 | 16 | 0 | 13 |
| 節のつなぎ | 17 | 2 | 14 |
| 頼みごと・敬語 | 14 | 1 | 11 |
| 会話の語（日） | 30 | 1 | 29 |
| 会話の語（英） | 22 | 2 | 19 |
| 区切りと組み立て | 22 | 6 | 20 |
| 計 | 142 | 14 | **123** |

まだ外れるもの:

| 文 | v0.75 |
|---|---|
| 雨になるとは限らない。 | `li no pekomo lena.`**（注意なし）** |
| 弟はどちらの色も好きではない。 | `pulata no pio suke.` |
| The hotel is far from quiet at night. | `ota pio jale atute naita [from?] [quiet?].` |
| 姉は先生かもしれないので、聞いてみます。 | `pikosu sula puloki pio titusa, sula oo.`**（注意なし）** |
| 海が見たくて、朝早く起きた。 | `ewi pasu oko [くて?] ta sia pasu sio ta inute mola.` |
| We ate lunch, then we went to the park. | `misu pasu ito lunusa, e jame misu pasu iko tote paka.`**（注意なし）** |
| そこの席で結構です。 | `teli seta, patu pio kute.`**（注意なし）** |
| 娘がお世話になっております。 | `totela tanako mi tote tu pote elupona.`**（注意なし）** |
| That's too bad about your dog. | `teliu tui pio male paute tu tuka.`**（注意なし）** |
| 画像をクリックした。 | `pasu puso [画像?].` |
| Two potential buyers came. | `to pose [buyers?] pasu komo.` |
| I paid for shipping. | `mi pasu pako pote [shipping?].` |
| The accounting office is closed. | `somena kuloso [accounting?] opisa.` |
| 歌がうまいのは、姉もそうだった。 | `soma pasu pio seme.` |
| 猫のような目をした人だ。 | `pio mana ta li pasu topo aia kata [ような?].` |
| 母の気持ちが分かる気がします。 | `weko mama pilipa.`**（注意なし）** |
| The noise can't be helped tonight. | `somena kani no elupo neisa tonita.`**（注意なし）** |
| The garage gave me a quote. | `kalika pasu kipo kuojona tote mi.`**（注意なし）** |
| Charge it to my card. | `sawuko li tote mi jiluwa!`**（注意なし）** |

## 3. v0.75 で新しく悪くなった形（先に直すとよい）

例文は、別に作ったもの。会話の対訳の文は写していない。

| 形 | 例 | v0.74 | v0.75 | 何が起きたか |
|---|---|---|---|---|
| 名前の Mr. で文を切る | Thanks, Mr. Brown, see you. | `tanako [and?] [see?] Pulaunu tu!` | `Mulu, tanako! pio pulose. sio tu!`**（注意なし）** | Mr. を1つの文と読み、Mulu（人の名）と「Brown = 茶色」に分ける。この回で3文に出た。略語（Mr・Mrs・Ms・Dr）のピリオドでは切らない |
| 同じ（No problem） | No problem Mr. Green, I can wait. | `mi kani mato.` | `no, pulopa Mulu. pio kupine. mi kani mato.`**（注意なし）** | 「問題はムル」と、逆の意味にもなる |
| Oh, then we … ・ Right, then … | Oh, then we will not go. | `misu tapi putu no iko.` | `e jame misu putu no iko.`**（注意なし）** | then が「そして遅れた」になる。前は `tapi`（その時）。A, then B の新しい読みが、文頭の then にも当たっている |
| A, then B | We ate dinner, then we slept. | `misu tapi pasu ito tinepa [slept?] misu.` | `misu pasu ito tinepa, e jame misu pasu neo.`**（注意なし）** | `jame` は「遅れた」という意味。`e aputi`（その後に） |
| Hi there, … | Hi there, I am Tom. | `kelosu. mi pio Tomu.` | `kelosu, mi teli pio Tomu.`**（注意なし）** | there が「そこで」として残る |
| 〜のようなのです | エンジンが壊れているようなのです。 | `etija simo sanelona.` | `pikosu etija simo sanelona, [す?].` | 「〜なので」と読み、`pikosu` が付き、す が残る |
| 〜の方だったんですが | あの人は先生の方だったんですが、名前を忘れました。 | `teliu mana pio titusa mana, patu teliu mana pasu poko nema.` | `teliu mana pasu pio titusa [方?], patu teliu mana pasu poko nema.` | 方 が残る。だった の過去は、正しく出るようになった |

ほかに「気がします」（母の気持ちが分かる気がします）の `omo` が落ちるようになった。

## 4. ほかに見つけた形

| 形 | 例 | v0.75 | 何が起きたか |
|---|---|---|---|
| いる（要る） | 週末に、休みがいるな。 | `olima alo atute wikepa.`**（注意なし）** | 「休みがある」になる。必要とする `nijo`。「傘がいる」は正しい |
| 〜てくれてよかった | 姉が来てくれてよかった。 | `sula pasu komo, e sula pasu pio kute.`**（注意なし）** | 「姉が良かった」になる。`pio kulate, pikosu …` |
| 苦手 | この薬、苦手なんです。 | `iliu metisa pio unise.`**（注意なし）** | 「薬が下手」になる。好きでない |
| take 〜 off（休む） | Can I take Friday off? | `mi kani unapo pukipa ka?`**（注意なし）** | 「金曜を脱ぐ」になる。この回に3文あった |
| get back to you | I will get back to you tomorrow. | `mi putu letulo tote tu moloa.`**（注意なし）** | 「君のところへ戻る」になる。返事をする |
| N blocks away | The bank is two blocks away. | `puka oi pio to wujoka.`**（注意なし）** | 「積み木」になる |
| kind of + 形容詞 | It's kind of hard to explain. | `li aluki pio kaie pote esupona [of?].` | 「親切」と「一生懸命」になる。少し難しい |
| How many days has it been since | How many days has it been since the party? | `li alo pulomute naluwa aua mene teia ka?`**（注意なし）** | 「それがパーティーから何日ある」になる |
| sheet（書類） | She sent me the sheet. | `li pasu seno petosa tote mi.`**（注意なし）** | 「シーツ」になる。書類 `tokema` |
| leave（休み） | Fathers can take leave. | `mene pama kani teko [leave?].` | 「葉」か、残る。休み `olima` |
| 一つ目は〜についてです | 一つ目は値段についてです。 | `pio pa aia.` | 「目は一つだ」になる |

## 5. 気をつけること

- 判定は Duet 1人。人が確かめた正しさではない。同じ文を判定し直すと、A かどうかは93%で同じになる（[第8回](translation_check_round8.md) §6）。
- 渡した形の142文は、新・旧の訳を並べて見て判定した（版を伏せていない）。
- 読みは判定の前に（SHA-256 の先頭 ddd6bdfae3fabf0c）、判定は版との対応を開く前に（先頭 585feeb6a622ab34）保存した。
- 判定の全部は [translation_check_round9.csv](translation_check_round9.csv)（対訳の番号と判定だけ。`set` が changed の文は、標本の外で、訳が変わった文）。

## 出典

- Rikters, M., Ri, R., Li, T., & Nakazawa, T. (2019). Designing the Business Conversation Corpus. *Proceedings of the 6th Workshop on Asian Translation*. https://www.aclweb.org/anthology/D19-5204.pdf （再配布: https://huggingface.co/datasets/ryo0634/bsd_ja_en 、CC BY-NC-SA 4.0）
- Tatoeba. https://tatoeba.org （CC BY 2.0 FR）
