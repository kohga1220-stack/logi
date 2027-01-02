# 提案 078: 予定・時間の「空いている」を「時間がある」と訳す

状態: **決定済み**。M1ko の「予定の訳も直してmainに入れて」（2027-01-02。Duet が伝えた「予定の『空いている』も、Claude Codeに直してもらい、mainに入れてよいか？」への返事）による。
版: v0.86。辞書と文法は変えていない。翻訳機（`web/translator.js`）だけを直した。

## 1. もとになった問題

v0.85（提案077）で「空いている」を主語で分けたが、予定・時間を言う文に誤りが残っていた（Duet の点検）。

- 「今週と来週空いてるよ」は、今週が消えて「来週は無人だ」（`pakate`）になった。v0.85 で悪くなった文。
- 「来週は空いていません」や、来月・3時が主語の文も `pakate` になる。前からの誤り。
- 「彼は今日空いている」は、ふつうの文なのに質問の文になる。前からの誤り。

## 2. 直し方と、選ばなかった案

| 案 | 内容 | 判断 |
|---|---|---|
| **A（選んだ）** | 「明日は空いていますか」の今の訳と同じ「時間がある」（`taima alo`、人が主語なら `oto taima`）にそろえる | 肯定・否定・過去・質問・「〜たら」が同じ形になる |
| B | 「暇だ」（`lasula`）にそろえる | 「明日は空いていますか」の今の訳まで変わる |

1. 日・週・月・年・曜日・時刻が主語の文は「時間がある」。人が主語の文は「（人は）時間がある」。
2. 「AとB」「AかB」「AもBも」の時の語（今週・来週・来月など）を1つにつなぐ。片方が訳から落ちていたのは、「空いている」だけでなく「今週と来週は忙しい」も同じだった。
3. 「〜は今日空いている」の最後が質問になる規則は、「か」か「？」があるときだけ働くようにした。
4. 席・部屋・手・電車・道・店の「空いている」の意味は変えていない。ただし、**主語のあとに時の語が来る文は、日が落ちたり、「この」が時の語にかかったりしていたので直した**（「駐車場は土曜日空いていますか」「この席は明日空いていますか」）。

## 3. 直す前と後

| 例文 | v0.85 | v0.86 |
|---|---|---|
| 今週と来週空いてるよ。 | `pio pakate nete wika.` | `taima alo iliu wika e nete wika.` |
| 来週は空いていません。 | `li no pio pakate nete wika.` | `taima no alo nete wika.` |
| 来月は空いています。 | `li pio pakate nete monata.` | `taima alo nete monata.` |
| 来月は空いていますか。 | `li pio pakate nete monata ka?` | `taima alo nete monata ka?` |
| 3時は空いています。 | `li pio pakate atute ula te.` | `taima alo atute ula te.` |
| 彼は今日空いている。 | `li oto taima atute tuteia ka?` | `li oto taima tuteia.` |
| 土曜日は空いていません。 | `satuka no pio pakate.` | `taima no alo atute satuka.` |
| 今日も明日も空いていません。 | `pope tuteia e moloa no pio pakate.` | `pope tuteia e moloa no alo taima.` |
| いつ空いていますか。 | `pio pakate ka?` | `taima alo atute wena ka?` |
| 明日空いていたら会いましょう。 | `ipu pio pakate moloa, misu mito!` | `ipu taima alo moloa, misu mito!` |
| この席は明日空いていますか。 | `seta pio pakate iliu moloa ka?` | `iliu seta pio pakate moloa ka?` |
| 今週か来週、空いていますか。 | `pio pakate iliu wika nete wika ka?` | `taima alo iliu wika o nete wika ka?` |
| 駐車場は土曜日空いていますか。 | `lalusa pio pakate ka?` | `lalusa pio pakate onute satuka ka?` |
| 店は午後空いている。 | `sopa oto taima atute apuja ka?` | `sopa no pio kuloke inute apuja.` |
| 明日は空いていますか。 | `taima alo moloa ka?` | 同じ |
| 明日は席が空いています。 | `seta pio pakate moloa.` | 同じ |

## 4. 測った結果

- 手元の日本語の文 146,081文（提案077 と同じもの）で、**訳が変わったのは13文。全部読み、悪くなったと判断した文は0**。判定は Claude 1人。この中に「来週は空いていません」のような文はほとんどないので、この数は「ほかの文を壊していない」ことの確かめで、予定の文が正しくなったことの証拠ではない。
- 予定・時間の文と、変えてはいけない文は、自分で 202文を作って確かめた（訳が変わったのは 117文）。この文を見ながら規則を直したので、初めて見る文での証拠ではない。
- 英語からの訳は、5,000文で変わった文が0。
- 検査: pytest 710 成功・221 スキップ・失敗0、`node --test web/test/*.test.js` 149 成功・失敗0、check_consistency・coin_words・synonyms・validate は成功。いままでのテストの期待する訳は、1つも変えていない。

## 5. 残っているもの

- 「あなたが空いている日」「彼が空いていれば」は `pakate`（人がいない）のまま。
- 主語のない「今空いていますか」は、席か、人か、店かが決まらないので `pakate` のまま。
- 「3時以降は空いています」「三時から五時まで空いています」は「暇だ」（`pio lasula`）になる。「3時以降は時間がある」と書くと「以降」が読めないため。
- 「3日空いている」は「3日に時間がある」と読む。「3日間」の意味かどうかは区別できない。
- 「来週か再来週」は、「か」が訳に出ないまま（`nete wika to wika aputi`）。再来週の語の作りが違うため。
- 「病院は月曜日は空いていない」は「混んでいる」（`osa pio kuloke`）になる。店の「空いている」と同じ読み方で、「開いていない」の意味かどうかは区別できない。
- 「午前は時間があります」の「午前は」は、辞書にない語として残る（前からの誤り）。
