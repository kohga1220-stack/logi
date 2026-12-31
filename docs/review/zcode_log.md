# zcode の作業記録: 会話の訳の直し（2027-01）

担当: zcode（M1ko の依頼、2026-12-31）。枝 `zcode/talk-202701`。起点は `origin/main` の `24027d6`（v0.79、#251 の直後）。
変えたのは `web/translator.js` と `web/test/`、この記録と `docs/review/zcode_*.txt` だけ。辞書（`dictionary/*.csv`・`web/lexicon.js`）・文法・`docs/WORKFLOW.md` は変えていない。

判定の記号: A（意味が保たれる）・B（一部欠ける）・C（意味が違う）・D（訳せない）。迷ったら低いほうに付ける。
数字は、すべて手元で実行した実測値。

## 0. 変更前の全検査（2026-12-31 22:20 〜 22:22 JST、`24027d6`、Python 3.11.15 / numpy 2.4.6 / scipy 1.17.1 / pytest 9.2.0 / node v25.9.0）

| 検査 | 結果 |
|---|---|
| `node --test web/test/translator.test.js` | 117 件、通過 117、失敗 0 |
| `node --test web/test/pending.test.js` | 14 件、通過 14、失敗 0 |
| `python -m pytest` | 710 通過、221 スキップ、警告 1（`test_pca_runtime` の RuntimeWarning）、失敗 0（99.78 秒） |
| `python tools/validate.py` | 辞書 3,929 語、違反 0、完全適合 100% |
| `python tools/synonyms.py --check` | deprecated 33 / 3,929、status OK |
| `python tools/check_consistency.py` | 食い違いなし |
| `node tools/forms_grid.js` | ja 208 形で訳せない 2（目安 3）・adj 883 形で 1（目安 2）・en 247 形で 0（目安 0）。終了コード 0 |
| `node tools/grid_check.js` | 72 型、語が落ちた文の合計 **1,130**（下の表）。終了コード 0 |

grid_check の変更前の内訳（型: 落ちた文 / 文数）。0 の型は省く。

words-en 60/13,504・words-ja 387/12,013・verbs-en 84/19,896・verbs-ja 86/24,911・patterns-en 24/5,400・patterns-ja 105/5,628・adj-en 107/13,125・adj-ja 68/8,023・adjunct-ja 6/1,560・clause-en 16/3,552・rel-en 3/270・ask-en 2/295・polite-ja 4/96・wh-ja 1/255・question-en 2/295・time-ja 1/220・short-en 48/7,863・short-ja 46/4,346・imp-en 78/10,281・fact-ja 1/48・share-en 2/228

## 段階1〜3（記入中）
