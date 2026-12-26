// 実行: node --test web/test/pending.test.js
// web/pending.js（仮の語）と、翻訳機の { pending } の組み込みのテスト。
// Python 版（tools/pending_words.py）と同じ結果になることは tests/test_web_pending.py が確かめる。
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const lexicon = require('../lexicon.js');
const { createTranslator, PENDING_MARK } = require('../translator.js');
const { createPendingCoiner, checkWord, sound } = require('../pending.js');

const coiner = createPendingCoiner(lexicon);
const plain = createTranslator(lexicon);
const withPending = createTranslator(lexicon, { pending: coiner });
const allForms = new Set(lexicon.concat(lexicon.retired).map((e) => e.w));

test('lexicon.js に廃止した語の形（retired）が入っている', () => {
  assert.ok(Array.isArray(lexicon.retired) && lexicon.retired.length > 0);
  lexicon.retired.forEach((e) => assert.ok(e.w && e.pos));
});

test('辞書にない英語の名詞に、規則を満たす仮の形をつける（辞書の形・廃止した形とは重ならない）', () => {
  const r = coiner.propose('walrus');
  assert.strictEqual(r.status, 'OK');
  assert.strictEqual(r.pos, 'noun');
  assert.ok(r.coined);
  assert.ok(r.form.endsWith('a'));
  assert.ok(!allForms.has(r.form));
  assert.deepStrictEqual(checkWord(r.form, 'noun'), []);
});

test('既存の語は造語しない（tests/test_pending_words.py と同じ例）', () => {
  const r = coiner.propose('pigeon');
  assert.strictEqual(r.status, '既存');
  assert.strictEqual(r.form, 'jipea');
  assert.ok(!r.coined);
});

test('機能語・数詞は造語しない', () => {
  ['whether', 'million', 'tenth'].forEach((w) => {
    const r = coiner.propose(w);
    assert.ok(!r.coined, w + ': ' + r.status);
  });
});

test('同じ入力なら同じ形（他の語に左右されない）。別の語が同じ形になったら同形の注意を出す', () => {
  const alone = coiner.propose('walrus').form;
  const rows = coiner.proposeAll([['narwhal', 'noun', 0, '', true], ['walrus', 'noun', 0, '', true], ['walruses', 'noun', 0, '', true]]);
  assert.strictEqual(rows[1].form, alone);
  assert.strictEqual(rows[2].form, alone);   // 複数形は原形で造語する
  assert.ok(rows[1].status.includes('同形: walruses'));
  assert.ok(rows[2].status.includes('同形: walrus'));
});

test('品詞を指定できる。品詞の名前が違うときはエラー', () => {
  assert.ok(coiner.propose('snorkel', 'verb').form.endsWith('o'));
  assert.throws(() => coiner.propose('snorkel', 'prep'));
});

test('音訳の規則（coin_words.py の sound と同じ）', () => {
  assert.strictEqual(sound('phone'), 'pon');
  assert.strictEqual(sound('church'), 'sulus');
  assert.strictEqual(sound('yellow'), 'jelo');
});

test('pending.js は外に通信しない', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'pending.js'), 'utf8');
  ['fetch(', 'XMLHttpRequest', 'WebSocket', 'import(', 'require('].forEach((s) => assert.ok(!src.includes(s), s));
});

test('翻訳機: 英語の未登録語を、仮の語（印つき）にする', () => {
  const form = coiner.propose('zebra').form;
  const r = withPending.translate('I eat a zebra.', 'en');
  assert.strictEqual(r.logi, 'mi ito ' + form + PENDING_MARK + '.');
  assert.deepStrictEqual(r.unknown, []);
  const it = r.items.find((x) => x.w === form);
  assert.ok(it && it.pending && it.gloss.startsWith('仮の語'));
  assert.ok(r.notes.some((n) => n.includes('仮の語') && n.includes('zebra → ' + form)));
  assert.deepStrictEqual(r.pending.map((p) => p.word), ['zebra']);
});

test('翻訳機: { pending } を渡さなければ、これまでどおり [語?] のまま', () => {
  const r = plain.translate('I eat a zebra.', 'en');
  assert.ok(r.logi.includes('[zebra?]'));
  assert.strictEqual(r.pending, undefined);
});

test('翻訳機: 動詞の位置の未登録語は動詞として仮の語にする', () => {
  const v = coiner.propose('snorkel', 'verb').form;
  assert.strictEqual(withPending.translate('They snorkeled yesterday.', 'en').logi.split(' ').slice(0, 3).join(' '), 'lisu pasu ' + v + PENDING_MARK);
  assert.strictEqual(withPending.translate('I can snorkel.', 'en').logi, 'mi kani ' + v + PENDING_MARK + '.');
});

test('翻訳機: 文の途中の大文字の語（人名・地名）と、日本語の入力には、仮の語をつけない', () => {
  const r = withPending.translate('I see a walrus in Kyoto.', 'en');
  assert.deepStrictEqual(r.unknown, []);
  assert.ok(r.logi.includes('Kioto'));   // 名前は、提案029 の書き方
  assert.deepStrictEqual(r.pending.map((p) => p.word), ['walrus']);
  assert.ok(r.logi.includes(coiner.propose('walrus').form + PENDING_MARK));
  const ja = withPending.translate('私はシマウマを食べる。', 'ja');
  assert.deepStrictEqual(ja.unknown, ['シマウマ']);
});

test('翻訳機: 仮の語は訳のあいだだけ足し、辞書や次の訳に残さない', () => {
  const n = lexicon.length;
  withPending.translate('I eat a zebra.', 'en');
  assert.strictEqual(lexicon.length, n);
  assert.ok(plain.translate('I eat a zebra.', 'en').logi.includes('[zebra?]'));
  assert.strictEqual(withPending.translate('I eat a zebra.', 'en').logi, withPending.translate('I eat a zebra.', 'en').logi);
});

test('翻訳機: 未登録語のない英語の文は、{ pending } があっても訳が変わらない', () => {
  const src = fs.readFileSync(path.join(__dirname, 'translator.test.js'), 'utf8');
  const sentences = new Set();
  const re = /'([A-Z][A-Za-z0-9 ,'’-]*[.?!])'/g;
  let m;
  while ((m = re.exec(src))) sentences.add(m[1]);
  let checked = 0;
  const diffs = [];
  sentences.forEach((s) => {
    const a = plain.translate(s, 'en');
    if (!a.logi || a.unknown.length) return;
    checked += 1;
    const b = withPending.translate(s, 'en');
    if (b.logi !== a.logi) diffs.push(`${s} => ${b.logi}（元: ${a.logi}）`);
  });
  assert.ok(checked >= 40, `確かめた文が少ない: ${checked}`);
  assert.deepStrictEqual(diffs, []);
});
