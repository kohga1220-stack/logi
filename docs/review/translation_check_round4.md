# 訳の正しさの点検 第4回（v0.66 と v0.67）

[第3回](translation_check_round3.md)（v0.63）のあと、Log1 が文の入口と誤りの直し（v0.64〜v0.66）と、道具の「で」・50語など（v0.67）を出した。直した本人でない担当（Duet）が、新しい文で調べた記録です。

## 1. 決まり（訳を見る前に固定）

この節は、点検する文を1つも訳していない時点で書き、コミットした。書いていないことは、第1回〜第3回の §1 と同じ。あとで決めたことは §1.6 に書く。

### 1.1 対象

- 新: `claude/v067-words` の 9913f8b（v0.67）。
- 途中: `claude/v066-entrances` の f16859d（v0.66）。v0.66 と v0.67 を分けて測り、入口の直しと、語などの追加の効きを分ける。
- 旧: e26da83（v0.63、第3回と同じ）と、19a596d（v0.51、第1回と同じ）。
- 同じ文を4つの版で訳して比べる。v0.66 と v0.67 は、この時点では `main` に入っていない。

### 1.2 文

- 第3回の §1.2 で取り分けた**第4回**の組（T 日1200・T 英1200・B 日600・B 英543、SHA-256 17a14018d860fe84…）を使う。どの版でもまだ訳していない。
- Log1 が、調整に使った文の指紋（`docs/review/tatoeba_hashes_used.txt`、v0.66 で追加）を置いてくれた。文か対の相手が指紋に当たるものと、v0.67 のリポジトリにある文は、訳す前に除いた。残りは T 日1075・T 英1097・B 日591・B 英534（10d369c514b222db…）。T で除いたのは9〜10%で、第3回の見積もり（10%ほど）と合う。
- **最後の測定用**と第5回の組も、文を見ずに、同じ方法で除いた（b6b0bca301de719f… と 421f98c1d2247249…）。最後の測定用は、最後の版が決まるまで訳さず、Log1 にも渡さない。
- **主な標本**: それぞれの組の先頭から、T の日英 各100文、B の日英 各60文。計320文。**追加の標本**: v0.67 で「注意なし」の文が、T の日英で各60文、B の日英で各30文になるまで足す。

### 1.3 「注意なし」

第1回と同じ。v0.66 で足された「カンマの後ろだけを訳しました」は、訳が欠けた知らせなので「注意あり」。

### 1.4 読み方と判定

- 4つの版の訳を1つの山に混ぜ、並べ替えて読む。版・元の文・注意の有無は表示しない。語の意味は v0.67 の辞書で引く。読みを保存して書き込めないようにしてから、元の文を開く。
- 判定の記号と「迷ったら悪いほうに付ける」は、これまでと同じ。提案059〜062 で決めた形（`no nijo` + 動名詞、持ち主 + `sina`、道具の `witute`、わけの `pikosu` + 名詞、`pa` + 名詞 など）は、誤りにしない。
- 頭の語やつなぎの語だけが落ちて、残りが正しい訳は B。落ちたことで話の中身が変わるときは C。
- 版の比べ方: 「A か M」だった文が片方の版だけだった数を並べ、符号検定（両側）をかける。v0.63 と v0.66、v0.66 と v0.67、v0.51 と v0.67 の3通り。3通りとも、結果にかかわらず載せる。
- 入口の直しは D を B に変える直しなので、「D 以外（一部でも伝わる）」の数も、別に並べる。

### 1.5 第3回に挙げた形の確かめ

第3回の §3〜§5 の形について、同じ型の**別の文**を、訳を見る前に58文書いた（SHA-256 は ea886fd5bba7b679…。§4 に全文）。元の文を見ながら判定するので、割合は2節の数と比べない。

### 1.6 訳を見たあとで決めたこと

- 読みを作る道具が、代名詞の語釈を出さなかったため、`selu`（自分）を「彼ら」と読んだ項目が5つある（読みの記録はそのまま残した）。判定では、文法書どおり「自分」と読んだ。どちらの版にも同じに当たるので、版の比べ方には響かない。
- `li` は、これまでどおり「それ」とも読む。
- §3 の数え上げは、判定のあとに行った。最後の測定用・第4回・第5回の文と、指紋に当たる文は、除いて数えた。

## 2. 結果

### 2.1 まとめ

- **v0.66 の入口の直しは、効く向きに出ている**。主な標本の320文で、意味が保たれたのは v0.51 で103文、v0.63 で109文、v0.66 で113文、v0.67 で114文。v0.63 → v0.66 は、良くなったのが4文、悪くなったのが0文（符号検定、両側 p = 0.13）。向きはそろっているが、この数だけでは偶然を除けない。
- **v0.67（50語と、道具の「で」など）は、この標本ではほとんど動かない**。訳が変わったのは320文のうち5文で、判定が良くなったのは1文。控えの3,297文でも、変わったのは49文（1.5%）。語を50足しても、初めて見る文にはめったに当たらない。
- v0.51 → v0.67 は、良くなったのが11文、悪くなったのが0文（p = 0.001）。第3回と同じく、積み重ねは効いている。
- **注意なしの訳の重い誤り**は、v0.63 の 22/138（16%）から、v0.67 の 19/141（13%）。減る向きだが、差は小さい。
- **会話の英語で、訳が空になる文は半分になった**（995文のうち 250文 → 127文）。第3回にすすめた「頭のひとこと」の直しの効き。
- **日本語は、ほとんど動いていない**。T の日本語で `[ ]` が残る文は、12,484文のうち 6,335文 → 6,193文（51% → 50%）。会話では1,060文のうち 756文 → 746文（71% → 70%）。**次にいちばん効くのは、日本語のひらがなの切れ端**と考える。§3 に、形ごとの作例を41並べた。

### 2.2 意味が保たれた割合（主な標本 320文。注意の有無を問わない）

| A の数 | v0.51 | v0.63 | v0.66 | v0.67 | v0.67 の M・B・C・D |
|---|---|---|---|---|---|
| T 日本語（100）| 30 | 31 | 33 | 33 | 1・18・17・31 |
| T 英語（100）| 47 | 49 | 49 | 49 | 1・12・12・26 |
| B 日本語（60）| 12 | 15 | 15 | 15 | 0・7・20・18 |
| B 英語（60）| 14 | 14 | 16 | 17 | 0・7・18・18 |
| 日本語 計（160）| 42 | 46 | 48 | 48 = 30%（23〜38%）| 1・25・37・49 |
| 英語 計（160）| 61 | 63 | 65 | 66 = 41%（34〜49%）| 1・19・30・44 |
| **計（320）** | **103 = 32%** | **109 = 34%** | **113 = 35%** | **114 = 36%（31〜41%）** | 2・44・67・93 |

| 比べ方（A か M）| 訳が変わった文 | 良くなった | 悪くなった | p（両側）|
|---|---|---|---|---|
| v0.63 → v0.66 | 15 | 4 | 0 | 0.13 |
| v0.66 → v0.67 | 5 | 1 | 0 | 1.00 |
| v0.51 → v0.67 | 43 | 11 | 0 | 0.001 |

「D 以外（一部でも伝わる）」で数えると、v0.63 → v0.66 は 6 対 1（p = 0.13）、v0.51 → v0.67 は 9 対 1（p = 0.02）。

### 2.3 注意が出ない訳は、どれだけ信じてよいか（v0.67）

| | 注意なしの文 | A | M | B | **C・D（重い誤り）** |
|---|---|---|---|---|---|
| **主な標本** | **141** | 110 = 78% | 2 | 10 | **19 = 13%（9〜20%）** |
| うち日本語 | 56 | 45 | 1 | 3 | 7 = 12%（6〜24%）|
| うち英語 | 85 | 65 | 1 | 7 | 12 = 14%（8〜23%）|
| うち T | 100 | 81 | 2 | 8 | 9 = 9%（5〜16%）|
| うち B（会話）| 41 | 29 | 0 | 2 | 10 = 24%（14〜39%）|
| 追加の標本も入れた計 | 181 | 137 = 76% | 2 | 12 | 30 = 17%（12〜23%）|

注意が出た訳は、179文のうち保たれたのが4文。会話の文は、注意が出なくても4文に1文ほどが、意味の違う訳になる。

### 2.4 混ざっていた文を除くと、前の回の数は変わるか

指紋で、これまでの標本から、調整に使われた文を除いて数え直した。

| 回 | 版 | 全部 | 除いたあと |
|---|---|---|---|
| 第1回 | v0.51 | 102/320 = 32% | 99/311 = 32% |
| 第2回 | v0.51 → v0.62 | 104 → 110（320文）| 94 → 99（297文）|
| 第3回 | v0.51 → v0.63 | 104 → 113（320文）| 94 → 101（300文）|

割合も、版の差の向きも変わらない。前の回の結論はそのままでよい。

## 3. 訳せない文は、どこで止まっているか（v0.63 → v0.67）

数え方は、第3回の §3 と同じ（指紋に当たる文を除いたので、もとの文の数は少し違う）。

| | 文 | 訳が空 | `[ ]` が残る | うち1つだけ残る |
|---|---|---|---|---|
| B 英語 | 995 | 250 → **127** | 362 → 377 | 156 → 164 |
| T 英語 | 10,536 | 680 → 498 | 3,412 → 3,320 | 1,949 → 1,891 |
| B 日本語 | 1,060 | 0 | 756 → 746 | 387 → 384 |
| T 日本語 | 10,690 | 0 | 5,424 → 5,298 | 3,437 → 3,392 |

### 3.1 日本語のひらがなの切れ端: 形の一覧

T の日本語27,083文のうち、**2,437文（9%）は、残っているのがひらがなの切れ端1つだけ**。これらの文を読んで、同じ形の**別の文**を作り、v0.67 で確かめた。左の数は、その切れ端だけが残る文の数（同じ切れ端に、いくつかの形が混ざる）。

| 切れ端 | 形 | 作例 | v0.67 の訳 |
|---|---|---|---|
| とき 23 | 数・名詞 + のとき / 時 | 五歳のときに父が死んだ。 | `pama pasu taio tote [とき?] pe ila.` |
| とき |  | 昼食時に電話が鳴った。 | `tela pasu lijo lunusa tote [とき?].` |
| よう 22 | 動詞 + よう + 言う・頼む・勧める | 彼は私に待つよう言った。 | `li pasu juo [よう?] ta li mato tote mi.` |
| ない 20 | N のない N | 欠点のない人はいない。 | `mana no alo polosa [ない?].` |
| ない | 〜ていただけないでしょうか | 窓を閉めていただけないでしょうか。 | `winuta [ない?] ka?` |
| ら 34 | 〜がなかったら / 〜ましたら | 水がなかったら、生きられない。 | `kani no wuluwo [ら?] ta li pasu no oto jeta.` |
| ら |  | 駅に着きましたら電話します。 | `pono [ら?] ta li pasu alimo tote sutea.` |
| なければ 9 | N がなければ | 薬がなければ、彼は死ぬだろう。 | `metisa putu taio [なければ?].` |
| ころ 19 | 〜するところでは / 結局のところ | 結局のところ、彼は来なかった。 | `li pinali pasu no komo [ころ?].` |
| なく 17 | 〜に関係なく / 休みなく | 休みなく働いた。 | `pasu woko [なく?] inute olima.` |
| なります 9 | 〜歳になります | 来月二十歳になります。 | `nete monata to pulu ila [なります?].` |
| なった 11 | どうなったか | 彼女はその後どうなったか。 | `li, e [なった?] ka?` |
| あ 26 | あいている（開いている・空いている） | 窓があいている。 | `winuta konu alo [あ?].` |
| あ | N のあと | 彼は会議のあと帰った。 | `li pasu letulo witute kopuka [あ?].` |
| って 29 | 〜たがっている | 彼は独立したがっている。 | `li pio imike, patu li alo [って?].` |
| って | なんだって・何だって | 友達のためなら何だってする。 | `topo wata pote pulena [って?].` |
| り 41 | 〜たりしない・〜てばかり | 毎日寝てばかりだ。 | `neo epule teia, e pio [り?].` |
| しょう 9・あろう 8 | 〜ないでしょう・〜であろう | 彼は来ないでしょう。 | `li [しょう?].` |
| いっしょ 13 | いっしょに | 母といっしょに行く。 | `iko tote mama e [いっしょ?].` |
| なん 13 | なんの N | なんの本ですか。 | `pio [なん?] pupa ka?` |
| ご 12 | 〜ごとに | 日曜日ごとに公園へ行く。 | `iko sunuta witute [ご?] tote paka.` |
| うち 12 | 〜のうちで・〜のうち | 家族のうちで一番若い。 | `pio mosi jowe atute pamipa [うち?].` |
| よ 13・て 14 | 〜によって・〜において | 努力によって彼は成功した。 | `[よ?] pasu mukuto tote ejola.` |
| まさ 11 | まさに・まさか | 彼女はまさに出かけるところだ。 | `li suni tepato tote [まさ?].` |
| ため 11 | 〜のため + 動詞・〜ための N | 本を買うためのお金がない。 | `mopa no alo [ため?] ta li puo pupa.` |
| ひ 11 | ひと月・ひと休み・ひと口 | ひと月休んだ。 | `pasu lesuno [ひ?] e muna.` |
| かけた 10 | 微笑みかける・でかける | 彼女は私に微笑みかけた。 | `li mi mumija [かけた?].` |
| ても 10 | どんな…ても・どう…ても | どんなことがあっても行く。 | `wata sina iko [ても?].` |
| ずつ 9 | 〜ずつ | りんごを二つずつ配った。 | `pasu tisuto to apa [ずつ?].` |
| たず 9 | たずねる（かな書き） | 彼女に道をたずねた。 | `pasu neo loka atute li [たず?].` |
| ぶり 9 | 〜年ぶりに | 三年ぶりに彼に会った。 | `pasu mito li tote [ぶり?] te ila.` |
| ごろ 9 | 今ごろ | 彼は今ごろ家にいるだろう。 | `li naui putu alo [ごろ?] atute usa.` |
| やつ 9 | 〜やつ | 彼はいいやつだ。 | `li pio kute [やつ?].` |
| あて 9 | 〜をあてにする | 私は彼の助けをあてにしている。 | `mi koso li elupona [あて?].` |
| たい 9 | たいした・たいして〜ない | それはたいした問題ではない。 | `li no pio pulopa ta li pasu topo [たい?].` |
| つき 9 | 一日につき | 一日につき十ドル払う。 | `pako [つき?] onute teia pa pa pulu tokapa.` |
| さ 15 | 形容詞 + さ（正直さ以外） | この本は簡単さが大切だ。 | `iliu pupa ise [さ?] pio palese.` |
| や 12 | A や B（後ろが長いとき） | 君や君の友達に会いたい。 | `wonuto mitona tu pulena tu [や?].` |
| い 69 | いったい・お会いできる | いったいどこにいたの？ | `pasu alo [い?] ta li pasu juo atute wela ka?` |
| な 52 | なに（かな書き） | 彼女になにを言うべきか分からない。 | `mi no weko sati juo tote [な?] ka tote li.` |
| た 32 | 〜のしかた・〜かたを | 窓のしめかたを知らない。 | `no mo [た?] winuta [しめ?].` |

もう直っている近い形: 〜のためなら、〜ではなく B で、〜のほうがよい、「正直さで」、電話をかけた、なんてきれいな〜だろう。

気をつける所: `[ ]` を消すだけの直しは、しないほうがよい。「窓を閉めていただけないでしょうか。」は、切れ端だけでなく「閉める」も落ちている。切れ端が消えて、注意もなく意味の違う訳が出ると、今より悪くなる。

### 3.2 英語でまだ空になる、ふつうの文

作例: Tom Brown is here. / Hello Mr. Brown. / Oh, hi Tom. / How he did it is a mystery. / Just look at that dog. / There is no place like home. / No news is good news.

T で空になる498文の頭は、There is / are / was / were（35文）、How many・About how（7文）。形で見ると、2語の人名が主語、節が主語（How・Why・What …）、Just + 命令、現在分詞の主語（Just seeing …）、if のあとの , either など。

1つだけ残る語の上位（T）: of 21、out 20、as 19、set 10、and 9、than 7、not 6、is 6、how 6。v0.63 と比べると、and は17→9、so は11→4、along・childhood・aware・long はほとんど無くなった。of・out・as・set は変わらない。

## 4. 第3回に挙げた形は、別の文でも直っているか

訳を見る前に書いた58文で、v0.63 は12、**v0.67 は38**（65%）。残りのうち11文は、注意が出ない。

| 文 | v0.63 | v0.67 | v0.67 の訳 |
|---|---|---|---|
| 水曜日でもいいですか。 | × | ○ | `wetuna pio kute ka?` |
| 電子メールでもいいですか。 | × | ×（注意あり） | `[電子?] mela, patu pio kute ka?` |
| 中古でもいいです。 | × | ×（注意あり） | `[中古?], patu pio kute.` |
| ご連絡先を伺えますか。 | × | ×（注意あり） | `kani wiso [連絡先?] ka?` |
| お席の番号をいただけますか。 | ○ | ○ | `pilisu, eno seta numa tote mi!` |
| この記号はどういう意味ですか。 | × | ×（注意あり） | `iliu [記号?] mino wata ka?` |
| どういう意味で言ったのですか。 | × | × | `pasu juo atute minona ta li aua juo ka?` |
| 母に聞かないでください。 | × | × | `pilisu, no oo tote mama!` |
| 店員に値段を聞いた。 | × | ○ | `pasu asuko pelika tote kupela.` |
| 誰に聞けばいいですか。 | × | ○ | `sati asuko tote kua ka?` |
| 月が沈んだ。 | ○ | ○ | `muna pasu sinuto.` |
| 日が沈む前に帰ろう。 | × | ○ | `pipolu sana sinuto, misu letulo!` |
| もう三枚ください。 | × | ○ | `pilisu, eno te otese sina tote mi!` |
| もう一人来ます。 | × | ○ | `otese mana komo.` |
| 何を食べようか迷っている。 | × | × | `kani no poso misu ito wata ka.` |
| どこへ行こうか兄は迷っている。 | × | × | `pulata konu esiso misu iko tote wela ka.` |
| 彼に一人で泳いでもらいたくない。 | × | × | `aloni no wonuto li tote suwimona.` |
| My brother is a high school student. | × | × | `mi pulata pio ile sukula sutua.` |
| The high school is near the station. | × | × | `ile sukula alo nilute sutea.` |
| Quite a few shops were closed. | × | ○ | `somena pasu kuloso mene sopa.` |
| There were quite a few mistakes. | × | ○ | `mene misupa pasu alo.` |
| I will see him next Tuesday. | × | × | `mi putu sio nete tusuma tote li.` |
| See you next month. | × | × | `sio nete monata tote tu!` |
| He introduced me to his friend, Mr Brown. | × | ○ | `li pasu ineto mi tote li pulena Pulaunu.` |
| I hope it clears up tomorrow. | ○ | ○ | `mi opo li pilito moloa.` |
| The fish will spoil in this heat. | × | ○ | `tosa putu loko inute iliu ika.` |
| Hold on a moment, please. | ○ | ○ | `pilisu, sumoli mato!` |
| I will do the rest tomorrow. | × | ○ | `mi putu topo mene sina ta li lemeno moloa.` |
| Where is the rest of the cake? | × | ○ | `keka ta li lemeno alo atute wela ka?` |
| It holds up to ten people. | ○ | ○ | `li olako pa pulu o lese mana.` |
| His uncle left him a fortune. | × | × | `li unuka pasu lepo luna tote li.` |
| Any news? | × | ○ | `tu oto nota ka?` |
| Any problems? | × | ○ | `tu oto mene pulopa ka?` |
| Sure, I can come at six. | ○ | ○ | `mi kani opupi komo atute ula so.` |
| Right, let's start the meeting. | × | ○ | `misu sutato mitina!` |
| Hmm, that is strange. | × | ○ | `teliu pio sutape.` |
| First of all, we need a plan. | ○ | ○ | `misu pusi nijo puloa.` |
| Hi Anna, how was the trip? | × | ○ | `kelosu. Ana, tupipa aua pasu pio ka?` |
| Of course, you can use my desk. | ○ | ○ | `tu kani opupi juso mi tesuka.` |
| In the kitchen, she found a cat. | ○ | ○ | `li pasu paino kata inute kisena.` |
| 十五歳のとき日本に来た。 | × | ×（注意あり） | `pasu komo [とき?] tote Sapanu pa pulu pe ila.` |
| 彼に手伝うよう頼んだ。 | × | ×（注意あり） | `pasu tano [よう?] ta elupo ta tote li.` |
| 駅に着いたら電話してください。 | ○ | ○ | `pilisu, ipu alimo tote sutea, pono!` |
| 音楽のない生活は考えられない。 | × | ×（注意あり） | `lipasa kani no kanao musa [ない?].` |
| 家族のためなら我慢する。 | × | ○ | `tolemo pote pamipa.` |
| 天気はどうなるだろう。 | × | ×（注意あり） | `weta [なる?].` |
| I am so hungry tonight. | × | ○ | `mi peli pio unupe tonita.` |
| It will not take long. | × | ○ | `li putu no teko lote taima.` |
| We want peace, not war. | × | ○ | `misu no wonuto woa, patu misu wonuto eiwa.` |
| The game is finished. | × | ○ | `kema pinu pino.` |
| Be home before dark. | × | ○ | `alo atute usa pipolu naita!` |
| I will pay by card or by cash. | × | ○ | `mi putu pako atute jiluwa o kesa.` |
| 姉も高いと思う。 | × | × | `omo sula olusi pio ile.` |
| 私は手伝いたいことがあります。 | ○ | ○ | `mi oto sina ta wonuto elupona ta.` |
| 母は隣の人の誰も信じない。 | ○ | ○ | `mama enuti no pipo nepa mana.` |
| What is the matter with this computer? | × | ○ | `wata pasu apo tote iliu koma ka?` |
| We ordered three pizzas. | × | ○ | `misu pasu meko oleja pote te nisa.` |
| No thanks, I'm full. | × | ×（注意あり） | `mi nipi pinu ito.` |

## 5. 今回見つけた誤り

点検で見つけた誤りをもとに作った文。9913f8b（v0.67）で確かめた。18番のほかは、注意が出ない。

| 番号 | 形 | 例 | v0.67 | 何が起きたか |
|---|---|---|---|---|
| 1 | 名前、こんにちは | 田中さん、こんにちは。 | `Tanaka.` | あいさつが**黙って消える**。「こんにちは、田中さん。」は正しい |
| 2 | Nobody had to … | Nobody had to pay. | `awa masi pasu no pako.` | `masi … no` は「〜してはならない」。v0.64 の `no nijo` が、nobody には効いていない |
| 3 | 分からないことがあったら | 分からないことがあったら聞いてください。 | `pilisu, ipu no wekona alo, oo!` | 「分かることがなければ」になる。「聞く」も `oo`（耳で聞く）のまま |
| 4 | A、the 役職（同じ人） | He is dealing with Mr Brown, the bank manager. | `li konu amuto Pulaunu e puka manaka.` | 同じ人が2人になる。introduce の形（第3回 §5 の12）は直っている |
| 5 | want to A and B | She wants to stay and be with us. | `li wonuto suteona, e li alo witute misu.` | B が「したいこと」でなく事実になる。否定（don't want to A and be B）では意味が逆に近い |
| 6 | run for 役職 | He will run for president. | `li putu lano pote putesa.` | 「社長のために走る」になる |
| 7 | bring up（話題） | She brought up a good point. | `li pasu nuluko kute pina.` | `nuluko` は子供を育てる |
| 8 | behind the times | Your ideas are behind the times. | `mene tu aita alo peite mene taima.` | 「多くの時間の後ろ」になる |
| 9 | board meeting | He attended the board meeting. | `li pasu atemo polupa mitina.` | `polupa` は木の板 |
| 10 | one of the 最上級 | This is one of the city's oldest buildings. | `iliu pio pa sima mosi ole nuila.` | 「の1つ」が消え、「ある市のいちばん古い建物」になる |
| 11 | any day | They can meet any day. | `lisu kani mito epule teia.` | 「毎日会える」になる |
| 12 | It's up to 人 | It's up to her. | `li upi alo tote li.` | you のときだけ直っている |
| 13 | How was N 前置詞句? | How was the food at the party? | `puta aua pasu alo atute naluwa ka?` | 「どのようにあったか」になる |
| 14 | by itself + open | The door opened by itself. | `tola ta selu pasu apelo ta.` | 目的語が落ちた、読めない形になる。go out は正しい |
| 15 | N % + 名詞 | There will be a 10% cut. | `teli putu pio pa pulu katona.` | 「10の切断」になる |
| 16 | 〜は…することにした | 会議は延期することにした。 | `kopuka pasu poso potutona.` | 会議が決めたことになる。対象の「は」 |
| 17 | 人に手紙を書く | 両親に手紙を書く。 | `kako sita onute papena.` | 「両親の上に」。「友達に手紙を書いた。」は `tote` で正しい |
| 18 | 〜だけに興味がある・を持つ | 彼女は音楽だけに興味を持っている。 | `li onuli pio inape.` | 何に、が消える（注意は出る） |
| 19 | どういう N・どういった N | どういう人ですか。 | `pio mana ta li aua juo ka?` | 「どう言う人」と切って読む（第3回 §5 の3の残り） |
| 20 | 〜ということになると | 仕事ということになると、彼は厳しい。 | `wenute somena poso juona witute soja, li pio sutete.` | 「仕事と言うことに決めるとき」になる |
| 21 | 〜するほうが N のためだ | 早く寝るほうが体のためだ。 | `neona ewi moli pio sina pote pota.` | 読めない |
| 22 | 行こうか（誘い） | 鞄を置いて、行こうか。 | `sati puto teka, e mi sati iko ka?` | 「私は行くべきか」になる。誘いは `misu` |
| 23 | 心配しないで、〜 | 心配しないで、私がやるよ。 | `mi topo wipate wuwona.` | 「私が、心配なしにする」になる。相手への「心配するな」が消える |
| 24 | それは当然だ | それは当然です。 | `natupi pio li.` | 「当然」が述語でなく、副詞で前に出る |

## 6. すすめる順（翻訳機の担当へ）

1. **§3.1 のひらがなの切れ端**。日本語の9%ほどで、止まっている所がここだけ。
2. **§5 の 1〜5**（会話でよく使い、注意もなく意味が変わる）。
3. **§4 の残り**: 〜か迷っている、母に聞かないで、high school、next 曜日・See you next month、姉も…と思う。
4. **§3.2 の英語**: 2語の人名、Hello Mr. X、How … is a mystery、Just + 命令。
5. 語を足すのは、そのあと。50語を足しても、控えの文の訳は1.5%しか変わらなかった。

## 7. 1文ごとの判定

[translation_check_round4.csv](translation_check_round4.csv) に、360文の出どころ（T は再配布データの行番号、B は組・場面・番号）、主な標本か、版ごとの「注意なし」と判定を置いた。元の文と訳は入れていない。

判定は、AI 1つが1回読んだもの。最後の版では、別の AI（Antigravity）にも同じ文を採点してもらい、突き合わせる予定。

## 出典

- Tatoeba. *Tatoeba: Collection of sentences and translations*. https://tatoeba.org （CC BY 2.0 FR）
- Rikters, M., Ri, R., Li, T., & Nakazawa, T. (2019). Designing the Business Conversation Corpus. *Proceedings of the 6th Workshop on Asian Translation*. https://www.aclweb.org/anthology/D19-5204.pdf
