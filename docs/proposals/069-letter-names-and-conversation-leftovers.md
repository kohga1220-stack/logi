# 提案 069: 記号つきの名前（A社・Company B）と、会話に残っていた形

状態: **決定済み**。M1ko の「続けて」（2026-12-30。会話に残る25の形を直す案への返事）と「全て一任する」（2026-12-26 まで）により、Claude が選んで実装した（v0.74）。見出し語・既存の語・文法の語は変えていない。

## 1. もとになったもの

- Duet の [会話の言いかえの候補](../review/conversation_rewordings.md) §5「v0.72 で、まだ残っている形」の25形。
- 提案068 §6 の残り（Company B・The printer's out of ink・harder than before・もう一度〜なければならない）。
- Antigravity が第44弾で外した8語（謝罪・憧れ・仲直り・empathy など）の言いかえの依頼（STATUS）。
- Tatoeba の対訳（測定に使う2,000文を除く）で、v0.73 でも1か所だけ残る文を、残り方の多い順に見たもの。

## 2. 決めた言い方

| 内容 | 選択肢 | 選んだもの | 理由 |
|---|---|---|---|
| A社・Company B・Course C | A 文字をそのまま書く / B 音で書く（A → `Ei`）/ C 「その会社」と言いかえる | **A**: `komapa A`、`kusa C` | Logi には b と p の区別がないので、B だと B社と P社が同じになる。C は A と B の区別が消える |
| Aさん・Mr. A | A 文字だけ / B `mana A` | **A**: `pasu mito A.` | 田中さん が `Tanaka` だけなのと同じ |
| 年末・年始・月末・月初 | A `ila enapa`・`ila pekina`・`monata enapa`・`monata pekina` / B 新しい語 | **A** | いまある語で言える。「〜に」は `atute`。前からある「最初に」「映画の終わりに」も、`tote`（〜へ）になっていたのを `atute` に直した |
| 私もそう祈っている（そう + 動詞）| A `li`（それ）/ B `teliu` | **A**: `mi olusi konu pito li.` | 「そう思う」「そう言った」は、前から `li`。1つにそろえた。候補の表の案（`teliu`）とは違う |
| あ、そうなの・へえ、そうなんですか | `ituti` | そのまま | 「そうなんですか」と同じ。ばらつきをなくした |
| 本当にそうですね | `li leai pio kolete` | 候補の表の案（`teliu`）から主語だけ `li` に | 上と同じ理由 |
| そんなことないよ | A `li tipelo`（違います）/ B `teliu no pio tulue` | **A** | 前からの訳にそろえた |
| 今後ともよろしく（お願いします）| `pilisu` | 「よろしくお願いします」と同じ | |
| We are all set | `misu pio lipe` | 準備ができている | |
| 〜ように + 要求・忠告・指示・合図（する）| A 頼む・勧める・命じる・言う と同じ形（`sati` の節）/ B `kasolu` の節 | **A**: `titusa pasu olo mi sati lesuno.` | B だと「〜ように」が「〜のように（as）」と同じ形になる |
| Compared to last year, it is cold | A 比べる形 `moli … tanute` / B そのまま | **A**: `li moli pio kole tanute sese ila.` | 前は「比べろ」という命令になっていた（注意なしの誤り）|

- 記号つきの名前は、種類の名詞（会社・コース・計画・部屋 など）が辞書にあるときだけ。`Plan B`・`Vitamin C`・`Room A` も同じ。
- X線、a B in math（成績）、U.S.A. は対象にしない。

## 3. そのほかに直した形

- 日本語: うーん・ええっ・えー（文の頭では訳さない）、早めに、あとは、〜てなくて（〜ていないので）、〜しがち = `poni`・`opi`、めったにない、〜てばかりいないで、ちょっとしたことで怒る、面と向かって、早寝早起き、バス通勤・電車通勤、〜べきよ、〜ればなあ。
- 英語: Yeah、anyways、about how to、a hassle、manufacture、speaking（電話）、proceed、Based on …, 、as strong as（名詞のあと）、be out at・for、be out of ink、in shape、skip school、dried up、made up、in bloom、stressed、let's go eat。
- 8語の依頼: 謝罪は前から読めた。憧れ・仲直り・empathy・reconciliation・handover・procrastinate・underline は、ある語で読めるようにした（`jilupona`・`lewonona`・`umajona`・`lewonona`・`awewona`・`potuto mene sina`・`tiwo laina unate`）。

どれも、意味が変わってしまう形だけをいつも読みかえ、ほかは**訳せないときだけ**使う（提案067・068 と同じ）。

## 4. 測った結果

「訳せた」は、未登録の語も注意もないこと。**正しさの割合ではない**。

| 文 | v0.73 | v0.74 |
|---|---|---|
| Tatoeba 2,000文（調整に使っていない）日 / 英 | 62.0% / 74.1% | 62.2% / 74.1% |
| Tatoeba 3,000文 日 / 英 | 61.8% / 77.4% | 62.0% / 77.6% |
| Tatoeba 11,919組 日 / 英 | 63.7% / 76.9% | 64.3% / 77.2% |
| 5テーマ850文（語が残らない訳 / 注意も出ない訳）| 516 / 421 | 522 / 427 |

- **伸びは小さい**。調整に使っていない2,000文では、日本語が0.2ポイント、英語は変わらない。上の2段のうち、11,919組と3,000文は調整に見た文なので、甘い数。
- 14,919組で、新しく訳せた文は日本語76・英語49。注意が増えた文は1つ（「私はジョンがすぐに立ち去るように要求した」。訳は `mi pasu tano Sonu sati suni lepo` で、言い方を選んだとおり）。訳が変わった文は日本語14・英語1で、すべて読んだ。
- 会話の25形の試し文60文（Claude が作った）は、注意なしの訳が 15 → 60。**この60文は調整に使ったので、点検には使えない**。直したあとの会話の正しさは、測っていない。
- 検査の表（`tools/grid_check.js`、74型）で語が落ちる文は、v0.73 と同じ。`tools/forms_grid.js` は目安の内。
- 直した形は、テスト（提案069）で固定した。前からあるテストの期待値は変えていない。

## 5. 残っているもの

- Good cooking is all about timing.・The answer is no.・There are more people than before.
- 「みんなは私が来て驚いた」が「みんなが私を…」のように読まれる（`ewa pasu komo mi`。注意は出ない）・「彼は大の読書好きだ」・「彼女はひどい寒がりだ」
- `The flowers are in full bloom.` が `alo inute pule putumona` になる（「今週は」などが付くと正しい）
- 日本語で1か所だけ残る文が2,600ほどある（11,919組のうち。v0.73 の時点）。残る語はばらばらで、同じものは多くても18文。次は、形を1つずつ直すより、文の区切り方を直すほうが効くと思われる（まだ試していない）
