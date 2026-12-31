# v0.78・v0.79 の新しい言い方の点検（作った文）

v0.78 の下書き（提案073、95368e7）で新しく入った言い方と、仕事・旅行・病院・学校の会話を、直した本人でない担当（Duet）が、別に作った短い文で確かめた記録です。会話の対訳の文と同じ文はない。

## 1. まとめ

- **決めた言い方は、別の文でも効いている**。`We decided that we would wait.`・`I heard that you would leave.`・`They agreed that the plan was good.`・「会社を辞めるつもりだと話した」は、v0.77 では外れ、v0.78 で正しくなった。
- [v0.77 の言いかえで渡した16の語](rewordings_v077_to_fix.md)は、「逆転する」（`topo … tasa` のまま）のほかは、正しい訳か、注意の出る形になった。[最後の測定](translation_check_final_1231.md)の667文を v0.77 と v0.78 でくらべると、訳が変わったのは10文だけで、新しく意味の変わったものはない。「ポイント」が `[ポイント?]` に戻り、正しかった2文に注意が出るようになった。
- **注意なしで意味が違う形が5つ見つかった**（§2）。どれも v0.77 でも同じで、v0.78 で悪くなったものではない。

## 2. 注意なしで意味が違うもの

| 形 | 例 | v0.78 | 何が起きるか | 直し方の案 |
|---|---|---|---|---|
| 温度・角度の「度」 | 体温は三十九度です。 | `pota temupa oto te pulu ja taima.` | 「39回」になる。「熱が三十八度あります」「今日の気温は三十度だ」も同じ | 温度・気温・体温・熱・角度が前にあるときは、数だけを言う（回数の `taima` を付けない） |
| 昔の習慣の would | When I was young, I would swim every day. | `wenute mi wutu pio jowe, mi wutu suwimo epule teia.` | 「もし若かったら、泳ぐだろうに」になる。when の節の was まで `wutu` になる | if・wish がなく、when + 過去の節と一緒なら、`pasu` で読む |
| would rather | I would rather stay home. | `mi lateli wutu suteo atute usa.` | rather が「かなり」になる。`would rather A than B` は正しい | than がないときも、同じ `laiko … moli` で読む |
| leave a message | Please leave a message. | `pilisu, kipo mesaka!` | 「伝言を取っておいて」になる | 残す `lipipo` |
| be off + next week | I will be off next week. | `mi putu alo otate nete wika.` | 「来週から離れている」になる。`He is off today.` は正しい | today と同じに、next week・tomorrow でも「働かない」と読む |

ほかに `She is on another line.`（別の電話に出ている）が `onute otese laina`（別の線の上）になる。`The line is busy.` も `laina pio wuje`。

## 3. 注意は出るが、よく使うもの

| 形 | 例 | v0.78 |
|---|---|---|
| 〜た（なかった）と認めた | 彼は知らなかったと認めた。 | `li pasu awumo.` と、中の文がまるごと落ちる。言った・約束した は正しいので、認める を同じ形に入れる |
| 定時に | 定時に帰りたい。 | `wonuto letulona [定?] tote [とき?].` 決まった時間 |
| 〜れそうですか | 定時に帰れそうですか。 | `[帰れ?] [そうです?]` |

## 4. 前の版より悪くなった形（v0.78・v0.79）

最後の測定の組（T と B、4,789文）を v0.77 と v0.79 の下書き（a785447）で訳すと、違ったのは24文。よくなったものが多いが、次の2つは悪くなっていた。例文は、別に作ったもの。

| 形 | 例 | 前 | いま | どこから |
|---|---|---|---|---|
| **I'm sorry I'm late** | I'm sorry I'm late. | `mi pio moke, pikosu mi pio jame.` | `mi pio mi [am?] [sorry?]. mi pio jame.` | v0.78（main に入っている）。会話でよく使う。`I'm sorry I forgot.` や `I'm glad I'm here.` は正しいので、late だけの規則に当たっている |
| the day when + 人称代名詞 | I remember the day when she got the letter. | `mi upo teia, wenute li pasu leso sita.` | `mi upo teia [got?] teliu li sita.` | v0.79。`Monday is the day when I clean my room.` も `[that?] [i?] [clean?]` になる。`when he died`・`when we met` は正しく、前よりよい |

## 5. 気をつけること

- §2・§3 の88文は、私が思いついた文なので、割合を会話全体の正しさとは読まない。
- 判定は Duet 1人。
