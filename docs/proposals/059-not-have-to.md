# 提案 059: 〜なくてもいい・don't have to は `no nijo` + 動名詞

状態: **決定済み**。M1ko が 2026-12-27 に承認した（Duet の会話で「おすすめで」と返事をし、そのあと「『急がなくてもいい』の訳は、kani no ulo から no nijo ulona（no nijo + 動名詞）に変える」という連絡を承認して送った）。Claude が実装した（v0.64）。語は増やしていない。仕様は docs/grammar.md §4・§7。

## 1. 何が困るか

「急がなくてもいい」は、提案006（v0.15）で `kani no`（してよい + 否定）と決めた。`kani no` は「できない」と同じ形なので、`tu kani no ulo.` は「あなたは急げない」とも読める。Duet の点検 第2回でも指摘された。「急ぐ必要はない」と過去の「急がなくてもよかった」は、同じ理由で v0.54 から `no nijo` + 動名詞になっている。

## 2. 決めたこと

| 案 | 急がなくてもいい | |
|---|---|---|
| **A（採ったもの）** | `tu no nijo ulona`（急ぐ必要はない）| 「できない」と分かれる。過去・「必要はない」と同じ形になる。`nijo`（必要とする）は辞書にある |
| B | `tu kani no ulo` のまま | 「急げない」と区別できない |

- 英語の *You don't have to hurry.*・*You need not hurry.* も同じ（提案006 で、日本語と英語を同じ1つの決まりにしているため）。
- 主語は、提案006 のまま。日本語で主語がなければ、平叙文は `tu`、疑問文は `mi` を補う。
- 許可の `kani`（してもいい）と、禁止の `masi no`（してはいけない）は変えない。`kani no` は「できない」だけに使う。

## 3. あわせて直したこと

| 文 | 前 | 今 |
|---|---|---|
| お金を払わなくてもいい人 | `oluto no pako mopa, kute mana`（払わないのに、良い人）| `mana ta li no nijo pakona mopa` |
| 急がなくてもいいので、嬉しい | `oluto no ulo, pikosu pio kute, …` | `pikosu no nijo ulona, pio kulate` |
| 金持ちでなくてもいい・高くなくてもいい | 訳せない | `no nijo piona lise`・`no nijo piona ile` |
| 急ぐ必要はないですか | 訳せない | `no nijo ulona ka?` |
| You won't have to wait. | 訳せない | `tu putu no nijo matona` |
| You needn't have taken an umbrella. | `tu kani pinu no teko …` | `tu pasu no nijo tekona …` |

## 4. 測った結果

- 11,919組の日英で、訳が変わった文（15文）を全部読んだ。どれも `kani no` が `no nijo` + 動名詞に替わったもので、訳せなくなった文はない。未登録の語も注意もなく訳せた文の割合は変わらない（使っていない2,000文で日本語 46.9% / 英語 65.0%。**正しさの割合ではない**）。
- `tools/grid_check.js` に noneed-ja（126文）と noneed-en（75文）を足した（全部で66個）。落ちた文は 0。

## 5. この提案に含まれないもの

- 「お金がなくてもいい」（ない が動詞でない形）。いまは注意が出る。
