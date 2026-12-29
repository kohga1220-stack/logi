# 5テーマの未登録語の言いかえ（候補）

2026-12-30、Antigravity。翻訳機の担当（Claude Code）へ渡す候補。**翻訳機・辞書・文法は変えていない**。語も足さない。

仕事Bの5テーマ（計850文: `sentences_work_and_office.txt`・`sentences_health_and_troubles.txt`・`sentences_travel_and_errands.txt`・`sentences_school_and_study.txt`・`sentences_relationships_and_feelings.txt`）で v0.72 に残る未登録語のうち、**いま辞書にある語だけで**言いかえても意味が変わらない候補を集めた。[会話の言い方の言いかえ](conversation_rewordings.md) にある形とは重ねていない（重複 0 件を確認済み）。第44弾（#215）の追加候補とも重ねていない。

## 1. 効き目

5テーマの850文（日本語 750文・英語 100文）で、入力の文字を下の表のとおりに置きかえてから v0.72（`main` `ed91394`）に渡した。

| | 文 | 語が残らず、空でもない訳 | 注意も出ない訳 |
|---|---|---|---|
| 日本語 | 750 | 387 → 418（+31） | 301 → 320（+19） |
| 英語 | 100 | 73 → 77（+4） | 56 → 59（+3） |

- すべて v0.72 の実測値。
- 長い形を先に当てる。

## 2. 日本語（46件）

| 形 | 言いかえ | 例文 | 言いかえた文の実際の訳（v0.72） | 意味が変わらないかの判断 |
|---|---|---|---|---|
| 判子 | 印 | 書類に判子を押した。 | `pasu puso maluka tote tokema.` | 変わらない。`maluka`（印）で書類に押す意味がそのまま伝わる。 |
| 印鑑 | 印 | 契約に印鑑が必要だ。 | `maluka pio nese tote kula.` | 変わらない。`maluka`（印）で必要なものの意味が保たれる。 |
| 条件 | 決まり | 条件が合わず、その人は断った。 | `pikosu lula no pimo, teliu mana pasu lepuso.` | 変わらない。`lula`（ルール・決まり）が合わない意味になる。 |
| 遅れ | 遅れること | 遅れを取り戻すために急いだ。 | `aki pasu ulo pote ojopona telona.` | 変わらない。`telona`（遅れること）を取り戻す意味になる。 |
| 東口 | 東の出口 | 改札を出て、東口へ向かった。 | `pasu lepo sutea kana, e pasu imo tote isuwa elusa.` | 変わらない。`isuwa elusa`（東の出口）で方向と出口が保たれる。 |
| 乗車券 | 切符 | 駅で乗車券を買った。 | `pasu puo tikata atute sutea.` | 変わらない。`tikata`（切符）で同義。 |
| 指定席 | 予約した席 | 指定席はいっぱいだった。 | `seta ta li pasu topo losela pasu pio pule.` | 変わらない。予約した席がいっぱいだった意味が保たれる。 |
| 発車 | 出発 | 発車の合図が鳴って、ドアが閉まった。 | `tepopa situna pasu lijo, e tola pasu kuloso.` | 変わらない。`tepopa`（出発）の合図で意味が保たれる。 |
| 搭乗口 | 乗る場所 | 搭乗口が変わったという放送が流れた。 | `punoka ta pupaka ta li laio pasu taso pasu puwo.` | 変わらない。乗る場所が変わった放送として意味が通る。 |
| 船旅 | 船の旅 | 長い船旅のあと、港に着いた。 | `pasu alimo aputi lote sipa tupipa tote pomuta.` | 変わらない。`sipa tupipa`（船の旅行）で意味が保たれる。 |
| 休憩所 | 休む場所 | 途中の休憩所で車を止めた。 | `pasu alujo kala atute pupaka ta li mituwi lesuno.` | 変わらない。途中で休む場所として意味が通る。 |
| 路地 | 細い道 | 地図を見て、路地を曲がった。 | `pasu sio mapa, e pasu tuluno sulane loka.` | 変わらない。`sulane loka`（細い道）で意味が保たれる。 |
| 坂道 | 傾いた道 | 坂道を自転車で上った。 | `pasu isewo loka ta li pasu lino atute pisika.` | 変わらない。傾いた道を自転車で上る意味になる。 |
| 宿泊 | 泊まること | ホテルで宿泊の予約をした。 | `pasu topo losela lotukona atute ota.` | 変わらない。`lotukona`（泊まること）の予約で意味が保たれる。 |
| 土産物屋 | お土産の店 | 土産物屋で家族への贈り物を買った。 | `pasu puo kiputa tote pamipa atute sunena sopa.` | 変わらない。`sunena sopa`（お土産の店）で同義。 |
| 名店 | 有名な店 | 古い町で隠れた名店を見つけた。 | `pasu paino pamuse sopa ta li pasu lulumo atute ole tona.` | 変わらない。`pamuse sopa`（有名な店）で意味が保たれる。 |
| 旅先 | 旅の場所 | 旅先で出会った人と話した。 | `pasu toko witute mana ta li pasu mito atute tupipa pupaka.` | 変わらない。`tupipa pupaka`（旅行の場所）で意味が保たれる。 |
| 新幹線 | 速い電車 | 帰りの新幹線の中で、旅を思い出した。 | `pasu lekalo tupipa inute pasute tulena ta li letulo.` | 変わらない。`pasute tulena`（速い電車）で意味が伝わる。 |
| 商店街 | 店が並ぶ通り | 近所の商店街は夕方になると人が多い。 | `wenute sutala ta nepola sopa kuo atute ta pekomo ipa, mana pio mene.` | 変わらない。店が並ぶ通りとして意味が保たれる。 |
| 特売日 | 安い日 | 特売日なので、野菜や果物がいつもより安い。 | `pikosu pio site teia, weja e puluta pio moli site tanute nome taima.` | 変わらない。`site teia`（安い日）で意味が通る。 |
| 売り切れ | 全部売れたこと | 売り切れになる前に、パンを買いに行った。 | `pipolu somena epuli pasu selo, pasu iko pote puona pana.` | 変わらない。すべて売れる前に買いに行く意味が保たれる。 |
| 不良品 | 壊れた品物 | 不良品だったので、店に返した。 | `pikosu pasu pio kutusa ta li pasu sanelo, pasu letulo tote sopa.` | 変わらない。壊れた品物なので店に返す意味が保たれる。 |
| 通販 | インターネットの買い物 | 通販で注文した荷物が早く届いた。 | `lukapa ta li pasu topo oleja atute netuwa sopina ewi pasu liwo.` | 変わらない。`netuwa sopina`（ネットワークの買い物）で意味が通る。 |
| 一言 | 短い言葉 | 先生の一言が、学ぶ気持ちを高めた。 | `pasu leto pilipa ta titusa solume wota liluno ta.` | 変わらない。`solume wota`（短い言葉）で意味が保たれる。 |
| 勉強法 | 勉強の方法 | 自分に合った勉強法を見つけた。 | `pasu paino meta sutukona ta li pasu pimo tote selu.` | 変わらない。`meta sutukona`（勉強の方法）で同義。 |
| 勉強会 | 一緒に勉強する会 | 友達と勉強会を開いた。 | `pasu apelo mitina ta tuki sutuko ta witute pulena.` | 変わらない。一緒に勉強する会を開く意味が保たれる。 |
| ケアレスミス | うっかりした間違い | ケアレスミスで点を落として悔しい。 | `tulopo pina atute misupa ta li kalali pasu topo, e pio pupuse.` | 変わらない。うっかりした間違いで点を落とす意味が保たれる。 |
| 志望校 | 行きたい学校 | 志望校に入るために毎日勉強する。 | `sutuko pote enatona sukula ta wonuto ikona atute ta epule teia.` | 変わらない。行きたい学校に入るための意味が保たれる。 |
| 年号 | 年の数字 | 歴史の年号を覚えておく。 | `upo isoa ila pikula.` | 変わらない。`isoa ila pikula`（歴史の年の数字）で意味が通る。 |
| 見え方 | 見える形 | 少し休めば、きっと見え方が変わる。 | `ipu sumoli lesuno, sawa ta kani seluti sio ta taso.` | 変わらない。見える形が変わる意味が保たれる。 |
| 背伸び | 体を伸ばすこと | 疲れたら、一度立って背伸びをする。 | `ipu pio tilete, tato pa taima, e topo ekekona pota.` | 変わらない。`ekekona pota`（体を伸ばすこと）で同義。 |
| 近況 | 最近の様子 | 離れて暮らす両親に、ときどき近況を知らせる。 | `somi leseni iniko ajiwa tote papena ta li oi tuwelo.` | 変わらない。最近の様子を知らせる意味が保たれる。 |
| 共通の | 同じ | 共通の趣味が見つかって、話が弾んだ。 | `somena pasu paino seme opa, e taluka pasu lepano.` | 変わらない。同じ趣味が見つかる意味が保たれる。 |
| 好み | 好きなもの | 贈り物を選ぶときは、相手の好みを考える。 | `wenute tuso kiputa, kanao owopa suke sina.` | 変わらない。`suke sina`（好きなもの）で意味が保たれる。 |
| 良好だ | 良い | 職場の関係が良好だと、仕事も楽しい。 | `wenute wowuka leleja pio kute, soja olusi pio enuke.` | 変わらない。`kute`（良い）で同義。 |
| 付き合い | 関係 | 近所の人との付き合いを大切にしている。 | `koso leleja witute nepola mana palese.` | 変わらない。`leleja`（関係）で意味が保たれる。 |
| 手分けして | 分けて | 大掃除を家族で手分けして進めた。 | `tuki pasu tipito kulenona witute pamipa, e pasu atapo.` | 変わらない。家族で分けて掃除を進める意味が保たれる。 |
| 使い心地 | 使う感じ | 色は濃いが、使い心地は悪くない。 | `kolola pio tenuse, patu pilipa ta juso ta no pio male.` | 変わらない。使う感じが悪くない意味が保たれる。 |
| 遅めの | 遅い | 用事を済ませて、遅めの昼食を食べた。 | `pasu pino ejana, e pasu ito supe lunusa.` | 変わらない。遅い昼食を食べる意味が保たれる。 |
| 解き直す | また解く | 間違えた問題をあとで解き直す。 | `moli leti aki uneko pulopa ta li pasu misato.` | 変わらない。`aki uneko`（再び解く）で同義。 |
| 選び直した | もう一度選んだ | よく考えて、学部を選び直した。 | `poni pasu kanao, e aki pasu tuso nakala.` | 変わらない。`aki pasu tuso`（再び選んだ）で同義。 |
| 学び直す | もう一度学ぶ | 大人になってからも、学び直す気持ちを持ちたい。 | `aputi li pekomo atupa, wonuto otona pilipa ta li aki liluno.` | 変わらない。`aki liluno`（再び学ぶ）で同義。 |
| 決め直した | もう一度決めた | 約束をはっきり決め直した。 | `kili aki pasu poso pulomisa.` | 変わらない。`aki pasu poso`（再び決めた）で同義。 |
| たどり着いた | 着いた | 長い旅のあと、ようやく港へたどり着いた。 | `pinali pasu alimo aputi lote tupipa tote pomuta.` | 変わらない。`pinali pasu alimo`（ついに到着した）で意味が保たれる。 |
| 買い集めた | たくさん買った | 店で家族への贈り物を買い集めた。 | `meni pasu puo kiputa tote pamipa atute sopa.` | 変わらない。`meni pasu puo`（たくさん買った）で意味が保たれる。 |
| 聞き届けた | 最後まで聞いた | 落ち込んでいる友人の話を聞き届けた。 | `pasu oo tisape pulena taluka tote enapa.` | 変わらない。最後まで聞いた意味が保たれる。 |

外した候補（意味が変わる・訳が落ちる・言いかえ先も未登録のため除外）:
- 満席 → 席がいっぱい（`電車は席がいっぱいだった` が `meni pasu pio tulena` になり意味が変わる）
- 二重 → 二つ（`鍵を二つにかけた` で自転車が落ちて `pasu loso to.` になる）
- 夜景 → 夜の景色（`見た夜の景色` で `夜の` が落ちる）
- 古文 → 昔の文章・先人 → 昔の人（`昔の` が副詞 `poluli` になり動詞へ掛かる）
- レジ → お金を払う場所・返却 → 返すこと（修飾句が訳から落ちる）
- 身軽 → 荷物が少ない（`荷物が少ないになって` が不自然で `少ない` が落ちる）
- バランス → 釣り合い・添付ファイル → 付いているファイル・フォルダ → ファイルの入れ物・車内 → 電車の中・人脈 → 知り合いのつながり・誠意 → まじめな心・絆 → 強い結びつき・さりげなく → 自然に・ねじ → 金属の留め具（言いかえ先の語も v0.72 で未登録として残る）

## 3. 英語（4件）

| 形 | 言いかえ | 例文 | 言いかえた文の実際の訳（v0.72） | 意味が変わらないかの判断 |
|---|---|---|---|---|
| in full bloom | fully blooming | The cherry blossoms along the river are in full bloom this week. | `mene sakuma pesate lipa komuti konu putumo iliu wika.` | 変わらない。`komuti konu putumo`（すっかり咲いている）で同義。 |
| homeroom teacher | class teacher | The homeroom teacher checked the students at the start of the day. | `kulasa titusa pasu jejo mene sutua atute teia sutatona.` | 変わらない。`kulasa titusa`（クラスの先生）で意味が保たれる。 |
| far apart | far away | Even though we live far apart, we still stay in touch. | `oluto misu jali oi lipo, misu jeti opi monumo.` | 変わらない。`jali oi`（遠く離れて）で意味が保たれる。 |
| for longer | for a longer time | I want to stay here for longer. | `mi ili wonuto suteona pote moli lote taima.` | 変わらない。`pote moli lote taima`（もっと長い時間）で同義。 |

外した候補:
- `unfinished` → `not finished`（`left the last problem not finished` で `left` が `lope`「左の」と誤訳される）
- `renewable` → `reusable`・`due tomorrow` → `needed to be returned tomorrow`・`warranty card` → `guarantee paper`（言いかえ先の語も未登録として残る）
