# 訳の正しさの点検 第7回（v0.72）

v0.72（[提案067](../proposals/067-try-again-in-other-words.md)）は、訳せない文だけ言いかえてもう一度訳す。直した本人でない担当（Duet）が、新しい文で調べた記録です。

## 1. 決まり（訳を見る前に固定）

この節は、点検する文を1つも訳していない時点で書き、コミットした。書いていないことは、[第6回](translation_check_round6.md) §1 と同じ（読みも判定も、版を伏せて行う）。

### 1.1 対象

- 新: 0b09975（v0.72、`claude/v072-bad-translations`）。旧: bef3be4（v0.71）。

### 1.2 文

- 第6回 §1.2 で分けた第7回の組（SHA-256 の先頭 20de7de2c8965e03）。v0.72 の時点のリポジトリにある文と指紋の一覧に当たる文を外したあとは、T 日1,200・T 英1,200・B 日1,198・B 英1,200文（先頭 e90d7a338a063ab0）。
- **T（日常文）は、今回から甘く出る**。提案067 のとおり、Log1 は T の対訳を測定用の2,000文を除いて全部、失敗を数えるのに使い、数百文を読んだ。この組の文も、そこに入っている見込み。
- **B（会話）を主な物差しにする**。Log1 は B を見ていない。ただし、私が B の残りの文から作った[言いかえの候補](conversation_rewordings.md)を取り入れたので、同じ場面に出る語のぶん、B も少し甘い見込み。この組の文は、候補を作るときに外してある。
- 標本は、組の先頭から T 日50・T 英50・B 日150・B 英150、計400文。追加の標本は取らない。
- **新しく注意が出なくなった訳を、別に読む**。標本より後ろの文から、v0.71 で注意が出て v0.72 で出ない文を、先頭から各25、計100文。言いかえが、誤りを注意から隠していないかを見る。400文の数には入れない。

### 1.3 見る数

- 主: B の A（保たれた）の数の、v0.71 との差（符号検定、両側）。D 以外の数も出す。T と計は参考。
- 注意なしの訳の、重い誤り（C・D）の割合。新しく注意が出なくなった100文でも同じ。

### 1.4 前に挙げた形の確かめ

第6回 §3・§4 の60の形と、言いかえの候補 §4 の6つの形について、別の文を66文書いた（v0.72 の訳は見ていない。SHA-256 の先頭は 10d06732145fb0c9）。

## 2. 結果

### 2.1 まとめ

- **v0.72 は、会話ではっきりよくなった**。主な物差しの会話（B）300文で、意味が保たれたのは 98文 → 113文（33% → 38%）。良くなったのが17文、悪くなったのが2文（符号検定、両側 p = 0.0007）。これまでの点検で、いちばん大きな1版ぶんの伸び。
- **伸びたのは日本語の会話**。150文で 40 → 53（13対0）。英語の会話は 58 → 60（4対2）で、差は確かめられない。
- **注意の出ない訳の正しさは、変わらない**。会話で、意味が違う訳は 20/122（16%）→ 21/138（15%）。
- **ただし、言いかえで新しく注意が消えた訳だけを見ると、4つに1つは意味が違う**（27/100 = 27%、19〜36%）。正しいのは65%。これまで `[ ]` や注意で分かった誤りの一部が、見えなくなっている。§6 に案を書いた。
- 渡した66の形（別の文）は、正しいものが 8 → **48**。

### 2.2 意味が保たれた割合（400文。注意の有無を問わない）

| A の数 | v0.71 | v0.72 | v0.72 の B・C・D |
|---|---|---|---|
| **B 日本語（150）** | 40 | 53 = 35%（28〜43%）| 21・14・62 |
| **B 英語（150）** | 58 | 60 = 40%（33〜48%）| 20・20・50 |
| **B 計（300）** | **98 = 33%（28〜38%）** | **113 = 38%（32〜43%）** | 41・34・112 |
| T 日本語（50）| 22 | 23 | 3・7・17 |
| T 英語（50）| 27 | 28 | 5・5・12 |
| T 計（100、甘く出る）| 49 | 51 | 8・12・29 |

| v0.71 → v0.72 | 訳が変わった文 | A が増えた・減った | p | D 以外が増えた・減った | p |
|---|---|---|---|---|---|
| B 日本語 | 40 | 13 対 0 | 0.0002 | 15 対 0 | 0.00006 |
| B 英語 | 19 | 4 対 2 | 0.69 | 6 対 1 | 0.13 |
| **B 計** | 59 | **17 対 2** | 0.0007 | 21 対 1 | 0.00001 |
| T 計 | 9 | 2 対 0 | 0.50 | 2 対 0 | 0.50 |

割合は、文の混ざりかたが違うので、第6回とは比べない。同じ v0.71 の会話の A が、第6回は 40/200（20%）、今回は 98/300（33%）で、偶然だけでは説明しにくい。今回の標本のほうがやさしい（注意なしの文が 32% → 41%）ことに加えて、**私の判定が第6回より甘くなった疑い**がある（注意なしの訳の A も 57% → 74%）。版を伏せて同じ場で判定しているので、版の差には響きにくいが、33%・38% という高さは、そのまま信じないほうがよい。

### 2.3 注意が出ない訳（v0.72）

| | 注意なしの文 | A | B | **C・D** |
|---|---|---|---|---|
| B 日本語 | 53 | 46 = 87% | 3 | 4 = 8%（3〜18%）|
| B 英語 | 85 | 59 = 69% | 9 | 17 = 20%（13〜30%）|
| T | 58 | 49 = 84% | 3 | 6 = 10%（5〜21%）|
| **新しく注意が消えた訳（別に選んだ100文）** | 100 | 65 = 65%（55〜74%）| 8 | **27 = 27%（19〜36%）** |

新しく注意が消えた100文は、v0.71 では A が2文だけだった。消える前より、読める文はずっと増えている。

### 2.4 訳せる量（組の全部。正しさではない）

| 注意なしの文 | v0.71 | v0.72 |
|---|---|---|
| B 日本語（1,198）| 314 | 404 |
| B 英語（1,200）| 567 | 614（空の訳は 122 → 85）|
| T 日本語（1,200）| 580 | 653 |
| T 英語（1,200）| 751 | 794 |

## 3. 言いかえで注意が消え、意味が変わった形

例文は、別に作ったもの。会話の対訳の文は写していない。訳は v0.72。

| 番号 | 形 | 例 | v0.72 | 何が起きたか |
|---|---|---|---|---|
| 1 | お忙しいところ | お忙しいところすみませんが、手伝ってください。 | `pilisu, oluto pio wuje, no sio [す?], patu elupo!` | 「私が忙しい」と読める。相手への気づかい |
| 2 | 日 + によろしくお願いします | 日曜日によろしくお願いします。 | `pilisu, koneko kutitona onute sunuta!`**（注意なし）** | 「よろしく伝えて」になる。`pilisu` だけでよい |
| 3 | 経費で出る | 昼ご飯は会社の経費で出ますか。 | `lunusa emepo atute komapa kosa ka?`**（注意なし）** | 「費用に現れる」になる。会社が払うか |
| 4 | この前（時） | この前会ったとき、彼は元気だった。 | `wenute pasu mito iliu pukona, li pasu pio miwe.`**（注意なし）** | 「この前面で」になる |
| 5 | 予習 | 毎晩、予習をしている。 | `oto pukona epule naita, e konu sutuko.`**（注意なし）** | 予習 → 前もって勉強 が「前を持ち、勉強する」に割れる |
| 6 | 〜したら、N回〜したことになる | 次に京都へ行ったら、三回行ったことになる。 | `wenute pasu iko tote Kioto nete taima, pasu iko te taima.`**（注意なし）** | 「ことになる」が消え、過去になる |
| 7 | 去年と同じ | 去年と同じ店に行きたい。 | `wonuto ikona witute sese ila tote seme sopa.`**（注意なし）** | 「最後の年といっしょに」になる |
| 8 | 〜する意味がある | 行く意味があるのかな。 | `minona ta li iko alo ka?`**（注意なし）** | 「行くという意味」になる。`woleta`（価値） |
| 9 | 〜しちゃうんじゃない | ベルはもう鳴っちゃうんじゃない？ | `omo lela oleti pinu lijo ka?`**（注意なし）** | これからのことが、済んだことになる |
| 10 | give birth to | My aunt gave birth to a son last week. | `mi onupa pasu oto sona sese wika.`**（注意なし）** | 「息子を持っていた」になる |
| 11 | What's going on | What's going on, Ken? | `Kenu, wata konu konupo ka?`**（注意なし）** | 「何が続くか」になる。`wata konu apo` |
| 12 | any 〜s?（how about の続き） | How about you, Ken, any problems? | `tu e Kenu e mene pulopa aua pio ka?`**（注意なし）** | 「あなたと健と問題は」になる |
| 13 | looking back | What did you think of the trip, looking back? | `tu pasu omo wata paute tupipa, wailu tu sio naka ka?`**（注意なし）** | 「背中を見るとき」になる |
| 14 | a good deal（お買い得） | That was a good deal. | `teliu pasu pio mene sina.`**（注意なし）** | 「たくさんの物」になる |
| 15 | come with | This job comes with a car. | `iliu soja komo witute kala.`**（注意なし）** | 「車と来る」になる |

## 4. ほかの形

| 番号 | 形 | 例 | v0.72 | 何が起きたか |
|---|---|---|---|---|
| 16 | 地名でもある姓の呼びかけ | Hi Mr. Okayama, I have a new idea. | （空） | **v0.71 で訳せていたのに空になった**。Tanaka・Okada は正しい。地名として足した名前（岡山・福岡 など）が、呼びかけに読めない |
| 17 | すみません（文の途中） | 忙しいときにすみません。 | `wenute pio wuje, [ごめんなさい?].` | 言いかえた「ごめんなさい」が、そのまま残る |
| 18 | hold back | She is holding something back from me. | `li konu olako naka tote sema pulomute mi.`**（注意なし）** | 「背中を押さえる」になる。`ipo`（隠す） |
| 19 | That goes for | That goes for you, too. | `teliu olusi iko pote tu.`**（注意なし）** | 「行く」になる |
| 20 | be off?（疑問） | Are you off tomorrow? | `tu alo otate moloa ka?`**（注意なし）** | ふつうの文は v0.72 で直った。疑問だけ残る |
| 21 | See you 〜 | See you next Friday. | `sio nete pukipa tote tu!`**（注意なし）** | 「会え」という命令になる |
| 22 | Why don't I | Why don't I open the window? | `mi waia no apelo winuta ka?`**（注意なし）** | 申し出が「なぜ〜しない」になる。`mi sati` |
| 23 | big hit | The movie was a big hit. | `mupa pasu pio lase iona.`**（注意なし）** | 「大きな打撃」になる |
| 24 | fault | It is my fault. | `li pio mi polosa.`**（注意なし）** | 「欠点」になる。責任・せい |
| 25 | just in case | Take an umbrella just in case. | `onuli teko umuta!`**（注意なし）** | 「だけ」になる |
| 26 | get on it | I'll get on it soon. | `mi suni putu laio li.`**（注意なし）** | 「乗る」になる |
| 27 | I see, + 疑問 | I see, what time will he come? | `mi sio, li putu komo wata ula ka?`**（注意なし）** | 「見る」になる。`ituti` |
| 28 | indeed（文の中） | The food was indeed good. | `puta ituti pasu pio kute.`**（注意なし）** | 「なるほど」が文に入る。`leai` |

## 5. 前に渡した形の確かめ（別の66文）

| 第6回の番号 | 文 | v0.71 | v0.72 | v0.72 の訳 |
|---|---|---|---|---|
| 1 | 去年もそうだったね。 | × | × | `sese ila olusi pasu pio seme.` |
| 2 | なるほどね、それで分かったよ。 | × | ○ | `ituti, sonu pasu weko.` |
| 3 | 昨日は電話できなくて、すみませんでした。 | × | × | `pasu pio moke atute tela jesutea.` |
| 4 | 明日の準備、よろしくお願いします。 | × | × | `topo moloa pupepa [よろしくお?] wesa.` |
| 5 | すっかりお待たせしました。 | × | × | `komuti pasu topo [お待たせ?].` |
| 6 | 出口は右側でございます。 | × | ○ | `elusa pio laie sesa.` |
| 7 | 値段は問題ないですか。 | × | × | `pio pelika ka?` |
| 8 | いいよ、私が払う。 | × | ○ | `jesu, mi pako.` |
| 9 | じゃ、駅で会おう。 | × | ○ | `misu mito atute sutea!` |
| 10 | 打ち合わせは三時に終わりました。 | × | ○ | `kopuka pasu pino atute ula te.` |
| 11 | 父はプレゼンの練習をしている。 | × | ○ | `pama konu putako anija.` |
| 12 | その話はほんとにおもしろい。 | × | ○ | `teliu taluka leai pio inime.` |
| 13 | 彼は来月結婚するって。 | × | ○ | `lisu juo li malo nete monata.` |
| 14 | こちらの席をどうぞ。 | × | ○ | `pilisu, teko iliu seta!` |
| 15 | ご都合はいかがですか。 | × | ○ | `taima alo ka?` |
| 16 | 隣の音が気になる。 | × | ○ | `konu kanao paute nepa souna.` |
| 17 | 母はただいま料理をしています。 | × | ○ | `mama naui konu kuko.` |
| 18 | お電話代わりました、山田です。 | × | ○ | `kelosu. pio Jamata.` |
| 19 | そちらは寒いですか。 | × | ○ | `teli pio kole ka?` |
| 20 | この仕事の担当は誰ですか。 | × | × | `iliu soja [担当?] pio kua ka?` |
| 21 | 今日はお先に失礼します。 | × | ○ | `pusi letulo tuteia.` |
| 22 | Where’s my umbrella? | × | ○ | `mi umuta alo atute wela ka?` |
| 23 | No, thank you. | ○ | ○ | `no. mi tanako tu.` |
| 24 | Lunch at noon? That sounds good. | ○ | ○ | `lunusa atute nuna ka? li simo kute.` |
| 25 | Let the doctor take a look. | × | ○ | `koso toka tote siona li!` |
| 26 | The soup is a little bit cold. | × | ○ | `suma sumoli pio kole.` |
| 27 | Yamada-san plays the piano. | × | ○ | `Jamata puleo niana.` |
| 28 | Company B makes shoes. | × | × | `komapa [b?] [makes?] sua.` |
| 29 | What if he forgets the key? | × | ○ | `wata putu apo, ipu li poko kia ka?` |
| 30 | My sister is in charge of the kitchen. | × | ○ | `mi sula pio lesute pote kisena.` |
| 31 | The train was late as always. | × | ○ | `tulena usui pasu pio jame.` |
| 32 | Seven o'clock should be fine. | × | × | `ula se sati pio miwe.` |
| 33 | We will visit her later this month. | × | × | `misu moli leti putu wiso [her?] inute iliu monata.` |
| 34 | You can always count on your friends. | × | × | `tu kani aloi koto onute mene tu pulena.` |
| 35 | He explained the main points of the book. | × | ○ | `li pasu esupo pupa mene kisusa.` |
| 36 | Good cooking is all about timing. | × | × | （空） |
| 37 | Certain animals sleep all winter. | × | ○ | `some anuma neo ose winapa.` |
| 38 | We are not allowed to swim here. | × | ○ | `misu masi ili no suwimo.` |
| 39 | I laughed because I couldn't help it. | × | ○ | `mi pasu lapo, pikosu mi kani pasu no taso li.` |
| 40 | She set out for the village at dawn. | ○ | ○ | `li pasu tepato pote pilama atute tepuwa.` |
| 41 | The singer waved to his fans. | × | × | `sinela pasu seko tote mene li nana.` |
| 42 | With respect to your question, the answer is no. | × | × | `anusa pio [no?] paute tu kuwea.` |
| 43 | この地図は旅行に役立つ。 | × | ○ | `iliu mapa pio use tote tupipa.` |
| 44 | 遅くとも金曜日までに返してください。 | × | ○ | `pilisu, letulo pipolu pukipa!` |
| 45 | 部長、お疲れ様です。 | × | × | `pusa pio papika.` |
| 46 | My sleeve was caught in the door. | × | ○ | `mi solipa kani pasu no mujo inute tola.` |
| 47 | お手紙をどうもありがとう。 | × | ○ | `mi tanako tu pote sita.` |
| 48 | この町はどちらかというと静かだ。 | × | × | `iliu tona pio kue.` |
| 49 | 使い方はよく分かっています。 | × | × | `[使い方?] poni weko.` |
| 50 | 薬は昨日飲んでいます。 | × | ○ | `pasu liko metisa jesutea.` |
| 51 | え、もう売り切れかもってこと？ | × | × | `pio minona ta li juo mei oleti pio [売り切れ?] ka?` |
| 52 | Call me as soon as you can. | ○ | ○ | `suni kolo mi!` |
| 53 | We were poor back then. | × | ○ | `misu tapi pasu pio pue.` |
| 54 | Are you guys hungry? | × | ○ | `tu pio unupe ka?` |
| 55 | Well I don't know his name. | × | ○ | `mi no mo li nema.` |
| 56 | The school provides students with books. | ○ | ○ | `sukula kunano mene sutua witute mene pupa.` |
| 57 | Please read the meeting minutes. | × | ○ | `pilisu, loto mitina lekota!` |
| 58 | Dinner is done. | ○ | ○ | `tinepa pinu pino.` |
| 59 | My father can't make it to the party. | × | ○ | `mi pama kani no komo tote naluwa.` |
| 60 | I am off on Monday. | × | ○ | `mi no woko onute moputa.` |
| 61 | 祖母に昔の話を伺った。 | × | ○ | `poluli pasu oo taluka tote kilana.` |
| 62 | 社長は何時に来られますか。 | ○ | ○ | `putesa komo atute wata ula ka?` |
| 63 | 住所を先に教えてください。 | × | ○ | `pilisu, pepoli tituso atama!` |
| 64 | I just heard the news. | ○ | ○ | `mi naui pasu oo nota.` |
| 65 | You might want to take a coat. | × | ○ | `tu sati teko kuta.` |
| 66 | They upped the rent. | × | × | `lisu pasu [upped?] lenala.` |

61〜66は、[言いかえの候補](conversation_rewordings.md) §4 の形。52（as soon as you can → すぐに）は近い訳として○にした。

## 6. すすめる順（翻訳機の担当へ）

1. **§4 の 16**（地名でもある姓の呼びかけ）。前の版で訳せていた文が、空になっている。
2. **言いかえて訳したことを、注意に出す**。いまは、言いかえで訳せた文に何も出ない。「〜 を 〜 と言いかえて訳しました」のように出せば、読む人が確かめられる。[提案048](../proposals/048-meaning-errors.md) の慣用句の注意と同じ考え。注意が増えるので、1対1の書きかえ（出来る → できる、’ → '）には出さず、語や言い方を変えたときだけがよい。決めるのは M1ko。
3. §3 の 1〜9（日本語）と 10〜15（英語）。
4. §5 で×の18文。**英語の会話は、まだ伸びが確かめられていない**ので、§4 とあわせて英語を先に。

## 7. 1文ごとの判定

[translation_check_round7.csv](translation_check_round7.csv) に、500文の出どころ・版ごとの「注意なし」と判定を置いた（`set` が new_quiet の100文は、新しく注意が消えた訳）。元の文と訳は入れていない。読みは、判定の前に保存した（SHA-256 の先頭 cf4e0f69349ba41c）。判定も、版との対応を開く前に保存した（先頭 e1a8e64c417fc302）。判定は、AI 1つが1回読んだもの。

## 出典

- Tatoeba. *Tatoeba: Collection of sentences and translations*. https://tatoeba.org （CC BY 2.0 FR）
- Rikters, M., Ri, R., Li, T., & Nakazawa, T. (2019). Designing the Business Conversation Corpus. *Proceedings of the 6th Workshop on Asian Translation*. https://www.aclweb.org/anthology/D19-5204.pdf （再配布: https://huggingface.co/datasets/ryo0634/bsd_ja_en 、CC BY-NC-SA 4.0）
