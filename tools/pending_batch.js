// web/pending.js（翻訳機の仮の語）を、JSON の入力でまとめて動かす。tests/test_web_pending.py が Python 版と比べるのに使う。
//   echo '{"mode":"propose","items":[["walrus","noun",0,"",true]]}' | node tools/pending_batch.js
//   echo '{"mode":"coin","items":[["walrus","noun"]]}' | node tools/pending_batch.js
const fs = require('node:fs');
const path = require('node:path');
const lexicon = require(path.join(__dirname, '..', 'web', 'lexicon.js'));
const { createPendingCoiner } = require(path.join(__dirname, '..', 'web', 'pending.js'));

const input = JSON.parse(fs.readFileSync(0, 'utf8'));
if (input.pending) lexicon.pending = input.pending;   // テスト用: 保存した仮の語を差し替える
const coiner = createPendingCoiner(lexicon);
let out;
if (input.mode === 'coin') out = input.items.map(([en, pos]) => coiner.coin(en, pos));
else out = coiner.proposeAll(input.items);
process.stdout.write(JSON.stringify(out));
