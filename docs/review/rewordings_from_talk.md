# 会話4場面の未登録語の言いかえ（候補）

2026-12-31、Antigravity。翻訳機の担当（Claude Code）へ渡す候補。**翻訳機・辞書・文法は変えていない**。語も足さない。

自作した会話4場面（計600文: `sentences_talk_food.txt`・`sentences_talk_friends.txt`・`sentences_talk_phone.txt`・`sentences_talk_counter.txt`、各 日本語120文・英語30文）を `main` `0869e9a`（v0.78）で訳し、**いま辞書にある語だけで**言いかえても崩れない候補を集めた。[会話の言い方の言いかえ](conversation_rewordings.md) と [5テーマの未登録語の言いかえ](rewordings_from_themes.md) にある形とは重ねていない（重複 0 件を確認済み）。

前回の点検（[rewordings_check_v074.md](rewordings_check_v074.md)）を踏まえ、1件ごとに形の違う3文（①主語のある文、②前に飾る言葉がある文、③過去か疑問の文）をすべて v0.78 で実測し、主語・修飾語の脱落、副詞化、同語の重複、意味変化、辞書語との部分一致が1つも起きない候補だけを載せた。

## 1. 効き目

会話4場面の600文（日本語 480文・英語 120文）で、入力の文字を下の表のとおりに置きかえてから v0.78（`main` `0869e9a`）に渡した。

| | 文 | 語が残らず、空でもない訳 | 注意も出ない訳 |
|---|---|---|---|
| 日本語 | 480 | 228 → 247（+19） | 168 → 181（+13） |
| 英語 | 120 | 67 → 70（+3） | 58 → 61（+3） |

- すべて `main` `0869e9a`（v0.78）での実測値。
- 長い形を先に当てる。

## 2. 日本語（31件）

| 形 | 言いかえ | ① 主語のある文 → 訳（v0.78） | ② 前に飾る言葉がある文 → 訳（v0.78） | ③ 過去か疑問の文 → 訳（v0.78） | 意味が変わらないかの判断 |
|---|---|---|---|---|---|
| マイバッグ | 自分の袋 | 私はマイバッグを持っています。 → `mi oto selu saja.` | 大きいマイバッグを買います。 → `puo lase selu saja.` | マイバッグを忘れましたか？ → `pasu poko selu saja ka?` | 変わらない。`selu saja`（自分の袋）で3文とも主語・修飾語が保たれる。 |
| エコバッグ | 買い物の袋 | 母はエコバッグを使います。 → `mama juso sopina saja.` | 青いエコバッグを持っています。 → `oto pulue sopina saja.` | エコバッグを忘れましたか？ → `pasu poko sopina saja ka?` | 変わらない。`sopina saja`（買い物の袋）で3文とも崩れない。 |
| レジ袋 | 店の袋 | 私はレジ袋をもらいます。 → `mi leso sopa saja.` | 大きいレジ袋を使います。 → `juso lase sopa saja.` | レジ袋を買いましたか？ → `pasu puo sopa saja ka?` | 変わらない。`sopa saja`（店の袋）で3文とも主語・修飾語が保たれる。 |
| ランチタイム | 昼食の時間 | 店がランチタイムに混みます。 → `sopa pekomo kuloke atute lunusa taima.` | 忙しいランチタイムを避けます。 → `ajio wuje lunusa taima.` | ランチタイムは終わりましたか？ → `lunusa taima pasu pino ka?` | 変わらない。`lunusa taima`（昼食の時間）で同義。 |
| アイスティー | 冷たい紅茶 | 私はアイスティーを飲みます。 → `mi liko kole tia.` | 甘いアイスティーが好きです。 → `suwike kole tia pio suke.` | アイスティーを頼みましたか？ → `pasu tano kole tia ka?` | 変わらない。`kole tia`（冷たいお茶・紅茶）で3文とも崩れない。 |
| 弱火 | 弱い火 | 母は弱火で肉を煮ます。 → `mama simelo mita atute wike paila.` | 静かな弱火を使います。 → `juso kue wike paila.` | 弱火で料理しましたか？ → `pasu kuko atute wike paila ka?` | 変わらない。`wike paila`（弱い火）で同義。 |
| セール品 | 安い商品 | 母はセール品を探します。 → `mama satuso site melaja.` | 新しいセール品を見ます。 → `sio nue site melaja.` | セール品を買いましたか？ → `pasu puo site melaja ka?` | 変わらない。`site melaja`（安い商品）で3文とも修飾語が保たれる。 |
| 紙皿 | 紙の皿 | 私は紙皿を使います。 → `mi juso pipa pula.` | 白い紙皿を使います。 → `juso waite pipa pula.` | 紙皿を買いましたか？ → `pasu puo pipa pula ka?` | 変わらない。`pipa pula`（紙の皿）で同義。 |
| 夜食 | 夜の食事 | 弟は夜食を食べます。 → `pulata ito naita mipa.` | 温かい夜食を作ります。 → `meko wome naita mipa.` | 昨日、夜食を食べましたか？ → `pasu ito naita mipa jesutea ka?` | 変わらない。`naita mipa`（夜の食事）で同義。 |
| 新作スイーツ | 新しい甘い菓子 | 妹は新作スイーツを食べます。 → `sula ito nue suwike kanapa.` | 人気のある新作スイーツを買います。 → `puo popule nue suwike kanapa.` | 新作スイーツを試しましたか？ → `pasu tolo nue suwike kanapa ka?` | 変わらない。`nue suwike kanapa`（新しい甘い菓子）で3文とも崩れない。 |
| 電子マネー | 電気のお金 | 兄は電子マネーで払います。 → `pulata pako atute eleme mopa.` | 便利な電子マネーを使います。 → `juso konape eleme mopa.` | 電子マネーを使いましたか？ → `pasu juso eleme mopa ka?` | 変わらない。`eleme mopa`（電気のお金）で意味が通る。 |
| ポイントカード | 点数のカード | 母はポイントカードを出します。 → `mama teko pona jiluwa.` | 新しいポイントカードを作ります。 → `meko nue pona jiluwa.` | ポイントカードを持ちましたか？ → `pasu oto pona jiluwa ka?` | 変わらない。`pona jiluwa`（点数のカード）で3文とも崩れない。 |
| 冬本番 | 本当の冬 | 町は冬本番を迎えます。 → `tona weluko tulue winapa.` | 寒い冬本番が来ます。 → `kole tulue winapa komo.` | 冬本番になりましたか？ → `li pasu pekomo tulue winapa ka?` | 変わらない。`tulue winapa`（本当の冬）で3文とも修飾語が保たれる。 |
| 留守電 | 電話の録音 | 私は留守電を聞きます。 → `mi oo tela lakola.` | 新しい留守電が残っています。 → `nue tela lakola konu lemeno.` | 留守電を聞きましたか？ → `pasu oo tela lakola ka?` | 変わらない。`tela lakola`（電話の録音）で同義。 |
| 着信 | 電話の知らせ | 父は着信を見ます。 → `pama sio tela nota.` | 急な着信に気づきます。 → `noto sukene tela nota.` | 着信がありましたか？ → `tela nota pasu alo ka?` | 変わらない。`tela nota`（電話の知らせ）で3文とも崩れない。 |
| 件名 | 題名 | 私は件名を書きます。 → `mi kako tinula.` | 短い件名をつけます。 → `atoso solume tinula.` | 件名を確認しましたか？ → `pasu jejo tinula ka?` | 変わらない。`tinula`（題名）でメール・書類のどちらでも意味が通る。 |
| ショートメッセージ | 短いメッセージ | 母はショートメッセージを送ります。 → `mama seno solume mesaka.` | 大事なショートメッセージを読みます。 → `loto ime solume mesaka.` | ショートメッセージが届きましたか？ → `solume mesaka pasu liwo ka?` | 変わらない。`solume mesaka`（短い伝言）で同義。 |
| 誤植 | 文字の間違い | 私は誤植を直します。 → `mi lepelo salaka misupa.` | 小さい誤植を見つけます。 → `paino sumole salaka misupa.` | 誤植がありましたか？ → `salaka misupa pasu alo ka?` | 変わらない。`salaka misupa`（文字の間違い）で同義。 |
| 定食屋 | 食事の店 | 父は定食屋で食べます。 → `pama ito atute mipa sopa.` | 安い定食屋を見つけます。 → `paino site mipa sopa.` | 定食屋に行きましたか？ → `pasu iko tote mipa sopa ka?` | 変わらない。`mipa sopa`（食事の店）で3文とも修飾語が保たれる。 |
| 危険物 | 危ない物 | 係の人は危険物を調べます。 → `lesute mana okuso tene sina.` | 大きい危険物を運びません。 → `no kalo lase tene sina.` | 危険物は入っていますか？ → `tene sina konu enato ka?` | 変わらない。`tene sina`（危険な物）で同義。 |
| キャッシュカード | 銀行のカード | 母はキャッシュカードを使います。 → `mama juso puka jiluwa.` | 新しいキャッシュカードが届きます。 → `nue puka jiluwa liwo.` | キャッシュカードを持ちましたか？ → `pasu oto puka jiluwa ka?` | 変わらない。`puka jiluwa`（銀行のカード）で同義。 |
| 定休日 | 休みの日 | 店は定休日を知らせます。 → `sopa iniko olima teia.` | 毎週の定休日を確認します。 → `jejo olima teia epule wika.` | 明日は定休日ですか？ → `moloa pio olima teia ka?` | 変わらない。`olima teia`（休みの日）で同義。 |
| 停まります | 止まります | この電車は駅に停まります。 → `iliu tulena sutopo tote sutea.` | 速い電車はここに停まります。 → `pasute tulena sutopo tote ili.` | この電車は渋谷に停まりますか？ → `iliu tulena sutopo tote Sipuja ka?` | 変わらない。`sutopo`（止まる）で同義。 |
| 停まる | 止まる | バスは駅前に停まる。 → `puwa sutopo atute sutea pukona.` | 白い電車がここに停まる。 → `waite tulena sutopo tote ili.` | 急行はあの駅に停まるか？ → `pasute tulena sutopo tote teliu sutea ka?` | 変わらない。`sutopo`（止まる）で同義。 |
| 停まった | 止まった | バスが店の前に停まった。 → `puwa pasu sutopo atute sopa pukona.` | 赤い車が駅に停まった。 → `lete kala pasu sutopo tote sutea.` | 電車は駅に停まったか？ → `tulena pasu sutopo tote sutea ka?` | 変わらない。`pasu sutopo`（止まった）で同義。 |
| 停まって | 止まって | バスは駅に停まって、客が降りた。 → `puwa pasu sutopo tote sutea, e kesuta pasu teseno.` | 大きい車が駅に停まって、人が降りた。 → `lase kala pasu sutopo tote sutea, e mana pasu teseno.` | 電車はここに停まって、客が乗りましたか？ → `tulena pasu sutopo tote ili, e kesuta pasu laio ka?` | 変わらない。`sutopo`（止まって）で同義。 |
| 空欄 | 空の場所 | 私は空欄を残します。 → `mi lipipo eme pupaka.` | 小さい空欄があります。 → `sumole eme pupaka alo.` | 空欄に書きましたか？ → `pasu kako onute eme pupaka ka?` | 変わらない。`eme pupaka`（空の場所）で3文とも修飾語が保たれる。 |
| 豆屋 | 豆の店 | 父は豆屋へ行きます。 → `pama iko tote mina sopa.` | 古い豆屋を見つけます。 → `paino ole mina sopa.` | 豆屋で買いましたか？ → `pasu puo atute mina sopa ka?` | 変わらない。`mina sopa`（豆の店）で同義。 |
| 大通り | 大きい通り | 私は大通りを歩きます。 → `mi wako lase sutala.` | 明るい大通りに出ます。 → `iko tote pulaite lase sutala.` | 大通りを渡りましたか？ → `pasu kulupo lase sutala ka?` | 変わらない。`lase sutala`（大きい通り）で同義。 |
| グループチャット | みんなの会話 | 私はグループチャットを見ます。 → `mi sio ewa kokepa.` | 新しいグループチャットを作ります。 → `meko nue ewa kokepa.` | グループチャットに書きましたか？ → `pasu kako onute ewa kokepa ka?` | 変わらない。`ewa kokepa`（みんなの会話）で3文とも崩れない。 |
| 窓口横 | 窓口の横 | 私は窓口横で待ちます。 → `mi mato pesate leseka.` | 広い窓口横を歩きます。 → `wako wite leseka sesa.` | 窓口横で見ましたか？ → `pasu sio pesate leseka ka?` | 変わらない。`leseka sesa` / `pesate leseka`（窓口の横）で意味が通る。 |

外した主な候補（3文テストまたは意味・部分一致の基準で除外）:
- 簡易書留 → 大切な郵便（記録の残る送り方という意味が消えるため除外）
- 煮卵 → 煮た卵、セルフレジ → 自分で払う機械、集合場所 → 集まる場所、再入場 → もう一度入ること、残高 → 残っているお金、貸し出し → 貸すこと、転入届 → 引っ越しの書類、年内 → 今年の中、営業時間 → 店が開いている時間（②前に飾る言葉がある文で修飾語が落ちる・構文が崩れる）
- キャッシュレス決済 → 現金を使わない支払い、フリマアプリ → 中古の品物を売るアプリ、内線番号 → 会社の中の番号、一斉メール → みんなへのメール、両替機 → お金を換える機械（②前の修飾語が別の語へ掛かる）
- 常設展 → いつもの展示（`いつもの`が副詞 `aloi` になり動詞へ掛かり、前の修飾語も落ちる）
- 自炊 → 自分の料理（`自炊をしましたか` が `pasu kuko selu`「自分を料理した」になる）
- 麦茶 → 冷たいお茶、折りたたみ傘 → 小さな傘、取り皿 → 小さい皿、お惣菜 → 店の食べ物、片づけ → 掃除、追加料金 → 別の料金、フロント → 宿の受付、伝票 → 荷物の紙（意味が広がる・ずれる、または短い多義語）
- 一話 → 最初の話、二箱 → 二つの箱（`十一話`・`十二箱` の一部に当たる）

## 3. 英語（4件）

| 形 | 言いかえ | ① 主語のある文 → 訳（v0.78） | ② 前に飾る言葉がある文 → 訳（v0.78） | ③ 過去か疑問の文 → 訳（v0.78） | 意味が変わらないかの判断 |
|---|---|---|---|---|---|
| voicemail | voice message | I checked my voicemail. → `mi pasu jejo mi pisa mesaka.` | There is a new voicemail. → `nue pisa mesaka alo.` | Did you leave a voicemail? → `tu pasu lepo pisa mesaka ka?` | 変わらない。`pisa mesaka`（声の伝言）で3文とも崩れない。 |
| reusable bag | shopping bag | I brought a reusable bag. → `mi pasu pulino sopina teka.` | She uses a strong reusable bag. → `li juso tulone sopina teka.` | Did you forget your reusable bag? → `tu pasu poko tu sopina teka ka?` | 変わらない。`sopina teka`（買い物の袋）で3文とも修飾語が保たれる。 |
| is/was muted（be のあと） | is/was silent | My microphone is muted. → `mi mikala pio kue.` | The new microphone is muted. → `nue mikala pio kue.` | The television was muted yesterday. → `tipia pasu pio kue jesutea.` | 変わらない（`be` 動詞の直後だけに限定。`He muted the TV.` のような動詞用法では崩れるため当てない）。`pio kue`（無音である）で3文とも意味が通る。 |
| half off | half price | The coat is half off. → `kuta pio alema pelika.` | The new bag was half off. → `nue teka pasu pio alema pelika.` | Is this shirt half off? → `iliu sota alema pelika pio ka?` | 変わらない。`alema pelika`（半分の値段）で同義。 |

外した主な候補:
- `takeout` → `food to take home`（②`hot takeout` で `hot` と `food` が落ちる）
- `reschedule` → `change the date of`（時刻変更や `reschedule for Sunday` で意味・構文が合わない）
- `waiting number` → `order number`（`oleja` は注文の意味で、順番ではない）
- `folding umbrella` → `small umbrella`・`mug` → `large cup`（意味がずれ、`small` / `large` が前にあると語が重なる）

## 4. 言いかえでは直らない訳の誤り（v0.78、`main` `0869e9a`）

600文の中で、未登録語も注意も出ないのに意味が変わっている主な文を挙げる（すべて `main` `0869e9a` で実測）。

| 入力文 | 出た訳（v0.78） | 何がおかしいか |
|---|---|---|
| 久しぶり！最近どうしてる？ | `misu pinu no mito lote taima. leseni waia alo ka?` | 「どう」が `waia`（なぜ）になり、「最近なぜあるのか？」になる（注意なし）。 |
| わかったわかった、口を閉じておくよ。 | `kuloso mauta ta li pasu weko.` | 繰り返しの「わかったわかった」が名詞修飾に化け、「分かった口を閉じる」になる（注意なし）。 |
| ねえ、明日の天気予報見た？傘いるかな？ | `pasu sio moloa weta wopeka ka? alo umuta ka?` | 「要る」が「居る（ある）」の `alo` になり、「傘があるか？」になる（注意なし）。 |
| そうだね、無理のないペースでまたやってみるよ。 | `jesu, pio unele, patu aki tolo atute lupiwa ta li no alo.` | 「無理のない」が `pio unele, patu ... ta li no alo` に分断され、「無理だ、しかし存在しない速度で」と意味が逆転する（注意なし）。 |
| 同窓会でも開いたら、みんな集まるんじゃない？ | `ole pulena mitina, patu ipu apelo, omo ewa katelo ka?` | 例示の「〜でも」が逆接の `patu`（しかし）になる（「今週末にでも」でも同じ。注意なし）。 |
| すみません、よく聞き取れなかったので、もう一度お願いします。 | `mi pio moke. pilisu, pikosu kani opi pasu no oo, aki juo!` | 程度の「よく（十分に）」が頻度の `opi`（しばしば）になり、「しばしば聞けなかった」になる（注意なし）。 |
| お米がもうすぐなくなるから、週末に五キロ買わないと。 | `pikosu laisa sumoli no alo, masi puo pe kikoka inute wikepa.` | 「もうすぐ」が `sumoli`（少し）になり、「米が少しない」に変わる（注意なし）。 |
| 連絡先がわからない人も多いから、探すのが大変そう。 | `pikosu mana ta li no weko tela numa olusi pio mene, lisu juo satusona pio awope.` | 様態の「大変そう」が伝聞の `lisu juo`（大変だと言う）になる（注意なし）。 |
| いいえ、これは通過するので、次の普通電車をお待ちください。 | `no, pikosu paso iliu, mato nete nome tulena!` | 電車の「通過する」が試験の `paso`（合格する）になる（注意なし）。 |
| 朝七時から九時半まで、一階の食堂でご用意しております。 | `mosi konu topo pupepa pulomute mola ula se utilu ula ja alema atute aia pupula kapepa.` | 「一階」が `aia pupula`（目の床）になり、`mosi`（最も）も勝手に出る（注意なし）。 |
| お部屋の机の上にある案内の紙に記載がございます。 | `somi kako kueja ta li alo onute luma tesuka onute pipa.` | 「ございます」の一部が `somi`（時々）になり、「時々書く」になる（注意なし）。 |
| 車内に傘を忘れてしまったのですが、どうすればいいですか？ | `pinu poko umuta atute kala, patu sati topo wata ka?` | 電車の「車内」が `atute kala`（自動車で）になる（注意なし）。 |
| 落とし物を届けるのは、ここでも大丈夫ですか？ | `mana ta li telipo sina ta pasu tulopo ta ili pio oke ka?` | 「届けるのは」が `mana ta li telipo ...`（届ける人は）になる（注意なし）。 |
| 車が大きい通りを走っている。 | `konu lano sutala ta li kala pio lase.` | 「車が大きい通り」と読まれ、主語と修飾関係が崩れる（注意なし。Duet 点検で追加）。 |
| 紙の皿と紙コップを買った。 | `pasu puo kapa pipa pula e pipa.` | 「紙の皿と紙コップ」の語順が崩れ、`kapa pipa pula e pipa` になる（注意なし。Duet 点検で追加）。 |
| Should we leave a tip on the table or pay at the counter? | `misu sati puto atena onute tepa, o misu sati pako atute tesuka ka?` | `tip` が `atena`（助言）、`counter` が `tesuka`（机）になる（注意なし）。 |
| My brother just started a new job in Osaka last month. | `mi pulata onuli pasu sutato nue soja atute Osaka sese monata.` | 完了・直前の `just` が `onuli`（〜だけ）になる（注意なし）。 |
| What time is the last train back to the city center? | `sese tulena naka alo tote sima nenita wata ula ka?` | 戻りの `back` が `naka`（背中）になる（注意なし）。 |
| My transit card does not have enough balance to pass the gate. | `mi tuwaja jiluwa no oto nipe sujasa pote pasona kana.` | 残高の `balance` が `sujasa`（秤）、`pass` が `pasona`（合格する）になる（注意なし）。 |
| Could you repeat that? I missed the last part. | `tu kani lepito teliu ka? mi pasu miso sese patala.` | 聞き逃した `missed` が `miso`（恋しく思う）になる（注意なし）。 |
| We should organize a small reunion sometime this summer. | `misu sati tito sumole weuwa some teia iliu sumela.` | 催しを開く `organize` が `tito`（片付ける）になる（注意なし）。 |
| I ordered a sandwich to go because I am in a hurry. | `mi pasu meko oleja pote sanupa pote ikona, pikosu mi konu ulo.` | 持ち帰り用の `to go` が `pote ikona`（行くために）になる（注意なし）。 |
