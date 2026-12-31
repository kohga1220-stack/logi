# 作った文で確かめた、逆の意味・語尾・文のつなぎ・頼みごと（v0.74）

第8回の点検で、「ちょっと興味あるな」が「興味がない」になるなど、**逆の意味になる訳**が見つかった。どこまで広がっているかを、点検担当（Duet）が短い文を作って調べたもの。点検の対訳は使っていない。

## 1. 分かったこと

- 「〜ない」「〜わけではない」「〜なくてもいい」などの短い文 158、英語の否定・部分否定・二重否定など 153 は、**ほとんど正しく訳せる**。注意なしで意味が違うものは、日本語5、英語5だった（§2）。
- 語尾や書き出しを変えても、否定は落ちない。日本語 3,944文・英語 2,736文で、逆になったのは「〜な」と、「〜わけではないよ」の形だけだった（§3）。
- 節のつなぎは、「ので・から・けど・が・のに」、英語の because・if・although・but は、短い文なら外れない。外れるつなぎは、はっきり決まっている（§4）。**ここを直すのが、いちばん効くと思われる**。
- 会話の対訳で正しい訳が少ないのは、否定の規則のせいではなく、つなぎ・語・長さのせいだと考えられる（推測）。
- 頼みごとや敬語も、短い文ならほとんど正しい。外れるのは14の形（§5）。

判定は Duet 1人。

## 2. 注意なしで、意味が違うもの

| 例 | v0.74 | 何が起きたか | 直し方の案 |
|---|---|---|---|
| 行くとは限らない。 | `no iko.` | 「行かない」と同じ訳になる。文法 §7（提案025）で「前の節の否定」と決めた形なので、翻訳機の誤りではない。ただ、読む人には「行かない」に見える | 「行かないかもしれない」`mei no iko` にできないか、M1ko に聞く |
| 行かないとも限らない。 | `ipu no iko, no limito.` | 「行かなければ、限らない」になる | 「行くかもしれない」`mei iko` |
| どちらも好きではない。 | `wata sina olusi no pio suke.` | 「何のことも好きでない」になる | `pope`（両方）+ `no`。英語の neither と同じ |
| 行かないでほしい。 | `wonuto wipate ikona.` | 「行くことなしでほしい」になる。だれが行かないのかも出ない | 「行ってほしくない」と同じ `no wonuto tu tote ikona` |
| 何でもない。 | `waia no alo.` | 「なぜがない」になる | 「問題ない」`pulopa no alo` |
| I don't really have to go. | `mi masi leai no iko.` | 「行ってはならない」になる（**逆**） | `mi leai no nijo ikona`。really を外してから読む |
| Nobody doesn't know. | `awa no mo.` | 「だれも知らない」になる（**逆**） | 二重の否定は `ewa mo`（みんな知っている） |
| I don't have any friends. | `mi no oto mene pulena.` | 「友達が多くない」になる | any + 複数のときは `mene` を付けない |
| I would rather not go. | `mi lateli wutu no iko.` | 「かなり行かないだろう」になる | `mi no wonuto ikona`（行きたくない） |
| Too bad you can't come. | `tui male tu kani no komo.` | 「悪すぎる君は来られない」になる | `pio sae` + 節（残念だ） |
| It's far from cheap today.（語尾を足した文） | `li pio jale pulomute site tuteia.` | 「安いから遠い」になる。today がなければ正しい | 文のおわりの today・now を外してから読む |

## 3. 語尾と書き出しを変えたとき

もとの文に、次のものを付けて、訳の否定が変わらないかを機械で比べた。

- 日本語（29種）: よ、ね、よね、な、なあ、けど、けどね、し、って、かも、かな、んだ、んです、んだよね、んですけど、のよ、うん、、いや、、でも、、まあ、、正直、、実は、、私は など
- 英語（19種）: Yeah, / Well, / But / So / Actually, / Honestly, / I guess / …, you know / …, though / … right now / … today / …, to be honest / … yet など（No, は、訳に no が増えるので、数えていない。「いや、」も同じ）

| 外れる形 | 例 | v0.74 | 数 |
|---|---|---|---|
| ある・困る など + な | ちょっと時間があるな。 | `taima sumoli no alo!`**（注意なし・逆）** | 11/136。「行くな」「待つな」は禁止でも読めるので、ある・いる・困る・死ぬ・要る・分かる・できる だけ「なあ」にする |
| 〜たことがないわけではない + 語尾 | 会ったことがないわけではないよ。 | `mitona no pio tulue.`**（注意なし・逆）** | 語尾がなければ正しい |
| 〜し（文のおわり） | 兄は医者だし。 | `pulata toka [し?].` | **136/136**。いつも残る。「〜から」と同じか、落としてよい |
| 〜, to be honest（文のおわり） | The road is quiet, to be honest. | `loka pio kue pote piona [honest?].` | **140/144**。文頭の To be honest は正しい |
| Yeah・Oh + why don't you | Yeah, why don't you go? | `jesu, tu waia no iko ka ka?` | 書き出しがなければ `tu sati iko`。`ka` も2つ出る |

## 4. 2つの節をつなぐとき

それだけなら正しく訳せる短い節を2つ、つなぎの言葉でつないだ。日本語は 10 × 10 の100文ずつ、英語は 9 × 10 の90文ずつ。

### 日本語

| つなぎ | 残る語や注意が出た文 | 例 | v0.74 |
|---|---|---|---|
| ので・から・けど・が・のに・と思うので（ます・ですの形も） | 0/100 | 電車が遅れたので、家に帰った。 | `pikosu tulena pio jame, pasu letulo tote usa.` |
| **〜そうなので**（聞いた話） | **100/100** | 電車が遅れたそうなので、家に帰った。 | `tulena pasu letulo jame [そうな?] tote usa [ので?].` |
| **〜わけで** | **100/100** | 仕事が終わらないわけで、家に帰った。 | `soja pasu letulo atute [わけ?] ta li no pino tote usa.` |
| **〜ということで** | **100/100**（うち50は注意なしで語が落ちる） | 電車が遅れたということで、家に帰った。 | `tulena pasu letulo tote usa.` |
| 〜かもしれないので | 40/100 | 兄は医者かもしれないので、父に電話します。 | `pulata pono pama toka [ので?].` |
| 〜なんですけど・〜なんですが（名詞・形容動詞） | 20/20 | 兄は医者なんですが、友達と行きたい。 | `pulata pio [な?], patu pulata wonuto ikona witute pulena.` |
| 〜ませんし | 10/10 | 仕事が終わりませんし、家に帰った。 | `soja pasu letulo [し?] ta li no pino tote usa.` |
| 〜たくて・〜たかったら | 20/20 | 先生に質問したくて、家に帰った。 | `pasu letulo [くて?] ta li pasu topo kuwea tote titusa tote usa.` |
| 名詞 + で（〜であって） | 10/10 | 兄は医者で、父に電話します。 | `pulata pono pama atute toka.`**（注意なし。「医者で電話する」になる）** |
| 〜たらしいけど | 20/20 | 電車が遅れたらしいけど、家に帰った。 | `wenute tulena pio jame, [しい?], patu pasu letulo tote usa.` |
| 〜たところ | 13/20 | 電車が遅れたところ、父に電話した。 | `tulena pasu pono pama jame pupaka.` |

外れると、**前の節の語が後ろの節に混ざって、文が全部くずれる**。残る切れ端は1つでも、訳は読めない。

### 英語

うしろの節の種類で分けた（ふつうの文 63、please・can you 18、let's 9）。数は、訳が空か、残る語・注意が出た文。

| 形 | ふつうの文 | please・can you | let's |
|---|---|---|---|
| A, so B | 0/63 | 9/18 | 0/9 |
| A so B | 0/63 | 9/18 | 0/9 |
| A, but B | 0/63 | 9/18 | 0/9 |
| A but B | 0/63 | 9/18 | 0/9 |
| A, and B | 0/63 | 18/18 | 0/9 |
| A and B | 0/63 | 18/18 | 0/9 |
| B because A | 0/63 | 0/18 | 0/9 |
| Because A, B | 0/63 | 0/18 | 0/9 |
| Since A, B | 0/63 | 1/18 | 0/9 |
| If A, B | 0/63 | 0/18 | 0/9 |
| Although A, B | 0/63 | 9/18 | 0/9 |
| Even though A, B | 0/63 | 9/18 | 0/9 |
| I think A, so B | 0/63 | 9/18 | 0/9 |
| I heard that A, so B | 0/63 | 9/18 | 0/9 |
| So A, B | 0/63 | 18/18 | 0/9 |
| As A, B | 0/63 | 6/18 | 0/9 |
| It seems A, so B | 6/63 | 10/18 | 1/9 |
| A, which means B | 39/63 | 18/18 | 9/9 |
| A, then B | 63/63 | 18/18 | 9/9 |
| B, since A | 0/63 | 0/18 | 0/9 |
| B as A | 0/63 | 0/18 | 0/9 |
| Now that A, B | 21/63 | 13/18 | 3/9 |
| In case A, B | 0/63 | 0/18 | 0/9 |
| A, though B | 0/63 | 9/18 | 0/9 |
| B, even if A | 0/63 | 0/18 | 0/9 |
| A; B | 0/63 | 18/18 | 0/9 |
| A - B | 51/63 | 18/18 | 9/9 |

- **ふつうの文どうしは、ほとんど外れない**。外れるのは、うしろが please か can you のとき。`The train was late, but please wait a minute.` は空になる。それぞれを別の文として訳し、つなぎの語だけ前に置けば届く。
- `A, then B`・`A, which means B`・`A - B` は、ほぼ全部外れる。then は `leti`、which means は `sonu`、横線はコンマかピリオドとして読めば、いまの仕組みで訳せる見込み。
- Now that は、前の節が進行や can のときに外れる。Because と同じにしてよい。

ほかに、`The work is not finished.` が `[finished?]` になる。「終わっていない」`pinu no pino` が要る。

## 5. 頼みごと・申し出・敬語

「窓を開けて」を、頼む・申し出る・許しを求める・人にしてもらう などの形に変えた文と、あいさつ・敬語を、日本語134・英語130 作って訳した。**ほとんどは正しい**（〜てくれませんか、〜ていただけますか、〜ましょうか、〜てもらった、Could you …、Do you mind if I …、I'd like you to … など）。外れたのは次のもの。

| 例 | v0.74 | 何が起きたか |
|---|---|---|
| 窓を開けてもらっていいですか。 | `mi kani apelo winuta ka?`**（注意なし）** | 頼みごとが「私が開けてもいいか」になる。`pilisu, tu kani apelo winuta ka?` |
| 母に窓を開けてと言われた。 | `ewa pasu juo mama sati apelo winuta.`**（注意なし）** | 「みんなが母に言った」になる。言ったのは母 |
| 窓を開けたままにした。 | `pasu apelo winuta, e pasu topo.`**（注意なし）** | 「開けて、した」になる。「そのままにする」が落ちる。「開けっぱなし」も同じ |
| 窓を開けるだけでいい。 | `apelo winuta, patu onuli wonuto.`**（注意なし）** | 「開ける、でもほしいだけ」になる |
| お茶でもどう？ | `tu moli wonuto tia ka?`**（注意なし）** | 「もっと」が入る。「お茶はどうですか」は正しい |
| それで結構です。 | `pilisu, eno li tote mi!`**（注意なし）** | 「それをください」になる。`li pio oke` |
| 手伝ってくれて助かります。 | `elupo, e somena elupo.`**（注意なし）** | 「だれかが助ける」になる。`pio kupape`（ありがたい） |
| 父がお世話になっております。 | `pama pasu pekomo kelona.`**（注意なし）** | 「父が世話になった（成った）」になる。「先日はお世話になりました。」は、礼として正しく訳せる。同じにする |
| 窓を開けていただけると助かります。 | `somena onuli elupo winuta witute [る?].` | 「だけ」と読み違える。〜ていただけると / いただければ + 助かる・ありがたい・と思います は、どれも外れる |
| 窓を開けさせていただきます。 | `komo winuta.` | 「窓が来る」になる。〜させてもらいます も外れる |
| 窓を開けた方がいいですか。 | `pio ka?` | 前が全部落ちる。「〜た方がいい。」は正しい |
| Is it okay to open the window? | `li pio oke tote apele winuta ka?`**（注意なし）** | open を形容詞に読み、「開いた窓に対して」になる。Is it possible to …、It is my job to … も同じ |
| I managed to open the window. | `mi pasu mano apelona winuta.`**（注意なし）** | 「管理した」になる。`mi pinali kani pasu apelo winuta` |
| That's too bad. | `teliu tui pio male.`**（注意なし）** | 「悪すぎる」になる。「残念だ」 |

## 6. 使い方

ここの文は、翻訳機の検査（`web/test/`）に入れてよい。点検には使わない。
