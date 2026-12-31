# zcode の作業記録: 会話の訳の直し（2027-01）

担当: zcode（M1ko の依頼、2026-12-31）。枝 `zcode/talk-202701`。起点は `origin/main` の `24027d6`（v0.79、#251 の直後）。
変えたのは `web/translator.js` と `web/test/`、この記録と `docs/review/zcode_*.txt` だけ。辞書（`dictionary/*.csv`・`web/lexicon.js`）・文法・`docs/WORKFLOW.md` は変えていない。

判定の記号: A（意味が保たれる）・B（一部欠ける）・C（意味が違う）・D（訳せない）。迷ったら低いほうに付ける。
数字は、すべて手元で実行した実測値。

## 0. 変更前の全検査（2026-12-31 22:20 〜 22:22 JST、`24027d6`、Python 3.11.15 / numpy 2.4.6 / scipy 1.17.1 / pytest 9.2.0 / node v25.9.0）

| 検査 | 結果 |
|---|---|
| `node --test web/test/translator.test.js` | 117 件、通過 117、失敗 0 |
| `node --test web/test/pending.test.js` | 14 件、通過 14、失敗 0 |
| `python -m pytest` | 710 通過、221 スキップ、警告 1（`test_pca_runtime` の RuntimeWarning）、失敗 0（99.78 秒） |
| `python tools/validate.py` | 辞書 3,929 語、違反 0、完全適合 100% |
| `python tools/synonyms.py --check` | deprecated 33 / 3,929、status OK |
| `python tools/check_consistency.py` | 食い違いなし |
| `node tools/forms_grid.js` | ja 208 形で訳せない 2（目安 3）・adj 883 形で 1（目安 2）・en 247 形で 0（目安 0）。終了コード 0 |
| `node tools/grid_check.js` | 74 型、語が落ちた文の合計 **1,131**（下の表。初めに 1,130 と書いたが、型ごとの数の足し間違いだったので、`24027d6` の `web/` を残してある写しで数え直して直した。終了コード 0） |

grid_check の変更前の内訳（型: 落ちた文 / 文数）。0 の型は省く。

words-en 60/13,504・words-ja 387/12,013・verbs-en 84/19,896・verbs-ja 86/24,911・patterns-en 24/5,400・patterns-ja 105/5,628・adj-en 107/13,125・adj-ja 68/8,023・adjunct-ja 6/1,560・clause-en 16/3,552・rel-en 3/270・ask-en 2/295・polite-ja 4/96・wh-ja 1/255・question-en 2/295・time-ja 1/220・short-en 48/7,863・short-ja 46/4,346・imp-en 78/10,281・fact-ja 1/48・share-en 2/228

## 段階1: 注意が出ないまま意味が変わる訳（2027-01-01 01:20 JST）

対象は rewordings_from_talk.md §4 の22文と、probe_v078_conversation.md §4 の2文。24文とも `24027d6` で書かれたとおりの誤りを再現してから直した。1文だけの特別扱いはせず、形ごとの規則にした（`PRE73A`・`EN73A` の表の先頭、`relEn`、`JA_REWRITE62`、〜行の `just` 規則）。辞書・文法・`web/lexicon.js` は変えていない。

### 1.1 直した形（26）

日本語: どうしてる（様態）・わかったわかった（繰り返し）・例示の「〜でも」・「よく + 打ち消し」（あまり）・「〜がございます」（ある）・「一階」（最初の床）・「記載がある」（書いてある）・「〜のは大丈夫ですか・だめですか」（〜ても）・「車内」・「なくなる」（消える）・「要る」（必要だ）・「〜のない + 名詞」（〜ではない）・「大変そう」（様子）・「通過する」（自動詞）・「車が大きい通りを走る」（主題）・「紙コップ・紙皿」（紙の）

英語: miss the last part（聞き取れない）・organize a party（開く）・to go（持ち帰り）・tip（心付け）・at the counter（受付）・pass the gate（通り抜ける）・balance（お金）・train back to（戻る電車）・Sorry I'm late・just + 過去（直前に）・the day when she got …（時の関係節）

### 1.2 24文の前後（`24027d6` → 今）

| 入力 | 前 | 今 | 判定 |
|---|---|---|---|
| 久しぶり！最近どうしてる？ | `leseni waia alo ka?`（なぜあるか） | `leseni aua ka?`（どうか） | A |
| わかったわかった、口を閉じておくよ。 | `kuloso mauta ta li pasu weko.`（分かった口を閉じる） | `pasu weko. kuloso mauta.` | B（繰り返し・「おく」が落ちる） |
| ねえ、明日の天気予報見た？傘いるかな？ | `alo umuta ka?`（傘があるか） | `umuta pio nese ka?`（傘は必要か） | A |
| そうだね、無理のないペースでまたやってみるよ。 | `pio unele, patu … ta li no alo`（無理だ、しかし存在しない） | `aki tolo atute lupiwa ta li no pio unele` | A |
| 同窓会でも開いたら、みんな集まるんじゃない？ | `…, patu ipu apelo, …`（しかし） | `ipu apelo ole pulena mitina, omo ewa katelo ka?` | A |
| すみません、よく聞き取れなかったので、… | `opi pasu no oo`（しばしば） | `poni pasu no oo` | A |
| お米がもうすぐなくなるから、… | `laisa sumoli no alo`（少し無い） | `laisa suni panaso`（すぐ消える） | A |
| …探すのが大変そう。 | `lisu juo satusona`（大変だと言う） | `satusona simo`（様に見える） | A |
| いいえ、これは通過するので、… | `pikosu paso iliu`（これを合格させる） | `pikosu iliu paso` | A |
| 朝七時から…、一階の食堂で … | `mosi … atute aia pupula`（最も・目の床） | `… atute puse pupula kapepa` | A |
| …案内の紙に記載がございます。 | `somi kako …`（時々書く） | `somena pinu kako kueja … atute pipa`（誰かが書いた） | B |
| 車内に傘を忘れてしまったのですが、… | `atute kala`（自動車で） | `inute keika`（乗り物の中） | A |
| 落とし物を届けるのは、ここでも大丈夫ですか？ | `mana ta li telipo …`（届ける人） | `oluto telipo sina …, ili pio oke ka?`（届けても・ここはよいか） | B |
| 車が大きい通りを走っている。 | `konu lano sutala ta li kala pio lase`（車が大きい通り） | `kala konu lano lase sutala` | A |
| 紙の皿と紙コップを買った。 | `kapa pipa pula e pipa` + 構造の注意 | `pipa pula e pipa kapa` | A |
| Should we leave a tip on the table or pay at the counter? | `puto atena … tesuka`（助言・机） | `lepo ekate mopa … leseka` | A |
| My brother just started a new job … | `onuli pasu sutato`（〜だけ） | `naui pasu sutato` | A |
| What time is the last train back to the city center? | `tulena naka alo tote …`（背中） | `sese tulena ta li letulo tote sima nenita alo wata ula ka?` | A |
| My transit card does not have enough balance to pass the gate. | `nipe sujasa pote pasona kana`（秤・合格） | `nipe mopa pote emijona kana` | A |
| Could you repeat that? I missed the last part. | `pasu miso sese patala`（恋しい） | `pasu no oo sese patala` | A |
| We should organize a small reunion … | `tito`（片付ける） | `pulao`（開く） | A |
| I ordered a sandwich to go because I am in a hurry. | `pote ikona`（行くため） | `pote tekona tote usa`（持ち帰る） | A |
| I'm sorry I'm late. | `mi pio mi [am?] [sorry?]. mi pio jame.` | `mi pio moke, pikosu mi pio jame.` | A |
| I remember the day when she got the letter. | `upo teia [got?] teliu li sita` | `mi upo teia ta li pasu leso sita atute ta.` | A |

A 21・B 3・C 0・D 0（前は C 22・D 2）。

### 1.3 悪くなっていないかの点検

- `dictionary/sources/sentences_*.txt` の全1,650文（重複を除く）を前後で訳し比べ、訳・注意・未登録語が変わった26文を全部読んだ。悪くなった文はなし。26文のうち、目立つもの: 「鍋でも作ろうか」`patu` が消えた、「紙コップと紙皿」構造の注意が消えた、「毎日少しずつでも続ければ」落ちた語の注意が消えた、「突き当たり…ございます」「両替機…ございます」`[ござ?]` が消えた、「無理のない日程」「たまには…」正しくなった。
- `web/test/translator.test.js` などにある文 5,002文を前後で比べ、新しく外れた文 0（前から外れていた 686 は同じ）。
- 作っている間に一度悪くなり、直した形: 「pass the entrance examination」（合格にならないよう entrance を外した）、「車内が混み合う」、「入りきらなくなる」、「その方法でも試した」（逆接のまま）、「イタリア語でも話せますか」（`atute` のまま）、「お茶でもどうぞ・お茶でもどう」、「the year that he died」。
- 「わかりましたわかりました」「はいはい」のような繰り返しは1つにまとめてある（意味は変わらない）。
- 残った難点: 「日曜日にでもいいですか」は `sunuta, patu pio kute ka?`（しかし）のまま。「お茶でも飲まないか。」は `no liko tia ka?`（誘いの形にならない）。

### 1.4 検査（2027-01-01 01:05 〜 01:15 JST）

| 検査 | 結果 |
|---|---|
| `node --test web/test/translator.test.js` | 118 件（`zcode 段階1` の 38 文を追加）、通過 118、失敗 0 |
| `node --test web/test/pending.test.js` | 14 件、通過 14、失敗 0 |
| `python -m pytest` | 710 通過、221 スキップ、警告 1、失敗 0 |
| `python tools/validate.py` | 辞書 3,929 語、違反 0、完全適合 100% |
| `python tools/synonyms.py --check` | deprecated 33 / 3,929、status OK |
| `python tools/check_consistency.py` | 食い違いなし |
| `node tools/forms_grid.js` | ja 208 形で 2・adj 883 形で 1・en 247 形で 0（変更前と同じ）。終了コード 0 |
| `node tools/grid_check.js` | 74 型、語が落ちた文の合計 **1,129**（前 1,131）。増えた型はなし。words-ja だけ 387 → 385 |

## 段階2: 会話4場面の未登録語の言いかえ候補（2027-01-01 02:05 JST）

rewordings_from_talk.md §2（日本語31行・28語）と §3（英語4語）を、訳せない文だけで使う表（`PRE73`・`EN_TEXT73` の末尾）に入れた。訳せた文には当たらない。当たったときは「言いかえ: 元の文 ⇒ 言いかえた文」が出る。

- 日本語: マイバッグ・エコバッグ・レジ袋・ランチタイム・アイスティー・弱火・セール品・紙皿・夜食・新作スイーツ・電子マネー・ポイントカード・冬本番・留守電・着信・件名・ショートメッセージ・誤植・定食屋・危険物・キャッシュカード・定休日・停まる（停まります・停まる・停まった・停まって を1つの規則に）・空欄・豆屋・大通り・グループチャット・窓口横
- 英語: voicemail → voice message、reusable bag → shopping bag、be … muted → silent（be の直後と、Was the microphone muted? のような倒疑問形。He muted the TV. には当てない）、half off → half price
- 外した候補はなし。文書にある3文ずつ・計105文（日本語93・英語12）を今の版で訳し、105文とも文書の v0.78 の訳と一字違いなし（未登録語・注意もなし）。`reusable bags` は複数を保つようにした（初め `mene`（多くの）が勝手に出た）。
- 点検: 文 1,650 の訳し比べで、段階1の26文のほかに34文変わった。34文を全部読んだ。すべて未登録語が消えて訳せた文（例: 「渋谷に停まりますか」`sutopo`、「定休日はいつですか」`olima teia`、「宛名は空欄で大丈夫」`eme pupaka`、Because they were half off → `alema pelika`）。悪くなった文はなし。
- 既存の期待 5,111 文（段階2の109文を含む）で新しく外れた文 0。`node --test web/test/translator.test.js` 119 件通過。grid_check **1,128**（polite-ja 4 → 3、words-ja 385 のまま。増えた型なし）。forms_grid 変わらず。
- 残った難点（言いかえでは直らない）: 「レジ袋は要りません、マイバッグを持っています。」`sopa saja oto saja selu ta li no nijo`（2つの節が1つにつながる）。「ご了承ください」`[ご了承く?] [さい?]`。英語の `—`（前後に空白なし）のあとの節 `[we?] [not?] …`。I left a message の `kipo`（取っておく）は残る（段階3で見る）。

## 段階3（記入中）
