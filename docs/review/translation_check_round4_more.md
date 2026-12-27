# 第4回のあとで拾った、注意の出ない誤り（v0.67）

[第4回](translation_check_round4.md)の標本に使わなかった控えの文のうち、**未登録の語も注意もなく訳せた文を、日英あわせて666文読み**、意味の違う形を拾った。元の文を見ながら読んだので、**割合は出さない**（正しさの割合は、第4回の §2.3 を使う）。

例はすべて、見つけた誤りをもとに作った別の文で、9913f8b（v0.67）で確かめた。40の形がある。第4回の §5 と重なるものは除いた。

## 語の別の意味を選んでいる（英語）

| 番号 | 形 | 例 | v0.67 | 何が起きたか |
|---|---|---|---|---|
| 1 | was held on 日 | The meeting was held on Monday. | `somena pasu mato mitina moputa.` | 「会議を待った」。hold on（待つ）と読んでいる。場所だけの「was held in the park」は `olako` で出る |
| 2 | pretty + 形容詞 + 名詞 | It is a pretty big house. | `li pio kupe lase usa.` | 「かわいい」。「That was pretty easy.」は `lateli` で正しい |
| 3 | great + 悪いもの | He suffered great pain. | `li pasu sukelo kulipe pema.` | 「素晴らしい痛み」。`lase`（大きい）などが要る |
| 4 | 人名 Mark など、普通の語と同じ名前 | Mark told her. | `maluka pasu juo tote li.` | 「印」が話したことになる。文の頭の大文字だけでは見分けにくいが、動詞が tell・say・come なら人 |
| 5 | a fan of | I am a fan of that singer. | `mi pio teliu sinela nana.` | 「扇風機」 |
| 6 | long term | I need a long term plan. | `mi nijo lote semesa puloa.` | 「長い学期」 |
| 7 | cover the cost | The insurance will cover the cost. | `inupa putu pulo kosa.` | 「費用にかぶせる」。table のときは正しい |
| 8 | Would 曜日 work for you? | Would Monday work for you? | `moputa wutu woko pote tu ka?` | 「月曜があなたのために働くか」 |
| 9 | come down with 病気 | She is coming down with a cold. | `li konu teseno witute kolata.` | 「降りる」 |
| 10 | Thank you for holding.（電話） | Thank you for holding. | `mi tanako tu pote olakona.` | 「押さえてくれて」。hold on a moment は直っている |
| 11 | any time | You can come any time. | `tu kani komo taima.` | 「時間に来る」。`anati`（いつでも）がある |
| 12 | clear up（is going to） | It is going to clear up. | `li putu tito.` | 「片付ける」。hope it clears up は `pilito` で直っている |

## 文の形の読み違い（英語）

| 番号 | 形 | 例 | v0.67 | 何が起きたか |
|---|---|---|---|---|
| 13 | say when + 節 | Did he say when he will come? | `li pasu juo, wenute li putu komo ka?` | 「彼は来るとき、言ったか」。know when は正しい |
| 14 | 〜self（自分で） | I made it myself. | `mi pasu meko selu pote li.` | 「それのために自分を作った」。`atute selu` が日本語側にある |
| 15 | It sounds like + 名詞 | It sounds like a good plan. | `li pio sime tote kute puloa.` | `sime tote` は「似ている」。seem like は `simo kasolu` で出る |
| 16 | have nothing / something to do with | I have nothing to do with it. | `mi oto noka pote topona witute li.` | 「それとするために何もない」 |
| 17 | It is time + 過去の節 | It is time you went to bed. | `li pio taima ta tu pasu neo ta.` | 「あなたが寝た時間」。It is time to go は意味が通る |
| 18 | In tears, | In tears, she left the room. | `li pasu lepo luma inute mene tipa.` | 「多くの涙の中の部屋」とも読める |
| 19 | the other day | I met him the other day. | `mi pasu mito otese teia tote li.` | 「別の日」。文の頭に来ると注意が出る |
| 20 | one of the N of 国 | Rice is one of the products of Japan. | `laisa pio pa Sapanu mene paloa.` | 「1つの、日本の多くの産物」。`pulomute` か `inute` が要る |
| 21 | Which is yours, A or B? | Which is yours, this or that? | `tu sina o iliu o teliu pio wata ka?` | 「あなたのものかこれかあれは何か」 |

## 日本語

| 番号 | 形 | 例 | v0.67 | 何が起きたか |
|---|---|---|---|---|
| 22 | 〜には…が与えられなかった | 彼女には機会が与えられなかった。 | `li kani pasu no kunano tana.` | 「彼女が与えられなかった（能力）」。肯定の「賞が与えられた」は直っている |
| 23 | 〜は…（だ）とわかった | この本は役に立つことがわかった。 | `iliu pupa pasu weko piona use.` | 本が分かったことになる |
| 24 | N しか〜ない（方法・道） | 手伝うしか方法がない。 | `onuli elupo, patu meta alo.` | `patu meta alo`（しかし方法がある）が付く |
| 25 | 〜へ行く道を教える | 彼は駅へ行く道を教えてくれた。 | `li pasu juo loka ta iko tote sutea tote ta.` | 節の終わりが崩れて読めない。「駅までの道」は正しい |
| 26 | 〜は人気がある | この店、人気あるよ。 | `iliu sopa alo popala.` | 「店が人気でいる」。「が」があると正しい |
| 27 | 〜て見ます・〜て見て（漢字） | やって見ます。 | `topo, e sio.` | 「して、そして見る」。かなの「やってみます」は `topo` になる |
| 28 | 〜なくて。（言いさし） | 鍵を探したけど、見つからなくて。 | `pasu satuso kia, patu somena no paino!` | 「だれか、見つけるな！」という命令になる |
| 29 | あなたがよければ | あなたがよければ、始めます。 | `ipu tu pio kute, sutato.` | 「あなたが良い人なら」 |
| 30 | どちらにしても | どちらにしても、明日行く。 | `tuso wata, e iko moloa.`（注意あり） | 「何かを選んで、そして」。「選ぶ」と読んだという知らせは出る |
| 31 | 正直、〜 | 正直、私は疲れた。 | `one mi pio tilete.` | 「正直な私」 |
| 32 | 〜年前でしたっけ | 五年前でしたっけ。 | `pasu oto pe ila pipolu ka?` | `oto`（持つ・年齢）が付く |
| 33 | もうすでに | もうすでに終わった。 | `oleti oleti pasu pino.` | `oleti` が2つ並ぶ |
| 34 | もう一つ聞く | もう一つ聞いてもいいですか。 | `mi kani oleti oo pa ka?` | `oleti`（すでに）と `oo`（耳で聞く） |
| 35 | 締め出す | 彼は犬を締め出した。 | `li pasu sutato titenona tuka.` | 「〜し始める」と読んでいる。「追い出す」は `ukupo` で正しい |
| 36 | ほこりを払う | 服のほこりを払う。 | `pako kulosa tusata.` | 「お金を払う」 |
| 37 | よく + する | 散歩をよくする。 | `koso waka kute.` | 「散歩を良くさせる」。「よく散歩をする」は正しい |
| 38 | 普段より + 形容詞 | 普段より遅く寝た。 | `usui leti pasu neo.` | 「普段、遅く寝た」。「いつもより早く」は比べる形で正しい |
| 39 | 楽しみにされる（尊敬） | 客は食事を楽しみにされています。 | `somena ito kesuta atute pusisa.` | 受け身と読み、だれかが客を食べる |
| 40 | 始めましょうか | 始めましょうか。 | `mi sati sutato ka?` | `mi`（私が始めるべきか）。誘いは `misu` |

## 先に直すとよいもの

意味がほとんど逆か、まったく別になり、ふだんの文によく出るもの: 1（held on）、2（pretty big）、3（great pain）、4（Mark）、13（say when）、14（myself）、22（与えられなかった）、23（〜とわかった）、28（見つからなくて）、35（〜出す）。

直すときは、同じ語の正しい読みを壊していないかも見てほしい。右の欄に、今すでに正しい近い形を書いた（ほかに: `She has a pretty dress.` の pretty、`He is a great man.` の great、`The mark is red.` の mark、「彼は歌い出した。」の 〜出す）。

## 出典

- Tatoeba. *Tatoeba: Collection of sentences and translations*. https://tatoeba.org （CC BY 2.0 FR）
- Rikters, M., Ri, R., Li, T., & Nakazawa, T. (2019). Designing the Business Conversation Corpus. *Proceedings of the 6th Workshop on Asian Translation*. https://www.aclweb.org/anthology/D19-5204.pdf

BSD corpus の文は、ここには1文も写していない。
