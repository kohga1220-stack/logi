# 会話の言い方の言いかえ（候補）

2026-12-29、Claude Duet。翻訳機の担当（Claude Code）へ渡す候補。**翻訳機・辞書・文法は変えていない**。語も足さない。

[点検 第6回](translation_check_round6.md) §3 で、会話の日本語は4文に3文で語が残ると分かった。そこで、会話によく出て訳に残る言い方を、**いま辞書にある語だけで**言いかえ、v0.71 でどれだけ効くかを数えた。

## 1. 効き目

会話の対訳（BSD の学習用。点検に使う文と、これから使う文は除いた）の全部で、入力の文字を表のとおりに置きかえてから v0.71 に渡した。

| | 文 | 語が残らず、空でもない訳 | 注意も出ない訳 |
|---|---|---|---|
| 日本語 | 7,962 | 2,006 → 2,216（+210）| 1,518 → 1,656（+138）|
| 英語 | 7,567 | 2,665 → 2,876（+211）| 2,378 → 2,581（+203）|

- **増えた訳が、みな正しいわけではない**。新しく注意が出なくなった訳を、日本語94・英語90 ざっと読むと、意味の違うものが日本語22（23%）、英語14（16%）あった。会話で注意の出ない訳は、もとから22%が意味違い（第6回 §2.3）なので、割合は変わらず、数は増える。入れたら、下の §4 の形もあわせて直すか、注意を出してほしい。
- 言いかえ1つずつの効き目は小さい。1文に残る語が2つ以上あることが多く、まとめて入れたときに効く。
- 数えたのは「語が残るか」だけ。正しさは、入った版を新しい文で測る。

## 2. 日本語

「出る文」は、その形が入る文の数。「単独で」は、その1つだけで語が残らなくなった文の数。長い形を先に当てる。漢字が続くとき（例: 開発部、売上高）は、別に確かめがいる。

| 形 | 言いかえ | 出る文 | 単独で |
|---|---|---|---|
| じゃ、 | では、 | 47 | 24 |
| ご用件 | 用事 | 15 | 10 |
| 開発 | 作り出すこと | 56 | 9 |
| プレゼン | 発表 | 46 | 7 |
| 顧客 | 客 | 62 | 6 |
| 企業 | 会社 | 59 | 6 |
| クライアント | 客 | 27 | 6 |
| 有難う | ありがとう | 15 | 6 |
| 御社 | あなたの会社 | 75 | 5 |
| 弊社 | 私たちの会社 | 74 | 5 |
| 致し | いたし | 26 | 5 |
| 打ち合わせ | 会議 | 24 | 5 |
| 頂け | いただけ | 26 | 4 |
| オーダー | 注文 | 9 | 4 |
| 議題 | 会議の話題 | 9 | 4 |
| 担当 | 責任がある人 | 65 | 3 |
| 当社 | 私たちの会社 | 47 | 3 |
| チェック | 確認 | 35 | 3 |
| スケジュール | 予定 | 32 | 3 |
| 業者 | 会社 | 28 | 3 |
| 結構 | かなり | 28 | 3 |
| 先方 | 相手 | 20 | 3 |
| 全然 | 全く | 20 | 3 |
| 少々 | 少し | 18 | 3 |
| 消費者 | 買う人 | 17 | 3 |
| 経営陣 | 経営者たち | 10 | 3 |
| 商品開発 | 商品を作ること | 6 | 3 |
| 業務 | 仕事 | 28 | 2 |
| 売り上げ | 売れた金額 | 26 | 2 |
| 頂い | いただい | 20 | 2 |
| 担当者 | 責任がある人 | 19 | 2 |
| サポート | 支援 | 19 | 2 |
| でございます | です | 14 | 2 |
| トレーニング | 訓練 | 12 | 2 |
| 本社 | 主な会社 | 11 | 2 |
| リクエスト | 頼まれた事 | 10 | 2 |
| フォロー | 支援 | 9 | 2 |
| サンプル | 見本 | 9 | 2 |
| 都内 | 東京 | 5 | 2 |
| なるほどね | なるほど | 3 | 2 |
| お待たせいたしました | 待たせてごめんなさい | 2 | 2 |
| 研修 | 訓練 | 82 | 1 |
| 見積 | 費用の予想 | 34 | 1 |
| 頂き | いただき | 23 | 1 |
| スタート | 始まり | 21 | 1 |
| 対応し | 処理し | 19 | 1 |
| コスト | 費用 | 17 | 1 |
| 社内で | 会社で | 15 | 1 |
| スキル | 技術 | 14 | 1 |
| 宣伝 | 広告 | 14 | 1 |
| 見積もり | 費用の予想 | 13 | 1 |
| 新入社員 | 新しい社員 | 12 | 1 |
| スペース | 場所 | 12 | 1 |
| 設定し | 決め | 12 | 1 |
| 事前に | 先に | 11 | 1 |
| セールス | 販売 | 10 | 1 |
| ポジション | 地位 | 10 | 1 |
| 幹事 | 世話をする人 | 7 | 1 |
| 給与 | 給料 | 7 | 1 |
| 担当して | 責任を持って | 7 | 1 |
| 参加者 | 参加する人 | 6 | 1 |
| プレゼンテーション | 発表 | 6 | 1 |
| 在庫 | 残っている品物 | 6 | 1 |
| 入社した | 会社に入った | 6 | 1 |
| スムーズに | うまく | 5 | 1 |
| 更新し | 新しくし | 5 | 1 |
| 手間 | 面倒 | 5 | 1 |
| 手配し | 準備し | 4 | 1 |
| そうだったんですね | そうですか | 2 | 1 |
| お待たせしました | 待たせてごめんなさい | 1 | 1 |
| 申し訳ありませんでした | ごめんなさい | 1 | 1 |
| 売上 | 売れた金額 | 40 | 0 |
| マーケティング | 商品の宣伝 | 30 | 0 |
| 案件 | 仕事 | 27 | 0 |
| じゃあ、 | では、 | 25 | 0 |
| 当日 | その日 | 18 | 0 |
| ご存知 | 知っている | 15 | 0 |
| 当初 | 最初 | 14 | 0 |
| 通常 | 普通は | 14 | 0 |
| 非常に | とても | 14 | 0 |
| 責任者 | 責任がある人 | 11 | 0 |
| 経費 | 費用 | 11 | 0 |
| ユーザー | 使う人 | 11 | 0 |
| エリア | 地域 | 10 | 0 |
| ソフトウェア | プログラム | 10 | 0 |
| 今期 | この期間 | 10 | 0 |
| 役員 | 会社の上の人 | 10 | 0 |
| 要望 | 頼まれた事 | 10 | 0 |
| 客先 | 客 | 8 | 0 |
| メーカー | 作る会社 | 8 | 0 |
| 来期 | 次の期間 | 8 | 0 |
| 導入し | 使い始め | 8 | 0 |
| 進捗 | 進み具合 | 8 | 0 |
| 国内 | この国 | 8 | 0 |
| 申請書 | 申込書 | 8 | 0 |
| 入力し | 書き | 8 | 0 |
| 記載されて | 書かれて | 7 | 0 |
| 新商品 | 新しい商品 | 7 | 0 |
| 展示会 | 展覧会 | 7 | 0 |
| 社内の | 会社の | 7 | 0 |
| 今日中に | 今日 | 7 | 0 |
| 他社 | 他の会社 | 6 | 0 |
| 取引先 | 商売の相手 | 6 | 0 |
| 本件 | この件 | 6 | 0 |
| 従来 | 今まで | 6 | 0 |
| 現地 | その場所 | 6 | 0 |
| そうなんですね | そうですか | 6 | 0 |
| 申請し | 申し込み | 6 | 0 |
| 頂く | いただく | 6 | 0 |
| 対応で | 処理で | 5 | 0 |
| 今週中に | 今週 | 4 | 0 |
| 申し訳ございませんでした | ごめんなさい | 4 | 0 |
| キャンセルし | 取り消し | 4 | 0 |
| 開発し | 作り出し | 3 | 0 |
| 添付し | 付け | 3 | 0 |
| 確定し | 決め | 3 | 0 |
| 国内の | この国の | 3 | 0 |
| 出荷し | 送り | 3 | 0 |
| すみませんでした | ごめんなさい | 2 | 0 |

外した候補: 支社・役員・申請・キャンセル・効率・遅延・〜の中（社内・国内）は、言いかえた先の語（支部・幹部・申し込み・取り消し・能率・遅れ・中）も訳に残る。概要 → 要約 は `luwi`（およそ）になる。年末 → 年の終わり は「年が終わった」になる。

## 3. 英語

| 形 | 言いかえ | 出る文 | 単独で |
|---|---|---|---|
| Company A | the company | 125 | 34 |
| ’ | ' | 119 | 34 |
| -san | (消す) | 94 | 14 |
| presentation | speech | 42 | 13 |
| shipment | delivery | 26 | 12 |
| Company B | the company | 43 | 10 |
| you guys | you | 37 | 8 |
| , thank you | . Thank you | 37 | 7 |
| Oh, | (消す) | 114 | 6 |
| invoice | bill | 30 | 6 |
| a little bit | a little | 11 | 6 |
| in regards to | about | 36 | 5 |
| approval | permission | 20 | 5 |
| take a look | look at it | 19 | 5 |
| as always | as usual | 12 | 5 |
| venue | place | 20 | 4 |
| feedback | opinions | 11 | 4 |
| additional | more | 22 | 3 |
| What if | What happens if | 9 | 3 |
| in charge of | responsible for | 20 | 2 |
| shareholders | owners | 18 | 2 |
| regarding | about | 13 | 2 |
| attendees | guests | 7 | 2 |
| supervisor | boss | 6 | 2 |
| as well as | and | 9 | 1 |
| regarding the | about the | 6 | 1 |
| pick up | take | 6 | 1 |
| In regards to | About | 5 | 1 |
| that sounds good | it sounds good | 2 | 1 |
| sign up | apply | 2 | 1 |
| “ | " | 9 | 0 |
| ” | " | 9 | 0 |
| take a look at | look at | 9 | 0 |

- Company A の行は、数えるための仮の置きかえ。本当は `komapa A` のように、名前として残すのがよい。A と B の区別が消えるため。
- -san は、消して名前だけにする。

## 4. 言いかえで語が残らなくなると、表に出てくる誤り

例文は、別に作ったもの。訳は v0.71。

| 形 | 例 | v0.71 | 何が起きたか |
|---|---|---|---|
| 伺う（聞く） | 先生に理由を伺いました。 | `pasu wiso lisa tote titusa.` | 「訪ねる」に読む。「〜を伺う」は `asuko`・`oo` |
| 敬語の〜れる・られる | なぜこの学校を選ばれたのですか。 | `somena waia pasu tuso iliu sukula ka?` | 「誰かが選んだ」になる |
| 先に（前もって） | 出発の時間を先に知らせてください。 | `pilisu, iniko tepopa taima tote pekina!` | 「先頭へ」になる。事前に → 先に を入れるなら、あわせて直す |
| just + 過去 | I just got a letter from my aunt. | `mi onuli pasu leso sita pulomute mi onupa.` | 「〜だけ」になる。「たった今」 |
| You might want to | You might want to bring an umbrella. | `tu mei wonuto pulinona umuta.` | すすめる意味が落ちる（近い） |
| up（動詞） | We need to up the price. | `misu upi nijo pelika.` | 「上げる」が落ちる |

## 5. v0.72 で、まだ残っている形

v0.72 で同じ会話の対訳（日本語 7,962文・英語 7,567文）を数え直した。注意も出ない訳は、日本語 1,518 → 1,940、英語 2,378 → 2,699。語が1つだけ残る文が、日本語 2,295・英語 1,415 あり、あと1つ直せば訳せる見込みの文は多い。その「残る1つ」に多い形を並べる。

「文」は、その形の切れ端や語だけが残る文の数（目安）。例文は、別に作ったもの。訳は v0.72。

| 形 | 文 | 例 | v0.72 | 直し方の案 |
|---|---|---|---|---|
| A社・B社・E社 | 47 | A社の田中です。 | `pio [A社?] Tanaka.` | 名前として `komapa A` のように残す。Company A も同じ |
| そうです（本当に・確かに が前） | 14 | 本当にそうですね。 | `[そうです?].` | 「そうですね。」は正しい。`teliu leai pio kolete` |
| そうなの・そうなんだ（あ、が前） | 11 | あ、そうだったの？ | `[った?] ka?` | `ituti` |
| そう + ほかの動詞 | 39 | 私もそう祈っている。 | `mi olusi konu pito [そう?].` | `teliu` を目的語にする |
| こんな・そんな + ことない | 20 | こんなことないですよ。 | `pio [ない?].` | `teliu no pio tulue` |
| 早めに | 18 | 早めに寝ます。 | `ewi neo atute [し?].` | 「し」が残る。早く |
| あとは | 21 | あとは、パンを買うだけだ。 | `onuli puo pana witute [あ?].` | 「あ」が残る。残りは・そして |
| 〜てなくて | - | 仕事が終わってなくて、行けない。 | `soja pino, e kani no iko [なくて?].` | 否定が落ち「終わって」になる。〜ていないので |
| 年末・年始・月末 | 5 | 年末は忙しい。 | `[年末?] pio wuje.` | 年の終わり |
| 今後ともよろしく | 13 | 今後ともよろしく。 | `tata [よろしく?].` | `pilisu` |
| うーん・ええっ・えー（文の頭） | 14 | ええっ、もう帰るの？ | `[ええっ?] naui letulo ka?` | 消して訳す |
| Company B・course B | 42 | My father works at Company B. | `mi pama woko [b?] atute komapa.` | 名前として残す |
| yeah だけ・Yeah + 文 | 13 | Yeah we know the way. | `[yeah?] misu mo weia.` | 「Yeah, …」は正しい |
| about / on + how to | 10 | We talked about how to save money. | `misu pasu toko [how?] pote akamona mopa.` | 「how to」が主語・目的語のときは正しい |
| hassle | 7 | It's a hassle to cook every day. | `li pio [hassle?] tote kuka epule teia.` | 面倒 `mulupa` |
| all set | 8 | The table is all set. | `tepa pio epule [set?].` | `pupepe` か、準備ができた |
| manufacturing・manufacture | 8 | He is manufacturing chairs. | `li konu [manufacturing?] mene sila.` | `meko` |
| speaking（電話） | 7 | Is this Ken speaking? | `iliu pio Kenu [speaking?] ka?` | speaking を消す |
| impressive | 4 | The view was impressive. | `pawa pasu pio [impressive?].` | すばらしい `kulipe` |
| proceed | 5 | Let's proceed to the next question. | `misu pasu [proceed?] tote nete kuwea!` | `iko` |
| anyways | 5 | Anyways, let's go. | `[anyways?], misu iko!` | anyway |
| Based on 〜, | 4 | Based on this map, the school is near. | `sukula pio [near?].` | 前半が落ちる。文末の near も残る |
| (just) as well as・as strong as（名詞のあと） | - | We need someone as strong as you. | `misu nijo seme tulone tote tu tote somena.`**（注意なし）** | 「強いことを、誰かへ必要とする」になる |
| compared to | 4 | Compared to last year, it is cold. | `pasu kumo tote sese ila, li pio kole!`**（注意なし）** | 命令になる。`tanute` |
| out（出かけている） | 18 | Tom was out at a meeting. | `Tomu pasu pio [out?] atute mitina.` | 「He is out right now.」は正しい |


## 出典

- Rikters, M., Ri, R., Li, T., & Nakazawa, T. (2019). Designing the Business Conversation Corpus. *Proceedings of the 6th Workshop on Asian Translation*. https://www.aclweb.org/anthology/D19-5204.pdf （再配布: https://huggingface.co/datasets/ryo0634/bsd_ja_en 、CC BY-NC-SA 4.0。この文書には、文を写していない）
