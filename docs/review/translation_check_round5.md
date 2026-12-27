# 訳の正しさの点検 第5回（v0.68）

[第4回](translation_check_round4.md)と[その続き](translation_check_round4_more.md)のあと、Log1 がひらがなの切れ端・挙がった型・言いかえの表・50語を直した（v0.68、提案063）。直した本人でない担当（Duet）が、新しい文で調べた記録です。

## 1. 決まり（訳を見る前に固定）

この節は、点検する文を1つも訳していない時点で書き、コミットした。書いていないことは、第1回〜第4回の §1 と同じ。あとで決めたことは §1.7 に書く。

### 1.1 対象

- 新: `claude/v068-round5` の 21d64d5（v0.68）。まだ `main` に入っていない。
- 旧: 9913f8b（v0.67、第4回と同じ）と、19a596d（v0.51、第1回と同じ）。同じ文を3つの版で訳して比べる。

### 1.2 文

- 第3回の §1.2 で取り分けた**第5回**の組を使う。どの版でもまだ訳していない。
- 指紋の一覧は、v0.68 で作り直された（39,605行）。文か対の相手が当たるものと、v0.68 のリポジトリにある文を、訳す前に除いた。残りは T 日1043・T 英1073・B 日595・B 英458（SHA-256 d032d6a22a4b0cc1…）。
- 最後の測定用の組も、文を見ずに同じ方法で除いた。残りは T 日1048・T 英1077・B 日588・B 英594（b69ef961e98b416b…）。
- **混ざりかた**: 言いかえの表の候補は、Tatoeba の対訳全部で「辞書にない語」を数えて選んだと、提案063 §5 に書いてある。だから T の文は、文そのものを読まれていなくても、語の選び方には入っている。**T の結果は少し甘い**と見る。B（会話）には、この心配がない。T と B を分けて載せる。
- 主な標本と追加の標本の取り方は、第4回と同じ（追加は v0.68 の「注意なし」で数える）。

### 1.3 「注意なし」

第4回と同じ。

### 1.4 読み方と判定

- 第4回と同じ。語の意味は v0.68 の辞書で引く。代名詞の語釈（`selu` = 自分 など）も表示する。
- 提案063 で決めた形は誤りにしない。`ile sukula`（高校）は、文法書 §7 の複合語の例に前からある形だった。第3回 §5 の9番と、第4回 §4 の high school の2文は、**こちらの見落としで、誤りではない**。
- 言いかえで細かい違い（激怒と怒り など）だけが消えたものは A、程度や種類が落ちて伝わる中身が減ったものは B、別のことになったものは C。
- 版の比べ方: 「A か M」と「D 以外」の2通りで、v0.67 と v0.68、v0.51 と v0.68 に符号検定（両側）をかける。T と B に分けた数も載せる。

### 1.5 第4回に挙げた形の確かめ

第4回の §3.1（切れ端）、§3.2、§4、§5 の形について、別の文を、v0.68 が出る前に90文書いた（SHA-256 は 574caa80c0590295…。§4 に全文）。割合は2節の数と比べない。

### 1.6 言いかえの表の確かめ

`web/translator.js` の SYN_JA63・SURU_JA63・SYN_EN63 から、乱数（種 20261229）で、30・15・25組を選ぶ。訳文を見ずに、組だけを読んで「合う・細部が落ちる・合わない」を付ける。

### 1.7 訳を見たあとで決めたこと

- 読みの記録の1項目（329番、T の英語）に、別の項目の訳を書き写した。判定では、訳そのもの（「私の夢は野球の選手だ」にあたる形）を読み直した。
- 言いかえの表は、組の拾い方のまちがい（コードの行まで拾っていた）を直してから、同じ種で引き直した。引き直しの前に見た組は、判定に使っていない。
- §3 の数え上げは、判定のあとに行った。第4回とは指紋の一覧も文の数も違うので、v0.67 の数も数え直した。

## 2. 結果

### 2.1 まとめ

- **v0.68 は、よくなる向きだが、差は小さい**。主な標本の320文で、意味が保たれたのは v0.51 で100文、v0.67 で118文、v0.68 で122文。v0.67 → v0.68 は、良くなったのが4文、悪くなったのが0文（符号検定、両側 p = 0.13）。訳が変わったのは320文のうち12文。
- **良くなった4文は、どれも T の日本語**。語の選び方に混ざりのない B（会話）では、3文の訳が変わり、判定は1つも良くならなかった。英語は、320文のうち1文も訳が変わっていない。
- **v0.51 からの積み重ねは、はっきり効いている**: 良くなったのが23文、悪くなったのが1文（p < 0.0001）。B だけでも 9 対 1（p = 0.02）。
- **注意なしの訳の重い誤り**は 16/139（12%）→ 17/145（12%）で、変わらない。v0.51 は 20/124（16%）。
- **ひらがなの切れ端の直しは、挙げた形そのものには効いた**。別の文で確かめると、v0.67 の23文から v0.68 の71文（90文のうち）。ただし新しい文の全体では、T の日本語で `[ ]` が残る文が 10,953 → 10,297（50% → 47%）、会話では 746 → 728（70% → 69%）。
- **言いかえの表**は、無作為に選んだ70組のうち、合うのが53組、細部が落ちるのが16組、合わないのが1組。意味の決め方は、おおむね信じてよい。

### 2.2 意味が保たれた割合（主な標本 320文。注意の有無を問わない）

| A の数 | v0.51 | v0.67 | v0.68 | v0.68 の B・C・D |
|---|---|---|---|---|
| T 日本語（100）| 31 | 35 | 39 | 14・15・32 |
| T 英語（100）| 39 | 45 | 45 | 10・15・30 |
| B 日本語（60）| 16 | 15 | 15 | 9・6・30 |
| B 英語（60）| 14 | 23 | 23 | 8・6・23 |
| 日本語 計（160）| 47 | 50 | 54 = 34%（27〜41%）| 23・21・62 |
| 英語 計（160）| 53 | 68 | 68 = 42%（35〜50%）| 18・21・53 |
| T 計（200）| 70 | 80 | 84 = 42%（35〜49%）| 24・30・62 |
| B 計（120）| 30 | 38 | 38 = 32%（24〜40%）| 17・12・53 |
| **計（320）** | **100 = 31%** | **118 = 37%** | **122 = 38%（33〜44%）** | 41・42・115 |

M（多義）は、今回は0文。

| 比べ方（A か M）| 訳が変わった文 | 良くなった | 悪くなった | p（両側）|
|---|---|---|---|---|
| v0.67 → v0.68 | 12 | 4 | 0 | 0.13 |
| 　うち T | 9 | 4 | 0 | 0.13 |
| 　うち B | 3 | 0 | 0 | 1.00 |
| v0.51 → v0.68 | 59 | 23 | 1 | < 0.0001 |
| 　うち T | 34 | 14 | 0 | 0.0001 |
| 　うち B | 25 | 9 | 1 | 0.02 |

「D 以外（一部でも伝わる）」で数えると、v0.67 → v0.68 は 1 対 1、v0.51 → v0.68 は 17 対 1（p = 0.0001）。

悪くなった向きの2文は、どちらも B の日本語。1つ（CSV の273番）は v0.51 で通っていた訳が v0.67 で一部欠けた。もう1つ（223番）は v0.67 から v0.68 で一部欠けが訳せないに変わった。

### 2.3 注意が出ない訳は、どれだけ信じてよいか（v0.68）

| | 注意なしの文 | A | B | **C・D（重い誤り）** |
|---|---|---|---|---|
| **主な標本** | **145** | 120 = 83% | 8 | **17 = 12%（7〜18%）** |
| うち日本語 | 65 | 54 | 2 | 9 = 14%（7〜24%）|
| うち英語 | 80 | 66 | 6 | 8 = 10%（5〜19%）|
| うち T | 104 | 84 | 5 | 15 = 14%（9〜22%）|
| うち B（会話）| 41 | 36 | 3 | 2 = 5%（1〜16%）|
| 追加の標本も入れた計 | 180 | 145 = 81% | 9 | 26 = 14%（10〜20%）|

注意が出た訳は、175文のうち保たれたのが2文。第4回では会話のほうが悪かった（10/41）が、今回は 2/41。1回ごとの会話の標本は小さく、大きく揺れる。

提案063 §5 の「未登録の語も注意もない文の割合」（日本語 47.8% → 50.6%、英語 66.0% → 68.0%）を、取り分けた組でも数えた（訳は読んでいない文も含む）: T の日本語 41% → 44%（1,043文）、T の英語 61% → 63%（1,073文）、B の日本語 24% → 25%（595文）、B の英語 43% → 44%（458文）。T での伸びは提案063 の数とほぼ同じで、甘さは目立たない。会話での伸びは1ポイントほど。

## 3. 訳せない文の数（v0.67 → v0.68）

指紋と、取り分けた文に当たるものを除いた。

| | 文 | 訳が空 | `[ ]` が残る | うち1つだけ残る |
|---|---|---|---|---|
| T 日本語 | 22,053 | 0 | 10,953 → 10,297（−6.0%）| 6,941 → 6,621 |
| B 日本語 | 1,060 | 0 | 746 → 728（−2.4%）| 384 → 374 |
| T 英語 | 21,719 | 1,041 → 995 | 6,875 → 6,566（−4.5%）| 3,838 → 3,632 |
| B 英語 | 995 | 127 → 124 | 377 → 371（−1.6%）| 164 → 171 |

- **T と B で、減り方が2〜3倍違う**。言いかえの表と50語の候補を T の数え上げで選んだので、T に寄っている。会話に効かせるなら、候補も会話の文から数えるほうがよい。
- 日本語で残っているのは、漢字だけの語（T の12,373文で 2,135 → 1,936）と、ひらがなだけの切れ端（1,425 → 1,363）が多い。切れ端は、い・な・り・し・った・た・ない・なる・ら のような活用の残りで、1つの直しで動く数は小さくなっている。
- 会話の日本語の上位は、そう・し・そちら・じゃあ・とき・よろしく・先方・一旦。英語は、both・based on・a bit・look 〜・take care・compared to・out。

## 4. 第4回に挙げた形は、別の文でも直っているか

v0.68 が出る前に書いた90文で、v0.67 は23、**v0.68 は71**（78%）。誤りの19文のうち、注意が出ないのは2文。

| 文 | v0.67 | v0.68 | v0.68 の訳 |
|---|---|---|---|
| 二十五歳のときに家を買った。 | × | ○ | `wenute pasu oto to pulu pe ila, pasu puo usa.` |
| 食事時に客が来た。 | × | ×（注意あり） | `kesuta pasu komo mipa tote [とき?].` |
| 子供のとき、よく泳いだ。 | ○ | ○ | `wenute pasu pio silupa, opi pasu suwimo.` |
| 母は私に急ぐよう言った。 | × | ○ | `mama pasu juo mi sati ulo.` |
| 彼に黙るよう頼んだ。 | × | ×（注意あり） | `pasu tano tote li.` |
| 窓のない部屋は暗い。 | × | ○ | `luma ta li no oto winuta pio take.` |
| 名前を書いていただけないでしょうか。 | × | ○ | `pilisu, kako nema!` |
| 地図がなかったら、道に迷う。 | × | ○ | `ipu mapa no alo, luso loka.` |
| 仕事が終わりましたら帰ります。 | × | ○ | `ipu soja pino, letulo.` |
| お金がなければ、買えない。 | × | ○ | `ipu mopa no alo, kani no puo.` |
| 実際のところ、私は知らない。 | × | ×（注意あり） | `mi no mo [実際?] [ころ?].` |
| 天気に関係なく、試合をする。 | × | ×（注意あり） | `topo maka tote weta leleja [なく?].` |
| 肉ではなく、魚を食べた。 | ○ | ○ | `pasu no ito mita, patu pasu ito tosa.` |
| 来年四十歳になります。 | × | ×（注意あり） | `oto ku pulu ila.` |
| あの話はどうなったの？ | × | ○ | `wata pasu apo tote teliu taluka ka?` |
| 銀行はもうあいていますか。 | × | ×（注意あり） | `puka oleti konu alo [あ?] ka?` |
| 夕食のあと散歩した。 | × | ○ | `pasu topo waka aputi tinepa.` |
| 妹は泳ぎたがっている。 | ○ | ○ | `sula wonuto suwimona.` |
| 子供だって分かる。 | × | × | `mo silupa ka?` |
| 弟は遊んでばかりいる。 | ○ | ○ | `pulata aloi konu puleo.` |
| 約束を忘れたりしない。 | × | ×（注意あり） | `pulomisa [忘れ?].` |
| 明日は雪が降らないでしょう。 | × | ○ | `sunoa putu no pao moloa.` |
| 彼女は許さないだろう。 | ○ | ○ | `li putu no pokio.` |
| 友達といっしょに住んでいる。 | × | ○ | `tuki lipo witute pulena.` |
| これはなんの音ですか。 | × | ○ | `iliu pio wata souna ka?` |
| 一年ごとに会う。 | ○ | ○ | `mito epule ila.` |
| 三人のうちで誰が一番速いですか。 | ○ | ○ | `kua pio mosi pasute inute te mana ka?` |
| 火事によって家が消えた。 | × | ×（注意あり） | `[よ?] pasu panaso usa tote paila.` |
| 会議において彼が話した。 | × | ×（注意あり） | `li pasu toko neta tote kopuka [て?].` |
| それはまさに私の考えだ。 | × | ○ | `li leai pio mi aita.` |
| 健康のために野菜を食べる。 | ○ | ○ | `ito weja pote ilapa.` |
| 家を建てるためのお金がない。 | × | ○ | `mopa no alo pote puimona usa.` |
| ひと月に一度、祖母に会う。 | × | ○ | `mito kilana pa monata pa taima.` |
| 兄は学校へでかけた。 | × | ×（注意あり） | `pulata sukula [かけた?].` |
| どんなに疲れていても、彼は働く。 | ○ | ○ | `oluto peli pio tilete, li woko.` |
| 誰が来ても、会わない。 | ○ | ○ | `oluto awa komo, no mito.` |
| 一人ずつ部屋に入った。 | × | ○ | `pasu enato luma inute jewuna.` |
| 警官に駅への道をたずねた。 | × | ○ | `pasu asuko loka tote sutea tote kopa.` |
| 五年ぶりに雪が降った。 | × | ○ | `sunoa pusi pasu pao aputi pe ila.` |
| 母は今ごろ料理をしている。 | × | ○ | `mama naui konu kuko.` |
| 新しいやつを買った。 | × | ×（注意あり） | `pasu puo nue [やつ?].` |
| 彼女の親切をあてにするな。 | × | × | `kaii no lelo li!` |
| 彼はたいした医者ではない。 | × | ○ | `li no pio lase toka.` |
| 一人につき二つ食べた。 | × | ×（注意あり） | `pasu ito to tote pa mana [つき?].` |
| 彼女は優しさで有名だ。 | × | ×（注意あり） | `li pio pamuse atute [優しさ?].` |
| 肉や新しい野菜を買った。 | ○ | ○ | `pasu puo mita e nue weja.` |
| いったい誰が来たの？ | × | ○ | `kua pasu komo ka?` |
| 弟になにを買いましたか。 | × | ○ | `pasu puo wata tote pulata ka?` |
| 車の止めかたが分からない。 | × | ○ | `mi no weko aua alujo kala ka.` |
| 高橋さん、おはよう。 | × | ○ | `kute mola. Takasi.` |
| 山田さん、ありがとう。 | ○ | ○ | `Jamata. mi tanako tu.` |
| Nobody had to wait outside. | × | ○ | `awa pasu no nijo matona atute utuwa.` |
| No one has to come tomorrow. | × | ○ | `awa no nijo komona moloa.` |
| 知らないことがあれば聞いてください。 | × | ○ | `pilisu, ipu no mona alo, asuko!` |
| I talked with Mr Smith, the new manager. | ○ | ○ | `mi pasu toko witute Sumisu e nue manaka.` |
| This is Anna, the teacher. | ○ | ○ | `iliu pio Ana e titusa.` |
| I want to sit down and drink water. | ○ | ○ | `mi wonuto sitona e likona jeta.` |
| He doesn't want to go home and be bored. | × | ○ | `li no wonuto letulona, e li no wonuto piona potete.` |
| She will run for mayor. | × | ○ | `li putu tolo pekomona meoka.` |
| Please don't bring up that problem. | × | ○ | `pilisu, no toko paute teliu pulopa!` |
| His clothes are behind the times. | × | ○ | `li kulosa pio ole.` |
| The board meeting was long. | × | ○ | `mene nileta mitina pasu pio lote.` |
| This is one of the best songs. | ○ | ○ | `iliu pio pa mosi kute soma.` |
| You can come any day. | × | ○ | `tu kani anati komo.` |
| It is up to him. | × | ○ | `li masi poso.` |
| How was the weather in Kyoto? | ○ | ○ | `weta aua pasu alo atute Kioto ka?` |
| The window closed by itself. | × | ○ | `winuta aloni pasu kuloso.` |
| We need a 20% cut. | × | ×（注意あり） | `misu nijo to pulu pepuka [cut?].` |
| 旅行は中止することにした。 | × | ○ | `pasu poso kanukona tupipa.` |
| 祖父に手紙を書いた。 | ○ | ○ | `pasu kako sita tote kupana.` |
| 弟は車だけに興味がある。 | × | ○ | `pulata onuli oto inuta atute kala.` |
| どういう本ですか。 | × | ○ | `pio wata pupa ka?` |
| どういった理由ですか。 | × | ○ | `pio wata lisa ka?` |
| 音楽ということになると、彼女は詳しい。 | × | ○ | `li pio tetele paute musa.` |
| 歩くほうが健康のためだ。 | × | ○ | `wakona pio moli kute tote ilapa.` |
| そろそろ行こうか。 | ○ | ○ | `mi sati oleti iko ka?` |
| 心配しないで、私が払うよ。 | × | ○ | `no wuwo! mi pako.` |
| それは当然でしょう。 | × | ×（注意あり） | `li.` |
| Anna Brown is my teacher. | × | ○ | `Ana Pulaunu pio mi titusa.` |
| Hello Mr. Smith. | × | ○ | `kelosu. Sumisu.` |
| Oh, hi Anna. | × | ○ | `kelosu. Ana.` |
| How they found it is a secret. | × | ×（注意あり） | （空） |
| Just look at this photo. | × | ○ | `sio iliu popa!` |
| There is no time like now. | × | ×（注意あり） | （空） |
| 朝ごはんを何時に食べようか迷っている。 | × | ○ | `kani no poso sati ito putika atute wata ula ka.` |
| 先生に聞かないでください。 | × | ○ | `pilisu, no asuko tote titusa!` |
| Her son goes to high school. | ○ | ○ | `li sona iko tote ile sukula.` |
| See you next week. | ○ | ○ | `mi putu sio tu nete wika.` |
| We will see her next Sunday. | ○ | ○ | `misu putu sio li nete sunuta.` |
| 弟も正しいと思う。 | ○ | ○ | `omo pulata olusi pio kolete.` |

## 5. 今回見つけた誤り

点検で見つけた形で、別に作った文。21d64d5（v0.68）で確かめた。15番と16番のほかは、注意が出ない。

| 番号 | 形 | 例 | v0.68 | 何が起きたか |
|---|---|---|---|---|
| 1 | 〜てもらってもいいですか | ドアを開けてもらってもいいですか。 | `mi kani apelo tola ka?` | 「私がドアを開けてもよいか」になる。頼む相手が消える。会話でよく使う |
| 2 | 何回か・何度か | 京都へ何度か行った。 | `pasu iko tote Kioto aua mene taima.` | 「どれだけの回数」と、たずねる形（`aua mene taima`）になる |
| 3 | 事故はいつ起きたか | 事故はいつ起きましたか。 | `akika pasu oko atute wena ka?` | `oko` は「目を覚ます」。「火事が起きた。」は `apo` で正しい |
| 4 | 思い通り | 思い通りにできない。 | `kani no topo pilipa tote sutala.` | 「通り」が道（`sutala`）になる |
| 5 | 流れ・足が早い（速い） | 川の流れが早い。 | `lipa wuwika pio ike.` | `ike` は時刻が早いこと。`pasute` のはず。漢字は「早い」と書かれることが多い |
| 6 | 〜ことに決まった | 彼を雇うことに決まった。 | `emukona li pasu poso.` | 「雇うことを、彼が決めた」になる |
| 7 | ご迷惑をお掛けします | ご迷惑をお掛けします。 | `awo nuesa.` | `awo` は物を掛ける。「迷惑を掛ける」のひとまとまりで読む |
| 8 | できてますね | できてますね。 | `pasu komo.` | `komo`（来る）になる。「できた」は直っているが、「できて（い）ます」が残る |
| 9 | 正しいことではない | It is not right to lie. | `juona lija no pio laie.` | right が「右」（`laie`）になる |
| 10 | be broken（状態） | This clock is always broken. | `somena aloi puleko iliu wuta.` | 「誰かがいつもこの時計を壊す」になる。「The window is broken.」は正しい |
| 11 | Where are you headed? | Where are you headed? | `somena imo tu atute wela ka?` | 「誰かが、あなたを向ける」になる |
| 12 | party（一行・一団） | The party reached the village. | `naluwa pasu liwo pilama.` | `naluwa` は宴会 |
| 13 | settle down（落ち着いて住む） | He settled down in Tokyo. | `li pasu pekomo kue atute Tokio.` | 「静かになった」になる |
| 14 | passage（文章） | I read a passage from the book. | `mi loto weia pulomute pupa.` | 言いかえの表の passage → way で、「道を読む」になる |
| 15 | hang up + 物 | She hung up her coat. | `li pasu sutopo [the?] [call?] li kuta.` | 言いかえの表の hung up → stopped the call が、上着にも当たる（注意は出る） |
| 16 | めちゃくちゃな状態 | 部屋がめちゃくちゃだ。 | `luma pio [めちゃくちゃ?].` | 言いかえの表の「めちゃくちゃ → とても」は、述語では使えない（注意は出る） |

## 6. 言いかえの表の確かめ（70組）

| 表 | 組 | 合う | 細部が落ちる | 合わない |
|---|---|---|---|---|
| SYN_JA63 | 30 | 23 | 6 | 1 |
| SURU_JA63 | 15 | 14 | 1 | 0 |
| SYN_EN63 | 25 | 16 | 9 | 0 |
| **計** | **70** | **53 = 76%** | **16** | **1** |

- 合わない: 災難 → 災害（災難は、その人にふりかかった不運。災害は地震や洪水）。「不運なこと」のほうが近い。
- 細部が落ちる: ついさっき → 最近、上等な → 良い、見物人 → 見る人、奴 → 人、お宅 → 家（相手の家）、ペット → 動物、目撃 → 見る、estate → land、hasty → quick、ferry → ship、annoyed → angry、satisfactory → good、quarrel → fight、burned down → burned、villa → house、conceited → proud。
- このうち ついさっき は「少し前」、お宅 は「あなたの家」にできる。ほかは、このままでよいと考える。
- 組の意味が合っていても、文の中の使い方で外れることがある（§5 の14〜16）。表に、使ってよい形（後ろに名詞が来るとき、など）を足すとよい。

## 7. すすめる順（翻訳機の担当へ）

1. **§5 の 1・2・3・7・8**（会話でよく使い、注意もなく意味が変わる）。
2. **§5 の 14〜16**（言いかえの表が当たりすぎる所）。
3. **§4 の残り**: 〜に黙るよう頼む、〜時に、なく、〜につき、優しさで、〜のやつ。
4. 語や言いかえの候補は、**会話の文の数え上げからも選ぶ**。
5. **§5 の残り**。

## 8. 1文ごとの判定

[translation_check_round5.csv](translation_check_round5.csv) に、355文の出どころ（T は再配布データの行番号、B は組・場面・番号）、主な標本か、版ごとの「注意なし」と判定を置いた。元の文と訳は入れていない。

判定は、AI 1つが1回読んだもの。

## 出典

- Tatoeba. *Tatoeba: Collection of sentences and translations*. https://tatoeba.org （CC BY 2.0 FR）
- Rikters, M., Ri, R., Li, T., & Nakazawa, T. (2019). Designing the Business Conversation Corpus. *Proceedings of the 6th Workshop on Asian Translation*. https://www.aclweb.org/anthology/D19-5204.pdf
