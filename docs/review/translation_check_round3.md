# 訳の正しさの点検 第3回（v0.63）

[第2回](translation_check_v062.md)（v0.62）のあと、Log1 が誤りを直した。直した本人でない担当（Duet）が、新しい文で調べた記録です。M1ko の「では、claude  codeとあなたで１０時間さらに自己アップデートを続けて」（2026-12-27）により、直しと点検を期限までくり返すうちの1回目にあたる。

## 1. 決まり（訳を見る前に固定）

この節は、点検する文を1つも訳していない時点で書き、コミットした。書いていないことは、[第1回](translation_check_v051.md) と第2回の §1 と同じ。あとで決めたことは §1.6 に書く。

### 1.1 対象

- 新: `claude/v063-check-round2` の e26da83（v0.63）。この時点では、まだ `main` に入っていない。中身はこのまま順に入る予定なので、待たずに調べる。
- 旧: 00ac066（v0.62、第2回と同じ）と、19a596d（v0.51、第1回と同じ）。
- 同じ文を3つの版で訳して比べる。

### 1.2 文

- 出どころと形の条件は、第1回と同じ（T = Tatoeba、B = BSD corpus）。乱数の種は 20261229。
- 1つの並びを、**最後の測定用**・第3回・第4回・第5回の4組に分けた。組どうしで、同じ文も、対の相手の文も重ならない。最後の測定用の文は、最後の版が決まるまで訳さず、Log1 にも渡さない。

| 組 | 控えの文の数（T 日・T 英・B 日・B 英）| ファイルの SHA-256 |
|---|---|---|
| 最後の測定用 | 1200・1200・600・600 | 1e61b11c93f6f7ff… |
| 第3回 | 1200・1200・600・600 | ff35aadcfcb8cf89… |
| 第4回 | 1200・1200・600・543 | 17a14018d860fe84… |
| 第5回 | 1200・1200・600・461 | bdbf3c1492035fb6… |

- 第1回と第2回の文、v0.63 のリポジトリにある文、前の作業の記録にある文は除いた。
- **除ききれないもの**: Log1 は、調整に使った Tatoeba の文の番号 18,205件（`docs/review/tatoeba_ids_used.txt`）を残してくれた。しかし、こちらの再配布データには文の番号がなく、照らし合わせられない。T の日本語の候補は176,378文なので、T の10%ほどが混ざると見積もる。番号のかわりに文の指紋（ハッシュ）が手に入れば、あとから除いて数え直す。**B は混ざっていない**と見てよい。
- **主な標本**: T の日英 各100文、B の日英 各60文。計320文。
- **追加の標本**: v0.63 で「注意なし」の文が、T の日英で各60文、B の日英で各30文になるまで足す。v0.63 の「注意なし」の誤りの割合だけに使う。

### 1.3 「注意なし」

第1回と同じ。v0.52 から後に足された注意は、どれも誤りの知らせなので、出ていれば「注意あり」とする。

### 1.4 読み方と判定

- 3つの版の訳を1つの山に混ぜ、並べ替えて読む。どの版か、どの文か、注意の有無は表示しない。同じ訳は1度だけ読む。同じ文の違う訳は、離して置く。
- 語の意味は、v0.63 の辞書で引く。
- 判定の記号（A・M・B・C・D）と、「迷ったら悪いほうに付ける」は、これまでと同じ。文法書が元の意味も表すと決めている形（`masi` = 〜に違いない、`onuli pasu` = ちょうど〜した など）は、はじめから誤りにしない。
- 版の比べ方: 「A か M」だった文が、片方の版だけでそうだった数を並べ、符号検定（両側）をかける。v0.62 と v0.63、v0.51 と v0.63 の2通り。

### 1.5 第2回に挙げた誤りの確かめ

第1回の形の残りと、第2回で新しく見つけた形について、同じ型の**別の文**を、訳を見る前に50文書いた（§4 に全文。SHA-256 は 28303acca80d329d…）。元の文を見ながら判定するので、割合は 2 節の数と比べない。

### 1.6 訳を見たあとで決めたこと

- 「2週間でやってください」「どれくらい」など、読みは合っていても、辞書と文法のとおりに読むと違う文は C とした（第1回からの決まりのとおり）。
- §1.5 のうち「〜なくていい」の2文は、M1ko の決定で v0.64 から形が変わるので、数に入れない（残り48文）。
- 「〜かどうかは問題ではない」（節 + `ka` を主語に置く）は、文法書 §7（提案040）で決めてある形だった。第2回の §3 の4番は、こちらの見落としで、**誤りではなかった**。ほかに「どの版でも同じ訳」なので、第2回の版の比べ方には響かない。
- §3 の数え上げは、あとから行った。取り分けた文（最後の測定用・第4回・第5回）は、除いて数えた。

## 2. 結果

### 2.1 まとめ

- **v0.51 からの積み重ねは、ふつうの文でも効いている**。主な標本の320文で、意味が保たれたのは v0.51 で104文、v0.63 で113文。良くなったのは10文、悪くなったのは0文（符号検定、両側 p = 0.002）。第2回（7対1、p = 0.07）と同じ向きで、今回は偶然とは考えにくい。
- **v0.62 → v0.63 では、320文のうち訳が変わった文は1つもない**。控えの3,600文でも、変わったのは11文だけ。挙げた形はよく直っている（§4。別の文48のうち v0.62 で5、v0.63 で37）が、ふつうの文にはほとんど出てこない。
- **注意なしの訳の誤りは減っていない**。注意なしの140文のうち、意味が違うのは24文（17%）。第1回18%・第2回15%と、ほぼ同じ。
- だから、誤りの形を1つずつ渡して直すやり方は、そろそろ割に合わない。訳せない文が多く止まっている**入口**を数えたので（§3）、次はそちらをすすめる。

### 2.2 意味が保たれた割合（主な標本 320文。注意の有無を問わない）

v0.62 と v0.63 は、320文すべてで同じ訳だった。

| | v0.51 の A | v0.63 の A | v0.63 の M | B | C | D |
|---|---|---|---|---|---|---|
| T 日本語（100）| 34 | 37 | 0 | 20 | 20 | 23 |
| T 英語（100）| 42 | 45 | 1 | 7 | 21 | 26 |
| B 日本語（60）| 11 | 11 | 2 | 11 | 16 | 20 |
| B 英語（60）| 17 | 20 | 0 | 3 | 13 | 24 |
| 日本語 計（160）| 45 = 28%（22〜36%）| 48 = 30%（23〜38%）| 2 | 31 | 36 | 43 |
| 英語 計（160）| 59 = 37%（30〜45%）| 65 = 41%（33〜48%）| 1 | 10 | 34 | 50 |
| **計（320）** | **104 = 32%（28〜38%）** | **113 = 35%（30〜41%）** | 3 | 41 | 70 | 93 |

かっこの中は95%の範囲。v0.51 は、3回とも別の文で32%だった。

### 2.3 注意が出ない訳は、どれだけ信じてよいか（v0.63）

| | 注意なしの文 | A | M | B | **C・D（重い誤り）** |
|---|---|---|---|---|---|
| **主な標本** | **140** | 107 = 76% | 2 | 7 | **24 = 17%（12〜24%）** |
| うち日本語 | 57 | 45 | 1 | 3 | 8 = 14%（7〜25%）|
| うち英語 | 83 | 62 | 1 | 4 | 16 = 19%（12〜29%）|
| 追加の標本も入れた計 | 180 | 135 = 75% | 3 | 9 | 33 = 18%（13〜25%）|
| うち T | 120 | 98 | 1 | 6 | 15 = 12%（8〜20%）|
| うち B | 60 | 37 | 2 | 3 | 18 = 30%（20〜43%）|

注意が出た訳は、180文のうち保たれたのが6文。

## 3. 訳せない文は、どこで止まっているか

割合を上げるには、D（訳せていない。93文）を減らすのがいちばん効く。そこで、注意や `[ ]` の出る原因を、たくさんの文で数えた。B は、第2回と第3回の控えの文（取り分けた文を除く）、T は第1回の §4 と同じ文の一部。**どれも、訳が出るようになる見込みの数で、正しくなる数ではない**。

### 3.1 英語: 頭のひとことで、文が丸ごと空になる

- 会話の英語（B）999文のうち、**250文（25%）は訳が空**。T では23,921文のうち1,503文（6%）。
- 空になる250文のうち **94文は、頭のひとこととカンマを取るだけで訳が出る**。会話の英語の、およそ11文に1文にあたる。いちばん小さい直しで、いちばん広く効くと考える。
- 頭のひとことの例（作例ではなく、語だけ）: Yeah / Sure / Okay / Right / Alright / Hmm / Umm / First of all / Good morning / Hi there / Not yet / Of course / Anyway / Also / Plus / Great / No no / Hi・Hey + 名前 / 名前だけの呼びかけ。
- 「Well, I agree.」「Tom, are you ready?」は、もう正しい。「Right, we need more time.」「In the park, children play.」「Tomorrow morning, I will call you.」は空になる。
- すすめ: 知らないひとことでも、**カンマの後ろが文として訳せるなら、そこだけ訳し、「頭の語を訳していない」と注意を出す**。空を返すより、ずっと役に立つ。
- T で空になる文の頭は、There is / are / was / were / must be（36文）、In the …,（10）、Generally / Strictly speaking,（10）、How many …（6）、Now that（5）、No sooner（3）。（13,441文ほどの中の数）

### 3.2 英語: 1語だけ残る文

T の英語で訳に `[ ]` が残る7,741文のうち、**4,367文（56%）は、残る語が1つだけ**。その語の上位:

of 54、out 49、and 31、as 26、so 25、set 18、not 16、mind 16、finished 14、is 12、long 12、along 12、do without 12、or 12、dark 12、was 11、how 11、date 11、no 10、look 10、awake 8、used 8、gone 7、due 7。

内容語ではなく、形で止まっている。作例で言うと、次の形。

| 形 | 作例 |
|---|---|
| so / that + 形容詞・副詞（程度）で、文の後ろに続きがある | I am so tired today. / Don't talk so loud. |
| 副詞の long、along、out | It won't take long. / Bring your friend along. / Don't shout out. |
| 名詞, not 名詞 | We need help, not advice. |
| is finished / is gone / is set | The work is finished. / The milk is gone. |
| 疑問詞 + to が2つ目の目的語 | Who taught you how to cook?（He showed me how to cook. は正しい） |
| before dark / after dark | Come home before dark. |
| 名詞 or 名詞が前置詞の後ろに来る | by bus or by train |

### 3.3 日本語: ひらがなの切れ端

T の日本語13,441文のうち、訳に `[ ]` が残るのは6,751文。

| 残ったもの | 文の数 | 割合 |
|---|---|---|
| 漢字の語だけ | 2,340 | 35% |
| ひらがなの切れ端だけ | 1,577 | 23% |
| 漢字とかなの語だけ | 764 | 11% |
| カタカナの語だけ | 424 | 6% |
| 2種類以上 | 1,646 ほど | 24% |

- **残る文の4分の1ほどは、語の不足ではなく、切り方の問題**。残る切れ端の上位は、な・い・とき・り・った・し・た・ない・ら・ひ・なる・って・ん。ほとんどが、語の途中で切れた残り。
- 原因になりやすい切れ方（作例）: 「曲がり角で」→ `[り]`、「〜しましたら」→ `[ら]`、「ところで」「信じるところでは」→ `[ころ]`、「〜のとき」「二十歳のとき」→ `[とき]`、「来るよう頼む」→ `[よう]`、「煙のない火」→ `[ない]`、「〜のためなら」→ `[ため]`、「どうなるだろう」→ `[なる]`。
- 漢字の語で多いもの: 気 44、見 23、身 22、間 22、中 16、我 15、方 14、自身 14、後 13、考慮 13、事 12、仲 11、不注意 10、万一 10、離陸 8、以上 8、悪口 8、余裕 7、一晩中 7、途方 7、無罪 6、熱中 6。
- 会話（B）の日本語では、1,061文のうち756文（71%）に残る。上位は、方・し・な・そう・よ・って・あり・じゃあ・そちら・ね・よろしく。ほかに、A社・Ａ社（17文）、名刺・開発・先方・海外・通勤・担当・営業・顧客・弊社・御社、ミーティング・コード・プレゼン・チェック・オンライン。辞書にない姓（高田・桑田・野田など）も、名前として音にできていない。

## 4. 第2回に挙げた誤りは、別の文でも直っているか

訳を見る前に書いた50文のうち、48文。v0.62 で5、**v0.63 で37**（77%）。残りの11文のうち8文は、注意が出ない。

残っている境目:

- **妹も・兄も**: 「僕も」は直ったが、「妹も危ないと思う。」は `omo sula olusi pio tene`（妹も危ない、と思う）のまま。
- **〜の誰も〜ない**: 「先生は生徒の誰も叱らなかった。」が、生徒の誰も先生を叱らなかった、のまま。「信じる・知る」は直っている。
- **〜したいことがある**: 「頼みたいことがあります。」は `sina ta li wonuto tanona alo.` のまま。「見せたい物がある」は直った。「彼女には行きたい国がある。」は、国が彼女のところへ行く、になる。
- **お手伝いいただけますか。** → `kani ito elupona ka?`（食べる、のまま）
- **What is the matter with 物?** → `jupuwa alo wata …`。人が相手なら直っている。
- **order two coffees** → `olo to kupa`（命じる）。数が付くと戻る。
- **I'm full.** → `pio pule`（満員の）。
- 注意が出るもの: No harm at all.（空）、「十分で」（時間の10分とも読める）、「四脚」。

| 文 | v0.62 | v0.63 | v0.63 の訳 |
|---|---|---|---|
| 妹も危ないと思う。 | × | × | `omo sula olusi pio tene.` |
| 僕も高すぎると思う。 | × | ○ | `mi olusi omo tui pio ile.` |
| 祖父は寒すぎると思っている。 | × | ○ | `kupana konu omo tui pio kole.` |
| 先生は簡単だと思っていた。 | × | ○ | `titusa pasu konu omo pio ise.` |
| 父は同僚の誰も信じていない。 | × | ○ | `pama enuti no pipo loliwa.` |
| 妹はその子供たちの誰も知らない。 | × | ○ | `sula enuti no mo teliu mene silupa.` |
| 先生は生徒の誰も叱らなかった。 | × | × | `punila awa pasu no sukoto titusa.` |
| 試験が簡単だといいですね。 | × | ○ | `opo ekuka pio ise.` |
| 明日は暑くないといいな。 | × | ○ | `opo moloa no pio ote.` |
| 荷物が早く届くといいのですが。 | × | ○ | `opo lukapa ewi liwo.` |
| 彼が怒らないといいけど。 | × | ○ | `opo li no pekomo ane.` |
| お金をいただきました。 | × | ○ | `pasu leso mopa.` |
| お手伝いいただけますか。 | × | × | `kani ito elupona ka?` |
| お名前をお書きいただけますか。 | × | ○ | `pilisu, kako nema!` |
| 猫はどこででも眠る。 | × | ○ | `kata neo atute epule pupaka.` |
| いつでも電話してください。 | ○ | ○ | `pilisu, anati pono!` |
| Has your sister got a car? | × | ○ | `tu sula oto kala ka?` |
| Has the shop got any milk? | × | ○ | `sopa oto miluka ka?` |
| No harm at all. | × | ×（注意あり） | （空） |
| No problem, I can wait. | × | ○ | `li pio oke. mi kani mato.` |
| 頼みたいことがあります。 | × | × | `sina ta li wonuto tanona alo.` |
| 私はあなたに見せたい物がある。 | × | ○ | `mi oto sina ta wonuto mowona ta tote tu.` |
| 彼女には行きたい国がある。 | × | × | `kanuta ta wonuto ikona tote li atute ta alo.` |
| 妹は魚が好きだが、私は嫌いだ。 | × | ○ | `sula laiko tosa, patu mi amo tosa.` |
| 彼は歌が好きですが、彼女は嫌いです。 | × | ○ | `li laiko soma, patu li amo soma.` |
| 飲み物は何が好きですか。 | × | ○ | `laiko wata talina ka?` |
| 動物は何が好きなの。 | × | ○ | `laiko wata anuma ka?` |
| 雨が降るかどうかは問題ではない。 | ○ | ○ | `lena pao ka no pio pulopa.` |
| Whether he agrees is not important. | × | ○ | `li akulo ka no pio ime.` |
| 社長、お電話です。 | × | ○ | `putesa, tela alo.` |
| お母さん、宿題は終わったよ。 | ○ | ○ | `mama, omua pasu pino.` |
| あの橋はどのくらい長いものですか。 | × | ○ | `teliu pumita pio aua lote ka?` |
| 一週間で終わらせてください。 | × | ○ | `pilisu, pino inute pa wika!` |
| 十分で準備して。 | × | ×（注意あり） | `putepo!` |
| 契約書に目を通してください。 | × | ○ | `pilisu, jejo [契約書?]!` |
| What is the matter with your car? | × | × | `jupuwa alo wata witute tu kala ka?` |
| This is a serious matter. | × | ○ | `iliu pio lole pulopa.` |
| It does not matter. | ○ | ○ | `li no pio ime.` |
| He is engaged in medical research. | × | ○ | `li woko onute mepike letila.` |
| I will order two coffees. | × | × | `mi putu olo to kupa.` |
| Did you order the books? | × | ○ | `tu pasu meko oleja pote mene pupa ka?` |
| I found the test easy. | × | ○ | `mi pasu paino tesa pasu pio ise.` |
| We found the room empty. | × | ○ | `misu pasu paino luma pasu pio eme.` |
| The board met on Monday. | × | ○ | `kemima pasu mito onute moputa.` |
| She wore a plain dress. | × | ○ | `li pasu kio simupe tulesa.` |
| I can't eat any more, I'm full. | × | × | `mi kani naui no ito, mi pio pule.` |
| 椅子を四脚とテーブルを一台買った。 | × | ×（注意あり） | `pasu puo [四脚?] sila e pa tepa.` |
| 男3人と女2人が待っている。 | ○ | ○ | `te mata e to woma konu mato.` |

## 5. 今回見つけた誤り（注意が出ないもの）

すべて、点検で見つけた誤りをもとに作った文。e26da83（v0.63）で確かめた。

| 番号 | 形 | 例 | v0.63 | 何が起きたか |
|---|---|---|---|---|
| 1 | 名詞 + でもいいですか | 明日でもいいですか。 | `moloa, patu pio kute ka?` | 「明日。しかし良いか」になる。会話でよく使う |
| 2 | お名前を伺えますか・いただけますか | お名前を伺えますか。 | `kani wiso nema ka?` | 名前を訪問する、になる。「ご住所をいただけますか。」は `topo atama`（住所をする）|
| 3 | どういう意味ですか | これはどういう意味ですか。 | `iliu pio minona ta li aua juo ka?` | 「どう言う」と切って読む |
| 4 | 人に聞く（たずねる）| 彼に聞かないで。 | `no oo tote li!` | `oo` は耳で聞く。「先生に聞いてください。」は `asuko` で正しい |
| 5 | 日・月が昇る、沈む | 日が昇る。 | `teia limo.` | `teia` は1日・2日の「日」。英語の the sun は `sana` で正しい |
| 6 | もう + 数 | もう二つください。 | `pilisu, oleti eno tote to mi!` | 「すでに」になり、「二つ」は「私」に付く。「もう一時間」は `motei` で正しい |
| 7 | 〜か迷っている | どれを買おうか私は迷っている。 | `mi konu esiso misu puo wata ka.` | 買う人が「私たち」になる |
| 8 | 〜てもらいたくない | 子供に一人で行ってもらいたくない。 | `aloni no wonuto silupa tote ikona.` | 「一人で」が、行くほうでなく、望むほうに付く |
| 9 | high school | She goes to high school. | `li iko tote ile sukula.` | 「高い学校」になる |
| 10 | quite a few | Quite a few people came. | `piue mana lateli pasu komo.` | 「かなり多い」が「少数」になる（**意味が逆**）|
| 11 | see 人 + next 曜日 | I will see you next Friday. | `mi putu sio nete pukipa tote tu.` | 「次の金曜日をあなたに見る」になる。meet は正しい |
| 12 | introduce A to B, Mr C | Let me introduce you to my boss, Mr Smith. | `mi putu ineto tu tote mi pusa e Sumisu.` | 同じ人が2人になる |
| 13 | clear up（晴れる）| The sky will clear up soon. | `suka suni putu tito.` | 「片付ける」になる |
| 14 | spoil（食べ物）| The meat will spoil soon. | `mita suni putu sopio.` | 「甘やかす」になる。`loko`（腐る）がある |
| 15 | hold a moment | Please hold a moment. | `pilisu, olako momana!` | 「瞬間を押さえる」になる |
| 16 | the rest（残り）| I put it with the rest. | `mi puto li witute lesuna.` | 「休憩」になる |
| 17 | up to + 回数 | You can try up to five times. | `tu kani tolo pe o lese taima.` | `taima` は「時間」とも読め、「5時間以下」になる |
| 18 | fortune（財産）| He made a large fortune. | `li pasu meko lase luna.` | 「運」になる |
| 19 | Any + 名詞? | Any questions? | `epule kuwea ka?` | 「すべての質問か」になる |

## 6. すすめる順（翻訳機の担当へ）

1. **英語の頭のひとこと + カンマ**（§3.1）。会話の英語の9%ほどが、空でなくなる見込み。
2. **ひらがなの切れ端**（§3.3）。とき・ため・よう・なる・ころ・ない・たら の後ろと前の切り方。
3. **英語で1語だけ残る形**（§3.2）。so、not、long、out、is finished、how to。
4. **注意なしで意味が逆・別になるもの**: §5 の 10・1・4・6・3・2、§4 の残り。
5. **漢字の語**（§3.3）は第39弾の候補に。足すかどうかは、これまでの決まりのとおり。

次の点検（第4回）では、この直しが効いたかを、まだ開いていない文で確かめる。

## 7. 1文ごとの判定

[translation_check_round3.csv](translation_check_round3.csv) に、360文の出どころ（T は再配布データの行番号、B は組・場面・番号）、主な標本か、版ごとの「注意なし」と判定を置いた。元の文と訳は入れていない。

## 出典

- Tatoeba. *Tatoeba: Collection of sentences and translations*. https://tatoeba.org （CC BY 2.0 FR）
- Rikters, M., Ri, R., Li, T., & Nakazawa, T. (2019). Designing the Business Conversation Corpus. *Proceedings of the 6th Workshop on Asian Translation*. https://www.aclweb.org/anthology/D19-5204.pdf
