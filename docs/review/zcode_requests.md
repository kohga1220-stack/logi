# zcode からのお願い: 辞書・文法・検査で判断が要るもの

zcode（2027-01）。`web/translator.js` の規則だけでは直しにくかったもの。辞書・文法・既存の検査は変えていない。

## 辞書に欲しい語

| 語 | 今はどうしているか | 例 |
|---|---|---|
| チップ（心付け）・カウンター（受付） | 規則で「余分なお金」「受付」に言いかえ | Should we leave a tip on the table or pay at the counter? |
| 定期券 | 「毎日乗れる切符」に言いかえ（B） | 定期券を見せてください。 |
| リンク（名詞） | 「ページの住所」に言いかえ（B）。リンクする（動詞）は辞書にある | そこにリンクがある。 |
| 副業 | 「別の仕事」に言いかえ | どんな副業をしていますか。 |
| 角度 | 「向き」に言いかえ | 角度は九十度です。 |
| 神聖な・聖なる（holy・sacred） | 「神のようだ」「神の〜」に言いかえ | Cows are sacred in India. |
| 手動の（manual） | 「手で動く」に言いかえ | The machine is manual. |
| 零下・マイナス（負の数） | 「0度より低い」になって数が落ちる（注意は出る） | 今日は零下五度です。 |
| 身につく・外食・ご了承ください・grades | 未登録のまま | 毎日少しずつでも続ければ、確かな力として身につく。 |
| 駄目・いけない | 規則で「〜てはいけませんか」に言いかえ | ここでタバコを吸うのはだめですか？ |

## 文法で決めてほしいこと

- 比較の差の量: 「今日は昨日より5度低い」の「5度」が落ちる（`pe taima` になったり、消えたり）。歳（`te ila`）と同じ形で、度でも差の量を言えるようにしてほしい。
- 負の数の言い方（零下・マイナス）。

## 既存の期待と点検が合わないもの

- 「I would rather stay home.」: `web/test/translator.test.js`（提案074）は `mi moli wonuto suteona atute usa`（強く望む）を期待している。probe_v078_conversation.md §2 は than がないときも `laiko … moli` に、としている。どちらを正しい訳にするか。
- `web/test/pending.test.js` の14番（未登録語のない英語の文は `{ pending }` があっても訳が変わらない）は、`translator.test.js` の英語の文を全部集める。言いかえで未登録語が消えた文（voicemail など）は pending の語を含むので、訳が同じにならない。pending の語を含む文は外してよいか。
- `onuli pasu`（〜したばかり / just）と `onuli`（だけ）の区別: 「I have just read a book.」`mi onuli pasu loto pupa` と「only」の読みの両方がある。

## 第1周（カフェ・レストラン）から

- 辞書に欲しい語: セット・レジ・クーポン・ラストオーダー・おかわり・ストロー・アレルゲン・営業（営業時間）・予約する（booked・reserved）・カウンター（counter）・medium rare（焼き加減）・substitute（代える）・小切手（checks）・sparkling（炭酸）・以外・〜ことになっている・抜き（卵抜き）・手前・お預かり・周年。
- 「What are you going to order?」は `translator.test.js`（提案043）が `tu putu olo wata ka?`（命じる olo）を期待している。料理を注文する order は 注文 `oleja`（place an order → `puto oleja`）にするほうが正しいと思うが、期待値は変えていない。
- 「I have some Japanese friends.」`mi oto some Sapanu pulena` の `some`（いくつかの）は正しい。a few / いくつかの を表す別の語が要るか。
- 主語のない日本語文（「また来ますね」`aki komo.`）が Logi では命令文に読める。文法で「主語のない文は文脈の主語」と決めるか、日本語からの訳に主語を補うか。
- 電話番号: 「090の1234の5678」がひとつの大きな数になる。番号は区切って読む規則が要る。
- `{ pending }` ありだと「If possible, by the window.」の前半が落ちる（`pending.test.js` の14番が拾う）。仮の語があるときとないときで訳が変わる例。

