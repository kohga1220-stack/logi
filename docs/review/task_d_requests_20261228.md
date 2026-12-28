# 仕事D: おかしい訳・併記の依頼一覧（2026-12-28）

仕事Bの3テーマ（`sentences_work_and_office.txt` 180文、`sentences_health_and_troubles.txt` 170文、`sentences_travel_and_errands.txt` 170文、計520文）を v0.71（`bef3be4`）の翻訳機にかけて見つけた、**おかしい訳（型ごと）**と**既存語への日本語併記の依頼**をまとめた一覧です。

---

## 1. おかしい訳（型ごとに整理）

### 型1: 英語文で出力が空になる（`unknown` も空で注意が出ない）

| 入力文 | 出力 | 何がおかしいか |
|---|---|---|
| `The kitchen sink is clogged and the water will not drain.` | `（空）` | 出力が空になり、`unknown` も空（注意が出ない）。 |
| `We should prepare an emergency kit in case of an earthquake.` | `（空）` | 同上。`in case of` を含む文で訳が空になる。 |
| `The express train skips several small stations along the way.` | `（空）` | 同上。`along the way` 等を含む文で訳が空になる。 |

### 型2: 英語の重文で前半の節が丸ごと落ちる

| 入力文 | 出力 | 何がおかしいか |
|---|---|---|
| `All the reserved seats were full, so we stood in the aisle.` | `sonu misu pasu tato inute [aisle?].` | `, so` より前の節（All the reserved seats were full）が丸ごと消えている。 |

### 型3: 日本語の「〜い合わせ」系複合名詞・動詞が「〜たせ / 〜わせ」に誤解析される

| 入力文 | 出力 | 何がおかしいか |
|---|---|---|
| 十時から会議室で打ち合わせが始まる。 | `[打たせ?] mutui sutato pulomute ula pa pulu atute kopuka luma.` | 「打ち合わせ」が `[打たせ?]`＋`mutui`（互いに）に誤分割されている。 |
| 遠方の支店とは画面越しに打ち合わせをした。 | `mutui pasu topo [打たせ?] witute [遠方?] [支店?] tote [越し?] lukila.` | 同上（「打ち合わせ」→ `[打たせ?]`）。 |
| 問い合わせ番号を伝えて、配達の状況を調べてもらった。 | `mutui pasu koneko numa [問わせ?], e pasu okuso telipona miwua pote mi.` | 「問い合わせ」が `[問わせ?]`＋`mutui` に誤分割されている。 |

### 型4: 日本語の二字漢字・慣用表現が部分一致で別の語に誤変換される

| 入力文 | 出力 | 何がおかしいか |
|---|---|---|
| 季節の変わり目に体調を崩しやすい。 | `pio ise temopona nonuta tote aia.` | 「変わり目」の「目」が `aia`（人間の目）に誤訳され、「季節の変わり目」が消えている。 |
| 契約書の内容を隅々まで目を通した。 | `pasu piluko aia tote [隅々?].` | 慣用句「目を通す」が `piluko aia`（目を通す・貫く）の直訳になっている。 |
| 判子をもらうために、課長の席へ足を運んだ。 | `pasu kalo teta tote pusa seta pote lesona [判子?].` | 慣用句「足を運ぶ」が `kalo teta`（足を運ぶ・運搬する）の直訳になっている。 |
| 花粉症の時期になると、目がかゆくなる。 | `wenute li pekomo [期?] [花粉症?] [とき?], aia pekomo ite.` | 「時期」が `[とき?]` と `[期?]` に誤分割されている（他2文でも「時期」→`[期?]`）。 |
| 異常が見つからなかったので、ひとまず安心した。 | `pio amune, patu pikosu somena pasu no paino, pusi pasu pilo lelita witute [ひ?].` | 「ひとまず」が `pusi`（まず）＋`[ひ?]` に割れ、「異常が見つからなかった」が「異常だ、しかし…」に意味が変わっている。 |
| 急行電車は途中の駅を通過する。 | `sukene [行電車?] mituwi topo sutea [通過?].` | 「急行電車」の「急」だけが `sukene`（急な）に取られ `[行電車?]` が残る。 |
| 食べすぎたせいか、胃の調子が悪い。 | `sukoma katewa pio male.` | 前半の理由節「食べすぎたせいか」が丸ごと落ちている（注意なし）。 |

### 型5: 複合動詞・補助動詞（「〜直す」「〜切る」「〜抜く」「〜込む」「〜出す」等）が分断されて切れ端が残る

| 入力文 | 出力 | 何がおかしいか |
|---|---|---|
| 古いデータを消して、最新の情報に書き換えた。 | `pasu elalo ole tewa, e pasu ekuto [書き?] tote mosi nue inopa.` | 「書き換える」が `[書き?]`＋`ekuto` に分断。 |
| グラフを差し替えて、見やすい表に作り直した。 | `pasu lepelo kipapa tote sujupa ta li pio ise siona [差し替えて?] [作り?].` | 「作り直す」が `[作り?]`＋`lepelo`（直す）に分断。 |
| 約束を破るわけにはいかないので、最後までやり抜く。 | `pikosu kani no puleko pulomisa, ekino [やり?] tote enapa.` | 「やり抜く」が `[やり?]`＋`ekino`（抜く）に分断。 |
| 問題が片付いて、ようやく一息ついた。 | `pulopa [片?] [付いて?] [ようやく一?] puwima [ついた?].` | 「片付く」が `[片?][付いて?]`、「一息つく」が `[ようやく一?] puwima [ついた?]` に分断。 |
| 会議のあとに議事録をまとめて全員へ配った。 | `pasu tisuto [議事録?] aputi kopuka tote ewa [ま?] e [めて?].` | 「まとめて」が「と」で切れて `[ま?] e [めて?]` になる（他3文でも同様）。 |
| 急な夕立に遭って、ずぶ濡れになってしまった。 | `[遭?] pekomo [ずぶ濡れ?] tote sukene tojopa.` | 「〜てしまった」の切れ端や「〜てしまう」が `[し?]` として残る例が複数ある（例: 締め出されてしまった → `[し?]`、折れてしまった → `[し?]`）。 |

### 型6: 接続・助詞の切れ端（「〜ので」「〜前に」「〜せずに」等）

| 入力文 | 出力 | 何がおかしいか |
|---|---|---|
| 体調がすぐれないので、今日は早退したい。 | `nonuta [れない?] [ので?] tuteia [い?] ta li ewi pasu letulo.` | 「〜ないので」の `ので` が未登録語として残る（計6文で発生）。 |
| 欠勤するときは、始業前に必ず連絡する。 | `wenute topo [欠勤?], seluti monumo [始業?] [前に?].` | 名詞＋「前に」（始業前に・提出前に・しまう前に等）の `前に` が未登録語として残る（計5文で発生）。 |
| 言い訳をせず、自分の過ちを素直に認めた。 | `opemi pasu awumo selu misupa [せず?].` | 「〜せず」の `せず` が未登録語として残る（計3文で発生）。 |

---

## 2. 既存語への日本語併記（または言いかえ）の依頼

第43弾の事前精査で、**同じ意味の語がすでに `dictionary/final.csv` にある**と確認したため新規追加を見送った語です。全件 `dictionary/final.csv` および `dictionary/glossary_en.csv` で実査済みです。

### 2.1 漢字表記のみで日常のかな表記が引けない既存語（最優先）

| 既存語（Logi） | 品詞 | 現在の英語（`final.csv` / `glossary_en.csv`） | 現在の日本語（`final.csv`） | 併記してほしい日本語 |
|---|---|---|---|---|
| `meluta` | noun | `mold` (`mold\|mildew`) | 黴 | カビ |
| `sukeja` | noun | `screw` (`screw\|bolt`) | 螺子 | ねじ |
| `wujena` | noun | `stain` (`stain`) | 汚れ/染み | しみ |
| `kakusa` | noun | `gargle` (`gargle\|gargling`) | 嗽 | うがい |
| `ojuse` | adj | `hoarse` (`hoarse`) | 嗄れた | かすれた |

### 2.2 既存語と同義の漢字語・日常語（仕事Bで頻出したもの）

| 既存語（Logi） | 品詞 | 現在の英語（`final.csv` / `glossary_en.csv`） | 現在の日本語（`final.csv`） | 併記（または言いかえ）してほしい日本語 |
|---|---|---|---|---|
| `pinali` | adv | `finally` (`finally`) | ついに/とうとう/やっと/結局 | ようやく |
| `elune` | adj | `elderly` (`elderly`) | 年配の | 高齢の |
| `susume` | adj | `suspicious` (`suspicious\|dubious\|fishy`) | 怪しい | 不審な |
| `lokale` | adj | `local` (`local`) | 地元の | 現地の |
| `tutane` | adj | `tranquil` (`tranquil\|idyllic\|peaceful`) | 長閑な/のどかな/平和な | 穏やかな |
| `mumena` | noun | `currency` (`currency`) | 貨幣 | 通貨 |
| `pumuka` | noun | `foundation` (`foundation`) | 基礎 | 土台 |
| `kotesa` | noun | `correction` (`correction\|revision`) | 訂正 | 修正 |
| `letoma` | noun | `recovery` (`recovery\|recuperation`) | 回復 | 復旧 |
| `satana` | noun | `standard` (`standard\|norm\|criterion`) | 標準 | 基準 |
| `kosa` | noun | `kosa` (`cost\|expense`) | 費用 | 出費 |
| `kesuta` | noun | `kesta` (`customer\|guest\|visitor\|client`) | 客 | 取引先 |
| `tuna` | noun | `duty` (`duty`) | 義務/務め | 業務 |
| `ejana` | noun | `errand` (`errand`) | 用事 | 用件 |
| `puseja` | noun | `preservation` (`preservation\|conservation\|storage`) | 保存 | 保管 |
| `lula` | noun | `rula` (`rule\|regulation`) | ルール/規則 | 決まり |
| `selowa` | noun | `chairperson` (`chairperson\|chairman`) | 議長/会長 | 司会 |
| `mapusa` | noun | `manuscript` (`manuscript\|draft`) | 原稿 | 下書き |
| `atijo` | verb | `adapt` (`adapt`) | 慣れる | なじむ |
| `paniko` | verb | `panic` (`panic`) | 慌てる | 焦る |
| `sotupo` | verb | `strengthen` (`strengthen\|intensify\|reinforce`) | 強める/強まる | 強化する |
| `oteno` | verb | `overcome` (`overcome`) | 乗り越える | 乗り切る |
| `ukewo` | verb | `accept` (`accept`) | 受け入れる | 受理する |
| `letulo` | verb | `return` (`return`) | 戻る/帰る/返す/返る | 返却する |
| `ekeko` | verb | `extend` (`extend`) | 延ばす/伸ばす | 延長する |
| `tito` | verb | `tidy` (`tidy\|organize`) | 片付ける | 整える |
