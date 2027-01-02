# 提案 077: 第45弾の9語が日本語の訳に出るようにする（「空いている」を主語で分ける）

状態: **決定済み**。M1ko の「9語を直してmainに入れて」（2027-01-02。Duet が伝えた「この9語を直して、main に入れるところまで進めてよいか」への返事）による。
版: v0.85。辞書と文法は変えていない。翻訳機（`web/translator.js`）だけを直した。

## 1. もとになった問題

第45弾（#263）で辞書に入った語のうち9語は、辞書になかったころの言いかえ（副業 → 別の仕事、塾 → 学習教室 など）が先に働き、日本語の訳に出ないことがあった。

## 2. 8語: 古い言いかえを外した

| 語 | 前の言いかえ | 例文 | v0.84 | v0.85 |
|---|---|---|---|---|
| 副業 `nitewa` | 別の仕事 | 副業をしている。 | `konu woko otese soja.` | `konu topo nitewa.` |
| 角度 `anila` | 向き | 角度は30度です。 | `tilema pio te pulu tekila.` | `anila pio te pulu tekila.` |
| チップ `kikama` | 余分なお金 | チップを渡した。 | `pasu eno ekate mopa.` | `pasu eno kikama.` |
| 時差ぼけ `jetiwa` | 時差（時間の違い） | 時差ぼけがつらい。 | `taima tipeka pio alose.` | `jetiwa pio alose.` |
| 塾 `kejama` | 学習教室 | 塾に通っている。 | `konu iko tote lilena kuwapa.` | `konu iko tote kejama.` |
| 転校生 `jitana` | 新しい生徒 | 彼は転校生だ。 | `li pio nue punila.` | `li pio jitana.` |
| シャープペンシル `mesima` | 鉛筆 | シャープペンシルを貸してください。 | `pilisu, lenuto penusa!` | `pilisu, lenuto mesima!` |
| 回覧板 `nijeka` | お知らせの紙 | 回覧板を回す。 | `lotato nota pipa.` | `lotato nijeka.` |

- 「時差ボケ」は「時差ぼけ」に、「シャーペン」「シャープペン」は「シャープペンシル」に、「学習塾」は「塾」にそろえる。「時差」だけのときは、これまでどおり「時間の違い」。
- 「ICチップ」「半導体チップ」は、心付けの `kikama` になる（v0.84 と同じ）。機械の部品の語は辞書にない。直していない。

## 3. 空いている: 主語で分ける

「空いている」は、いつも `pakate`（人がいない、*vacant*）にすると誤りになる。*vacant* は、予定・人の手・電車の混み方には使わない。前は、多くが動詞 `pakako`（空く）の進行の形（`konu pakako`、いま空きつつある）か、`suka`（空＝*sky*）になっていた。

| 主語 | 訳 | 例文 | v0.84 | v0.85 |
|---|---|---|---|---|
| 席・部屋・トイレ・駐車場、主語なし | `pakate`（人がいない） | この席は空いていますか。 | `iliu seta pio suka ka?` | `iliu seta pio pakate ka?` |
| 席（「空いている席」） | `pakate` | 空いている席はありますか。 | `seta ta li pakako alo ka?` | `pakate seta alo ka?` |
| 日・曜日 | 時間がある（前のまま） | 明日は空いていますか。 | `taima alo moloa ka?` | `taima alo moloa ka?` |
| 手、昼食後・ずっと・毎日 など | 暇だ | 手が空いている。 | `ena konu pakako.` | `pio lasula.` |
| 電車・道・店 | 混んでいない | 電車は空いていた。 | `tulena pasu konu pakako.` | `tulena pasu no pio kuloke.` |
| 穴・隙間 | ある | 屋根に穴が空いてる。 | `ola konu pakako tote luka.` | `ola alo atute luka.` |
| 窓・ドア・箱 | 開いている | トムの窓は空いていた。 | `Tomu winuta pasu konu pakako.` | `Tomu winuta pasu pio apele.` |
| お腹 | 空腹だ（前のまま） | お腹が空いている。 | `pio unupe.` | `pio unupe.` |

- **「明日は空いていますか」は、`pakate` にしなかった**。時間があるかを聞く文なので、いまの `taima alo moloa ka?`（時間はあるか）が正しい。
- 「3年空いている」のように期間がつく文は、動詞のまま残した。形容詞にすると、訳から期間が落ちたため。
- 「この席、空いてる？」は、前は「ここに座ってもいいですか」に言いかえていた。文のとおり「この席は空いているか」にした。

## 4. 測った結果

手元の日本語の文 146,081文（Tatoeba の対訳の日本語と、`docs/review/zcode_sentences_*.txt`）を、直す前（第45弾のあとの main）と直したあとで訳して比べた。

- **訳が変わったのは97文。全部読み、悪くなったと判断した文は0**。判定は Claude 1人。
- 一度目に読んだときに直した形がある（「四時なら空いています」「放課後って空いてる？」「他に空いてる日」「通りは空いている」など）。上の数は、直したあとの版で全文を訳し直したもの。**この97文を見ながら規則を直したので、初めて見る文で同じ結果になる証拠ではない**。
- 自分で作った例文では、1つ悪くなった形がある（§6 の「一番前の席だけが空いていた」）。
- 英語からの訳は、5,205文で変わった文が0。
- 検査: pytest 710 成功・221 スキップ・失敗0、`node --test web/test/*.test.js` 148 成功・失敗0、check_consistency・coin_words・synonyms・validate は成功。

## 5. 期待する訳を変えた、いままでのテスト（12文）

どれも、新しい語が出るようになった文か、「空いている」の意味が正しくなった文。

- この席は空いていますか。 `iliu seta pio suka ka?` → `iliu seta pio pakate ka?`
- どんな副業をしていますか。 `konu woko wata otese soja ka?` → `konu topo wata nitewa ka?`
- 角度は九十度です。 `tilema pio ja pulu tekila.` → `anila pio ja pulu tekila.`
- 今はすいていますよ。 `naui konu pakako.` → `naui no pio kuloke.`
- チップは必要ですか。 `ekate mopa pio nese ka?` → `kikama pio nese ka?`
- 日本ではチップはいりません。 `ekate mopa no pio nese atute Sapanu.` → `kikama no pio nese atute Sapanu.`
- 窓側しか空いていません。 `onuli konu pakako winuta seta.` → `winuta seta onuli pio pakate.`
- 時差ぼけで眠い。 `pio sulite atute taima tipeka.` → `pio sulite atute jetiwa.`
- 転校生が来た。 `nue punila pasu komo.` → `jitana pasu komo.`
- シャーペンを貸して。 `lenuto penusa!` → `lenuto mesima!`
- この席、空いてる？ `mi kani sito atute ili ka?` → `iliu seta pio pakate ka?`
- 隣、空いてますか？ `mi kani sito atute ili ka?` → `nepa seta pio pakate ka?`

## 6. 残っているもの

- 「芯」は辞書にない（「シャーペンの芯を買う」は、芯が `[芯?]` のまま）。
- 「一番前の席だけが空いていた」は、「一番」が「空いている」にかかる（`pio mosi pakate`、「いちばん空いている」）。v0.84 でも「一番」の位置は誤っていたが、意味のずれは大きくなった。
- 「店が空いている」は、「混んでいない」と読む。「開いている」の書き間違いかどうかは区別できない。
- 英語の *sacred*・*holy*・*is manual* と、「ラストオーダー」は、この決定に入っていないので、直していない。
- 付き合う・夢を見る・*like*・*leave* も、まだ直していない。
