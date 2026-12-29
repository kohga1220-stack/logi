# 訳の正しさの点検 第6回（v0.71）

[最後の測定](translation_check_final.md)（v0.68）のあと、Log1 が活用と文末の形・複合動詞と漢字の語の言いかえ・100語を足した（v0.69〜v0.71、提案064〜066）。直した本人でない担当（Duet）が、新しい文で調べた記録です。

## 1. 決まり（訳を見る前に固定）

この節は、点検する文を1つも訳していない時点で書き、コミットした。書いていないことは、第1回〜第5回・最後の測定の §1 と同じ。

### 1.1 対象

- 新: bef3be4（v0.71、`main`）。旧: 21d64d5（v0.68）。同じ文を2つの版で訳す。

### 1.2 文

- T は、これまでと同じ Tatoeba の対訳（21万組）の、まだ使っていない所。「使い切った」と書いたのは、先に決めた組のことで、もとの対訳には残りがあった。これまでの点検の文、数え上げに使った6万文ずつ、指紋の一覧（v0.71 の時点）に当たる文、リポジトリにある文は、対の相手も含めて外した。
- B は、同じ会話の対訳（BSD、CC BY-NC-SA 4.0）の**学習用**の部分（2万組。再配布 `ryo0634/bsd_ja_en`、版 ed6539d）。これまでの開発用・評価用とは別の会話。
- 種 20261230 で並べ替え、5つの組（最後・第6〜9回）に、T・B の日英それぞれ1,200文ずつ分けた。組の間で、同じ文も対の相手も重ならない。SHA-256 の先頭は、最後 60a98758542af59d、第6回 afc444e09b9626a3、第7回 20de7de2c8965e03、第8回 d2b6ba0077897526、第9回 5de14b4229d686ab。**最後の組は、期限前の最後の版まで訳さない**。
- 混ざりかた: Log1 は、言いかえる語を選ぶとき T の対訳を数えている（提案066 では2,000文を外した残り）。文そのものを読まれていなくても、T は少し甘い。B の学習用は、これまでの調整に出てきたことがない。
- 標本は、組の先頭から T 日・T 英・B 日・B 英を各100、計400文。会話を60から100に増やした。追加の標本は取らない。

### 1.3 読み方と判定

- 読みは、これまでと同じく、元の文も版も伏せて行う。
- **判定も、版を伏せる**。2つの版の訳が違うときは、順を無作為にして「ア・イ」とだけ示し、版との対応は、全部の判定を保存したあとで開く。前の回は版が見えていて、伸びが甘く出た心配があった（最後の測定 §6.2）。
- 記号の基準は同じ。Antigravity の採点との食い違い（同 §6.4）を受けて、次を厳しいほうにそろえる: 頭のひとこと（Right・Ok・ええと）や「バラバラに」のような語が落ちたら B。「しかし」など、元にないつなぎが入ったら B。語の意味は辞書の日本語どおりに読む（`sese ila` は「最後の年」）。
- 基準が前より厳しいので、**正しい割合を前の回と直接くらべない**。版の差は、この回の中で見る。

### 1.4 見る数

- A（保たれた）と、D 以外の数。版の差は符号検定（両側）。T と B に分けた数も出す。
- 注意なしの訳の、重い誤り（C・D）の割合。

### 1.5 前に挙げた形の確かめ

第5回 §5 と、最後の測定 §3・§6.4 の形について、別の文を42文書いた（v0.71 の訳は見ていない。SHA-256 の先頭は c39d0b9c5a9a6cd9）。

### 1.6 訳を見たあとで決めたこと

- 判定の記録（400文ぶん）は、版との対応を開く前に保存した（SHA-256 の先頭 512cce77ef69c28f）。
- §3 の数え上げと §4 の作例は、判定のあとに作った。

## 2. 結果

### 2.1 まとめ

- **v0.71 は v0.68 よりよくなった。ただし小さい**。400文で、意味が保たれたのは 121文 → 127文（30% → 32%）。良くなったのが6文、悪くなったのが0文（符号検定、両側 p = 0.03）。版を伏せて判定しても、向きは同じだった。
- **会話は、日常文の半分以下**。T は 87/200（44%）、B は 40/200（20%）。会話の文は、日本語も英語も5文に1文しか、意味が保たれない。
- **会話では、注意が出ない訳も信用しにくい**。注意なしで意味が違う訳は、T で 8/101（8%）、B で 14/63（22%）。英語の会話は 12/37（32%）。
- **渡した誤りの型は、よく直っている**。第5回と最後の測定 §3 で渡した形の別の34文で、正しいのは 5文 → 26文。それでも新しい文の伸びは小さい。1つずつの型は直っても、別の型の文が次々に来るため。
- **次は会話の決まり文句**。§3 に、残っている原因を数えた順に並べた。「そうだったね」「なるほどね」「すみませんでした」「お待たせしました」「What’s your name?」のような、短くて何度も使う文が、まだ訳せていない。

### 2.2 意味が保たれた割合（400文。注意の有無を問わない）

| A の数 | v0.68 | v0.71 | v0.71 の B・C・D |
|---|---|---|---|
| T 日本語（100）| 32 | 35 | 13・18・34 |
| T 英語（100）| 51 | 52 | 15・10・23 |
| B 日本語（100）| 20 | 20 | 24・9・47 |
| B 英語（100）| 18 | 20 | 20・14・46 |
| T 計（200）| 83 | 87 = 44%（37〜50%）| 28・28・57 |
| B 計（200）| 38 | 40 = 20%（15〜26%）| 44・23・93 |
| **計（400）** | **121 = 30%（26〜35%）** | **127 = 32%（27〜36%）** | 72・51・150 |

| v0.68 → v0.71 | 訳が変わった文 | A が増えた・減った | p | D 以外が増えた・減った | p |
|---|---|---|---|---|---|
| T | 9 | 4 対 0 | 0.13 | 2 対 0 | 0.50 |
| B | 17 | 2 対 0 | 0.50 | 7 対 0 | 0.02 |
| 計 | 26 | 6 対 0 | 0.03 | 9 対 0 | 0.004 |

これまでより割合が低いのは、会話を半分に増やしたことと、基準を厳しくしたこと（§1.3）による。前の回とは比べない。

### 2.3 注意が出ない訳（v0.71）

| | 注意なしの文 | A | B | **C・D** |
|---|---|---|---|---|
| T | 101 | 84 = 83% | 9 | 8 = 8%（4〜15%）|
| B | 63 | 36 = 57% | 13 | 14 = 22%（14〜34%）|
| 計 | 164 | 120 = 73%（66〜79%）| 22 | 22 = 13%（9〜19%）|

注意が出た訳は、236文のうち A が7文。

## 3. 会話の文は、どこで止まっているか

BSD の学習用から、取り分けた組を除いた日英各6,000文を数えた。

| | 訳が空 | `[ ]` が残る | うち1つだけ | 注意なし |
|---|---|---|---|---|
| 日本語 | 4 | 4,694 → 4,590（77%）| 1,551 | 963 → 1,042 |
| 英語 | 883 → 866 | 3,059 → 3,009（50%）| 1,000 | 1,816 → 1,876 |

矢印は v0.68 → v0.71。日本語は4文に3文で語が残る。下の作例は、残る形を見て別に作った文。

### 3.1 日本語

1つだけ残る文の数で、上から: そう・そうです・そうな・そうだ・（そうだ）った（合わせて60ほど）、な、ね、（すみませんでした の）す、ない、方、じゃ、よろしくお、って、ん、有難うござ・ござ、お待たせ、打たせ（打ち合わせ）、プレゼン、ご用件。

| 番号 | 形 | 例 | v0.71 | 直し方の案 |
|---|---|---|---|---|
| 1 | そうだった・そうだったの？ | 昔からそうだったね。 | `[った?].` | 相づちの「そう」の過去。そうです・そうだ・そうな の残りも同じ形（合わせて1つだけ残る文の先頭） |
| 2 | なるほどね | なるほどね、よく考えたな。 | `ituti poni pasu kanao [ね?].` | 「なるほど。」は `ituti` で正しい。「ね」が付くと止まる |
| 3 | すみませんでした・申し訳ございませんでした | 連絡が遅れて、すみませんでした。 | `kenuna pasu telo, e pasu no sio [す?].` | 「すむ」の否定に読む。`mi pio moke` |
| 4 | よろしくお願いします（ほかの語と） | 来週もよろしくお願いします。 | `olusi topo nete wika [よろしくお?] wesa.` | 単独なら訳せる。文の中で「よろしくお」が残る |
| 5 | お待たせしました | 長いことお待たせしました。 | `pasu topo [お待たせ?] lote taima.` | あいさつとして `mi pio moke` など |
| 6 | 〜でございます | 受付は三階でございます。 | `leseka alo [ござ?] atute pupula semuna te.` | 「です」に直してから読む。ございました・有難うございます も |
| 7 | 問題ない・そんなことない | 体のほうは問題ないです。 | `pota [ほう?] pio [ない?].` | 「名詞 + ない（です・よ・ね）」。`pulopa no alo` |
| 8 | 〜よ・〜ね・〜ぞ の「いいよ、…」 | いいよ、行こう。 | `kute [よ?] iko!` | 読点の前の一言が残る |
| 9 | じゃ・じゃあ | じゃ、またあとで電話するね。 | `aki pono [じゃ?] [後で?].` | 文の頭の一言として読む |
| 10 | 打ち合わせ | 来週の打ち合わせは何時からですか。 | `[打たせ?] mutui sutato atute wata ula nete wika ka?` | 「打つ」と「合わせる」に割れる。`mitina` |
| 11 | プレゼン・スケジュール・オーダー | 明日の会議でプレゼンをします。 | `topo [プレゼン?] atute moloa kopuka.` | カタカナの仕事の語 |
| 12 | ほんと（に）・確かに | ほんとに？ | `[ほん?] ka?` | 本当に と同じ |
| 13 | 〜って（伝聞・話題） | 明日は雨が降るって。 | `moloa lena [って?] ta li pao.` | 〜そうだ・〜という と同じに読む |
| 14 | どうぞ（名詞のあと） | お茶でもどうぞ。 | `tia [ぞ?].` | 「どう」+「ぞ」に割れる |
| 15 | ご用件・ご都合・ご確認 | どんなご用件ですか。 | `pio wata [ご用件?] ka?` | ご + 漢字の語 |
| 16 | 気になる・気が重い | 気になります。 | `li pekomo [気?].` | 気の慣用句 |
| 17 | ただ今・ただいま | 父はただ今出かけています。 | `pama naui konu tepato [た?].` | naui と「た」に割れる |
| 18 | お電話代わりました | お電話代わりました、鈴木です。 | `pio Susuki ta li pasu topo tela suwuka [ま?].` | 電話の決まり文句 |
| 19 | そちら・こちら・どなた | そちらの天気はどうですか。 | `[そちら?] weta aua pio ka?` | 方向の代名詞が相手を指す |
| 20 | 担当・顧客・開発・売上・先方・御社・弊社 | 今、担当の者が参ります。 | `[担当?] [者?] naui iko.` | 仕事の漢字語。語を足すより、担当の者 → 係の人、御社 → あなたの会社 の言いかえが早い |
| 21 | お先に失礼します | お先に失礼いたします。 | `topo tote pekina.` | 「最初へする」になる |

### 3.2 英語

空になる文の頭は There is / are、I think …、What if、Which means、How much。曲がったアポストロフィか引用符が入る文は、7,567文のうち125文。

| 番号 | 形 | 例 | v0.71 | 直し方の案 |
|---|---|---|---|---|
| 22 | 曲がったアポストロフィ（’）と引用符（“ ”） | What’s your name? | `wata [s?] tu nema ka?` | `'` なら正しい。**入口で直すだけ**。スマートフォンや文書ソフトで打った文に多い |
| 23 | I see, thank you. の thank | I see, thank you, Ken. | `mi sio [thank?] tu e Kenu.` | コンマのあとの thank you |
| 24 | That sounds good | Well, that sounds good. | `mene teliu souna [good?].` | 「mene teliu souna」（あれらの音）に読む。「Sounds good.」「Dinner sounds good.」は正しい |
| 25 | take a look（at がない） | My father will take a look. | `mi pama putu teko [look?].` | at が付けば正しい |
| 26 | a little bit | I'm a little bit tired. | `mi pio sumole [bit?] [tired?].` | a little と同じ |
| 27 | X-san が主語 | Suzuki-san is my teacher. | `Susuki [san?] [is?] mi titusa.` | 呼びかけは正しい。主語だと is まで残る |
| 28 | Company A・Hotel B | I work at Company A. | `mi woko [a?] atute komapa.` | 名前として残す |
| 29 | What if | What if it rains? | （空） | 空になる |
| 30 | in charge of | I am in charge of sales. | `mi alo inute [charge?] [of?] [sales?].` | 担当している |
| 31 | as always・in regards to・all the way out | He called me in regards to the party. | `li pasu kolo mi inute [regards?] tote naluwa.` | as usual は正しい。同じように読む |

## 4. 注意が出ないまま、意味が変わる形

| 番号 | 形 | 例 | v0.71 | 何が起きたか |
|---|---|---|---|---|
| 32 | should be fine | Friday should be fine. | `pukipa sati pio miwe.`**（注意なし）** | fine が「元気な」になる。都合がよい |
| 33 | later this week | I'll call you later this week. | `mi putu pono jame iliu wika tote tu.`**（注意なし）** | 「遅刻した今週」になる |
| 34 | count on 人 | You can count on me. | `tu kani koto onute mi.`**（注意なし）** | 「数える」になる |
| 35 | main points | What are the main points? | `kape pona pio wata ka?`**（注意なし）** | 「点数」になる |
| 36 | It's all about N・balance | Life is all about balance. | `liwa pio epule paute sujasa.`**（注意なし）** | 「秤についてすべて」になる |
| 37 | certain N（ある種の） | Certain foods are bad for you. | `mene sule puta pio male pote tu.`**（注意なし）** | 「確かな食べ物」になる |
| 38 | I'm not allowed to | I'm sorry, I'm not allowed to talk about it. | `mi pio moke, mi kani no toko paute li.`**（注意なし）** | 「できない」。してはいけない、が消える（近い） |
| 39 | can't help it | It's raining, but I can't help it. | `lena konu pao, patu mi kani no elupo li.`**（注意なし）** | 「彼を助けられない」になる |
| 40 | set out for 場所 | They set out for Kyoto. | `lisu tepato pote Kioto.`**（注意なし）** | 「京都のために」になる |
| 41 | fan（ファン） | The fans waited outside. | `mene nana pasu mato atute utuwa.`**（注意なし）** | 扇風機になる |
| 42 | with respect to | With respect to the plan, I have no opinion. | `mi no oto poka witute lewusa tote puloa.`**（注意なし）** | 「尊敬とともに」になる |
| 43 | 役立つ | その辞書はとても役立つ。 | `teliu tikupa peli tato lola.`**（注意なし）** | 「役割を立つ」になる。「役に立つ」は `use` |
| 44 | 遅くても・遅くとも | 遅くても九時には寝なさい。 | `oluto pio supe, neo atute ula ja!`**（注意なし）** | 「遅いけれど」になる |
| 45 | お疲れ様です | お疲れ様です、田中さん。 | `mi tanako tu. Tanaka.`**（注意なし）** | 「ありがとう」になる。会うときのあいさつでは合わない |
| 46 | be caught in（ひっかかる） | The kite was caught in a tree. | `somena pasu katuso kiwa inute tulia.`**（注意なし）** | 「誰かが木で捕まえた」になる |

会話の学習用から、注意が出ない訳を日英あわせて360読んで、足した形（作例は別に作った）:

| 番号 | 形 | 例 | v0.71 | 何が起きたか |
|---|---|---|---|---|
| 47 | 〜をどうもありがとう | 荷物をどうもありがとう。 | `mi tanako tu pote aua lukapa.`**（注意なし）** | 「どう」（どのように）が残る |
| 48 | どちらかというと | 私はどちらかというと犬が好きです。 | `mi laiko tuka.`**（注意なし）** | 黙って落ちる |
| 49 | 〜は + わかる・覚える | その話はわかっています。 | `teliu taluka weko.`**（注意なし）** | 話のほうが「わかっている」主語になる |
| 50 | 過去の日 + 〜ています | 手紙は先月送っています。 | `sita konu seno sese monata.`**（注意なし）** | 「先月、送っているところ」になる。済んだこと |
| 51 | 〜かもってこと？ | え、来ないかもってこと？ | `no komo, o oto, e ka?`**（注意なし）** | 意味をなさない |
| 52 | as soon as I can | I'll write to you as soon as I can. | `mi suni putu kako tote tu.`**（注意なし）** | 「すぐに」だけになる（近い） |
| 53 | back then | Life was hard back then. | `liwa tapi pasu pio aluke naka.`**（注意なし）** | then と「背中」に割れる |
| 54 | you guys | Thank you guys for helping. | `mi tanako mene mata tote tu pote elupona.`**（注意なし）** | guys が「男たち」になり、相手が2つになる |
| 55 | Well（読点なし） | Well this soup is good. | `iliu suma poni pio kute.`**（注意なし）** | 「上手に」になる |
| 56 | provide 人 with もの | He provided us with food. | `li pasu kunano misu witute puta.`**（注意なし）** | 「食べ物とともに、私たちを差し出す」になる |
| 57 | meeting minutes | Did you write the meeting minutes? | `tu pasu kako mitina mene minuta ka?`**（注意なし）** | 議事録が、時間の「分」になる |
| 58 | be done（終わった） | Are you done then? | `somena tapi topo tu ka?`**（注意なし）** | 「誰かがあなたをする」になる |
| 59 | can't make it | I can't make it tomorrow. | `mi kani no koso li moloa.`**（注意なし）** | 「それを起こせない」になる。都合がつかない |
| 60 | be off（休み） | She is off today. | `li alo otate tuteia.`**（注意なし）** | 「離れている」になる |

## 5. 前に渡した形は、別の文でも直っているか

42文で、v0.68 は6、**v0.71 は28**。「最後 11」からあとの形は、今日まで `main` になかったので、直っていないのが当たり前。それを除いた34文では 5 → 26。

| 挙げた所 | 文 | v0.68 | v0.71 | v0.71 の訳 |
|---|---|---|---|---|
| 第5回 1 | 荷物を運んでもらってもいいですか。 | × | ○ | `tu kani kalo lukapa ka?` |
| 第5回 1 | 名前を書いてもらってもいいですか。 | × | ○ | `tu kani kako nema ka?` |
| 第5回 2 | この店には何度か来た。 | × | ○ | `pasu komo tote iliu sopa sepele taima.` |
| 第5回 2 | 彼女とは何回か話した。 | × | ○ | `pasu toko witute li sepele taima.` |
| 第5回 3 | 地震はいつ起きましたか。 | × | ○ | `ijuta pasu apo atute wena ka?` |
| 第5回 3 | 昨夜、停電が起きた。 | × | × | `[停電?] pasu apo inute jesutea naita.` |
| 第5回 4 | 仕事が思い通りに進まない。 | × | × | `kasolu soja opo, no atapo.` |
| 第5回 5 | この川は流れが速い。 | ○ | ○ | `iliu lipa wuwika pio pasute.` |
| 第5回 5 | 兄は歩くのが早い。 | × | × | `pulata wakona pio ike.` |
| 第5回 6 | 来月引っ越すことに決まった。 | × | ○ | `somena pasu poso lelomona nete monata.` |
| 第5回 7 | ご迷惑をお掛けしました。 | × | ○ | `mi pio moke.` |
| 第5回 8 | 夕食、もうできてるよ。 | × | × | `tinepa oleti pasu komo.` |
| 第5回 9 | It is not right to steal. | × | ○ | `satilona no pio kolete.` |
| 第5回 10 | This radio is broken. | ○ | ○ | `iliu lapia sanelo.` |
| 第5回 10 | The elevator is always broken. | × | ○ | `emena no aloi woko.` |
| 第5回 11 | Where are they headed? | × | ○ | `lisu konu iko tote wela ka?` |
| 第5回 12 | A party of climbers left at dawn. | × | × | （空） |
| 第5回 13 | They settled down in Kyoto. | × | ○ | `lisu pasu sutato lipona atute Kioto.` |
| 第5回 14 | She read a passage from the letter. | × | ○ | `li pasu loto patala pulomute sita.` |
| 第5回 15 | He hung up his jacket. | × | ○ | `li pasu awo li sakepa.` |
| 第5回 16 | 机の上がめちゃくちゃだ。 | × | × | `tesuka [上?] pio telape.` |
| 最後 1 | 駅に着いたら、電車はもう出ていた。 | × | ○ | `wenute pasu alimo tote sutea, tulena oleti pasu tepato.` |
| 最後 1 | 起きたら、雪はもう溶けていた。 | × | ○ | `wenute pasu oko, sunoa oleti pasu tisolo.` |
| 最後 2 | 父は今、外出しています。 | ○ | ○ | `pama naui konu topo utapa.` |
| 最後 2 | 姉は今、庭に出ている。 | × | × | `sula naui konu iko tote kaloma.` |
| 最後 3 | 日本のカメラは世界中でよく売れる。 | × | ○ | `somena poni selo Sapanu kamela atute totale kanuta.` |
| 最後 4 | それは子供にでもできる。 | × | × | `li pio silupa, patu li kani topo.` |
| 最後 5 | 傘を持っていったほうがいいよ。 | ○ | ○ | `sati kalo umuta.` |
| 最後 6 | I wonder when she will come back. | ○ | ○ | `mi omo li putu letulo atute wena ka.` |
| 最後 6 | I was wondering when the shop would open. | × | ○ | `mi pasu omo sopa putu apelo atute wena ka.` |
| 最後 7 | I caught sight of him at the station. | × | ○ | `mi pasu sio li atute sutea.` |
| 最後 8 | I think it easy for you to pass the exam. | × | ○ | `mi omo li pio ise pote tu pote pasona ekuka.` |
| 最後 9 | He is an experienced pilot. | × | ○ | `li pio piloka witute mene ekesa.` |
| 最後 10 | Like three weeks? | × | ○ | `luwi te wika ka?` |
| 最後 11 | It's cold today, right? | × | × | `li pio kole tuteia ka?` |
| 最後 12 | I appreciate your help. | × | ○ | `mi pio kupape pote tu elupona.` |
| 最後 13 | 去年の夏、北海道へ行った。 | × | × | `pasu iko tote Okaito sese ila inute sumela.` |
| 最後 13 | I met her last year. | × | × | `mi pasu mito li sese ila.` |
| 最後 14 | We started working on the report. | × | × | `misu pasu sutato wokona onute lumupa.` |
| 最後 15 | すみませんが、もう一度言ってください。 | ○ | ○ | `mi pio moke. pilisu, aki juo!` |
| 最後 16 | Your new car is really cool. | × | × | `tu nue kala leai pio kule.` |
| 最後 17 | Right, I forgot his birthday. | × | × | `mi pasu poko li liluta.` |

## 6. すすめる順（翻訳機の担当へ）

1. **§3.2 の 22（’ と “ ”）**。入口で `'` と `"` に直すだけ。会話の学習用でこの記号が入る125文のうち、語が残らず空でもない訳は、直すと4文から38文になる（v0.71 で数えた）。
2. **§3.1 の 1〜9**（相づち・おわび・お願い・ございます・名詞 + ない・じゃ）。会話でいちばん多い。
3. **§4**（注意が出ないまま意味が変わる）。とくに should be fine、later this week、役立つ、遅くても、お疲れ様です。
4. **§3.1 の 10〜21 と §3.2 の残り**。仕事の漢字語は、語を足す前に、辞書にある語への言いかえで足りるかを見る。
5. 語や言いかえの候補は、日常文だけでなく**会話の文からも数える**。会話の日本語は、v0.71 でも77%の文に語が残る。

## 7. 1文ごとの判定

[translation_check_round6.csv](translation_check_round6.csv) に、400文の出どころ（T は再配布データの行番号、B は場面・番号）、版ごとの「注意なし」と判定を置いた。元の文と訳は入れていない。判定は、AI 1つが1回読んだもの。

## 出典

- Tatoeba. *Tatoeba: Collection of sentences and translations*. https://tatoeba.org （CC BY 2.0 FR）
- Rikters, M., Ri, R., Li, T., & Nakazawa, T. (2019). Designing the Business Conversation Corpus. *Proceedings of the 6th Workshop on Asian Translation*. https://www.aclweb.org/anthology/D19-5204.pdf （再配布: https://huggingface.co/datasets/ryo0634/bsd_ja_en 、CC BY-NC-SA 4.0）
