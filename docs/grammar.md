# Logi 文法仕様書（確定版）

## 1. 基本理念

- 名称: **Logi**（ロジ）
- 旧称: SVO-Logi / NGSL
- 理念: 「すべての人類にわかりやすい」論理的人工言語
- 語源: logical → logi。log(1)=0 で「原点」の意も持つ

---

## 2. 音韻論（確定）

### 母音（5音）
a, e, i, o, u

### 子音（9音）
p, t, k, m, n, s, l, w, j

※ r は廃止。l に統一（l/r 区別が困難な言語話者への配慮）。
※ h, b, d, f, g, v, z 等は使用不可。

### 音節構造
- 許可: **(C)V のみ**（子音0〜1 + 母音1）
- 禁止: 子音連続（CCV）・音節末子音（CVC）
- 例: pa, ta, lo, ki, su ✓ / pra, stua, -n ✗

### アクセント
語末から2番目の音節に固定（規則アクセント）。

---

## 3. 品詞と語尾（確定）

| 品詞 | 語尾 | 例 |
|---|---|---|
| 名詞 | -a | mana（人）, puta（食べ物）|
| 動詞 | -o | toko（話す）, laiko（好む）|
| 形容詞 | -e | kute（良い）, nue（新しい）|
| 副詞 | -i | mosi（最も）, naui（今）|
| 前置詞 | **-te** | tote（〜へ）, witute（〜と） ※旧-deから変更 |
| 動名詞 | **-na** | piona（であること）, titusona（教えること）※旧-inaから変更 |

### 形容詞から作る副詞（v0.24 確定、提案016）
- 形容詞の語尾 `-e` を `-i` に替えた形が、その形容詞の副詞。派生の副詞は辞書に登録せず、翻訳機が作る。`ape`（幸せな）→ `api`（幸せに）、`piete`（美しい）→ `pieti`（美しく）、`pole`（礼儀正しい）→ `poli`。副詞の位置は §7（主語の直後、マーカーの前）。
  `li pieti sino.`（彼女は美しく歌う。She sings beautifully.）、`li api pasu lapo.`（彼女は幸せに笑った）。
- 辞書にその形の語があるときは、派生せず、辞書の語を使う（`pasute` → `pasuti` = 速く、`ise` → `isi` = 簡単に）。辞書の語が別の意味のとき（`ile` 高い / `ili` ここで など 6 語）は、派生しない。必要なら、別の形の副詞を足す（`highly` と `slyly` を Antigravity に依頼）。
- 日本語は、い形容詞の〜く・な形容詞の〜に。英語は -ly（happily → happy）。辞書の副詞（`well` = `poni` など）が先。

### 機能語の語末子音（v0.4 確定）
マーカー・代名詞複数形・接続詞など、元の語形が子音で終わる機能語は語末に **-u** を付ける。
子音連続を含む語は、子音の間に **u** を挿入して解消する（tan-te → tanute）。
(C)V 規則を保つための措置で、辞書の形が正本である。前置詞語尾 -te で終わる tanute は、
比較の基準を導くため辞書では conj に分類する。
- 例: pas → **pasu**, kon → **konu**, pin → **pinu**, wut → **wutu**, ip → **ipu**
- 例: mis → **misu**, tus → **tusu**, lis → **lisu**, tante → **tanute**
- f は使えないため fut → **putu**。r は廃止のため mor は廃止し、辞書既存の副詞 **moli**（もっと）で代替

### 動名詞の作り方
動詞（-o で終わる形）の末尾に **na** を付ける: pio → piona, tituso → titusona。

---

## 4. 文法マーカー

動詞の直前に置く。複数を組み合わせ可能。

| マーカー | 意味 | 例 |
|---|---|---|
| pasu | 過去 | mi pasu toko tu. |
| putu | 未来 | mi putu toko tu. |
| konu | 進行（〜している）| mi konu toko tu. |
| pinu | 完了（〜してしまった）| mi pinu toko tu. |
| no | 否定 | mi no toko tu. |
| ka + **?** | 疑問（文末）| tu nema pio wata ka? |

### 組み合わせ例
- 過去進行: mi pasu konu toko tu.
- 過去否定: mi pasu no toko tu.
- 未来完了: mi putu pinu toko tu.

### 返事（はい／いいえ）（v0.10 確定）

| Logi | 意味 |
|---|---|
| `jesu` | はい（yes。品詞は感動詞 `interj`）|
| `no` | いいえ（否定マーカーをそのまま使う）|

返事は文頭に置き、コンマで本文と区切る。

```
tu laiko apa ka?
jesu, mi laiko apa.     （はい、私はリンゴが好きです）
no, mi no laiko apa.    （いいえ、私はリンゴが好きではありません）
```

日本語の「はい／いいえ」は、否定の質問への答えが英語と逆になる（「食べないの？」「はい、食べません」）。翻訳機は、この逆転を扱わず、文の意味で訳す。

### あいさつ（v0.11 確定）

あいさつと依頼の言葉は、`jesu` と同じ感動詞（`interj`）。文頭に置き、コンマで本文と区切る。

| Logi | 意味 |
|---|---|
| `kelosu` | こんにちは（hello。hi も同じ）|
| `kupaju` | さようなら（goodbye。bye も同じ）|
| `pilisu` | どうぞ（please）|

```
kelosu, mi laiko apa.       （こんにちは、私はリンゴが好きです）
kupaju.                     （さようなら）
pilisu, iliu pio kute.      （どうぞ、これは良いです）
```

- 形は、3音節の空き形から選び、機能語の語尾 `-u` で終える。既存のどの語とも編集距離2以上（§8.1）。
- 依頼（「〜してください」）や命令の文型は、次の「命令・依頼・禁止・勧誘」で決めた。`pilisu` は、その文頭に置く。
- 英語は、文頭の Hello / Hi / Goodbye / Bye / Please と、文末の「, please」を、文頭の感動詞にする。

### 日常のあいさつ（v0.14 確定）

おはよう・おやすみ・すみません・ありがとうには、専用の語を作らず、既存の語の決まった言い方にする。

| 日本語・英語 | Logi |
|---|---|
| おはよう（ございます）/ Good morning | `kute mola.`（良い朝）|
| おやすみ（なさい）/ Good night | `kute naita.`（良い夜）|
| すみません・ごめん（なさい）/ Sorry・I'm sorry・Excuse me | `mi pio moke.`（私は申し訳ない）|
| ありがとう（ございます・ございました）/ Thanks・Thank you | `mi tanako tu.`（私はあなたに感謝する）|

- あいさつなので、文末は `.` で終える。
- 「すみません」は、謝罪（Sorry）・お礼・呼びかけ（Excuse me）のどれにも使われるが、謝罪の `moke` に統一する。
- 「おはよう」と「おはようございます」のような、丁寧さの違いは区別しない。
- 翻訳機は、文の全体がこの言い方のときだけ、この形にする（「おはよう、元気ですか？」のように、文の一部の場合は、あいさつとして拾わない）。
- おめでとう・はじめまして・ただいま・おかえり・いただきます・どういたしまして は、専用の語を作らない。翻訳機は、辞書にない語として `[語?]` のまま残す。言いたいときは、ふつうの文で言う。ごちそうさま・いらっしゃいませ・お願いします は、v0.19 で決めた（次の「敬語」）。

### あいさつの続きと願いの言葉（v0.20 確定、提案011）

| 日本語・英語 | Logi |
|---|---|
| こんばんは / Good evening | `kute ipa.`（良い夕方）|
| Good afternoon | `kute apuja.`（良い午後。こんにちは `kelosu` と同じ使い方もあるが、翻訳機は文字どおりに訳す）|
| お元気ですか / How are you? | `tu pio miwe ka?`（主語 `tu` を補う。「どう」の `aua` は使わない）|
| 元気です / I am fine. | `mi pio miwe.`（主語 `mi` を補う）|
| Good luck | `kute luna!` |
| Have a nice day | `kute teia!` |
| See you tomorrow | `mi putu sio tu moloa.`（主語を省かず、未来の `putu`）|

- 「良い + 名詞」の形で、新しい語なし。願いの言葉は文末 `!`。
- 形容詞だけの文に主語を補うのは、お元気ですか・元気です の 2 つに限る（「寒いです」などに一般には補わない）。
- お元気で・お大事に・気をつけて・お疲れ様・お久しぶり は、意味が日本語に強く結びついているので、含めない。

### 敬語（v0.19 確定、提案010）

**Logi に敬語の段階は作らない。** 敬語の動詞・接頭辞（お・ご）・接尾辞（さん・様）は、意味だけを訳し、敬意は落とす。丁寧に頼むときだけ `pilisu` を使う（これまでどおり）。新しい語はない。

| 日本語 | Logi |
|---|---|
| おっしゃる・申す・申し上げる | 言う `juo` |
| 召し上がる・いただく（食べる）| 食べる `ito` |
| ご覧になる・拝見する | 見る `sio` |
| なさる・いたす | する `topo` |
| いらっしゃる・参る | へ・に があれば `iko`、から があれば `komo`、どちらもなければ、いらっしゃる は `alo`（いる）、参る は `iko` |
| お／ご + 動詞 + ください（お待ちください・ご確認ください）| `pilisu, mato!`・`pilisu, jejo!`（動詞 + ください と同じ）|
| 田中さん・お客様（お・ご・さん・様）| 名前・名詞だけ（`kesuta`）|
| いらっしゃいませ | `weluko!`（Welcome. と同じ）|
| ごちそうさま（でした）| `mi tanako tu.`（ありがとうと同じ）|
| お願いします・お願いいたします | `pilisu.` |

- いただきます・はじめまして などは、これまでどおり訳さない（`[語?]`）。
- 敬意の段階を訳し分けることはしない。必要になったら、別に提案する。
- 翻訳機は日本語だけが対象。英語の敬称（Mr.・Sir）は含めない。

### 命令・依頼・禁止・勧誘（v0.12 確定）

文末に **`!`** を置く（書記上の符号。疑問文の `ka ?` と同じように、必須）。新しい語は作らない。

| 意味 | 作り方 | 例 |
|---|---|---|
| 命令（〜しなさい・〜して）| 2人称の主語を**省いた**動詞文 + `!` | `ito apa!`（リンゴを食べなさい）|
| 依頼（〜してください）| 文頭に `pilisu,` を足す | `pilisu, ito apa!`（リンゴを食べてください）|
| 禁止（〜するな・〜しないでください）| 命令の形に否定マーカー `no` を入れる | `no ito apa!` / `pilisu, no ito apa!` |
| 勧誘（〜しましょう・〜しよう）| 主語を `misu`（私たち。聞き手を含む）にして + `!` | `misu ito apa!`（リンゴを食べましょう）|

```
iko tote ili!             （ここへ行きなさい）
misu iko tote ili!        （ここへ行きましょう）
```

- Logi の平叙文は主語を省かない（§10.3.1）。そのため、**主語のない文は命令**として読む。平叙文の `tu ito apa.` と、命令の `ito apa!` は、主語と `!` で区別する。
- 「してください」「しなさい」「して」は区別しない。丁寧さは、`pilisu` の有無だけで表す。
- 「〜してもいいですか」「〜してくれませんか」は、命令の文型ではなく、疑問文（`mi kani … ka?` など）で言う。
- 翻訳機は、日本語の 〜なさい・〜て・〜てください・〜るな・〜ないでください・〜ましょう・〜よう（文末だけ）と、英語の命令文・Please …・Don't …・Let's … を、この形に訳す。英語の Thank you は命令ではなく、`mi tanako tu.` にする。

### 許可・疑問での依頼・申し出（v0.13 確定）

文末の `ka ?`（§4）で疑問文にし、法副詞（§7）を使う。新しい語は作らない。

| 意味 | 作り方 | 例 |
|---|---|---|
| 許可を求める（〜てもいいですか・May I・Can I）| 主語 `mi` + `kani`（できる・してよい）| `mi kani ito apa ka?`（リンゴを食べてもいいですか）|
| 依頼を疑問で言う（〜てくれませんか・Could you）| 主語 `tu` + `kani` | `tu kani ito apa ka?`（リンゴを食べてくれませんか）|
| 丁寧な依頼（〜てもらえませんか・〜てください ませんか・〜ていただけますか）| 文頭に `pilisu,` を足す | `pilisu, tu kani ito apa ka?` |
| 申し出（〜ましょうか・Shall I）| 主語 `mi` + `sati`（べき）| `mi sati ito apa ka?`（私がリンゴを食べましょうか）|

- 許可の May I は `kani`。`mei` は「かもしれない」（可能性の may。He may come. = `li mei komo.`）のまま。
- 「できる」と「してよい」は、同じ `kani` で、文脈で区別する（英語の can と同じ）。

#### 平叙文の許可・禁止・不要（v0.15 確定）

| 意味 | 作り方 | 例 |
|---|---|---|
| 許可（〜てもいい・〜てもよい・You may）| `kani`。日本語で主語がなければ `tu` を補う | `tu kani ito apa.`（リンゴを食べてもいい）|
| 禁止（〜てはいけない・〜てはならない・You must not・You may not）| `masi no`（ねばならない + 否定）。主語がなければ `tu` | `tu masi no ito apa.`（リンゴを食べてはいけない）|
| 不要（〜なくてもいい・You do not have to・You need not）| `no nijo` + 動名詞（する必要はない。v0.64、提案059）| `tu no nijo itona apa.`（リンゴを食べなくてもいい）|

- 禁止の `masi no` は、「しなければならない」の否定ではなく、「してはならない」。「しなくてもよい」は `no nijo` + 動名詞。`no` は、法副詞のあと・動詞の前（§7）のまま。
- 英語の `may` は、`You may …`（許可）だけ `kani`（`You may not` は `masi no`）。`He may come.`・`I may go.` のような可能性は、これまでどおり `mei`。
- `kani no` は「できない」（`mi kani no lano.`）だけに使う。v0.63 までは「しなくてもよい」も `kani no` だった。
- **〜でなくてもいい・〜くなくてもいい・do not have to be** = `no nijo piona`: `no nijo piona lise.`（金持ちでなくてもいい）。主語がなければ、`tu` は補わない（物のことも多いため）。
- 主語のある日本語（「私は食べてもいい」）は、その主語を使う（`mi kani ito apa.`）。文末の「よ・ね」は訳さない。
- 命令の禁止（`no ito apa!`。〜するな）とは別。「〜してはいけない」は、状態を述べる平叙文。

- 翻訳機は、日本語の 〜てもいいですか・〜てくれませんか・〜てもらえませんか・〜ていただけますか・〜てくださいませんか・〜ましょうか と、英語の May I / Could I / Could you (please) / Can you please / Would you please / Shall I / Shall we を、この形に訳す。くれ・もらえ・くださ・いただけ のうち、`pilisu` を付けるのは、もらえ・くださ・いただけ。

### 疑問文のルール（新規確定）
- 文末に **ka ?** を置く。
- ka は疑問マーカー、? は書記上の疑問符。両方必須。
- 例: tu laiko wata puta ka? （あなたは何の食べ物が好きですか？）

---

## 5. 数・複数（確定）

### 複数形語尾の廃止
旧来の名詞 + s（例: manas）は廃止。
複数概念は **mene（多くの）** で表現する。

| 旧 | 新 |
|---|---|
| manas（人々）| mene mana |
| sinas（物事）| mene sina |

### 数詞（確定）
0〜9は1音節語。

| 数 | Logi |
|---|---|
| 0 | ni |
| 1 | pa |
| 2 | to |
| 3 | te |
| 4 | ku |
| 5 | pe |
| 6 | so |
| 7 | se |
| 8 | wa |
| 9 | ja |

10以上は位取り合成。位の単位語: pulu（〜十）、kupulu（〜百）、mipulu（〜千）

### 数詞と同音語（v0.5 確定）
数詞は辞書の他の語と同音にならない。v0.4 で代名詞 tu・li、疑問マーカー ka と同音だった数詞 2・5・4 を、
それぞれ **to・pe・ku** に改めた（v0.5）。これにより `mi oto to ila.`（2歳）のような文は代名詞と取り違えられない。
- 数詞列: 数詞と位の単位語（pulu kupulu mipulu）の連続は一つの数詞句として読む。
  例: mi oto to pulu ila.（私は20歳）の to pulu は数詞句。

| 数 | Logi |
|---|---|
| 10 | pa pulu |
| 20 | to pulu |
| 25 | to pulu pe |
| 100 | pa kupulu |
| 2025 | to mipulu ni kupulu to pulu pe |

### 助数詞・順序数・単位（v0.21 確定、提案013）
- **助数詞は作らない。** 数は名詞の前に置き、日本語の助数詞（個・匹・冊・本・枚・台・頭・羽・杯）は落とす。`mi ito te apa.`（リンゴを3個食べる）、`to tuka alo.`（犬が2匹いる）。
  名詞のあとに付く数（「リンゴを3個」「犬が2匹」）は、翻訳機が名詞の前に移す（`te apa`・`to tuka`）。提案013 の例（`tuka alo to.`）は、この「数は名詞の前」の決まりに合わせて直した。
- **順序数**: `semuna`（順序）を名詞のあとに置き、数を続ける。`usa semuna te.`（3番目の家。the third house）。英語の first〜tenth、日本語の N番目・第N に対応する。
- **回数**: 数量の `te taima`（3回）。日本語の 回・度 も同じ。
- **単位**: ふつうの名詞（`metela` メートル・`kipoma` キロメートル・`milima` ミリメートル・`lulama` グラム・`kikoka` キログラム・`litapa` リットル・`pepuka` パーセント）。数 + 単位の語（`pa pulu kipoma` = 10キロメートル）。「水を2リットル」「two liters of water」は、数 + 単位の語を名詞の前に置く（`to litapa jeta`。英語の of は訳さない）。
- 日本語の本・頭は、助詞（を・が・は・も）のあとの数のときだけ助数詞として読む（名詞の「本」を壊さない）。

### 倍・半分・分数・割合（v0.25 確定、提案017）
新しい語は造らない。
- **倍**: 同等の比較（`seme`、提案014）の前に、回数（`数 taima`）を置く。`iliu pio to taima seme lase tote teliu.`（これはあれの2倍大きい。It is twice as big as that.）。直訳は「あれと同じくらい大きい、が2回」。英語の twice as ~ as・N times as ~ as・N times ADJer than も同じ形。
- **半分**: `alema`（半分）を、名詞の前に置く。`mi ito alema apa.`（リンゴを半分食べる。I ate half of the apple.）。英語の of は訳さない。
- **分数**: 分子 + `semuna` + 分母。名詞の前に置く。`pa semuna te`（3分の1。one third）、`to semuna te apa`（リンゴの3分の2。two thirds of the apple）。`semuna` は順序数（名詞のあとに置く。`usa semuna te` = 3番目の家）と同じ語だが、分数は数が先なので区別できる。
- **割合**: 数 + `pepuka`（パーセント）。`to pulu pepuka`（20パーセント。20%）。日本語の「%」「パーセント」、英語の percent・% を同じ形にする。
- 小数と計算の言い方は v0.55 で決めた（下の節）。「倍額」「倍増」などの慣用は含めない。

### 回数・期間・大きい数（v0.34 確定、提案028）
新しい語は造らない。
- **回数**: 数量の語 + `taima` を、前置詞なしで文の最後に置く。`mi pasu iko te taima.`（3回行った）。何回も `mene taima`、数回 `sepele taima`、何回・How many times `aua mene taima`。もう一度・once more は `aki`。N回目は `taima semuna N`。
- **割合の回数**: 回数 + `epule` + 単位。`to taima epule wika`（週に2回。twice a week）。
- **期間**: 数 + 単位を、前置詞なしで文の最後に置く。`mi pasu mato te ula.`（3時間待った。I waited for three hours.）。`pote` は付けない。
- **〜前・〜後**: 期間 + `pipolu` / `aputi`。`te ila pipolu`（3年前）、`te teia aputi`（3日後）。`pipolu`・`aputi`・`utilu` のあとには、節だけでなく名詞も置ける（`pipolu tinepa` = 夕食の前に）。
- **時刻の続き**: 何時 `wata ula`、7時半 `ula se alema`、何日（日付）`wata teia`、3日に `onute teia te`。
- **1万以上**: 「千がいくつ」で数える。5万 = `pe pulu mipulu`、12,050 = `pa pulu to mipulu ni kupulu pe pulu`。100万以上は「百万がいくつ」（v0.55、下の節）。
- 朝・午後・夜・季節・週末 + に は `inute`（`inute mola`）。昨日・今日・明日 は前置詞なしで文の最後（`li pasu pio kole jesutea.` = 昨日は寒かった）。

### 100万以上の数・小数・名詞のない数・計算（v0.55 確定、提案050）
新しい語は造らない。
- **100万以上**: `mimia`（百万）がいくつあるかで数える。`mimia` は、前にある数の全部にかかる。350万 = `te mimia pe kupulu mipulu`、1億2千万 = `pa kupulu to pulu mimia`、10億 = `pa mipulu mimia`、1兆 = `pa mimia mimia`。999兆まで。
- **小数**: `pina`（点）のあとに、数字を1つずつ読む。3.14 = `te pina pa ku`、0.5 = `ni pina pe`、12.05 = `pa pulu to pina ni pe`。
- **名詞のない数**: 数だけで名詞の代わりになる。`anusa pio pe.`（答えは5だ）、`mi pasu puo te.`（3つ買った。I bought three）。人の年齢は、これまでどおり `oto` + 数 + `ila`（She is 20 = `li oto to pulu ila.`）。
- **気温・体温の度** = `tekila`: `temupa pio te pulu tekila.`（気温は30度だ）。回数の 度 は `taima` のまま。
- **計算**: 足す `ano` … `tote`、引く `talo` … `pulomute`、かける `mululo` … `atute`、割る `suposo` … `atute`。`wenute ano te tote to, pio pe.`（2に3を足すと5だ）。**2対0** = `to tote ni`。
- **数百人・何千冊も・tens of thousands of** = `mene`。

### 暦と時刻（v0.17 確定、提案008）
「単位の語 + 数」は暦の番号・時刻、「数 + 単位の語」は数量（期間）。大きい単位から小さい単位の順に並べる。

| 意味 | Logi | 数量の形（比較）|
|---|---|---|
| 3月 | `monata te` | 3か月 `te monata` |
| 3月5日 | `monata te teia pe` | 5日間 `pe teia` |
| 2026年3月5日 | `ila to mipulu ni kupulu to pulu so monata te teia pe` | 2年 `to ila` |
| 3時 | `ula te` | 3時間 `te ula` |
| 午後2時30分 | `apuja ula to minuta te pulu` | 30分 `te pulu minuta` |

- 英語の月の名前（January〜December）は `monata` + 月の数に直す（March = `monata te`）。
- 前置詞は、時の種類で決める: 時刻 `atute`、曜日・日付 `onute`、月・年 `inute`。日本語の「に」は前の語の種類で選ぶ（`mi oko atute ula te.` = 3時に起きる、`mito onute wetuna.` = 水曜日に会う、`iko inute monata te.` = 3月に行く）。
- 毎〜は `epule`、来〜は `nete`、先〜・去年・昨年は `sese`、今〜は `iliu` を単位の語の前に置く。前置詞は付けない（`lano epule wika.` = 毎週走る、`iko nete ila.` = 来年行く）。
- 時刻・日付だけの文の主語は `li`（`li pio ula te.` = 3時です。It is 3 o'clock.）。
- 翻訳機は、日本語の「N月」「N年（100以上）」「N時」「N月M日」「N時M分」を暦・時刻に、「N日」「N年（100未満）」「N分」「Nか月」「N時間」「N年間」を数量として扱う。

---

## 6. 代名詞（確定）

| 人称 | 単数 | 複数（包括） | 複数（排他）|
|---|---|---|---|
| 1人称 | mi | misu | mipu |
| 2人称 | tu | tusu | — |
| 3人称 | li | lisu | — |
| 再帰 | selu | — | — |

※ 包括（inclusive）: 聞き手を含む「私たち」
※ 排他（exclusive）: 聞き手を含まない「私たち」

### 6.1 指示詞（this / that）と場所（v0.10 確定）

| Logi | 意味 | 作り方 |
|---|---|---|
| `iliu` | これ・この（this）| `ili`（ここで）+ 機能語の `-u` |
| `teliu` | あれ・あの・その（that）| `teli`（そこで）+ 機能語の `-u` |

- **使い方は1つ**: 名詞の前に置けば限定詞、単独なら代名詞。語尾は変わらない。複数形は作らない（these / those も `iliu` / `teliu`）。
- 日本語の3分類（これ／それ／あれ）は、英語と同じ2分類にまとめる: これ → `iliu`、あれ・あの・その → `teliu`。ただし、前の文を受ける「それ」は `li` のまま。
- **場所（ここ・そこ・あそこ）**は新しい語を作らず、`ili`・`teli` を前置詞の目的語にも使う。

```
iliu apa pio kute.      （このリンゴは良い）
iliu pio kute.          （これは良い）
mi laiko teliu.         （私はあれが好きだ）
mi iko tote ili.        （私はここへ行く）
li komo pulomute teli.  （彼はそこから来る）
```

`iliu` は `ili`、`teliu` は `teli` とだけ編集距離1で、それ以外の語とは2以上（§8.1 の規則を守っている。語の登録は `dictionary/function_additions.csv` の `partner` 列で相手を明示する）。

---

## 7. 構文規則

### 基本語順: 厳格 SVO
[S] [副詞] [マーカー] [V] [形容詞+O] [前置詞句]

### 疑問詞の位置（v0.4 確定案）
疑問詞は文頭へ動かさず、答えが入る位置にそのまま置く（その場置き）。文末は §4 の `ka?`。

| 疑問詞 | 位置 | 例 |
|---|---|---|
| wata（何）, kua（誰）| 名詞の位置（主語・目的語・修飾語）| kua komo ka?（誰が来ますか）|
| wela（どこ）, wena（いつ）| 文末の前置詞句の位置。前置詞の目的語として必ず前置詞を伴う（場所・時の一般形は atute）| tuka alo atute wela ka? / tu iko tote wela ka? |
| waia（なぜ）, aua（どうやって）| 副詞の位置（主語の直後、マーカーの前）| tu waia no ito apa ka? |

### 数量・年齢の疑問（v0.10 確定）

新しい語は作らず、`aua`（どうやって）と `mene`（多くの）を並べる（副詞が形容詞を修飾するときは形容詞の直前に置く規則のまま）。

```
tu pasu ito aua mene apa ka?   （あなたはリンゴをいくつ食べましたか）
iliu pio aua mene ka?          （これはいくらですか）
tu oto wata ila ka?            （あなたは何歳ですか。年齢は §5 の `mi oto to ila` と同じ形）
```

### 法の副詞（v0.4 確定案）
kani（できる）, masi（ねばならない）, mei（かもしれない）, sati（べき）は副詞の位置に置き、マーカーの前に来る。
否定 `no` は動詞にかかり、法副詞の後ろに置くと法副詞が否定の外側に立つ。
- mi kani lano.（私は走れる）/ mi kani no lano.（私は走れない）
- mi masi pasu ito apa.（私はリンゴを食べねばならなかった）

### 受動態: 禁止
常に能動態で表現。能動主体不明の場合は somena（誰か）を主語に置く。

### SVOO / SVOC: 禁止
SVO + 前置詞句で代替。
- 「私はあなたに本をあげた」→ mi pasu kipo puka tote tu.

### 関係節
マーカー **ta** を名詞の直後に置く。
- mi sio mana ta li lano.（私は走っている人を見る）
- 関係節の中の目的語・前置詞句は、関係節の動詞のあとに置く（主節の語順と同じ）: `mi sio mana ta li pasu kipo apa tote mi.`（私は私にリンゴをくれた人を見る）。日本語の入力でも、関係節の前にある「〜を」「〜に」を関係節に入れる。
- **名詞が節の目的語・場所のとき**（v0.37、提案031）: 空いた場所に `ta` を置く。名詞のすぐあとの `ta` は「ここから節」、動詞・前置詞のあとの `ta` は「元の名詞」。
  `iliu pio pupa ta Tomu pasu meko ta.`（これはトムが作った本です）、`usa ta li lipo atute ta pio lase.`（彼が住んでいる家は大きい）、`teia ta li pasu poleno atute ta`（彼が生まれた日）、`paka ta misu pasu iko tote ta`（私たちが行った公園）。
  名詞が節の主語のときは、`ta li …` のまま: `mana ta li elupo`（助ける人）と `mana ta li elupo ta`（彼が助ける人）は別の意味。
- 庭がある家 = `usa ta li oto kaloma`。盗まれた車 = `kala ta somena pasu satilo ta`、財布を盗まれた人 = `mana ta somena pasu satilo ta waleka`（受け身は能動文に直す）。
- 関係節の中の進行形は、`konu` を省いてよい（`mana ta li lano` = 走っている人）。

### 内容の節（v0.37 確定、提案031）
新しい語は作らない。
- **〜したこと・〜するのを**（知る・見る・忘れる など）: 節をそのまま目的語にする。`mi mo li pasu komo.`（彼が来たことを知っている）、`mi pasu sio Tomu lano.`（トムが走るのを見た）。主節と主語が同じなら `selu`。主語になるときは動名詞: `li komona pio sule.`（彼が来ることは確かだ）。
- **言ったこと・what he said**: `sina`（もの）+ 関係節。`sina ta li pasu juo ta pio tulue.`（彼が言ったことは本当だ）。何か食べるもの = `sema ta ito ta`。
- **〜という手紙・〜という理由**: 名詞 + `ta` + 節（`ta` の空きは置かない）。`sita ta wonuto mitona tu`（君に会いたいという手紙）。トムという男 = `Tomu mata`。
- **泳ぎ方・how to V**: 主語のない間接疑問。`mi mo aua suwimo ka.`（泳ぎ方を知っている）。何をすればいいか・what to do は `sati` を入れる: `mi no mo sati topo wata ka.`
- **〜ばいい・〜たらいい** = `sati`、**〜ばよかった** = `sati pasu`、**〜たらいいな・〜といいな** = `opo` + 節（`opo lena pao.` = 雨が降ったらいいな）。

### 比較
- 比較級: moli + 形容詞 + tanute + 基準（〜より）（moli は辞書既存の副詞「もっと」。mor の代替）
  例: mi pio moli kute tanute tu.（私はあなたより良い）
- 最上級: mosi + 形容詞または動詞（mi mosi laiko apa.）
- 副詞が形容詞を修飾するとき（moli など）は形容詞の直前に置く。上の「副詞の位置」は動詞を修飾する副詞の規則。程度の副詞（peli・sumoli・tui など）は、述語の形容詞のときは副詞の位置（`li peli pio wawe.`）、名詞を修飾する形容詞のときは形容詞の直前（`peli kue luma.`。v0.31 で明記）。
- 同等: seme + tote（〜と同じ）
- 同じくらい・〜ほど…ない（v0.22 確定、提案014）: `seme` を形容詞の前に置き、基準は `tote` で導く。否定は `no` を `pio` の前に置く。
  `mi pio seme wuje tote li.`（私は彼と同じくらい忙しい）、`li no pio seme pasute tote mi.`（彼は私ほど速くない）、英語 as ~ as も同じ。
- 動詞の比較（v0.22）: 動詞のあとに `moli` + 副詞 + `tanute` + 基準 を、ひとまとまりで置く（副詞は辞書の副詞だけ。`poni` = よく・上手に）。
  `li sino moli poni tanute mi.`（彼女は私より上手に歌う。She sings better than me.）、`li ito moli tanute mi.`（彼は私よりもっと食べる）。提案014 の例と同じ並び。
- 最上級の範囲（v0.22）: 最上級のあとに前置詞 `inute` を置く。`li pio mosi jowe inute misu.`（私たちの中で一番若い。the youngest of us）。英語の the + 最上級は the を訳さない。
### 使役
動詞 koso（させる）+ 動名詞（-na）
- mi koso li tote komona.（私は彼を来させる）

### 変化（v0.23 確定、提案015）
- 〜になる・〜くなる: `pekomo`（成る）は `pio` と同じく、補語に名詞か形容詞を直接取る。時制・マーカーは `pekomo` の前。
  `li pekomo kole.`（寒くなる）、`li pasu pekomo titusa.`（彼は先生になった）、`jeta pekomo aisa.`（水が氷になる）。主語のない「寒くなる」は、天候などの it にあたる `li` を補う。
- だんだん = `kulapi`、ますます = `initi`（辞書の副詞）。どちらも副詞の位置（主語の直後、マーカーの前）。`li kulapi pekomo kole.`（だんだん寒くなる）、`li initi pekomo wuje.`（ますます忙しくなる）。
  もっと寒くなる は補語に `moli` を付ける（`li pekomo moli kole.`。比較の形、提案014）。英語の gradually・more and more・ADJer and ADJer も同じ形にする。
- 〜にする・〜くする: `koso`（させる）+ 目的語 + 補語（名詞か形容詞）。`mi koso luma lase.`（部屋を大きくする）、`mi koso li titusa.`（彼を先生にする）。動名詞の使役（`koso li komona`）は、そのまま。
  目的語のない「コーヒーにする」は、変化ではなく「選ぶ」の意味で `tuso kupa.`。
- 〜てきた・〜ていく: 時間の流れの意味は訳さない。〜てきた は過去（`pasu`）、〜ていく は現在として読む。
- 英語: become / get / turn / grow + 形容詞（become は名詞も）、make + 目的語 + 形容詞。`turn left` は曲がる（`tuluno`）で、変化ではない。make + 目的語 + 名詞（`made him a teacher`）は、授与との区別がつかないため未対応。
- この規則に含めないもの: 〜ことになる・〜ようになる、受け身・可能の慣用句、形容詞から副詞を作る規則。

### 動詞に続く表現（v0.26 確定、提案018）
新しい語は作らない。辞書の語と、動名詞（`-na`、§3）を使う。否定 `no`・時制 `pasu` `putu` は、これまでどおり動詞（ここでは `wonuto` など）の前に置く。
- 〜たい: `wonuto`（欲する）+ 動名詞。`mi wonuto itona.`（食べたい）、`mi no wonuto itona.`（食べたくない）、`mi pasu wonuto ikona.`（行きたかった）。動名詞のあとに、目的語・前置詞句が続く（`mi wonuto lotona pupa.` = 本を読みたい）。
- 〜始める・〜終わる・〜続ける: `sutato`・`pino`・`konupo` + 動名詞。`li pasu sutato itona.`（食べ始めた）、`mi pasu pino lotona pupa.`（本を読み終わった）、`li pasu konupo likona jeta.`（水を飲み続けた）。
- 〜すぎる: `tui`（あまりに）を、副詞の位置（主語の直後、マーカーの前）に置く。`mi tui pasu ito.`（食べすぎた）。形容詞の「暑すぎる」も同じ（`li tui pio ote.`）。名詞を修飾する形容詞のときは、形容詞の直前（`tui kue luma.` = 静かすぎる部屋）。
- 〜やすい・〜にくい: `pio ise` / `pio tipike` + 動名詞。主語は、動作の対象（日本語・英語の主語と同じ）。`iliu pupa pio ise lotona.`（この本は読みやすい）、`iliu pupa pio tipike lotona.`（読みにくい）。名詞を修飾するときは関係節（`pupa ta li pio ise lotona`）。
- 英語: want to V、start / begin / finish / continue / keep + ~ing（keep は `konupo`）、too + 形容詞・副詞・much（`tui`。文末の too = 〜も は `olusi`）、easy / difficult / hard + to V（hard は「難しい」）。
- 名詞にする形（〜たいこと など）は、動名詞にできないため、〜たい・〜すぎる の部分を省く（翻訳機が注意を出す）。
- この規則に含めないもの: 〜かける・〜出す・〜きる・〜そうだ・〜らしい・〜はずだ などの様態・推量、受け身。

### 授受（v0.27 確定、提案019）
新しい語は作らない。向きは語順と前置詞で表す（「あげる」と「くれる」の違いは、`tote mi`（私へ）などで見える）。
- あげる・くれる: `kipo` + 物 + `tote` + 受け手。`li pasu kipo pupa tote mi.`（彼は私に本をくれた）、`mi pasu kipo pupa tote li.`（私は彼に本をあげた）。
- もらう: `leso` + 物 + `pulomute` + 与えた人。`mi pasu leso pupa pulomute li.`（私は彼から本をもらった）。日本語の「に」も与えた人（`彼に本をもらった`）。
- 〜てあげる・〜てくれる: 元の動詞の文に、受け手を `pote`（のために）で足す。「くれた」「あげた」の恩恵の気持ちは落ちる。`mama pasu puo kulosa pote mi.`（母が私に服を買ってくれた）、`mi pasu loto pupa pote pulena.`（友達に本を読んであげた）。受け手が目的語になる動詞（助ける）は、そのまま（`mi pasu elupo li.` = 彼を助けてあげた）。受け手がない文は、足さない。
- 〜てもらう: してくれた人を主語にした能動態の文に直す（受動態は禁止）。受け手（もらった人）は `pote` で足す。`pulena pasu loto pupa pote mi.`（友達に本を読んでもらった）。助ける は受け手が目的語（`pulena pasu elupo mi.`）。
- 〜てくれませんか・〜てくれない・〜てくれます は、これまでどおり依頼（§7 の命令・依頼）。
- 英語: gave me ~ / gave ~ to me は `tote`、buy・cook・find・bake・build・fix・order・save・choose・prepare・draw の `bought me ~` / `bought ~ for me` は `pote`。received ~ from him は `pulomute`。
- この規則に含めないもの: 〜ていただく・〜てくださる・〜させてもらう、受け身、関係節の中の授受（`私にリンゴをくれた人`）。`make me lunch`（`make` が2語にまたがる）。

### 経験・予定・決心・〜たばかり（v0.28 確定、提案020）
新しい語は作らない。完了のマーカー `pinu`、副詞（`epepi` これまでに、`nepi` 決してない、`onuli` ちょうど）、`pulao`（計画する）、`poso`（決める）と、動名詞（§3）を使う。
- 経験（〜たことがある・〜たことがない）: `pinu` で表す。英語の現在完了（have read）と同じ形で、同じ曖昧さ（完了と経験）を持つ。ない は `nepi`、疑問の「これまでに」は `epepi` を、副詞の位置（主語の直後、マーカーの前）に置く。`mi pinu loto pupa.`（本を読んだことがある）、`mi nepi pinu ito tosa.`（魚を食べたことがない）、`tu epepi pinu loto pupa ka?`（本を読んだことがありますか）。
- つもり・予定: `pulao` + 動名詞。否定の `no`・過去の `pasu` は `pulao` の前。`mi pulao lotona pupa.`（本を読むつもりだ）、`mi no pulao lotona pupa.`（読むつもりはない）、`mi pasu pulao ikona.`（行くつもりでした）。
- 〜ことにする・〜ことにした: `poso` + 動名詞。`mi pasu poso lotona pupa epule teia.`（毎日本を読むことにした）。
- 〜たばかり・ちょうど〜した: `onuli`（ちょうど）を副詞の位置に置き、時制は `pasu`。`mi onuli pasu loto pupa.`（本を読んだばかりだ）。英語の have just ~ed も同じ形にする。
- 英語: have / has / had + 過去分詞（read・put・cut のように原形と同じ形の過去分詞も）、have ever / never / just / already + 過去分詞、have been to X（`pinu iko tote X`）、plan to・intend to・decide to + 動詞。
- この規則に含めないもの: 〜ことになる・〜ようになる（受動態の禁止と関わる。別に決める）、〜ところだ（直前・最中）、〜てばかりいる。

### 〜ている・〜ようになる・〜ことになる・〜ところだ（v0.29 確定、提案022）
新しい語は作らない。`konu`（進行）、`pekomo`（成る）、`poso`（決める）、`somena`（誰か）、`suni`（すぐに）、`onuli`（ちょうど）と、動名詞（§3）を使う。
- 〜ている（状態と進行）: 動作の「〜ている」は進行（`konu`）のまま（`li konu ito.` = 食べている）。状態を表す動詞（知る・結婚する・住む・持つ・着る・座る・立つ・分かる・愛する・信じる・覚える・太る・痩せる・死ぬ・壊れる）の「〜ている」は、`konu` を付けず、ふつうの形にする（`li malo.` = 結婚している、`mi mo li.` = 知っている、`li pasu malo.` = 結婚していた）。リストにない動詞は進行のまま。翻訳機の中のリストで決めている。
- 〜ようになる: `pekomo` + 動名詞。`li pasu pekomo lotona pupa.`（彼は本を読むようになった）。
- 〜ことになる（他の人が決めた）: `somena`（誰か）を主語にした `poso` + 動名詞（受動態を避ける）。`somena pasu poso malona nete monata.`（来月結婚することになった）。もとの主語（なる人）がある文は、動名詞の前に置く（`somena pasu poso mi malona nete monata.`）。自分で決めた 〜ことにする（`mi pasu poso lotona pupa.`）は、これまでどおり。
- 〜ところだ: これから（〜するところだ）= `suni` を副詞の位置に置く（`mi suni ito.`）。最中（〜しているところだ）= 進行の `konu` だけ（「ところ」は訳さない。`mi konu ito.`）。直後（〜したところだ）= `onuli pasu`（〜たばかりと同じ。`mi onuli pasu ito.`）。
- 英語: be about to V（`suni`）、come to like / love / know / understand（`pekomo` + 動名詞。come to see you のような目的の to は除く）。
- この規則に含めないもの: 可能形 + ようになる（話せるようになる）、結果の状態の〜ている（開いている。辞書にない動詞）、〜ばかりいる、受け身。

### 可能形 + ようになる・結果の状態の〜ている・make + 目的語 + 名詞（v0.30 確定、提案023）
新しい語は作らない。`pekomo`（成る）、`kani`（できる）、`koso`（させる）、`meko`（作る）を使う。
- 可能形 + ようになる: `pekomo` のあとに `kani` と動詞を置く（動名詞にしない）。`mi pasu pekomo kani suwimo.`（泳げるようになった）。`kani` は、ここだけ `pekomo` の後ろに置く（副詞の位置の規則の例外）。否定は `no` を `pekomo` の前に置く（`mi pasu no pekomo kani lano.`）。
- 結果の状態の〜ている: 変化を表す動詞の「〜ている」は、対応する形容詞があるとき、進行（`konu`）にせず `pio` + 形容詞にする。`winuta pio apele.`（窓が開いている）、`pupula pio tulaie.`（床が乾いている）。対応する形容詞がない動詞（辞書にない動詞）は、ANTI が追加するまで訳さない。動作の〜ている（走っている）は、進行のまま。
- make + 目的語 + 名詞: 目的語のあとの名詞が役割・身分（teacher・king・captain など）なら「〜にした」（`koso` + 目的語 + 名詞。`mi pasu koso li titusa.`）。それ以外の名詞（lunch・tea など）なら「作ってくれた」（`meko` + 物 + `pote` + 受け手。`li pasu meko lunusa pote mi.`）。make + 名詞だけ（I made tea）は `meko`。make + 代名詞 + 動詞（I made him come）は、使役の `koso`（§7 の使役）。
- この規則に含めないもの: 辞書にない動詞、受け身。

### 数量・程度の言い方（v0.31 確定、提案024）
新しい語は作らない。`mene`（多くの）・`epule`（すべての）の派生副詞（`-e` → `-i`）と、辞書の `elumi`（ほとんど）・`sumoli`（少し）・`peli`（とても）を使う。
- たくさん・much・a lot（動詞を修飾）: `meni` を副詞の位置に置く。`mi meni pasu ito.`（たくさん食べた）。名詞を修飾するとき（たくさんの本・a lot of books）は `mene pupa`。
- 全部・all of it（動詞を修飾）: `epuli` を副詞の位置に置く。`mi epuli pasu ito li.`（I ate all of it）。名詞を修飾するとき（すべての学生・all the students）は `epule sutua`。
- ほとんどの N・most N: `elumi epule` + 名詞。`elumi epule mana pasu komo.`（ほとんどの人が来た）。動詞の「ほとんど〜した」は、`elumi` を副詞の位置に置く。
- あまり〜ない・not very・not much: 述語が形容詞なら `peli`、動詞なら `meni` を副詞の位置に置き、`no` を続ける。`li peli no pio wawe.`（あまり背が高くない）、`mi meni no ito.`（あまり食べない）。
- 少し・a little: `sumoli` を副詞の位置に置く。`mi sumoli pio tilete.`（少し疲れている）、`mi sumoli ito.`（少し食べた）。
- 程度の副詞（`peli`・`sumoli`・`ekisi`・`lateli`・`tui`）が、名詞を修飾する形容詞にかかるときは、形容詞の直前に置く: `peli lase usa alo.`（とても大きい家がある）。
- a few = `sepele`（いくつかある）、few = `piue`（ほとんどない）。数えられない名詞も同じで、a little = `sumole`、little = `piue`: `li oto piue mopa.`（He has little money）（提案061）。
- 英語の複数形に数量の語（many・most・all・few・some）がつくときは、複数形の `mene` を足さない: `piue sutua pasu komo.`（Few students came）。
- 否定のない「あまり」は訳さない（注意を表示する）。

### 否定の範囲（v0.32 確定、提案025）
新しい語は作らない。`no` は直後の語を否定する。
- 部分否定: 数量の語（`ewa` みんな・`epule` すべての・`epuli` 全部）または副詞（`aloi` いつも・`suli` 必ず）の**直前**に `no` を置く。`no ewa pasu komo.`（みんなが来たわけではない。Not everyone came）、`no epule sutua pasu komo.`（Not all students came）、`mi no aloi ito mita.`（いつも肉を食べるわけではない。I do not always eat meat）、`li no suli komo.`（彼は必ずしも来ない）。
- 全否定: 動詞（または `pio`）の前に `no` を置く。誰も = `awa`（誰でも）、何も = `aja`（何でも）。`awa pasu no komo.`（誰も来なかった。Nobody came）、`mi pasu no ito aja.`（何も食べなかった）。`noka`（何もない）は名詞のまま（`mi pasu ito noka.` = I ate nothing）。
- 〜わけではない・〜とは限らない: 「わけ」「とは限らない」は訳さず、前の節を否定する。節に数量の語・いつも・必ず があれば、その語の直前に `no`。なければ、述語の否定。`mi no ito mita.`（肉を食べるわけではない）。
- 「副詞 + `no` + 動詞」は、副詞が否定を修飾する（`mi enuti no mo.` = 全く知らない）。「`no` + 副詞 + 動詞」は、副詞を否定する。
- 〜だけではなく〜も、どこにも・一度も は、次の節（提案027）。

### 〜だけではなく〜も・どこにも・一度も（v0.33 確定、提案027）
新しい語は作らない。
- A だけではなく B も・not only A but also B: 2つの節に分ける。前の節は副詞の位置に `no onuli`、後ろの節は `patu` で始めて副詞の位置に `olusi`。主語は両方の節に置く。`mi no onuli ito apa, patu mi olusi ito panama.`（リンゴだけではなくバナナも食べる）、`li no onuli pio sumae, patu li olusi pio kue.`（賢いだけではなく静かだ）。
- どこにも〜ない・nowhere: `epule pupaka`（すべての場所）に前置詞を付け、動詞の前に `no` を置く（全否定）。`mi pasu no iko tote epule pupaka.`（どこにも行かなかった）。どこでも・everywhere は `no` なし（`mi ito atute epule pupaka.`）。部分否定（すべての場所に行くわけではない）は `tote no epule pupaka`。
- 一度も〜ない・決して〜ない・never: `nepi` を副詞の位置に置き、`no` は付けない。`mi nepi pasu ito mita.`（一度も肉を食べなかった）。二度と〜ない は `nepi aki`（`mi nepi aki iko.`）。
- だけを〜するわけではない・do not … only: `no onuli`（`mi no onuli ito mita.` = 肉だけを食べるわけではない）。
- この規則に含めないもの: 回数（一度・三回）、不定の場所（どこか・somewhere）、A も B も。

### どのくらい・どこか・A も B も（v0.34 確定、提案028）
- **程度の疑問**: `aua` + 形容詞・副詞。`li pio aua wawe ka?`（How tall is he?）、`tu aua opi iko ka?`（How often do you go?）、`tu pasu mato aua lote taima ka?`（How long did you wait?）。
- **どこか**: `some pupaka` + 前置詞。`mi pasu iko tote some pupaka.`（どこかに行った。somewhere）。疑問の anyone・anything・anywhere は `somena`・`sema`・`some pupaka`（どれでもよい、の `awa`・`aja` ではない）。
- **A も B も**: `pope` A `e` B。`pope li e mi pasu komo.`（彼も私も来た）。ない が付くと「どちらも〜ない」（`pope li e mi pasu no komo.`。neither A nor B）。
- この規則に含めないもの: 人名・国名、話しことばの文末（〜よ・〜ね）。

### 話しことば・受け身の直し方・義務と推量（v0.36 確定、提案030）
新しい語は作らない。
- **文末の気持ち**（〜よ・〜ね・〜な・〜わ・〜んだ・〜の）は訳さない。〜の？・〜かな・〜かしら は疑問（`ka?`）。僕・俺 = `mi`、君・お前 = `tu`、子供たち = `mene silupa`。
- **受け身は能動文に直す**: した人（人に・〜によって・by）を主語にする。`tuka pasu piwo li.`（彼は犬に噛まれた。He was bitten by a dog）。いなければ `somena`。`somena pasu puimo temeta inute ila …`（寺は…年に建てられた）。
  持ち主の受け身は、持ち主を目的語の前に置く: `somena pasu satilo mi waleka.`（私は財布を盗まれた）。「に」が物や事なら `atute`: `somena tilo li atute pulomisa.`（彼は約束に縛られている）。〜てある は `somena pinu apelo tola.`（ドアが開けてある）。
- **義務・助言・推量**: 〜なければならない・〜必要がある・〜に違いない = `masi`、〜べきだ・〜方がいい・〜はずだ = `sati`、〜かもしれない = `mei`、〜はずがない = `kani no`（〜する必要はない は、v0.54 で `no nijo` に変えた）。どれも副詞の位置（法の副詞）。
- **人に〜してほしい**: `wonuto` + 人 + `tote` + 動名詞（使役と同じ並び）。`mi wonuto tu tote komona.`（君に来てほしい。I want you to come）。let は `koso`、allow・help・force も同じ並び。
- **相手のない 〜てほしい・〜てもらいたい** = `tu` を補う: `wonuto tu tote komona.`（来てほしい）。疑問は `mi`: `wonuto mi tote komona ka?`（来てほしいですか）。補わないと「〜したい」（`wonuto komona`）と同じ形になるため（提案060）。
- **〜が得意・苦手** = `pio sukile atute`・`pio unise atute` + 名詞（good at・bad at と同じ）。**〜せずにはいられない・can't help 〜ing** = `kani no` + やめる + 動名詞: `mi kani pasu no alujo lapona.`（笑わずにはいられなかった）（提案060）。
- **私のもの・mine・Tom's・誰のですか** = 持ち主 + `sina`: `iliu pupa pio mi sina.`（この本は私のだ）、`iliu kala pio kua sina ka?`（この車は誰のですか）、`mi teka pio moli lase tanute tu sina.`（bigger than yours）。`iliu pio mi.` は「これは私だ」（提案061）。
- **ある日・ある人** = `pa` + 名詞: `li pasu tepato pa teia.`（ある日、出かけた）。**There must be N** = N + 助動詞 + `alo`: `misupa masi alo.`（誤りがあるに違いない）（提案061）。
- **濡れた・破れた・乾いた** = `pasu pekomo` + 形容詞（〜になった）。**興奮した・感動した・満足した・がっかりした** = `pasu pio` + 形容詞。「疲れた」は今の状態で `pio tilete`（提案061）。
- **〜ても・even if**: `oluto`（〜のに と同じ）。`oluto lena pao, mi iko.`（雨が降っても行く）。
- **〜ないで・〜ずに・without ~ing**: `wipate` + 動名詞。`mi pasu iko wipate itona putika.`（朝食を食べないで行った）。
- **雨が降る・It rains**: `lena pao.`、雪が降る = `sunoa pao.`。英語の it は訳さない。
- **〜と**（春になると）は `wenute`。
- この規則に含めないもの: 〜そうだ・〜らしい・〜ようだ、もう〜ない、疑問詞 + ても（どこに行っても）。

### 日常の言い回し（v0.38 確定、提案032）
- **動作の名詞は動名詞**: 運転ができる = `kani tulao`、the smell = `sumeona`。名詞の語を別に作らない。
- **〜ようだ・look・seem** = `simo` + 形容詞・名詞・動名詞（`li simo tilete.`）。**〜そうだ（伝え聞き）** = `lisu juo` + 節（`lisu juo lena pao.`）。
- **変化と状態**: 怒った・got angry = `pekomo` + 形容詞、疲れている = `pio` + 形容詞。見つかった・決まった（する人を言わない自動詞）= `somena` を主語にする（`somena pasu paino kia.`）。
- **名詞にかかる前置詞句**は、名詞の後ろに置く: `pupa onute tesuka`（机の上の本）、`sita pulomute li`（彼からの手紙）。
- **〜が〜だ（二重の主語）**: 象は鼻が長い = `eleka nosa pio lote.`、友達が多い = `oto mene pulena`、歌が上手だ = `pio sukile atute soma`。
- **比べる**: ずっと = `suti` を `moli` の前（`suti pio moli lase`）、差の量は文の最後（`sula pio moli ole tanute mi te ila.` = 三歳年上）、もっと多くの N = `moli` + N、より速く = `moli pasuti tanute …`。どちらが好き = `laiko wata ka`。
- **限る・終わり**: 〜しか〜ない・nothing but = `onuli`、もう〜ない・no longer = `naui no`。
- **立場・原因**: 〜として・like a N = `kasolu` + N、〜にとって = `pote`、〜のせいで・because of = `pikosu` + N、昔は〜した・used to = `poluli pasu`。
- **too … to・enough to**: `pote` + 動名詞（`li tui pio jowe pote ikona.`）。**It is … to 〜・To 〜 is …** = 動名詞を主語にする（`sutukona pio ime.`）。
- **could**: できた = `kani pasu`、could be（かもしれない）= `mei`、もし〜なら〜できる = `kani wutu`。**I wish** = `weso` + 節（節に `wutu`）: `mi weso mi wutu pio lise.`
- **呼びかけ**は文の頭に置き、読点で切る（`Tomu, mi pio wuje.`）。謝ってから話す = `moke, …`。**感嘆文** = `peli` + 形容詞 + `!`（`tu peli pio kaie!`）。
- **「に」の目的語**: 会う・乗る・入る・触る・参加する などは、前置詞なしの目的語（`mito li`、`laio puwa`）。
- **多義の動詞・熟語**は、意味の動詞1つに直す（電話をかける = `pono`、give up = `ajato`）。合う動詞が辞書にないときは、訳さずに見せる。
- **世紀** = 単位 + 数（`senuka pa pulu ja` = 19世紀）。**2:30** = `ula to minuta te pulu`。**長い間** = `lote taima`（前置詞なし）。
- この規則に含めないもの: 名詞だけの文（〜たり〜たり、疑問詞 + ても、instead of・in front of は提案033で決めた）。

### 前置詞の残り・数の範囲・譲歩（v0.39 確定、提案033）
- **〜以外・except** = 前置詞 `etete`: `ewa etete Tomu pasu komo.`（トム以外はみんな来た）。
- **〜の前に（場所）** = `atute N pukona`（`atute usa pukona` = 家の前に）。時間の「前」は `pipolu` のまま。**〜の代わりに** = `kasolu N suwuka`（動名詞も置ける: `kasolu siona tipia suwuka`）。**〜に沿って・〜の隣に** = `pesate`。
- **数の範囲**: 約 = `luwi` + 数、ほぼ = `elumi` + 数、より多い = `moli tanute` + 数、未満 = `lese tanute` + 数（どれも数の前）。以上・少なくとも = 数 + `o moli`、以下・多くても = 数 + `o lese`（その数を含む。`te o moli mana` = 3人以上、`te o moli ula` = 3時間以上）。
- **〜ても（疑問詞つき）** = `oluto` + 節。疑問詞は `awa`（誰）・`aja`（何）・`epule pupaka`（どこ）・`peli`（どんなに）にする: `oluto awa komo, mi putu no iko.`（誰が来ても行かない）。whenever = `wenute … aloi …`。
- **〜ば〜ほど** = `ipu` + `moli` の節、`moli` の節（`ipu tu moli ito, tu moli wonuto.`）。
- **AとBのどちら** = `wata A o B` を1つの名詞として置く（`wata Tokio o Osaka pio moli lase ka?`）。
- **〜たり〜たり** = `e` でつなぐ。**〜てもむだだ・It's no use 〜ing** = 動名詞 + `pio usule`。**〜によると** = N + `juo` + 節。**まるで〜のように・as if** = `kasolu` + 節。**〜をください** = `pilisu, eno N tote mi!`。
- **否定と、進行・完了の順** = 時制 → 相 → `no` → 動詞（`li pasu konu no neo.` = 寝ていなかった）。**まだ〜ていない・not … yet** = `jeti pinu no`（`jeti pinu no ito.`）。
- この規則に含めないもの: 〜たまま、名詞だけの文、数のあと以外の「〜くらい」。

### 並べ方・問いの語順・時間のかかり方（v0.40 確定、提案034）
- **A, B, and C** = 全部を `e` でつなぐ（`mene apa e mene panama e mene olana`）。形容詞の並び（`wawe e take e piete`）、節の並びも同じ。「または」は `o`。
- **目的語が2つの動詞**（give Tom a book）= 動詞 + 物 + `tote` + 受け手（`Tomu pasu kipo some pulaua tote Meali.`）。**told 人 that 節** = `juo` + 節 + `tote` + 人。
- **〜までに・by** = `pipolu`（`pipolu moloa`）。**今度・次に** = `nete taima`。**〜するべきだった・should have** = `sati pasu`。
- **入れ物で数える** = 数 + 入れ物 + 中身（`pa kalasa jeta` = コップ一杯の水）。
- **時間がかかる・take** = `teko` + 時間（+ `pote` + 動名詞）: `teko pa pulu minuta.`、どのくらい = `aua lote taima`。
- **座る・立つ・掛ける・置く・書く の「に」** = 面に触れるもの（椅子・床・壁・紙など）は `onute`、それ以外は `atute`。**人と一緒の「と・で」** = `witute`（`witute pamipa` = 家族で）。
- **〜ませんか（誘い）** = `misu … !`。**おめでとう** = `ape` + 名詞（`ape liluta!`）。

### 場所の言い方・あいさつ・色（v0.41 確定、提案035）
- **店・学校・機械などの名**は、ある語を並べる（左が右を修飾）: `pupa sopa`（本屋）、`mupa kekisa`（映画館）、`ile sukula`（高校）、`lonuna masina`（洗濯機）。
- **色の名** = 形容詞（`suka pio kume.` = 空は灰色だ）。名詞として言うときは `kolola`（色）を添える（`pulue kolola pio suke.` = 青が好きだ）。
- **〜おきに・every** = `epule` + 数 + 単位（`epule pa pulu pe minuta`）。**〜の外で** = `atute N utuwa`。
- **すすめる言い方**（〜はいかが・Would you like）= `tu wonuto … ka?`。**従属節のあとの命令**は、主語を置かない（`ipu tu pio tilete, neo!`）。
- **あいさつのあとに文が続くとき**は、2つの文に分ける（`mi pio moke. toiwa pio wela ka?`）。決まった形は提案035 §2。

### は が目的語の文・させる・目的の なる（v0.42 確定、提案036）
- **〜は〜が＋他動詞**は、した人を主語にする: この本は母が書いた → `mama pasu kako iliu pupa.`。英語が話せる・彼が好きだ の が は目的語のまま。閉まる・開く のような自動詞は、は の語が主語（`sopa kuloso atute ula ja.`）。
- **〜て でつないだ節**にも、後ろの節が過去なら `pasu` を付ける（§10.3.1）: `pasu liko jeta, e pasu neo.`（水を飲んで寝た）。
- **目的語を問う who・whose** = 目的語の位置に `kua`・`kua + 名詞`（`tu pasu mito kua ka?`、`tu pasu loto kua pupa ka?`）。
- **〜させること** = `kosona` + 人 + 形容詞、または `tote` + 動名詞（`mi wonuto kosona li ape.`、`mi wonuto kosona li tote ikona.`）。
- **〜になるために・〜になること** = `pote pekomona …`・`pekomona …`（`li konu sutuko pote pekomona toka.`）。

### 名詞を前から飾る動詞の形・引用の中の理由と条件（v0.56 確定、提案051）
- **寝ている赤ちゃん・the sleeping baby** = 関係節: `pepa ta li neo`。**割れた窓を人のしたことと言うとき・the broken window** = `winuta ta somena pasu puleko ta`。自分でした動作（fallen・retired・escaped・married）は `ta li pasu …`: `titusa ta li pasu lemilo`（a retired teacher）。
- **使いみちを表す -ing** = 動名詞 + 名詞: `matona luma`（a waiting room）、`lonuna masina`（a washing machine）。
- **引用の中の理由・条件**: 中身の主節を先に、理由・条件をあとに置く。`omo li no komo, pikosu li pio wuje.`（彼は忙しいから来ないと思う）、`omo mana taso, wenute li pekomo lise.`（金持ちになると人は変わると思う）。
- **〜のに驚く・怒る・感心する** = `pikosu`: `pikosu pasu paso, pio sulupe.`（合格したのに驚いた）。逆接の「のに」は `oluto` のまま。

### 〜したいこと・好きと嫌い・期限の「で」（v0.63 確定、提案058）
- **見たい映画・話したいこと** = したいことの相手: `mupa ta wonuto siona ta`、`sina ta wonuto tokona ta`。主語があれば `ta` のあとに置く（`mupa ta mi wonuto siona ta` = 私が見たい映画）。**会いたい人** = `mana ta wonuto mitona tote ta`。「行きたい人」は、したがる本人なので `mana ta li wonuto ikona`。
- **彼は犬が好きだが、私は嫌いだ** = `li laiko tuka, patu mi amo tuka.`。「は」が人なら主語で、相手は前の文と同じ。**犬は好きだが、猫は嫌いだ** = `laiko tuka, patu amo kata.`。
- **2週間でやる・三日で終わる** = `inute`: `topo inute to wika`。終わるまでの長さは、いつも `inute`。
- **A は〜と思っている** = 「は」の人が思う: `pama konu omo tui pio supe.`（父は、遅すぎると思っている）。
- **whether S が主語** = 節 + `ka`: `li komo ka no pio ime.`（It doesn't matter whether he comes.）。
- **the matter** = 何かが起きた（`Something is the matter with him.` = `sema pasu apo tote li.`）。事柄の matter は `pulopa`。**order soup** = `meko oleja pote suma`、人に命じる order は `olo`。**find O ADJ** = O が〜だと分かる: `mi pasu paino pupa pasu pio tipike.`。

### 数の付いた名詞の並び（v0.62 確定、提案057）
- **車2台とバイク1台** = 2台の車と1台のバイク: `to kala e pa jotola`。**コーヒー2つと紅茶1つください** = `pilisu, eno to kupa e pa tia tote mi!`。
- **2本のペン** = `to pena`。数え方の語（本・台・匹…）は訳さない。

### 品物の「高い」・並んだ動詞の「のを見た」（v0.61 確定、提案056）
- **品物が高い** = 値段が高い: `iliu kala pio ekepe.`（この車は高い）。山・建物・木は `ile` のまま。
- **A が V ながら W するのを見た** = `pasu sio li sino e li tanuso.`。**A が V して W するのを手伝った** = `pasu elupo mama pote kukona, e pasu elupo mama pote kulenona.`。
- **比べる両方が関係節の名詞**のときも、主語は は の前の名詞: `pupa ta li pasu kako ta pio moli inime tanute pupa ta mi pasu kako ta.`。

### お礼・お祝いの理由、よく＝しばしば（v0.60 確定、提案055）
- **N をありがとう** = `mi tanako tu pote N`、**N おめでとう** = `mi selepo tu pote N`: `mi tanako tu pote tela.`（お電話ありがとう）、`mi selepo tu pote malona.`（ご結婚おめでとう）。
- **よく** = 回数なら `opi`、程度・上手さなら `poni`: `li opi liko kupa.`（よくコーヒーを飲む）、`li poni toko emula.`（英語をよく話す）。**〜しがちだ** も `opi V`。
- **以前ほど A でない** = 以前はもっと A だった: `li poluli pasu pio moli ilupe.`。

### 引用が2重の文・N倍の大きさ・N割引き（v0.59 確定、提案054）
- **A は S と思ったと言った** = 言った人と思った人は同じ: `Tomu pasu juo li pasu omo Meali komo.`。主語がなければ、どちらにも補わない: `pasu juo pasu omo Meali komo.`。
- **A は B の N倍の大きさ・長さ・広さ・重さ・値段だ** = B より N倍 大きい と同じ: `iliu peka pio to taima seme lase tote teliu peka.`。
- **N割引き** = N0パーセントの割引: `pa pulu pepuka tiwuka`（1割引き）。
- **文頭の Boiled eggs …** も、the broken window と同じ関係節: `mene eka ta somena pasu poiwo ta pio kute.`。

### 名前・義理の家族・雨が降る（v0.58 確定、提案053）
- **義理の母・mother-in-law** = `malona` + 家族の語: `malona mama`・`malona pama`・`malona pulata`（義理の兄弟）。
- **Mr.・Ms.・Dr. のあとの語**は、いつも名前（音にする）: `mi pasu mito Ilu.`（I met Mr. Hill.）。敬称そのものは訳さない。
- **雨・雪 が降る** = `pao`。`teseno`（降りる・descend）は、人や乗り物に使う。

### 似た形の言い分け（v0.57 確定、提案052）
- **もう少しで・危うく 〜するところだった** = `noki pasu V`: `li noki pasu taio.`（彼は危うく死ぬところだった）。英語の nearly は `noki`、almost は、これまでどおり `elumi`。
- **is broken（だれが壊したか言わない）** = `sanelo`: `loka sanelo.`。by があれば、その人を主語にする: `Tomu pasu puleko winuta.`。
- **事故・地震・問題 が起きる** = `apo`、**人が起きる** = `oko`: `akika pasu apo jesutea.` / `li pasu oko atute ula se.`。
- **人を迎えに行く・pick me up** = `iko pote welukona`、**物を拾う** = `piko`。
- **be used to V（手段）** = `somena juso N pote Vna`、**used to V（昔の習慣）** = `poluli pasu V`、**be used to Ving（慣れ）** = `pinu atijo tote Vna`。
- **わけだけの文** = `pikosu …`: `pikosu pama teli pasu konu woko.`（父がそこで働いていたからだ）。**〜ないように。** で終わる文は禁止: `no tumupo!`。

### 関係節の補い・否定の と・誰も〜ない（v0.43 確定、提案037）
- **〜ないと思う・〜ないと言う**は、否定の文が中身になる: 彼は来ないと思う → `omo li no komo.`。思う・言う などが続かない「〜ないと」は条件（`ipu ewi no iko, telo.`）。
- **私は誰も〜ない・誰にも・誰とも** = `awa` を目的語や前置詞の後ろに置く: `mi no mo awa.`、`li pasu no toko witute awa.`。
- **〜たら + 過去の文** = `wenute`: 起きたら雪が積もっていた → `wenute pasu oko, sunoa pasu konu akamo.`。
- **受け手のある関係節** = 空いた所に `ta`、受け手は `tote`: the book you gave me → `pupa ta tu pasu kipo ta tote mi`。名詞のあとの -ing（the man standing …）は who is を補って `mata ta li tato …`。
- **〜しようと思う** = `pulao` + 動名詞、**〜しようとする** = `tolo` + 動名詞。**一日中・一晩中** = `ose teia`・`ose naita`。

### 前の節の主語・A か B・知りたい（v0.44 確定、提案038）
- **X は Y が 〜する まで・前に・とき・ので・たら**: Y が前の節の主語、X が後ろの節の主語。私は彼が来るまで待つ → `utilu li komo, mi mato.`。頭が痛い・猫が好き・お金がある の が は、これまでどおり。
- **物の様子のあとに、人がすることが続く**とき、物は後ろの節の主語にしない: 空は暗いので、家で本を読む → `pikosu suka pio take, loto pupa atute usa.`。この服は高いから買わない の服は、後ろの節の目的語。
- **A か B** = `A o B`、**A ではなく B** = `no pio A, patu … pio B`。**〜か知りたい** = `wonuto mona … ka`。**N のように V** = V + `kasolu N`。
- **二日に一回・一日おきに** = `pa taima epule to teia`。**もう一杯** = `aki … pa kapa …`。**〜してから今まで（since + 節）** = `aputi` + 過去の節。

### 節のつなぎと、述語に付く語（v0.45 確定、提案039）
- **名詞の述語にも、時・場所・期間を付ける**。置き場所は、動詞の文と同じ文の最後: `li pasu pio sutua te ila pipolu.`（三年前、彼は学生だった）、`li pio toka atute Tokio.`（彼は東京で医者だ）。
- **〜たため** = `pikosu`、**〜限り・as long as + 節** = `wailu`、**〜たびに** = `wenute …, … aloi`、**〜と聞く** = `oo` + 節。
- **〜たい + 名詞・what I want to V** = 動名詞のあとに空いた所の `ta`: `sina ta mi wonuto puona ta`（私が買いたいもの）。
- **X は（X の家族）が N だ** = 彼の父 のようにつなぐ: 彼は父が医者だ → `li pama pio toka.`。
- **〜に褒められたい・want to be praised by X** = する人に頼む形: `Meali wonuto Tomu tote pelesona li.`。使役に たい・つもり が付くときは `wonuto kosona …`: `Tomu wonuto kosona Meali tote ikona.`。
- **行かされた・食べさせられた** = させた人を主語にした `koso`（いなければ `somena`）: `somena pasu koso mi tote sinona soma.`。
- **〜なさいと言う** = 間接命令（`sati`）: `titusa pasu juo misu sati moli loto pupa.`。

### 持ち主のかかる節と、文の中の疑問（v0.46 確定、提案040）
- **目が青い猫・a cat whose eyes are blue** = `kata ta li aia pio pulue`。`ta` のあとの `li` が、かかる名詞を受ける。場所と時は `atute ta`: `pupaka ta mana pio mene atute ta`（人が多い所）。
- **友達が多い人** = `mana ta li oto mene pulena`。
- **雨の日は、…する** = `… atute lena teia`。
- **What do you think he read?** = `tu omo li pasu loto wata ka?`。疑問の語は節の中に置き、`ka` は文の最後に1つだけ置く。
- **〜かは秘密だ・It depends on what …** = 節 + `ka` を、そのまま主語や前置詞の目的語にする: `li pasu puo wata ka pio sekala.`、`li tepepo onute li pasu puo wata ka.`。
- **half as big as X** = `alema seme lase tote X`、**X の二倍 V する** = `V to taima seme tote X`、**〜することが多い** = `opi`。

### 敬語と、だけ・さえ（v0.46 確定、提案041）
- **お待ちになる・お持ちします・お持ちですか** = ふつうの動詞と同じに訳す: `titusa konu mato.`（先生はお待ちになっています）。丁寧さは、文の形に出さない。
- **X だけが V・Only X V** = `X onuli V`: `Tomu onuli pasu komo.`。
- **さえ・even** = `olusi`: `silupa kani olusi topo li.`（子供でさえできる）。

### 並んだ動詞にかかる助動詞（v0.47 確定、提案042）
- **できる・しなければならない・べき・can・must・will**、進行・完了の印は、並んだ動詞の全部にかかる。節ごとにくり返す: `li kani loto, e li kani kako.`（彼は読んだり書いたりできる）。
- **したい・つもり・want to・like to** は、動名詞を `e`・`o` で並べる: `mi wonuto itona e neona.`（食べて寝たい）。
- **can't A or B** = `kani no A, e … kani no B`（どちらもできない）。
- **A て B するな・B てはいけない** = B だけを禁じ、A は `aputi` + 動名詞: `no tulao aputi likona!`（飲んで運転するな）。
- **A か、B する** = `A, o B`。**A か B か 分からない** = `A o B ka`: `mi no weko iko o no iko ka.`。
- **〜なくなった** = `naui no V`: `silupa naui no ito weja.`（子供が野菜を食べなくなった）。

### 「で」の分け方と、分詞で始まる文（v0.67 確定、提案062）
- **道具・材料・中身の「で」** = `witute`: `li pasu kato pana witute naipa.`（ナイフでパンを切った）、`luma pio pule witute mana.`（人でいっぱい）。
- **わけの「で」・die of・because of** = `pikosu` + 名詞: `li pasu taio pikosu nanuka.`（癌で死んだ）。
- **値段の「で」** = `pote`: `puo pupa pote pe tokapa.`（5ドルで本を買う）。
- **場所・乗り物・電話・言語の「で」** = `atute`（変わらない）。**材料から作る** = `somena meko N pulomute 材料`。
- **日曜日でも・even on Sunday** = `olusi`: `li olusi woko onute sunuta.`
- **How many + 名詞 + 動詞** = `aua mene mana pasu komo ka?`（主語の位置に置く）。受け身は `somena pasu kilo aua mene mana ka?`。
- **分詞で始まる英文**は節にする: `wenute`（とき）・`wailu`（間）・`pikosu`（わけ）・`aputi`（having + 過去分詞）。
- **私は〜しよう** = `mi putu` + 動詞。**N に M が与えられた** = `somena pasu kunano M tote N`。

### 言いかえの表と、強調の文（v0.68 確定、提案063）
- **辞書にない言い方**は、同じ意味の辞書の言い方に読みかえて訳す: 帰国する → 国に帰る = `letulo tote kanuta`、restroom → toilet = `toiwa`。細かい違いは消える。
- **〜したのは X だ**（人）= `mana ta li … ta pio X`: `mana ta li pasu kako teliu pupa pio Tomu.`
- **〜する才能・権利がある** = `alo pote V-na`、**〜する時間だ** = `pio taima pote V-na`、**It's time S 過去** = `pio taima ta S V ta`（過去にしない）。
- **N歳で死ぬ** = `taio atute N ila`、**順番に・次々に・one after another** = `inute jewuna`、**〜に逆らって** = `amete`、**〜かのように** = `kasolu` + 節。
- **asked when she would come**（時制を合わせた would）= `putu`: `li pasu asuko li putu komo atute wena ka.` 仮定の would は `wutu` のまま。
- **Why he left is a mystery.** = `awa no mo … ka`、**No other N is as A as X.** = `X pio mosi A N`。

### 活用と文末の形（v0.69 確定、提案064）
- **〜そう**（元気そう・雨が降りそう）= `simo` + 形容詞・動名詞: `lena simo paona.`
- **〜た方がよかった / 〜なければよかった** = `sati pasu V` / `sati pasu no V`。
- **確かさの語は引用の中にも置く**: `omo li masi pio wuje.`（忙しいに違いないと思う）、`li pasu juo selu mei pio miwe.`（元気かもしれないと言った）。〜だろうと思う には `putu` を付けない（前からの決まり）。
- **〜ことになっている・be supposed to・was going to** = `pulao V-na`、**〜ふりをする** = `puweto selu …`、**〜かどうか疑う** = `teto … ka`。
- **さもないと** = 命令のあとで文を切る: `ulo! ipu no topo li, telo.` **X なくして Y はない** = `ipu X no alo, Y no alo.`
- **困ったことは〜だ・The trouble is that** = `pulopa alo.` + 次の文。
- **残っている・be left** = `lemeno`（左の `lope` ではない）。**よく売れる** = `somena poni selo N`。
- **彼女は歌が上手だと思う** の「思う」は話し手: `mi omo li pio sukile atute soma.`

### 複合動詞と、よく残る言い方（v0.70 確定、提案065）
- **辞書にない複合動詞**は、近い意味の動詞で読む: `somena pasu puleko nuila.`（建物は取り壊された）。取り戻す = `aki ojopo`、泣き出す = `sutato kulaiona`。辞書にある語はその語を使う。
- **出身** = `pasu komo pulomute N`、**独身** = `no malo`、**〜し忘れる** = `poko V-na`、**〜を買いに行く** = `iko … pote puona N`。
- **〜へようこそ** = `misu weluko tu atute N.`
- **〜まい** = `putu no V`、**〜まいとする** = `poso no V-na`。
- **despite・in spite of** = `oluto` の節にする: `misu pasu tepato, oluto lena pasu alo.`（雨にもかかわらず出かけた）。
- **be aware of / dependent on / reluctant to / apt to** = `mo` / `tepepo` / `no wonuto` / `opi V`。

### 訳に残る語の言いかえ（v0.71 確定、提案066）
- **辞書に近い意味の語がある漢字の語**は、その語で読む: 拳銃 → `kuja`（銃）、給料日 → `solala teia`（給料の日）、延長された → `somena pasu ekeko …`（延ばされた）。
- **近い語に寄せると意味が変わる語**（聖書・満月・監視 など）は言いかえず、訳せない語として残す。
- **全 + 名詞** = `epule` + 名詞: `epule mamuma`（全人類）。
- **safe** は、開ける・中に入れる物のときだけ金庫 `sutula`: `li pasu apelo sutula.`。`li pio sape.`（It is safe）はそのまま。

### 訳せないときの言いかえと、会話の言い方（v0.72 確定、提案067）
- **訳せない文だけ**、近い言い方に直してもう一度訳す。そのまま訳せる文には使わない。
- **〜してはいけない・be not allowed to** = `masi no`: `mi masi no tepato.`（I'm not allowed to go out）。`kani no` は「できない」だけ。
- **自分で・一人で** = `aloni`: `aloni pasu meko.`（自分で作った）。**別々に** = `sepapi`。
- **大声で・小声で** = `witute`: `toko witute lase pisa`。
- **あとで**は文の途中でも `moli leti`: `mi moli leti seno tokema.`（私は資料を後で送ります）。
- **役所・市役所** = `sima opisa`、**満月** = `pule muna`、**あらためて** = `aki`。
- **お疲れ様です**（会ったとき）= `kelosu`、**お疲れ様でした**（帰るとき）= `mi tanako tu`。
- **日や物が主語の fine・大丈夫** = `pio oke`。`miwe`（元気な）は人だけ。
- **先月送っています**（過去の日 + 〜ています）= `pasu`。
- **be off・仕事が休み** = `no woko`。**ちょうど〜したところ・just + 過去** = `naui pasu`。

### 同じくらい・〜のに と、残っていた言い方（v0.73 確定、提案068）
- **動詞の「同じくらい」** = `seme` + 副詞 + `tote` + 基準: `li lano seme pasuti tote mi.`（彼は私と同じくらい速く走る）。
- **X と同じ + 名詞** = `seme` + 名詞 + `tote` X: `wonuto ikona atute seme sopa tote sese ila.`（去年と同じ店に行きたい）。
- **〜たら・〜ば … のに** = 両方の節に `wutu`: `ipu wutu no pio pue, wutu puo kala.`（貧しくなければ車を買うのに）。過去のことは `wutu pinu`。
- **〜さ**（名詞が辞書にないとき）= `piona` + 形容詞: `piona wome`（暖かさ）。
- **It's my fault** = `mi pasu koso li`。**Why don't I …?** = `mi sati … ka?`。
- **する人が文にない受け身**は `somena` のまま: `somena masi kelo pepa.`（The baby must be taken care of）。
- **辞書にない長い語**は、辞書にある語に分けられるとき、分けて読む。
- 言いかえて訳した文は、翻訳機の画面に、どう言いかえたかを出す。

### 記号つきの名前と、会話に残っていた形（v0.74 確定、提案069）
- **A社・Company B・Course C・Plan A** = 種類の名詞 + 文字: `komapa A`、`komapa B`、`kusa C`、`puloa A`。文字は音に直さず、そのまま書く（B と P の区別が消えるため）。**Aさん・Mr. A** は文字だけ: `pasu mito A.`
- **年末・年始・月末・月初** = `ila enapa`・`ila pekina`・`monata enapa`・`monata pekina`。「〜に」は `atute`: `letulo atute ila pekina.`（年始に帰ります）。
- **そう + 動詞**（そう思う・そう祈る）= `li` を目的語に: `mi olusi konu pito li.`（私もそう祈っている）。
- **〜ように要求する・忠告する・指示する・合図する** = 頼む（`tano`）・勧める（`lekopo`）・命じる（`olo`）・言う（`juo`）+ 人 + `sati` + 動詞: `titusa pasu olo mi sati lesuno.`（先生は私に休むように指示した）。
- **〜と比べて + 形容詞・compared to** = 比べる形: `li moli pio kole tanute sese ila.`（Compared to last year, it is cold）。
- **We are all set** = `misu pio lipe`。

### 節のつなぎと、逆の意味になりやすい形（v0.75 確定、提案070）
- **〜とは限らない** = `no suli`: `no suli iko.`（行くとは限らない）。**〜ないとも限らない** = `mei`: `mei iko.`
- **〜しなくてもいい・don't (really) have to** = `no nijo` + 動名詞: `mi no nijo ikona.`。`masi no`（〜してはいけない）にしない。
- **どちらも〜ない** = `iliu mene sina no …`。**Nobody doesn't …** = `ewa …`。二重の否定は使わない。
- **would rather not** = `no wonuto` + 動名詞。**〜ないでほしい** = `no wonuto` + 人 + `tote` + 動名詞: `no wonuto tu tote ikona.`
- **人が〜てと言った・人に〜てと言われた** = 人 + `pasu juo sati` + 動詞: `mama pasu juo sati apelo winuta.`（母が窓を開けてと言った）。言った人を必ず主語にする。
- **名詞 + でしょう・だろう** = `putu pio` + 名詞: `sula putu pio sutua.`（妹は学生でしょう）。
- **〜そうなので・〜らしいけど** = 理由・逆接のつなぎのあとに `lisu juo`・`simo`: `pikosu lisu juo tulena pio jame, pasu letulo tote usa.`（電車が遅れたそうなので、家に帰った）。
- **〜たままにする・〜っぱなしにする** = `…, e pasu no taso`（…て、変えなかった）。
- **四十代・in one's forties** = `oto luwi ku pulu ila`（四十歳くらい）。
- **everyone's・nobody's + 名詞** = 代名詞 + 名詞: `ewa pulena`（みんなの友達）。It's nobody's fault は動詞を否定する: `li no pio awa polosa.`

### つなぎの語で始まる疑問文と、頼みの疑問文（v0.76 確定、提案071）
- **But can you …? / Or should we …?** = つなぎの語 + 疑問文: `patu tu kani suwimo ka?`、`o tu kani iko ka?`
- **A か、それとも B か** = `A, o B ka?`: `tu naui putu ito, o tu putu mato ka?`（今食べますか、それとも待ちますか）。`ka` は最後に1つだけ置く。
- **〜てくれる？・〜てくれない？** = `tu kani … ka?`（頼み）。「どうして〜てくれないの」は否定のまま: `waia no pipo ka?`
- **〜はありませんか・〜を知りませんか** = 肯定の疑問: `moli site luma alo ka?`（もっと安い部屋はありませんか）。
- **must be + 形容詞（〜に違いない）** = `suli pio`: `teliu suli pio aluke.`（大変に違いない）。義務の must は `masi`: `tu masi pio kalepe.`
- **A かどうかは B による** = 2つの文に分ける: `mi no mo li putu komo ka. li tepepo onute weta.`
- **〜たまま（状態）** = `jeti konu` + 動詞: `laita jeti konu sipo.`（電気がついたままだ）。
- **二割** = `to pulu pepuka`（20パーセント）。

### 順番の then・苦手・必要（v0.77 確定、提案072）
- **A, then B（〜して、それから）** = 2つの文に分ける: `misu pasu ito tinepa. misu pasu neo aputi teliu.`（夕食を食べた。そのあと寝た）。`jame` は「遅れた」なので、「それから」には使わない。
- **それなら（Oh, then …）** = `inute teliu kawa`（その場合）: `misu putu no iko inute teliu kawa.`
- **物や生き物が苦手だ** = `no laiko`（好きではない）: `mi no laiko kata.` 技能が苦手なときは `unise`: `mi pio unise atute masa.`
- **物や時間がいる（必要だ）** = `pio nese`: `olima pio nese inute wikepa.`（週末に休みがいる）。
- **〜てくれてよかった** = わけ + `pio kulate`: `pikosu sula pasu komo, pio kulate.`（姉が来てくれてうれしい）。
- **1語の形容詞がないもの**（legal・unknown など）= `ta` の節: `li pio ekupa ta li pio laie atute loa.`

### that 節をとる動詞・時制の一致・負ける（v0.78 確定、提案073）
- **agree / argue / deny / confirm / recommend / regret などの that 節** = say・think と同じ形で、節をそのまま置く: `li pasu akulo puloa pasu pio kute.`（計画は良いと、彼は同意した）。
- **mention / note / joke の that 節** = `juo`: `li pasu juo li sula lipo atute Kioto.`
- **hoped / swore / expected … would** = 主の動詞は `pasu`、節は `putu`: `li pasu opo li putu wino.`（勝つことを望んだ）。`wutu` は仮の話だけに使う。
- **〜ないうちに** = `pipolu` + 動詞（否定をつけない）: `pipolu sijo, ito!`（冷めないうちに食べて）。
- **〜するのが好きな人** = `mana ta li laiko` + 動名詞: `mana ta li laiko tiwona pika`（絵を描くのが好きな人）。
- **試合や戦争に負ける** = `laso`: `misu pasu laso kema.` 物をなくすときは `luso`: `li pasu luso li kia.`
- **〜してから長い時間がたった** = `lote taima pasu paso, aputi …`: `lote taima pasu paso, aputi misu pasu mito.`

### 関係節の中の副詞・動名詞の主語・〜ていない（v0.79 確定、提案074）

- **決して〜しない人・いつも〜する人** = 副詞は関係節の中に置く。`li pio mata ta li nepi juo lija.`（He is a man who never lies.）主の文に置く `li nepi pio mata …` は「男だったことがない」の意味になる。
- **動名詞にかかる副詞** = 動名詞のすぐ後ろ。`okona ewi pio kute.`（早く起きるのはよい）、`itona tui pio male.`（食べすぎは悪い）。
- **だれが〜かは大切ではない** = `mana ta li wino no pio ime.`（勝つ人は大切ではない）。
- **最近・しばらく・三日間 + 〜ていない** = `pinu no`（`leseni pinu no mito li.` = 最近、彼に会っていない）。`konu no` は「いま〜しているところではない」（`lena konu no pao tuteia.` = 今日は雨が降っていない）。
- **静かにしなければならない** = `masi pio kue`。`koso kue` は「静かにさせる」。

### 階・順番の名詞にかかる形・〜できそうだ（v0.80 確定、提案075）

- **二階の店** = `sopa onute pupula semuna to`（二階にある店）。一階は `pupula semuna pa`。`ito atute kapepa onute pupula semuna to.`（二階の食堂で食べる）。
- **二番目の部屋の窓** = `luma semuna to winuta`。順番の語（`semuna` + 数）は、もとの名詞のすぐ後ろに置いたまま、持ち主として前に置く。
- **行けそうだ・使えそうだ** = `omo kani` + 動詞（行けると思う）。**行けそうにない** = `omo kani no iko.`
- **駅に止まらず通過する** = `no sutopo`。`paso` は、過ぎる物があるときに使う: `tulena paso nete sutea.`（次の駅を通過する）。

### 短い返事（v0.48 確定、提案043）
- **名詞・時の語**だけの返事は、その語だけを置く: `mi pulata.`（兄です）、`moloa.`（明日）。
- **場所・相手・手段**は前置詞から始める: `atute kisena.`（台所で）、`witute pulena.`（友達と）。
- **形容詞**は `pio` をつける: `pio kulipe!`（すごい！）。**疑問詞**は `ka` をつける: `waia ka?`（なぜ？）。
- **まだです** = `jeti no.`、**私も** = `mi olusi.`、**No, I don't.** = `no, mi no topo.`
- **時の語 + まで・から** = `utilu`・`pulomute`: `mato utilu moloa.`（明日まで待つ）。場所の「まで」は `tote`。
- **〜ごろ** = `luwi`: `atute luwi ula so`（六時ごろ）。**以前に** = `poluli`、**あとで** = `moli leti`。
- **高くない店** = `sopa ta li no pio ile`（形容詞の否定は関係節にする）。
- **どのくらい + 形容詞** = `pio aua` + 形容詞: `sutea pio aua jale ka?`（駅はどのくらい遠いですか）。

### 番号と順番・会話の決まった形（v0.49 確定、提案044）
- **番号・順番** = 名詞 + `semuna` + 数: `laka semuna to pulu`（20ページ目・page 20）、`puwa semuna te`（三番のバス）。分量は数を前に置く: `to pulu laka`（20ページ分）。
- **裸の目的語の命令**: `liko jeta!`（Drink water.）。
- **誘いの 〜ない？** = `misu V !`。**〜ないと。** = `masi V`。**V だけ** = `onuli V`。
- **too many** = `tui mene`。**いりません** = `no pio nese`。**物が fine** = `pio oke`、人は `pio miwe`。

### 事実を言う文・比べる文・並んだ動詞の主語（v0.50 確定、提案045）
- **It is ADJ that S・〜のは本当だ** = `li pio` + 形容詞 + `ta` S `ta`: `li pio tulue ta li pasu malo ta.`（彼が結婚したのは本当だ）。
- **being ADJ・〜であること** = `piona` + 形容詞: `piona one pio palese.`（正直であることは大切だ）。**良いこと・大きいの** = 形容詞 + `sina`。
- **X より大きい家** = `usa ta li pio moli lase tanute X`。**見た目より** = `tanute ajiwa`。**どのくらい背が高い（差）** = `pio aua moli wawe tanute X ka?`。
- **would rather A than B** = `laiko` A + `moli tanute` B（どちらも動名詞）。
- **受け身のあとの動詞**の主語は、受け身を受けた人: `somena pasu sukoto li, e li pasu kulaio.`（彼は叱られて泣いた）。
- **使役・手伝う・見る + 人 + 並んだ動詞**は、どの動詞にも同じ人を付ける。する人が文にない使役は `somena`: `pasu koso somena tote wasona pula.`（皿を洗わせた）。

### 使わせてくれる・数の比べ方（v0.51 確定、提案046）
- **〜させてくれる・あげる・もらう** = `koso` + 人 + `tote` + 動名詞（授受の語は重ねない）: `pama pasu koso mi tote jusona kala.`（父は車を使わせてくれた）。**させてもらえますか** = `pilisu, koso mi tote … !`。
- **X と同じくらい多くの N** = `seme mene` N `tote` X、**二倍** は前に `to taima`: `Tomu oto to taima seme mene pupa tote mi.`。
- **一番多く V** = `mosi` + 動詞: `Tomu mosi oto pupa.`。
- **〜するように言われた** = `somena pasu juo` + 人 + `sati` + 動詞。

### 日常の言い方の抜け（v0.52 確定、提案047）
- **regard A as B・B として** = `kasolu` B: `misu lekuko li kasolu ime mata.`（私たちは彼を重要な人だとみなす）、`somena mo li kasolu sinela.`（歌手として知られている）。
- **めったに〜ない** = `laleti` + 肯定の文（`no` を重ねない）: `li laleti sio tipia.`。**もうない・ほとんどない** = `oleti no alo`・`elumi no alo`。
- **〜するところだった** = `suni pasu` + 動詞: `li suni pasu neo.`。**〜するつもりはなかった** = `pasu no wonuto` + 動名詞。
- **〜しないようにした・tried not to V** = `ajio` + 動名詞: `mi pasu ajio lapona.`。**V するのをやめようとした** = `tolo sutopona` + 動名詞。
- **まるで〜のように見える・look as if** = `simo` + 節: `li simo li pasu pinu sio osupa.`。**〜が原因で・due to** = `pikosu` + 名詞。
- **2つの動詞をつないだ動詞**（見上げる・立ち止まる）は、近い既存の動詞にする（`sio`・`sutopo`）。

### 呼び名・否定の動名詞・全員（v0.53 確定、提案048）
- **call X Y・X を Y と呼ぶ・名付ける・consider X Y** = `kolo` / `kanao` X `kasolu` Y: `kolo mi kasolu Tomu!`（トムと呼んで）、`lisu kolo li kasolu mi pulena.`（彼らは彼を私の友達と呼ぶ）。
- **動名詞の否定** = `no` + 動名詞。`no` は、すぐ後ろの動名詞だけを打ち消す: `no itona`（食べないこと）。
- **〜ないことにする** = `poso no` + 動名詞: `misu pasu poso no tipokona.`（離婚しないことにした）。**〜ないつもりだ** = `pulao no` + 動名詞（`no pulao` は「〜するつもりはない」）。**〜ないようにする** = `ajio` + 動名詞。
- **私たちはみんな・彼らは皆** = `epule misu`・`epule lisu`。**誰もが** = `epule mana`（`awa` は「誰も〜ない」と紛れるため使わない）。
- **〜というわけではない** = `no`: `li no pio male.`。**〜ないわけではない** = `li no pio tulue ta … no … ta`。**〜ないとは限らない** = `li no pio sule ta … no … ta`。**〜ないわけにはいかない** = `masi`。
- **leave**: 物を置いていく = `puto`、去る = `lepo`。
- **慣用句**は、意味を言いかえて訳す（顔が広い → 多くの人を知っている）。字のとおりに訳さない。

### 引用の中の命令と、必要はない（v0.54 確定、提案049）
- **〜て・〜てください・〜しろ と言う・頼む・命じる** = `juo` / `tano` / `olo` 人 `sati` 動詞: `li pasu tano mi sati elupo.`（彼は私に手伝ってくれと頼んだ）。**〜ないで・〜な と言う** = `sati no`: `li pasu juo mi sati no iko.`
- **〜てはいけないと言う** = `masi no`、**〜てもいいと言う** = `kani`: `li pasu juo mi masi no juo lija.`（彼女は私にうそをついてはいけないと言った）。言われた相手が文になければ、省いたままにする。
- **〜する必要はない・do not need to** = `no nijo` + 動名詞: `no nijo esupona.`（説明する必要はない）。`kani no` は「できない」とも読めるため使わない。
- **〜する必要はなかった・〜なくてもよかった・did not have to** = `pasu no nijo` + 動名詞: `li pasu no nijo ikona.`（He didn't have to go）。今のことを言う 〜なくてもいい・do not have to も、v0.64 から `no nijo` + 動名詞（提案059、§4）。

### 仮定法
接続詞 ipu（もし）+ 仮定マーカー wutu
- ipu mi wutu pio pata, mi wutu pulaio.（もし鳥なら、飛ぶのに）

---

## 8. 語彙生成アルゴリズム

### 音訳ルール（英語ベース）
| 英語音 | Logi音 |
|---|---|
| b, f, v | → p |
| d, th | → t |
| g, c(hard) | → k |
| z, sh, ch | → s |
| r | → l |
| h | → 削除 |
| y | → j |

### 語源優先順位
1. 音象徴（意味と音が対応）
2. 英語・日本語・スペイン語・中国語からの多言語投票（今後拡張）
3. 衝突回避（編集距離1以内の語幹を禁止）

### 8.1 英検3級レベルの語の追加（v0.7）
`tools/coin_words.py` が `dictionary/eiken3_additions.csv`（英語・品詞・日本語の意味・別名）の語を造語し、`final.csv` と `dictionary/glossary_en.csv` に追記する。同じ語は二度追加されない（`--check` で全語の存在を確認できる）。

- 英語の綴りを上の音訳ルールで Logi の音にし、子音連続は `u` で割る。同じ母音が続く形（`awaa` など）は避ける。
- 語幹は3音節以下（代名詞は2音節以下）、語尾は品詞ごとに -a・-o・-e・-i、前置詞は先頭2音節＋`te`。
- 既存のどの語とも編集距離2以上になる形を探す。同じ英語の別品詞（cook の `kuka`/`kuko`）と、形容詞から作る -ly 副詞（`aluke`/`aluki`）は語幹を共有し、この組の相手とだけは1文字違いを許す（v0.9.1。相手以外の語と1文字違いになるときは、語幹を共有せずに造語する）。
- 動詞に `na` を付けた動名詞が別の語と衝突する形は使わない。
- 意味（日本語・英語）は Claude が書いた案で、人の確認を受けていない。造語した音も提案であり、気に入らない語は `final.csv` で直してよい（その後 `python tools/build_web.py`）。
- 語彙の元にした見出し語は、公開されている英検3級の単語リスト2件（edule.jp、step.saitama.jp）の見出し語のみ。例文や解説は使っていない。

### 8.2 日本語の基本語彙の追加（v0.8）
英検3級は英語学習者向けの範囲で、「夢」や「人生」のような日常語が抜けていた。そこで日本語の基本語彙を基準にし直した。

- 基準: 国立国語研究所の「日本語教育基本語彙データベース」（CC BY 4.0。`dictionary/sources/`）で、6つのリストのうち5つ以上に採用され、国語研教育基本語彙で◎の語。候補は `python tools/core_candidates.py` で出せる。
- 英語・品詞・日本語の意味を付けた `dictionary/core_additions.csv` から、§8.1 と同じ方法（`tools/coin_words.py`）で549語を造語した。
- 数詞・日付の数え方（v0.17 で決定、§5）・敬語（v0.19 で決定、§4）・指示詞（これ・あれ）・はい／いいえは入れていない。複合語で言えるものと、文法に枠が無いものは、設計が決まってから足す（出典 README に一覧）。
- 英語と日本語の意味は Claude が書いた案で、人の確認を受けていない。

### 8.3 人名・地名（v0.35 確定、提案029）
- 音を §8 の対応表で Logi の音に直し、**頭文字だけ大文字**で書く。語尾は品詞にそろえない: トム `Tomu`、京都 `Kioto`、太郎 `Talo`、ボストン `Posutonu`。大文字は名前だけに使う。
- 人名・都市名は、その人・その土地の呼び方の音（パリ `Pali`）。国名は英語の音（日本 `Sapanu`、ドイツ `Samani`、中国 `Saina`）。
- カタカナから: ン → `nu`（ナ行の前では落とす）、ッ・ー は落とす、キョ → `kio`、シャ・ジャ → `sa`、同じ母音が続けば1つ。規則は `tools/names.py`（`python tools/names.py トム` で試せる）。
- **国の人・言葉・もの**: 国の名前を前に置く。日本人 `Sapanu mana`、フランス語 `Pulanusu lanua`、日本の車 `Sapanu kala`。英語は辞書の語 `emula`。
- 場所の名前の前の「で・in」は `atute`: `li lipo atute Tokio.`（東京に住んでいる）。
- 話すときに紛れるなら、種類の名詞を後ろに付けてよい: `Talo mana`（太郎という人）。
- 名前は辞書の語に数えない。よく出る名前の表は `dictionary/names.csv`。

---

## 9. 確定例文

### 自己紹介文
**日本語**
こんにちは。私は20歳で、大学生です。好きな食べ物はリンゴです。私はあなたと友達になりたいと思います。あなたの名前はなんですか？好きな食べ物はなんですか？いろいろ私に教えてください。

**Logi**
mi toko tu. mi oto to pulu ila e mi pio sutua. mi mosi laiko apa. mi wonuto piona pulena witute tu. tu nema pio wata ka? tu laiko wata puta ka? tituso mene sina tote mi.

### 語注
| Logi | 意味 | 変更点 |
|---|---|---|
| toko | 話す | 変更なし |
| oto | 持つ | hoto → h削除 |
| to pulu ila | 20歳 | iras → ila（r→l）|
| sutua | 学生 | stua → sutua（子音連続解消）|
| mosi | 最も | mos → mosi（副詞語尾統一）|
| laiko | 好む | raiko → laiko（r→l）|
| piona | 〜になること | pioina → piona（動名詞語尾-na）|
| pulena | 友達 | prena → pulena（r→l, pr→pul）|
| witute | 〜と | witde → witute（-de→-te）|
| tote | 〜へ | tode → tote（-de→-te）|
| tituso | 教える | titso → tituso（子音連続解消）|

---

## 10. 派生・複合語と接続詞（v0.4 草案・未確定）

辞書 `dictionary/final.csv` を調べた結果に基づく草案。例文コーパスで検証してから確定する。

### 10.1 派生語
- 確定済みの規則は動名詞 **動詞 + na**（pio → piona）のみ。
- **品詞語尾の母音交替による品詞転換（-a → -o など）は採用しない。**
  辞書では、末尾母音だけが違う語が複数の品詞にまたがる語幹が127ある。
  意味が関連するもの（kaia「親切」と kaie「親切な」）と、無関係なもの
  （peta「美」と peto「話す」、apa「リンゴ」と apo「起こる」）が混在している。
  母音交替を生産的な規則にすると、既存の無関係な語と衝突する。
- 新しい派生接辞が必要になった場合は、独立した音節の接辞として追加し、辞書で衝突を確認する。

### 10.2 複合語
- 複合語は新語を作らず、**修飾語 + 被修飾語** の語順で語を並べて表す（主要語が後ろ）。
  例文の `tu nema`（あなたの名前）と同じ形。
- 形容詞は名詞の前に置く（§7）。名詞が名詞を修飾する場合も同じ順序。
- 語幹は3音節以内（`validate.py` の制約）なので、長い概念は複合語ではなく語の並びで表す。

### 10.3 接続詞（辞書にある語）
並列・対比・結果をつなぐ語（節の間に置く）:
| 語 | 意味 | 用法 |
|---|---|---|
| e | と（および）| 語・句・節を対等に結ぶ |
| o | または | 同上 |
| patu | しかし | 節を結ぶ |
| sonu | だから | 節を結ぶ（旧 so。数詞6 so と分離）|
| tanute | より | 比較の基準を導く（§7）|

従属接続語（その節の頭に置く。v0.6 で追加）:
| 語 | 意味 | 由来（英語の音訳）|
|---|---|---|
| ipu | もし | if（§7）|
| pikosu | なぜなら | because（b→p、語尾 -u）|
| wenute | とき | when（接続詞語尾 -nute。疑問詞 wena とは別語）|
| kasolu | ように | as（様態。v0.16 で追加。語尾 -u の3音節）|
| wailu | 間 | while |
| pipolu | 前に | before（b→p, f→p, r→l）|
| aputi | 後で | after（f→p）|
| utilu | まで | until（n 削除）|
| ulesu | でなければ | unless |
| oluto | のに | although |

### 10.3.1 接続語の使い方（v0.6 確定案・翻訳機の取り決め）
- **従属接続語は、かかる節の直前に置く。** 節どうしの順序は原文のまま変えない（`ipu A, B.` も `B, ipu A.` も可）。節の間にはコンマを置く。
- **並列・対比・結果の接続語は、節の間に置く。** `A, patu B.` のように、後ろの節の直前に置く。
- 主語が同じ節の主語は省かず、後ろの節にも置く。時制・否定は節ごとに付ける。

`web/translator.js` は次のように訳す。
| 日本語・英語 | Logi |
|---|---|
| しかし／〜が・けど／but | `A, patu B.` |
| だから（文頭・「〜だ、だから」）／so | `A, sonu B.` |
| なぜなら・〜から・〜ので・〜だから（述語の直後）／because | `pikosu A, B.` / `B, pikosu A.` |
| 〜とき／when | `wenute A, B.` / `B, wenute A.` |
| 〜間・〜ながら／while | `wailu A, B.` |
| 〜前に／before | `pipolu A, B.` |
| 〜後で・〜てから／after | `aputi A, B.` |
| 〜まで／until | `utilu A, B.` |
| 〜のに／although | `oluto A, B.` |
| unless | `B, ulesu A.` |
| そして・〜て／and（節）| `A, e B.` |
| または／or（節）| `A, o B.` |
| もし A なら・〜ば・〜たら／if A | `ipu A, B.` |
| もし〜なら…だろうに／if I were ~, I would ~ | `ipu A wutu …, B wutu ….`（両方の節に wutu を置き、時制は置かない）|
| 〜と思う・言う／think (that) ~ | `mi omo [節].`（節をそのまま目的語にする。「that」に当たる語は置かない）|

日本語の「〜でなければ」（unless）は、否定の条件（〜なければ）と区別できないため、翻訳機では訳しません。

### 間接疑問と間接命令（v0.18 確定、提案009）
- **間接疑問**: 疑問の節をそのまま目的語にし、節の終わりに `ka` を置く（`?` は置かない。文全体は平叙文）。疑問詞も、はい／いいえも同じ形。
  `li pasu asuko mi pasu ito wata ka.`（彼は、私が何を食べたか聞いた）、`mi no mo li komo ka.`（彼が来るかどうか知らない）。
  日本語の「聞く」は、あとに「か」の節が続くとき `asuko`（尋ねる）にする（「音が聞こえる」の `oo` とは別）。尋ねた相手（「私に」）は、文の最後に `tote` で置く（`… ka tote mi.`）。
- **間接命令・依頼**: 命じられた人を主語にした節に、法副詞 `sati`（べき）を入れて、目的語にする。禁止は `sati no`。動詞は `juo`（言う）・`tano`（頼む）・`olo`（命じる）。
  `li pasu juo mi sati ito apa.`（彼は私にリンゴを食べるように言った）、`li pasu juo mi sati no iko.`（行くなと言った）。
- **引用の主語**: 言った人（主節の主語）は前に置く。中身の主語が言った人と同じときは `selu`（`li pasu juo selu komo.` = 彼は、自分が来ると言った）。別の人なら、その人を書く（`li pasu juo li komo.`）。
- 翻訳機: 日本語は 〜か／〜かどうか＋聞く・尋ねる・知る・覚える、〜ように／〜なと＋言う・頼む・命じる。英語は asked/know/wonder/remember/forget ＋ what/where/who/why/how/whether/if、told/asked/ordered ＋ 人 ＋（not）to V。

### 10.4 目的・様態・対比（v0.16 確定）
v0.6 で理由（pikosu）と時（wenute など）の語を追加した。v0.16 で、目的・様態・対比を決めた（提案007）。

| 意味 | 作り方 | 例 |
|---|---|---|
| 目的（〜ために・in order to・to + 動詞）| `pote`（のために。for）+ 動名詞（動詞 + `na`）。目的語・前置詞句を取り込み、文の最後に置く | `mi iko tote sukula pote itona apa.`（私はリンゴを食べるために学校へ行く）|
| 様態（〜ように・as）| 新しい従属接続語 `kasolu`。かかる節の直前に置く（§10.3.1）| `kasolu li juo, mi iko.`（彼が言うように、私は行く）|
| 対比（〜一方（で）・whereas・on the other hand）| 既存の `patu`（しかし）| `mi ito, patu li neo.`（私は食べる一方で、彼は寝る）|

- 目的の `pote + 動名詞` は、主語が主節と同じときだけ（主語の違う目的は表せない）。
- 日本語の「ために」は、動詞のあとだけを目的とする。名詞のあとの「〜のために」は、これまでどおり `pote + 名詞`（`iko pote pupa.`）。原因の「ために」（病気のために休んだ）は、`pikosu`（なぜなら）で言う。
- 英語の `to + 動詞` は、目的語か前置詞句があるとき、または移動の動詞（go・come など）のあとだけ目的として読む。`want to`・`need to`・`ask him to` のような補語の to は、目的にしない。
- 「〜ように」の目的（so that）と願い（〜ますように）は含めない。
- 次は未定義のまま:
  - 内容節（〜と思う／〜ということ）: 語は置かず、節をそのまま並べる（§10.3.1）。専用の語が必要か、例文で確かめる

### 10.5 例文コーパスで未検証の項目
`corpus/examples.csv`（90文）は辞書の語だけで書かれ、`tests/test_examples.py` で検証される。次は仕様が未確定のため含めていない。
- 副詞 sati と、複数の法副詞・マーカーが並ぶ文

### 10.6 同義語の整理
辞書には同じ意味・同じ品詞の語が30グループあった。`dictionary/final.csv` の `status` 列で正本（active）と非推奨（deprecated）を区別し、
非推奨語には `replaced_by` に正本を書く。非推奨語は削除せず残すが、例文では使わない。
正本の選び方（`tools/synonyms.py`）:
1. 動名詞（動詞 + na）が既存の別語と衝突する語は正本にしない
2. 音節数が少ない語
3. README・文法仕様書・コーパスですでに使われている語
4. 辞書の並び順で先の語

例外は `OVERRIDES` に記す（現在は naue のみ。naua「現在」・naui「今」と語族をなすため）。
30グループ中20グループは音節数が同じで、3・4番の機械的な基準で決めた。語感による見直しを歓迎する。

### 10.7 動名詞の衝突（解決済み）
動詞 + na が既存の別語と一致する例は po（夢見る）→ pona（点数と同形）だけだった。
v0.5 で po を **tulimo**（英 dream の音訳: d→t, r→l, 子音連続を u で分割）に改めた。
`tests/test_dictionary.py` が、新しい衝突が生まれないことを検査する。

---

## 11. 変更履歴

| 版 | 変更内容 |
|---|---|
| v0.1 | SVO-Logi / NGSL 初版 |
| v0.2 | r廃止、子音9音へ、音節構造(C)V限定 |
| v0.3 | 前置詞語尾 -de → -te、動名詞語尾 -ina → -na |
| v0.3 | 複数語尾 -s 廃止、meneで代替 |
| v0.3 | 疑問文 ka + ? 規則確定 |
| v0.3 | osujo廃止（titusoniに統合）|
| v0.3 | 辞書602語、新ルール100%適合 |
| v0.4 | 語末子音を持つ機能語に `-u` を付加（pas→pasu, fut→putu, mis→misu, ip→ipu, tante→tanute 等）。辞書の形が正 |
| v0.4 | 再帰代名詞 so→selu、接続詞「だから」so→sonu（数詞6の so と分離）|
| v0.4 | 数詞0〜9・位の単位・mipu・selu を辞書に追加、重複行 komo を削除し616語。比較は mor を廃し既存の moli を使用 |
| v0.4 | 数詞と機能語の同音（tu/li/ka）を許容し、曖昧性規則を §5 に追加 |
| v0.5 | 数詞 2・4・5 を tu・ka・li から to・ku・pe に変更し、数詞と機能語の同音をなくした |
| v0.5 | 動詞 po（夢見る）を tulimo に改め、動名詞 pona と点数 pona の衝突を解消 |
| v0.6 | 従属接続語を8語追加（pikosu 〜なので・wenute 〜とき・wailu 〜間・pipolu 〜前に・aputi 〜後で・utilu 〜まで・ulesu 〜でなければ・oluto 〜のに）し、624語。従属接続語は節の直前に置き、節の順序は原文のままとする（§10.3.1）|
| v0.7 | 英検3級レベルの語を487語追加し、1,111語（§8.1）。名詞・動詞・形容詞・副詞・前置詞・代名詞。前置詞は above/across/against/among/around/behind/between/during/into/near/off/over/through/under/without/onto/beside |
| v0.8 | 日本語の基本語彙を549語追加し、1,660語（§8.2）。夢 `tulima`（動詞 `tulimo` と同じ語幹）・人生 `lipeta`・する `topo` など |
| v0.9 | 現代・IT語彙を10語追加し、1,670語（人工知能 `alutipa`・ネットワーク `netuwa`・スマートフォン `sumawa`・プログラムする `pupoko` など。`dictionary/modern_tech_additions.csv`）|
| v0.9.1 | 名詞 `puwoja`（プログラム）を追加し、1,671語。語幹を共有する組（`kuka`/`kuko` など）も、相手以外の語とは編集距離2以上を保つ規則に改めた（§8.1）。`modern_tech_additions.csv` を `tools/coin_words.py` の対象に登録 |
| v0.10 | 指示詞 `iliu`（これ）・`teliu`（あれ）、はい `jesu`（いいえは `no`）、数量の疑問 `aua mene`、年齢の疑問 `wata ila` を追加（提案001、§4・§6.1・§7）。1,674語。例文を7文足して65文 |
| v0.11 | あいさつ `kelosu`（こんにちは）・`kupaju`（さようなら）・`pilisu`（どうぞ）を追加（提案002、§4）。短い機能語は、3音節の空き形を指定して登録する。`interjection_additions.csv` を `tools/coin_words.py` の対象に登録。例文を3文足して68文。1,702語 |
| v0.12 | 命令・依頼・禁止・勧誘を、文末の `!` で表す（命令は主語を省く、依頼は `pilisu,`、禁止は `no`、勧誘は主語 `misu`。提案003、§4）。新しい語はなし。例文を7文足して75文 |
| v0.13 | 疑問文での許可・依頼・申し出を、法副詞で表す（許可と依頼は `kani`、申し出は `sati`。丁寧な依頼は文頭に `pilisu,`。提案004、§4）。May I の `mei` の誤訳を直した。新しい語はなし。例文を5文足して80文 |
| v0.14 | 日常のあいさつを、既存の語の決まった言い方で表す（おはよう `kute mola.`、おやすみ `kute naita.`、すみません `mi pio moke.`、ありがとう `mi tanako tu.`。提案005、§4）。新しい語はなし。翻訳機が日本語・英語に対応。例文を4文足して84文 |
| v0.15 | 平叙文の許可・禁止・不要を、法副詞で表す（許可 `kani`、禁止 `masi no`、不要 `kani no`。日本語で主語がなければ `tu`。提案006、§4）。英語の `You may` を `kani` にした（可能性の `may` は `mei` のまま）。新しい語はなし。例文を3文足して87文 |
| v0.16 | 目的・様態・対比を表す（目的 `pote` + 動名詞、様態 `kasolu`（新語・接続詞）、対比 `patu`。提案007、§10.4）。翻訳機が日本語（〜ために・〜ように・〜一方）と英語（in order to・to + 動詞・as・whereas・on the other hand）に対応。例文を3文足して90文。1,745語 |
| v0.17 | 暦と時刻を表す（単位 + 数 = 暦・時刻、数 + 単位 = 数量。前置詞は時刻 `atute`・曜日と日付 `onute`・月と年 `inute`。毎〜 `epule`・来〜 `nete`・先〜 `sese`・今〜 `iliu`。提案008、§5）。翻訳機が日本語（N月M日・N年・N時M分・毎〜・来〜・先〜・今〜）と英語（月の名前・o'clock）に対応。新語なし。1,745語 |
| v0.18 | 間接疑問（節 + `ka`、`?` なし）と間接命令（`sati` で言い換える。禁止は `sati no`）、引用の主語（同じ人は `selu`）を決めた（提案009、§10.3.1）。翻訳機が日本語（〜か聞いた・〜かどうか知らない・〜ように言った・〜なと言った）と英語（asked what / whether、told me to V）に対応。新語なし。1,745語 |
| v0.19 | 敬語は段階を作らず、意味だけ訳す（敬語の動詞はふつうの動詞に直す、お／ご・さん／様は落とす、お／ご + 動詞 + ください = `pilisu, 動詞!`、いらっしゃいませ = `weluko!`、ごちそうさま = `mi tanako tu.`、お願いします = `pilisu.`。提案010、§4）。翻訳機が日本語の敬語に対応。新語なし。1,745語 |
| v0.20 | あいさつの続きと願いの言葉を決めた（こんばんは・Good evening = `kute ipa.`、Good afternoon = `kute apuja.`、お元気ですか = `tu pio miwe ka?`、元気です = `mi pio miwe.`、Good luck = `kute luna!`、Have a nice day = `kute teia!`、See you tomorrow = `mi putu sio tu moloa.`。提案011、§4）。翻訳機が対応。新語なし。1,745語 |
| v0.21 | 助数詞・順序数・回数・単位を決めた（助数詞は作らず落とす、順序数は名詞のあとに `semuna` + 数、回数は `te taima`、単位は数 + 単位の語。提案013、§5）。翻訳機が日本語（個・匹・冊・本・枚・台・頭・羽・杯、N番目・第N、回・度）と英語（first〜tenth、unit + of）に対応。新語なし。M1ko は「お任せ」と返事をし、Claude がおすすめの A を採った。2,780語 |
| v0.22 | 比較の続きを決めた（同じくらい `pio seme 形容詞 tote 基準`、動詞の比較 `moli 副詞 tanute 基準`、最上級の範囲 `inute`。提案014、§7）。翻訳機が日本語（〜と同じくらい・〜ほど…ない・〜より（動詞文）・〜の中で一番）と英語（as ~ as・better than・the + 最上級・of / in + 範囲）に対応。新語なし。M1ko は「お任せ」と返事をし、Claude がおすすめの A を採った。2,780語 |
| v0.23 | 変化を決めた（〜になる `pekomo` + 補語、だんだん `kulapi`、ますます `initi`、〜にする `koso` + 目的語 + 補語。提案015、§7）。翻訳機が日本語（〜になる・〜くなる・〜になってきた・〜にする・〜くする・だんだん・ますます）と英語（become・get・turn・grow + 形容詞、make + 目的語 + 形容詞、gradually、more and more）に対応。新語なし。M1ko は「お任せ」と返事をし、Claude がおすすめの A を採った（ますますは、辞書の `initi` を使った）。2,880語 |
| v0.24 | 形容詞から作る副詞を決めた（語尾 `-e` → `-i`、派生は辞書に登録しない。辞書に同じ形の語があれば派生しない。提案016、§3）。翻訳機が日本語（〜く・〜に）と英語（-ly）に対応。M1ko は「お任せ」と返事をし、Claude がおすすめの A を採った（Q2 は、別の副詞を足す語を 6 語から 2 語に絞った）。2,880語 |
| v0.25 | 倍・半分・分数・割合を決めた（倍 `N taima seme 形容詞 tote 基準`、半分 `alema` + 名詞、分数 `分子 semuna 分母`、割合 `数 pepuka`。提案017、§5）。翻訳機が日本語（N倍・半分・N分のM・%）と英語（twice as ~ as・N times as ~ as・half of・two thirds of・percent・%）に対応。新語なし。M1ko は「お任せ」と返事をし、Claude がおすすめの A を採った。2,979語 |
| v0.26 | 動詞に続く表現を決めた（〜たい `wonuto`、〜始める・〜終わる・〜続ける `sutato`・`pino`・`konupo`、〜すぎる `tui`、〜やすい・〜にくい `pio ise`・`pio tipike`。すべて動名詞を使う。提案018、§7）。翻訳機が日本語と英語（want to・start / finish / keep ~ing・too・easy / hard to）に対応し、英語 `too` が `olusi` になる誤りを直した。新語なし。M1ko は「お任せ」と返事をし、Claude がおすすめの A を採った（すぎる の語順は、既存の副詞の位置の規則に合わせた）。3,070語 |
| v0.27 | 授受を決めた（あげる・くれる `kipo` + 物 + `tote` + 受け手、もらう `leso` + 物 + `pulomute` + 与えた人、〜てあげる・〜てくれる は `pote` + 受け手、〜てもらう は与えた人を主語にした能動態。提案019、§7）。翻訳機が日本語（あげる・くれる・もらう・〜てあげる・〜てくれる・〜てもらう）と英語（bought me ~ など）に対応し、例文35が日本語から訳せるようになった。新語なし。M1ko は「お任せ」と返事をし、Claude がおすすめの A を採った。3,070語 |
| v0.28 | 経験・予定・決心・〜たばかりを決めた（経験 `pinu` + `nepi` / `epepi`、つもり・予定 `pulao` + 動名詞、ことにする `poso` + 動名詞、たばかり `onuli pasu`。提案020、§7）。翻訳機が日本語（〜たことがある・ない、〜つもり、〜予定、〜ことにする、〜たばかり）と英語（have + 過去分詞・never / ever / just、read のような同形の過去分詞、have been to、plan / intend / decide to）に対応した。新語なし。M1ko は「お任せとする」と返事をし、Claude がおすすめの A を採った。3,122語 |
| v0.29 | 〜ている（状態と進行）・〜ようになる・〜ことになる・〜ところだを決めた（状態の動詞の〜ているは `konu` なし、〜ようになる `pekomo` + 動名詞、〜ことになる `somena` を主語にした `poso` + 動名詞、〜ところだ `suni` / `konu` / `onuli pasu`。提案022、§7）。翻訳機が日本語と英語（be about to、come to like）に対応した。新語なし。M1ko は「おまかせ」と返事をし、Claude がおすすめの A を採った。3,122語 |
| v0.30 | 可能形 + ようになる・結果の状態の〜ている・make + 目的語 + 名詞を決めた（`pekomo kani 動詞`、`pio` + 形容詞、役割の名詞は `koso`・それ以外は `meko` + `pote`。提案023、§7）。翻訳機が日本語と英語に対応した。新語なし。M1ko は「全て一任する」と返事をし、Claude がおすすめの A を採った。3,171語 |
| v0.31 | 数量・程度の言い方を決めた（たくさん = `meni`、全部 = `epuli`、ほとんどの N = `elumi epule` + N、あまり〜ない = `peli`／`meni` + `no`、少し = `sumoli`。提案024、§7）。翻訳機が日本語と英語に対応した。新語なし。M1ko は「全て許可」と返事をし、Claude がおすすめの A を採った。3,171語 |
| v0.32 | 否定の範囲を決めた（部分否定は数量の語・副詞の直前に `no`、全否定は `awa`／`aja` + `no`、〜わけではない・〜とは限らないは前の節の否定。提案025、§7）。翻訳機が日本語と英語に対応した。新語なし。M1ko は「全て許可」と返事をし、Claude がおすすめの A を採った。3,251語 |
| v0.33 | 〜だけではなく〜も（2つの節 `no onuli` / `patu … olusi`）、どこにも〜ない（`epule pupaka` + `no`）、一度も・決して・二度と〜ない（`nepi`、`nepi aki`）を決めた（提案027、§7）。新しい語は作らない。翻訳機が日本語と英語に対応し、水がない・There is N（`alo`）の取りこぼしも直した |
| v0.34 | 回数（`te taima`・週に2回 `to taima epule wika`）、期間（前置詞なし `te ula`）、〜前・〜後（`te ila pipolu`）、程度の疑問（`aua` + 形容詞）、どこか（`some pupaka`）、A も B も（`pope A e B`）、1万以上の数を決めた（提案028、§5・§7）。新しい語は作らない。翻訳機は、訳に入れられなかった語があれば必ず注意を出すようにし、漢数字、文頭の副詞・前置詞句（英語）などに対応した |
| v0.35 | 人名・地名を決めた（音を直して頭文字を大文字に。`Tomu`・`Sapanu`。国の人 `Sapanu mana`、言葉 `Pulanusu lanua`、場所の前は `atute`。提案029、§8.3）。名前の表 `dictionary/names.csv`（154件。辞書の語には数えない）。翻訳機は、英語の持ち主 `'s`・of・名詞の修飾（school bus）にも対応した |
| v0.36 | 話しことばの文末（訳さない）、受け身の直し方（した人を主語に、いなければ `somena`）、義務・推量（`masi`・`sati`・`mei`）、人に〜してほしい（`wonuto` + 人 + `tote` + 動名詞）、〜ても（`oluto`）、〜ないで（`wipate` + 動名詞）、雨が降る（`lena pao`）を決めた（提案030、§7）。新しい語は作らない。翻訳機が日本語と英語に対応した |
| v0.37 | 関係節で、名詞が節の目的語・場所のとき、空いた場所に `ta` を置く（`pupa ta Tomu pasu meko ta`）。〜したこと（節をそのまま目的語に）、言ったこと（`sina ta … ta`）、泳ぎ方・what to do（主語のない間接疑問）、〜ばいい（`sati`）、〜たらいいな（`opo`）を決めた（提案031、§7）。新しい語は作らない |
| v0.38 | 日常の言い回し（〜ようだ `simo`、伝聞 `lisu juo`、机の上の本 `pupa onute tesuka`、二重の主語、比べ方の量、〜しか・もう〜ない、could、I wish `weso`、呼びかけ、感嘆文 `peli`、会う・乗る の「に」は目的語）を決めた（提案032、§7）。日常語50語を追加し、既存の語に日本語224・英語134の言い方を併記した |
| v0.39 | 残りの前置詞（〜以外 `etete`、〜の前に `atute N pukona`、〜の代わりに `kasolu N suwuka`）、数の範囲（約 `luwi`、以上 数 + `o moli`、以下 数 + `o lese`）、疑問詞 + ても（`oluto` + `awa`／`aja`）、〜ば〜ほど、AとBのどちら（`wata A o B`）、否定と相の順を決めた（提案033、§7）。機能語1語（`etete`）と日常語50語を追加した |
| v0.40 | 並べ方（A, B, and C = すべて `e`）、目的語が2つの動詞（物 + `tote` + 受け手）、〜までに `pipolu`、時間がかかる `teko` + 時間、座る・掛ける の「に」 `onute`、一緒の「で」 `witute` など、既存の形の使い分けを決めた（提案034、§7）。文法の語は増やしていない。日常語50語を追加し、教育基本語彙をもとに既存の語へ日本語の言い方を併記した |
| v0.41 | 店・学校・機械などの名（ある語を並べる `pupa sopa`）、色の名、〜おきに `epule` + 数 + 単位、〜の外で、すすめる言い方、あいさつの決まった形を決めた（提案035、§7）。文法の語は増やしていない。日常語150語（第34〜36弾）を追加し、既存の語に日本語の言い方を併記した |
| v0.42 | は が目的語の文（この本は母が書いた）、て形の節の時、目的語を問う who・whose、動名詞の させる、〜になるために を決めた（提案036、§7）。文法の語も辞書の語も増やしていない。辞書の全部の語と文型を掛け合わせる `tools/grid_check.js` を足した |
| v0.43 | 〜ないと思う（否定の引用）、私は誰も〜ない の語順、〜たら + 過去、受け手のある関係節、〜しようと思う・〜しようとする、一日中 を決めた（提案037、§7）。文法の語も辞書の語も増やしていない。`tools/grid_check.js` に形容詞の点検を足した |
| v0.44 | X は Y が 〜するまで・ので の主語、物を引き継がない、A か B、A ではなく B、〜か知りたい、N のように、二日に一回 を決めた（提案038、§7）。文法の語は増やしていない |
| v0.45 | 名詞の述語に付く時・場所・期間、〜たため・〜限り・〜たびに、〜と聞く、〜たいもの、彼は父が医者だ、〜なさいと言う、受け身や使役に続く たい・つもり を決めた（提案039、§7）。文法の語は増やしていない。`tools/grid_check.js` に、節のつなぎ・時や場所・関係節・受け身と使役・授受の点検を足した |
| v0.46 | 持ち主のかかる節（目が青い猫・whose）、文の中の疑問（What do you think …・〜かは秘密だ）、雨の日は + 動詞、倍と半分の比べ方 を決めた（提案040、§7）。敬語をふつうの動詞に直して訳し、X だけが・さえ の置き方を決めた（提案041、§7）。文法の語は増やしていない。`tools/grid_check.js` に8つの点検を足した |
| v0.51 | 〜させてくれる・もらう、as many as・同じくらい多くの、the most N、〜するように言われた を決めた（提案046、§7）。文法の語も見出し語も増やしていない |
| v0.52 | 〜として（`kasolu`）、めったに〜ない（`laleti`）、もうない、〜するところだった、tried not to、look as if などの日常の言い方を決めた（提案047、§7）。文法の語は増やしていない。日常語50語を追加し、23語に日本語を併記した |
| v0.53 | 呼び名（`kolo` X `kasolu` Y）、否定の動名詞（`no` + 動名詞）、〜ないことにする、私たちはみんな（`epule misu`）、〜ないわけではない を決めた（提案048、§7）。意味が逆になる・数が変わる誤りを直し、慣用句と、否定・数の抜けを注意で知らせる。文法の語も見出し語も増やしていない |
| v0.54 | 引用の中の命令・禁止・許可（`sati`・`masi no`・`kani`）を決め、〜する必要はない を `kani no` から `no nijo` + 動名詞に変えた（提案049、§7）。文法の語も見出し語も増やしていない |
| v0.55 | 100万以上の数（`mimia` がいくつ）、小数（`pina` のあとに1けたずつ）、名詞のない数、気温の度（`tekila`）、足す・引く・かける・割る を決めた（提案050、§5）。文法の語は増やしていない。日常語50語を追加した |
| v0.56 | 名詞を前から飾る動詞の形（the sleeping baby・a waiting room・the broken window）、引用の中の理由と条件の順（中身の主節が先）、「〜のに驚く」（`pikosu`）を決めた（提案051、§7）。語は増やしていない |
| v0.57 | もう少しで〜するところだった（`noki pasu V`）、is broken（`sanelo`）、起きる の2つの意味（`apo` と `oko`）、used to の3つの意味、わけだけの文 を決め、注意の出ない誤りを直した（提案052、§7）。語は増やしていない |
| v0.58 | 義理の家族（`malona mama`）、敬称のあとの名前、雨・雪 が降る（`pao`）を決め、注意の出ない誤りの残りを直した（提案053、§7）。語は増やしていない |
| v0.59 | 引用が2重の文（思った人は言った人と同じ）、B の N倍の大きさ、N割引き、文頭の過去分詞（Boiled eggs …）を決めた（提案054、§7）。語は増やしていない |
| v0.60 | N をありがとう・N おめでとう（`pote N`）、よく＝しばしば（`opi`）と上手に（`poni`）の言い分け、〜しがち、以前ほど A でない を決めた（提案055、§7）。語は増やしていない |
| v0.61 | 品物の「高い」（`ekepe`）、比べる両方が関係節の文、〜ながら〜するのを見た、〜して〜するのを手伝った を決めた（提案056、§7）。語は増やしていない |
| v0.62 | 数の付いた名詞の並び（車2台とバイク1台）と「2本のペン」を決めた（提案057、§7）。語は増やしていない |
| v0.63 | 〜したいこと（`sina ta wonuto V-na ta`）、好きと嫌いの対比、期限の「で」（`inute`）、whether の節の主語、the matter・order・find O ADJ を決め、点検 第2回の誤りを直した（提案058、§7）。語は増やしていない |
| v0.64 | 〜なくてもいい・do not have to・need not を、`kani no` から `no nijo` + 動名詞に変えた（提案059、§4）。`kani no` は「できない」だけに使う。語は増やしていない |
| v0.65 | 注意の出ない誤りを直した（提案060、§7）。相手のない 〜てほしい は `tu`（疑問は `mi`）を補う。文法の語も見出し語も増やしていない |
| v0.66 | 私のもの = 持ち主 + `sina`、a few = `sepele` と few = `piue`、ある日 = `pa teia`、There must be N、濡れた・興奮した の過去を決め、注意の出ない誤りを直した（提案061、§7）。文法の語も見出し語も増やしていない |
| v0.67 | 「で」を分けた（道具・材料 = `witute`、わけ = `pikosu`、値段 = `pote`、場所・乗り物 = `atute`）。How many が主語の文、分詞で始まる文、日曜日でも = `olusi`、私は行こう = `mi putu iko` を決めた（提案062、§7）。内容語を50語追加（第39弾）。文法の語は増やしていない |
| v0.68 | 辞書にない言い方を、辞書にある言い方に読みかえる表を入れた。強調の文、〜する時間だ、N歳で、順番に、〜に逆らって、時制を合わせた would を決めた（提案063、§7）。内容語を50語追加（第40弾）。文法の語は増やしていない |
| v0.73 | 動詞の「同じくらい」= `seme` + 副詞 + `tote`、X と同じ + 名詞、〜たら…のに = `wutu`、〜さ = `piona` + 形容詞 を決め、点検 第7回の形と、英語に残っていた語の形を直し、5テーマの文から集めた言いかえ45件を入れた。言いかえて訳した文は、どう言いかえたかを画面に出す（提案068、§7）。見出し語も文法の語も増やしていない |
| v0.74 | A社・Company B のような記号つきの名前 = 種類の名詞 + 文字（`komapa A`）、年末・月末 = `ila enapa`・`monata enapa`、そう + 動詞 = `li`、〜ように要求する・指示する = `sati` の節 を決め、会話に残っていた25の形と、よく残る言い方を直した（提案069、§7）。見出し語も文法の語も増やしていない |
| v0.76 | つなぎの語で始まる疑問文（`patu tu kani … ka?`）、「A か、それとも B か」（`A, o B ka?`）、〜に違いない = `suli pio`、頼みの 〜てくれる？ を決め、会話の決まった言い方を足した。言いかえた候補を、節ごとに訳した結果で比べ直すようにした（提案071、§7）。見出し語も文法の語も増やしていない |
| v0.77 | 順番の then（`… . … aputi teliu.`）、それなら（`inute teliu kawa`）、物が苦手 = `no laiko`、物がいる = `pio nese`、〜てくれてよかった = `pio kulate` を決めた。よく使うのに訳せない語（英語 約1,560・日本語 約1,580）を、辞書にある語で言いかえて読む。点検 第9回の形を直した（提案072、§7）。見出し語も文法の語も増やしていない |
| v0.78 | that 節をとる動詞を増やし（agree・deny・recommend など）、hoped … would を `pasu opo … putu` にした。試合に負ける = `laso`、〜ないうちに = `pipolu` + 肯定、〜するのが好きな人 = `mana ta li laiko …` を決めた。仕事・旅行・病院・学校の会話の形を直し、v0.77 の言いかえのうち意味の変わる語を外した（提案073、§7）。見出し語も文法の語も増やしていない |
| v0.79 | 関係節の中の `nepi`・`aloi` などの場所、動名詞にかかる副詞の場所、「最近・しばらく・三日間 + 〜ていない」= `pinu no`、「静かにする」= `pio kue` を決めた（提案074、§7）。文法の語も辞書の語も増やしていない |
| v0.80 | 「二階の店」= `sopa onute pupula semuna to`、「二番目の部屋の窓」= `luma semuna to winuta`、「〜できそうだ」= `omo kani` + 動詞、止まらない通過 = `no sutopo` を決めた（提案075、§7）。文法の語も辞書の語も増やしていない |
| v0.81 | 文法は変えていない。会話で意味が変わる形・訳せない形を翻訳機で直した（ZCode が作り、Duet が点検した。記録は `docs/review/zcode_log.md`）。文法の語も辞書の語も増やしていない |
| v0.82 | 文法は変えていない。新しい会話文200文ずつ（病院・職場・家族・旅行・学校・買い物）で見つけた、意味が変わる形・訳せない形を翻訳機で直した（記録は `docs/review/zcode_log.md`）。文法の語も辞書の語も増やしていない |
| v0.83 | 文法は変えていない。新しい会話文200文ずつ（電話・誘い、天気・役所、場面を混ぜた会話）で見つけた、意味が変わる形・訳せない形を翻訳機で直した（記録は `docs/review/zcode_log.md`）。文法の語も辞書の語も増やしていない |
| v0.84 | 文法は変えていない。1つの語に2つ以上の意味があるとき、前後の語から訳す語を選ぶ仕組みを翻訳機に入れた（提案076）。文法の語も辞書の語も増やしていない |
| v0.85 | 文法は変えていない。第45弾の9語（副業・塾・空いている など）が日本語の訳に出るように、翻訳機の古い言いかえを外した。「空いている」は主語で訳し分ける（提案077） |
| v0.86 | 文法は変えていない。予定・時間の「空いている」を「時間がある」と訳すようにした。「今週と来週」「今週も来週も」の片方が訳から落ちる誤りを直した（提案078） |
| v0.75 | 節がつながった文を、訳せないときだけ節ごとに訳してつなぐようにし、逆の意味になる形（〜とは限らない = `no suli`、don't have to = `no nijo`、人に〜てと言われた = 人 + `pasu juo sati`、名詞 + でしょう = `putu pio`）を直した。会話に多い108語の言いかえ、everyone's など（提案070、§7）。見出し語も文法の語も増やしていない |
| v0.72 | 訳せない文だけ、近い言い方に直してもう一度訳す仕組みを入れた。〜してはいけない（be not allowed to）= `masi no`、自分で = `aloni`、大声で = `witute`、役所 = `sima opisa` を決め、会話の短い文と点検 第6回の形を直した。名前を109件足した（提案067、§7）。見出し語も文法の語も増やしていない |
| v0.71 | 訳に残る漢字の語296語とカタカナ27語を、辞書にある近い意味の語で読むようにした。名前を21件足した。全 + 名詞 = `epule`（提案066、§7）。内容語を50語追加（第42弾）。文法の語は増やしていない |
| v0.70 | 辞書にない日本語の複合動詞337語を、近い意味の動詞で読む表を入れた。出身・独身・〜し忘れる・〜まい・ようこそ、英語の despite・be aware of などの言い方を決めた（提案065、§7）。見出し語も文法の語も増やしていない |
| v0.69 | 日本語と英語の活用・文末の形を総当たりで調べ、訳せない形を直した。〜そう = `simo`、〜た方がよかった = `sati pasu`、確かさの語を引用の中に置く形、さもないと、残っている = `lemeno` を決めた（提案064、§7）。内容語を50語追加（第41弾）。文法の語は増やしていない |
| v0.50 | It is ADJ that S・〜のは本当だ、being kind・正直であること、あの家より大きい家、would rather A than B、受け身や使役のあとに並ぶ動詞の主語 を決めた（提案045、§7）。文法の語も見出し語も増やしていない |
| v0.49 | 裸の目的語の命令（Drink water.）、番号と順番（page 20・三番のバス）、next week が述語の文、誘いの 〜ない？、〜ないと、too many、いりません などを決めた（提案044、§7）。文法の語も見出し語も増やしていない |
| v0.48 | 短い返事（In the kitchen. / 台所で。）、時の語の まで・から・ごろ、前に・あとで、高くない店、どのくらい + 形容詞、whether to を決めた（提案043、§7）。文法の語も見出し語も増やしていない |
| v0.47 | 助動詞・進行・完了は並んだ動詞の全部にかかる（can read and write・読んだり書いたりできる）、A か B、〜なくなった を決めた（提案042、§7）。既存の語に日本語80個・英語119個を併記し、大学生・居酒屋・バス停などを語を並べて言う形にした。文法の語も見出し語も増やしていない |
| v0.4 | 疑問詞はその場置き、法副詞は副詞の位置（マーカーの前）と §7 に追記 |
| v0.4 | 同義語33語を deprecated にし（status / replaced_by 列を追加）、正本の選び方を §10.6 に記載 |
