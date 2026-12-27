# 提案 061: 文の入口と、注意の出ない誤りの直し（その4）

状態: **決定済み**。M1ko の「全て一任する」「おすすめどおりにやって」（2026-12-26 まで）と「さらに自己アップデートを続けて」（2026-12-27）により、Claude が選んで実装した（v0.66）。語は増やしていない。仕様は docs/grammar.md §7。

## 1. 何をしたか

提案060 の続きとして、調整用の文（docs/review/tatoeba_ids_used.txt）を乱数の順に通し番号 2009 まで読み、**未登録の語も注意もないのに意味が違う訳**を直した。文の最初で読み方を間違える形（*There must be*・*Here comes*・*What did you make*・ある日・これが〜）が多かった。

英語の文で、カンマの前だけが訳せないときは、カンマの後ろだけを訳し、「「X」は訳していません（カンマの後ろだけを訳しました）。」と注意を出すようにした。黙って落とさない。

## 2. 決めたこと

| 形 | 選んだもの | 理由・ほかの案 |
|---|---|---|
| 私のもの・mine・Tom's・誰のですか | 持ち主 + `sina`: `iliu pupa pio mi sina.`、`iliu kala pio kua sina ka?` | 前は `iliu pupa pio mi`（この本は私だ）と同じ形だった。`sina`（もの）を置くのは、大きいの = `lase sina` と同じ決まり。別の案の `pelono`（属する）は、*bigger than yours* のような比べる文に使えない |
| a few と few、a little と little | a few = `sepele`、few = `piue`。a little = `sumole`・`sumoli`、little（ほとんどない）= `piue` | 「少しある」と「ほとんどない」は意味が反対に近い。数えられない名詞の little も `piue`（少数の）で表す。`elumi no`（ほとんど〜ない）の案は、語の並びが変わるので見送った |
| ある日・ある人・ある村 | `pa` + 名詞（`pa teia`）| *one day* と同じ。前は「在る」と読んで `teia ta alo` になっていた。`some` は「いくつかの」なので使わない |
| 濡れた・破れた・乾いた・太った | `pasu pekomo` + 形容詞 | 「〜になった」。前は `pio wete`（濡れている）で、過去が消えていた |
| 興奮した・感動した・満足した・がっかりした | `pasu pio` + 形容詞 | 同じ理由。「疲れた」は、これまでどおり今の状態 `pio tilete` |
| There must be N. | N + 助動詞 + `alo`: `misupa masi alo.` | There is N と同じ並び |
| きれい | 花・月・声・絵・人は `piete`（美しい）、部屋・水・手は `kulene`（清潔な） | 何がきれいかで分ける |
| X, not Y・AでなくB | `no` の節 + `, patu` + 肯定の節 | 提案038 と同じ |
| 学校・仕事を休む | `no iko tote sukula` | `lesuno`（休息する）では「学校を休ませる」になる |

## 3. 直した主なもの

「前」は、v0.65 を動かして確かめた訳。

| 文 | 前（v0.65）| 今 |
|---|---|---|
| There must be a mistake. | `masi teli pio misupa`（そこは誤りに違いない）| `misupa masi alo` |
| What did you make? | `tu pasu koso wata ka`（何をさせた）| `tu pasu meko wata ka` |
| Is your wife Japanese? | `tu waipa Sapanu lanua pio ka`（日本語）| `tu waipa pio Sapanu mana ka` |
| Is this Tom's bag? | `iliu Tomu teka pio ka`（述語がない）| `iliu pio Tomu teka ka` |
| The plane took off at nine. | `palana pasu unapo …`（脱いだ）| `palana pasu tepato …` |
| I regret saying that. | `mi likulo pemopa teliu`（ことわざ）| `mi likulo juona teliu` |
| A rat ran across the road. | `muka pasu mito loka`（道に出会った）| `muka pasu kulupo loka` |
| This is my wife, Mary. | `Meali, iliu pio mi waipa`（メアリーさん、）| `iliu pio mi waipa Meali` |
| All we can do is hope. | `epule misu kani pio oka` | `misu kani onuli opo` |
| 君の微笑みはいつも私を幸せにしてくれる。| `pilisu, … koso mi ape!`（命令）| `tu mumija aloi koso mi ape` |
| これが昨日買った本だよ。| `pio pupa ta iliu pasu puo ta …`（これが買った本）| `iliu pio pupa ta pasu puo ta jesutea` |
| 私はその方法でも試してみた。| `mi pio teliu meta, patu …`（私は方法だが）| `mi olusi pasu tolo teliu meta` |
| 仕事を見つけないと。| `ipu no paino soja`（見つけなければ）| `masi paino soja` |
| 料理が冷めてしまっています。| `kukona pinu sijo, e alo` | `kukona pinu sijo` |
| 傘を持って行く。| `oto umuta`（持っている）| `kalo umuta` |
| どうか許して下さい。| `pilisu, aua pokio!`（どのように）| `pilisu, pokio!` |

ほかに、Here comes X・kept me waiting・leave X alone・on my own・a few・If only・〜たものだ・〜ますように・なぜ〜んだ・〜てもらえる？・〜ずにはいられない・右手・昨日は雪だった などを直した。

## 4. 測った結果

- 11,919組の日英で、v0.65 と訳が変わった文を全部読んだ（日本語 約370文・英語 約260文）。日本語で1文だけ注意が増えた（「静かにしていましょう。」。意味は良くなった）。
- 未登録の語も注意もなく訳せた文の割合（**正しさの割合ではない**。調整に使っていない2,000文）: 日本語 47.0% → 47.6%、英語 64.9% → 65.6%。
- 11,919組のうち、日英の訳が両方とも注意なしの組（4,889組）で、2つの訳が完全に一致した割合: 15.6% → 15.9%。
- `tools/grid_check.js` に round4-ja（70文）・round4-en（98文）を足した（全部で70個）。落ちた文は 0。この検査で、読んで直しただけでは *Is Tom Japanese?*・*Leave Tom alone.* に効いていないことが見つかり、直した。
- 直したあとの正しさの割合は、測っていない。

## 5. 点検のための文の指紋

点検の標本から、調整に使った文を外せるように、`docs/review/tatoeba_hashes_used.txt` を足した。文そのものは載せず、ハッシュだけを並べている（作り方はファイルの先頭）。番号だけで外すと、番号の違う同じ文が残る。手元の対訳168,858組では、そのような組が5,721組あった。

## 6. 残っているもの

- I called my brother Ken（ケンと呼んだ、になる）、He is inside・中は暑い、The can is empty（can が助動詞になる）
- 冬には枯れる植物もある、とてもそこまで手が回らない、5月は4月のあとにくる（主語が落ちる）
- 提案060 §5 のうち、made for the restaurant のほか
