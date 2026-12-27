# 提案 058: 〜したいこと・好きと嫌い・whether と、点検 第2回の誤りの直し

状態: **決定済み**。M1ko の一任（「全てお任せで」「おすすめで」2026-12-26）により、Claude がおすすめを選んで実装した（v0.63）。語は増やしていない。仕様は docs/grammar.md §7。

Duet の点検 第2回（v0.62、`docs/review/translation_check_v062.md`、#183）で挙がった誤りを、例の文だけでなく形ごとに直した。

## 1. いちばん大きかった誤り

「見たい映画がある」が `mupa ta li wonuto siona alo`（見たがっている映画がある）になり、**注意も出ていなかった**。主語のない「〜たい＋名詞」を、いつも「名詞が〜したがる」と読んでいたため。

| 案 | 見たい映画 | |
|---|---|---|
| **A（採ったもの）** | `mupa ta wonuto siona ta` | 物の名詞は、したいことの相手。「私が見たい映画」（`mupa ta mi wonuto siona ta`）と同じ形で、主語だけがない。省かれた主語は補わない、という前の決定にも合う |
| B | `mupa ta mi wonuto siona ta` | 主語を「私」と決めてしまう。「見たい映画はある？」では間違う |
| C | いまのまま | 意味が逆になる |

人の名詞は、文で分ける: 「会いたい人」は `mana ta wonuto mitona tote ta`（会う相手）。「行きたい人」は、これまでどおり `mana ta li wonuto ikona`（行きたがる人）。

## 2. 決めたこと

| 場面 | 採ったもの | 理由 |
|---|---|---|
| 彼は犬が好きだが、私は嫌いだ | `li laiko tuka, patu mi amo tuka` | 後ろの「は」が人なら主語で、相手は前の文と同じ。v0.62 は「私を嫌う」だった |
| 犬は好きだが、猫は嫌いだ | `laiko tuka, patu amo kata` | 人でなければ、好き・嫌いの相手 |
| 2週間で・三日で・一時間で | `inute to wika` | 終わるまでの長さは `inute`（英語の in two weeks と同じ）。これまで、`atute`・`inute`・前置詞なしの3通りに分かれていた |
| 父は遅すぎると思っている | `pama konu omo tui pio supe` | 「〜と思っている」の「は」の人は、思う人。「この車は安いと思っている」は、車が安い |
| 楽しいといいですね・降らないといいね | `opo …` | 「彼が来るといいですね」（`opo li komo`）と同じ |
| 先生、質問です | `titusa, kuwea alo` | 呼びかけ＋「質問がある」 |
| 書類に目を通す | `jejo tokema` | 確かめる |
| 許可・手紙をいただく | `leso …` | もらう。お茶・食べ物も同じ |
| It doesn't matter whether he comes. | `li komo ka no pio ime` | 節 + `ka` を主語に置く（文法書 §7、提案040 の「〜かは秘密だ」と同じ） |
| Something is the matter with him. | `sema pasu apo tote li` | 「彼に何かが起きた」。v0.62 は `jupuwa`（物質・事柄）をあてていた |
| a matter（事柄）| `pulopa` | 話し合う・重要な matter は「問題」 |
| order soup | `meko oleja pote suma` | 注文は `oleja`。人に命じる order は `olo` のまま |
| engaged in | `woko onute` | 婚約（`ename`）と分ける |
| I found the book difficult. | `mi pasu paino pupa pasu pio tipike` | 「難しいと分かった」。「難しい本を見つけた」と分ける |

ほかに、`the board`（役員会 = `kemima`）、`plain`（質素な = `simupe`）、*Has your brother got*、*No trouble at all*、*No problem, see you tomorrow*、*What happened to Tom?*（人の名前が続くと訳せなかった）、*There is no longer any water*（v0.62 は「そこは水ではない」）、*Do you live here any longer?*、皿を六枚と箸を八膳、大人2人と子供3人で行く、お金をためる を直した。

## 3. 直さなかった指摘

- 「彼が来るかどうかは問題ではない」= `li komo ka no pio pulopa`。節 + `ka` を主語に置く形は、文法書で決めてある。
- 「急がなくてもいい」= `kani no`。提案004・006で決めたことなので、変えていない。`no nijo` + 動名詞（必要はない）に変えるかは、M1ko に聞く（docs/STATUS.md）。→ 提案059（v0.64）で変えた。

## 4. 測った結果

- 未登録の語も注意もなく訳せた文の割合（日本語 / 英語）: 調整に使った3,000文 47.5% / 68.6% → 47.6% / 68.6%、使っていない2,000文 46.8% / 65.0% → 46.9% / 65.0%。**正しさの割合ではない。** 点検で分かったとおり、形を1つずつ直しても、ふつうの文の割合は少ししか動かない。
- 11,919組の日英で、注意なしのまま訳が変わった文を、前の版と並べて全部読んだ。訳せなくなった文はない。
- `tools/grid_check.js` に round2-ja（145文）と round2-en（49文）を足した（全部で64個）。v0.62 では 22文・30文で語が落ちるか違っていた → 0。
- もとの62個のうち、words-en・verbs-en・imp-en で数が27文増えた（43→47、59→76、69→75）。すべて、注文の order（`olo` → `oleja`）と、事柄の matter（`jupuwa` → `pulopa`）の文で、この提案で訳し分けたもの。検査は辞書のもとの語が出るかを見るので、数に入る。語は抜けていない。ほかの59個は変わらない。

## 5. この提案に含まれないもの

- 訳の正しさの測り直し。直した本人でない担当が、別の文で行う。
- *Whether you like it or not, …*、*I found Tom asleep*（`asleep` が未登録）。
- 訳せない語が主語・述語・目的語に残る文（点検の判定 D、320文のうち105文）。語を足す第39弾で減らす。

## 6. 調整に使った文の一覧

`docs/review/tatoeba_ids_used.txt` に、翻訳機の調整と測定に使った Tatoeba の文の番号（18,205件）を置いた。次の点検で、標本からこの文を外せる。文そのものは載せていない。
