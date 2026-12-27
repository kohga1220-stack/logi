# 例文コーパスの確認表

`tools/make_review.py` で生成。不自然な文や訳は、id を挙げて教えてください。
確認した文は `corpus/review_status.csv` の status を reviewed に書き換えます。

| id | 機能 | Logi | 日本語訳 |
|---|---|---|---|
| 1 | basic | mi ito pana. | 私はパンを食べる。 |
| 2 | basic | tuka liko jeta. | 犬は水を飲む。 |
| 3 | adjective | mi sio lase kata. | 私は大きい猫を見る。 |
| 4 | past | mi pasu ito apa. | 私はリンゴを食べた。 |
| 5 | future | li putu iko tote sukula. | 彼は学校へ行くだろう。 |
| 6 | progressive | tuka konu lano. | 犬は走っている。 |
| 7 | perfective | li pinu ito apa. | 彼はリンゴを食べてしまった。 |
| 8 | negation | mi no ito pana. | 私はパンを食べない。 |
| 9 | past-negation | li pasu no komo. | 彼は来なかった。 |
| 10 | past-progressive | mi pasu konu loto. | 私は読んでいた。 |
| 11 | future-perfective | mi putu pinu ito apa. | 私はリンゴを食べてしまうだろう。 |
| 12 | question-yesno | tu ito apa ka? | あなたはリンゴを食べますか？ |
| 13 | question-what | tu laiko wata puta ka? | あなたはどんな食べ物が好きですか？ |
| 14 | question-who | kua komo ka? | 誰が来ますか？ |
| 15 | comparative | mi pio moli kute tanute tu. | 私はあなたより良い。 |
| 16 | superlative | mi mosi laiko apa. | 私はリンゴが最も好きだ。 |
| 17 | equality | li pio seme tote mi. | 彼は私と同じだ。 |
| 18 | relative-clause | mi sio mana ta li lano. | 私は走っている人を見る。 |
| 19 | relative-clause | mi sio mana ta li pasu kipo apa tote mi. | 私は私にリンゴをくれた人を見る。 |
| 20 | gerund | mi laiko lotona. | 私は読むことが好きだ。 |
| 21 | gerund | mi wonuto komona. | 私は来ることを欲する。 |
| 22 | causative | mi koso li tote komona. | 私は彼を来させる。 |
| 23 | subjunctive | ipu mi wutu pio pata, mi wutu pulaio. | もし私が鳥なら、飛ぶだろうに。 |
| 24 | coordination-and | mi ito pana e apa. | 私はパンとリンゴを食べる。 |
| 25 | coordination-or | tu laiko tuka o kata ka? | あなたは犬または猫が好きですか？ |
| 26 | contrast | mi laiko tuka, patu mi no laiko kata. | 私は犬が好きだが、猫は好きではない。 |
| 27 | consequence | li pio kute titusa, sonu mi laiko li. | 彼は良い先生だ、だから私は彼が好きだ。 |
| 28 | numeral | mi oto to pulu ila. | 私は20歳だ。 |
| 29 | numeral | mi oto to pulu pe ila. | 私は25歳だ。 |
| 30 | preposition-in | tuka alo inute sukula. | 犬は学校の中にいる。 |
| 31 | preposition-on | kata alo onute kala. | 猫は車の上にいる。 |
| 32 | preposition-for | mi ito pana pote tu. | 私はあなたのためにパンを食べる。 |
| 33 | preposition-from | li komo pulomute sukula. | 彼は学校から来る。 |
| 34 | preposition-with | mi iko witute tu. | 私はあなたと行く。 |
| 35 | dative | mi pasu kipo apa tote tu. | 私はあなたにリンゴをあげた。 |
| 36 | adverb | li pasuti lano. | 彼は速く走る。 |
| 37 | adverb | li peli pasuti lano. | 彼はとても速く走る。 |
| 38 | modal | mi kani lano. | 私は走れる。 |
| 39 | plural | mene tuka alo inute sukula. | 多くの犬が学校の中にいる。 |
| 40 | possession | tu tuka pio lase. | あなたの犬は大きい。 |
| 41 | reflexive | li sio selu. | 彼は自分を見る。 |
| 42 | unspecified-agent | somena ito apa. | 誰かがリンゴを食べる。 |
| 43 | pronoun-inclusive | misu iko tote sukula. | 私たち（聞き手を含む）は学校へ行く。 |
| 44 | pronoun-exclusive | mipu iko tote sukula. | 私たち（聞き手を含まない）は学校へ行く。 |
| 45 | question-where | tuka alo atute wela ka? | 犬はどこにいますか？ |
| 46 | question-where-to | tu iko tote wela ka? | あなたはどこへ行きますか？ |
| 47 | question-when | tu putu komo atute wena ka? | あなたはいつ来るでしょうか？ |
| 48 | question-why | tu waia no ito apa ka? | なぜあなたはリンゴを食べないのですか？ |
| 49 | question-how | tu aua pasu komo ka? | あなたはどうやって来たのですか？ |
| 50 | modal-negation | mi kani no lano. | 私は走れない。 |
| 51 | modal-tense | mi masi pasu ito apa. | 私はリンゴを食べなければならなかった。 |
| 52 | conj-because | pikosu li pio titusa, mi laiko li. | 彼が先生だから、私は彼が好きだ。 |
| 53 | conj-when | wenute li komo, mi iko. | 彼が来るとき、私は行く。 |
| 54 | conj-while | wailu li loto, mi ito. | 彼が読む間、私は食べる。 |
| 55 | conj-before | pipolu li komo, mi ito. | 彼が来る前に、私は食べる。 |
| 56 | conj-after | aputi li pasu komo, mi ito. | 彼が来た後で、私は食べる。 |
| 57 | conj-until | utilu li komo, mi mato. | 彼が来るまで、私は待つ。 |
| 58 | conj-although | oluto li pasu komo, mi pasu no iko. | 彼が来たのに、私は行かなかった。 |
| 59 | demonstrative | iliu apa pio kute. | このリンゴは良い。 |
| 60 | demonstrative | mi laiko teliu. | 私はあれが好きだ。 |
| 61 | place-deixis | mi iko tote ili. | 私はここへ行く。 |
| 62 | answer-yes | jesu, mi laiko apa. | はい、私はリンゴが好きです。 |
| 63 | answer-no | no, mi no laiko apa. | いいえ、私はリンゴが好きではありません。 |
| 64 | how-many | tu pasu ito aua mene apa ka? | あなたはリンゴをいくつ食べましたか？ |
| 65 | how-old | tu oto wata ila ka? | あなたは何歳ですか？ |
| 66 | greeting-hello | kelosu, mi laiko apa. | こんにちは、私はリンゴが好きです。 |
| 67 | greeting-goodbye | kupaju. | さようなら。 |
| 68 | greeting-please | pilisu, iliu pio kute. | どうぞ、これは良いです。 |
| 69 | imperative | ito apa! | リンゴを食べなさい。 |
| 70 | imperative-polite | pilisu, ito apa! | リンゴを食べてください。 |
| 71 | imperative-go | iko tote ili! | ここへ行きなさい。 |
| 72 | prohibition | no ito apa! | リンゴを食べるな。 |
| 73 | prohibition-polite | pilisu, no ito apa! | リンゴを食べないでください。 |
| 74 | hortative | misu ito apa! | リンゴを食べましょう。 |
| 75 | hortative-go | misu iko tote ili! | ここへ行きましょう。 |
| 76 | permission | mi kani ito apa ka? | リンゴを食べてもいいですか？ |
| 77 | permission-go | mi kani iko tote ili ka? | ここへ行ってもいいですか？ |
| 78 | request-question | tu kani ito apa ka? | リンゴを食べてくれませんか？ |
| 79 | request-question-polite | pilisu, tu kani ito apa ka? | リンゴを食べてもらえませんか？ |
| 80 | offer | mi sati ito apa ka? | リンゴを食べましょうか？ |
| 81 | greeting-morning | kute mola. | おはようございます。 |
| 82 | greeting-night | kute naita. | おやすみなさい。 |
| 83 | apology | mi pio moke. | すみません。 |
| 84 | thanks | mi tanako tu. | ありがとうございます。 |
| 85 | permission-statement | tu kani ito apa. | リンゴを食べてもいい。 |
| 86 | prohibition-statement | tu masi no ito apa. | リンゴを食べてはいけない。 |
| 87 | not-necessary | tu no nijo itona apa. | リンゴを食べなくてもいい。 |
| 88 | purpose | mi iko tote sukula pote itona apa. | 私はリンゴを食べるために学校へ行く。 |
| 89 | manner | kasolu li juo, mi iko. | 彼が言うように、私は行く。 |
| 90 | contrast | mi ito, patu li neo. | 私は食べる一方で、彼は寝る。 |
| 91 | calendar-date | li pio monata te teia pe. | 3月5日です。 |
| 92 | calendar-clock | mi oko atute ula te. | 私は3時に起きる。 |
| 93 | calendar-weekday | mito onute wetuna. | 水曜日に会う。 |
| 94 | calendar-month | mi iko inute monata te. | 私は3月に行く。 |
| 95 | time-every | mi lano epule wika. | 私は毎週走る。 |
| 96 | time-next | mi iko nete ila. | 私は来年行く。 |
| 97 | indirect-question | li pasu asuko mi pasu ito wata ka. | 彼は私が何を食べたか聞いた。 |
| 98 | indirect-question | mi no mo li komo ka. | 私は彼が来るかどうか知らない。 |
| 99 | indirect-command | li pasu juo mi sati ito apa. | 彼は私にリンゴを食べるように言った。 |
| 100 | indirect-command | li pasu juo mi sati no iko. | 彼は私に行くなと言った。 |
| 101 | quote-subject | li pasu juo selu komo. | 彼は来ると言った。 |
| 102 | indirect-request | li pasu tano mi sati ito apa. | 彼は私にリンゴを食べるように頼んだ。 |
| 103 | honorific-verb | titusa pasu juo. | 先生がおっしゃった。 |
| 104 | honorific-verb | kesuta alo. | お客様がいらっしゃいます。 |
| 105 | honorific-request | pilisu, ito! | 召し上がってください。 |
| 106 | honorific-request | pilisu, mato! | お待ちください。 |
| 107 | honorific-phrase | weluko! | いらっしゃいませ。 |
| 108 | honorific-phrase | mi tanako tu. | ごちそうさまでした。 |
| 109 | greeting-evening | kute ipa. | こんばんは。 |
| 110 | greeting-how-are-you | tu pio miwe ka? | お元気ですか？ |
| 111 | greeting-fine | mi pio miwe. | 元気です。 |
| 112 | wish-luck | kute luna! | 幸運を。 |
| 113 | wish-day | kute teia! | よい一日を。 |
| 114 | farewell-tomorrow | mi putu sio tu moloa. | また明日会いましょう。 |
| 115 | counter-drop | mi ito te apa. | 私はリンゴを3個食べる。 |
| 116 | counter-drop | to tuka alo. | 犬が2匹いる。 |
| 117 | ordinal | usa pio semuna te. | 家は3番目です。 |
| 118 | times | mi pasu iko te taima. | 私は3回行った。 |
| 119 | unit | mi liko to litapa jeta. | 私は水を2リットル飲む。 |
| 120 | compare-same | mi pio seme wuje tote li. | 私は彼と同じくらい忙しい。 |
| 121 | compare-not-as | li no pio seme pasute tote mi. | 彼は私ほど速くない。 |
| 122 | compare-verb | li sino moli poni tanute mi. | 彼女は私より上手に歌う。 |
| 123 | superlative-range | li pio mosi jowe inute misu. | 彼女は私たちの中で一番若い。 |
| 124 | change-adj | li pekomo kole. | 寒くなる。 |
| 125 | change-noun | li pasu pekomo titusa. | 彼は先生になった。 |
| 126 | change-gradual | li kulapi pekomo kole. | だんだん寒くなる。 |
| 127 | change-increasingly | li initi pekomo wuje. | ますます忙しくなる。 |
| 128 | make-adj | mi koso luma lase. | 私は部屋を大きくする。 |
| 129 | make-noun | mi koso li titusa. | 私は彼を先生にする。 |
| 130 | change-comparative | li pekomo moli kole. | もっと寒くなる。 |
| 131 | adverb-derived | li pieti sino. | 彼女は美しく歌う。 |
| 132 | adverb-derived | li api pasu lapo. | 彼女は幸せに笑った。 |
| 133 | adverb-derived | li poli toko. | 彼は礼儀正しく話す。 |
| 134 | adverb-dictionary | li pasuti lano. | 彼は速く走る。 |
| 135 | multiple | iliu pio to taima seme lase tote teliu. | これはあれの2倍大きい。 |
| 136 | multiple | li pio te taima seme pasute tote mi. | 彼は私の3倍速い。 |
| 137 | half | mi ito alema apa. | 私はリンゴを半分食べる。 |
| 138 | fraction | mi ito pa semuna te apa. | 私はリンゴの3分の1を食べる。 |
| 139 | percent | mi pasu ito to pulu pepuka apa. | 私はリンゴを20パーセント食べた。 |
| 140 | want | mi wonuto itona. | 私は食べたい。 |
| 141 | want-negation | mi no wonuto itona. | 私は食べたくない。 |
| 142 | want-past | mi pasu wonuto ikona. | 私は行きたかった。 |
| 143 | begin | li pasu sutato itona. | 彼は食べ始めた。 |
| 144 | finish | mi pasu pino lotona pupa. | 私は本を読み終わった。 |
| 145 | continue | li pasu konupo likona jeta. | 彼は水を飲み続けた。 |
| 146 | too-much | mi tui pasu ito. | 私は食べすぎた。 |
| 147 | too-adjective | iliu tui pio lase. | これは大きすぎる。 |
| 148 | easy-to | iliu pupa pio ise lotona. | この本は読みやすい。 |
| 149 | hard-to | iliu pupa pio tipike lotona. | この本は読みにくい。 |
| 150 | give | li pasu kipo pupa tote mi. | 彼は私に本をくれた。 |
| 151 | give | mi pasu kipo pupa tote li. | 私は彼に本をあげた。 |
| 152 | receive | mi pasu leso pupa pulomute li. | 私は彼から本をもらった。 |
| 153 | benefactive-give | mama pasu puo kulosa pote mi. | 母が私に服を買ってくれた。 |
| 154 | benefactive-receive | pulena pasu elupo mi. | 私は友達に助けてもらった。 |
| 155 | benefactive-receive | pulena pasu loto pupa pote mi. | 私は友達に本を読んでもらった。 |
| 156 | benefactive-give | mi pasu elupo li. | 私は彼を助けてあげた。 |
| 157 | benefactive-give-negation | li pasu no puo kulosa pote mi. | 彼は私に服を買ってくれなかった。 |
| 158 | experience | mi pinu loto pupa. | 私は本を読んだことがある。 |
| 159 | experience-negation | mi nepi pinu ito tosa. | 私は魚を食べたことがない。 |
| 160 | experience-question | tu epepi pinu loto pupa ka? | あなたは本を読んだことがありますか。 |
| 161 | plan | mi pulao lotona pupa. | 私は本を読むつもりだ。 |
| 162 | plan-negation | mi no pulao lotona pupa. | 私は本を読むつもりはない。 |
| 163 | decision | mi pasu poso lotona pupa epule teia. | 私は毎日本を読むことにした。 |
| 164 | just-now | mi onuli pasu loto pupa. | 私は本を読んだばかりだ。 |
| 165 | state-verb | li malo. | 彼は結婚している。 |
| 166 | state-verb | mi mo li. | 私は彼を知っている。 |
| 167 | progressive | li konu ito. | 彼は食べている。 |
| 168 | become-habit | li pasu pekomo lotona pupa. | 彼は本を読むようになった。 |
| 169 | decided-by-others | somena pasu poso malona nete monata. | 来月結婚することになった。 |
| 170 | about-to | mi suni ito. | 私は食べるところだ。 |
| 171 | in-the-middle | mi konu ito. | 私は食べているところだ。 |
| 172 | just-now | mi onuli pasu ito. | 私は食べたところだ。 |
| 173 | ability-change | mi pasu pekomo kani suwimo. | 私は泳げるようになった。 |
| 174 | result-state | winuta pio apele. | 窓が開いている。 |
| 175 | make-become | mi pasu koso li titusa. | 私は彼を先生にした。 |
| 176 | make-create | li pasu meko lunusa pote mi. | 彼は私に昼食を作ってくれた。 |
| 177 | quantity-adverb | mi meni pasu ito. | 私はたくさん食べた。 |
| 178 | all-adverb | mi epuli pasu ito li. | 私はそれを全部食べた。 |
| 179 | most | elumi epule mana pasu komo. | ほとんどの人が来た。 |
| 180 | not-very | iliu peli no pio ile. | これはあまり高くない。 |
| 181 | not-much | mi meni no ito. | 私はあまり食べない。 |
| 182 | a-little | mi sumoli pio tilete. | 私は少し疲れている。 |
| 183 | degree-noun | peli lase usa alo. | とても大きい家がある。 |
| 184 | partial-negation | no ewa pasu komo. | みんなが来たわけではない。 |
| 185 | partial-negation-all | no epule sutua pasu komo. | すべての学生が来たわけではない。 |
| 186 | partial-negation-always | mi no aloi ito mita. | 私はいつも肉を食べるわけではない。 |
| 187 | not-necessarily | li no suli komo. | 彼は必ずしも来ない。 |
| 188 | negative-pronoun | awa pasu no komo. | 誰も来なかった。 |
| 189 | negative-pronoun-object | mi pasu no ito aja. | 私は何も食べなかった。 |
| 190 | negative-pronoun-know | awa no mo. | 誰も知らない。 |
| 191 | not-only-object | mi no onuli ito apa, patu mi olusi ito panama. | 私はリンゴだけではなくバナナも食べる。 |
| 192 | not-only-subject | li no onuli pasu komo, patu li olusi pasu komo. | 彼だけではなく彼女も来た。 |
| 193 | not-only-predicate | li no onuli pio sumae, patu li olusi pio kue. | 彼は賢いだけではなく静かだ。 |
| 194 | nowhere | mi pasu no iko tote epule pupaka. | 私はどこにも行かなかった。 |
| 195 | everywhere | mi ito atute epule pupaka. | 私はどこでも食べる。 |
| 196 | never-once | mi nepi pasu ito mita. | 私は一度も肉を食べなかった。 |
| 197 | never-again | mi nepi aki iko. | 私は二度と行かない。 |
| 198 | no-existence | jeta no alo. | 水がない。 |

## 語注（辞書から機械的に生成）

- **1** `mi ito pana.`  
  mi=私(pronoun) ito=食べる/食う(verb) pana=パン(noun)
- **2** `tuka liko jeta.`  
  tuka=犬(noun) liko=飲む(verb) jeta=水(noun)
- **3** `mi sio lase kata.`  
  mi=私(pronoun) sio=見る/見かける(verb) lase=大きい/大きな(adj) kata=猫(noun)
- **4** `mi pasu ito apa.`  
  mi=私(pronoun) pasu=過去(marker) ito=食べる/食う(verb) apa=リンゴ/りんご/林檎(noun)
- **5** `li putu iko tote sukula.`  
  li=彼/彼女/それ(pronoun) putu=未来(marker) iko=行く(verb) tote=へ(prep) sukula=学校(noun)
- **6** `tuka konu lano.`  
  tuka=犬(noun) konu=進行(marker) lano=走る/駆ける(verb)
- **7** `li pinu ito apa.`  
  li=彼/彼女/それ(pronoun) pinu=完了(marker) ito=食べる/食う(verb) apa=リンゴ/りんご/林檎(noun)
- **8** `mi no ito pana.`  
  mi=私(pronoun) no=否定(marker) ito=食べる/食う(verb) pana=パン(noun)
- **9** `li pasu no komo.`  
  li=彼/彼女/それ(pronoun) pasu=過去(marker) no=否定(marker) komo=来る(verb)
- **10** `mi pasu konu loto.`  
  mi=私(pronoun) pasu=過去(marker) konu=進行(marker) loto=読む(verb)
- **11** `mi putu pinu ito apa.`  
  mi=私(pronoun) putu=未来(marker) pinu=完了(marker) ito=食べる/食う(verb) apa=リンゴ/りんご/林檎(noun)
- **12** `tu ito apa ka?`  
  tu=あなた(pronoun) ito=食べる/食う(verb) apa=リンゴ/りんご/林檎(noun) ka=疑問(marker)
- **13** `tu laiko wata puta ka?`  
  tu=あなた(pronoun) laiko=好む/気に入る(verb) wata=何(wh) puta=食べ物/食料/食物(noun) ka=疑問(marker)
- **14** `kua komo ka?`  
  kua=誰(wh) komo=来る(verb) ka=疑問(marker)
- **15** `mi pio moli kute tanute tu.`  
  mi=私(pronoun) pio=です(verb) moli=もっと(adv) kute=良い(adj) tanute=より(conj) tu=あなた(pronoun)
- **16** `mi mosi laiko apa.`  
  mi=私(pronoun) mosi=最も(adv) laiko=好む/気に入る(verb) apa=リンゴ/りんご/林檎(noun)
- **17** `li pio seme tote mi.`  
  li=彼/彼女/それ(pronoun) pio=です(verb) seme=同じ(adj) tote=へ(prep) mi=私(pronoun)
- **18** `mi sio mana ta li lano.`  
  mi=私(pronoun) sio=見る/見かける(verb) mana=人/人々/国民/人物(noun) ta=関係(marker) li=彼/彼女/それ(pronoun) lano=走る/駆ける(verb)
- **19** `mi sio mana ta li pasu kipo apa tote mi.`  
  mi=私(pronoun) sio=見る/見かける(verb) mana=人/人々/国民/人物(noun) ta=関係(marker) li=彼/彼女/それ(pronoun) pasu=過去(marker) kipo=保つ与える(verb) apa=リンゴ/りんご/林檎(noun) tote=へ(prep) mi=私(pronoun)
- **20** `mi laiko lotona.`  
  mi=私(pronoun) laiko=好む/気に入る(verb) lotona=読む(verb)+na(動名詞)
- **21** `mi wonuto komona.`  
  mi=私(pronoun) wonuto=欲する(verb) komona=来る(verb)+na(動名詞)
- **22** `mi koso li tote komona.`  
  mi=私(pronoun) koso=させる(verb) li=彼/彼女/それ(pronoun) tote=へ(prep) komona=来る(verb)+na(動名詞)
- **23** `ipu mi wutu pio pata, mi wutu pulaio.`  
  ipu=もし(conj) mi=私(pronoun) wutu=仮定(marker) pio=です(verb) pata=鳥(noun) mi=私(pronoun) wutu=仮定(marker) pulaio=飛ぶ/飛ばす(verb)
- **24** `mi ito pana e apa.`  
  mi=私(pronoun) ito=食べる/食う(verb) pana=パン(noun) e=と(conj) apa=リンゴ/りんご/林檎(noun)
- **25** `tu laiko tuka o kata ka?`  
  tu=あなた(pronoun) laiko=好む/気に入る(verb) tuka=犬(noun) o=または(conj) kata=猫(noun) ka=疑問(marker)
- **26** `mi laiko tuka, patu mi no laiko kata.`  
  mi=私(pronoun) laiko=好む/気に入る(verb) tuka=犬(noun) patu=しかし(conj) mi=私(pronoun) no=否定(marker) laiko=好む/気に入る(verb) kata=猫(noun)
- **27** `li pio kute titusa, sonu mi laiko li.`  
  li=彼/彼女/それ(pronoun) pio=です(verb) kute=良い(adj) titusa=先生/教師(noun) sonu=だから(conj) mi=私(pronoun) laiko=好む/気に入る(verb) li=彼/彼女/それ(pronoun)
- **28** `mi oto to pulu ila.`  
  mi=私(pronoun) oto=持つ(verb) to=2(num) pulu=十（位の単位）(num) ila=年(noun)
- **29** `mi oto to pulu pe ila.`  
  mi=私(pronoun) oto=持つ(verb) to=2(num) pulu=十（位の単位）(num) pe=5(num) ila=年(noun)
- **30** `tuka alo inute sukula.`  
  tuka=犬(noun) alo=ある(verb) inute=の中に(prep) sukula=学校(noun)
- **31** `kata alo onute kala.`  
  kata=猫(noun) alo=ある(verb) onute=の上に(prep) kala=車/自動車(noun)
- **32** `mi ito pana pote tu.`  
  mi=私(pronoun) ito=食べる/食う(verb) pana=パン(noun) pote=のために(prep) tu=あなた(pronoun)
- **33** `li komo pulomute sukula.`  
  li=彼/彼女/それ(pronoun) komo=来る(verb) pulomute=から(prep) sukula=学校(noun)
- **34** `mi iko witute tu.`  
  mi=私(pronoun) iko=行く(verb) witute=と(prep) tu=あなた(pronoun)
- **35** `mi pasu kipo apa tote tu.`  
  mi=私(pronoun) pasu=過去(marker) kipo=保つ与える(verb) apa=リンゴ/りんご/林檎(noun) tote=へ(prep) tu=あなた(pronoun)
- **36** `li pasuti lano.`  
  li=彼/彼女/それ(pronoun) pasuti=速く(adv) lano=走る/駆ける(verb)
- **37** `li peli pasuti lano.`  
  li=彼/彼女/それ(pronoun) peli=とても/大変(adv) pasuti=速く(adv) lano=走る/駆ける(verb)
- **38** `mi kani lano.`  
  mi=私(pronoun) kani=できる(adv) lano=走る/駆ける(verb)
- **39** `mene tuka alo inute sukula.`  
  mene=多くの/多い(adj) tuka=犬(noun) alo=ある(verb) inute=の中に(prep) sukula=学校(noun)
- **40** `tu tuka pio lase.`  
  tu=あなた(pronoun) tuka=犬(noun) pio=です(verb) lase=大きい/大きな(adj)
- **41** `li sio selu.`  
  li=彼/彼女/それ(pronoun) sio=見る/見かける(verb) selu=自分（再帰）(pronoun)
- **42** `somena ito apa.`  
  somena=誰か(pronoun) ito=食べる/食う(verb) apa=リンゴ/りんご/林檎(noun)
- **43** `misu iko tote sukula.`  
  misu=私たち（包括）(pronoun) iko=行く(verb) tote=へ(prep) sukula=学校(noun)
- **44** `mipu iko tote sukula.`  
  mipu=私たち（排他）(pronoun) iko=行く(verb) tote=へ(prep) sukula=学校(noun)
- **45** `tuka alo atute wela ka?`  
  tuka=犬(noun) alo=ある(verb) atute=で(prep) wela=どこ(wh) ka=疑問(marker)
- **46** `tu iko tote wela ka?`  
  tu=あなた(pronoun) iko=行く(verb) tote=へ(prep) wela=どこ(wh) ka=疑問(marker)
- **47** `tu putu komo atute wena ka?`  
  tu=あなた(pronoun) putu=未来(marker) komo=来る(verb) atute=で(prep) wena=いつ(wh) ka=疑問(marker)
- **48** `tu waia no ito apa ka?`  
  tu=あなた(pronoun) waia=なぜ(wh) no=否定(marker) ito=食べる/食う(verb) apa=リンゴ/りんご/林檎(noun) ka=疑問(marker)
- **49** `tu aua pasu komo ka?`  
  tu=あなた(pronoun) aua=どうやって(wh) pasu=過去(marker) komo=来る(verb) ka=疑問(marker)
- **50** `mi kani no lano.`  
  mi=私(pronoun) kani=できる(adv) no=否定(marker) lano=走る/駆ける(verb)
- **51** `mi masi pasu ito apa.`  
  mi=私(pronoun) masi=ねばならない(adv) pasu=過去(marker) ito=食べる/食う(verb) apa=リンゴ/りんご/林檎(noun)
- **52** `pikosu li pio titusa, mi laiko li.`  
  pikosu=なぜなら(conj) li=彼/彼女/それ(pronoun) pio=です(verb) titusa=先生/教師(noun) mi=私(pronoun) laiko=好む/気に入る(verb) li=彼/彼女/それ(pronoun)
- **53** `wenute li komo, mi iko.`  
  wenute=とき(conj) li=彼/彼女/それ(pronoun) komo=来る(verb) mi=私(pronoun) iko=行く(verb)
- **54** `wailu li loto, mi ito.`  
  wailu=間(conj) li=彼/彼女/それ(pronoun) loto=読む(verb) mi=私(pronoun) ito=食べる/食う(verb)
- **55** `pipolu li komo, mi ito.`  
  pipolu=前に(conj) li=彼/彼女/それ(pronoun) komo=来る(verb) mi=私(pronoun) ito=食べる/食う(verb)
- **56** `aputi li pasu komo, mi ito.`  
  aputi=後で/その後に(conj) li=彼/彼女/それ(pronoun) pasu=過去(marker) komo=来る(verb) mi=私(pronoun) ito=食べる/食う(verb)
- **57** `utilu li komo, mi mato.`  
  utilu=まで(conj) li=彼/彼女/それ(pronoun) komo=来る(verb) mi=私(pronoun) mato=待つ(verb)
- **58** `oluto li pasu komo, mi pasu no iko.`  
  oluto=のに(conj) li=彼/彼女/それ(pronoun) pasu=過去(marker) komo=来る(verb) mi=私(pronoun) pasu=過去(marker) no=否定(marker) iko=行く(verb)
- **59** `iliu apa pio kute.`  
  iliu=これ（この）(pronoun) apa=リンゴ/りんご/林檎(noun) pio=です(verb) kute=良い(adj)
- **60** `mi laiko teliu.`  
  mi=私(pronoun) laiko=好む/気に入る(verb) teliu=あれ（あの・その）(pronoun)
- **61** `mi iko tote ili.`  
  mi=私(pronoun) iko=行く(verb) tote=へ(prep) ili=ここで(adv)
- **62** `jesu, mi laiko apa.`  
  jesu=はい(interj) mi=私(pronoun) laiko=好む/気に入る(verb) apa=リンゴ/りんご/林檎(noun)
- **63** `no, mi no laiko apa.`  
  no=否定(marker) mi=私(pronoun) no=否定(marker) laiko=好む/気に入る(verb) apa=リンゴ/りんご/林檎(noun)
- **64** `tu pasu ito aua mene apa ka?`  
  tu=あなた(pronoun) pasu=過去(marker) ito=食べる/食う(verb) aua=どうやって(wh) mene=多くの/多い(adj) apa=リンゴ/りんご/林檎(noun) ka=疑問(marker)
- **65** `tu oto wata ila ka?`  
  tu=あなた(pronoun) oto=持つ(verb) wata=何(wh) ila=年(noun) ka=疑問(marker)
- **66** `kelosu, mi laiko apa.`  
  kelosu=こんにちは(interj) mi=私(pronoun) laiko=好む/気に入る(verb) apa=リンゴ/りんご/林檎(noun)
- **67** `kupaju.`  
  kupaju=さようなら/さよなら(interj)
- **68** `pilisu, iliu pio kute.`  
  pilisu=どうぞ(interj) iliu=これ（この）(pronoun) pio=です(verb) kute=良い(adj)
- **69** `ito apa!`  
  ito=食べる/食う(verb) apa=リンゴ/りんご/林檎(noun)
- **70** `pilisu, ito apa!`  
  pilisu=どうぞ(interj) ito=食べる/食う(verb) apa=リンゴ/りんご/林檎(noun)
- **71** `iko tote ili!`  
  iko=行く(verb) tote=へ(prep) ili=ここで(adv)
- **72** `no ito apa!`  
  no=否定(marker) ito=食べる/食う(verb) apa=リンゴ/りんご/林檎(noun)
- **73** `pilisu, no ito apa!`  
  pilisu=どうぞ(interj) no=否定(marker) ito=食べる/食う(verb) apa=リンゴ/りんご/林檎(noun)
- **74** `misu ito apa!`  
  misu=私たち（包括）(pronoun) ito=食べる/食う(verb) apa=リンゴ/りんご/林檎(noun)
- **75** `misu iko tote ili!`  
  misu=私たち（包括）(pronoun) iko=行く(verb) tote=へ(prep) ili=ここで(adv)
- **76** `mi kani ito apa ka?`  
  mi=私(pronoun) kani=できる(adv) ito=食べる/食う(verb) apa=リンゴ/りんご/林檎(noun) ka=疑問(marker)
- **77** `mi kani iko tote ili ka?`  
  mi=私(pronoun) kani=できる(adv) iko=行く(verb) tote=へ(prep) ili=ここで(adv) ka=疑問(marker)
- **78** `tu kani ito apa ka?`  
  tu=あなた(pronoun) kani=できる(adv) ito=食べる/食う(verb) apa=リンゴ/りんご/林檎(noun) ka=疑問(marker)
- **79** `pilisu, tu kani ito apa ka?`  
  pilisu=どうぞ(interj) tu=あなた(pronoun) kani=できる(adv) ito=食べる/食う(verb) apa=リンゴ/りんご/林檎(noun) ka=疑問(marker)
- **80** `mi sati ito apa ka?`  
  mi=私(pronoun) sati=べき(adv) ito=食べる/食う(verb) apa=リンゴ/りんご/林檎(noun) ka=疑問(marker)
- **81** `kute mola.`  
  kute=良い(adj) mola=朝(noun)
- **82** `kute naita.`  
  kute=良い(adj) naita=夜(noun)
- **83** `mi pio moke.`  
  mi=私(pronoun) pio=です(verb) moke=申し訳ない(adj)
- **84** `mi tanako tu.`  
  mi=私(pronoun) tanako=感謝する(verb) tu=あなた(pronoun)
- **85** `tu kani ito apa.`  
  tu=あなた(pronoun) kani=できる(adv) ito=食べる/食う(verb) apa=リンゴ/りんご/林檎(noun)
- **86** `tu masi no ito apa.`  
  tu=あなた(pronoun) masi=ねばならない(adv) no=否定(marker) ito=食べる/食う(verb) apa=リンゴ/りんご/林檎(noun)
- **87** `tu no nijo itona apa.`  
  tu=あなた(pronoun) no=否定(marker) nijo=必要とする/要る(verb) itona=食べる/食う(verb)+na(動名詞) apa=リンゴ/りんご/林檎(noun)
- **88** `mi iko tote sukula pote itona apa.`  
  mi=私(pronoun) iko=行く(verb) tote=へ(prep) sukula=学校(noun) pote=のために(prep) itona=食べる/食う(verb)+na(動名詞) apa=リンゴ/りんご/林檎(noun)
- **89** `kasolu li juo, mi iko.`  
  kasolu=ように（様態）(conj) li=彼/彼女/それ(pronoun) juo=言う(verb) mi=私(pronoun) iko=行く(verb)
- **90** `mi ito, patu li neo.`  
  mi=私(pronoun) ito=食べる/食う(verb) patu=しかし(conj) li=彼/彼女/それ(pronoun) neo=寝る/眠る(verb)
- **91** `li pio monata te teia pe.`  
  li=彼/彼女/それ(pronoun) pio=です(verb) monata=月（暦）(noun) te=3(num) teia=日(noun) pe=5(num)
- **92** `mi oko atute ula te.`  
  mi=私(pronoun) oko=起きる(verb) atute=で(prep) ula=時間（60分）(noun) te=3(num)
- **93** `mito onute wetuna.`  
  mito=会う/出会う(verb) onute=の上に(prep) wetuna=水曜日/水曜(noun)
- **94** `mi iko inute monata te.`  
  mi=私(pronoun) iko=行く(verb) inute=の中に(prep) monata=月（暦）(noun) te=3(num)
- **95** `mi lano epule wika.`  
  mi=私(pronoun) lano=走る/駆ける(verb) epule=すべての/あらゆる(adj) wika=週(noun)
- **96** `mi iko nete ila.`  
  mi=私(pronoun) iko=行く(verb) nete=次の(adj) ila=年(noun)
- **97** `li pasu asuko mi pasu ito wata ka.`  
  li=彼/彼女/それ(pronoun) pasu=過去(marker) asuko=尋ねる/問う(verb) mi=私(pronoun) pasu=過去(marker) ito=食べる/食う(verb) wata=何(wh) ka=疑問(marker)
- **98** `mi no mo li komo ka.`  
  mi=私(pronoun) no=否定(marker) mo=知る(verb) li=彼/彼女/それ(pronoun) komo=来る(verb) ka=疑問(marker)
- **99** `li pasu juo mi sati ito apa.`  
  li=彼/彼女/それ(pronoun) pasu=過去(marker) juo=言う(verb) mi=私(pronoun) sati=べき(adv) ito=食べる/食う(verb) apa=リンゴ/りんご/林檎(noun)
- **100** `li pasu juo mi sati no iko.`  
  li=彼/彼女/それ(pronoun) pasu=過去(marker) juo=言う(verb) mi=私(pronoun) sati=べき(adv) no=否定(marker) iko=行く(verb)
- **101** `li pasu juo selu komo.`  
  li=彼/彼女/それ(pronoun) pasu=過去(marker) juo=言う(verb) selu=自分（再帰）(pronoun) komo=来る(verb)
- **102** `li pasu tano mi sati ito apa.`  
  li=彼/彼女/それ(pronoun) pasu=過去(marker) tano=頼む(verb) mi=私(pronoun) sati=べき(adv) ito=食べる/食う(verb) apa=リンゴ/りんご/林檎(noun)
- **103** `titusa pasu juo.`  
  titusa=先生/教師(noun) pasu=過去(marker) juo=言う(verb)
- **104** `kesuta alo.`  
  kesuta=客(noun) alo=ある(verb)
- **105** `pilisu, ito!`  
  pilisu=どうぞ(interj) ito=食べる/食う(verb)
- **106** `pilisu, mato!`  
  pilisu=どうぞ(interj) mato=待つ(verb)
- **107** `weluko!`  
  weluko=迎える(verb)
- **108** `mi tanako tu.`  
  mi=私(pronoun) tanako=感謝する(verb) tu=あなた(pronoun)
- **109** `kute ipa.`  
  kute=良い(adj) ipa=夕方/夕暮れ/晩(noun)
- **110** `tu pio miwe ka?`  
  tu=あなた(pronoun) pio=です(verb) miwe=元気な(adj) ka=疑問(marker)
- **111** `mi pio miwe.`  
  mi=私(pronoun) pio=です(verb) miwe=元気な(adj)
- **112** `kute luna!`  
  kute=良い(adj) luna=運(noun)
- **113** `kute teia!`  
  kute=良い(adj) teia=日(noun)
- **114** `mi putu sio tu moloa.`  
  mi=私(pronoun) putu=未来(marker) sio=見る/見かける(verb) tu=あなた(pronoun) moloa=明日(noun)
- **115** `mi ito te apa.`  
  mi=私(pronoun) ito=食べる/食う(verb) te=3(num) apa=リンゴ/りんご/林檎(noun)
- **116** `to tuka alo.`  
  to=2(num) tuka=犬(noun) alo=ある(verb)
- **117** `usa pio semuna te.`  
  usa=家(noun) pio=です(verb) semuna=順序(noun) te=3(num)
- **118** `mi pasu iko te taima.`  
  mi=私(pronoun) pasu=過去(marker) iko=行く(verb) te=3(num) taima=時間(noun)
- **119** `mi liko to litapa jeta.`  
  mi=私(pronoun) liko=飲む(verb) to=2(num) litapa=リットル(noun) jeta=水(noun)
- **120** `mi pio seme wuje tote li.`  
  mi=私(pronoun) pio=です(verb) seme=同じ(adj) wuje=忙しい(adj) tote=へ(prep) li=彼/彼女/それ(pronoun)
- **121** `li no pio seme pasute tote mi.`  
  li=彼/彼女/それ(pronoun) no=否定(marker) pio=です(verb) seme=同じ(adj) pasute=速い(adj) tote=へ(prep) mi=私(pronoun)
- **122** `li sino moli poni tanute mi.`  
  li=彼/彼女/それ(pronoun) sino=歌う(verb) moli=もっと(adv) poni=良く(adv) tanute=より(conj) mi=私(pronoun)
- **123** `li pio mosi jowe inute misu.`  
  li=彼/彼女/それ(pronoun) pio=です(verb) mosi=最も(adv) jowe=若い(adj) inute=の中に(prep) misu=私たち（包括）(pronoun)
- **124** `li pekomo kole.`  
  li=彼/彼女/それ(pronoun) pekomo=成る(verb) kole=寒い/冷たい(adj)
- **125** `li pasu pekomo titusa.`  
  li=彼/彼女/それ(pronoun) pasu=過去(marker) pekomo=成る(verb) titusa=先生/教師(noun)
- **126** `li kulapi pekomo kole.`  
  li=彼/彼女/それ(pronoun) kulapi=だんだん(adv) pekomo=成る(verb) kole=寒い/冷たい(adj)
- **127** `li initi pekomo wuje.`  
  li=彼/彼女/それ(pronoun) initi=ますます(adv) pekomo=成る(verb) wuje=忙しい(adj)
- **128** `mi koso luma lase.`  
  mi=私(pronoun) koso=させる(verb) luma=部屋(noun) lase=大きい/大きな(adj)
- **129** `mi koso li titusa.`  
  mi=私(pronoun) koso=させる(verb) li=彼/彼女/それ(pronoun) titusa=先生/教師(noun)
- **130** `li pekomo moli kole.`  
  li=彼/彼女/それ(pronoun) pekomo=成る(verb) moli=もっと(adv) kole=寒い/冷たい(adj)
- **131** `li pieti sino.`  
  li=彼/彼女/それ(pronoun) pieti=美しい/奇麗な/綺麗な(adj)+i(派生の副詞) sino=歌う(verb)
- **132** `li api pasu lapo.`  
  li=彼/彼女/それ(pronoun) api=幸せな(adj)+i(派生の副詞) pasu=過去(marker) lapo=笑う(verb)
- **133** `li poli toko.`  
  li=彼/彼女/それ(pronoun) poli=礼儀正しい/丁寧な(adj)+i(派生の副詞) toko=話す/しゃべる/話しかける(verb)
- **134** `li pasuti lano.`  
  li=彼/彼女/それ(pronoun) pasuti=速く(adv) lano=走る/駆ける(verb)
- **135** `iliu pio to taima seme lase tote teliu.`  
  iliu=これ（この）(pronoun) pio=です(verb) to=2(num) taima=時間(noun) seme=同じ(adj) lase=大きい/大きな(adj) tote=へ(prep) teliu=あれ（あの・その）(pronoun)
- **136** `li pio te taima seme pasute tote mi.`  
  li=彼/彼女/それ(pronoun) pio=です(verb) te=3(num) taima=時間(noun) seme=同じ(adj) pasute=速い(adj) tote=へ(prep) mi=私(pronoun)
- **137** `mi ito alema apa.`  
  mi=私(pronoun) ito=食べる/食う(verb) alema=半分(noun) apa=リンゴ/りんご/林檎(noun)
- **138** `mi ito pa semuna te apa.`  
  mi=私(pronoun) ito=食べる/食う(verb) pa=1(num) semuna=順序(noun) te=3(num) apa=リンゴ/りんご/林檎(noun)
- **139** `mi pasu ito to pulu pepuka apa.`  
  mi=私(pronoun) pasu=過去(marker) ito=食べる/食う(verb) to=2(num) pulu=十（位の単位）(num) pepuka=パーセント(noun) apa=リンゴ/りんご/林檎(noun)
- **140** `mi wonuto itona.`  
  mi=私(pronoun) wonuto=欲する(verb) itona=食べる/食う(verb)+na(動名詞)
- **141** `mi no wonuto itona.`  
  mi=私(pronoun) no=否定(marker) wonuto=欲する(verb) itona=食べる/食う(verb)+na(動名詞)
- **142** `mi pasu wonuto ikona.`  
  mi=私(pronoun) pasu=過去(marker) wonuto=欲する(verb) ikona=行く(verb)+na(動名詞)
- **143** `li pasu sutato itona.`  
  li=彼/彼女/それ(pronoun) pasu=過去(marker) sutato=始まる/始める(verb) itona=食べる/食う(verb)+na(動名詞)
- **144** `mi pasu pino lotona pupa.`  
  mi=私(pronoun) pasu=過去(marker) pino=終わる/終える/済ます/済ませる(verb) lotona=読む(verb)+na(動名詞) pupa=本(noun)
- **145** `li pasu konupo likona jeta.`  
  li=彼/彼女/それ(pronoun) pasu=過去(marker) konupo=続ける/続く(verb) likona=飲む(verb)+na(動名詞) jeta=水(noun)
- **146** `mi tui pasu ito.`  
  mi=私(pronoun) tui=すぎる(adv) pasu=過去(marker) ito=食べる/食う(verb)
- **147** `iliu tui pio lase.`  
  iliu=これ（この）(pronoun) tui=すぎる(adv) pio=です(verb) lase=大きい/大きな(adj)
- **148** `iliu pupa pio ise lotona.`  
  iliu=これ（この）(pronoun) pupa=本(noun) pio=です(verb) ise=簡単な/易しい/楽な(adj) lotona=読む(verb)+na(動名詞)
- **149** `iliu pupa pio tipike lotona.`  
  iliu=これ（この）(pronoun) pupa=本(noun) pio=です(verb) tipike=難しい/困難な(adj) lotona=読む(verb)+na(動名詞)
- **150** `li pasu kipo pupa tote mi.`  
  li=彼/彼女/それ(pronoun) pasu=過去(marker) kipo=保つ与える(verb) pupa=本(noun) tote=へ(prep) mi=私(pronoun)
- **151** `mi pasu kipo pupa tote li.`  
  mi=私(pronoun) pasu=過去(marker) kipo=保つ与える(verb) pupa=本(noun) tote=へ(prep) li=彼/彼女/それ(pronoun)
- **152** `mi pasu leso pupa pulomute li.`  
  mi=私(pronoun) pasu=過去(marker) leso=受け取る/受ける(verb) pupa=本(noun) pulomute=から(prep) li=彼/彼女/それ(pronoun)
- **153** `mama pasu puo kulosa pote mi.`  
  mama=母/母親/ママ/お母さん(noun) pasu=過去(marker) puo=買う(verb) kulosa=服/洋服/衣服(noun) pote=のために(prep) mi=私(pronoun)
- **154** `pulena pasu elupo mi.`  
  pulena=友達/友人/親友(noun) pasu=過去(marker) elupo=助ける/手伝う(verb) mi=私(pronoun)
- **155** `pulena pasu loto pupa pote mi.`  
  pulena=友達/友人/親友(noun) pasu=過去(marker) loto=読む(verb) pupa=本(noun) pote=のために(prep) mi=私(pronoun)
- **156** `mi pasu elupo li.`  
  mi=私(pronoun) pasu=過去(marker) elupo=助ける/手伝う(verb) li=彼/彼女/それ(pronoun)
- **157** `li pasu no puo kulosa pote mi.`  
  li=彼/彼女/それ(pronoun) pasu=過去(marker) no=否定(marker) puo=買う(verb) kulosa=服/洋服/衣服(noun) pote=のために(prep) mi=私(pronoun)
- **158** `mi pinu loto pupa.`  
  mi=私(pronoun) pinu=完了(marker) loto=読む(verb) pupa=本(noun)
- **159** `mi nepi pinu ito tosa.`  
  mi=私(pronoun) nepi=決してない(adv) pinu=完了(marker) ito=食べる/食う(verb) tosa=魚/さかな(noun)
- **160** `tu epepi pinu loto pupa ka?`  
  tu=あなた(pronoun) epepi=これまでに(adv) pinu=完了(marker) loto=読む(verb) pupa=本(noun) ka=疑問(marker)
- **161** `mi pulao lotona pupa.`  
  mi=私(pronoun) pulao=計画する(verb) lotona=読む(verb)+na(動名詞) pupa=本(noun)
- **162** `mi no pulao lotona pupa.`  
  mi=私(pronoun) no=否定(marker) pulao=計画する(verb) lotona=読む(verb)+na(動名詞) pupa=本(noun)
- **163** `mi pasu poso lotona pupa epule teia.`  
  mi=私(pronoun) pasu=過去(marker) poso=決める(verb) lotona=読む(verb)+na(動名詞) pupa=本(noun) epule=すべての/あらゆる(adj) teia=日(noun)
- **164** `mi onuli pasu loto pupa.`  
  mi=私(pronoun) onuli=だけ(adv) pasu=過去(marker) loto=読む(verb) pupa=本(noun)
- **165** `li malo.`  
  li=彼/彼女/それ(pronoun) malo=結婚する(verb)
- **166** `mi mo li.`  
  mi=私(pronoun) mo=知る(verb) li=彼/彼女/それ(pronoun)
- **167** `li konu ito.`  
  li=彼/彼女/それ(pronoun) konu=進行(marker) ito=食べる/食う(verb)
- **168** `li pasu pekomo lotona pupa.`  
  li=彼/彼女/それ(pronoun) pasu=過去(marker) pekomo=成る(verb) lotona=読む(verb)+na(動名詞) pupa=本(noun)
- **169** `somena pasu poso malona nete monata.`  
  somena=誰か(pronoun) pasu=過去(marker) poso=決める(verb) malona=結婚する(verb)+na(動名詞) nete=次の(adj) monata=月（暦）(noun)
- **170** `mi suni ito.`  
  mi=私(pronoun) suni=すぐに/すぐ(adv) ito=食べる/食う(verb)
- **171** `mi konu ito.`  
  mi=私(pronoun) konu=進行(marker) ito=食べる/食う(verb)
- **172** `mi onuli pasu ito.`  
  mi=私(pronoun) onuli=だけ(adv) pasu=過去(marker) ito=食べる/食う(verb)
- **173** `mi pasu pekomo kani suwimo.`  
  mi=私(pronoun) pasu=過去(marker) pekomo=成る(verb) kani=できる(adv) suwimo=泳ぐ(verb)
- **174** `winuta pio apele.`  
  winuta=窓(noun) pio=です(verb) apele=開いた(adj)
- **175** `mi pasu koso li titusa.`  
  mi=私(pronoun) pasu=過去(marker) koso=させる(verb) li=彼/彼女/それ(pronoun) titusa=先生/教師(noun)
- **176** `li pasu meko lunusa pote mi.`  
  li=彼/彼女/それ(pronoun) pasu=過去(marker) meko=作る(verb) lunusa=昼食/昼ご飯/ランチ/給食(noun) pote=のために(prep) mi=私(pronoun)
- **177** `mi meni pasu ito.`  
  mi=私(pronoun) meni=多くの/多い(adj)+i(派生の副詞) pasu=過去(marker) ito=食べる/食う(verb)
- **178** `mi epuli pasu ito li.`  
  mi=私(pronoun) epuli=すべての/あらゆる(adj)+i(派生の副詞) pasu=過去(marker) ito=食べる/食う(verb) li=彼/彼女/それ(pronoun)
- **179** `elumi epule mana pasu komo.`  
  elumi=ほとんど/ほぼ(adv) epule=すべての/あらゆる(adj) mana=人/人々/国民/人物(noun) pasu=過去(marker) komo=来る(verb)
- **180** `iliu peli no pio ile.`  
  iliu=これ（この）(pronoun) peli=とても/大変(adv) no=否定(marker) pio=です(verb) ile=高い(adj)
- **181** `mi meni no ito.`  
  mi=私(pronoun) meni=多くの/多い(adj)+i(派生の副詞) no=否定(marker) ito=食べる/食う(verb)
- **182** `mi sumoli pio tilete.`  
  mi=私(pronoun) sumoli=少し/幾分/ちょっと(adv) pio=です(verb) tilete=疲れた(adj)
- **183** `peli lase usa alo.`  
  peli=とても/大変(adv) lase=大きい/大きな(adj) usa=家(noun) alo=ある(verb)
- **184** `no ewa pasu komo.`  
  no=否定(marker) ewa=みんな/みな/皆(pronoun) pasu=過去(marker) komo=来る(verb)
- **185** `no epule sutua pasu komo.`  
  no=否定(marker) epule=すべての/あらゆる(adj) sutua=学生(noun) pasu=過去(marker) komo=来る(verb)
- **186** `mi no aloi ito mita.`  
  mi=私(pronoun) no=否定(marker) aloi=いつも(adv) ito=食べる/食う(verb) mita=肉(noun)
- **187** `li no suli komo.`  
  li=彼/彼女/それ(pronoun) no=否定(marker) suli=必ず(adv) komo=来る(verb)
- **188** `awa pasu no komo.`  
  awa=誰でも(pronoun) pasu=過去(marker) no=否定(marker) komo=来る(verb)
- **189** `mi pasu no ito aja.`  
  mi=私(pronoun) pasu=過去(marker) no=否定(marker) ito=食べる/食う(verb) aja=何でも(pronoun)
- **190** `awa no mo.`  
  awa=誰でも(pronoun) no=否定(marker) mo=知る(verb)
- **191** `mi no onuli ito apa, patu mi olusi ito panama.`  
  mi=私(pronoun) no=否定(marker) onuli=だけ(adv) ito=食べる/食う(verb) apa=リンゴ/りんご/林檎(noun) patu=しかし(conj) mi=私(pronoun) olusi=もまた(adv) ito=食べる/食う(verb) panama=バナナ(noun)
- **192** `li no onuli pasu komo, patu li olusi pasu komo.`  
  li=彼/彼女/それ(pronoun) no=否定(marker) onuli=だけ(adv) pasu=過去(marker) komo=来る(verb) patu=しかし(conj) li=彼/彼女/それ(pronoun) olusi=もまた(adv) pasu=過去(marker) komo=来る(verb)
- **193** `li no onuli pio sumae, patu li olusi pio kue.`  
  li=彼/彼女/それ(pronoun) no=否定(marker) onuli=だけ(adv) pio=です(verb) sumae=賢い/利口な(adj) patu=しかし(conj) li=彼/彼女/それ(pronoun) olusi=もまた(adv) pio=です(verb) kue=静かな(adj)
- **194** `mi pasu no iko tote epule pupaka.`  
  mi=私(pronoun) pasu=過去(marker) no=否定(marker) iko=行く(verb) tote=へ(prep) epule=すべての/あらゆる(adj) pupaka=場所(noun)
- **195** `mi ito atute epule pupaka.`  
  mi=私(pronoun) ito=食べる/食う(verb) atute=で(prep) epule=すべての/あらゆる(adj) pupaka=場所(noun)
- **196** `mi nepi pasu ito mita.`  
  mi=私(pronoun) nepi=決してない(adv) pasu=過去(marker) ito=食べる/食う(verb) mita=肉(noun)
- **197** `mi nepi aki iko.`  
  mi=私(pronoun) nepi=決してない(adv) aki=再び(adv) iko=行く(verb)
- **198** `jeta no alo.`  
  jeta=水(noun) no=否定(marker) alo=ある(verb)
