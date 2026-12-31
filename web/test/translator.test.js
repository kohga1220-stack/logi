// 実行: node --test web/test/
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const lexicon = require('../lexicon.js');
const { createTranslator, numberToLogi } = require('../translator.js');
const translator = createTranslator(lexicon);

// corpus/examples.csv（引用符つきの行を含む）を読む
function readCorpus() {
  const text = fs.readFileSync(path.join(__dirname, '..', '..', 'corpus', 'examples.csv'), 'utf8');
  return text.trim().split('\n').slice(1).map((line) => {
    const m = /^(\d+),([^,]+),(?:"([^"]*)"|([^,]*)),(.*)$/.exec(line.trim());
    return { id: Number(m[1]), feature: m[2], logi: m[3] !== undefined ? m[3] : m[4], ja: m[5] };
  });
}

// 英語から入れる願いの言葉（112〜114）は、日本語からは入れない
const UNSUPPORTED_JA = new Set([112, 113, 114]);

test('corpus: 対応する日本語の例文は例文集の Logi と一致する', () => {
  const failures = [];
  readCorpus().forEach((row) => {
    if (UNSUPPORTED_JA.has(row.id)) return;
    const got = translator.translate(row.ja, 'ja').logi;
    if (got !== row.logi) failures.push(`${row.id}: ${row.ja} => ${got} (期待: ${row.logi})`);
  });
  assert.deepStrictEqual(failures, []);
});

test('corpus: 未対応とした例文は、辞書にない語を [語?] で示す', () => {
  readCorpus().forEach((row) => {
    if (!UNSUPPORTED_JA.has(row.id)) return;
    const r = translator.translate(row.ja, 'ja');
    assert.notStrictEqual(r.logi, row.logi, `${row.id} が対応済みになったので UNSUPPORTED_JA から外してください`);
  });
});

const EN_CASES = [
  ['I eat bread.', 'mi ito pana.'],
  ['The dog drinks water.', 'tuka liko jeta.'],
  ['I see a big cat.', 'mi sio lase kata.'],
  ['I ate an apple.', 'mi pasu ito apa.'],
  ['He will go to school.', 'li putu iko tote sukula.'],
  ['The dog is running.', 'tuka konu lano.'],
  ['He has eaten the apple.', 'li pinu ito apa.'],
  ['I do not eat bread.', 'mi no ito pana.'],
  ["I don't eat bread.", 'mi no ito pana.'],
  ['He did not come.', 'li pasu no komo.'],
  ['I was reading.', 'mi pasu konu loto.'],
  ['Do you eat an apple?', 'tu ito apa ka?'],
  ['What food do you like?', 'tu laiko wata puta ka?'],
  ['What do you like?', 'tu laiko wata ka?'],
  ['Who comes?', 'kua komo ka?'],
  ['I am better than you.', 'mi pio moli kute tanute tu.'],
  ['I like the apple most.', 'mi mosi laiko apa.'],
  ['He is the same as me.', 'li pio seme tote mi.'],
  ['I see the person who runs.', 'mi sio mana ta li lano.'],
  ['I like reading.', 'mi laiko lotona.'],
  ['I want to come.', 'mi wonuto komona.'],
  ['I eat bread and an apple.', 'mi ito pana e apa.'],
  ['I am 20 years old.', 'mi oto to pulu ila.'],
  ['The dog is in the school.', 'tuka alo inute sukula.'],
  ['The cat is on the car.', 'kata alo onute kala.'],
  ['I eat bread for you.', 'mi ito pana pote tu.'],
  ['He comes from the school.', 'li komo pulomute sukula.'],
  ['I go with you.', 'mi iko witute tu.'],
  ['I gave you an apple.', 'mi pasu kipo apa tote tu.'],
  ['He runs fast.', 'li pasuti lano.'],
  ['He runs very fast.', 'li peli pasuti lano.'],
  ['I can run.', 'mi kani lano.'],
  ['I can not run.', 'mi kani no lano.'],
  ['Your dog is big.', 'tu tuka pio lase.'],
  ['He sees himself.', 'li sio selu.'],
  ['Someone eats the apple.', 'somena ito apa.'],
  ['We go to school.', 'misu iko tote sukula.'],
  ['Where is the dog?', 'tuka alo atute wela ka?'],
  ['Where do you go?', 'tu iko tote wela ka?'],
  ['When will you come?', 'tu putu komo atute wena ka?'],
  ["Why don't you eat the apple?", 'tu waia no ito apa ka?'],
  ['How did you come?', 'tu aua pasu komo ka?'],
  ['What is your name?', 'tu nema pio wata ka?'],
  ['Are you a student?', 'tu pio sutua ka?'],
  ['I must eat the apple.', 'mi masi ito apa.'],
  ['I am a student.', 'mi pio sutua.'],
  ['The apple is red.', 'apa pio lete.'],
  ['I see two dogs.', 'mi sio to tuka.'],
  ['I eat apples.', 'mi ito mene apa.']
];

test('英語の例文', () => {
  const failures = [];
  EN_CASES.forEach(([en, want]) => {
    const got = translator.translate(en, 'en').logi;
    if (got !== want) failures.push(`${en} => ${got} (期待: ${want})`);
  });
  assert.deepStrictEqual(failures, []);
});

const JA_CONJ_CASES = [
  ['もし私が鳥なら、飛ぶだろうに。', 'ipu mi wutu pio pata, mi wutu pulaio.'],
  ['もし彼が来れば、私は行く。', 'ipu li komo, mi iko.'],
  ['彼は良い先生だ、だから私は彼が好きだ。', 'li pio kute titusa, sonu mi laiko li.'],
  ['しかし私は食べない。', 'patu mi no ito.'],
  ['彼が来るから、私は行く。', 'pikosu li komo, mi iko.'],
  ['彼が先生だから、私は彼が好きだ。', 'pikosu li pio titusa, mi laiko li.'],
  ['彼が来るとき、私は行く。', 'wenute li komo, mi iko.'],
  ['彼が読む間、私は食べる。', 'wailu li loto, mi ito.'],
  ['彼が来る前に、私は食べる。', 'pipolu li komo, mi ito.'],
  ['彼が来た後で、私は食べる。', 'aputi li pasu komo, mi ito.'],
  ['彼が来るまで、私は待つ。', 'utilu li komo, mi mato.'],
  ['彼が来たのに、私は行かなかった。', 'oluto li pasu komo, mi pasu no iko.'],
  ['彼が来てから、私は食べる。', 'aputi li komo, mi ito.'],
  ['私は食べるが、あなたは飲む。', 'mi ito, patu tu liko.'],
  ['私は食べて、そして寝る。', 'mi ito, e mi neo.'],
  ['私はあなたが良いと思う。', 'mi omo tu pio kute.'],
  ['彼は私が来たと言った。', 'li pasu juo mi pasu komo.'],
  ['なぜあなたはリンゴを食べないのですか？', 'tu waia no ito apa ka?']
];

test('日本語の接続（しかし・だから・から・が・て・もし〜なら・と思う）', () => {
  const failures = [];
  JA_CONJ_CASES.forEach(([ja, want]) => {
    const got = translator.translate(ja, 'ja').logi;
    if (got !== want) failures.push(`${ja} => ${got} (期待: ${want})`);
  });
  assert.deepStrictEqual(failures, []);
});

const EN_CONJ_CASES = [
  ['I eat bread, but you drink water.', 'mi ito pana, patu tu liko jeta.'],
  ['I eat bread but you drink water.', 'mi ito pana, patu tu liko jeta.'],
  ['I eat bread and you drink water.', 'mi ito pana, e tu liko jeta.'],
  ['I eat bread or you drink water.', 'mi ito pana, o tu liko jeta.'],
  ['I eat and sleep.', 'mi ito, e mi neo.'],
  ['He is a teacher, so I like him.', 'li pio titusa, sonu mi laiko li.'],
  ['I like him because he is a teacher.', 'mi laiko li, pikosu li pio titusa.'],
  ['Because he is a teacher, I like him.', 'pikosu li pio titusa, mi laiko li.'],
  ['When he comes, I go.', 'wenute li komo, mi iko.'],
  ['I eat when he comes.', 'mi ito, wenute li komo.'],
  ['I read while he eats.', 'mi loto, wailu li ito.'],
  ['I eat before he comes.', 'mi ito, pipolu li komo.'],
  ['I eat after he comes.', 'mi ito, aputi li komo.'],
  ['I wait until he comes.', 'mi mato, utilu li komo.'],
  ['I do not go unless he comes.', 'mi no iko, ulesu li komo.'],
  ['Although he came, I did not go.', 'oluto li pasu komo, mi pasu no iko.'],
  ['If he comes, I go.', 'ipu li komo, mi iko.'],
  ['I go if he comes.', 'mi iko, ipu li komo.'],
  ['When do you come?', 'tu komo atute wena ka?'],
  ['If I were a bird, I would fly.', 'ipu mi wutu pio pata, mi wutu pulaio.'],
  ['I think you are good.', 'mi omo tu pio kute.'],
  ['I think that you are good.', 'mi omo tu pio kute.'],
  ['He said that I came.', 'li pasu juo mi pasu komo.'],
  ['I know he is a student.', 'mi mo li pio sutua.'],
  ['But I do not eat.', 'patu mi no ito.'],
  ['I like apples, bread and fish.', 'mi laiko mene apa e pana e tosa.']
];

test('英語の接続（but・so・and・or・because・if・that）', () => {
  const failures = [];
  EN_CONJ_CASES.forEach(([en, want]) => {
    const got = translator.translate(en, 'en').logi;
    if (got !== want) failures.push(`${en} => ${got} (期待: ${want})`);
  });
  assert.deepStrictEqual(failures, []);
});

test('数字は docs/grammar.md §5 の数詞になる', () => {
  const cases = { 0: 'ni', 1: 'pa', 10: 'pa pulu', 20: 'to pulu', 25: 'to pulu pe', 100: 'pa kupulu', 105: 'pa kupulu ni pulu pe', 2025: 'to mipulu ni kupulu to pulu pe' };
  Object.keys(cases).forEach((n) => assert.strictEqual(numberToLogi(Number(n)).join(' '), cases[n], n));
});

test('辞書にない語は [語?] で残し、notes と unknown に出す', () => {
  const ja = translator.translate('私はシマウマを食べる。', 'ja');
  assert.ok(ja.logi.includes('[シマウマ?]'));
  assert.deepStrictEqual(ja.unknown, ['シマウマ']);
  assert.ok(ja.notes.length > 0);
  const en = translator.translate('I eat a zebra.', 'en');
  assert.ok(en.logi.includes('[zebra?]'));
});

test('言語の自動判定と空入力', () => {
  assert.strictEqual(translator.detectLanguage('こんにちは'), 'ja');
  assert.strictEqual(translator.detectLanguage('hello'), 'en');
  assert.strictEqual(translator.translate('', 'auto').logi, '');
  assert.strictEqual(translator.translate('I eat bread.', 'auto').lang, 'en');
});

test('出力の語はすべて辞書の語か、翻訳機が使う機能語・数詞', () => {
  const known = new Set(lexicon.map((e) => e.w));
  ['I eat the apple.', 'He did not come.', 'What is your name?', '私はリンゴを食べた。', 'あなたは学生ですか？']
    .forEach((s) => {
      translator.translate(s, 'auto').logi.replace(/[.?,]/g, ' ').split(/\s+/).filter(Boolean).forEach((w) => {
        assert.ok(known.has(w), `${s}: ${w} は辞書にない`);
      });
    });
});

test('英検3級レベルの追加語（v0.7）: 動詞・副詞・前置詞・代名詞が訳せる', () => {
  const cases = [
    ['I buy a house.', 'mi puo usa.'],
    ['I carefully cook an egg.', 'mi kalepi kuko eka.'],
    ['He is under the table.', 'li alo unate tepa.'],
    ['I go without him.', 'mi iko wipate li.'],
    ['Everyone is happy.', 'ewa pio ape.'],
    ['私は家の下に猫を見る。', 'mi sio kata unate usa.'],
    ['猫は机の後ろにいる。', 'kata alo peite tesuka.'],
    ['みんなは幸せだ。', 'ewa pio ape.'],
  ];
  cases.forEach(([src, logi]) => {
    assert.strictEqual(translator.translate(src, 'auto').logi, logi, src);
  });
});

test('英検3級レベルの追加語: 別名（aliases）でも引ける', () => {
  assert.ok(!translator.translate('I like a fridge.', 'en').logi.includes('?'));
  assert.ok(!translator.translate('I like a refrigerator.', 'en').logi.includes('?'));
});

test('日本語の基本語彙（v0.8）: 夢・赤・する などが訳せる', () => {
  const cases = [
    ['私は夢を見る。', 'mi sio tulima.'],
    ['I have a dream.', 'mi oto tulima.'],
    ['人生は夢だ。', 'lipeta pio tulima.'],
    ['私はテニスをする。', 'mi puleo tenisa.'],
    ['The apple is red.', 'apa pio lete.'],
    ['I eat bread and you drink water.', 'mi ito pana, e tu liko jeta.'],
  ];
  cases.forEach(([src, logi]) => {
    assert.strictEqual(translator.translate(src, 'auto').logi, logi, src);
  });
});

test('現代・IT語彙（v0.9）: プログラム（名詞）とプログラムする（動詞）を区別する', () => {
  const cases = [
    ['私はプログラムを書く。', 'mi kako puwoja.'],
    ['I write a program.', 'mi kako puwoja.'],
    ['彼は人工知能を使う。', 'li juso alutipa.'],
    ['I upload a password.', 'mi upujo pasiwa.'],
  ];
  cases.forEach(([src, logi]) => {
    assert.strictEqual(translator.translate(src, 'auto').logi, logi, src);
  });
});

test('動詞の名詞化: 日本語の「Vのが」「Vこと」と英語の動名詞の主語', () => {
  const cases = [
    ['私は食べるのが好きです。', 'mi laiko itona.'],
    ['私は食べることが好きです。', 'mi laiko itona.'],
    ['私はリンゴを食べることが好きです。', 'mi laiko itona apa.'],
    ['私は本を読むのが好きです。', 'mi laiko lotona pupa.'],
    ['私は公園で走るのが好きです。', 'mi laiko lanona atute paka.'],
    ['食べるのは楽しい。', 'itona pio enuke.'],
    ['私は泳ぐのを見る。', 'mi sio suwimona.'],
    ['Running is fun.', 'lanona pio enuke.'],
    ['Eating apples is good.', 'itona mene apa pio kute.'],
    ['Swimming in the sea is fun.', 'suwimona inute sia pio enuke.'],
    ['I enjoy running.', 'mi enuso lanona.'],
    ['I like eating apples.', 'mi laiko itona mene apa.'],
    ['He is running.', 'li konu lano.'],
  ];
  cases.forEach(([src, logi]) => {
    assert.strictEqual(translator.translate(src, 'auto').logi, logi, src);
  });
});

test('動詞の名詞化: 否定は no + 動名詞、過去は省略して注意書きを出す（docs/proposals/048）', () => {
  assert.strictEqual(translator.translate('私は食べないのが好きです。', 'ja').logi, 'mi laiko no itona.');
  const r = translator.translate('私は食べたのが好きです。', 'ja');
  assert.ok(r.notes.some((n) => n.includes('過去は表せない')));
});

test('提案001: 指示詞・ここ／そこ・はい／いいえ・いくつ／いくら', () => {
  const cases = [
    // 指示詞（日本語）
    ['これは良い。', 'iliu pio kute.'],
    ['このリンゴは赤い。', 'iliu apa pio lete.'],
    ['あの人は先生です。', 'teliu mana pio titusa.'],
    ['あれが好きです。', 'teliu pio suke.'],
    // 場所
    ['私はここへ行く。', 'mi iko tote ili.'],
    ['彼はそこから来る。', 'li komo pulomute teli.'],
    ['ここにリンゴがあります。', 'apa alo atute ili.'],
    // はい／いいえ
    ['はい。', 'jesu.'],
    ['いいえ。', 'no.'],
    ['はい、私はリンゴが好きです。', 'jesu, mi laiko apa.'],
    ['いいえ、私はリンゴが好きではありません。', 'no, mi no laiko apa.'],
    ['これはいくらですか？', 'iliu pio aua mene ka?'],
    // いくつ・何歳
    ['あなたはリンゴをいくつ食べましたか？', 'tu pasu ito aua mene apa ka?'],
    ['あなたは何歳ですか？', 'tu oto wata ila ka?'],
    // 英語
    ['This is good.', 'iliu pio kute.'],
    ['I like that apple.', 'mi laiko teliu apa.'],
    ['What is that?', 'teliu pio wata ka?'],
    ['I go to here.', 'mi iko tote ili.'],
    ['He comes from there.', 'li komo pulomute teli.'],
    ['Yes.', 'jesu.'],
    ['No, I do not like apples.', 'no, mi no laiko mene apa.'],
    ['How old are you?', 'tu oto wata ila ka?'],
    ['How many apples do you have?', 'tu oto aua mene apa ka?'],
    ['How much is it?', 'li pio aua mene ka?'],
    ['Where is he?', 'li alo atute wela ka?'],
  ];
  cases.forEach(([src, logi]) => {
    assert.strictEqual(translator.translate(src, 'auto').logi, logi, src);
  });
});

test('提案001: 「これはいくら」の「はい」を、答えの「はい」と取り違えない', () => {
  assert.ok(!translator.translate('これはいくらですか？', 'ja').logi.includes('jesu'));
});

test('提案002: あいさつ（こんにちは・さようなら・どうぞ）を文頭に置く', () => {
  const cases = [
    ['こんにちは。', 'kelosu.'],
    ['こんにちは、私はリンゴが好きです。', 'kelosu, mi laiko apa.'],
    ['さようなら。', 'kupaju.'],
    ['どうぞ、これは良いです。', 'pilisu, iliu pio kute.'],
    ['Hello.', 'kelosu.'],
    ['Hi, I like apples.', 'kelosu, mi laiko mene apa.'],
    ['Goodbye.', 'kupaju.'],
    ['Please.', 'pilisu.'],
    ['This is good, please.', 'pilisu, iliu pio kute.'],
  ];
  cases.forEach(([src, logi]) => {
    assert.strictEqual(translator.translate(src, 'auto').logi, logi, src);
  });
});

test('提案002: 文の途中の「どうぞ」は、あいさつと取り違えない', () => {
  assert.ok(!translator.translate('私はどうぞを知らない。', 'ja').logi.includes('pilisu'));
});

test('提案003: 命令・依頼・禁止・勧誘は、文末を ! にする', () => {
  const cases = [
    ['リンゴを食べなさい。', 'ito apa!'],
    ['リンゴを食べてください。', 'pilisu, ito apa!'],
    ['リンゴを食べて。', 'ito apa!'],
    ['ここへ行きなさい。', 'iko tote ili!'],
    ['リンゴを食べるな。', 'no ito apa!'],
    ['リンゴを食べないでください。', 'pilisu, no ito apa!'],
    ['リンゴを食べましょう。', 'misu ito apa!'],
    ['リンゴを食べよう。', 'misu ito apa!'],
    ['ここへ行きましょう。', 'misu iko tote ili!'],
    ['どうぞ、リンゴを食べなさい。', 'pilisu, ito apa!'],
    ['Eat an apple.', 'ito apa!'],
    ['Eat an apple!', 'ito apa!'],
    ['Do not eat the apple.', 'no ito apa!'],
    ['Please eat an apple.', 'pilisu, ito apa!'],
    ['Eat an apple, please.', 'pilisu, ito apa!'],
    ['Let us eat an apple.', 'misu ito apa!'],
    ["Let's go to here.", 'misu iko tote ili!'],
  ];
  cases.forEach(([src, logi]) => {
    assert.strictEqual(translator.translate(src, 'auto').logi, logi, src);
  });
});

test('提案003: 命令の文は、「主語が見つからない」という注意を出さない', () => {
  assert.ok(!translator.translate('Eat an apple.', 'en').notes.some((n) => n.includes('主語が見つかりません') || n.includes('主語が見つからない')));
});

test('提案003: 主語のある平叙文や、Thank you は、命令にしない', () => {
  assert.strictEqual(translator.translate('I eat an apple.', 'en').logi, 'mi ito apa.');
  assert.strictEqual(translator.translate('Thank you.', 'en').logi, 'mi tanako tu.');
  // 文の途中の「食べるなら」「食べようと」は、命令・勧誘の形にしない
  assert.ok(!translator.translate('私はリンゴを食べるなら行く。', 'ja').logi.includes('!'));
  assert.ok(!translator.translate('私はリンゴを食べようと思う。', 'ja').logi.includes('misu'));
});

test('提案004: 疑問での許可・依頼・申し出は、kani・sati を使う', () => {
  const cases = [
    ['リンゴを食べてもいいですか？', 'mi kani ito apa ka?'],
    ['ここへ行ってもいいですか？', 'mi kani iko tote ili ka?'],
    ['リンゴを食べてくれませんか？', 'tu kani ito apa ka?'],
    ['リンゴを食べてもらえませんか？', 'pilisu, tu kani ito apa ka?'],
    ['リンゴを食べていただけますか？', 'pilisu, tu kani ito apa ka?'],
    ['リンゴを食べてくださいませんか？', 'pilisu, tu kani ito apa ka?'],
    ['リンゴを食べましょうか？', 'mi sati ito apa ka?'],
    ['May I eat an apple?', 'mi kani ito apa ka?'],
    ['Could I eat an apple?', 'mi kani ito apa ka?'],
    ['Could you eat an apple?', 'tu kani ito apa ka?'],
    ['Could you please eat an apple?', 'pilisu, tu kani ito apa ka?'],
    ['Shall I eat an apple?', 'mi sati ito apa ka?'],
  ];
  cases.forEach(([src, logi]) => {
    assert.strictEqual(translator.translate(src, 'auto').logi, logi, src);
  });
});

test('提案004: 可能性の may・平叙文の勧誘・Would you は、変えない', () => {
  assert.strictEqual(translator.translate('He may come.', 'en').logi, 'li mei komo.');
  assert.strictEqual(translator.translate('リンゴを食べましょう。', 'ja').logi, 'misu ito apa!');
  assert.strictEqual(translator.translate('Would you eat an apple?', 'en').logi, 'tu wutu ito apa ka?');
});

test('提案005: 日常のあいさつは、既存の語で言う', () => {
  const cases = [
    ['おはよう', 'kute mola.'],
    ['おはようございます。', 'kute mola.'],
    ['おやすみなさい！', 'kute naita.'],
    ['すみません。', 'mi pio moke.'],
    ['ごめんなさい', 'mi pio moke.'],
    ['ありがとうございました。', 'mi tanako tu.'],
    ['Good morning.', 'kute mola.'],
    ['Good night!', 'kute naita.'],
    ['Sorry.', 'mi pio moke.'],
    ['Excuse me.', 'mi pio moke.'],
    ['Thanks.', 'mi tanako tu.'],
    ['Thank you.', 'mi tanako tu.'],
  ];
  cases.forEach(([src, logi]) => {
    assert.strictEqual(translator.translate(src, 'auto').logi, logi, src);
  });
  assert.strictEqual(translator.translate('おはよう。ありがとう。', 'ja').logi, 'kute mola. mi tanako tu.');
});

test('提案005: 文の一部のあいさつ語や、疑問文は、あいさつにしない', () => {
  assert.notStrictEqual(translator.translate('すみませんか？', 'ja').logi, 'mi pio moke.');
  assert.strictEqual(translator.translate('リンゴを食べる。', 'ja').logi, 'ito apa.');
});

test('提案006: 平叙文の許可・禁止・不要は、kani・masi no・no nijo を使う（不要は提案059で変更）', () => {
  const cases = [
    ['リンゴを食べてもいい。', 'tu kani ito apa.'],
    ['リンゴを食べてもいいよ。', 'tu kani ito apa.'],
    ['リンゴを食べてもよい。', 'tu kani ito apa.'],
    ['私はリンゴを食べてもいい。', 'mi kani ito apa.'],
    ['リンゴを食べてはいけない。', 'tu masi no ito apa.'],
    ['リンゴを食べてはならない。', 'tu masi no ito apa.'],
    ['リンゴを食べなくてもいい。', 'tu no nijo itona apa.'],
    ['リンゴを食べなくてもよいです。', 'tu no nijo itona apa.'],
    ['You may eat an apple.', 'tu kani ito apa.'],
    ['You may not eat an apple.', 'tu masi no ito apa.'],
    ['You do not have to eat an apple.', 'tu no nijo itona apa.'],
    ['You need not eat an apple.', 'tu no nijo itona apa.'],
    ['He does not have to eat an apple.', 'li no nijo itona apa.'],
  ];
  cases.forEach(([src, logi]) => {
    assert.strictEqual(translator.translate(src, 'auto').logi, logi, src);
  });
});

test('提案006: 可能性の may・疑問の許可・義務は、変えない', () => {
  assert.strictEqual(translator.translate('He may come.', 'en').logi, 'li mei komo.');
  assert.strictEqual(translator.translate('I may go.', 'en').logi, 'mi mei iko.');
  assert.strictEqual(translator.translate('リンゴを食べてもいいですか？', 'ja').logi, 'mi kani ito apa ka?');
  assert.strictEqual(translator.translate('リンゴを食べなければならない。', 'ja').logi, 'masi ito apa.');
});

test('提案007: 目的・様態・対比の接続は、pote + 動名詞・kasolu・patu で言う', () => {
  const cases = [
    ['私はリンゴを食べるために学校へ行く。', 'mi iko tote sukula pote itona apa.'],
    ['リンゴを食べるために学校へ行く。', 'iko tote sukula pote itona apa.'],
    ['彼が言うように、私は行く。', 'kasolu li juo, mi iko.'],
    ['私は食べる一方で、彼は寝る。', 'mi ito, patu li neo.'],
    ['私は食べるが、彼は寝る。', 'mi ito, patu li neo.'],
    ['I go to school to eat an apple.', 'mi iko tote sukula pote itona apa.'],
    ['I go to school in order to eat an apple.', 'mi iko tote sukula pote itona apa.'],
    ['I go to the park to run.', 'mi iko tote paka pote lanona.'],
    ['He left as I said.', 'li pasu lepo, kasolu mi pasu juo.'],
    ['He eats whereas she sleeps.', 'li ito, patu li neo.'],
    ['He eats; on the other hand, she sleeps.', 'li ito, patu li neo.'],
  ];
  cases.forEach(([src, logi]) => {
    assert.strictEqual(translator.translate(src, 'auto').logi, logi, src);
  });
});

test('提案007: 補語の to + 動詞・名詞の「ために」・場所の to は、目的にしない', () => {
  assert.strictEqual(translator.translate('I want to eat an apple.', 'en').logi, 'mi wonuto itona apa.');
  assert.strictEqual(translator.translate('I go to school.', 'en').logi, 'mi iko tote sukula.');
  assert.strictEqual(translator.translate('本のために行く。', 'ja').logi, 'iko pote pupa.');
});

test('間接命令の「〜ように言った」は、様態の kasolu にしない', () => {
  ['彼は私にリンゴを食べるように言った。', '彼は私にリンゴを食べるように頼んだ。'].forEach((src) => {
    assert.ok(!/kasolu/.test(translator.translate(src, 'ja').logi), src);
  });
  assert.strictEqual(translator.translate('彼が言うように、私は行く。', 'ja').logi, 'kasolu li juo, mi iko.');
});

test('提案008: 暦と時刻（日本語）', () => {
  const cases = [
    ['3月5日です。', 'li pio monata te teia pe.'],
    ['私は3時に起きる。', 'mi oko atute ula te.'],
    ['午後2時30分に会う。', 'mito atute apuja ula to minuta te pulu.'],
    ['水曜日に会う。', 'mito onute wetuna.'],
    ['3月に行く。', 'iko inute monata te.'],
    ['2026年3月5日に生まれた。', 'pasu poleno onute ila to mipulu ni kupulu to pulu so monata te teia pe.'],
    ['私は毎週走る。', 'mi lano epule wika.'],
    ['私は来年行く。', 'mi iko nete ila.'],
    ['先週リンゴを食べた。', 'pasu ito apa sese wika.'],
    ['毎週リンゴを食べる。', 'ito apa epule wika.'],
  ];
  cases.forEach(([src, logi]) => {
    assert.strictEqual(translator.translate(src, 'ja').logi, logi, src);
  });
});

test('提案008: 数 + 単位は数量のまま（3か月・3時間・5日・2年）', () => {
  assert.strictEqual(translator.translate('3か月走る。', 'ja').logi, 'lano te monata.');
  assert.strictEqual(translator.translate('3時間走る。', 'ja').logi, 'lano te ula.');
  assert.strictEqual(translator.translate('2年走る。', 'ja').logi, 'lano to ila.');
  assert.strictEqual(translator.translate('私は20歳です。', 'ja').logi, 'mi oto to pulu ila.');
});

test('提案008: 暦と時刻（英語）', () => {
  const cases = [
    ['I go in March.', 'mi iko inute monata te.'],
    ["It is 3 o'clock.", 'li pio ula te.'],
    ['It is March 5.', 'li pio monata te teia pe.'],
    ['We meet on Wednesday.', 'misu mito onute wetuna.'],
    ['I run every week.', 'mi lano epule wika.'],
    ['I will go next year.', 'mi putu iko nete ila.'],
    ['You may eat an apple.', 'tu kani ito apa.'],
  ];
  cases.forEach(([src, logi]) => {
    assert.strictEqual(translator.translate(src, 'en').logi, logi, src);
  });
});

test('提案009: 間接疑問（節 + ka）', () => {
  const cases = [
    ['彼は私が何を食べたか聞いた。', 'ja', 'li pasu asuko mi pasu ito wata ka.'],
    ['私は彼が来るかどうか知らない。', 'ja', 'mi no mo li komo ka.'],
    ['何を食べたか覚えていない。', 'ja', 'mi no upo pasu ito wata ka.'],
    ['He asked what I ate.', 'en', 'li pasu asuko mi pasu ito wata ka.'],
    ['I do not know whether he comes.', 'en', 'mi no mo li komo ka.'],
    ['I know who ate an apple.', 'en', 'mi mo kua pasu ito apa ka.'],
  ];
  cases.forEach(([src, lang, logi]) => {
    assert.strictEqual(translator.translate(src, lang).logi, logi, src);
  });
  // 「聞く」は、か の節がないときは聞こえる・聞く（oo）のまま
  // 人に聞く は 尋ねる（docs/proposals/061 で oo から直した）
  assert.strictEqual(translator.translate('先生に聞く。', 'ja').logi, 'asuko tote titusa.');
});

test('提案009: 間接命令（sati）と引用の主語（selu）', () => {
  const cases = [
    ['彼は私にリンゴを食べるように言った。', 'ja', 'li pasu juo mi sati ito apa.'],
    ['彼は私にリンゴを食べるように頼んだ。', 'ja', 'li pasu tano mi sati ito apa.'],
    ['彼は私に行くなと言った。', 'ja', 'li pasu juo mi sati no iko.'],
    ['彼は私に行かないように命じた。', 'ja', 'li pasu olo mi sati no iko.'],
    ['彼は来ると言った。', 'ja', 'li pasu juo selu komo.'],
    ['彼は私が来ると言った。', 'ja', 'li pasu juo mi komo.'],
    ['He told me to eat an apple.', 'en', 'li pasu juo mi sati ito apa.'],
    ['He told me not to go.', 'en', 'li pasu juo mi sati no iko.'],
    ['He asked me to eat an apple.', 'en', 'li pasu tano mi sati ito apa.'],
  ];
  cases.forEach(([src, lang, logi]) => {
    assert.strictEqual(translator.translate(src, lang).logi, logi, src);
  });
  // 様態の「ように」は kasolu のまま
  assert.strictEqual(translator.translate('彼が言うように、私は行く。', 'ja').logi, 'kasolu li juo, mi iko.');
});

test('提案010: 敬語は意味だけ訳す', () => {
  const cases = [
    ['先生がおっしゃった。', 'titusa pasu juo.'],
    ['お客様がいらっしゃいます。', 'kesuta alo.'],
    ['召し上がってください。', 'pilisu, ito!'],
    ['ご覧ください。', 'pilisu, sio!'],
    ['お待ちください。', 'pilisu, mato!'],
    ['ご確認ください。', 'pilisu, jejo!'],
    ['私が参ります。', 'mi iko.'],
    ['学校へいらっしゃいます。', 'iko tote sukula.'],
    ['拝見しました。', 'pasu sio.'],
    ['先生がなさった。', 'titusa pasu topo.'],
    ['いらっしゃいませ。', 'weluko!'],
    ['ごちそうさまでした。', 'mi tanako tu.'],
    ['お願いします。', 'pilisu.'],
    ['ジョンさんが来ます。', 'Sonu komo.'],
  ];
  cases.forEach(([src, logi]) => {
    assert.strictEqual(translator.translate(src, 'ja').logi, logi, src);
  });
  // 食事のあいさつは訳さない（提案005 Q3）
  assert.strictEqual(translator.translate('いただきます。', 'ja').logi, '[いただきます?].');
});

test('提案011: 日常のあいさつの続きと願いの言葉', () => {
  const ja = [
    ['こんばんは。', 'kute ipa.'],
    ['お元気ですか？', 'tu pio miwe ka?'],
    ['元気です。', 'mi pio miwe.'],
  ];
  ja.forEach(([src, logi]) => {
    assert.strictEqual(translator.translate(src, 'ja').logi, logi, src);
  });
  const en = [
    ['Good evening.', 'kute ipa.'],
    ['Good afternoon.', 'kute apuja.'],
    ['How are you?', 'tu pio miwe ka?'],
    ['I am fine.', 'mi pio miwe.'],
    ['Good luck.', 'kute luna!'],
    ['Have a nice day.', 'kute teia!'],
    ['See you tomorrow.', 'mi putu sio tu moloa.'],
  ];
  en.forEach(([src, logi]) => {
    assert.strictEqual(translator.translate(src, 'en').logi, logi, src);
  });
  // 一般の形容詞だけの文には主語を補わない
  assert.strictEqual(translator.translate('寒いです。', 'ja').logi, 'pio kole.');
});

test('提案013: 助数詞は落とし、順序数は semuna、回数は taima、単位は数 + 単位の語', () => {
  const ja = [
    ['私はリンゴを3個食べる。', 'mi ito te apa.'],
    ['犬が2匹いる。', 'to tuka alo.'],
    ['私は本を3冊読む。', 'mi loto te pupa.'],
    ['鉛筆が5本ある。', 'pe penusa alo.'],
    ['3個のリンゴを食べる。', 'ito te apa.'],
    ['家は3番目です。', 'usa pio semuna te.'],
    ['第3章。', 'samota semuna te.'],
    ['私は3回行った。', 'mi pasu iko te taima.'],
    ['私は水を2リットル飲む。', 'mi liko to litapa jeta.'],
    ['私は10キロメートル走る。', 'mi lano pa pulu kipoma.'],
  ];
  ja.forEach(([src, logi]) => {
    assert.strictEqual(translator.translate(src, 'ja').logi, logi, src);
  });
  const en = [
    ['I live in the third house.', 'mi lipo inute usa semuna te.'],
    ['I eat the first apple.', 'mi ito apa semuna pa.'],
    ['I drink two liters of water.', 'mi liko to litapa jeta.'],
    ['I ran 10 kilometers.', 'mi pasu lano pa pulu kipoma.'],
  ];
  en.forEach(([src, logi]) => {
    assert.strictEqual(translator.translate(src, 'en').logi, logi, src);
  });
  // 本・頭は、助詞のあとの数のときだけ助数詞（名詞の「本」を壊さない）
  assert.strictEqual(translator.translate('私は本を読む。', 'ja').logi, 'mi loto pupa.');
});

test('提案014: 同じくらい・動詞の比較・最上級の範囲', () => {
  const ja = [
    ['私は彼と同じくらい忙しい。', 'mi pio seme wuje tote li.'],
    ['彼は私ほど速くない。', 'li no pio seme pasute tote mi.'],
    ['彼女は私より上手に歌う。', 'li sino moli poni tanute mi.'],
    ['彼は私よりもっと食べる。', 'li ito moli tanute mi.'],
    ['彼女は私たちの中で一番若い。', 'li pio mosi jowe inute misu.'],
    ['これは一番大きい。', 'iliu pio mosi lase.'],
  ];
  ja.forEach(([src, logi]) => {
    assert.strictEqual(translator.translate(src, 'ja').logi, logi, src);
  });
  const en = [
    ['I am as tall as him.', 'mi pio seme wawe tote li.'],
    ['He is not as fast as me.', 'li no pio seme pasute tote mi.'],
    ['She sings better than me.', 'li sino moli poni tanute mi.'],
    ['This is the biggest.', 'iliu pio mosi lase.'],
    ['She is the youngest of us.', 'li pio mosi jowe inute misu.'],
    ['I am better than you.', 'mi pio moli kute tanute tu.'],
  ];
  en.forEach(([src, logi]) => {
    assert.strictEqual(translator.translate(src, 'en').logi, logi, src);
  });
});

test('提案015: 変化（〜になる・だんだん・ますます・〜にする）', () => {
  const ja = [
    ['寒くなる。', 'li pekomo kole.'],
    ['彼は先生になった。', 'li pasu pekomo titusa.'],
    ['水が氷になる。', 'jeta pekomo aisa.'],
    ['だんだん寒くなる。', 'li kulapi pekomo kole.'],
    ['ますます忙しくなる。', 'li initi pekomo wuje.'],
    ['もっと寒くなる。', 'li pekomo moli kole.'],
    ['暗くなってきた。', 'li pasu pekomo take.'],
    ['彼女は静かになった。', 'li pasu pekomo kue.'],
    ['寒くならない。', 'li no pekomo kole.'],
    ['寒くなると思う。', 'omo li pekomo kole.'],
    ['私は部屋を大きくする。', 'mi koso luma lase.'],
    ['私は彼を先生にする。', 'mi koso li titusa.'],
    ['彼は私を幸せにした。', 'li pasu koso mi ape.'],
    ['コーヒーにする。', 'tuso kupa.'],
  ];
  ja.forEach(([src, logi]) => {
    assert.strictEqual(translator.translate(src, 'ja').logi, logi, src);
  });
  const en = [
    ['It becomes cold.', 'li pekomo kole.'],
    ['He became a teacher.', 'li pasu pekomo titusa.'],
    ['It is getting colder.', 'li konu pekomo moli kole.'],
    ['It got dark.', 'li pasu pekomo take.'],
    ['It gradually becomes cold.', 'li kulapi pekomo kole.'],
    ['It is getting colder and colder.', 'li initi konu pekomo kole.'],
    ['Make the room big.', 'koso luma lase!'],
    ['He made me happy.', 'li pasu koso mi ape.'],
    ['I get cold water.', 'mi leso kole jeta.'],
    ['Turn left.', 'tuluno tote lope sesa!'],
  ];
  en.forEach(([src, logi]) => {
    assert.strictEqual(translator.translate(src, 'en').logi, logi, src);
  });
});

test('提案016: 形容詞から作る副詞（-e → -i）', () => {
  const ja = [
    ['彼女は美しく歌う。', 'li pieti sino.'],
    ['彼女は幸せに笑った。', 'li api pasu lapo.'],
    ['彼は礼儀正しく話す。', 'li poli toko.'],
    ['彼は速く走る。', 'li pasuti lano.'],   // 辞書の副詞が先
    ['静かに歩く。', 'sili wako.'],
  ];
  ja.forEach(([src, logi]) => {
    assert.strictEqual(translator.translate(src, 'ja').logi, logi, src);
  });
  const en = [
    ['She smiled happily.', 'li api pasu sumilo.'],
    ['He speaks politely.', 'li poli toko.'],
    ['She sings beautifully.', 'li pieti sino.'],
    ['He runs quickly.', 'li pasuti lano.'],
    ['He speaks clearly.', 'li kili toko.'],
  ];
  en.forEach(([src, logi]) => {
    assert.strictEqual(translator.translate(src, 'en').logi, logi, src);
  });
  // 辞書にその形の語がある形容詞（lete 赤い の leti = 遅く）は、派生しない
  assert.ok(translator.translate('赤く光る。', 'ja').unknown.indexOf('赤く') >= 0);
  // ile（高い）の副詞は、派生ではなく辞書の別の語 uji（第26弾で追加）
  assert.strictEqual(translator.translate('高く飛ぶ。', 'ja').logi, 'uji pulaio.');
});

test('提案017: 倍・半分・分数・割合', () => {
  const ja = [
    ['これはあれの2倍大きい。', 'iliu pio to taima seme lase tote teliu.'],
    ['彼は私の3倍速い。', 'li pio te taima seme pasute tote mi.'],
    ['リンゴを半分食べる。', 'ito alema apa.'],
    ['リンゴの3分の1を食べる。', 'ito pa semuna te apa.'],
    ['3分の2のリンゴを食べる。', 'ito to semuna te apa.'],
    ['リンゴを20パーセント食べた。', 'pasu ito to pulu pepuka apa.'],
    ['3分待つ。', 'mato te minuta.'],   // 3分（3 minutes）は分数ではない
  ];
  ja.forEach(([src, logi]) => {
    assert.strictEqual(translator.translate(src, 'ja').logi, logi, src);
  });
  const en = [
    ['It is twice as big as that.', 'li pio to taima seme lase tote teliu.'],
    ['It is three times as big as that.', 'li pio te taima seme lase tote teliu.'],
    ['I ate half of the apple.', 'mi pasu ito alema apa.'],
    ['I ate two thirds of the apple.', 'mi pasu ito to semuna te apa.'],
    ['I ate a third of the apple.', 'mi pasu ito pa semuna te apa.'],
    ['I ate 20% of the apples.', 'mi pasu ito to pulu pepuka mene apa.'],
    ['I waited half an hour.', 'mi pasu mato alema ula.'],
  ];
  en.forEach(([src, logi]) => {
    assert.strictEqual(translator.translate(src, 'en').logi, logi, src);
  });
});

test('提案018: 動詞に続く表現（〜たい・〜始める・〜終わる・〜続ける・〜すぎる・〜やすい・〜にくい）', () => {
  const ja = [
    ['私は食べたい。', 'mi wonuto itona.'],
    ['私は食べたくない。', 'mi no wonuto itona.'],
    ['私は行きたかった。', 'mi pasu wonuto ikona.'],
    ['私は本を読みたいです。', 'mi wonuto lotona pupa.'],
    ['彼は食べ始めた。', 'li pasu sutato itona.'],
    ['私は本を読み終わった。', 'mi pasu pino lotona pupa.'],
    ['彼は水を飲み続けた。', 'li pasu konupo likona jeta.'],
    ['私は食べすぎた。', 'mi tui pasu ito.'],
    ['彼は走りすぎた。', 'li tui pasu lano.'],
    ['これは大きすぎる。', 'iliu tui pio lase.'],
    ['この本は読みやすい。', 'iliu pupa pio ise lotona.'],
    ['この本は読みにくい。', 'iliu pupa pio tipike lotona.'],
    ['読みやすい本が好きだ。', 'pupa ta li pio ise lotona pio suke.'],
    ['食べたい人が来た。', 'mana ta li wonuto itona pasu komo.'],
  ];
  ja.forEach(([src, logi]) => {
    assert.strictEqual(translator.translate(src, 'ja').logi, logi, src);
  });
  const en = [
    ['I want to eat.', 'mi wonuto itona.'],
    ['I don\'t want to eat.', 'mi no wonuto itona.'],
    ['He started to eat.', 'li pasu sutato itona.'],
    ['I finished eating.', 'mi pasu pino itona.'],
    ['He kept eating.', 'li pasu konupo itona.'],
    ['I keep a book.', 'mi kipo pupa.'],          // keep + 名詞 は kipo のまま
    ['I ate too much.', 'mi tui pasu ito.'],
    ['It is too hot.', 'li tui pio ote.'],
    ['I want it too.', 'mi olusi wonuto li.'],      // 文末の too（〜も）は olusi のまま
    ['It is easy to eat.', 'li pio ise itona.'],
    ['This book is difficult to read.', 'iliu pupa pio tipike lotona.'],
    ['It is hard to read.', 'li pio tipike lotona.'],
    ['The bed is hard.', 'pita pio aluke.'],       // to + 動詞が続かない hard は「硬い」のまま
  ];
  en.forEach(([src, logi]) => {
    assert.strictEqual(translator.translate(src, 'en').logi, logi, src);
  });
});

test('提案019: 授受（あげる・くれる・もらう・〜てあげる・〜てくれる・〜てもらう）', () => {
  const ja = [
    ['彼は私に本をくれた。', 'li pasu kipo pupa tote mi.'],
    ['私は彼に本をあげた。', 'mi pasu kipo pupa tote li.'],
    ['私は彼から本をもらった。', 'mi pasu leso pupa pulomute li.'],
    ['私は彼に本をもらった。', 'mi pasu leso pupa pulomute li.'],   // もらう の「に」は与えた人
    ['母が私に服を買ってくれた。', 'mama pasu puo kulosa pote mi.'],
    ['彼は私に服を買ってくれなかった。', 'li pasu no puo kulosa pote mi.'],
    ['私は友達に助けてもらった。', 'pulena pasu elupo mi.'],            // 助ける は受け手が目的語
    ['私は友達に本を読んでもらった。', 'pulena pasu loto pupa pote mi.'],
    ['私は彼を助けてあげた。', 'mi pasu elupo li.'],
    ['私は友達に本を読んであげた。', 'mi pasu loto pupa pote pulena.'],
  ];
  ja.forEach(([src, logi]) => {
    assert.strictEqual(translator.translate(src, 'ja').logi, logi, src);
  });
  // 〜てくれませんか は依頼のまま（授受の くれる にしない）
  assert.ok(/ka\?$/.test(translator.translate('買ってくれませんか。', 'ja').logi));
  const en = [
    ['She bought me a book.', 'li pasu puo pupa pote mi.'],
    ['She bought a book for me.', 'li pasu puo pupa pote mi.'],
    ['He gave me a book.', 'li pasu kipo pupa tote mi.'],            // give・show・send などは tote のまま
    ['She lent me a book.', 'li pasu lenuto pupa tote mi.'],
    ['I received a book from him.', 'mi pasu leso pupa pulomute li.'],
  ];
  en.forEach(([src, logi]) => {
    assert.strictEqual(translator.translate(src, 'en').logi, logi, src);
  });
});

test('提案020: 経験・予定・決心・〜たばかり', () => {
  const ja = [
    ['私は本を読んだことがある。', 'mi pinu loto pupa.'],
    ['私は魚を食べたことがない。', 'mi nepi pinu ito tosa.'],
    ['私は魚を食べたことがありません。', 'mi nepi pinu ito tosa.'],
    ['あなたは本を読んだことがありますか。', 'tu epepi pinu loto pupa ka?'],
    ['私は本を読むつもりだ。', 'mi pulao lotona pupa.'],
    ['私は本を読むつもりはない。', 'mi no pulao lotona pupa.'],
    ['私は行くつもりでした。', 'mi pasu pulao ikona.'],
    ['私は毎日本を読むことにした。', 'mi pasu poso lotona pupa epule teia.'],
    ['私は本を読んだばかりだ。', 'mi onuli pasu loto pupa.'],
    ['私は本を読んだ。', 'mi pasu loto pupa.'],            // ふつうの過去は変わらない
    ['食べることが好きだ。', 'itona pio suke.'],            // 名詞の「こと」は変わらない
  ];
  ja.forEach(([src, logi]) => {
    assert.strictEqual(translator.translate(src, 'ja').logi, logi, src);
  });
  const en = [
    ['I have read a book.', 'mi pinu loto pupa.'],            // read は原形と同じ形の過去分詞
    ['I have never read a book.', 'mi nepi pinu loto pupa.'],
    ['Have you ever read a book?', 'tu epepi pinu loto pupa ka?'],
    ['I have been to school.', 'mi pinu iko tote sukula.'],
    ['I have just read a book.', 'mi onuli pasu loto pupa.'],
    ['I decided to read a book.', 'mi pasu poso lotona pupa.'],
    ['I plan to read a book.', 'mi pulao lotona pupa.'],
    ['I intend to read a book.', 'mi pulao lotona pupa.'],
    ['I have eaten.', 'mi pinu ito.'],
  ];
  en.forEach(([src, logi]) => {
    assert.strictEqual(translator.translate(src, 'en').logi, logi, src);
  });
});

test('提案022: 〜ている（状態と進行）・〜ようになる・〜ことになる・〜ところだ', () => {
  const ja = [
    ['彼は結婚している。', 'li malo.'],                       // 状態の動詞は konu を付けない
    ['私は彼を知っている。', 'mi mo li.'],
    ['彼は結婚していた。', 'li pasu malo.'],
    ['彼は食べている。', 'li konu ito.'],                    // 動作は進行のまま
    ['彼は本を読むようになった。', 'li pasu pekomo lotona pupa.'],
    ['彼は本を読むようにならない。', 'li no pekomo lotona pupa.'],
    ['来月結婚することになった。', 'somena pasu poso malona nete monata.'],
    ['私は来月結婚することになった。', 'somena pasu poso mi malona nete monata.'],
    ['私は本を読むことにした。', 'mi pasu poso lotona pupa.'],   // 自分で決めた ことにする は変わらない
    ['私は食べるところだ。', 'mi suni ito.'],
    ['私は食べるところでした。', 'mi suni pasu ito.'],
    ['私は食べているところだ。', 'mi konu ito.'],
    ['私は食べたところだ。', 'mi onuli pasu ito.'],
  ];
  ja.forEach(([src, logi]) => {
    assert.strictEqual(translator.translate(src, 'ja').logi, logi, src);
  });
  const en = [
    ['I am about to eat.', 'mi suni ito.'],
    ['She was about to leave.', 'li suni pasu lepo.'],
    ['I am eating.', 'mi konu ito.'],
    ['I came to like it.', 'mi pasu pekomo laikona li.'],
    ['I come to see you.', 'mi komo pote siona tu.'],       // 目的の to は変わらない
  ];
  en.forEach(([src, logi]) => {
    assert.strictEqual(translator.translate(src, 'en').logi, logi, src);
  });
});

test('提案023: 可能形 + ようになる・結果の状態の〜ている・make + 目的語 + 名詞', () => {
  const ja = [
    ['私は泳げるようになった。', 'mi pasu pekomo kani suwimo.'],
    ['私は走れるようにならなかった。', 'mi pasu no pekomo kani lano.'],
    ['窓が開いている。', 'winuta pio apele.'],
    ['窓が開いていた。', 'winuta pasu pio apele.'],
    ['床が乾いている。', 'pupula pio tulaie.'],
    ['彼は走っている。', 'li konu lano.'],                 // 動作の〜ている は進行のまま
    ['私は彼を先生にした。', 'mi pasu koso li titusa.'],
    ['彼は私に昼食を作ってくれた。', 'li pasu meko lunusa pote mi.'],
  ];
  ja.forEach(([src, logi]) => {
    assert.strictEqual(translator.translate(src, 'ja').logi, logi, src);
  });
  const en = [
    ['They made him a teacher.', 'lisu pasu koso li titusa.'],
    ['He made me lunch.', 'li pasu meko lunusa pote mi.'],
    ['She made me a cup.', 'li pasu meko kapa pote mi.'],
    ['The news made her happy.', 'nota pasu koso li ape.'],
    ['I made tea.', 'mi pasu meko tia.'],
    ['I made him come.', 'mi pasu koso li tote komona.'],   // 使役の並び（提案030・031）
  ];
  en.forEach(([src, logi]) => {
    assert.strictEqual(translator.translate(src, 'en').logi, logi, src);
  });
});

test('提案024: 数量・程度の言い方', () => {
  const ja = [
    ['私はたくさん食べた。', 'mi meni pasu ito.'],
    ['私はそれを全部食べた。', 'mi epuli pasu ito li.'],
    ['ほとんどの人が来た。', 'elumi epule mana pasu komo.'],
    ['ほとんど食べなかった。', 'elumi pasu no ito.'],     // 動詞のほとんどは、これまでどおり
    ['私はあまり食べない。', 'mi meni no ito.'],
    ['これはあまり高くない。', 'iliu peli no pio ile.'],
    ['私は少し疲れている。', 'mi sumoli pio tilete.'],
    ['とても大きい家がある。', 'peli lase usa alo.'],
    ['たくさんの本を読んだ。', 'pasu loto mene pupa.'],
  ];
  ja.forEach(([src, logi]) => {
    assert.strictEqual(translator.translate(src, 'ja').logi, logi, src);
  });
  const en = [
    ['I ate a lot.', 'mi meni pasu ito.'],
    ['I do not eat much.', 'mi meni no ito.'],
    ['I eat a little.', 'mi sumoli ito.'],
    ['I am a little tired.', 'mi sumoli pio tilete.'],
    ['Most people came.', 'elumi epule mana pasu komo.'],
    ['Most of the people came.', 'elumi epule mana pasu komo.'],
    ['Few students came.', 'piue sutua pasu komo.'],
    ['All the students came.', 'epule sutua pasu komo.'],
    ['Many people came.', 'mene mana pasu komo.'],
    ['I ate all of it.', 'mi epuli pasu ito li.'],
    ['He is not very tall.', 'li peli no pio wawe.'],
    ['I read a lot of books.', 'mi loto mene pupa.'],
    ['Students came.', 'mene sutua pasu komo.'],          // 数量の語がない複数形は、これまでどおり
  ];
  en.forEach(([src, logi]) => {
    assert.strictEqual(translator.translate(src, 'en').logi, logi, src);
  });
});

test('提案025: 否定の範囲（部分否定・全否定）', () => {
  const ja = [
    ['みんなが来たわけではない。', 'no ewa pasu komo.'],
    ['全員が来たわけではない。', 'no ewa pasu komo.'],
    ['すべての学生が来たわけではない。', 'no epule sutua pasu komo.'],
    ['全部食べたわけではない。', 'no epuli pasu ito.'],
    ['私はいつも肉を食べるわけではない。', 'mi no aloi ito mita.'],
    ['彼は必ずしも来ない。', 'li no suli komo.'],
    ['私は肉を食べるわけではない。', 'mi no ito mita.'],
    ['誰も来なかった。', 'awa pasu no komo.'],
    ['私は何も食べなかった。', 'mi pasu no ito aja.'],
    ['誰も知らない。', 'awa no mo.'],
  ];
  ja.forEach(([src, logi]) => {
    assert.strictEqual(translator.translate(src, 'ja').logi, logi, src);
  });
  const en = [
    ['Not all students came.', 'no epule sutua pasu komo.'],
    ['Not everyone came.', 'no ewa pasu komo.'],
    ['Nobody came.', 'awa pasu no komo.'],
    ['No one knows.', 'awa no mo.'],
    ['I do not always eat meat.', 'mi no aloi ito mita.'],
    ['He does not necessarily come.', 'li no suli komo.'],
    ['Everyone came.', 'ewa pasu komo.'],
    ['I ate nothing.', 'mi pasu ito noka.'],        // 名詞の nothing は、これまでどおり
  ];
  en.forEach(([src, logi]) => {
    assert.strictEqual(translator.translate(src, 'en').logi, logi, src);
  });
});

test('日本語の入力の取りこぼし: 関係節の中の目的語・使役・目的語の対比の「は」', () => {
  const ja = [
    ['私は私にリンゴをくれた人を見る。', 'mi sio mana ta li pasu kipo apa tote mi.'],
    ['私は本を読んだ人を見る。', 'mi sio mana ta li pasu loto pupa.'],
    ['私は彼を来させる。', 'mi koso li tote komona.'],
    ['私は彼に食べさせる。', 'mi koso li tote itona.'],
    ['私は彼に本を読ませた。', 'mi pasu koso li tote lotona pupa.'],
    ['私は彼を走らせなかった。', 'mi pasu no koso li tote lanona.'],
    ['私は犬が好きだが、猫は好きではない。', 'mi laiko tuka, patu mi no laiko kata.'],
    ['猫は好きではない。', 'kata no pio suke.'],          // 前の節がなければ、猫が主語のまま
    ['私は彼に本を見せた。', 'mi pasu mowo pupa tote li.'],  // 辞書の 見せる が先（使役の 見させる ではない）
  ];
  ja.forEach(([src, logi]) => {
    assert.strictEqual(translator.translate(src, 'ja').logi, logi, src);
  });
});

test('〜だけではなく〜も・どこにも・一度も（docs/proposals/027）', () => {
  const ja = [
    ['私はリンゴだけではなくバナナも食べる。', 'mi no onuli ito apa, patu mi olusi ito panama.'],
    ['私はリンゴだけでなく、バナナも食べる。', 'mi no onuli ito apa, patu mi olusi ito panama.'],
    ['彼だけではなく彼女も来た。', 'li no onuli pasu komo, patu li olusi pasu komo.'],
    ['彼だけではなく彼女も学生だ。', 'li no onuli pio sutua, patu li olusi pio sutua.'],
    ['私は学校だけではなく図書館にも行く。', 'mi no onuli iko tote sukula, patu mi olusi iko tote kipa.'],
    ['彼は賢いだけではなく静かだ。', 'li no onuli pio sumae, patu li olusi pio kue.'],
    ['彼は賢いだけでなく強かった。', 'li no onuli pasu pio sumae, patu li olusi pasu pio tulone.'],
    ['彼は歌うだけではなく踊る。', 'li no onuli sino, patu li olusi tanuso.'],
    ['私はどこにも行かなかった。', 'mi pasu no iko tote epule pupaka.'],
    ['本はどこにもない。', 'pupa no alo atute epule pupaka.'],
    ['私はどこでも食べる。', 'mi ito atute epule pupaka.'],
    ['すべての場所に行くわけではない。', 'iko tote no epule pupaka.'],   // 部分否定
    ['私は一度も肉を食べなかった。', 'mi nepi pasu ito mita.'],
    ['私は一度も学校へ行ったことがない。', 'mi nepi pinu iko tote sukula.'],
    ['私は決して行かない。', 'mi nepi iko.'],
    ['私は二度と行かない。', 'mi nepi aki iko.'],
  ];
  ja.forEach(([src, logi]) => assert.strictEqual(translator.translate(src, 'ja').logi, logi, src));
  const en = [
    ['I eat not only an apple but also a banana.', 'mi no onuli ito apa, patu mi olusi ito panama.'],
    ['Not only he but also she came.', 'li no onuli pasu komo, patu li olusi pasu komo.'],
    ['Not only did he sing, but he also danced.', 'li no onuli pasu sino, patu li olusi pasu tanuso.'],
    ['She not only sings but also dances.', 'li no onuli sino, patu li olusi tanuso.'],
    ['I do not eat only meat.', 'mi no onuli ito mita.'],
    ['I only eat meat.', 'mi onuli ito mita.'],
    ['I went nowhere.', 'mi pasu no iko tote epule pupaka.'],
    ['I did not go anywhere.', 'mi pasu no iko tote epule pupaka.'],
    ['I will never go again.', 'mi nepi aki putu iko.'],
  ];
  en.forEach(([src, logi]) => assert.strictEqual(translator.translate(src, 'en').logi, logi, src));
});

test('ある・ない・There is と、目的語や場所の「も」', () => {
  const ja = [
    ['水がない。', 'jeta no alo.'],
    ['水はありません。', 'jeta no alo.'],
    ['机の上に本がなかった。', 'pupa pasu no alo onute tesuka.'],
    ['私はバナナも食べる。', 'mi olusi ito panama.'],
    ['私もバナナを食べる。', 'mi olusi ito panama.'],
    ['私は図書館にも行く。', 'mi olusi iko tote kipa.'],
  ];
  ja.forEach(([src, logi]) => assert.strictEqual(translator.translate(src, 'ja').logi, logi, src));
  const en = [
    ['There is water.', 'jeta alo.'],
    ['There is no water.', 'jeta no alo.'],
    ['There was no book on the desk.', 'pupa pasu no alo onute tesuka.'],
    ['Is there a book on the desk?', 'pupa alo onute tesuka ka?'],
    ['There are two dogs in the house.', 'to tuka alo inute usa.'],
  ];
  en.forEach(([src, logi]) => assert.strictEqual(translator.translate(src, 'en').logi, logi, src));
  assert.ok(translator.translate('彼は小賢しくない。', 'ja').unknown.length > 0);   // 未登録の形容詞の「ない」を、ある の否定と読まない
});

test('既存語に併記した日常語（17語）', () => {
  const ja = [
    ['彼は靴を履く。', 'li kio sua.'],
    ['ゴミを捨てる。', 'tisako tutasa.'],
    ['パソコンを使う。', 'juso koma.'],
    ['コップで水を飲む。', 'liko jeta atute kapa.'],
    ['ニュースを見る。', 'sio nota.'],
    ['彼女は橋を渡った。', 'li pasu kulupo pumita.'],
    ['メールを読んで返信を書く。', 'loto mela, e kako lepaka.'],
    ['私は家に帰った。', 'mi pasu letulo tote usa.'],
    ['ジャガイモを食べる。', 'ito potata.'],
    ['目を閉じる。', 'kuloso aia.'],
    ['私は仕事を始めた。', 'mi pasu sutato soja.'],
    ['夕暮れに歩く。', 'wako inute ipa.'],
    ['水を注ぐ。', 'pumo jeta.'],
    ['包丁で肉を切る。', 'kato mita witute naipa.'],
    ['彼は優しくない。', 'li no pio kaie.'],
    ['温かいスープを飲む。', 'liko wome suma.'],
  ];
  ja.forEach(([src, logi]) => {
    const r = translator.translate(src, 'ja');
    assert.strictEqual(r.logi, logi, src);
    assert.strictEqual(r.unknown.length, 0, src);
  });
});

test('回数・期間・どこか・A も B も（docs/proposals/028）', () => {
  const ja = [
    ['リンゴを三回食べた。', 'pasu ito apa te taima.'],
    ['週に二回泳ぐ。', 'suwimo to taima epule wika.'],
    ['一日に三回歯を磨く。', 'puluso tupa te taima epule teia.'],
    ['もう一度言ってください。', 'pilisu, aki juo!'],
    ['彼に何度も会った。', 'pasu mito li mene taima.'],
    ['数回行った。', 'pasu iko sepele taima.'],
    ['何回行きましたか。', 'pasu iko aua mene taima ka?'],
    ['何人来ましたか。', 'aua mene mana pasu komo ka?'],
    ['生徒が三人いる。', 'te punila alo.'],
    ['3時間待った。', 'pasu mato te ula.'],
    ['三年前に彼に会った。', 'pasu mito li te ila pipolu.'],
    ['三日後に行く。', 'iko te teia aputi.'],
    ['七時半に起きた。', 'pasu oko atute ula se alema.'],
    ['今何時ですか。', 'li naui pio wata ula ka?'],
    ['二回目です。', 'pio taima semuna to.'],
    ['50,000円です。', 'pio pe pulu mipulu jena.'],
    ['五万円です。', 'pio pe pulu mipulu jena.'],
    ['彼は一緒に来た。', 'li tuki pasu komo.'],            // 一緒 の 一 は数ではない
    ['どこかに行きたい。', 'wonuto ikona tote some pupaka.'],
    ['彼も私も来た。', 'pope li e mi pasu komo.'],
    ['私はリンゴもバナナも食べない。', 'mi no ito pope apa e panama.'],
    ['昨日は寒かった。', 'li pasu pio kole jesutea.'],
    ['朝コーヒーを飲む。', 'liko kupa inute mola.'],
    ['今日は彼も来た。', 'li olusi pasu komo tuteia.'],
  ];
  const en = [
    ['I waited for three hours.', 'mi pasu mato te ula.'],
    ['I run three times a week.', 'mi lano te taima epule wika.'],
    ['I met him three years ago.', 'mi pasu mito li te ila pipolu.'],
    ['Try it once more.', 'aki tolo li!'],
    ['I met him for the first time.', 'mi pasu mito li pusi.'],
    ['How many times did you go?', 'tu pasu iko aua mene taima ka?'],
    ['How long did you wait?', 'tu pasu mato aua lote taima ka?'],
    ['How tall is he?', 'li pio aua wawe ka?'],
    ['How often do you go there?', 'tu aua opi teli iko ka?'],
    ['What time is it?', 'li pio wata ula ka?'],
    ['Yesterday I went to school.', 'mi pasu iko tote sukula jesutea.'],
    ['In the morning he drinks coffee.', 'li liko kupa inute mola.'],
    ['After dinner we walked.', 'misu pasu wako aputi tinepa.'],
    ['Did you go anywhere?', 'tu pasu iko tote some pupaka ka?'],
    ['Is anyone here?', 'somena ili alo ka?'],
    ['Both he and I came.', 'pope li e mi pasu komo.'],
    ['Neither he nor I came.', 'pope li e mi pasu no komo.'],
    ['He has a red car.', 'li oto lete kala.'],
  ];
  ja.forEach(([src, logi]) => { const r = translator.translate(src, 'ja'); assert.strictEqual(r.logi, logi, src); assert.deepStrictEqual(r.notes, [], src); });
  en.forEach(([src, logi]) => { const r = translator.translate(src, 'en'); assert.strictEqual(r.logi, logi, src); assert.deepStrictEqual(r.notes, [], src); });
});

test('大きい数（1万以上は千がいくつ）', () => {
  const cases = { 10000: 'pa pulu mipulu', 12050: 'pa pulu to mipulu ni kupulu pe pulu', 100000: 'pa kupulu mipulu', 50001: 'pe pulu mipulu ni kupulu ni pulu pa', 1000000: 'pa mimia' };
  Object.keys(cases).forEach((n) => assert.strictEqual(numberToLogi(Number(n)).join(' '), cases[n], n));
});

test('訳に入れられなかった語は、必ず注意に出す', () => {
  const lost = (t, lang) => translator.translate(t, lang).notes.some((n) => n.startsWith('訳に入れられなかった語があります'));
  assert.ok(lost('彼は道義を重んじる人です。', 'ja'));
  assert.ok(!lost('彼は私にリンゴを食べるように言った。', 'ja'));
  assert.ok(!lost('リンゴを食べてもいいですか？', 'ja'));
  // 熟語を1字ずつの名詞に割らない（月 + 光）
  assert.deepStrictEqual(translator.translate('月光を見る。', 'ja').unknown, ['月光']);
  // 数式のような文でも落ちない
  assert.doesNotThrow(() => translator.translate('10引く6はいくつですか。', 'ja'));
});

test('人名・地名（docs/proposals/029）', () => {
  const ja = [
    ['トムは学生だ。', 'Tomu pio sutua.'],
    ['トムさんは日本人です。', 'Tomu pio Sapanu mana.'],
    ['彼女はフランス語を話す。', 'li toko Pulanusu lanua.'],
    ['日本の車は高い。', 'Sapanu kala pio ekepe.'],
    ['田中さんは東京に住んでいる。', 'Tanaka lipo atute Tokio.'],
    ['私は英語を話す。', 'mi toko emula.'],
    ['彼は明るい。', 'li pio silune.'],           // 明（あきら）と読まない
    ['森に行く。', 'iko tote molia.'],              // 森（もり）さんと読まない
    ['森さんに会う。', 'mito Moli.'],
  ];
  const en = [
    ['Tom is a student.', 'Tomu pio sutua.'],
    ["Tom's car is red.", 'Tomu kala pio lete.'],
    ['He is French.', 'li pio Pulanusu mana.'],
    ['She speaks French.', 'li toko Pulanusu lanua.'],
    ['I like Japanese food.', 'mi laiko Sapanu puta.'],
    ['I live in New York.', 'mi lipo atute Niujoku.'],
    ['Mr. Smith is a teacher.', 'Sumisu pio titusa.'],
    ['The capital of Japan is Tokyo.', 'Sapanu kapita pio Tokio.'],
    ['Pay the bill.', 'pako pila!'],                // 請求書。Bill と読まない
    ['Tom gave Mary a book.', 'Tomu pasu kipo pupa tote Meali.'],
    ['The school bus came.', 'sukula puwa pasu komo.'],
  ];
  ja.forEach(([src, logi]) => { const r = translator.translate(src, 'ja'); assert.strictEqual(r.logi, logi, src); assert.deepStrictEqual(r.notes, [], src); });
  en.forEach(([src, logi]) => { const r = translator.translate(src, 'en'); assert.strictEqual(r.logi, logi, src); assert.deepStrictEqual(r.notes, [], src); });
  // 表にない名前は、音から作って、注意に出す。xnm の目印は外に出さない
  const z = translator.translate('I saw Zelda there.', 'en');
  assert.ok(z.logi.includes('Seluta') && z.notes.some((n) => n.includes('Zelda → Seluta')));
  const m = translator.translate('ムハンマドさんが来た。', 'ja');
  assert.ok(m.logi.startsWith('Muanumato') && m.notes.some((n) => n.includes('ムハンマド')));
  assert.ok(!/xnm|xposs/.test(JSON.stringify(translator.translate('Merry Christmas to Tom and his of!', 'en'))));
  // 長いカタカナ語の一部を、名前と読まない
  assert.deepStrictEqual(translator.translate('アンテナを買う。', 'ja').unknown, ['アンテナ']);
});

test('名前の音の規則は、tools/names.py（dictionary/names.csv の logi 列）と同じ', () => {
  const fs = require('fs'), path = require('path');
  const rows = fs.readFileSync(path.join(__dirname, '../../dictionary/names.csv'), 'utf8').trim().split('\n').slice(1).map((l) => l.split(','));
  assert.ok(rows.length > 100);
  rows.forEach((r) => assert.strictEqual(translator.kanaToLogi(r[5]), r[0], r[5]));
});

test('提案030: 話しことばの文末・受け身・義務と推量', () => {
  const ja = [
    ['彼は学生だよ。', 'li pio sutua.'],
    ['君は行くの？', 'tu iko ka?'],
    ['もう食べちゃった。', 'oleti pinu ito.'],
    ['学校に行かなきゃ。', 'masi iko tote sukula.'],
    ['僕らは行く。', 'misu iko.'],
    ['子供たちは公園で遊んでいる。', 'mene silupa konu puleo atute paka.'],
    ['彼は犬に噛まれた。', 'tuka pasu piwo li.'],
    ['財布を盗まれた。', 'somena pasu satilo waleka.'],
    ['私は財布を盗まれた。', 'somena pasu satilo mi waleka.'],
    ['その本は彼によって書かれた。', 'li pasu kako teliu pupa.'],
    ['彼は約束に縛られている。', 'somena tilo li atute pulomisa.'],
    ['ドアが開けてある。', 'somena pinu apelo tola.'],
    ['彼は食べられる。', 'li kani ito.'],
    ['彼は行くべきだ。', 'li sati iko.'],
    ['彼は来るかもしれない。', 'li mei komo.'],
    ['医者に行った方がいい。', 'sati iko tote toka.'],
    ['手紙を書く必要はない。', 'no nijo kakona sita.'],
    ['君に来てほしい。', 'wonuto tu tote komona.'],
    ['雨が降っても、私は行く。', 'oluto lena pao, mi iko.'],
    ['彼は朝食を食べないで学校に行った。', 'li pasu iko tote sukula wipate itona putika.'],
    ['新しい車が欲しい。', 'wonuto nue kala.'],
    ['彼は速く走ることができない。', 'li kani pasuti no lano.'],
    ['この習慣は廃止しなければならない。', 'masi amopo iliu kusuka.'],
    ['彼は車がある。', 'li oto kala.'],
    ['春になると花が咲く。', 'wenute li pekomo supila, pulaua putumo.'],
    ['この本は安くて良い。', 'iliu pupa pio site, e iliu pupa pio kute.'],
  ];
  const en = [
    ['He was bitten by a dog.', 'tuka pasu piwo li.'],
    ['The temple was built in 1900.', 'somena pasu puimo temeta inute ila pa mipulu ja kupulu.'],
    ['She was born in 1990.', 'li pasu poleno inute ila pa mipulu ja kupulu ja pulu.'],
    ['When was it built?', 'somena pasu puimo li atute wena ka?'],
    ['I want you to go.', 'mi wonuto tu tote ikona.'],
    ['She allowed him to go.', 'li pasu pokio li tote ikona.'],
    ['It is raining.', 'lena konu pao.'],
    ["I'm going to eat.", 'mi putu ito.'],
    ['It must be done.', 'somena masi topo li.'],
    ['The letter was written by hand.', 'somena pasu kako sita witute ena.'],
  ];
  ja.forEach(([src, logi]) => { const r = translator.translate(src, 'ja'); assert.strictEqual(r.logi, logi, src); assert.deepStrictEqual(r.unknown, [], src); });
  en.forEach(([src, logi]) => { const r = translator.translate(src, 'en'); assert.strictEqual(r.logi, logi, src); assert.deepStrictEqual(r.unknown, [], src); });
  // 骨・狐 など、文末の ね・よ と同じ音の語は削らない
  assert.strictEqual(translator.translate('骨。', 'ja').logi, 'puna.');
  // 「友達ができた」は、できる（kani）ではないので、訳さずに示す
  assert.strictEqual(translator.translate('友達ができた。', 'ja').logi, 'pasu ojopo pulena.');
  // 「雨が降ったら行かない」の主語に、雨を引き継がない
  assert.strictEqual(translator.translate('雨が降ったら行かない。', 'ja').logi, 'ipu lena pao, no iko.');
});

test('提案031: 関係節と内容の節', () => {
  const ja = [
    ['これはトムが作った本です。', 'iliu pio pupa ta Tomu pasu meko ta.'],
    ['彼が住んでいる家は大きい。', 'usa ta li lipo atute ta pio lase.'],
    ['彼が生まれた日は寒かった。', 'teia ta li pasu poleno atute ta pasu pio kole.'],
    ['財布を盗まれた人がいる。', 'mana ta somena pasu satilo ta waleka alo.'],
    ['庭がある家が欲しい。', 'wonuto usa ta li oto kaloma.'],
    ['彼が来たことを知っている。', 'mo li pasu komo.'],
    ['トムが走るのを見た。', 'pasu sio Tomu lano.'],
    ['彼が来ることは確かだ。', 'li komona pio sule.'],
    ['彼が言ったことは本だ。', 'sina ta li pasu juo ta pio pupa.'],
    ['何か食べるものが欲しい。', 'wonuto sema ta ito ta.'],
    ['泳ぎ方を知っている。', 'mi mo aua suwimo ka.'],
    ['何をすればいいか分からない。', 'mi no weko sati topo wata ka.'],
    ['どこに行くべきか教えてください。', 'pilisu, tituso sati iko tote wela ka!'],
    ['もっと早く来ればよかった。', 'sati moli ewi pasu komo.'],
    ['雨が降ったらいいな。', 'opo lena pao.'],
    ['君に会いたいという手紙が来た。', 'sita ta wonuto mitona tu pasu komo.'],
    ['これは骨。', 'iliu pio puna.'],
    ['本を何冊か買った。', 'pasu puo some pupa.'],
  ];
  const en = [
    ['The house he lives in is big.', 'usa ta li lipo inute ta pio lase.'],
    ['This is the house where he lives.', 'iliu pio usa ta li lipo atute ta.'],
    ['The book that I bought is good.', 'pupa ta mi pasu puo ta pio kute.'],
    ['What he said is true.', 'sina ta li pasu juo ta pio tulue.'],
    ['Everything he says is true.', 'eja ta li juo ta pio tulue.'],
    ['Is there anything I can do?', 'sema ta mi kani topo ta alo ka?'],
    ['I don\'t know what to do.', 'mi no mo sati topo wata ka.'],
    ['I know how to swim.', 'mi mo aua suwimo ka.'],
    ['Tell me where to go.', 'juo sati iko tote wela ka tote mi!'],
    ['What should I do?', 'mi sati topo wata ka?'],
    ['Who are you?', 'tu pio kua ka?'],
    ['This book is mine.', 'iliu pupa pio mi sina.'],
  ];
  ja.forEach(([src, logi]) => { const r = translator.translate(src, 'ja'); assert.strictEqual(r.logi, logi, src); assert.deepStrictEqual(r.unknown, [], src); });
  en.forEach(([src, logi]) => { const r = translator.translate(src, 'en'); assert.strictEqual(r.logi, logi, src); assert.deepStrictEqual(r.unknown, [], src); });
  // 名詞が主語の関係節は、これまでどおり ta li（空きの ta は置かない）
  assert.strictEqual(translator.translate('私は走っている人を見る。', 'ja').logi, 'mi sio mana ta li lano.');
});

test('提案032: 日常の言い回し', () => {
  const ja = [
    ['彼は運転ができる。', 'li kani tulao.'],
    ['彼は病気のようだ。', 'li simo sike.'],
    ['雨が降るそうだ。', 'lisu juo lena pao.'],
    ['彼は疲れた。', 'li pio tilete.'],
    ['鍵が見つかった。', 'somena pasu paino kia.'],
    ['机の上の本は古い。', 'pupa onute tesuka pio ole.'],
    ['川の近くの家は古い。', 'usa nilute lipa pio ole.'],
    ['彼からの手紙を読んだ。', 'pasu loto sita pulomute li.'],
    ['象は鼻が長い。', 'eleka nosa pio lote.'],
    ['お金が必要だ。', 'mopa pio nese.'],
    ['トム、こっちに来て。', 'Tomu, komo tote ili!'],
    ['水しか飲まない。', 'onuli liko jeta.'],
    ['もう若くない。', 'naui no pio jowe.'],
    ['医者として働く。', 'woko kasolu toka.'],
    ['私にとって大切だ。', 'pio palese pote mi.'],
    ['雨のせいで行けなかった。', 'kani pasu no iko pikosu lena.'],
    ['犬より猫が好きだ。', 'kata pio moli suke tanute tuka.'],
    ['どちらが好きですか。', 'laiko wata ka?'],
    ['彼は歌が上手だ。', 'li pio sukile atute soma.'],
    ['彼に会った。', 'pasu mito li.'],
    ['バスに乗った。', 'pasu laio puwa.'],
    ['風呂に入った。', 'pasu waso selu.'],
    ['音楽を聞くのは楽しい。', 'oona musa pio enuke.'],
    ['お茶を入れた。', 'pasu meko tia.'],
    ['電話をかけた。', 'pasu pono.'],
    ['風邪をひいた。', 'pasu leso kolata.'],
    ['眼鏡をかけている。', 'kio kumama.'],
    ['傘をさした。', 'pasu olako umuta.'],
    ['写真を撮った。', 'pasu teko popa.'],
    ['部屋を暗くした。', 'pasu koso luma take.'],
    ['静かにして。', 'pio kue!'],
    ['姉は私より三歳年上だ。', 'sula pio moli ole tanute mi te ila.'],
    ['長い間待った。', 'pasu mato lote taima.'],
    ['19世紀に生まれた。', 'pasu poleno inute senuka pa pulu ja.'],
    ['彼は親切だ。', 'li pio kaie.'],
    ['箱に本を入れた。', 'pasu inaso pupa tote peka.'],
    ['ドアを開けられた。', 'kani pasu apelo tola.'],
    ['本を読める。', 'kani loto pupa.'],
  ];
  const en = [
    ['He looks tired.', 'li simo tilete.'],
    ['He got angry.', 'li pasu pekomo ane.'],
    ['This flower smells sweet.', 'iliu pulaua suwiki sumeo.'],
    ['It is important to study.', 'sutukona pio ime.'],
    ['I saw him run.', 'mi pasu sio li lano.'],
    ['He is too young to go.', 'li tui pio jowe pote ikona.'],
    ['We stayed home because of the rain.', 'misu pasu suteo atute usa pikosu lena.'],
    ['He sings like a bird.', 'li sino kasolu pata.'],
    ['He no longer lives here.', 'li naui ili no lipo.'],
    ['I have to go.', 'mi masi iko.'],
    ['He used to smoke.', 'li poluli pasu sumoko.'],
    ['I wonder if he will come.', 'mi omo li putu komo ka.'],
    ["You like tea, don't you?", 'tu laiko tia ka?'],
    ['He gave up smoking.', 'li pasu ajato sumokona.'],
    ["I couldn't sleep.", 'mi kani pasu no neo.'],
    ['He could be sick.', 'li mei pio sike.'],
    ['If I were rich, I could buy it.', 'ipu mi wutu pio lise, mi kani wutu puo li.'],
    ['I wish I were rich.', 'mi weso mi wutu pio lise.'],
    ['I want more water.', 'mi wonuto moli jeta.'],
    ['He has more books than me.', 'li oto moli pupa tanute mi.'],
    ['He runs faster than me.', 'li lano moli pasuti tanute mi.'],
    ['This is much larger than that.', 'iliu suti pio moli lase tanute teliu.'],
    ['The book on the desk is old.', 'pupa onute tesuka pio ole.'],
    ['The smell is bad.', 'sumeona pio male.'],
    ['Open the door.', 'apelo tola!'],
    ['I need to go.', 'mi nijo ikona.'],
    ['There is nothing to eat.', 'aja no alo pote itona.'],
    ['Fortunately, he came.', 'li polami pasu komo.'],
    ['How kind you are!', 'tu peli pio kaie!'],
    ['What a beautiful flower!', 'peli piete pulaua!'],
    ['Never have I seen such a bird.', 'mi nepi pinu sio suse pata.'],
    ['He is anything but kind.', 'li no pio kaie.'],
    ['She is nothing but a singer.', 'li onuli pio sinela.'],
    ['Whose book is this?', 'iliu pio kua pupa ka?'],
    ['As a teacher, he is good.', 'li pio kute kasolu titusa.'],
    ['The old are weak.', 'mene ole mana pio wike.'],
    ['Any child can answer that.', 'epule silupa kani anuso teliu.'],
    ["I'm busy, Tom.", 'Tomu, mi pio wuje.'],
    ["Sorry, I'm late.", 'moke, mi pio jame.'],
    ['It is 2:30.', 'li pio ula to minuta te pulu.'],
    ['He was born in the 19th century.', 'li pasu poleno inute senuka pa pulu ja.'],
    ['You are supposed to go.', 'tu sati iko.'],
    ["We will go but he won't.", 'misu putu iko, patu li putu no iko.'],
    ['What is the weather like?', 'weta aua pio ka?'],
    ['They all came.', 'epule lisu pasu komo.'],
    ['I have work to do.', 'mi oto soja pote topona.'],
    ['It is pretty cold.', 'li lateli pio kole.'],
    ['She is a pretty girl.', 'li pio kupe metana.'],
  ];
  ja.forEach(([src, logi]) => { const r = translator.translate(src, 'ja'); assert.strictEqual(r.logi, logi, src); assert.deepStrictEqual(r.unknown, [], src); });
  en.forEach(([src, logi]) => { const r = translator.translate(src, 'en'); assert.strictEqual(r.logi, logi, src); assert.deepStrictEqual(r.unknown, [], src); });
  // 合う動詞が辞書にないときは、可能形と読まずに未登録として見せる（旗を立てた ≠ 立つことができた）
  assert.ok(translator.translate('旗を立てた。', 'ja').unknown.length > 0);
});

test('提案033: 残りの前置詞・数の範囲・譲歩', () => {
  const ja = [
    ['トム以外の人が来た。', 'mana etete Tomu pasu komo.'],
    ['トム以外はみんな来た。', 'ewa etete Tomu pasu komo.'],
    ['日曜日以外は毎日働く。', 'woko etete sunuta epule teia.'],
    ['家の前に木がある。', 'tulia alo atute usa pukona.'],
    ['夕食の前に手を洗う。', 'waso ena pipolu tinepa.'],
    ['父の代わりに行った。', 'pasu iko kasolu pama suwuka.'],
    ['川に沿って歩いた。', 'pasu wako pesate lipa.'],
    ['学校の隣に店がある。', 'sopa alo pesate sukula.'],
    ['約3時間待った。', 'pasu mato luwi te ula.'],
    ['十人以上が来た。', 'pa pulu o moli mana pasu komo.'],
    ['少なくとも3回見た。', 'pasu sio te o moli taima.'],
    ['100人を超える人が来た。', 'moli tanute pa kupulu mana pasu komo.'],
    ['誰が来ても会わない。', 'oluto awa komo, no mito.'],
    ['どんなに忙しくても休まない。', 'oluto peli pio wuje, no lesuno.'],
    ['食べれば食べるほど太る。', 'ipu moli ito, moli pateno.'],
    ['東京と大阪ではどちらが大きいですか。', 'wata Tokio o Osaka pio lase ka?'],
    ['犬と猫とどちらが好きですか。', 'laiko wata tuka o kata ka?'],
    ['食べたり飲んだりした。', 'pasu ito, e pasu liko.'],
    ['泣いても仕方がない。', 'kulaiona pio usule.'],
    ['お茶をください。', 'pilisu, eno tia tote mi!'],
    ['少しお待ちください。', 'pilisu, sumoli mato!'],
    ['ニュースによると彼は死んだ。', 'nota juo li pasu taio.'],
    ['まだ食べていない。', 'jeti pinu no ito.'],
    ['彼は寝ていなかった。', 'li pasu konu no neo.'],
    ['雨が降り始めた。', 'lena pasu sutato paona.'],
    ['約束を守れ。', 'kipo pulomisa!'],
    ['アメリカってとても広い国なのよ。', 'Amelika pio peli wite kanuta.'],
  ];
  const en = [
    ['Everyone except Tom came.', 'ewa etete Tomu pasu komo.'],
    ['There is a tree in front of the house.', 'tulia alo atute usa pukona.'],
    ['He read a book instead of watching TV.', 'li pasu loto pupa kasolu siona tipia suwuka.'],
    ['I waited for about three hours.', 'mi pasu mato luwi te ula.'],
    ['I waited for at least three hours.', 'mi pasu mato te o moli ula.'],
    ['More than ten people came.', 'moli tanute pa pulu mana pasu komo.'],
    ['He is about ten years old.', 'li oto luwi pa pulu ila.'],
    ['They talked about two boys.', 'lisu pasu toko paute to poa.'],
    ["Whatever he says, I don't believe him.", 'oluto li juo aja, mi no pipo li.'],
    ["Whoever comes, I won't go.", 'oluto awa komo, mi putu no iko.'],
    ['You can do whatever you like.', 'tu kani topo aja ta tu laiko ta.'],
    ['The more you eat, the more you want.', 'ipu tu moli ito, tu moli wonuto.'],
    ['Which is larger, Tokyo or Osaka?', 'wata Tokio o Osaka pio moli lase ka?'],
    ['Which book is larger?', 'wata pupa pio moli lase ka?'],
    ['If it rains tomorrow, will you stay at home?', 'ipu lena pao moloa, tu putu suteo atute usa ka?'],
    ['Has he come yet?', 'li oleti pinu komo ka?'],
    ['He pretended to be sick.', 'li pasu puweto selu pio sike.'],
    ['I had my hair cut.', 'somena pasu kato mi upa pote mi.'],
    ['He was made to go.', 'somena pasu koso li tote ikona.'],
    ['Neither of them came.', 'pope lisu pasu no komo.'],
    ['Nice to meet you.', 'mi pio kulate, pikosu mi mito tu.'],
    ['According to the news, he died.', 'nota juo li pasu taio.'],
    ['I met her an hour ago.', 'mi pasu mito li pa ula pipolu.'],
    ['Tell me the truth.', 'juo tuluta tote mi!'],
  ];
  for (const [src, want] of ja.concat(en)) {
    const r = translator.translate(src);
    assert.strictEqual(r.logi, want, src);
    assert.deepStrictEqual(r.unknown, [], src);
  }
});

test('提案034: 日常文の並べ方・問いの語順・時間のかかり方', () => {
  const ja = [
    ['ここに名前を書いてください。', 'pilisu, kako nema atute ili!'],
    ['朝ご飯を食べた。', 'pasu ito putika.'],
    ['彼は背が高い。', 'li pio wawe.'],
    ['友達と映画を見た。', 'pasu sio mupa witute pulena.'],
    ['椅子に座った。', 'pasu sito onute sila.'],
    ['壁に絵を掛けた。', 'pasu awo pika onute wala.'],
    ['お水を一杯ください。', 'pilisu, eno pa kapa jeta tote mi!'],
    ['明日までに終わらせてください。', 'pilisu, pino pipolu moloa!'],
    ['今度は一緒に行きましょう。', 'misu tuki iko nete taima!'],
    ['私には理解できない。', 'mi kani no keto.'],
    ['ゲームばかりするな。', 'onuli no topo kema!'],
    ['お茶を飲みませんか。', 'misu liko tia!'],
    ['誕生日おめでとう。', 'ape liluta!'],
    ['あけましておめでとう。', 'ape nue ila!'],
    ['パンや卵を買った。', 'pasu puo pana e eka.'],
    ['りんご、バナナ、オレンジを買った。', 'pasu puo apa e panama e olana.'],
    ['電話番号を教えてください。', 'pilisu, juo tela numa!'],
    ['木の下で寝た。', 'pasu neo unate tulia.'],
    ['仕事が終わったら電話して。', 'ipu soja pino, pono!'],
    ['結婚して十年になる。', 'malo pa pulu ila.'],
    ['日曜日は仕事が休みです。', 'lesuno soja onute sunuta.'],
    ['何か飲み物が欲しい。', 'wonuto some talina.'],
    ['家族で旅行に行った。', 'tuki pasu iko witute pamipa tote tupipa.'],
    ['みんなで歌を歌った。', 'ewa tuki pasu sino soma.'],
    ['財布からお金を取り出した。', 'pasu teko mopa pulomute waleka.'],
    ['もう少しゆっくり話してください。', 'pilisu, sumoli moli suloi toko!'],
    ['駅まで十分かかります。', 'teko pote ikona tote sutea pa pulu minuta.'],
    ['駅までどのくらいかかりますか。', 'teko aua lote taima pote ikona tote sutea ka?'],
    ['昨日は一日中寝ていた。', 'pasu konu neo jesutea ose teia.'],
    ['仕事が終わった後、飲みに行きましょう。', 'aputi soja pasu pino, misu iko pote likona!'],
    ['この道をまっすぐ行ってください。', 'pilisu, sutuli iko iliu loka!'],
    ['汚れた服を洗った。', 'pasu waso tute kulosa.'],
    ['冷蔵庫から卵と牛乳を取る。', 'teko eka e miluka pulomute lepula.'],
    ['彼は野菜が嫌いなの？', 'li amo weja ka?'],
  ];
  const en = [
    ['I bought apples, bananas, and oranges.', 'mi pasu puo mene apa e mene panama e mene olana.'],
    ['In summer, we eat ice cream, watermelon, and corn.', 'misu ito aisa kuwisa e watila e kotina inute sumela.'],
    ['Tom, John, and Mary are friends.', 'Tomu e Sonu e Meali pio mene pulena.'],
    ['He is tall, dark, and handsome.', 'li pio wawe e take e piete.'],
    ['She has a small, cute dog.', 'li oto sumole kupe tuka.'],
    ['He came home, ate dinner, and went to bed.', 'li pasu letulo, e li pasu ito tinepa, e li pasu neo.'],
    ['I cleaned my room, washed my clothes, and cooked dinner.', 'mi pasu kuleno mi luma, e mi pasu waso mi kulosa, e mi pasu kuko tinepa.'],
    ['He reads the newspaper and then drinks coffee.', 'li loto nusupa, e li liko kupa.'],
    ['However, he came.', 'patu li pasu komo.'],
    ['It was raining, so let\'s stay home.', 'lena pasu konu pao, sonu misu suteo atute usa!'],
    ['Is everything ready?', 'eja pio lipe ka?'],
    ['Is something wrong?', 'sema pio lone ka?'],
    ['Tom gave Mary some flowers.', 'Tomu pasu kipo some pulaua tote Meali.'],
    ['She teaches children English.', 'li tituso emula tote mene silupa.'],
    ['He told me that he was tired.', 'li pasu juo li pasu pio tilete tote mi.'],
    ['She told her mother that she was hungry.', 'li pasu juo li pasu pio unupe tote li mama.'],
    ['Which club do you belong to?', 'tu pelono tote wata wuwepa ka?'],
    ['Who is the man standing over there?', 'mata ta li teli tato pio kua ka?'],
    ['I want something to drink.', 'mi wonuto sema pote likona.'],
    ['Give me a glass of water, please.', 'pilisu, kipo pa kalasa jeta tote mi!'],
    ['She bought two bottles of milk.', 'li pasu puo to tuta miluka.'],
    ['You should have come earlier.', 'tu sati moli ewi pasu komo.'],
    ['I have to finish it by tomorrow.', 'mi masi pino li pipolu moloa.'],
    ['I\'d like to see the picture.', 'mi wonuto siona pika.'],
    ['Thanks to you, I was saved.', 'somena pasu sepo mi pikosu tu.'],
    ['How long does it take to get to the station?', 'li teko pote alimona atute sutea aua lote taima ka?'],
    ['The post office is near the station.', 'posa alo nilute sutea.'],
    ['Turn over the page.', 'pumipo laka!'],
    ['Happy birthday!', 'ape liluta!'],
    ['Which book do you like?', 'tu laiko wata pupa ka?'],
  ];
  ja.concat(en).forEach(([text, logi]) => {
    const r = translator.translate(text);
    assert.strictEqual(r.logi, logi, text);
    assert.ok(!r.notes.some((n) => /入れられなかった|未対応|辞書にない/.test(n)), text + ': ' + r.notes.join(' / '));
  });
});

test('提案035: 基本語と場所の言い方・あいさつ・色', () => {
  const ja = [
    ['電気をつけてください。', 'pilisu, ikajo laita!'],
    ['本屋で本を買った。', 'pasu puo pupa atute pupa sopa.'],
    ['映画館で映画を見た。', 'pasu sio mupa atute mupa kekisa.'],
    ['私は高校生だ。', 'mi pio ile sukula sutua.'],
    ['お正月に餅を食べた。', 'pasu ito moma inute nue ila.'],
    ['あさって彼に会う。', 'mito li to teia aputi.'],
    ['空は灰色です。', 'suka pio kume.'],
    ['この服は無料です。', 'iliu kulosa pio kuwake.'],
    ['白と黒の猫がいる。', 'waite pulake kata alo.'],
    ['青が好きだ。', 'pulue kolola pio suke.'],
    ['信号が青になった。', 'situna pasu pekomo pulue.'],
    ['好きな色は青です。', 'suke kolola pio pulue.'],
    ['音楽が好きな人が多い。', 'mana ta li laiko musa pio mene.'],
    ['彼女が好きな歌を歌った。', 'li pasu sino soma ta li laiko.'],
    ['最高の映画だった。', 'pasu pio mosi kute mupa.'],
    ['会社に傘を忘れた。', 'pasu poko umuta atute komapa.'],
    ['外は雨が降っている。', 'lena konu pao atute utuwa.'],
    ['後で電話します。', 'moli leti pono.'],
    ['足を怪我した。', 'pasu ato teta.'],
    ['この近くに銀行はありますか。', 'puka alo nilute ili ka?'],
    ['明日は雨が降ると思う。', 'mi omo lena pao moloa.'],
    ['家にいる方がいい。', 'sati suteo atute usa.'],
    ['バスに乗り遅れた。', 'pasu no katuso puwa.'],
    ['もう帰らなければならない。', 'masi naui letulo.'],
    ['バスは十五分おきに来る。', 'puwa komo epule pa pulu pe minuta.'],
    ['彼女が私を好きかどうか分からない。', 'mi no weko li laiko mi ka.'],
    ['遅れてごめんなさい。', 'pikosu pio jame, pio moke.'],
    ['もう一杯お茶をいかがですか。', 'tu moli wonuto tia ka?'],
    ['仕事に行くのに一時間かかる。', 'teko pote ikona tote soja pa ula.'],
    ['彼がどこに行ったか誰も知らない。', 'awa no mo li pasu iko tote wela ka.'],
    ['お腹がいっぱいだ。', 'pio pule.'],
    ['すみません、トイレはどこですか。', 'mi pio moke. toiwa pio wela ka?'],
    ['おはよう、元気ですか。', 'kute mola. tu pio miwe ka?'],
    ['ただいま。', 'mi pinu letulo.'],
    ['おめでとう。', 'mi selepo tu.'],
    ['またね。', 'kupaju.'],
  ];
  const en = [
    ['Turn on the light.', 'ikajo laita!'],
    ['He put the book on the shelf.', 'li pasu puto pupa onute selula.'],
    ['Take your shoes off.', 'unapo tu sua!'],
    ['My father drives to work every day.', 'mi pama tulao tote soja epule teia.'],
    ['Let me help you with your bags.', 'mi putu elupo tu witute mene tu teka.'],
    ['Let me know your address.', 'juo tu atama tote mi!'],
    ['It\'s raining outside.', 'lena konu pao atute utuwa.'],
    ['He is waiting outside the house.', 'li konu mato atute usa utuwa.'],
    ['How much does this cost?', 'iliu pio aua mene ka?'],
    ['My sister got married last year.', 'mi sula pasu malo sese ila.'],
    ['I go to high school.', 'mi iko tote ile sukula.'],
    ['The movie theater is near the station.', 'mupa kekisa alo nilute sutea.'],
    ['I\'m not sure if she likes me.', 'mi no mo li laiko mi ka.'],
    ['What\'s the weather like today?', 'weta tuteia aua pio ka?'],
    ['Would you like some more tea?', 'tu wonuto some moli tia ka?'],
    ['Which is cheaper, this one or that one?', 'wata iliu o teliu pio moli site ka?'],
    ['If you are tired, go to bed.', 'ipu tu pio tilete, neo!'],
    ['Good morning, how are you?', 'kute mola. tu pio miwe ka?'],
    ['Excuse me, where is the bathroom?', 'mi pio moke. patuta alo atute wela ka?'],
    ['Congratulations!', 'mi selepo tu.'],
    ['Long time no see.', 'misu pinu no mito lote taima.'],
    ['The early train is crowded.', 'ike tulena pio kuloke.'],
  ];
  ja.concat(en).forEach(([text, logi]) => {
    const r = translator.translate(text);
    assert.strictEqual(r.logi, logi, text);
    assert.ok(!r.notes.some((n) => /入れられなかった|未対応|辞書にない/.test(n)), text + ': ' + r.notes.join(' / '));
  });
});

test('提案036: は が目的語の文・目的語の疑問詞・させる・節ごとの時制', () => {
  const ja = [
    ['この本は母が書いた。', 'mama pasu kako iliu pupa.'],
    ['この本は母も読んだ。', 'mama olusi pasu loto iliu pupa.'],
    ['その仕事は誰がするの。', 'kua woko teliu soja ka?'],
    ['お金は彼が払った。', 'li pasu pako mopa.'],
    ['彼は英語が話せる。', 'li kani toko emula.'],
    ['店は九時に閉まる。', 'sopa kuloso atute ula ja.'],
    ['卵は冷蔵庫に入れて。', 'inaso eka tote lepula!'],
    ['母に手紙を書いた。', 'pasu kako sita tote mama.'],
    ['先生に褒められた。', 'titusa pasu peleso.'],
    ['雨に降られた。', 'lena pasu pao.'],
    ['お金がなくて買えなかった。', 'pikosu mopa no alo, kani pasu no puo.'],
    ['頭が痛くて眠れない。', 'ita pio penupe, e kani no neo.'],
    ['水を飲んで寝た。', 'pasu liko jeta, e pasu neo.'],
    ['彼は医者になるために勉強している。', 'li konu sutuko pote pekomona toka.'],
    ['医者になるのが夢だ。', 'pekomona toka pio tulima.'],
    ['彼は毎朝六時に起きる。', 'li oko atute ula so epule mola.'],
    ['それは本当ですか。', 'li pio tulue ka?'],
    ['何を飲んだの。', 'pasu liko wata ka?'],
    ['彼は怒った。', 'li pasu pekomo ane.'],
    ['部屋に何もない。', 'noka alo atute luma.'],
    ['彼は歌手になりたいと言っている。', 'li konu juo selu wonuto pekomona sinela.'],
    ['傘を持ってきてください。', 'pilisu, pulino umuta!'],
    ['自由は大切だ。', 'jilita pio palese.'],
    ['クラスで一番足が速いのは誰ですか。', 'kua mosi pasuti lano atute kulasa ka?'],
    ['駅まで歩いて十分です。', 'wako tote sutea, e pio pa pulu minuta.'],
    ['道に迷った。', 'pasu luso loka.'],
    ['私の車は修理中だ。', 'somena konu pikuso mi kala.'],
    ['祖父母を訪ねた。', 'pasu wiso kupana e kilana.'],
    ['夏は終わった。', 'sumela pasu pino.'],
    ['彼女にプレゼントをあげたい。', 'wonuto kipona kiputa tote li.'],
    ['昨日の試験は思ったより簡単だった。', 'jesutea ekuka pasu pio moli ise tanute sina ta mi pasu omo ta.'],
    ['友達に会う時間がない。', 'taima no alo pote mitona pulena.'],
    ['今日は何曜日ですか。', 'tuteia pio wata wika teia ka?'],
    ['私は映画を見たらしい。', 'li simo mi pasu sio mupa.'],
    ['母と話すべきだ。', 'sati toko witute mama.'],
    ['見るつもりだった。', 'pasu pulao siona.'],
    ['この漢字は何と読みますか。', 'aua loto iliu kanesa ka?'],
  ];
  const en = [
    ['My father drinks coffee.', 'mi pama liko kupa.'],
    ['I like making cakes.', 'mi laiko mekona mene keka.'],
    ['I want to make a cake.', 'mi wonuto mekona keka.'],
    ['I want to make her happy.', 'mi wonuto kosona li ape.'],
    ['I want to let him go.', 'mi wonuto kosona li tote ikona.'],
    ['This is used by many people.', 'mene mana juso iliu.'],
    ['He was called by his boss.', 'li pusa pasu kolo li.'],
    ['He went to play tennis.', 'li pasu iko pote puleona tenisa.'],
    ['My hobby is reading books.', 'mi opa pio lotona mene pupa.'],
    ['My dream is to be a singer.', 'mi tulima pio piona sinela.'],
    ['Who did you meet?', 'tu pasu mito kua ka?'],
    ['Who are you talking to?', 'tu konu toko tote kua ka?'],
    ['Whose book did you read?', 'tu pasu loto kua pupa ka?'],
    ['Whose dog barked?', 'kua tuka pasu papuko ka?'],
    ['I told Tom to go.', 'mi pasu juo Tomu sati iko.'],
    ['I asked my brother to help me.', 'mi pasu tano mi pulata sati elupo mi.'],
    ['Please tell me.', 'pilisu, juo tote mi!'],
    ['I think Tom saw the movie.', 'mi omo Tomu pasu sio mupa.'],
    ['Your brother read books.', 'tu pulata pasu loto mene pupa.'],
    ['He gets up at six every morning and takes a walk.', 'li oko atute ula so epule mola, e li wako.'],
    ['I have a headache and can\'t sleep.', 'mi oto itasa, e mi kani no neo.'],
    ['It\'s late, so go to bed.', 'pikosu li pio jame, neo!'],
    ['If he comes, please tell me.', 'pilisu, juo tote mi, ipu li komo!'],
    ['It has been three years since I came to Japan.', 'mi pasu komo tote Sapanu te ila pipolu.'],
    ['I missed the meeting.', 'mi pasu no atemo mitina.'],
    ['I made a cake for her birthday.', 'mi pasu meko keka pote li liluta.'],
    ['I got lost.', 'mi pasu luso loka.'],
    ['I don\'t feel like cooking tonight.', 'mi no wonuto kukona tonita.'],
    ['Who is that girl with long hair?', 'teliu metana ta li oto lote upa pio kua ka?'],
    ['I want to give her a present.', 'mi wonuto kipona kiputa tote li.'],
    ['The test was easier than I thought.', 'tesa pasu pio moli ise tanute sina ta mi pasu omo ta.'],
    ['I have no time to sleep.', 'mi no oto taima pote neona.'],
    ['She left the room without saying a word.', 'li pasu lepo luma wipate juona wota.'],
    ['I\'ll call you back later.', 'mi moli leti putu pono tu.'],
    ['It is warmer today than yesterday.', 'tuteia pio moli wome tanute jesutea.'],
    ['The sharper knife is mine.', 'moli salute naipa pio mi sina.'],
  ];
  ja.concat(en).forEach(([text, logi]) => {
    const r = translator.translate(text);
    assert.strictEqual(r.logi, logi, text);
    assert.ok(!r.notes.some((n) => /入れられなかった|未対応|辞書にない/.test(n)), text + ': ' + r.notes.join(' / '));
  });
});

test('提案037: 形容詞の文型・関係節・否定の と・間接疑問・誰も〜ない', () => {
  const rows = [
    ["静かなら寝る。", "ipu pio kue, neo."],
    ["静かだけど暗い。", "pio kue, patu pio take."],
    ["暑いのは誰ですか。", "kua pio ote ka?"],
    ["この仕事は大変だ。", "iliu soja pio awope."],
    ["部屋が遠くなった。", "luma pasu pekomo jale."],
    ["弟は背が伸びた。", "pulata pasu pekomo wawe."],
    ["実は彼は医者だ。", "li akupi pio toka."],
    ["お金がなくても幸せだ。", "oluto mopa no alo, pio ape."],
    ["忙しいのに手伝ってくれてありがとう。", "oluto tu pio wuje, mi tanako pote elupona tote tu."],
    ["牛乳があるか確かめて。", "konato miluka alo ka!"],
    ["彼が来るか確認する。", "jejo li komo ka."],
    ["昨日は疲れた。", "pasu pio tilete jesutea."],
    ["学校に遅れた。", "pasu telo tote sukula."],
    ["この本は難しくて読めない。", "iliu pupa pio tipike, e kani no loto iliu pupa."],
    ["隣の人がうるさくて眠れなかった。", "nepa mana pasu pio noie, e kani pasu no neo."],
    ["彼は来ないと思う。", "omo li no komo."],
    ["彼が来ないと言った。", "pasu juo li no komo."],
    ["早く行かないと遅れる。", "ipu ewi no iko, telo."],
    ["私は彼を知らないと答えた。", "mi pasu anuso selu no mo li."],
    ["彼は「行かない」と言った。", "li pasu juo selu no iko."],
    ["できるだけ早く返事をください。", "pilisu, mosi ewi eno lepaka tote mi!"],
    ["彼は一日中テレビを見ていた。", "li pasu konu sio tipia ose teia."],
    ["私は先生に褒められて嬉しかった。", "pikosu titusa pasu peleso mi, mi pasu pio kulate."],
    ["私は誰も知らない。", "mi no mo awa."],
    ["彼は誰とも話さなかった。", "li pasu no toko witute awa."],
    ["誰にも言わないで。", "no juo tote awa!"],
    ["彼が来なかったのは病気だったからだ。", "pikosu li pasu pio sike, li pasu no komo."],
    ["彼は泣きそうな顔をしている。", "li simo kulaiona."],
    ["子供でも分かる。", "silupa olusi weko."],
    ["いつから日本に住んでいますか。", "lipo pulomute wena atute Sapanu ka?"],
    ["部屋には机と椅子しかない。", "onuli alo tesuka e sila atute luma."],
    ["この中で一番安いのはどれですか。", "wata pio mosi site inute iliu ka?"],
    ["私の一番好きな本はこれだ。", "mi mosi suke pupa pio iliu."],
    ["日本で一番高い山は富士山だ。", "mosi ile mota inute Sapanu pio Pusi."],
    ["友達とけんかした。", "pasu topo juala witute pulena."],
    ["その話は信じられない。", "kani no pipo teliu taluka."],
    ["英語が話せるようになりたい。", "wonuto tokona emula."],
    ["値段が高いわりに、おいしくない。", "oluto pelika pio ile, no pio telise."],
    ["起きたら雪が積もっていた。", "wenute pasu oko, sunoa pasu konu akamo."],
    ["雨が降ったら行かない。", "ipu lena pao, no iko."],
    ["帰ろうと思う。", "pulao letulona."],
    ["食べようとした。", "pasu tolo itona."],
    ["彼は私の兄ではなくて、友達だ。", "li no pio mi pulata, patu li pio pulena."],
    ["It is dangerous to swim there.", "suwimona teli pio tene."],
    ["Cooking here is fun.", "kukona ili pio enuke."],
    ["The room was so empty that I cried.", "luma peli pasu pio eme, sonu mi pasu kulaio."],
    ["The man standing near the door is my uncle.", "mata ta li tato nilute tola pio mi unuka."],
    ["I met a man living in Tokyo.", "mi pasu mito mata ta li lipo atute Tokio."],
    ["The book you gave me was very interesting.", "pupa ta tu pasu kipo ta tote mi peli pasu pio inime."],
    ["The book that you put on the table is good.", "pupa ta tu puto ta omite tepa pio kute."],
    ["This is the watch my mother gave me.", "iliu pio wuta ta mi mama pasu kipo ta tote mi."],
    ["My mother made me clean my room.", "mi mama pasu koso mi tote kulenona mi luma."],
    ["She makes tea every day.", "li meko tia epule teia."],
    ["He makes me happy every day.", "li koso mi ape epule teia."],
    ["I decided not to go to the party.", "mi pasu poso no ikona tote naluwa."],
    ["I'm sorry for being late.", "mi pio moke, pikosu mi pio jame."],
    ["Could you please turn down the music?", "pilisu, tu kani koso musa kue ka?"],
    ["We ran out of milk.", "misu naui no oto miluka."],
    ["Please check if the door is locked.", "pilisu, jejo somena loso tola ka!"],
    ["Can you find out where he lives?", "tu kani jejo li lipo atute wela ka ka?"],
    ["I'm not sure when he will come.", "mi no mo li putu komo atute wena ka."],
    ["Tell me why you are angry.", "juo tu waia pio ane ka tote mi!"],
    ["Let me know when you arrive.", "juo mi, wenute tu alimo!"],
    ["She is as tall as her sister.", "li pio seme wawe tote li sula."],
    ["I have two hundred books.", "mi oto to kupulu pupa."],
    ["Three years ago, there was a castle here.", "kasuma ili pasu alo te ila pipolu."],
    ["I watched TV all day.", "mi pasu sio tipia ose teia."],
    ["There is always a desk in the room.", "tesuka aloi alo inute luma."],
    ["There is nothing but a desk in the room.", "tesuka onuli alo inute luma."],
    ["She doesn't like coffee, and neither do I.", "li no laiko kupa, e mi olusi no topo li."],
    ["You look happy today.", "tu simo ape tuteia."],
    ["She looked sad yesterday.", "li pasu simo sae jesutea."],
    ["My uncle runs a small restaurant.", "mi unuka mano sumole sokuta."],
    ["As far as I know, he is single.", "mi omo li no malo."],
    ["I'll be back in ten minutes.", "mi putu letulo inute pa pulu minuta."],
    ["That is all I know.", "teliu pio sina ta mi mo ta."],
    ["He sleeps only three hours a day.", "li onuli neo te ula epule teia."],
  ];
  rows.forEach(([text, logi]) => {
    const r = translator.translate(text);
    assert.strictEqual(r.logi, logi, text);
    assert.ok(!r.notes.some((n) => /入れられなかった|未対応|辞書にない/.test(n)), text + ': ' + r.notes.join(' / '));
  });
});

test('提案038: 前の節の主語・AかB・比べ方・知りたい など', () => {
  const rows = [
    ["昨日買った靴はもう汚れている。", "sua ta pasu puo ta jesutea oleti konu suseno."],
    ["彼女が泣いている理由が分からない。", "no weko lisa ta li kulaio."],
    ["友達ができた。", "pasu ojopo pulena."],
    ["祖父は九十歳まで生きた。", "kupana pio alite ja pulu ila."],
    ["私は彼が来るまで待つ。", "utilu li komo, mi mato."],
    ["彼は雨が降ったので家にいた。", "pikosu lena pasu pao, li pasu alo atute usa."],
    ["私は母が帰る前に掃除した。", "pipolu mama letulo, mi pasu kuleno."],
    ["私は彼が来たとき寝ていた。", "wenute li pasu komo, mi pasu konu neo."],
    ["彼は妻が料理をしている間、本を読んだ。", "wailu waipa konu kuko, li pasu loto pupa."],
    ["彼は頭が痛いので休んだ。", "pikosu li ita pio penupe, li pasu lesuno."],
    ["私は猫が好きなので、飼っている。", "pikosu mi laiko kata, mi konu pupito."],
    ["犬か猫を飼いたい。", "wonuto pupitona tuka o kata."],
    ["もう一杯お茶をください。", "pilisu, aki eno pa kapa tia tote mi!"],
    ["昨日は暑くて、眠れなかった。", "li pasu pio ote jesutea, e kani pasu no neo."],
    ["彼は二日に一回走る。", "li lano pa taima epule to teia."],
    ["彼女は医者ではなく看護師だ。", "li no pio toka, patu li pio nulusa."],
    ["彼女は私が思っていたより若かった。", "li pasu pio moli jowe tanute mi aita."],
    ["彼が何と言おうと、私は行く。", "oluto li juo aja, mi iko."],
    ["父は私に行かせてくれなかった。", "pama pasu no koso mi tote ikona."],
    ["何が起こったか知りたい。", "mi wonuto mona wata pasu apo ka."],
    ["彼女は先生のように話す。", "li toko kasolu titusa."],
    ["彼女が結婚しているかどうか私は知らない。", "mi no mo li malo ka."],
    ["その店は日曜日は閉まっている。", "teliu sopa konu kuloso onute sunuta."],
    ["色々なことを学んだ。", "pasu liluno pakie sina."],
    ["食べすぎないでください。", "pilisu, meni no ito!"],
    ["そろそろ行かなくちゃ。", "masi naui iko."],
    ["会えなくて寂しい。", "pikosu kani no mito, pio lonele."],
    ["皿を洗うのは僕の番だ。", "mi sati naui waso pula."],
    ["もっと安いのはありますか。", "moli site sina alo ka?"],
    ["悪いのは私だ。", "mi pio male."],
    ["駅前に大きなスーパーができた。", "somena pasu meko lase jupema atute sutea pukona."],
    ["今日は学校が休みだ。", "sukula no alo tuteia."],
    ["雪のために電車が止まった。", "tulena pasu sutopo pikosu sunoa."],
    ["両親に会うのを楽しみにしている。", "api konu mato mitona papena."],
    ["I'm used to this job.", "mi pinu atijo tote iliu soja."],
    ["It was so hot yesterday that I couldn't sleep well.", "li peli pasu pio ote, sonu mi kani poni pasu no neo jesutea."],
    ["I work from nine to five.", "mi woko pulomute ula ja utilu ula pe."],
    ["It is faster to go by train than by car.", "ikona atute tulena pio moli pasute tanute ikona atute kala."],
    ["That sounds interesting.", "li simo inime."],
    ["I'd like another cup of tea.", "mi aki wonuto pa kapa tia."],
    ["I have lived here since I was born.", "mi ili pinu lipo, aputi mi pasu poleno."],
    ["You can stay here as long as you like.", "tu kani ili suteo, wailu tu wonuto."],
    ["She got married at twenty-five.", "li pasu malo atute to pulu pe ila."],
    ["He runs every other day.", "li lano epule to teia pa taima."],
    ["This building is fifty meters tall.", "iliu nuila pio pe pulu metela inute esa."],
    ["We were waiting for him to come.", "misu pasu konu mato, utilu li komo."],
    ["I don't know whether she is married or not.", "mi no mo li malo ka."],
    ["He spent the whole day reading books.", "li pasu peno ose teia atute lotona mene pupa."],
    ["I prefer walking to driving.", "mi laiko wakona moli tanute tulaona."],
    ["I want to know why she is angry.", "mi wonuto mona li waia pio ane ka."],
    ["She said that he would help me.", "li pasu juo li putu elupo mi."],
    ["He is the fastest runner in his class.", "li mosi pasuti lano inute li kulasa."],
    ["The movie wasn't as good as I expected.", "mupa moli pasu no pio kute tanute sina ta mi pasu anino ta."],
    ["It's my turn to wash the dishes.", "mi sati naui waso mene pula."],
    ["Don't leave the lights on.", "no poko elalona mene laita!"],
    ["He hasn't been himself lately.", "li leseni no pio ilupe."],
    ["Do you have anything cheaper?", "tu oto sema ta li pio moli site ka?"],
    ["Sorry for the late reply.", "mi pio moke, pikosu mi leti pasu anuso."],
    ["Why don't we eat out?", "misu ito atute sokuta!"],
    ["He is good at math but bad at English.", "li pio kute atute masa, patu li pio male atute emula."],
    ["She is watering the flowers.", "li konu kipo jeta tote mene pulaua."],
    ["My grandmother's cooking is delicious.", "mi kilana puta pio telise."],
    ["It began to rain, so we went inside.", "lena pasu sutato paona, sonu misu pasu enato."],
    ["He will be back by ten at the latest.", "li putu letulo pipolu ula pa pulu."],
    ["空は暗いので、家で本を読む。", "pikosu suka pio take, loto pupa atute usa."],
    ["この川は深いので、泳いではいけない。", "pikosu iliu lipa pio time, tu masi no suwimo."],
    ["この服は高いから買わない。", "pikosu iliu kulosa pio ekepe, no puo iliu kulosa."],
    ["I don't know what to give her.", "mi no mo sati kipo wata tote li ka."],
  ];
  rows.forEach(([text, logi]) => {
    const r = translator.translate(text);
    assert.strictEqual(r.logi, logi, text);
    assert.ok(!r.notes.some((n) => /入れられなかった|未対応|辞書にない/.test(n)), text + ': ' + r.notes.join(' / '));
  });
});

test('提案039: 節のつなぎと主語・名詞の述語の時と場所', () => {
  const rows = [
    ["彼女が結婚すると聞いて、驚いた。", "pikosu pasu oo li malo, pasu pio sulupe."],
    ["彼は誰かが自分の部屋に入ったことに気づいた。", "li pasu noto somena pasu enato selu luma."],
    ["私たちは、道が狭いので、ゆっくり歩いた。", "pikosu loka pio naloe, misu suloi pasu wako."],
    ["彼は昨日静かだった。", "li pasu pio kue jesutea."],
    ["三年前、彼は学生だった。", "li pasu pio sutua te ila pipolu."],
    ["彼は東京で医者だ。", "li pio toka atute Tokio."],
    ["彼は十年間先生だった。", "li pasu pio titusa pa pulu ila."],
    ["この寺は五百年前に建てられた。", "somena pasu puimo iliu temeta pe kupulu ila pipolu."],
    ["静かなとき、勉強する。", "wenute pio kue, sutuko."],
    ["道が分からないときは、警官に聞いてください。", "pilisu, wenute no weko loka, asuko tote kopa!"],
    ["あなたが知りたいことは何ですか。", "sina ta tu wonuto mona ta pio wata ka?"],
    ["この町で一番おいしいパン屋はどこですか。", "iliu tona mosi telise pakela pio wela ka?"],
    ["先生は私たちに、もっと本を読みなさいと言った。", "titusa pasu juo misu sati moli loto pupa."],
    ["私は父に似ていると言われる。", "ewa juo mi pio sime tote pama."],
    ["私は父に車を洗わされた。", "pama pasu koso mi tote wasona kala."],
    ["彼は父が医者だ。", "li pama pio toka."],
    ["トムはメアリーが先生でも、寝た。", "oluto Meali pio titusa, Tomu pasu neo."],
    ["トムはメアリーが来るたびに、泣いた。", "wenute Meali komo, Tomu aloi pasu kulaio."],
    ["息子が熱を出したため、仕事を休んだ。", "pikosu sona pasu alo ika, pasu no iko tote soja."],
    ["もし道が混んでいなければ、十時に着くだろう。", "ipu loka no pio kuloke, putu alimo atute ula pa pulu."],
    ["彼女が着ているドレスはとてもきれいだ。", "tulesa ta li kio ta peli pio piete."],
    ["彼は怒っているのではなく、悲しいのだ。", "li no pio ane, patu li pio sae."],
    ["私が部屋に入ると、みんなが話すのをやめた。", "wenute mi enato luma, ewa pasu alujo tokona."],
    ["彼はしばしば話した。", "li opi pasu toko."],
    ["彼は子供のとき本を読んだ。", "wenute li pasu pio silupa, li pasu loto pupa."],
    ["He became a doctor three years ago.", "li pasu pekomo toka te ila pipolu."],
    ["He will come on Sunday.", "li putu komo onute sunuta."],
    ["He works on a rainy day.", "li woko onute lena teia."],
    ["He had to work.", "li masi pasu woko."],
    ["Because Mary came, Tom had to work.", "pikosu Meali pasu komo, Tomu masi pasu woko."],
    ["Tom slept as long as Mary was reading a book.", "Tomu pasu neo, wailu Meali pasu konu loto pupa."],
    ["By the time Mary came home, Tom was asleep.", "pipolu Meali pasu letulo, Tomu pasu konu neo."],
    ["The book I want to read is here.", "pupa ta mi wonuto lotona ta ili alo."],
    ["This is what I want to buy.", "iliu pio sina ta mi wonuto puona ta."],
    ["Last Sunday, I climbed a mountain with my friend.", "mi pasu kimo mota witute mi pulena sese sunuta."],
    ["He promised to come, but he didn't.", "li pasu pulomiso komona, patu li pasu no komo."],
    ["A king once lived here.", "kina poluli ili pasu lipo."],
    ["He lived here a long time ago.", "li ili poluli pasu lipo."],
    ["My mother gets up at five every morning.", "mi mama oko atute ula pe epule mola."],
    ["She was crying but didn't say why.", "li pasu konu kulaio, patu li pasu no juo lisa."],
  ];
  rows.forEach(([text, logi]) => {
    const r = translator.translate(text);
    assert.strictEqual(r.logi, logi, text);
    assert.ok(!r.notes.some((n) => /入れられなかった|未対応|辞書にない/.test(n)), text + ': ' + r.notes.join(' / '));
  });
});

test('提案039: 受け身・使役・授受の続き', () => {
  const rows = [
    ["メアリーはトムに褒められたくない。", "Meali no wonuto Tomu tote pelesona li."],
    ["先生に褒められたい。", "wonuto titusa tote pelesona mi."],
    ["私は彼に叱られたことがある。", "li pinu sukoto mi."],
    ["トムはメアリーに行かせたい。", "Tomu wonuto kosona Meali tote ikona."],
    ["子供を泣かせてはいけない。", "masi no koso silupa tote kulaiona."],
    ["私は歌を歌わされた。", "somena pasu koso mi tote sinona soma."],
    ["私は部屋を掃除させられた。", "somena pasu koso mi tote kulenona luma."],
    ["この本はまだ読まれていない。", "somena jeti no loto iliu pupa."],
    ["母に手伝ってもらって、宿題を終わらせた。", "mama pasu elupo mi, e pasu pino omua."],
    ["友達に本を貸してもらったことがある。", "pulena pinu lenuto pupa pote mi."],
    ["彼に見てもらうつもりだ。", "pulao li tote siona."],
    ["母が手伝ってくれたら、行く。", "ipu mama elupo, iko."],
    ["友達が来てくれなかった。", "pulena pasu no komo."],
    ["窓を開けてくれませんか。", "tu kani apelo winuta ka?"],
    ["私は知らない人に道を聞かれた。", "mana ta li no mo pasu asuko mi loka."],
    ["今日は昨日ほど暑くない。", "tuteia no pio seme ote tote jesutea."],
    ["前より元気だ。", "pio moli miwe tanute pasa."],
    ["今から行けば、まだ間に合うよ。", "ipu naui iko, alimo wipate telona jeti."],
    ["The book Tom bought is expensive.", "pupa ta Tomu pasu puo ta pio ekepe."],
    ["The house built by my father is big.", "usa ta mi pama pasu puimo ta pio lase."],
    ["I gave the book he bought to my friend.", "mi pasu kipo pupa ta li pasu puo ta tote mi pulena."],
    ["Mary wants to be praised by Tom.", "Meali wonuto Tomu tote pelesona li."],
    ["Tom got scolded by his mother.", "li mama pasu sukoto Tomu."],
    ["I had my brother fix the car.", "mi pasu koso mi pulata tote pikusona kala."],
    ["Tom made Mary work.", "Tomu pasu koso Meali tote wokona."],
    ["The first thing I did was open the window.", "mi pusi pasu apelo winuta."],
    ["The first time I saw him, he was crying.", "wenute mi pasu sio li pusi, li pasu konu kulaio."],
    ["This is better than before.", "iliu pio moli kute tanute pasa."],
    ["He said he would come, but he didn't.", "li pasu juo li putu komo, patu li pasu no komo."],
    ["I was bitten by a dog when I was five.", "tuka pasu piwo mi, wenute mi pasu oto pe ila."],
  ];
  rows.forEach(([text, logi]) => {
    const r = translator.translate(text);
    assert.strictEqual(r.logi, logi, text);
    assert.ok(!r.notes.some((n) => /入れられなかった|未対応|辞書にない/.test(n)), text + ': ' + r.notes.join(' / '));
  });
});

test('提案040: 持ち主のかかる節・入れ子の疑問・比べる文', () => {
  const rows = [
    ["目が青い猫を見た。", "pasu sio kata ta li aia pio pulue."],
    ["屋根が赤い家に住んでいる。", "lipo atute usa ta li luka pio lete."],
    ["髪が長い女の人は有名だ。", "woma ta li upa pio lote pio pamuse."],
    ["父が医者の友達がいる。", "pulena ta li pama pio toka alo."],
    ["友達が多い人がうらやましい。", "elojo mana ta li oto mene pulena."],
    ["人が多い所は苦手だ。", "amo pupaka ta mana pio mene atute ta."],
    ["天気がいい日は散歩する。", "topo waka atute teia ta weta pio kute atute ta."],
    ["雨の日は本を読む。", "loto pupa atute lena teia."],
    ["彼女が来るかどうか、まだ分からない。", "mi jeti no weko li komo ka."],
    ["彼が何を買ったかは秘密だ。", "li pasu puo wata ka pio sekala."],
    ["彼が何を買ったか彼に聞いてみて。", "asuko li pasu puo wata ka tote li!"],
    ["彼は私の倍くらい食べる。", "li ito to taima seme tote mi."],
    ["彼は遅刻することが多い。", "li opi telo."],
    ["私が思ったより高い。", "pio moli ile tanute sina ta mi pasu omo ta."],
    ["彼が結婚しているとは知らなかった。", "pasu no mo li malo."],
    ["トムが好きな本がある。", "pupa ta Tomu laiko ta alo."],
    ["The man whose car is red is my uncle.", "mata ta li kala pio lete pio mi unuka."],
    ["What do you think he read?", "tu omo li pasu loto wata ka?"],
    ["Which book do you think he read?", "tu omo li pasu loto wata pupa ka?"],
    ["Who do you think is right?", "tu omo kua pio kolete ka?"],
    ["What time did he read the book?", "li pasu loto pupa wata ula ka?"],
    ["Which book does he want to read?", "li wonuto lotona wata pupa ka?"],
    ["Who didn't read the book?", "kua pasu no loto pupa ka?"],
    ["Tell me when he will come.", "juo li putu komo atute wena ka tote mi!"],
    ["I don't know how old he is.", "mi no mo li oto wata ila ka."],
    ["I know who he met.", "mi mo li pasu mito kua ka."],
    ["I know how he did it.", "mi mo li aua pasu topo li ka."],
    ["It depends on what he bought.", "li tepepo onute li pasu puo wata ka."],
    ["I want to know whose bag it is.", "mi wonuto mona li pio kua teka ka."],
    ["My room is half as big as yours.", "mi luma pio alema seme lase tote tu sina."],
    ["She looks younger than her age.", "li simo moli jowe tanute li aka."],
    ["I met someone yesterday.", "mi pasu mito somena jesutea."],
    ["She is young but kind.", "li pio jowe, patu li pio kaie."],
  ];
  rows.forEach(([text, logi]) => {
    const r = translator.translate(text);
    assert.strictEqual(r.logi, logi, text);
    assert.ok(!r.notes.some((n) => /入れられなかった|未対応|辞書にない/.test(n)), text + ': ' + r.notes.join(' / '));
  });
});

test('提案041: 敬語と、だけ・さえ', () => {
  const rows = [
    ["部長はもうお帰りになりましたか。", "pusa oleti pasu letulo ka?"],
    ["先生がお書きになった本を読みました。", "pasu loto pupa ta titusa pasu kako ta."],
    ["お荷物をお持ちしましょうか。", "mi sati oto lukapa ka?"],
    ["先生はお待ちになっています。", "titusa konu mato."],
    ["ご家族はお元気ですか。", "pamipa pio miwe ka?"],
    ["どうぞお入りください。", "pilisu, enato!"],
    ["先生は本をくださいました。", "titusa pasu kipo pupa."],
    ["あとでこちらからお電話します。", "moli leti pono pulomute ili."],
    ["わざわざ来ていただいて、ありがとうございます。", "mi tanako pote komona tote tu."],
    ["トムだけが来た。", "Tomu onuli pasu komo."],
    ["彼だけが英語を話せる。", "li kani onuli toko emula."],
    ["子供でさえその答えを知っている。", "silupa olusi mo teliu anusa."],
    ["トムはメアリーにばかり会った。", "Tomu onuli pasu mito Meali."],
    ["Only Tom came.", "Tomu onuli pasu komo."],
    ["Even a child can do it.", "silupa kani olusi topo li."],
    ["Nobody but Tom came.", "Tomu onuli pasu komo."],
    ["He even forgot my name.", "li olusi pasu poko mi nema."],
    ["This is better than you think.", "iliu pio moli kute tanute sina ta tu omo ta."],
    ["Where is the nearest bank?", "mosi kulose puka alo atute wela ka?"],
  ];
  rows.forEach(([text, logi]) => {
    const r = translator.translate(text);
    assert.strictEqual(r.logi, logi, text);
    assert.ok(!r.notes.some((n) => /入れられなかった|未対応|辞書にない/.test(n)), text + ': ' + r.notes.join(' / '));
  });
});

test('提案042: 助動詞は並んだ動詞の全部にかかる', () => {
  const rows = [
    ["彼は読んだり書いたりできる。", "li kani loto, e li kani kako."],
    ["京都に行ってお寺を見たい。", "wonuto ikona tote Kioto e siona temeta."],
    ["家に帰って寝なければならない。", "masi letulo tote usa, e masi neo."],
    ["お酒を飲んで車を運転するな。", "no tulao kala aputi likona kikua!"],
    ["食べたり飲んだりしてはいけません。", "tu masi no ito, e tu masi no liko."],
    ["本を読むか、音楽を聞く。", "loto pupa, o oo musa."],
    ["駅まで歩くか、自転車で行くか決めよう。", "misu poso wako tote sutea o iko atute pisika ka!"],
    ["子供が野菜を食べなくなった。", "silupa naui no ito weja."],
    ["お金がなくなった。", "mopa oleti no alo."],
    ["彼女はピアノを弾いたり歌を歌ったりするのが得意だ。", "li pio sukile atute puleona niana e sinona soma."],
    ["風邪をひいて休みたい。", "leso kolata, e wonuto lesunona."],
    ["彼女は泣いたり笑ったりしなかった。", "li pasu no kulaio, e li pasu no lapo."],
    ["台所はどこですか。", "kisena pio wela ka?"],
    ["体育館で走る。", "lano atute jima."],
    ["Tom can read and work.", "Tomu kani loto, e Tomu kani woko."],
    ["I want to eat and sleep.", "mi wonuto itona e neona."],
    ["You should not drink and drive.", "tu sati no liko, e tu sati no tulao."],
    ["I can't read or write.", "mi kani no loto, e mi kani no kako."],
    ["He is reading and writing.", "li konu loto, e li konu kako."],
    ["I went there to swim and relax.", "mi teli pasu iko pote suwimona e lelakona."],
    ["The shirt was washed and dried.", "somena pasu waso sota, e somena pasu tulaio sota."],
    ["I will wash, cook and clean.", "mi putu waso, e mi putu kuko, e mi putu kuleno."],
    ["Do you want to eat or sleep?", "tu wonuto itona o neona ka?"],
    ["He was surprised and laughed.", "li pasu pio sulupe, e li pasu lapo."],
    ["I went home and slept.", "mi pasu letulo, e mi pasu neo."],
    ["After reading, Tom works.", "Tomu woko aputi lotona."],
    ["I don't feel like eating.", "mi no wonuto itona."],
    ["I overslept this morning and couldn't eat breakfast.", "mi pasu ojeso iliu mola, e mi kani pasu no ito putika."],
    ["He left the lights on.", "li pasu no elalo mene laita."],
    ["My girlfriend works at a pub.", "mi luwita woko atute kikua sopa."],
  ];
  rows.forEach(([text, logi]) => {
    const r = translator.translate(text);
    assert.strictEqual(r.logi, logi, text);
    assert.ok(!r.notes.some((n) => /入れられなかった|未対応|辞書にない/.test(n)), text + ': ' + r.notes.join(' / '));
  });
});

test('提案043: 短い返事・時の語・疑問の基本の形', () => {
  const rows = [
    ["In the kitchen.", "inute kisena."],
    ["Tomorrow.", "moloa."],
    ["Me too.", "mi olusi."],
    ["Not yet.", "jeti no."],
    ["Great!", "pio kulipe!"],
    ["Very kind.", "peli pio kaie."],
    ["Tea or coffee?", "tia o kupa ka?"],
    ["Why?", "waia ka?"],
    ["Why not?", "waia no ka?"],
    ["How much?", "aua mene ka?"],
    ["With whom?", "witute kua ka?"],
    ["No, I don't.", "no, mi no topo."],
    ["Yes, a little.", "jesu, sumoli."],
    ["Two years ago.", "to ila pipolu."],
    ["Three.", "te."],
    ["台所で。", "atute kisena."],
    ["七時に。", "atute ula se."],
    ["私も。", "mi olusi."],
    ["机の上に。", "onute tesuka."],
    ["いつから？", "pulomute wena ka?"],
    ["ううん、まだ。", "no, jeti no."],
    ["いいえ、結構です。", "no, mi tanako tu."],
    ["たぶん駅で。", "puloki atute sutea."],
    ["どこから来ましたか。", "pasu komo pulomute wela ka?"],
    ["どこまで行きますか。", "iko tote wela ka?"],
    ["明日まで待つ。", "mato utilu moloa."],
    ["彼は朝から働く。", "li woko pulomute mola."],
    ["昼まで寝た。", "pasu neo utilu nuna."],
    ["六時ごろ起きる。", "oko atute luwi ula so."],
    ["十時すぎに寝た。", "pasu neo aputi ula pa pulu."],
    ["三時前に来た。", "pasu komo pipolu ula te."],
    ["前に会った。", "poluli pasu mito."],
    ["あとでやって。", "moli leti topo!"],
    ["二十分で終わる。", "pino inute to pulu minuta."],
    ["高くない店に行きたい。", "wonuto ikona tote sopa ta li no pio ile."],
    ["静かではない部屋。", "luma ta li no pio kue."],
    ["安いのがいい。", "site sina pio kute."],
    ["子供のころから知っている。", "mo pulomute silupa taima."],
    ["駅はどのくらい遠いですか。", "sutea pio aua jale ka?"],
    ["いくらかかりますか。", "aua mene mopa pio nese ka?"],
    ["何日休みましたか。", "pasu lesuno aua mene teia ka?"],
    ["何語を話しますか。", "toko wata lanua ka?"],
    ["How come you are late?", "tu waia pio jame ka?"],
    ["What else did he say?", "li pasu juo wata otese sina ka?"],
    ["I don't know whether to go.", "mi no mo mi sati iko ka."],
    ["I need to know who did it.", "mi nijo mona kua pasu topo li ka."],
    ["How much water do you drink a day?", "tu liko aua mene jeta epule teia ka?"],
    ["I work from nine to five.", "mi woko pulomute ula ja utilu ula pe."],
    ["I will finish by morning.", "mi putu pino pipolu mola."],
    ["I get up around six.", "mi oko atute luwi ula so."],
    ["I met him before.", "mi poluli pasu mito li."],
    ["I walked quietly so that I wouldn't wake the baby.", "mi sili pasu wako, kasolu mi no wapo pepa."],
    ["He runs much faster than me.", "li suti lano moli pasuti tanute mi."],
    ["What are you going to order?", "tu putu olo wata ka?"],
    ["I forgot to lock the door.", "mi pasu poko losona tola."],
    ["この荷物を預かってもらえますか。", "pilisu, tu kani oto iliu lukapa ka?"],
    ["電車が遅れたせいで、会議に間に合わなかった。", "pikosu tulena pio jame, pasu no alimo tote kopuka."],
    ["明日、暇？", "moloa pio lasula ka?"],
  ];
  rows.forEach(([text, logi]) => {
    const r = translator.translate(text);
    assert.strictEqual(r.logi, logi, text);
    assert.ok(!r.notes.some((n) => /入れられなかった|未対応|辞書にない/.test(n)), text + ': ' + r.notes.join(' / '));
  });
});

test('提案044: 命令・番号と順番・会話の決まった形', () => {
  const rows = [
    ["Drink water.", "liko jeta!"],
    ["Drink lots of water.", "liko mene jeta!"],
    ["Change trains at the next station.", "taso mene tulena atute nete sutea!"],
    ["Work hard.", "aluki woko!"],
    ["Dance with me.", "tanuso witute mi!"],
    ["Sleep is important.", "neona pio ime."],
    ["Open page 20.", "apelo laka semuna to pulu!"],
    ["I live in room 12.", "mi lipo inute luma semuna pa pulu to."],
    ["We took bus number five.", "misu pasu teko puwa semuna pe."],
    ["The test is next week.", "tesa pio nete wika."],
    ["Too many people came.", "tui mene mana pasu komo."],
    ["Sure, I'd love to.", "mi opupi wonuto teliu."],
    ["What time shall we meet?", "misu sati mito wata ula ka?"],
    ["I got there around noon.", "mi teli pasu alimo atute luwi ula pa pulu to."],
    ["How many do you want?", "tu wonuto aua mene sina ka?"],
    ["What time are you open until?", "tu pio apele utilu wata ula ka?"],
    ["It's a bit too big.", "li suleki tui pio lase."],
    ["I'm almost done.", "mi elumi pinu pino."],
    ["They're so cute.", "lisu peli pio kupe."],
    ["No, go ahead.", "no, pilisu."],
    ["Anything is fine.", "aja pio oke."],
    ["Sorry to keep you waiting.", "moke, mi pasu koso tu tote matona."],
    ["二十ページを開いてください。", "pilisu, apelo laka semuna to pulu!"],
    ["本を二十ページ読んだ。", "pasu loto pupa to pulu laka."],
    ["三番のバスに乗る。", "laio puwa semuna te."],
    ["答えは三番だ。", "anusa pio semuna te."],
    ["カフェに行かない？", "misu iko tote kupa sopa!"],
    ["少し遅れるかも。", "mei sumoli telo."],
    ["そろそろ帰らないと。", "masi naui letulo."],
    ["私も今来たところ。", "mi onuli naui olusi pasu komo."],
    ["私はコーヒーだけでいい。", "mi onuli wonuto kupa."],
    ["何でもいいよ。", "aja pio kute."],
    ["袋はいりません。", "saja no pio nese."],
    ["会議は何時から？", "kopuka sutato atute wata ula ka?"],
    ["二時からだよ。", "pulomute ula to."],
    ["資料はできてる？", "tokema pio lipe ka?"],
    ["もうすぐ終わる。", "suni pino."],
    ["少し足を痛めただけ。", "onuli sumoli pasu ato teta."],
    ["どちらからいらっしゃいましたか。", "pasu komo pulomute wela ka?"],
    ["ここは初めてですか。", "pusi pasu komo tote ili ka?"],
    ["助かった、ありがとう。", "somena pasu elupo. mi tanako tu."],
    ["この漢字、何て読むの？", "aua loto iliu kanesa ka?"],
    ["先に帰ってていいよ。", "tu kani pusi letulo."],
    ["掃除当番は誰？", "kulenona jewuna kua ka?"],
    ["テレビがつかない。", "tipia no mujo."],
    ["お大事に。", "pilisu, ewi pekomo kute!"],
    ["冬は寒いから嫌いだ。", "pikosu pio kole, amo winapa."],
    ["私は将来、医者になりたい。", "mi wonuto pekomona toka inute tata."],
  ];
  rows.forEach(([text, logi]) => {
    const r = translator.translate(text);
    assert.strictEqual(r.logi, logi, text);
    assert.ok(!r.notes.some((n) => /入れられなかった|未対応|辞書にない/.test(n)), text + ': ' + r.notes.join(' / '));
  });
});

test('提案045: 事実を言う文・比べる文・並んだ動詞の主語', () => {
  const rows = [
    ["It is strange that he came.", "li pio sutape ta li pasu komo ta."],
    ["Is it true that you're moving?", "li pio tulue ta tu konu mujo ta ka?"],
    ["I heard you had an accident.", "mi pasu oo tu pasu oto akika."],
    ["I hear the train will stop.", "mi oo tulena putu sutopo."],
    ["Being honest is important.", "piona one pio ime."],
    ["He is known for being kind and honest.", "somena mo li pote piona kaie e one."],
    ["I like being alone.", "mi laiko piona aloni."],
    ["The house is bigger than it looks.", "usa pio moli lase tanute li ajiwa."],
    ["He is not as rich as he looks.", "li no pio seme lise tote li ajiwa."],
    ["I want a bigger house than this.", "mi wonuto usa ta li pio moli lase tanute iliu."],
    ["How much taller is he than you?", "li pio aua moli wawe tanute tu ka?"],
    ["She is much better at math than her brother.", "li suti pio moli kute tanute li pulata atute masa."],
    ["I'd rather stay home than go out.", "mi laiko suteona atute usa moli tanute tepatona."],
    ["He drove faster than usual.", "li pasu tulao moli pasuti tanute nome taima."],
    ["He let the children play outside and eat ice cream.", "li pasu koso mene silupa tote puleona atute utuwa, e li pasu koso mene silupa tote itona aisa kuwisa."],
    ["I saw him run and fall.", "mi pasu sio li lano, e mi pasu sio li pao."],
    ["She helped her mother cook dinner and set the table.", "li pasu elupo li mama tote kukona tinepa, e li pasu elupo li mama tote putepona tepa."],
    ["He was scolded and got angry.", "somena pasu sukoto li, e li pasu pekomo ane."],
    ["He wanted to be loved and respected.", "li pasu wonuto somena tote lopona li, e li pasu wonuto somena tote lemupona li."],
    ["He neither smokes nor drinks.", "li no sumoko, e li no liko."],
    ["He paid and left.", "li pasu pako, e li pasu tepato."],
    ["We were told to wait outside.", "somena pasu juo misu sati mato atute utuwa."],
    ["彼が結婚したのは本当ですか。", "li pio tulue ta li pasu malo ta ka?"],
    ["彼が親切なのは本当だ。", "li pio tulue ta li pio kaie ta."],
    ["彼が言ったことは本当だ。", "sina ta li pasu juo ta pio tulue."],
    ["正直であることは大切だ。", "piona one pio palese."],
    ["それは良いことだ。", "li pio kute sina."],
    ["大きいのは高い。", "lase sina pio ile."],
    ["あの家より大きい家を買った。", "pasu puo usa ta li pio moli lase tanute teliu usa."],
    ["この家は見た目より大きい。", "iliu usa pio moli lase tanute ajiwa."],
    ["彼は子供を笑わせて帰った。", "li pasu koso silupa tote lapona, e li pasu letulo."],
    ["皿を洗わせた。", "pasu koso somena tote wasona pula."],
    ["彼は褒められた。", "somena pasu peleso li."],
    ["彼は助けられた。", "somena pasu elupo li."],
    ["彼はほめられて喜んだ。", "somena pasu peleso li, e li pasu lemao."],
    ["彼に話しかけられなかった。", "kani pasu no toko tote li."],
    ["彼は「早く来て手伝ってほしい」と言った。", "li pasu juo ewi wonuto tu tote komona e elupona."],
    ["子供たちが公園で遊んで笑っているのを見た。", "pasu sio mene silupa puleo atute paka e mene silupa konu lapo."],
    ["彼は私のいとこだ。", "li pio mi kusina."],
    ["みんなが辛い物を好きなわけではない。", "no ewa laiko supipe sina."],
  ];
  rows.forEach(([text, logi]) => {
    const r = translator.translate(text);
    assert.strictEqual(r.logi, logi, text);
    assert.ok(!r.notes.some((n) => /入れられなかった|未対応|辞書にない/.test(n)), text + ': ' + r.notes.join(' / '));
  });
});

test('提案046: 使わせてくれる・節を目的語にする動詞・数の比べ方', () => {
  const rows = [
    ["父は昨日車を使わせてくれた。", "pama pasu koso mi tote jusona kala jesutea."],
    ["父は日曜日に車を使わせてくれる。", "pama koso mi tote jusona kala onute sunuta."],
    ["私は父に早く帰らせてもらった。", "pama ewi pasu koso mi tote letulona."],
    ["車を使わせてもらえますか。", "pilisu, koso mi tote jusona kala!"],
    ["車を使わせてくれてありがとう。", "mi tanako tu pote kosona mi tote jusona kala."],
    ["終わらせてください。", "pilisu, pino!"],
    ["私たちを行かせてください。", "pilisu, koso misu tote ikona!"],
    ["私は妹が歌うのを止めた。", "mi pasu alujo sula sinona."],
    ["Tom has twice as many books as I do.", "Tomu oto to taima seme mene pupa tote mi."],
    ["Nobody has as much experience as she does.", "awa no oto seme mene ekesa tote li."],
    ["Tom has the most books.", "Tomu mosi oto pupa."],
    ["トムは私と同じくらい本を持っている。", "Tomu oto seme mene pupa tote mi."],
    ["トムは私ほど本を読まない。", "Tomu no loto seme mene pupa tote mi."],
    ["トムは私より本が多い。", "Tomu oto moli pupa tanute mi."],
    ["彼は後で来るように言われた。", "somena pasu juo li sati moli leti komo."],
    ["早く起きるのに慣れていない。", "ewi konu no atijo tote okona."],
    ["She speaks English as well as French.", "li toko emula e Pulanusu lanua."],
    ["I'm not used to getting up early.", "mi ewi pinu no atijo tote okona."],
  ];
  rows.forEach(([text, logi]) => {
    const r = translator.translate(text);
    assert.strictEqual(r.logi, logi, text);
    assert.ok(!r.notes.some((n) => /入れられなかった|未対応|辞書にない/.test(n)), text + ': ' + r.notes.join(' / '));
  });
});

test('提案047: 基本の言い方の抜け（もうない・だろうと思う・〜んじゃない？・so far・the same as など）', () => {
  const rows = [
    ["彼は来るだろうと思う。", "omo li komo.", 'ja'],
    ["明日は雨だろうと思う。", "mi omo pio lena moloa.", 'ja'],
    ["彼女は寝るところだった。", "li suni pasu neo.", 'ja'],
    ["お金はもうない。", "mopa oleti no alo.", 'ja'],
    ["時間がほとんどない。", "taima elumi no alo.", 'ja'],
    ["年は関係ない。", "ila no oto leleja.", 'ja'],
    ["彼を訪ねたことは一度もない。", "nepi pinu wiso li.", 'ja'],
    ["トムが嫌いだと言った。", "pasu juo Tomu amo.", 'ja'],
    ["天気がよかったら行きます。", "ipu weta pio kute, iko.", 'ja'],
    ["準備ができたら行こう。", "wenute kani pasu putepo, misu iko!", 'ja'],
    ["通りを歩いていたら、財布を見つけた。", "wenute konu wako sutala, pasu paino waleka.", 'ja'],
    ["どうして私たちの方を見てるの？", "waia konu sio misu ka?", 'ja'],
    ["私たちの留守の間、彼は犬の世話をした。", "wailu misu no alo, li pasu kelo tuka.", 'ja'],
    ["それは彼のせいだ。", "li pio li koja.", 'ja'],
    ["彼は自分の失敗を先生のせいにした。", "li pasu pumamo titusa paute selu pela.", 'ja'],
    ["行かなきゃダメだ。", "masi iko.", 'ja'],
    ["トムはどこの出身ですか？", "Tomu pasu komo pulomute wela ka?", 'ja'],
    ["彼はまもなく戻ってくるでしょう。", "li suni putu letulo.", 'ja'],
    ["彼女は実に美しい。", "li peli pio piete.", 'ja'],
    ["その夢は実現した。", "teliu tulima pasu pekomo tulue sina.", 'ja'],
    ["これは大阪行きの電車ですか？", "iliu pio tulena tote Osaka ka?", 'ja'],
    ["彼は最善を尽くした。", "li peli pasu sunupo.", 'ja'],
    ["彼はめったにテレビを見ない。", "li laleti sio tipia.", 'ja'],
    ["ゴリラはめったに木に登らない。", "laleti kimo tolila tote tulia.", 'ja'],
    ["彼はよく学校へ歩いて行きます。", "li opi wako tote sukula.", 'ja'],
    ["みんなそう思うだろう。", "putu omo li ewa.", 'ja'],
    ["彼はこのようにして成功した。", "li pasu mukuto atute iliu meta.", 'ja'],
    ["彼女が来るなんて信じられない。", "kani no pipo li komo.", 'ja'],
    ["おかしいんじゃない？", "omo pio june ka?", 'ja'],
    ["教科書を忘れるんじゃないぞ。", "no poko tekuna!", 'ja'],
    ["君の将来は君次第だ。", "tu poso tu tata.", 'ja'],
    ["それはトムの努力次第だ。", "li lelo tote Tomu ejola.", 'ja'],
    ["彼を傷つけるつもりはなかった。", "pasu no wonuto atona li.", 'ja'],
    ["彼はソファーに横になった。", "li pasu neo onute jopa.", 'ja'],
    ["その子は飼い犬に話し掛けた。", "teliu silupa pasu toko tote tuka.", 'ja'],
    ["彼女は天井を見上げた。", "li pasu sio selina.", 'ja'],
    ["彼は駅で立ち止まった。", "li pasu sutopo atute sutea.", 'ja'],
    ["お兄ちゃんはいますか？", "pulata alo ka?", 'ja'],
    ["目を閉じてごらん。", "kuloso aia!", 'ja'],
    ["私は彼が嘘つきではないかと思った。", "mi pasu omo li pio woawa.", 'ja'],
    ["トムとの間に何があったの？", "wata pasu apo tote Tomu ka?", 'ja'],
    ["友達と付き合うのは楽しい。", "topona tatoja witute pulena pio enuke.", 'ja'],
    ["この方が簡単だ。", "iliu pio moli ise.", 'ja'],
    ["うちには猫が三匹います。", "te kata alo atute mi usa.", 'ja'],
    ["お金は必要ない。", "mopa no pio nese.", 'ja'],
    ["彼女は自分が正しいと言い張る。", "li juo selu pio kolete.", 'ja'],
    ["彼は金持ちでも有能でもない。", "li no pio lise, e li no pio komeke.", 'ja'],
    ["私は彼が止まったのに気づいた。", "mi pasu noto li pasu sutopo.", 'ja'],
    ["私たちは二人とも学生だ。", "pope misu pio sutua.", 'ja'],
    ["彼は病人みたいに見えるね。", "li simo pajima.", 'ja'],
    ["景気はどうなの。", "kona aua pio ka?", 'ja'],
    ["トムに聞いてごらん。", "asuko tote Tomu!", 'ja'],
    ["その後、彼は帰った。", "e li pasu letulo.", 'ja'],
    ["彼は寝坊した。", "li pasu ojeso.", 'ja'],
    ["シャツが破れた。", "sota pasu pekomo tolune.", 'ja'],
    ["その時計は高い。", "teliu wuta pio ekepe.", 'ja'],
    ["その時間は忙しい。", "teliu taima pio wuje.", 'ja'],
    ["彼はよくしゃべる。", "li poni toko.", 'ja'],
    ["お金が無くなった。", "mopa oleti no alo.", 'ja'],
    ["It's over.", "li pinu pino.", 'en'],
    ["Is the meeting over?", "mitina pinu pino ka?", 'en'],
    ["He called for help.", "li pasu tano somena sati elupo.", 'en'],
    ["I tried not to laugh.", "mi pasu ajio lapona.", 'en'],
    ["I tried to stop laughing.", "mi pasu tolo sutopona lapona.", 'en'],
    ["I overslept this morning.", "mi pasu ojeso iliu mola.", 'en'],
    ["You're not that old.", "tu peli no pio ole.", 'en'],
    ["I can't walk any longer.", "mi kani naui no wako.", 'en'],
    ["I bought the one you like.", "mi pasu puo sina ta tu laiko ta.", 'en'],
    ["The store closes at 7 p.m.", "sopa kuloso atute ula se inute ipa.", 'en'],
    ["School begins at 8:10 a.m.", "sukula sutato atute ula wa minuta pa pulu inute mola.", 'en'],
    ["\"I don't know,\" said Tom.", "Tomu pasu juo, mi no mo.", 'en'],
    ["It slipped my mind.", "mi pasu poko li.", 'en'],
    ["This medicine will do you good.", "iliu metisa putu elupo tu.", 'en'],
    ["I found the problem was easy.", "mi pasu paino pulopa pasu pio ise.", 'en'],
    ["She looked up at the sky.", "li pasu sio suka.", 'en'],
    ["I looked up the word in the dictionary.", "mi pasu satuso wota inute tikupa.", 'en'],
    ["He was the first to arrive.", "li pusi pasu alimo.", 'en'],
    ["I will answer you within three days.", "mi putu anuso tu inute te teia.", 'en'],
    ["He was late due to the rain.", "li pasu pio jame pikosu lena.", 'en'],
    ["He lives like a king.", "li lipo kasolu kina.", 'en'],
    ["We regard him as an important man.", "misu lekuko li kasolu ime mata.", 'en'],
    ["Tom is known as Mary on the Internet.", "somena mo Tomu kasolu Meali onute netuwa.", 'en'],
    ["He has the same camera as I have.", "li oto seme kamela tote mi.", 'en'],
    ["She is as beautiful as her mother is.", "li pio seme piete tote li mama.", 'en'],
    ["I ran as fast as I could.", "mi pasuti pasu lano.", 'en'],
    ["He ran toward the door.", "li pasu lano tote tola.", 'en'],
    ["I didn't see anybody.", "mi pasu no sio awa.", 'en'],
    ["He doesn't care for sweet things.", "li no laiko mene suwike sina.", 'en'],
    ["Would you like a piece of candy?", "tu wonuto some kanapa ka?", 'en'],
    ["She looks as if she had seen a ghost.", "li simo li pasu pinu sio osupa.", 'en'],
    ["You are mistaken.", "tu pio lone.", 'en'],
    ["The war lasted two years.", "woa pasu konupo to ila.", 'en'],
    ["Could you do me a favor?", "tu kani elupo mi ka?", 'en'],
    ["How hot it is today!", "li peli pio ote tuteia.", 'en'],
    ["I'm concerned about Tom.", "mi wuwo Tomu.", 'en'],
    ["My dream came true.", "mi tulima pasu pekomo tulue.", 'en'],
    ["She burst into tears.", "li suteni pasu kulaio.", 'en'],
    ["They caught up with us.", "lisu pasu opono misu.", 'en'],
    ["I'm allergic to cats.", "mi oto alela tote mene kata.", 'en'],
    ["I'm accustomed to the cold.", "mi pinu atijo tote kolata.", 'en'],
    ["The car is stuck in the snow.", "kala kani no mujo inute sunoa.", 'en'],
    ["Swimming is a lot of fun.", "suwama peli pio enuke.", 'en'],
    ["He is out now.", "li naui no alo atute usa.", 'en'],
    ["The hotel is closed throughout the winter.", "somena kuloso ota ose winapa.", 'en'],
    ["Everything is going well so far.", "eja poni konu iko utilu naua.", 'en'],
    ["I read the book you gave me.", "mi loto pupa ta tu pasu kipo ta tote mi.", 'en'],
    ["It's not so far.", "li peli no pio jale.", 'en'],
    ["Please separate fresh milk.", "pilisu, sepalo pukese miluka!", 'en'],
    ["Our country borders on several countries.", "misu kanuta alo pesate sepele kanuta.", 'en'],
    ["Are you for or against the bill?", "tu akulo witute pila ka?", 'en'],
  ];
  for (const [text, want, lang] of rows) {
    const r = translator.translate(text, lang);
    assert.equal(r.logi, want, text);
    assert.deepEqual(r.unknown, [], text);
  }
});

// 訳の正しさの点検 第1回（docs/review/translation_check_v051.md）で見つかった誤りと、同じ形の文（docs/proposals/048）
test('提案048: 意味が逆になる・数が変わる・相手が変わる誤り', () => {
  const rows = [
    ["お金はなかったです。", "mopa pasu no alo.", 'ja'],
    ["私は面白いと思った。", "mi pasu omo pio inime.", 'ja'],
    ["彼はできるだけ長く生きたいと思っている。", "li onuli loti wonuto wuluwona.", 'ja'],
    ["犬1匹と猫6匹を飼っている。", "konu pupito pa tuka e so kata.", 'ja'],
    ["２、３日後に戻ってくるでしょう。", "putu letulo sepele teia aputi.", 'ja'],
    ["誰もがそれを知っている。", "epule mana mo li.", 'ja'],
    ["私以外の誰もがそれを知っています。", "epule mana etete mi mo li.", 'ja'],
    ["私たちはみんな楽しんだ。", "epule misu pasu enuso.", 'ja'],
    ["彼らはみんな学生だ。", "epule lisu pio sutua.", 'ja'],
    ["水をくれませんか。", "pilisu, eno jeta tote mi!", 'ja'],
    ["何で教えてくれないんですか。", "waia no tituso ka?", 'ja'],
    ["行かないことに決めた。", "pasu poso no ikona.", 'ja'],
    ["私は酒を飲まないことにしている。", "mi konu poso no likona kikua.", 'ja'],
    ["行かないと決めた。", "pasu poso no ikona.", 'ja'],
    ["行かないことにしよう。", "misu no iko!", 'ja'],
    ["間違えないようにする。", "ajio misatona.", 'ja'],
    ["彼は笑わないように頑張った。", "li pasu ajio lapona.", 'ja'],
    ["私は食べないのが好きです。", "mi laiko no itona.", 'ja'],
    ["この花は何と呼ばれていますか。", "somena kolo iliu pulaua kasolu wata ka?", 'ja'],
    ["彼は息子をケンと名付けた。", "li pasu kolo sona kasolu Kenu.", 'ja'],
    ["明日は暖かくなるといいな。", "opo pekomona wome moloa.", 'ja'],
    ["彼が合格するといいですね。", "opo li paso.", 'ja'],
    ["ジムはお父さんに似ている。", "Simu pio sime tote pama.", 'ja'],
    ["ジムに行く。", "iko tote jima.", 'ja'],
    ["ビルが見える。", "kani sio nuila.", 'ja'],
    ["What do you call this flower?", "tu kolo iliu pulaua kasolu wata ka?", 'en'],
    ["What is this flower called?", "somena kolo iliu pulaua kasolu wata ka?", 'en'],
    ["We named our dog Pochi.", "misu pasu kolo misu tuka kasolu Posi.", 'en'],
    ["He is called Tom.", "somena kolo li kasolu Tomu.", 'en'],
    ["Did you call him yesterday?", "tu pasu pono li jesutea ka?", 'en'],
    ["I called him Monday.", "mi pasu pono li onute moputa.", 'en'],
    ["She called her mother.", "li pasu pono li mama.", 'en'],
    ["Don't leave the lights on.", "no poko elalona mene laita!", 'en'],
    ["He left home.", "li pasu lepo usa.", 'en'],
    ["I left the window open.", "mi pasu koso winuta apele.", 'en'],
    ["I left my umbrella on the train.", "mi pasu puto mi umuta inute tulena.", 'en'],
    ["I'll leave it up to you.", "mi putu eneno li tote tu.", 'en'],
    ["Try not to be late.", "ajio piona jame!", 'en'],
    ["Why don't you ask him for help?", "tu sati tano li sati elupo.", 'en'],
    ["Why don't you eat the apple?", "tu waia no ito apa ka?", 'en'],
    ["He will be back in a couple of days.", "li putu letulo inute sepele teia.", 'en'],
    ["They have as many books as them.", "lisu oto seme mene pupa tote lisu.", 'en'],
    ["He has twice as many books as her.", "li oto to taima seme mene pupa tote li.", 'en'],
    ["彼は顔が広い。", "li mo mene mana.", 'ja'],
    ["彼女は口が堅い。", "li poto sekala.", 'ja'],
    ["この仕事は骨が折れる。", "iliu soja peli pio awope.", 'ja'],
    ["ちょっといいですか。", "mi kani sumoli toko ka?", 'ja'],
    ["彼は妻に先立たれた。", "li waipa pasu taio.", 'ja'],
    ["What are you up to?", "tu konu topo wata ka?", 'en'],
    ["It is a piece of cake.", "li peli pio ise.", 'en'],
    ["Hold your horses.", "pilisu, mato!", 'en'],
    ["I am off the clock.", "mi konu no woko.", 'en'],
    ["She kept an eye on my bag.", "li pasu sio mi teka.", 'en'],
    ["It is raining cats and dogs.", "lena aluki konu pao.", 'en'],
    ["お金はないです。", "mopa no alo.", 'ja'],
    ["時間がないです。", "taima no alo.", 'ja'],
    ["お電話いただけますか。", "pilisu, tu kani pono ka?", 'ja'],
    ["教えていただけますか。", "pilisu, tu kani tituso ka?", 'ja'],
    ["私は難しいと思う。", "mi omo pio tipike.", 'ja'],
    ["私は彼は正しいと思う。", "mi omo li pio kolete.", 'ja'],
    ["影響はないと私は思う。", "mi omo ijipa no alo.", 'ja'],
    ["彼は来ないと私は思う。", "mi omo li no komo.", 'ja'],
    ["車2台とバイク1台を買った。", "pasu puo to kala e pa jotola.", 'ja'],
    ["りんごを三個と卵を二個買った。", "pasu puo te apa e to eka.", 'ja'],
    ["あなたはどのようにしてその問題を解いたのですか。", "tu aua pasu soluko teliu pulopa ka?", 'ja'],
    ["どうやって来ましたか。", "aua pasu komo ka?", 'ja'],
    ["誰にでもそれは出来る。", "li kani topo awa.", 'ja'],
    ["誰とでも話す。", "toko witute epule mana.", 'ja'],
    ["お茶でも飲みますか。", "liko tia ka?", 'ja'],
    ["映画でも見よう。", "misu sio mupa!", 'ja'],
    ["早く良くなるといいですね。", "ewi opo pekomona kute.", 'ja'],
    ["明日晴れるといいな。", "opo pilitona moloa.", 'ja'],
    ["この箱はあまりにも重くて私一人では持ち上げられません。", "pikosu iliu peka tui pio ipe, mi kani aloni no lipuwo iliu peka.", 'ja'],
    ["私はその３人の誰も知らない。", "mi enuti no mo teliu te mana.", 'ja'],
    ["彼らの誰も来なかった。", "lisu awa pasu no komo.", 'ja'],
    ["彼の住所を知っていれば手紙を書くのに。", "ipu wutu mo li atama, wutu kako sita.", 'ja'],
    ["お金を持っていれば買う。", "ipu oto mopa, puo.", 'ja'],
    ["ビルは１日おきに釣りに行く。", "Pilu iko tote nisina pa taima epule to teia.", 'ja'],
    ["高いからといって良いわけではない。", "pio ile, patu no pio kute.", 'ja'],
    ["彼は会議で自分の考えをわかってもらうのに苦労した。", "li pasu sunupo pote esupona selu aita atute kopuka.", 'ja'],
    ["今は少し休まないと。", "masi naui sumoli lesuno.", 'ja'],
    ["もう行かないと。", "masi naui iko.", 'ja'],
    ["その石は重すぎて私には持ち上げられない。", "pikosu teliu sutona tui pio ipe, mi kani no lipuwo teliu sutona.", 'ja'],
    ["ビルは先生だ。", "Pilu pio titusa.", 'ja'],
    ["ビルに会った。", "pasu mito Pilu.", 'ja'],
    ["高いビルが見える。", "kani sio ile nuila.", 'ja'],
    ["Please call me Tom.", "pilisu, kolo mi kasolu Tomu!", 'en'],
    ["They call him Bill.", "lisu kolo li kasolu Pilu.", 'en'],
    ["I left my key at home.", "mi pasu puto mi kia atute usa.", 'en'],
    ["Leave it to me.", "eneno li tote mi!", 'en'],
    ["She left her bag on the bus.", "li pasu puto li teka inute puwa.", 'en'],
    ["Tom will bring his son this year.", "Tomu putu pulino li sona iliu ila.", 'en'],
    ["I will bring my book tomorrow.", "mi putu pulino mi pupa moloa.", 'en'],
    ["No problem at all.", "li pio oke.", 'en'],
    ["No way.", "apesi no pio.", 'en'],
    ["Have you got a pen?", "tu oto pena ka?", 'en'],
    ["Has he got a car?", "li oto kala ka?", 'en'],
    ["She has as many books as he.", "li oto seme mene pupa tote li.", 'en'],
    ["I stayed for a couple of days.", "mi pasu suteo sepele teia.", 'en'],
    ["I ate a couple of apples.", "mi pasu ito sepele apa.", 'en'],
    ["Call me tomorrow.", "pono mi moloa!", 'en'],
    ["Why don't you come with us?", "tu sati komo witute misu.", 'en'],
    ["What is he up to?", "li konu topo wata ka?", 'en'],
    ["It works with me.", "teliu pio oke.", 'en'],
    ["He called him an idiot.", "li pasu kolo li kasolu wula.", 'en'],
    ["彼が悪いというわけではない。", "li no pio male.", 'ja'],
    ["嫌いというわけじゃない。", "no amo.", 'ja'],
    ["誰もが行くというわけではない。", "no epule mana iko.", 'ja'],
    ["お金があるというわけではありません。", "mopa no alo.", 'ja'],
    ["彼は学生というわけではない。", "li no pio sutua.", 'ja'],
    ["行きたくないわけではない。", "li no pio tulue ta no wonuto ikona ta.", 'ja'],
    ["彼を知らないというわけではない。", "li no pio tulue ta no mo li ta.", 'ja'],
    ["知らないわけがない。", "li no pio tulue ta no mo ta.", 'ja'],
    ["そういうわけではない。", "no pio tulue.", 'ja'],
    ["彼が来ないとは限らない。", "li no pio sule ta li no komo ta.", 'ja'],
    ["行かないわけにはいかない。", "masi iko.", 'ja'],
    ["いつも忙しいというわけではない。", "no aloi pio wuje.", 'ja'],
    ["彼が来るわけがない。", "li kani no komo.", 'ja'],
    ["彼は学生なわけではない。", "li no pio sutua.", 'ja'],
    ["高いからといって良いというわけではない。", "pio ile, patu no pio kute.", 'ja'],
    ["お金持ちが必ずしも幸せというわけではない。", "lise mana no suli pio ape.", 'ja'],
    ["好きなわけではない。", "no pio suke.", 'ja'],
    ["あなたが嫌いなわけではない。", "no amo tu.", 'ja'],
    ["忙しくなかったわけではない。", "li no pio tulue ta pasu no pio wuje ta.", 'ja'],
    ["嫌いではない。", "no amo.", 'ja'],
    ["嫌いなの？", "amo ka?", 'ja'],
    ["静かなわけではない。", "no pio kue.", 'ja'],
    ["あなたは彼が正しいと思うか。", "tu omo li pio kolete ka?", 'ja'],
    ["この本は母が書いたと思う。", "omo mama pasu kako iliu pupa.", 'ja'],
    ["私って太ってると思う？", "tu omo mi pio pake ka?", 'ja'],
    ["They call him my friend.", "lisu kolo li kasolu mi pulena.", 'en'],
    ["Call me your friend.", "kolo mi kasolu tu pulena!", 'en'],
  ];
  for (const [text, want, lang] of rows) {
    const r = translator.translate(text, lang);
    assert.equal(r.logi, want, text);
    assert.deepEqual(r.unknown, [], text);
  }
});

test('提案048: 慣用句は注意に書き、消えた否定と数は知らせる', () => {
  const has = (t, re, lang) => translator.translate(t, lang).notes.some((n) => re.test(n));
  assert.ok(has('彼は顔が広い。', /^慣用句「顔が広い」/, 'ja'));
  assert.ok(has('It is a piece of cake.', /^慣用句/, 'en'));
  assert.ok(has('He is pulling my leg.', /慣用句かもしれません/, 'en'));
  assert.ok(has('彼は彼女に一人にしないでくれと頼んだ。', /元の文の否定/, 'ja'));
  // 正しい訳には出さない
  for (const [t, l] of [['友達より大切なものはない。', 'ja'], ['私は学校へ行かなければならない。', 'ja'], ['車2台とバイク1台を買った。', 'ja'], ['You can swim, can\'t you?', 'en'], ['I have two dogs and three cats.', 'en']]) assert.ok(!has(t, /元の文の/, l), t);
});

test('提案049: 引用の中の命令・禁止・許可と、必要はない', () => {
  const rows = [
    ["彼女は私にうそをついてはいけないと言った。", "li pasu juo mi masi no juo lija.", 'ja'],
    ["先生は走ってはいけないと言った。", "titusa pasu juo masi no lano.", 'ja'],
    ["母は私に夜出かけてはいけないと言った。", "mama pasu juo mi masi no tepato inute naita.", 'ja'],
    ["ここで泳いではいけないと書いてある。", "somena pinu kako masi ili no suwimo.", 'ja'],
    ["先生は私たちに走ってはならないと言いました。", "titusa pasu juo misu masi no lano.", 'ja'],
    ["彼は食べてはだめだと言った。", "li pasu juo masi no ito.", 'ja'],
    ["医者は彼に酒を飲んではいけないと言った。", "toka pasu juo li masi no liko kikua.", 'ja'],
    ["忘れてはいけないと思う。", "omo masi no poko.", 'ja'],
    ["彼は行ってもいいと言った。", "li pasu juo kani iko.", 'ja'],
    ["母は私に行ってもいいと言った。", "mama pasu juo mi kani iko.", 'ja'],
    ["先生は帰ってもいいと言った。", "titusa pasu juo kani letulo.", 'ja'],
    ["母は行ってもよいと言った。", "mama pasu juo kani iko.", 'ja'],
    ["彼は私に来なくてもいいと言った。", "li pasu juo mi no nijo komona.", 'ja'],
    ["私は走ってはいけないと言われた。", "ewa pasu juo mi masi no lano.", 'ja'],
    ["先生に走ってはいけないと言われた。", "titusa pasu juo masi no lano.", 'ja'],
    ["私は彼が来てもいいと思う。", "mi omo li kani komo.", 'ja'],
    ["彼に話してはいけないと思う。", "omo masi no toko tote li.", 'ja'],
    ["先生は何を食べてもいいと言いましたか。", "titusa pasu juo kani ito wata ka?", 'ja'],
    ["私は母に早く寝なさいと言われた。", "mama pasu juo mi sati ewi neo.", 'ja'],
    ["トムに来るなと言われた。", "Tomu pasu juo sati no komo.", 'ja'],
    ["学校に行ってはいけないと言われた。", "somena pasu juo masi no iko tote sukula.", 'ja'],
    ["彼女は私に行かないでと言った。", "li pasu juo mi sati no iko.", 'ja'],
    ["母は私に泣かないでって言った。", "mama pasu juo mi sati no kulaio.", 'ja'],
    ["彼女は彼に行かないでって頼んだんだ。", "li pasu tano li sati no iko.", 'ja'],
    ["彼女は私に来てと言った。", "li pasu juo mi sati komo.", 'ja'],
    ["彼は私に手伝ってくれと頼んだ。", "li pasu tano mi sati elupo.", 'ja'],
    ["彼女は私に待ってくださいと言った。", "li pasu juo mi sati mato.", 'ja'],
    ["私は彼に話さないでほしいと言った。", "mi pasu juo li sati no toko.", 'ja'],
    ["警官は私たちに止まれと言った。", "kopa pasu juo misu sati sutopo.", 'ja'],
    ["母は学校に行くように言った。", "mama pasu juo sati iko tote sukula.", 'ja'],
    ["彼は食べて寝たと言った。", "li pasu ito, e li pasu juo pasu neo.", 'ja'],
    ["母は私に勉強しろと言った。", "mama pasu juo mi sati sutuko.", 'ja'],
    ["彼は私に来いと言った。", "li pasu juo mi sati komo.", 'ja'],
    ["警官は止まれと言った。", "kopa pasu juo sati sutopo.", 'ja'],
    ["先生は座れと言った。", "titusa pasu juo sati sito.", 'ja'],
    ["父は私に本を読めと言った。", "pama pasu juo mi sati loto pupa.", 'ja'],
    ["彼は私に早くしろと言った。", "li pasu juo mi sati ulo.", 'ja'],
    ["勉強しろ。", "sutuko!", 'ja'],
    ["早く来い！", "ewi komo!", 'ja'],
    ["母は野菜を食べろと言った。", "mama pasu juo sati ito weja.", 'ja'],
    ["これを見ろと彼は言った。", "li pasu juo sati sio iliu.", 'ja'],
    ["彼は私に「急げ」と言った。", "li pasu juo mi sati ulo.", 'ja'],
    ["そこに座れと言われた。", "somena pasu juo sati sito atute teli.", 'ja'],
    ["手を挙げろと命じた。", "pasu olo sati leto ena.", 'ja'],
    ["彼はやめろと言った。", "li pasu juo sati alujo.", 'ja'],
    ["彼は酒はすごいと言った。", "li pasu juo kikua pio kulipe.", 'ja'],
    ["彼は食べてと言った。", "li pasu juo sati ito.", 'ja'],
    ["医者は私にもっと寝ろと言った。", "toka pasu juo mi sati moli neo.", 'ja'],
    ["彼はそれは嘘だと言った。", "li pasu juo li pio lija.", 'ja'],
    ["そこに座れと言われた。", "somena pasu juo sati sito atute teli.", 'ja'],
    ["雨が降ると彼は言った。", "li pasu juo lena pao.", 'ja'],
    ["それは嘘だと彼女は言った。", "li pasu juo li pio lija.", 'ja'],
    ["トムは来ないと彼女は私に言った。", "li pasu juo Tomu no komo tote mi.", 'ja'],
    ["手伝うとトムは私に約束した。", "Tomu pasu pulomiso selu elupo tote mi.", 'ja'],
    ["説明する必要はない。", "no nijo esupona.", 'ja'],
    ["説明する必要はなかった。", "pasu no nijo esupona.", 'ja'],
    ["食べなくてもよかった。", "pasu no nijo itona.", 'ja'],
    ["君は謝る必要がない。", "tu no nijo apomona.", 'ja'],
    ["He didn't have to go.", "li pasu no nijo ikona.", 'en'],
    ["You don't need to go.", "tu no nijo ikona.", 'en'],
    ["There is no need to hurry.", "tu no nijo ulona.", 'en'],
    ["There's no need for you to worry.", "tu no nijo wuwona.", 'en'],
    ["You don't have to go.", "tu no nijo ikona.", 'en'],
  ];
  for (const [text, want, lang] of rows) {
    const r = translator.translate(text, lang);
    assert.equal(r.logi, want, text);
    assert.deepEqual(r.unknown, [], text);
  }
});

test('提案050: 大きな数・小数・名詞のない数・計算', () => {
  const rows = [
    ["日本の人口は1億2千万人だ。", "Sapanu popuna pio pa kupulu to pulu mimia mana.", 'ja'],
    ["300万円かかった。", "pasu kosuto te mimia jena.", 'ja'],
    ["彼は100万ドルを持っている。", "li oto pa mimia tokapa.", 'ja'],
    ["一億円欲しい。", "wonuto pa kupulu mimia jena.", 'ja'],
    ["この町には3万5千人が住んでいる。", "te pulu pe mipulu mana lipo atute iliu tona.", 'ja'],
    ["国の予算は110兆円だ。", "kanuta lutaka pio pa kupulu pa pulu mimia mimia jena.", 'ja'],
    ["川の幅は3.5メートルだ。", "lipa wipa pio te pina pe metela.", 'ja'],
    ["彼は2.5キロ走った。", "li pasu lano to pina pe kipoma.", 'ja'],
    ["熱が38.5度ある。", "ika alo te pulu wa pina pe tekila.", 'ja'],
    ["気温は30度だ。", "temupa pio te pulu tekila.", 'ja'],
    ["気温が1.2度上がった。", "temupa pasu limo pa pina to tekila.", 'ja'],
    ["何百人もの人が来た。", "mene mana pasu komo.", 'ja'],
    ["数百万人が死んだ。", "mene mana pasu taio.", 'ja'],
    ["本を何百冊も読んだ。", "pasu loto mene pupa.", 'ja'],
    ["太陽は約1億5千万キロ離れている。", "sana konu tutulo luwi pa kupulu pe pulu mimia kipoma.", 'ja'],
    ["彼は五万円払った。", "li pasu pako pe pulu mipulu jena.", 'ja'],
    ["修理に3万円かかった。", "pasu kosuto te pulu mipulu jena tote pikusona.", 'ja'],
    ["答えは5だ。", "anusa pio pe.", 'ja'],
    ["私の番号は7です。", "mi numa pio se.", 'ja'],
    ["7が好きだ。", "se pio suke.", 'ja'],
    ["答えが5だと思う。", "omo anusa pio pe.", 'ja'],
    ["昨日3冊読んだ。", "pasu loto te jesutea.", 'ja'],
    ["箱に3つ入れた。", "pasu inaso te tote peka.", 'ja'],
    ["リンゴは3つ買った。", "pasu puo te apa.", 'ja'],
    ["2つある。", "to alo.", 'ja'],
    ["数は100になった。", "numa pasu pekomo pa kupulu.", 'ja'],
    ["10引く6は4だ。", "wenute talo so pulomute pa pulu, pio ku.", 'ja'],
    ["2足す3は5だ。", "wenute ano te tote to, pio pe.", 'ja'],
    ["3かける4は12だ。", "wenute mululo te atute ku, pio pa pulu to.", 'ja'],
    ["10を5で割ると2になる。", "wenute suposo pa pulu atute pe, li pekomo to.", 'ja'],
    ["2+3=5だ。", "wenute ano te tote to, pio pe.", 'ja'],
    ["2対1で勝った。", "pasu wino atute to tote pa.", 'ja'],
    ["何ひとつくれなかった。", "pasu no kipo aja.", 'ja'],
    ["It costs two million dollars.", "li kosuto to mimia tokapa.", 'en'],
    ["The population is 120 million.", "popuna pio pa kupulu to pulu mimia.", 'en'],
    ["About 3.5 million people live here.", "luwi te mimia pe kupulu mipulu mana ili lipo.", 'en'],
    ["There are 1,500,000 people.", "pa mimia pe kupulu mipulu mana alo.", 'en'],
    ["I have $5.", "mi oto pe tokapa.", 'en'],
    ["Give me $1.00 back.", "kipo pa tokapa naka tote mi!", 'en'],
    ["He paid $3.5 million for the house.", "li pasu pako te mimia pe kupulu mipulu tokapa pote usa.", 'en'],
    ["It is 3.5 meters long.", "li pio te pina pe metela inute lenuma.", 'en'],
    ["Eight billion people live on Earth.", "wa mipulu mimia mana lipo atute iluna.", 'en'],
    ["I usually get up at about 8.30.", "mi usui oko atute luwi ula wa minuta te pulu.", 'en'],
    ["A hundred billion stars exist.", "pa kupulu mipulu mimia suta alo.", 'en'],
    ["I found a $20 bill.", "mi pasu paino to pulu tokapa pila.", 'en'],
    ["Tens of thousands of people came.", "mene mana pasu komo.", 'en'],
    ["There are three hundred million people.", "te kupulu mimia mana alo.", 'en'],
    ["The baby weighs 3.2 kilograms.", "pepa wepa pio te pina to kikoka.", 'en'],
    ["How much do you weigh?", "tu wepa pio wata ka?", 'en'],
    ["The loss amounts to a million dollars.", "loma pio pa mimia tokapa.", 'en'],
    ["Prices rose by 1.5 percent.", "mene pelika pasu limo atute pa pina pe pepuka.", 'en'],
    ["The answer is 5.", "anusa pio pe.", 'en'],
    ["I bought three.", "mi pasu puo te.", 'en'],
    ["He gave me two.", "li pasu kipo to tote mi.", 'en'],
    ["She is 20.", "li oto to pulu ila.", 'en'],
    ["She is over thirty.", "li oto moli tanute te pulu ila.", 'en'],
    ["I was 20 when I met him.", "mi pasu oto to pulu ila, wenute mi pasu mito li.", 'en'],
    ["It's ten to eight.", "li pio ula se minuta pe pulu.", 'en'],
    ["It's quarter to eight.", "li pio ula se minuta ku pulu pe.", 'en'],
    ["School starts at eight-thirty.", "sukula sutato atute ula wa minuta te pulu.", 'en'],
    ["School begins at half past eight.", "sukula sutato atute ula wa alema.", 'en'],
    ["We won 5-0.", "misu pasu wino atute pe tote ni.", 'en'],
    ["It takes 5-10 minutes.", "li teko pe tote pa pulu minuta.", 'en'],
    ["These are the events of 1993.", "iliu pio mene epena inute ila pa mipulu ja kupulu ja pulu te.", 'en'],
    ["Two plus three is five.", "wenute tu ano te tote to, li pio pe.", 'en'],
    ["Ten minus six is four.", "wenute tu talo so pulomute pa pulu, li pio ku.", 'en'],
    ["What is 7 times 8?", "li pio wata, wenute tu mululo se atute wa ka?", 'en'],
  ];
  for (const [text, want, lang] of rows) {
    const r = translator.translate(text, lang);
    assert.equal(r.logi, want, text);
    assert.deepEqual(r.unknown, [], text);
  }
});

test('提案051: 名詞を前から飾る動詞の形・引用の中の理由と条件', () => {
  const rows = [
    ["The sleeping baby is cute.", "pepa ta li neo pio kupe.", 'en'],
    ["The running man is my father.", "mata ta li lano pio mi pama.", 'en'],
    ["Look at the sleeping dog.", "sio tuka ta li neo!", 'en'],
    ["I heard a crying child.", "mi pasu oo silupa ta li kulaio.", 'en'],
    ["They saved us from the burning house.", "lisu pasu sepo misu pulomute usa ta li pupuno.", 'en'],
    ["All living things will eventually die.", "epule sina ta li lipo epani putu taio.", 'en'],
    ["This is a smoking area.", "iliu pio sumokona pupaka.", 'en'],
    ["She has a walking stick.", "li oto wakona setika.", 'en'],
    ["Where is the waiting room?", "matona luma alo atute wela ka?", 'en'],
    ["I bought a washing machine.", "mi pasu puo lonuna masina.", 'en'],
    ["He fixed the broken window.", "li pasu pikuso winuta ta somena pasu puleko ta.", 'en'],
    ["The stolen car was found.", "somena pasu paino kala ta somena pasu satilo ta.", 'en'],
    ["The broken window of the house is big.", "usa winuta ta somena pasu puleko ta pio lase.", 'en'],
    ["He repaired the broken window of my house.", "li pasu lepelo mi usa winuta ta somena pasu puleko ta.", 'en'],
    ["Is the broken clock yours?", "wuta ta somena pasu puleko ta pio tu sina ka?", 'en'],
    ["It's a rented car.", "li pio kala ta somena pasu popo ta.", 'en'],
    ["It's no use crying over spilt milk.", "kulaiona okete miluka ta somena pasu sipilo ta pio usule.", 'en'],
    ["He is a retired teacher.", "li pio titusa ta li pasu lemilo.", 'en'],
    ["I walked on the fallen leaves.", "mi pasu wako onute mene lika ta li pasu pao.", 'en'],
    ["We're a married couple.", "misu pio kupupa.", 'en'],
    ["English is a means of communication.", "emula pio tekeka minoja.", 'en'],
    ["彼は忙しいから来ないと思う。", "omo li no komo, pikosu li pio wuje.", 'ja'],
    ["彼は忙しいから行けないと言った。", "li pasu juo selu kani no iko, pikosu li pio wuje.", 'ja'],
    ["忙しいので行けないと思う。", "omo kani no iko, pikosu pio wuje.", 'ja'],
    ["金持ちになると人は変わると思う。", "omo mana taso, wenute li pekomo lise.", 'ja'],
    ["彼は雨が降ると来ないと思う。", "omo li no komo, wenute lena pao.", 'ja'],
    ["雨が降れば道が濡れると言った。", "pasu juo loka pekomo wete, ipu lena pao.", 'ja'],
    ["雨が降ったら行かないと彼は言った。", "li pasu juo selu no iko, wenute lena pasu pao.", 'ja'],
    ["もし雨が降ったら家にいると思う。", "omo alo atute usa, ipu lena pao.", 'ja'],
    ["バスが遅れたから彼は来ないと思う。", "omo li no komo, pikosu puwa pasu telo.", 'ja'],
    ["トムは病気だから休むと言っていた。", "Tomu pasu konu juo selu lesuno, pikosu Tomu pio wisisa.", 'ja'],
    ["彼女は若いから大丈夫だと思っている。", "li konu omo pio oke, pikosu li pio jowe.", 'ja'],
    ["私は彼が来たら帰ると言った。", "mi pasu juo selu letulo, wenute li pasu komo.", 'ja'],
    ["合格したのに驚いた。", "pikosu pasu paso, pasu pio sulupe.", 'ja'],
    ["彼が来たのには驚いた。", "pikosu li pasu komo, pasu pio sulupe.", 'ja'],
    ["彼女が英語を話すのに感心した。", "pikosu li toko emula, pasu otumo.", 'ja'],
    ["努力したのに失敗した。", "oluto pasu topo ejola, pasu pelo.", 'ja'],
    ["本を半額で買った。", "pasu puo pupa atute alema pelika.", 'ja'],
    ["二割の人が賛成した。", "to pulu pepuka mana pasu akulo.", 'ja'],
    ["皿を1枚割った。", "pasu suposo pa pula.", 'ja'],
  ];
  for (const [text, want, lang] of rows) {
    const r = translator.translate(text, lang);
    assert.equal(r.logi, want, text);
    assert.deepEqual(r.unknown, [], text);
  }
});

test('提案052: 注意の出ない誤りの直し', () => {
  const rows = [
    ["父は釣りにいった。", "pama pasu iko tote nisina.", 'ja'],
    ["彼女はコンサートへいった。", "li pasu iko tote konusa.", 'ja'],
    ["彼は花に水をやった。", "li pasu kipo jeta tote pulaua.", 'ja'],
    ["彼は犬に骨をやった。", "li pasu kipo puna tote tuka.", 'ja'],
    ["それをお前にやろう。", "kipo li tote tu.", 'ja'],
    ["明日は予定が決まっている。", "setupa alo moloa.", 'ja'],
    ["急ぎなさい、そうすれば間に合いますよ。", "ulo! sonu alimo wipate telona.", 'ja'],
    ["もうちょっとで車にひかれるところだった。", "somena noki pasu io atute kala.", 'ja'],
    ["その少年はあやうく川へ落ちるところだった。", "teliu poa noki pasu pao tote lipa.", 'ja'],
    ["私は彼女に朝の列車に乗るように勧めた。", "mi pasu lekopo li sati laio mola tulena.", 'ja'],
    ["彼は英語だけでなくフランス語も話せる。", "li kani no onuli toko emula, patu li kani olusi toko Pulanusu lanua.", 'ja'],
    ["彼らはみんな腹を抱えて笑った。", "epule lisu pasu lapo atute lase pisa.", 'ja'],
    ["人を叩くのはいただけないな。", "nokona mana no pio kute.", 'ja'],
    ["遅くまで起きているのには慣れています。", "leti konu atijo tote okona.", 'ja'],
    ["日本では地震がよく起きます。", "ijuta opi apo atute Sapanu.", 'ja'],
    ["昨日事故が起きた。", "akika pasu apo jesutea.", 'ja'],
    ["産業革命は最初イギリスで起きた。", "inuma leposa pasu apo atute pekina Pulitenu.", 'ja'],
    ["彼は朝七時に起きた。", "li pasu oko inute mola atute ula se.", 'ja'],
    ["今私のこと呼んだ？", "naui pasu kolo mi ka?", 'ja'],
    ["人々は彼を王と呼んだ。", "mana pasu kolo li kasolu kina.", 'ja'],
    ["二度としないように。", "nepi aki topo!", 'ja'],
    ["転ばないようにね。", "no tumupo!", 'ja'],
    ["彼に電話をくれるように頼んで下さい。", "pilisu, tano li sati pono!", 'ja'],
    ["お父さんがそこで働いていたからだよ。", "pikosu pama teli pasu konu woko.", 'ja'],
    ["彼が来なかったのは病気だったからだ。", "pikosu li pasu pio sike, li pasu no komo.", 'ja'],
    ["どうぞ大事になさって下さい。", "pilisu, puajo tote pota!", 'ja'],
    ["それは訳したくないな。", "no wonuto talanona li.", 'ja'],
    ["彼女がそんなことを言うとは驚きだ。", "li juona suse sina pio sulutona.", 'ja'],
    ["その時、私は一人でした。", "mi tapi pasu pio pa mana.", 'ja'],
    ["その答え、気に入った。", "pasu laiko teliu anusa.", 'ja'],
    ["朝御飯ができています。", "putika pio lipe.", 'ja'],
    ["お釣りは取っておいて。", "teko mopa ta li pasu lemeno!", 'ja'],
    ["釣りが好きだ。", "nisina pio suke.", 'ja'],
    ["彼はフランスに行くと決心した。", "li pasu poso ikona tote Pulanusu.", 'ja'],
    ["鍵がないと。", "kia pio nese.", 'ja'],
    ["トムは今ハーバードに通ってる。", "Tomu naui konu iko tote Apato.", 'ja'],
    ["彼女は猫の面倒を見た。", "li pasu kelo kata.", 'ja'],
    ["何の警告もなかったんだ。", "walenona pasu no alo.", 'ja'],
    ["昨日になってやっとその事実を知りました。", "pinali pasu mo teliu pakuka jesutea.", 'ja'],
    ["There were a good many people on the platform.", "mene mana pasu alo onute pukama.", 'en'],
    ["Almost all the students came.", "elumi epule sutua pasu komo.", 'en'],
    ["I will be back in a week.", "mi putu letulo inute pa wika.", 'en'],
    ["She made our dinner.", "li pasu meko misu tinepa.", 'en'],
    ["Make your bed.", "meko tu pita!", 'en'],
    ["The path is broken.", "loka sanelo.", 'en'],
    ["The window was broken by Tom.", "Tomu pasu puleko winuta.", 'en'],
    ["If you want me to leave, I will.", "ipu tu wonuto mi tote lepona, mi putu lepo.", 'en'],
    ["I rang him.", "mi pasu pono li.", 'en'],
    ["She rang the bell.", "li pasu lijo lela.", 'en'],
    ["I'll pick you up at half past two.", "mi putu iko pote welukona tu atute ula to alema.", 'en'],
    ["He picked up the pen.", "li pasu piko pena.", 'en'],
    ["Tom is last in line.", "Tomu alo atute laina enapa.", 'en'],
    ["As a matter of fact, I don't like her.", "mi akupi no laiko li.", 'en'],
    ["I'll call you when I'm done with work.", "mi putu pono tu, wenute mi pinu pino mi soja.", 'en'],
    ["I suspect Tom and Mary are broke.", "mi teto Tomu, e Meali no oto mopa.", 'en'],
    ["He was broke.", "li pasu no oto mopa.", 'en'],
    ["The cup broke.", "kapa pasu sanelo.", 'en'],
    ["They studied the map to find a short cut.", "lisu pasu sutuko mapa pote painona nowuma.", 'en'],
    ["Keep the change.", "kipo mopa ta li lemeno!", 'en'],   // lesuna は休憩。残り は 残った物（提案061）
    ["Could you please turn your television down?", "pilisu, tu kani koso tu tipia kue ka?", 'en'],
    ["She turned down my proposal.", "li pasu lepuso mi pusonona.", 'en'],
    ["Camels are often used to travel in the desert.", "somena opi juso mene kamisa pote tupapona inute tesela.", 'en'],
    ["He is used to cooking.", "li pinu atijo tote kukona.", 'en'],
    ["I used to cook.", "mi poluli pasu kuko.", 'en'],
  ];
  for (const [text, want, lang] of rows) {
    const r = translator.translate(text, lang);
    assert.equal(r.logi, want, text);
    assert.deepEqual(r.unknown, [], text);
  }
});

test('提案053: 名前・家族・天気と、読んで見つけた誤りの残り', () => {
  const rows = [
    ["I met Mr. Hill.", "mi pasu mito Ilu.", 'en'],
    ["Mr. King is here.", "Kinuku ili alo.", 'en'],
    ["The king is here.", "kina ili alo.", 'en'],
    ["Mrs. Brown is a teacher.", "Pulaunu pio titusa.", 'en'],
    ["Mr. Black bought a black car.", "Pulaku pasu puo pulake kala.", 'en'],
    ["He isn't Chinese.", "li no pio Saina mana.", 'en'],
    ["I think he isn't Chinese.", "mi omo li no pio Saina mana.", 'en'],
    ["She is not French.", "li no pio Pulanusu mana.", 'en'],
    ["He doesn't speak Chinese.", "li no toko Saina lanua.", 'en'],
    ["She is already back.", "li oleti pinu letulo.", 'en'],
    ["I am back now.", "mi naui pasu letulo.", 'en'],
    ["My back hurts.", "mi naka pio penupe.", 'en'],
    ["Please return it by 10 a.m.", "pilisu, letulo li pipolu pa pulu inute mola!", 'en'],
    ["Come by 5 p.m.", "komo pipolu pe inute apuja!", 'en'],
    ["He is picking on me.", "li konu onamo mi.", 'en'],
    ["Don't pick on him.", "no onamo li!", 'en'],
    ["What are you driving at?", "tu mino wata ka?", 'en'],
    ["He is driving a car.", "li konu tulao kala.", 'en'],
    ["I've had it with him.", "mi pio tilete paute li.", 'en'],
    ["He keeps a dog.", "li oto tuka.", 'en'],
    ["He keeps his promise.", "li kipo li pulomisa.", 'en'],
    ["今に後悔するぞ。", "someti likulo.", 'ja'],
    ["元気がなくなった。", "naui no pio miwe.", 'ja'],
    ["お金がなくなった。", "mopa oleti no alo.", 'ja'],
    ["食欲がなくなった。", "pasu luso eseta.", 'ja'],
    ["帰っておいで。", "letulo!", 'ja'],
    ["こっちへおいで。", "komo tote ili!", 'ja'],
    ["私は彼女の手が震えているのを見て取った。", "mi pasu noto li ena konu tuleto.", 'ja'],
    ["私は彼女を説得しようとしたが無駄だった。", "mi pasu tolo pewusona li, patu mi pasu pelo.", 'ja'],
    ["いつかニューヨークに行ってみたいものだ。", "someti wonuto ikona tote Niujoku.", 'ja'],
    ["昨晩激しく雨が降りました。", "lena inoni pasu pao inute jesutea naita.", 'ja'],
    ["彼女は家にエアコンを付けてもらった。", "pasu ikajo eluka pote li atute usa.", 'ja'],
    ["彼女は医者に薬をもらった。", "li pasu leso metisa pulomute toka.", 'ja'],
    ["昨日雪がたくさん降りました。", "sunoa meni pasu pao jesutea.", 'ja'],
    ["ここは雪が降りますか？", "sunoa ili pao ka?", 'ja'],
    ["この町はよく雨が降る。", "lena opi pao atute iliu tona.", 'ja'],
    ["That's his mother-in-law.", "teliu pio li malona mama.", 'en'],
    ["My father-in-law is a lawyer.", "mi malona pama pio loia.", 'en'],
    ["義理の母は元気だ。", "malona mama pio miwe.", 'ja'],
    ["彼は私の義理の兄です。", "li pio mi malona pulata.", 'ja'],
    ["義務を果たす。", "puwuwo tuna.", 'ja'],
    ["ここは雨がよく降ります。", "lena ili opi pao.", 'ja'],
  ];
  for (const [text, want, lang] of rows) {
    const r = translator.translate(text, lang);
    assert.equal(r.logi, want, text);
    assert.deepEqual(r.unknown, [], text);
  }
});

test('提案054: 引用が2重の文・N倍の大きさ・N割引き・文頭の過去分詞', () => {
  const rows = [
    ["トムはメアリーが来ると思ったと言った。", "Tomu pasu juo li pasu omo Meali komo.", 'ja'],
    ["メアリーが来ると思ったと言った。", "pasu juo pasu omo Meali komo.", 'ja'],
    ["私は彼が正しいと思うと言った。", "mi pasu juo mi omo li pio kolete.", 'ja'],
    ["彼女は彼が来ないと思っていると言った。", "li pasu juo li konu omo li no komo.", 'ja'],
    ["彼らは雨が降ると思ったと言った。", "lisu pasu juo lisu pasu omo lena pao.", 'ja'],
    ["トムはメアリーが忙しいと聞いたと言った。", "Tomu pasu juo li pasu oo Meali pio wuje.", 'ja'],
    ["彼は忙しいと言った。", "li pasu juo selu pio wuje.", 'ja'],
    ["彼は来ると思った。", "pasu omo li komo.", 'ja'],
    ["この箱はあの箱の2倍の大きさだ。", "iliu peka pio to taima seme lase tote teliu peka.", 'ja'],
    ["彼の部屋は私の部屋の3倍の広さだ。", "li luma pio te taima seme wite tote mi luma.", 'ja'],
    ["この車はあの車の2倍の値段だ。", "iliu kala pio to taima seme ekepe tote teliu kala.", 'ja'],
    ["この本を1割引きで買った。", "pasu puo iliu pupa atute pa pulu pepuka tiwuka.", 'ja'],
    ["二割引きです。", "pio to pulu pepuka tiwuka.", 'ja'],
    ["10パーセント割引で買った。", "pasu puo atute pa pulu pepuka tiwuka.", 'ja'],
    ["Boiled eggs are good.", "mene eka ta somena pasu poiwo ta pio kute.", 'en'],
    ["Fried fish is good.", "tosa ta somena pasu putilo ta pio kute.", 'en'],
    ["Broken glass is dangerous.", "kalasa ta somena pasu puleko ta pio tene.", 'en'],
    ["Fallen leaves covered the road.", "mene lika ta li pasu pao pasu pulo loka.", 'en'],
    ["Stolen money was found.", "somena pasu paino mopa ta somena pasu satilo ta.", 'en'],
    ["These fried potatoes are hot.", "mene iliu potata ta somena pasu putilo ta pio ote.", 'en'],
    ["Those broken chairs are old.", "mene teliu sila ta somena pasu puleko ta pio ole.", 'en'],
    ["These used to be good.", "iliu poluli pasu pio kute.", 'en'],
    ["Boil eggs.", "poiwo mene eka!", 'en'],
    ["Tired people are slow.", "mene tilete mana pio supe.", 'en'],
    ["Open windows are nice.", "mene apele winuta pio naise.", 'en'],
  ];
  for (const [text, want, lang] of rows) {
    const r = translator.translate(text, lang);
    assert.equal(r.logi, want, text);
    assert.deepEqual(r.unknown, [], text);
  }
});

test('提案055: 〜をありがとう・よく＝しばしば・〜がち・時代遅れ', () => {
  const rows = [
    ["お電話ありがとうございました。", "mi tanako tu pote tela.", 'ja'],
    ["手紙をありがとう。", "mi tanako tu pote sita.", 'ja'],
    ["ご結婚おめでとうございます。", "mi selepo tu pote malona.", 'ja'],
    ["合格おめでとう。", "mi selepo tu pote pasona.", 'ja'],
    ["いつもありがとう。", "mi aloi tanako tu.", 'ja'],
    ["ありがとうございます。", "mi tanako tu.", 'ja'],
    ["誕生日おめでとう。", "ape liluta!", 'ja'],
    ["手伝ってくれてありがとう。", "mi tanako pote elupona tote tu.", 'ja'],
    ["トムはよくコーヒーを飲む。", "Tomu opi liko kupa.", 'ja'],
    ["ビルはよくその公園へ行く。", "Pilu opi iko tote teliu paka.", 'ja'],
    ["彼は英語をよく話す。", "li poni toko emula.", 'ja'],
    ["その件についてはよく分からないんです。", "poni no weko paute teliu pulopa.", 'ja'],
    ["私達はこのことを忘れがちである。", "misu opi poko iliu sina.", 'ja'],
    ["彼は遅れがちだ。", "li opi telo.", 'ja'],
    ["この服は時代遅れだ。", "iliu kulosa pio ole.", 'ja'],
    ["もう手遅れだ。", "oleti pio jame.", 'ja'],
    ["たった今着いた。", "naui pasu alimo.", 'ja'],
    ["たった1時間待った。", "onuli pasu mato pa ula.", 'ja'],
    ["たった1時間しかかからなかった。", "onuli pasu teko pa ula.", 'ja'],
    ["ケンは毎日早起きする。", "Kenu ewi oko epule teia.", 'ja'],
    ["彼女は皿洗いをしていた。", "li pasu konu waso pula.", 'ja'],
    ["彼は当地に住んでいた。", "li pasu lipo atute ili.", 'ja'],
    ["君のプランは良い。", "tu puloa pio kute.", 'ja'],
    ["スミス夫人は忙しい。", "Sumisu pio wuje.", 'ja'],
    ["彼は私のいとこでない。", "li no pio mi kusina.", 'ja'],
    ["彼は以前ほど健康でない。", "li poluli pasu pio moli ilupe.", 'ja'],
    ["トムとメアリーはいつも一緒だった。", "Tomu e Meali aloi tuki pasu alo.", 'ja'],
    ["台風は災害を引き起こす。", "tipuma wapo tisasa.", 'ja'],
    ["みんなありがとう。", "ewa. mi tanako tu.", 'ja'],
    ["皆さん、おめでとう。", "ewa. mi selepo tu.", 'ja'],
    ["トムありがとう。", "Tomu. mi tanako tu.", 'ja'],
    ["彼女はよくピアノを弾く。", "li opi puleo niana.", 'ja'],
    ["彼は撫でない。", "li no mutupo.", 'ja'],
  ];
  for (const [text, want, lang] of rows) {
    const r = translator.translate(text, lang);
    assert.equal(r.logi, want, text);
    assert.deepEqual(r.unknown, [], text);
  }
});

test('提案056: 品物の高い・両方が関係節の比べる文・並んだ動詞の のを見た', () => {
  const rows = [
    ["さよなら。", "kupaju.", 'ja'],
    ["この車は高い。", "iliu kala pio ekepe.", 'ja'],
    ["この車は私の車より高い。", "iliu kala pio moli ekepe tanute mi kala.", 'ja'],
    ["この服は高すぎる。", "iliu kulosa tui pio ekepe.", 'ja'],
    ["この時計はあまり高くない。", "iliu wuta peli no pio ekepe.", 'ja'],
    ["高い車を買った。", "pasu puo ekepe kala.", 'ja'],
    ["この本は高いですか？", "iliu pupa pio ekepe ka?", 'ja'],
    ["この車は高いので買わない。", "pikosu iliu kala pio ekepe, no puo iliu kala.", 'ja'],
    ["この山は高い。", "iliu mota pio ile.", 'ja'],
    ["高い山を見た。", "pasu sio ile mota.", 'ja'],
    ["高い建物が見える。", "kani sio ile nuila.", 'ja'],
    ["彼が買った車は彼女が買った車より速い。", "kala ta li pasu puo ta pio moli pasute tanute kala ta li pasu puo ta.", 'ja'],
    ["彼が書いた本は私が書いた本より面白い。", "pupa ta li pasu kako ta pio moli inime tanute pupa ta mi pasu kako ta.", 'ja'],
    ["彼が書いた本は私が書いた本ほど面白くない。", "pupa ta li pasu kako ta no pio seme inime tote pupa ta mi pasu kako ta.", 'ja'],
    ["私が書いた本は彼が書いた本と同じくらい面白い。", "pupa ta mi pasu kako ta pio seme inime tote pupa ta li pasu kako ta.", 'ja'],
    ["彼が買った車は私が買った車より高い。", "kala ta li pasu puo ta pio moli ekepe tanute kala ta mi pasu puo ta.", 'ja'],
    ["母が作るケーキは姉が作るケーキよりおいしい。", "keka ta mama meko ta pio moli telise tanute keka ta sula meko ta.", 'ja'],
    ["彼が書いた本はこの本より面白い。", "pupa ta li pasu kako ta pio moli inime tanute iliu pupa.", 'ja'],
    ["彼が歌いながら踊るのを見た。", "pasu sio li sino e li tanuso.", 'ja'],
    ["彼女が泣きながら歩くのを見た。", "pasu sio li kulaio e li wako.", 'ja'],
    ["彼が食べながら話すのを聞いた。", "pasu oo li ito e li toko.", 'ja'],
    ["母が料理して掃除するのを手伝った。", "pasu elupo mama pote kukona, e pasu elupo mama pote kulenona.", 'ja'],
    ["私は父が部屋を掃除して夕食を作るのを手伝った。", "mi pasu elupo pama pote kulenona luma, e mi pasu elupo pama pote mekona tinepa.", 'ja'],
    ["母が料理するのを手伝った。", "pasu elupo mama pote kukona.", 'ja'],
    ["彼が歌って踊るのを見た。", "pasu sio li sino e li tanuso.", 'ja'],
    ["本棚が高い。", "lukoja pio ile.", 'ja'],
    ["この本を高い所に置いた。", "pasu puto iliu pupa onute ile pupaka.", 'ja'],
    ["彼女が歩くのを助けた。", "pasu elupo li pote wakona.", 'ja'],
    ["もっと値段が高い時計を買いたい。", "moli wonuto puona wuta ta li pelika pio ile.", 'ja'],
    ["彼が高い車を買った。", "li pasu puo ekepe kala.", 'ja'],
    ["友達が引っ越すのを手伝います。", "elupo pulena pote lelomona.", 'ja'],
    ["I saw him open the window and look outside.", "mi pasu sio li apelo winuta, e mi pasu sio li sio atute utuwa.", 'en'],
    ["He looked outside.", "li pasu sio atute utuwa.", 'en'],
  ];
  for (const [text, want, lang] of rows) {
    const r = translator.translate(text, lang);
    assert.equal(r.logi, want, text);
    assert.deepEqual(r.unknown, [], text);
  }
});

test('提案057: 数の付いた名詞の並び・N本の〜・点検 第1回の10件', () => {
  const rows = [
    ["2本のペン", "to pena.", 'ja'],
    ["2本のペンを買った。", "pasu puo to pena.", 'ja'],
    ["3冊の本と2本のペン", "te pupa e to pena.", 'ja'],
    ["一本の木がある。", "pa tulia alo.", 'ja'],
    ["車2台とバイク1台", "to kala e pa jotola.", 'ja'],
    ["車2台とバイク1台を持っている。", "oto to kala e pa jotola.", 'ja'],
    ["犬2匹と猫1匹", "to tuka e pa kata.", 'ja'],
    ["大人2人と子供1人", "to atupa e pa silupa.", 'ja'],
    ["コーヒー2つと紅茶1つください。", "pilisu, eno to kupa e pa tia tote mi!", 'ja'],
    ["大人2枚、子供1枚ください。", "pilisu, eno to atupa e pa silupa tote mi!", 'ja'],
    ["りんご3個とみかん2個です。", "te apa e to mika.", 'ja'],
    ["ビールを2本飲んだ。", "pasu liko to pia.", 'ja'],
    ["日本の車を買った。", "pasu puo Sapanu kala.", 'ja'],
    ["本を2冊買った。", "pasu puo to pupa.", 'ja'],
    ["お金はないです。", "mopa no alo.", 'ja'],
    ["影響はないと私は思う。", "mi omo ijipa no alo.", 'ja'],
    ["クラスの誰も知らない。", "kulasa awa no mo.", 'ja'],
    ["私は難しいと思う。", "mi omo pio tipike.", 'ja'],
    ["お電話いただけますか。", "pilisu, tu kani pono ka?", 'ja'],
    ["どのようにして作りましたか。", "aua pasu meko ka?", 'ja'],
    ["誰にでも親切だ。", "pio kaie tote epule mana.", 'ja'],
    ["お茶でも飲みませんか。", "misu liko tia!", 'ja'],
    ["彼が来るといいですね。", "opo li komo.", 'ja'],
    ["知っていれば、教えます。", "ipu mo, tituso.", 'ja'],
    ["Please call me Tom.", "pilisu, kolo mi kasolu Tomu!", 'en'],
    ["Have you got a pen?", "tu oto pena ka?", 'en'],
    ["No problem at all.", "li pio oke.", 'en'],
    ["I have as many books as he.", "mi oto seme mene pupa tote li.", 'en'],
  ];
  for (const [text, want, lang] of rows) {
    const r = translator.translate(text, lang);
    assert.equal(r.logi, want, text);
    assert.deepEqual(r.unknown, [], text);
  }
});

test('提案058: 〜したいこと・好きと嫌い・whether と点検 第2回の誤り', () => {
  const rows = [
    ["話したいことがある。", "sina ta wonuto tokona ta alo.", 'ja'],
    ["聞きたいことがあります。", "sina ta wonuto asukona ta alo.", 'ja'],
    ["聞いてみたいことがあるんですが。", "sina ta wonuto asukona ta alo.", 'ja'],
    ["見たい映画がある。", "mupa ta wonuto siona ta alo.", 'ja'],
    ["見たくない映画がある。", "mupa ta no wonuto siona ta alo.", 'ja'],
    ["会いたい人がいる。", "mana ta wonuto mitona tote ta alo.", 'ja'],
    ["読むべき本はこれだ。", "pupa ta sati loto ta pio iliu.", 'ja'],
    ["やらなければならないことがたくさんある。", "sina ta masi topo ta meni alo.", 'ja'],
    ["彼は犬が好きだが、私は嫌いだ。", "li laiko tuka, patu mi amo tuka.", 'ja'],
    ["犬は好きだが、猫は嫌いだ。", "laiko tuka, patu amo kata.", 'ja'],
    ["彼は肉が好きですが、私は好きではありません。", "li laiko mita, patu mi no laiko mita.", 'ja'],
    ["果物は何が好きですか。", "laiko wata puluta ka?", 'ja'],
    ["先生、質問です。", "titusa, kuwea alo.", 'ja'],
    ["お母さん、電話です。", "mama, tela alo.", 'ja'],
    ["お父さん、朝です。", "pama. pio mola.", 'ja'],
    ["この教会はどれくらい古いものですか。", "iliu kita pio aua ole ka?", 'ja'],
    ["2週間でやってください。", "pilisu, topo inute to wika!", 'ja'],
    ["三日でやってください。", "pilisu, topo inute te teia!", 'ja'],
    ["一週間で終わらせてください。", "pilisu, pino inute pa wika!", 'ja'],
    ["2時間で着く。", "alimo inute to ula.", 'ja'],
    ["10分でいい。", "pa pulu minuta pio oke.", 'ja'],
    ["3時間でした。", "pasu oto te ula.", 'ja'],
    ["もう10分待ってください。", "pilisu, motei mato pa pulu minuta!", 'ja'],
    ["もう10分待った。", "oleti pasu mato pa pulu minuta.", 'ja'],
    ["書類に目を通した。", "pasu jejo tokema.", 'ja'],
    ["私もきれいだと思う。", "mi olusi omo pio kulene.", 'ja'],
    ["父は遅すぎると思っている。", "pama konu omo tui pio supe.", 'ja'],
    ["父は車が遅すぎると思っている。", "pama konu omo kala tui pio supe.", 'ja'],
    ["この車は安いと思っている。", "konu omo iliu kala pio site.", 'ja'],
    ["母は私の友達の誰も覚えていない。", "mama enuti no upo mi pulena.", 'ja'],
    ["旅行が楽しいといいですね。", "opo tupipa pio enuke.", 'ja'],
    ["雪が降らないといいね。", "opo sunoa no pao.", 'ja'],
    ["お父さんが元気だといいですね。", "opo pama pio miwe.", 'ja'],
    ["許可をいただきました。", "pasu leso pokiona.", 'ja'],
    ["お茶をいただきました。", "pasu leso tia.", 'ja'],
    ["どこででも買える。", "kani puo atute epule pupaka.", 'ja'],
    ["皿を六枚と箸を八膳並べた。", "pasu apano so pula e wa sopusa.", 'ja'],
    ["大人2人と子供3人で行きます。", "iko witute to atupa e te silupa.", 'ja'],
    ["少しお待ちいただけますか。", "pilisu, sumoli mato!", 'ja'],
    ["昼寝て夜働く人もいる。", "neo atute nuna, e mana ta li woko inute naita olusi alo.", 'ja'],
    ["スープを注文した。", "pasu topo oleja pote suma.", 'ja'],
    ["お金をためました。", "pasu akamo mopa.", 'ja'],
    ["またいつかお会いしたいものです。", "aki someti wonuto mitona.", 'ja'],
    ["Something is the matter with him today.", "sema pasu apo tote li tuteia.", 'en'],
    ["What's the matter, Tom?", "Tomu, wata pasu apo ka?", 'en'],
    ["What happened to Tom?", "wata pasu apo tote Tomu ka?", 'en'],
    ["I happened to see him.", "mi akasi pasu sio li.", 'en'],
    ["Let's discuss the matter.", "misu elo pulopa!", 'en'],
    ["As a matter of fact, he is rich.", "li akupi pio lise.", 'en'],
    ["We are engaged in research.", "misu woko onute letila.", 'en'],
    ["She is engaged to Tom.", "li pio ename tote Tomu.", 'en'],
    ["I ordered two books.", "mi pasu meko oleja pote to pupa.", 'en'],
    ["I ordered him a coffee.", "mi pasu meko oleja pote kupa pote li.", 'en'],
    ["He ordered me to go.", "li pasu olo mi sati iko.", 'en'],
    ["May I take your order?", "mi kani teko tu oleja ka?", 'en'],
    ["I found the book difficult.", "mi pasu paino pupa pasu pio tipike.", 'en'],
    ["I found him honest.", "mi pasu paino li pasu pio one.", 'en'],
    ["I found it difficult to read the book.", "mi pasu paino li pasu pio tipike lotona pupa.", 'en'],
    ["I found my key yesterday.", "mi pasu paino mi kia jesutea.", 'en'],
    ["The board approved the plan.", "kemima pasu ojalo puloa.", 'en'],
    ["Write your name on the board.", "kako tu nema onute polupa!", 'en'],
    ["The food was plain.", "puta pasu pio simupe.", 'en'],
    ["Has your brother got a bike?", "tu pulata oto pisika ka?", 'en'],
    ["Has he got married?", "li pinu malo ka?", 'en'],
    ["No trouble at all.", "li pio oke.", 'en'],
    ["No problem, see you tomorrow.", "li pio oke. mi putu sio tu moloa.", 'en'],
    ["It doesn't matter whether you come or not.", "tu komo ka no pio ime.", 'en'],
    ["Whether he comes or not is not important.", "li komo ka no pio ime.", 'en'],
    ["There is no longer any water.", "jeta naui no alo.", 'en'],
    ["Do you live here any longer?", "tu jeti ili lipo ka?", 'en'],
    ["Does he work here anymore?", "li jeti ili woko ka?", 'en'],
  ];
  for (const [text, want, lang] of rows) {
    const r = translator.translate(text, lang);
    assert.equal(r.logi, want, text);
    assert.deepEqual(r.unknown, [], text);
  }
});

test('提案059: 〜なくてもいい・do not have to は no nijo + 動名詞', () => {
  const rows = [
    ["急がなくてもいいよ。", "tu no nijo ulona.", 'ja'],
    ["行かなくていい。", "tu no nijo ikona.", 'ja'],
    ["来なくても大丈夫です。", "tu no nijo komona.", 'ja'],
    ["食べなくてもかまいません。", "tu no nijo itona.", 'ja'],
    ["急がなくてもいいですか。", "mi no nijo ulona ka?", 'ja'],
    ["急ぐ必要はないですか。", "no nijo ulona ka?", 'ja'],
    ["私は行かなくてもいい。", "mi no nijo ikona.", 'ja'],
    ["忙しい人は来なくてもいい。", "wuje mana no nijo komona.", 'ja'],
    ["全部食べなくてもいいと言った。", "pasu juo epuli no nijo itona.", 'ja'],
    ["彼は私に来なくてもいいと言った。", "li pasu juo mi no nijo komona.", 'ja'],
    ["母は急がなくてもいいと言った。", "mama pasu juo no nijo ulona.", 'ja'],
    ["急がなくてもいいと思う。", "omo no nijo ulona.", 'ja'],
    ["お金を払わなくてもいい人", "mana ta li no nijo pakona mopa.", 'ja'],
    ["お金を払わなくてもいいので、嬉しい。", "pikosu no nijo pakona mopa, pio kulate.", 'ja'],
    ["急がなくてもいいが、遅れるな。", "no nijo ulona, patu no telo!", 'ja'],
    ["金持ちでなくてもいい。", "no nijo piona lise.", 'ja'],
    ["高くなくてもいい。", "no nijo piona ile.", 'ja'],
    ["明日は来なくていいです。", "tu no nijo komona moloa.", 'ja'],
    ["もう薬を飲まなくてもいい。", "tu naui no nijo likona metisa.", 'ja'],
    ["心配しなくていい。", "tu no nijo wuwona.", 'ja'],
    ["You don't have to hurry.", "tu no nijo ulona.", 'en'],
    ["You need not come.", "tu no nijo komona.", 'en'],
    ["You needn't worry.", "tu no nijo wuwona.", 'en'],
    ["He doesn't have to eat an apple.", "li no nijo itona apa.", 'en'],
    ["Children need not pay.", "mene silupa no nijo pakona.", 'en'],
    ["You don't have to be rich.", "tu no nijo piona lise.", 'en'],
    ["You don't have to have a car.", "tu no nijo otona kala.", 'en'],
    ["It doesn't have to be big.", "li no nijo piona lase.", 'en'],
    ["You don't have to go or stay.", "tu no nijo ikona o suteona.", 'en'],
    ["She told me I don't have to go.", "li pasu juo mi no nijo ikona tote mi.", 'en'],
    ["He said that I need not come.", "li pasu juo mi no nijo komona.", 'en'],
    ["You don't have to do it if you don't want to.", "tu no nijo topona li, ipu tu no wonuto.", 'en'],
    ["I don't have to work today.", "mi no nijo wokona tuteia.", 'en'],
    ["Do I have to go?", "mi masi iko ka?", 'en'],
    ["You don't have to tell him.", "tu no nijo juona tote li.", 'en'],
    ["You didn't have to come.", "tu pasu no nijo komona.", 'en'],
    ["You won't have to wait.", "tu putu no nijo matona.", 'en'],
    ["You don't have to eat it all.", "tu epuli no nijo itona li.", 'en'],
    ["We don't have to be there until seven.", "misu teli no nijo piona utilu ula se.", 'en'],
    ["高い必要はない。", "no nijo piona ile.", 'ja'],
    ["金持ちである必要はない。", "no nijo piona lise.", 'ja'],
    ["部屋は広くなくてもいい。", "luma no nijo piona wite.", 'ja'],
    ["先生でなくてもいい。", "no nijo piona titusa.", 'ja'],
    ["急がなくてもいいとき、私は歩く。", "wenute no nijo ulona, mi wako.", 'ja'],
    ["行かなくてもいいなら、寝る。", "ipu no nijo ikona, neo.", 'ja'],
    ["You needn't have taken an umbrella with you.", "tu pasu no nijo tekona umuta witute tu.", 'en'],
    ["I had to go.", "mi masi pasu iko.", 'en'],
    ["You need not have come.", "tu pasu no nijo komona.", 'en'],
  ];
  for (const [text, want, lang] of rows) {
    const r = translator.translate(text, lang);
    assert.equal(r.logi, want, text);
    assert.deepEqual(r.unknown, [], text);
  }
});

test('提案060: 注意の出ない誤り（もしかすると・てほしい・going to rain など）', () => {
  const rows = [
    ["もしかすると彼が来るかも。", "li mei komo.", 'ja'],
    ["トムって呼んでもいい？", "mi kani kolo tu kasolu Tomu ka?", 'ja'],
    ["あの犬、ケンって言うんだ。", "teliu tuka nema pio Kenu.", 'ja'],
    ["どこ行ってきたの？", "pasu iko tote wela ka?", 'ja'],
    ["この席は空いていますか。", "iliu seta pio suka ka?", 'ja'],
    ["その絵は、私には奇妙に思える。", "teliu pika simo sutape tote mi.", 'ja'],
    ["彼は私に大変良くしてくれる。", "li peli pio kaie tote mi.", 'ja'],
    ["彼と仕事がしたいですか？", "wonuto wokona witute li ka?", 'ja'],
    ["試してみなければ決して分からないだろう。", "ipu no tolo, nepi putu weko.", 'ja'],
    ["私だったら、買うよ。", "ipu mi pio tu, mi puo.", 'ja'],
    ["残ってほしい。", "wonuto tu tote lemenona.", 'ja'],
    ["トムにここに残ってほしい。", "wonuto Tomu tote lemenona atute ili.", 'ja'],
    ["早く来て手伝ってほしい。", "ewi wonuto tu tote komona e elupona.", 'ja'],
    ["彼は三日したら出発する。", "li tepato te teia aputi.", 'ja'],
    ["どの店も閉まっている。", "epule sopa konu kuloso.", 'ja'],
    ["どの町にも駅がある。", "sutea alo atute epule tona.", 'ja'],
    ["春がやって来た。", "supila pasu komo.", 'ja'],
    ["早く寝なくては。", "masi ewi neo.", 'ja'],
    ["彼の言った通りになった。", "kasolu li pasu juo, pasu apo.", 'ja'],
    ["母はこのコートを着て出かけるのが好きです。", "mama laiko kiona iliu kuta e tepatona.", 'ja'],
    ["この辞書でよろしいですか。", "iliu tikupa pio kute ka?", 'ja'],
    ["早く言ってくれればよかったのに。", "tu sati ewi pasu juo.", 'ja'],
    ["私は彼が成功するものと確信している。", "mi pipo li mukuto.", 'ja'],
    ["彼女は勝つと信じている。", "li pipo wino.", 'ja'],
    ["何が得意？", "pio sukile atute wata ka?", 'ja'],
    ["テニス、お上手ですね。", "pio sukile atute tenisa.", 'ja'],
    ["ジョンは次に何をするべきかわからない。", "Sonu no weko sati topo wata nete taima ka.", 'ja'],
    ["何か悪いことでもあったの？", "male sina pasu alo ka?", 'ja'],
    ["コーヒーを１杯いただけませんか。", "pilisu, eno pa kapa kupa tote mi!", 'ja'],
    ["彼からメールが来ないかな。", "opo mela komo pulomute li.", 'ja'],
    ["僕はいつでも準備できてるよ。", "mi anati pio lipe.", 'ja'],
    ["学生は一人も遅刻しなかった。", "epule sutua pasu no telo.", 'ja'],
    ["我々は存在しますか？", "misu alo ka?", 'ja'],
    ["トムの助けは必要ないと彼に伝えて。", "juo Tomu elupona no pio nese tote li!", 'ja'],
    ["私はそのニュースで驚いた。", "mi pasu pio sulupe atute teliu nota.", 'ja'],
    ["このような本を読んではだめだ。", "tu masi no loto suse pupa.", 'ja'],
    ["ここにいることにしたよ。", "pasu poso suteona atute ili.", 'ja'],
    ["笑わずにはいられなかった。", "kani pasu no alujo lapona.", 'ja'],
    ["彼は働きすぎている。", "li tui woko.", 'ja'],
    ["姉は２人とも結婚してないんです。", "pope sula no malo.", 'ja'],
    ["The fireman soon put the fire out.", "paila wolupa suni pasu etajo paila.", 'en'],
    ["She sang as she walked.", "li pasu sino, wailu li pasu wako.", 'en'],
    ["As he was tired, he went to bed.", "pikosu li pasu pio tilete, li pasu neo.", 'en'],
    ["What does this stand for?", "iliu ekaso wata ka?", 'en'],
    ["I've been here since Saturday.", "mi ili alo pulomute satuka.", 'en'],
    ["I've been here for two hours.", "mi alo atute iliu pupaka to ula.", 'en'],
    ["I was busy all day.", "mi pasu pio wuje ose teia.", 'en'],
    ["It is necessary for you to go there.", "li pio nese pote tu pote ikona tote teliu pupaka.", 'en'],
    ["Mom, can I go swimming?", "mama, mi kani iko pote suwama ka?", 'en'],
    ["Please call the police.", "pilisu, pono kopa!", 'en'],
    ["If it rains, call me.", "ipu lena pao, pono mi!", 'en'],
    ["My wallet is missing.", "mi waleka no alo.", 'en'],
    ["It isn't easy for me to play golf.", "li no pio ise pote mi pote puleona nolopa.", 'en'],
    ["Tom hid the necklace that he'd stolen.", "Tomu pasu ipo nekiwa ta li pasu pinu satilo ta.", 'en'],
    ["He's never told a lie.", "li nepi pinu juo lija.", 'en'],
    ["Carry on with your work.", "konupo tu soja!", 'en'],
    ["He is far from a scholar.", "li enuti no pio sotapa.", 'en'],
    ["I don't have a car, but my sister does.", "mi no oto kala, patu mi sula oto kala.", 'en'],
    ["He has a dog, but I don't.", "li oto tuka, patu mi no oto tuka.", 'en'],
    ["You're not going anywhere tomorrow.", "tu konu no iko tote epule pupaka moloa.", 'en'],
    ["Will this dictionary do?", "iliu tikupa pio nipe ka?", 'en'],
    ["Why is this book loved by young people?", "mene jowe mana waia lopo iliu pupa ka?", 'en'],
    ["Do you think Mary would do something like that?", "tu omo Meali wutu topo sema kasolu teliu ka?", 'en'],
    ["It is going to rain.", "lena putu pao.", 'en'],
    ["He is going to fall.", "li putu pao.", 'en'],
    ["I am going to rest.", "mi putu lesuno.", 'en'],
    ["I am going to work.", "mi konu iko tote soja.", 'en'],
    ["I never can tell Bill from his brother.", "mi kani nepi tosuno Pilu pulomute li pulata.", 'en'],
    ["What should I do next?", "mi sati topo wata aputi teliu ka?", 'en'],
    ["God knows where he has gone.", "awa no mo li pinu iko tote wela ka.", 'en'],
    ["We'll be fine as long as we have money.", "misu putu pio miwe, ipu misu oto mopa.", 'en'],
    ["You can stay as long as you like.", "tu kani suteo, wailu tu wonuto.", 'en'],
    ["I couldn't help but laugh.", "mi kani pasu no sutopo lapona.", 'en'],
    ["How long have you been here?", "tu alo atute iliu pupaka aua lote taima ka?", 'en'],
    ["What did you go there for?", "tu waia teli pasu iko ka?", 'en'],
    ["この国には日本人は一人もいませんでした。", "epule Sapanu mana pasu no alo atute iliu kanuta.", 'ja'],
    ["この町には医者が一人もいない。", "epule toka no alo atute iliu tona.", 'ja'],
    ["カップは水でいっぱいだ。", "kapa pio pule witute jeta.", 'ja'],
    ["どの席もいっぱいであった。", "epule seta pasu pio pule.", 'ja'],
    ["My brother put on his coat.", "mi pulata pasu kio li kuta.", 'en'],
    ["It is not going to snow.", "sunoa putu no pao.", 'en'],
    ["I'm going to work hard.", "mi aluki putu woko.", 'en'],
    ["I waited too long.", "mi pasu mato tui lote taima.", 'en'],
    ["I have been here for a long time.", "mi alo atute iliu pupaka lote taima.", 'en'],
  ];
  for (const [text, want, lang] of rows) {
    const r = translator.translate(text, lang);
    assert.equal(r.logi, want, text);
    assert.deepEqual(r.unknown, [], text);
  }
});

test('提案061: 文の入口と、注意の出ない誤りの直し', () => {
  const rows = [
    ["There must be a mistake.", "misupa masi alo.", 'en'],
    ["There may be a reason.", "lisa mei alo.", 'en'],
    ["There must have been an accident.", "akika masi pinu alo.", 'en'],
    ["I think there will be a problem.", "mi omo pulopa putu alo.", 'en'],
    ["Here comes the bus.", "puwa konu komo.", 'en'],
    ["What did you make?", "tu pasu meko wata ka?", 'en'],
    ["What made you cry?", "wata pasu koso tu tote kulaiona ka?", 'en'],
    ["What do you want me to do?", "tu wonuto mi tote topona wata ka?", 'en'],
    ["What did she tell you to buy?", "li pasu juo tu sati puo wata ka?", 'en'],
    ["Is your wife Japanese?", "tu waipa pio Sapanu mana ka?", 'en'],
    ["Is Tom Japanese?", "Tomu pio Sapanu mana ka?", 'en'],
    ["Is this Tom's bag?", "iliu pio Tomu teka ka?", 'en'],
    ["Is this Tom's?", "iliu pio Tomu sina ka?", 'en'],
    ["Is Tom's sister French?", "Tomu sula pio Pulanusu mana ka?", 'en'],
    ["Is Japanese difficult?", "Sapanu lanua pio tipike ka?", 'en'],
    ["I have a few friends.", "mi oto sepele pulena.", 'en'],
    ["I have few friends.", "mi oto piue pulena.", 'en'],
    ["He has little money.", "li oto piue mopa.", 'en'],
    ["He has a little money.", "li oto sumole mopa.", 'en'],
    ["This book is mine.", "iliu pupa pio mi sina.", 'en'],
    ["Whose is this car?", "iliu kala pio kua sina ka?", 'en'],
    ["My bag is bigger than yours.", "mi teka pio moli lase tanute tu sina.", 'en'],
    ["I regret saying that.", "mi likulo juona teliu.", 'en'],
    ["The plane took off at nine.", "palana pasu tepato atute ula ja.", 'en'],
    ["He took off his hat.", "li pasu unapo li kasa.", 'en'],
    ["He kept me waiting.", "li pasu koso mi tote matona.", 'en'],
    ["Leave Tom alone.", "no tipupo Tomu!", 'en'],
    ["I had my bag stolen.", "somena pasu satilo mi teka.", 'en'],
    ["He got his hair cut.", "somena pasu kato li upa pote li.", 'en'],
    ["She lives on her own.", "li aloni lipo.", 'en'],
    ["All we can do is hope.", "misu kani onuli opo.", 'en'],
    ["A rat ran across the road.", "muka pasu kulupo loka.", 'en'],
    ["He left Tokyo for Paris.", "li pasu tepato pulomute Tokio tote Pali.", 'en'],
    ["This is my wife, Mary.", "iliu pio mi waipa Meali.", 'en'],
    ["If only I could fly.", "mi weso mi kani wutu pulaio.", 'en'],
    ["ある日彼は出かけた。", "li pasu tepato pa teia.", 'ja'],
    ["ある村に王がいた。", "kina pasu alo atute pa pilama.", 'ja'],
    ["この傘は君の？", "iliu umuta pio tu sina ka?", 'ja'],
    ["これは誰のですか。", "iliu pio kua sina ka?", 'ja'],
    ["私のは赤い。", "mi sina pio lete.", 'ja'],
    ["靴が濡れた。", "sua pasu pekomo wete.", 'ja'],
    ["彼は大変興奮した。", "li peli pasu pio ekuse.", 'ja'],
    ["シャツが破れた。", "sota pasu pekomo tolune.", 'ja'],
    ["今日は学校を休む。", "no iko tote sukula tuteia.", 'ja'],
    ["傘を持って行く。", "kalo umuta.", 'ja'],
    ["僕たち一緒に図書館に行ってたんだ。", "misu tuki pasu konu iko tote kipa.", 'ja'],
    ["暖かい冬は好きではない。", "wome winapa no pio suke.", 'ja'],
    ["彼が仕事を辞めるのももっともだ。", "li kuinona soja pio natupe.", 'ja'],
    ["料理が冷めてしまっています。", "puta pinu sijo.", 'ja'],
    ["花がきれいだ。", "pulaua pio piete.", 'ja'],
    ["部屋はきれいだ。", "luma pio kulene.", 'ja'],
    ["父はその詩を声を出して読んだものです。", "pama opi aluli pasu loto teliu poja.", 'ja'],
    ["これが昨日買った本だよ。", "iliu pio pupa ta pasu puo ta jesutea.", 'ja'],
    ["お金さえあれば大丈夫だ。", "ipu mopa alo, pio oke.", 'ja'],
    ["私はその方法でも試してみた。", "mi olusi pasu tolo teliu meta.", 'ja'],
    ["説明するのは難しいけど、やってみます。", "esupona pio tipike, patu tolo.", 'ja'],
    ["君の微笑みはいつも私を幸せにしてくれる。", "tu mumija aloi koso mi ape.", 'ja'],
    ["どうか許して下さい。", "pilisu, pokio!", 'ja'],
    ["将来の事を考えずにはいられない。", "kani no alujo kanaona paute tata.", 'ja'],
    ["仕事を見つけないと。", "masi paino soja.", 'ja'],
    ["皆さんがお元気でありますように。", "opo ewa pio miwe.", 'ja'],
    ["なんでこんなに暑いんだよ。", "waia peli pio ote ka?", 'ja'],
    ["何のことを言っているの？", "konu toko paute wata ka?", 'ja'],
    ["もっと小さくして。", "koso li moli sumole!", 'ja'],
    ["左手を上げなさい。", "leto lope ena!", 'ja'],
    ["昨日は雪だった。", "sunoa pasu pao jesutea.", 'ja'],
    ["手伝ってもらえる？", "pilisu, tu kani elupo ka?", 'ja'],
    ["仕事の邪魔をするな。", "no tipupo soja!", 'ja'],
    ["トムがすぐに回復する見込みはほとんどない。", "Tomu kani suni no leketo.", 'ja'],
    ["雨は上がらないと思うわ。", "omo lena no seso.", 'ja'],
  ];
  for (const [text, want, lang] of rows) {
    const r = translator.translate(text, lang);
    assert.equal(r.logi, want, text);
    assert.deepEqual(r.unknown, [], text);
  }
});

test('提案062: 道具の「で」・わけの「で」・分詞で始まる文と、注意の出ない誤り', () => {
  const rows = [
    ["ペンで書く。", "kako witute pena.", 'ja'],
    ["ナイフでパンを切った。", "pasu kato pana witute naipa.", 'ja'],
    ["自分の目で見た。", "pasu sio witute selu aia.", 'ja'],
    ["雪で覆われている。", "somena pulo witute sunoa.", 'ja'],
    ["山は雪で覆われている。", "somena pulo mota witute sunoa.", 'ja'],
    ["部屋は人でいっぱいだ。", "luma pio pule witute mana.", 'ja'],
    ["電車は学生で混雑していた。", "tulena pasu pio kuloke witute sutua.", 'ja'],
    ["彼は石で窓を割った。", "li pasu suposo winuta witute sutona.", 'ja'],
    ["両手で持ちなさい。", "oto witute pope ena!", 'ja'],
    ["彼女は美しい声で歌った。", "li pasu sino witute piete pisa.", 'ja'],
    ["お箸で食べるのは難しいですか？", "itona witute sopusa pio tipike ka?", 'ja'],
    ["彼はペンで本を書く人だ。", "li pio mana ta li kako pupa witute pena.", 'ja'],
    ["手紙は手で書かれた。", "somena pasu kako sita witute ena.", 'ja'],
    ["このペンで書いて。", "kako witute iliu pena!", 'ja'],
    ["私は赤いペンで手紙を書いた。", "mi pasu kako sita witute lete pena.", 'ja'],
    ["彼女の目は涙でいっぱいだった。", "li aia pasu pio pule witute tipa.", 'ja'],
    ["彼は銃で撃たれた。", "somena pasu sumo li witute kuja.", 'ja'],
    ["トムはナイフで殺された。", "somena pasu kilo Tomu witute naipa.", 'ja'],
    ["これはナイフで切るのに使う。", "juso iliu pote katona witute naipa.", 'ja'],
    ["はさみで切った紙。", "pipa ta pasu kato ta witute sisala.", 'ja'],
    ["手で食べるな。", "no ito witute ena!", 'ja'],
    ["石鹸で手を洗いなさい。", "waso ena witute lupa!", 'ja'],
    ["彼はその箱をひもで縛った。", "li pasu tilo teliu peka witute lutula.", 'ja'],
    ["彼は大きな声で話す。", "li toko witute lase pisa.", 'ja'],
    ["カードで払えますか。", "kani pako witute jiluwa ka?", 'ja'],
    ["彼は棒で犬を叩いた。", "li pasu noko tuka witute setika.", 'ja'],
    ["コップは水でいっぱいだ。", "kapa pio pule witute jeta.", 'ja'],
    ["足で蹴った。", "pasu kiko witute teta.", 'ja'],
    ["その手で何をした？", "pasu topo wata witute teliu ena ka?", 'ja'],
    ["ペンで書かないでください。", "pilisu, no kako witute pena!", 'ja'],
    ["鉛筆で書いたほうがいい。", "sati kako witute penusa.", 'ja'],
    ["スマホで写真を撮った。", "pasu teko popa witute sumawa.", 'ja'],
    ["部屋は客でいっぱいだ。", "luma pio pule witute kesuta.", 'ja'],
    ["彼女は希望に満ちている。", "li pio pule witute oka.", 'ja'],
    ["公園は人で混んでいる。", "paka pio kuloke witute mana.", 'ja'],
    ["これは肉を切るのに使う。", "juso iliu pote katona mita.", 'ja'],
    ["彼の部屋はほこりでいっぱいだった。", "li luma pasu pio pule witute tusata.", 'ja'],
    ["お腹がいっぱいだ。", "pio pule.", 'ja'],
    ["彼は手紙を持ってきていない。", "li no pulino sita.", 'ja'],
    ["トムは彼の鍵を持ってきていなかった。", "Tomu pasu no pulino li kia.", 'ja'],
    ["トムはまだ起きている。", "Tomu naui konu no neo.", 'ja'],
    ["彼は遅くまで起きていた。", "li leti pasu konu no neo.", 'ja'],
    ["その時、私、まだ起きていたよ。", "tapi naui pasu konu no neo mi.", 'ja'],
    ["何が起きているの？", "wata konu apo ka?", 'ja'],
    ["踊りたい気分だ。", "wonuto tanusona.", 'ja'],
    ["野原で踊りたい気分です。", "wonuto tanusona atute pilusa.", 'ja'],
    ["飛行機は見えなくなった。", "palana pasu panaso.", 'ja'],
    ["飛行機は瞬く間に見えなくなった。", "wailu palana puwiko, palana kani naui no sio.", 'ja'],
    ["おそらく彼のチームが優勝するだろう。", "li tiwa puloki putu wino.", 'ja'],
    ["彼は優勝した。", "li pasu wino.", 'ja'],
    ["行く決心をした。", "pasu poso tote ikona.", 'ja'],
    ["彼は再びやってみる決心をした。", "li aki pasu poso tote tolona.", 'ja'],
    ["この物語は真実です。", "iliu juwola pio tulue.", 'ja'],
    ["トムは私の親友だ。", "Tomu pio mi kute pulena.", 'ja'],
    ["二度と再び彼女に会うことはないだろう。", "nepi aki putu mito li.", 'ja'],
    ["決して負けることはない。", "nepi laso.", 'ja'],
    ["今は特に言うことはないよ。", "sina ta naui supesi wonuto juona ta no alo.", 'ja'],
    ["私はそれを約１２ドルで買った。", "mi pasu puo li pote luwi pa pulu to tokapa.", 'ja'],
    ["彼は車を百万円で売った。", "li pasu selo kala pote pa mimia jena.", 'ja'],
    ["彼、日本で車持ってるの？", "li oto kala atute Sapanu ka?", 'ja'],
    ["私は行こう。", "mi putu iko.", 'ja'],
    ["私が彼に話そう。", "mi putu toko tote li.", 'ja'],
    ["僕は待とう。", "mi putu mato.", 'ja'],
    ["私は喜んであなたを助けよう。", "mi kulati putu elupo tu.", 'ja'],
    ["手伝おう。", "misu elupo!", 'ja'],
    ["私たちは行こう。", "misu iko!", 'ja'],
    ["行きましょうか。", "mi sati iko ka?", 'ja'],
    ["私が行きましょうか。", "mi sati iko ka?", 'ja'],
    ["私が払いましょう。", "mi putu pako.", 'ja'],
    ["臆病者が逃げ出した。", "noewa pasu esako.", 'ja'],
    ["Tom isn't here today.", "Tomu ili no alo tuteia.", 'en'],
    ["Maybe that's why Tom isn't here today.", "mei sonu Tomu ili no alo tuteia.", 'en'],
    ["Was he here yesterday?", "li ili pasu alo jesutea ka?", 'en'],
    ["It is tomorrow.", "li pio moloa.", 'en'],
    ["How much water is left?", "aua mene jeta lemeno ka?", 'en'],
    ["There is no milk left.", "miluka no alo.", 'en'],
    ["Nothing is left.", "aja no lemeno.", 'en'],
    ["They elected him president.", "lisu pasu tuso li kasolu putesa.", 'en'],
    ["Who was elected?", "somena pasu tuso kua ka?", 'en'],
    ["Who is loved by everyone?", "ewa lopo kua ka?", 'en'],
    ["I haven't had my breakfast yet.", "mi jeti pinu no ito mi putika.", 'en'],
    ["I had my lunch.", "mi pasu ito mi lunusa.", 'en'],
    ["He has his lunch at noon.", "li ito li lunusa atute nuna.", 'en'],
    ["Wash your hands with a bar of soap.", "waso mene tu ena witute lupa!", 'en'],
    ["The party is today.", "naluwa pio tuteia.", 'en'],
    ["ここにいてほしい。", "wonuto tu tote suteona atute ili.", 'ja'],
    ["私はあなたにここにいてほしい。", "mi wonuto tu tote suteona atute ili.", 'ja'],
    ["一緒にいてほしい？", "tuki wonuto mi tote suteona ka?", 'ja'],
    ["先生が来られました。", "titusa pasu komo.", 'ja'],
    ["社長は帰られました。", "putesa pasu letulo.", 'ja'],
    ["彼は昨日亡くなられました。", "li pasu taio jesutea.", 'ja'],
    ["書くものが何もない。", "sina ta kako ta no alo.", 'ja'],
    ["書くことが何もないんだ。", "sina ta kako ta no alo.", 'ja'],
    ["食べる物が何もない。", "sina ta ito ta no alo.", 'ja'],
    ["列の最後にいる。", "alo atute laina enapa.", 'ja'],
    ["トムなら、列の一番後ろにいるよ。", "Tomu alo atute laina enapa.", 'ja'],
    ["一番後ろに座った。", "pasu sito atute enapa.", 'ja'],
    ["私は気分が悪くて、学校を休んだ。", "mi muta pasu pio male, e mi pasu no iko tote sukula.", 'ja'],
    ["私は気分が悪くて立っていられなかった。", "mi muta pasu pio male, e mi kani pasu no tato.", 'ja'],
    ["待っていられない。", "kani no mato.", 'ja'],
    ["黙っていられなかった。", "kani pasu no pekomo kue.", 'ja'],
    ["恐ろしいことが起こった。", "tolite sina pasu apo.", 'ja'],
    ["先週、恐ろしいことが起こったのです。", "tolite sina pasu apo sese wika.", 'ja'],
    ["いいことがあった。", "kute sina pasu alo.", 'ja'],
    ["彼女と仲が良くなかった。", "pasu no pio li kute pulena.", 'ja'],
    ["彼女とは馬が合わなかったんだよ。", "pasu no pio li kute pulena.", 'ja'],
    ["母は田舎で一人暮らしをしている。", "mama aloni konu tuwelo atute kunuma.", 'ja'],
    ["ノートパソコン、君にあげるよ。", "kipo notepa koma tote tu.", 'ja'],
    ["この本、君に貸すよ。", "lenuto iliu pupa tote tu.", 'ja'],
    ["弟さんのお名前は何て言うの？", "pulata nema pio wata ka?", 'ja'],
    ["そんな事は気にしないでください。", "pilisu, no kelo suse sina!", 'ja'],
    ["ここに来てどのくらい？", "tu alo aua mene atute ili ka?", 'ja'],
    ["泳ぐことがない。", "suwimona no alo.", 'ja'],
    ["京都に行くことがなかった。", "ikona tote Kioto pasu no alo.", 'ja'],
    ["Tom is coming right back.", "Tomu suni konu letulo.", 'en'],
    ["I'll be right back.", "mi suni putu letulo.", 'en'],
    ["He would often come to see me.", "li opi poluli pasu komo pote siona mi.", 'en'],
    ["The police are after you.", "kopa konu saso tu.", 'en'],
    ["Tom stepped off the train.", "Tomu pasu teseno tulena.", 'en'],
    ["My big brother shared his cake with me.", "mi ole pulata pasu silo li keka witute mi.", 'en'],
    ["Tom was shivering with cold.", "Tomu pasu konu tuleto pikosu nojula.", 'en'],
    ["Come to think of it, it wasn't that interesting.", "li peli akupi pasu no pio inime.", 'en'],
    ["I have a cold.", "mi oto kolata.", 'en'],
    ["良い革は何年ももつ。", "kute likema konupo mene ila.", 'ja'],
    ["この電池は長くもつ。", "iliu paweka loti konupo.", 'ja'],
    ["誰なのか見に行きなさい。", "iko, e li sio kua!", 'ja'],
    ["それは私に言うべきだったね。", "sati pasu juo li tote mi.", 'ja'],
    ["彼の言うことを信じないではいられない。", "kani no alujo pipona sina ta li juo ta.", 'ja'],
    ["笑わずにはいられなかった。", "kani pasu no alujo lapona.", 'ja'],
    ["私達はスウェーデンで素敵な休日を送った。", "misu pasu peno naise olima atute Suwitenu.", 'ja'],
    ["彼は幸せな生活を送っている。", "li lipo ape lipasa.", 'ja'],
    ["英語でいい点が取れた。", "pasu teko kute pina atute emula.", 'ja'],
    ["地球が丸いというのは事実だ。", "li pio pakuka ta iluna pio lunute ta.", 'ja'],
    ["彼が来たというのは本当だ。", "li pio tulue ta li pasu komo ta.", 'ja'],
    ["概して、カナダは厳しい気候である。", "Kanata komi oto sutete kumipa.", 'ja'],
    ["どれくらいなら待てる？", "kani mato aua mene ka?", 'ja'],
    ["手紙を忘れずにポストに入れてください。", "pilisu, posapo sita wipate pokona!", 'ja'],
    ["その考えはあまり好まない。", "teliu aita peli no pio suke.", 'ja'],
    ["そんな危険は犯したくないね。", "no wonuto niolona suse losa.", 'ja'],
    ["その映画は見たくない。", "no wonuto siona teliu mupa.", 'ja'],
    ["この手の音楽は私の趣味じゃない。", "iliu sola musa no pio mi opa.", 'ja'],
    ["私たち二人の間に何かの誤解があるに違いない。", "misana masi alo petute misu.", 'ja'],
    ["私たちの間に誤解がある。", "misana alo petute misu.", 'ja'],
    ["彼の命が心配だ。", "konu wuwo li liwa.", 'ja'],
    ["私は彼の健康が心配です。", "mi konu wuwo li ilapa.", 'ja'],
    ["メアリーと友達なの？", "pio Meali pulena ka?", 'ja'],
    ["トムとは友達です。", "pio pulena witute Tomu.", 'ja'],
    ["私はこの辺の地理に弱い。", "mi poni no mo ili weopa.", 'ja'],
    ["欠席された友人たちのために、乾杯しましょう。", "misu topo tosula pote apise mene pulena!", 'ja'],
    ["トムの犬は誰にも吠える。", "Tomu tuka papuko tote ewa.", 'ja'],
    ["彼は誰にも親切だ。", "li pio kaie tote ewa.", 'ja'],
    ["彼は誰にも会わなかった。", "li pasu no mito awa.", 'ja'],
    ["締め切りは守るようにしてるんだ。", "aloi poto titija.", 'ja'],
    ["毎朝走るようにしている。", "aloi lano epule mola.", 'ja'],
    ["予約はなさっていますか。", "oto losela ka?", 'ja'],
    ["私の母は字がきれいだ。", "mi mama anuja pio kulene.", 'ja'],
    ["昨夜、時計を盗まれました。", "somena pasu satilo wuta inute jesutea naita.", 'ja'],
    ["昨夜は寒かった。", "li pasu pio kole inute jesutea naita.", 'ja'],
    ["I've lost the key to my room.", "mi pinu luso mi luma kia.", 'en'],
    ["Can I try these shoes on?", "mi kani tolo kiona iliu sua ka?", 'en'],
    ["She tried on a new dress.", "li pasu tolo kiona nue tulesa.", 'en'],
    ["All but you are wrong.", "ewa etete tu pio lone.", 'en'],
    ["Everyone but Tom came.", "ewa etete Tomu pasu komo.", 'en'],
    ["So far everything has been going well.", "eja poni pinu iko utilu naua.", 'en'],
    ["I have read three books so far.", "mi oleti pinu loto te pupa.", 'en'],
    ["We're in a hurry.", "misu konu ulo.", 'en'],
    ["You don't need to go in such a hurry.", "tu no nijo ikona inute suse ulona.", 'en'],
    ["On the whole, Canada has a severe climate.", "Kanata komi oto sutete kumipa.", 'en'],
    ["I've heard this story scores of times.", "mi pinu oo iliu juwola mene taima.", 'en'],
    ["This sort of music isn't my cup of tea.", "mi no laiko musa iliu sola.", 'en'],
    ["She cannot attend school on account of illness.", "li kani no atemo sukula pikosu wisisa.", 'en'],
    ["Roll up your right sleeve.", "upi lono tu laie ena solipa!", 'en'],
    ["Raise your right hand.", "leto tu laie ena!", 'en'],
    ["I'm trying to meet a deadline.", "mi konu tolo kipona titija.", 'en'],
    ["She committed suicide by taking poison.", "li pasu niolo jaiwa atute likona joesa.", 'en'],
    ["She always keeps her word.", "li aloi kipo li pulomisa.", 'en'],
    ["Listening to him, she got tired.", "wailu li pasu konu oo li, li pasu pekomo tilete.", 'en'],
    ["Walking along the street, I met an old friend.", "wailu mi pasu konu wako pesate sutala, mi pasu mito ole pulena.", 'en'],
    ["Seeing me, he ran away.", "wenute li pasu sio mi, li pasu esako.", 'en'],
    ["Not knowing what to say, I remained silent.", "pikosu mi pasu no mo sati juo wata ka, mi jeti pasu pio kue.", 'en'],
    ["I don't know this neighborhood too well.", "mi peli poni no mo iliu nepola.", 'en'],
    ["You are not my friend.", "tu no pio mi pulena.", 'en'],
    ["Being sick, I stayed home.", "pikosu mi pasu pio sike, mi pasu suteo atute usa.", 'en'],
    ["Having finished my homework, I went out.", "aputi mi pasu pinu pino mi omua, mi pasu tepato.", 'en'],
    ["Opening the door, he left.", "wenute li pasu apelo tola, li pasu lepo.", 'en'],
    ["Turning left, you will find the station.", "wenute tu tuluno tote lope sesa, tu putu paino sutea.", 'en'],
    ["Not being hungry, she did not eat.", "pikosu li pasu no pio unupe, li pasu no ito.", 'en'],
    ["Swimming in the river, he felt cold.", "wailu li pasu konu suwimo inute lipa, li koli pasu pilo.", 'en'],
    ["Swimming in the river is fun.", "suwimona inute lipa pio enuke.", 'en'],
    ["Living in the country, I have few visitors.", "pikosu mi lipo inute kanuta, mi oto piue kesuta.", 'en'],
    ["昨日は長く待った。", "loti pasu mato jesutea.", 'ja'],
    ["天井にハエが１匹とまっているのが見えた。", "kani pasu sio pa usepa alo atute selina.", 'ja'],
    ["木に鳥がとまっている。", "pata alo atute tulia.", 'ja'],
    ["誰か気分でも悪いのか。", "somena muta pio male ka?", 'ja'],
    ["息子はどこかしら？", "sona pio wela ka?", 'ja'],
    ["彼が怒るのはもっともだ。", "li pekomona ane pio natupe.", 'ja'],
    ["みんな、よくできたね！", "ewa poni pasu topo li.", 'ja'],
    ["その歌は悲しくまた美しい。", "teliu soma pio sae, e teliu soma pio piete.", 'ja'],
    ["ジョンは驚きのあまり、何も言えなかった。", "pikosu Sonu peli pio sulupe, Sonu kani pasu no juo aja.", 'ja'],
    ["彼女は悲しみのあまり、泣いた。", "pikosu li peli pasu pio sae, li pasu kulaio.", 'ja'],
    ["そのことでトムに話をするつもりなの？", "pulao tokona paute li tote Tomu ka?", 'ja'],
    ["チーズは牛乳でできるんだよ。", "somena meko tisa pulomute miluka.", 'ja'],
    ["この家は石で出来ている。", "somena meko iliu usa pulomute sutona.", 'ja'],
    ["この机は木でできている。", "somena meko iliu tesuka pulomute wupa.", 'ja'],
    ["彼らは部屋が空っぽだとわかった。", "lisu pasu weko luma pio eme.", 'ja'],
    ["彼が正直だとわかった。", "pasu weko li pio one.", 'ja'],
    ["今日は雨が降ると思いますか。", "tu omo lena pao tuteia ka?", 'ja'],
    ["彼は来ると思いますか。", "omo li komo ka?", 'ja'],
    ["どう思いますか。", "omo wata ka?", 'ja'],
    ["友情は、他の何よりも大切だ。", "pijina pio moli palese tanute otese epule sina.", 'ja'],
    ["She finally made up her mind to go abroad.", "li pinali pasu poso ikona tote poleke kanuta.", 'en'],
    ["I want to live here.", "mi wonuto lipona atute ili.", 'en'],
    ["I want to go there.", "mi wonuto ikona tote teli.", 'en'],
    ["He decided to stay there.", "li pasu poso suteona atute teli.", 'en'],
    ["Just answer the question.", "anuso kuwea!", 'en'],
    ["Just do it.", "topo li!", 'en'],
    ["Just listen to me.", "oo mi!", 'en'],
    ["His father breathed his last this morning.", "li pama pasu taio iliu mola.", 'en'],
    ["Tell me more!", "moli juo tote mi!", 'en'],
    ["Tell me.", "juo tote mi!", 'en'],
    ["Don't tell him.", "no juo tote li!", 'en'],
    ["I told her.", "mi pasu juo tote li.", 'en'],
    ["I asked him.", "mi pasu asuko li.", 'en'],
    ["The wind died away.", "wuna pasu sutopo.", 'en'],
    ["John was too surprised to say anything.", "Sonu peli pasu pio sulupe, sonu Sonu kani pasu no juo aja.", 'en'],
    ["He was too tired to do anything.", "li tui pasu pio tilete pote topona aja.", 'en'],
    ["I am too busy to help you.", "mi tui pio wuje pote elupona tu.", 'en'],
    ["I get a kick from diving.", "mi enuso tinona.", 'en'],
    ["There were no Japanese in this country.", "mene Sapanu mana pasu no alo inute iliu kanuta.", 'en'],
    ["Many Japanese like rice.", "mene Sapanu mana laiko laisa.", 'en'],
    ["He speaks Japanese.", "li toko Sapanu lanua.", 'en'],
    ["I have some Japanese friends.", "mi oto some Sapanu pulena.", 'en'],
    ["みなさん、お静かに願います。", "pilisu, ewa, pio kue!", 'ja'],
    ["犬は暗い所でも目が見える。", "tuka kani sio atute take pupaka.", 'ja'],
    ["彼は目が見えない。", "li kani no sio.", 'ja'],
    ["それが本当だとしましょう。", "misu juo li pio tulue!", 'ja'],
    ["ほとんど誰も同じ授業に行くことはありません。", "awa elumi no iko tote seme lekika.", 'ja'],
    ["すごく美味しそうだったよ。", "li peli pasu simo telise.", 'ja'],
    ["校庭はすごく狭かったです。", "sukula kaloma peli pasu pio naloe.", 'ja'],
    ["トムは全てをメアリーに説明した。", "Tomu pasu esupo epule sina tote Meali.", 'ja'],
    ["彼は全てを勝ち取った。", "li pasu ojopo epule sina.", 'ja'],
    ["そろそろ準備できてる？", "oleti pio lipe ka?", 'ja'],
    ["ここは私が生まれた家です。", "ili pio usa ta mi pasu poleno atute ta.", 'ja'],
    ["ここは学校です。", "ili pio sukula.", 'ja'],
    ["ここは静かだ。", "ili pio kue.", 'ja'],
    ["私に飲み物を下さい。", "pilisu, eno talina tote mi!", 'ja'],
    ["目が焼けるように痛い。", "aia peli pio penupe.", 'ja'],
    ["頭が割れるように痛い。", "ita peli pio penupe.", 'ja'],
    ["もっと気を付けるようにするよ。", "moli puajo.", 'ja'],
    ["その金は、俺んだ。", "teliu kotuta pio mi sina.", 'ja'],
    ["ビルには長い間あっていない。", "konu no mito nuila lote taima.", 'ja'],
    ["彼女には最近あっていない。", "leseni konu no mito li.", 'ja'],
    ["May comes after April.", "monata pe komo aputi monata ku.", 'en'],
    ["May is my favorite month.", "monata pe pio mi suke monata.", 'en'],
    ["He was born in May.", "li pasu poleno inute monata pe.", 'en'],
    ["He has very little interest in his children.", "li oto piue inuta inute mene li silupa.", 'en'],
    ["The accident deprived him of his sight.", "akika pasu teko li pawa pulomute li.", 'en'],
    ["I congratulate you on your engagement.", "mi selepo tu pote tu onaja.", 'en'],
    ["I should tell Tom, right?", "mi sati juo tote Tomu ka?", 'en'],
    ["Tell Tom.", "juo tote Tomu!", 'en'],
    ["Tell Tom the truth.", "juo tuluta tote Tomu!", 'en'],
    ["Don't tell Mary.", "no juo tote Meali!", 'en'],
    ["If I had more money I'd buy it.", "ipu mi wutu oto moli mopa, mi wutu puo li.", 'en'],
    ["If I were you I would not go.", "ipu mi wutu pio tu, mi wutu no iko.", 'en'],
    ["If it rains I will stay home.", "ipu lena pao, mi putu suteo atute usa.", 'en'],
    ["I am putting on weight these days.", "mi leseni konu pekomo pake.", 'en'],
    ["He has gained weight.", "li pinu pekomo pake.", 'en'],
    ["彼に何が起きたの？", "wata pasu apo tote li ka?", 'ja'],
    ["彼は癌で死んだ。", "li pasu taio pikosu nanuka.", 'ja'],
    ["He died of cancer.", "li pasu taio pikosu nanuka.", 'en'],
    ["雪で電車が遅れた。", "tulena pasu telo pikosu sunoa.", 'ja'],
    ["病気で学校を休んだ。", "pasu no iko pikosu wisisa tote sukula.", 'ja'],
    ["寒さで震えた。", "pasu tuleto pikosu nojula.", 'ja'],
    ["事故で死んだ。", "pasu taio atute akika.", 'ja'],
    ["私に新しい部屋が割り当てられた。", "somena pasu ojiko nue luma tote mi.", 'ja'],
    ["彼に賞が与えられた。", "somena pasu kunano oala tote li.", 'ja'],
    ["彼は賞を与えられた。", "somena pasu kunano oala tote li.", 'ja'],
    ["彼女に手紙が送られた。", "somena pasu seno sita tote li.", 'ja'],
    ["彼女から手紙が送られた。", "li pasu seno sita.", 'ja'],
    ["幸福に暮らした。", "api pasu tuwelo.", 'ja'],
    ["彼女はその痛みを立派に耐えた。", "li suputi pasu ejeto teliu pema.", 'ja'],
    ["ジョギングしてみたら？", "sati soto ka?", 'ja'],
    ["休んではどうですか。", "sati lesuno.", 'ja'],
    ["読んだらどうですか。", "sati loto.", 'ja'],
    ["そろそろ寝なくては。", "masi naui neo.", 'ja'],
    ["日曜日でも働く。", "olusi woko onute sunuta.", 'ja'],
    ["彼は日曜日でも働く。", "li olusi woko onute sunuta.", 'ja'],
    ["冬でも泳ぐ。", "olusi suwimo inute winapa.", 'ja'],
    ["その歌は日本でも人気だ。", "teliu soma olusi pio popala atute Sapanu.", 'ja'],
    ["今でも覚えている。", "jeti upo.", 'ja'],
    ["小さい子供でも読める。", "sumole silupa kani olusi loto.", 'ja'],
    ["明日でもいい。", "li pio kute moloa.", 'ja'],
    ["Even on Sunday he works.", "li olusi woko onute sunuta.", 'en'],
    ["In June it rains a lot.", "lena meni pao inute monata so.", 'en'],
    ["She wants to become famous.", "li wonuto pekomona pamuse.", 'en'],
    ["It began to get dark.", "li pasu sutato pekomona take.", 'en'],
    ["I don't want to grow old.", "mi no wonuto pekomona ole.", 'en'],
    ["I want to get a new car.", "mi wonuto lesona nue kala.", 'en'],
    ["Getting old is sad.", "pekomona ole pio sae.", 'en'],
    ["How many people came?", "aua mene mana pasu komo ka?", 'en'],
    ["How many people were killed in the accident?", "somena pasu kilo aua mene mana inute akika ka?", 'en'],
    ["Which window was broken?", "somena pasu puleko wata winuta ka?", 'en'],
  ];
  for (const [text, want, lang] of rows) {
    const r = translator.translate(text, lang);
    assert.equal(r.logi, want, text);
    assert.deepEqual(r.unknown, [], text);
  }
});

test('第39弾の語（v0.67）', () => {
  const rows = [
    ["The problem is not worth consideration.", "pulopa no pio woleta wonana.", 'en'],
    ["I am convinced of her innocence.", "mi pio sule paute li inosa.", 'en'],
    ["I want to change my image.", "mi wonuto tasona mi imaka.", 'en'],
    ["We have a spelling test every Monday.", "misu oto jupaja tesa epule moputa.", 'en'],
    ["He is good at diving.", "li pio kute atute nipiwa.", 'en'],
    ["Call an ambulance!", "pono amuka!", 'en'],
    ["Please write with a ballpoint pen.", "pilisu, kako witute pena!", 'en'],
    ["She looked back on her childhood.", "li pasu upo li nilaja.", 'en'],
    ["The coward ran away.", "noewa pasu esako.", 'en'],
    ["Tom is a dancer.", "Tomu pio tawopa.", 'en'],
    ["The twins have measles.", "mene tuwina oto jiwula.", 'en'],
    ["Your handwriting is similar to mine.", "tu anuja pio sime tote mi sina.", 'en'],
    ["This is a screwdriver.", "iliu pio wikila.", 'en'],
    ["The average temperature has gone up.", "apela temupa pinu kimo.", 'en'],
    ["Happy wedding anniversary.", "ape wetipa anipa.", 'en'],
    ["This forest is full of diversity.", "iliu molia pio pule witute mipema.", 'en'],
    ["There are a variety of flowers.", "mene pulaua mipema alo.", 'en'],
    ["Some medicine does us harm.", "some metisa topo aluwa tote misu.", 'en'],
    ["Smoking does harm to your health.", "sumokona topo aluwa tote tu ilapa.", 'en'],
    ["Tom is their leader.", "Tomu pio lisu jiteta.", 'en'],
    ["The interior of the house was very attractive.", "usa inita peli pasu pio atiwe.", 'en'],
    ["He lacks motivation.", "li no oto motawa.", 'en'],
    ["Post that letter right away.", "suni posapo teliu sita!", 'en'],
    ["Don't expose it to the rain.", "no okijo li tote lena!", 'en'],
    ["A new room was assigned to me.", "somena pasu ojiko nue luma tote mi.", 'en'],
    ["He was faced with some difficulties.", "li pasu pamo some mipika.", 'en'],
    ["He faced a difficult problem.", "li pasu pamo tipike pulopa.", 'en'],
    ["The house faces the sea.", "usa pamo sia.", 'en'],
    ["How about going for a jog?", "misu sati iko pote sotona ka?", 'en'],
    ["I jog every morning.", "mi soto epule mola.", 'en'],
    ["Don't bother me.", "no tipupo mi!", 'en'],
    ["What's bothering you?", "wata konu potelo tu ka?", 'en'],
    ["Man is a social animal.", "mata pio sosie anuma.", 'en'],
    ["That would be physically impossible.", "teliu pisiti wutu pio imupoe.", 'en'],
    ["I feel relieved.", "mi leliki pilo.", 'en'],
    ["I was relieved to hear that.", "mi pasu pio lelike, pikosu mi oo teliu.", 'en'],
    ["It was an exciting game.", "li pasu pio emise kema.", 'en'],
    ["He is overweight.", "li pio osele.", 'en'],
    ["Water is essential to life.", "jeta pio eseke tote liwa.", 'en'],
    ["Don't fail in your daily duties.", "no pelo inute mene tu tele tuna!", 'en'],
    ["He was irritated by the sound.", "li pasu pio iliwe atute souna.", 'en'],
    ["Accidents are inevitable.", "mene akika pio iweme.", 'en'],
    ["Tom is pessimistic.", "Tomu pio pesime.", 'en'],
    ["My brother is currently unemployed.", "mi pulata naui pio uteme.", 'en'],
    ["I smell something rotten.", "mi sumeo lotene sema.", 'en'],
    ["Personally, I don't like it.", "mi pelusi no laiko li.", 'en'],
    ["I walked barefoot.", "mi paleki pasu wako.", 'en'],
    ["The rocket went up smoothly.", "lokaka sumuki pasu kimo.", 'en'],
    ["Everything is going smoothly.", "eja sumuki konu iko.", 'en'],
    ["Your face is red.", "tu pesa pio lete.", 'en'],
    ["She has a pretty face.", "li oto kupe pesa.", 'en'],
    ["The post office is near here.", "posa alo nilute ili.", 'en'],
    ["I sent it by post.", "mi pasu seno li atute mela.", 'en'],
    ["ポットを取ってください。", "pilisu, teko joma!", 'ja'],
    ["その問題は考慮に値しない。", "teliu pulopa no toselo tote wonana.", 'ja'],
    ["彼女の無罪を確信しています。", "pipo li inosa.", 'ja'],
    ["つづりのテストが毎週月曜日にあります。", "jupaja tesa alo atute moputa epule wika.", 'ja'],
    ["彼はダイビングの名人だ。", "li pio nipiwa ekupa.", 'ja'],
    ["信念を行動に移した。", "pasu tukano jelona tote akitona.", 'ja'],
    ["救急車を呼んで！", "kolo amuka!", 'ja'],
    ["ボールペンでご記入ください。", "pilisu, kako witute pena!", 'ja'],
    ["彼女は子供時代を回想した。", "li pasu lekalo nilaja.", 'ja'],
    ["子供の頃の夢が叶いました。", "nilaja tulima pasu pekomo tulue sina.", 'ja'],
    ["子供の頃、私は京都に住んでいた。", "wenute pasu pio silupa, mi pasu lipo atute Kioto.", 'ja'],
    ["車は車線を変えた。", "kala pasu taso jana.", 'ja'],
    ["臆病者が逃げ出した。", "noewa pasu esako.", 'ja'],
    ["トムはダンサーなんだ。", "Tomu pio tawopa.", 'ja'],
    ["その双子ははしかにかかっていた。", "teliu tuwina pasu konu leso jiwula.", 'ja'],
    ["あなたの筆跡は私に似ている。", "tu anuja pio sime tote mi.", 'ja'],
    ["平均気温が上昇した。", "apela temupa pasu limo.", 'ja'],
    ["結婚記念日おめでとう。", "mi selepo tu pote malona anipa.", 'ja'],
    ["この森は、多様性に富んでいます。", "iliu molia meni oto mipema.", 'ja'],
    ["飛行機が離陸した。", "palana pasu tepato.", 'ja'],
    ["彼は若いが立派な指導者だ。", "li pio jowe, patu li pio supute jiteta.", 'ja'],
    ["私は寒さに弱い。", "mi pio wike tote nojula.", 'ja'],
    ["寒さで震えた。", "pasu tuleto pikosu nojula.", 'ja'],
    ["彼はやる気がない。", "li no oto motawa.", 'ja'],
    ["彼はやる気がある。", "li oto motawa.", 'ja'],
    ["やる気が出ない。", "motawa no alo.", 'ja'],
    ["その手紙をすぐに投函しなさい。", "suni posapo teliu sita!", 'ja'],
    ["それを雨にさらすな。", "no okijo li tote lena!", 'ja'],
    ["彼は困難に直面した。", "li pasu pamo mipika.", 'ja'],
    ["ジョギングしてみたら？", "sati soto ka?", 'ja'],
    ["毎朝ジョギングをする。", "soto epule mola.", 'ja'],
    ["それが私の頭を悩ませている。", "li konu potelo mi ita.", 'ja'],
    ["人は社会的動物である。", "mana pio sosie anuma.", 'ja'],
    ["それは肉体的に無理だよ。", "li pisiti pio unele.", 'ja'],
    ["ほっとしました。", "pasu pio lelike.", 'ja'],
    ["それを聞いてほっとした。", "pasu oo li, e pasu pilo lelita.", 'ja'],
    ["わくわくする試合だった。", "pasu pio emise maka.", 'ja'],
    ["わくわくしている。", "pio ekuse.", 'ja'],
    ["彼は太りすぎよ。", "li pio osele.", 'ja'],
    ["水は生命に不可欠です。", "jeta pio eseke tote liwa.", 'ja'],
    ["彼はその音にいらいらしていた。", "li pasu pio iliwe tote teliu souna.", 'ja'],
    ["事故は避けられない。", "kani no ajio akika.", 'ja'],
    ["トムは悲観的だ。", "Tomu pio pesime.", 'ja'],
    ["兄は今、失業中です。", "pulata naui pio uteme.", 'ja'],
    ["この卵は腐っている。", "iliu eka pio lotene.", 'ja'],
    ["個人的には、好きじゃない。", "pelusi no pio suke.", 'ja'],
    ["彼女は裸足で歩いた。", "li paleki pasu wako.", 'ja'],
    ["ロケットは順調に上昇した。", "lokaka sumuki pasu limo.", 'ja'],
    ["万事順調だ。", "sumuki konu atapo eja.", 'ja'],
    ["すべて順調に進んでいる。", "sumuki konu atapo eja.", 'ja'],
    ["ドライバーを貸して。", "lenuto wikila!", 'ja'],
    ["タクシーのドライバーと話した。", "pasu toko witute takuta wikila.", 'ja'],
    ["害はない。", "aluwa no alo.", 'ja'],
    ["彼は危険に気づいた。", "li pasu noto losa.", 'ja'],
    ["自由に話してください。", "pilisu, pupi toko!", 'ja'],
    ["彼女は幸福に暮らした。", "li api pasu tuwelo.", 'ja'],
    ["彼は自由に慣れていない。", "li konu no atijo tote jilita.", 'ja'],
    ["平和に貢献した。", "pasu nonulo tote eiwa.", 'ja'],
    ["健康に注意しなさい。", "puajo tote ilapa!", 'ja'],
    ["それは健康に良い。", "li pio kute tote ilapa.", 'ja'],
    ["睡眠は健康に必要だ。", "neona pio nese tote ilapa.", 'ja'],
    ["困難に打ち勝つ。", "wino mipika.", 'ja'],
    ["安全に注意してください。", "pilisu, puajo tote sapa!", 'ja'],
    ["健康に害がある。", "aluwa alo atute ilapa.", 'ja'],
    ["たばこは健康に悪い。", "topaka pio male tote ilapa.", 'ja'],
    ["兄は失業中だ。", "pulata pio uteme.", 'ja'],
    ["彼女は失業している。", "li pio uteme.", 'ja'],
    ["彼は太りすぎだ。", "li pio osele.", 'ja'],
    ["興奮する映画だった。", "pasu pio emise mupa.", 'ja'],
    ["いらいらする。", "pio iliwe.", 'ja'],
    ["毎朝ジョギングする。", "soto epule mola.", 'ja'],
    ["彼はジョギングをしている。", "li konu soto.", 'ja'],
    ["彼は不注意だ。", "li pio kalile.", 'ja'],
    ["彼は不注意な人だ。", "li pio kalile mana.", 'ja'],
    ["単なる個人的意見です。", "onuli pio pesuse poka.", 'ja'],
    ["勉強は順調にいっています。", "sutukona sumuki konu atapo.", 'ja'],
    ["イメージを変えたい。", "wonuto tasona imaka.", 'ja'],
    ["Tom currently lives in Boston.", "Tomu naui lipo atute Posutonu.", 'en'],
    ["I'm convinced he is right.", "li seluti pio kolete.", 'en'],
    ["There is a lack of water.", "jeta soloka alo.", 'en'],
    ["She's motivated.", "li oto motawa.", 'en'],
    ["Is anything bothering you?", "sema konu potelo tu ka?", 'en'],
    ["He lacked courage.", "li pasu no oto kukaka.", 'en'],
    ["They lack money.", "lisu no oto mopa.", 'en'],
    ["名刺をください。", "pilisu, eno jesina tote mi!", 'ja'],
    ["Can I have your business card?", "mi kani oto tu jesina ka?", 'en'],
  ];
  for (const [text, want, lang] of rows) {
    const r = translator.translate(text, lang);
    assert.equal(r.logi, want, text);
    assert.deepEqual(r.unknown, [], text);
  }
});

test('提案063: ひらがなの切れ端・強調の文・言いかえの表・英語の決まった言い方と、第40弾', () => {
  const rows = [
    ["母は私に早く帰るよう頼んだ。", "mama pasu tano mi sati ewi letulo.", 'ja'],
    ["地図がなかったら、道に迷う。", "ipu mapa no alo, luso loka.", 'ja'],
    ["傘がなければ、濡れるだろう。", "ipu umuta no alo, li putu pekomo wete.", 'ja'],
    ["土曜日ごとに母に電話する。", "pono mama onute satuka epule wika.", 'ja'],
    ["ひと晩考えた。", "pasu kanao ose naita.", 'ja'],
    ["十年ぶりに故郷に帰った。", "pusi pasu letulo aputi pa pulu ila tote ojema.", 'ja'],
    ["一週間につき三回走る。", "lano pa wika te taima.", 'ja'],
    ["名前の書きかたを習った。", "pasu liluno aua kako nema ka.", 'ja'],
    ["何を買おうか迷っています。", "kani no poso sati puo wata ka.", 'ja'],
    ["試合は中止することにした。", "pasu poso kanukona maka.", 'ja'],
    ["歩くほうが健康のためだ。", "wakona pio moli kute tote ilapa.", 'ja'],
    ["待つしか方法がなかった。", "masi pasu mato.", 'ja'],
    ["佐藤先生、おはようございます。", "kute mola. Sato titusa.", 'ja'],
    ["みんなで一緒に帰った。", "ewa tuki pasu letulo.", 'ja'],
    ["未来はどうなるのだろう。", "wata putu apo inute tata ka?", 'ja'],
    ["彼女は七十歳で死んだ。", "li pasu taio atute se pulu ila.", 'ja'],
    ["その本を書いたのはトムだ。", "mana ta li pasu kako teliu pupa pio Tomu.", 'ja'],
    ["彼は海に囲まれた島に住んでいる。", "li lipo atute aila ta somena pasu sulono ta witute sia.", 'ja'],
    ["もう寝る時間だ。", "naui pio taima pote neona.", 'ja'],
    ["彼には歌う才能がある。", "talela alo pote sinona tote li.", 'ja'],
    ["私に気付かれずに彼は出て行った。", "wailu mi no mo, li pasu lepo.", 'ja'],
    ["彼は流れに逆らって泳いだ。", "li pasu suwimo amete wuwika.", 'ja'],
    ["彼は何でも知っているかのように話す。", "kasolu li mo aja, li toko.", 'ja'],
    ["部屋はごみだらけだ。", "luma pio pule witute tutasa.", 'ja'],
    ["ご協力いただきありがとうございます。", "mi tanako tu pote kupika.", 'ja'],
    ["この機械には修理が必要と思う。", "omo iliu masina konu nijo pikusona.", 'ja'],
    ["壁に絵がたくさんかかっている。", "mene pika alo atute wala.", 'ja'],
    ["イタリア語でも話せますか。", "kani toko atute Itali lanua ka?", 'ja'],
    ["彼は先月帰国した。", "li pasu letulo tote kanuta sese monata.", 'ja'],
    ["彼女は帰国しなかった。", "li pasu no letulo tote kanuta.", 'ja'],
    ["彼は就職しなかった。", "li pasu no ojopo soja.", 'ja'],
    ["父は毎日通勤しています。", "pama konu iko tote soja epule teia.", 'ja'],
    ["彼女は出産した。", "li pasu sapono silupa.", 'ja'],
    ["本を返却してください。", "pilisu, letulo pupa!", 'ja'],
    ["ネコが好きだ。", "kata pio suke.", 'ja'],
    ["容易な問題だ。", "pio ise pulopa.", 'ja'],
    ["妙な音がした。", "pasu oo sutape souna.", 'ja'],
    ["急に停車した。", "sukeni pasu sutopo.", 'ja'],
    ["食事中に電話が鳴った。", "tela pasu lijo petute mipa.", 'ja'],
    ["仕事をやめたい。", "wonuto alujona soja.", 'ja'],
    ["郵便配達人が来た。", "josata pasu komo.", 'ja'],
    ["彼は言い訳をした。", "li pasu topo ekuna.", 'ja'],
    ["空腹だ。", "pio unupe.", 'ja'],
    ["その話は悲劇だ。", "teliu taluka pio tajeka.", 'ja'],
    ["彼は私をちらっと見た。", "li pasu kelano mi.", 'ja'],
    ["この桃は熟している。", "iliu wisa pio lite.", 'ja'],
    ["This is good news.", "iliu pio kute nota.", 'en'],
    ["They are important people.", "lisu pio mene ime mana.", 'en'],
    ["We took turns driving.", "misu pasu tulao inute jewuna.", 'en'],
    ["They entered the room one after another.", "lisu pasu enato luma inute jewuna.", 'en'],
    ["He asked when she would come.", "li pasu asuko li putu komo atute wena ka.", 'en'],
    ["Why she left is a mystery.", "awa no mo li waia pasu lepo ka.", 'en'],
    ["Who broke it is a mystery.", "awa no mo kua pasu puleko li ka.", 'en'],
    ["No other lake is as big as this.", "iliu pio mosi lase lama.", 'en'],
    ["It's time you went to bed.", "li pio taima ta tu neo ta.", 'en'],
    ["There is no place like home.", "usa pio mosi kute pupaka.", 'en'],
    ["Hello, Mr. Brown.", "kelosu. Pulaunu.", 'en'],
    ["How soon will he be back?", "li putu letulo atute wena ka?", 'en'],
    ["The last person to leave was Tom.", "Tomu pasu lepo aputi ewa.", 'en'],
    ["Goodness knows where he went.", "awa no mo li pasu iko tote wela ka.", 'en'],
    ["What on earth are you doing?", "tu konu topo wata ka?", 'en'],
    ["Oil is of great use to us.", "oila peli pio use tote misu.", 'en'],
    ["This book is not worth reading.", "iliu pupa no oto woleta pote lotona.", 'en'],
    ["He speaks almost no English.", "li elumi no toko emula.", 'en'],
    ["I haven't said goodbye yet.", "mi jeti pinu no juo jaluja.", 'en'],
    ["If you need a pen, I'll lend you one.", "ipu tu nijo pena, mi putu lenuto pena tote tu.", 'en'],
    ["She likes how he talks.", "li laiko weia ta li toko ta.", 'en'],
    ["Is Tom joking?", "Tomu konu juo joka ka?", 'en'],
    ["The house is in need of repair.", "usa nijo pikusona.", 'en'],
    ["That sound is driving me crazy.", "teliu souna konu koso mi kuluse.", 'en'],
    ["I had a hard time finding the station.", "li pasu pio tipike pote mi pote painona sutea.", 'en'],
    ["She is leaving for Canada tomorrow.", "li konu tepato tote Kanata moloa.", 'en'],
    ["The question took me by surprise.", "kuwea pasu suluto mi.", 'en'],
    ["Where is the restroom?", "toiwa alo atute wela ka?", 'en'],
    ["He was run over by a truck.", "tuloka pasu io li.", 'en'],
    ["Her grandchildren are cute.", "mene li kuluna pio kupe.", 'en'],
    ["Tom looked drowsy.", "Tomu pasu simo sulite.", 'en'],
    ["The house burned down completely.", "usa komuti pasu pupuno.", 'en'],
    ["The priest blushed.", "wapisa pasu wumuso.", 'en'],
    ["He made an excuse.", "li pasu meko ekuna.", 'en'],
    ["This peach is ripe.", "iliu wisa pio lite.", 'en'],
    ["一晩泊まった。", "pasu lotuko ose naita.", 'ja'],
    ["たばこをやめたい。", "wonuto alujona sumokona.", 'ja'],
  ];
  for (const [text, want, lang] of rows) {
    const r = translator.translate(text, lang);
    assert.equal(r.logi, want, text);
    assert.deepEqual(r.unknown, [], text);
  }
});

test('提案064: 活用と文末の形・副詞の入った節・言いかえの追加', () => {
  const rows = [
    ["2013 is the year when I was born.", "mi pasu poleno inute ila to mipulu ni kupulu pa pulu te.", 'en'],
    ["Are you sure he can come?", "tu suli omo li kani komo ka?", 'en'],
    ["Be my guest.", "pilisu, pupi juso li!", 'en'],
    ["Beyond that I cannot help you.", "mi kani no elupo tu moli tanute teliu.", 'en'],
    ["But now, nothing is left for me.", "patu mi naui oto noka.", 'en'],
    ["Did you see him that day?", "tu pasu sio teliu teia tote li ka?", 'en'],
    ["Do not direct the gun to me.", "no tileko kuja tote mi!", 'en'],
    ["Do your best in everything.", "sunupo inute eja!", 'en'],
    ["Do your best.", "sunupo!", 'en'],
    ["Don't aim your gun at me.", "no emo tu kuja atute mi!", 'en'],
    ["Don't get your hopes up too much.", "tui no anino!", 'en'],
    ["Hanako usually walks to school.", "Anako usui wako tote sukula.", 'en'],
    ["He caught sight of a deer.", "li pasu sio tena.", 'en'],
    ["He didn't meet the standards.", "li pasu no liwo mene satana.", 'en'],
    ["He felt ill at ease.", "li nelupi pasu pilo.", 'en'],
    ["He grew up to be a great scientist.", "li pasu kulo, e li pasu pekomo kulipe ninota.", 'en'],
    ["He has a straight-A report card.", "li oto mene peli kute kutata.", 'en'],
    ["He has a strong will.", "li oto tulone wiluma.", 'en'],
    ["He is afraid to know the results.", "li pio apupe pote mona mene leta.", 'en'],
    ["He made it from plums.", "li pasu meko li pulomute mene julula.", 'en'],
    ["He put on airs in her presence.", "li pulai pasu akito atute li pukona.", 'en'],
    ["He said nothing as to money.", "li pasu juo noka paute mopa.", 'en'],
    ["He settled down in Tokyo.", "li pasu sutato lipona atute Tokio.", 'en'],
    ["He shan't go there.", "li teli putu no iko.", 'en'],
    ["He talks a lot.", "li meni toko.", 'en'],
    ["He was destined never to see his wife again.", "li kani nepi aki pasu sio li waipa.", 'en'],
    ["He was educated at a public school.", "li pasu sutuko atute pape sukula.", 'en'],
    ["He was immersed in the puzzle.", "li pasu pio asuse inute jusela.", 'en'],
    ["He was sick from eating too much.", "li pasu pio sike, pikosu li tui pasu ito.", 'en'],
    ["He was silent for quite a while.", "li pasu pio kue lote taima.", 'en'],
    ["He was surrounded by a crowd of pressmen.", "somena pasu sulono li atute mene lopola.", 'en'],
    ["He went to school on foot.", "li pasu wako tote sukula.", 'en'],
    ["Hearing the news, he jumped out of his chair.", "wenute li pasu oo nota, li pasu jupo pulomute li sila.", 'en'],
    ["Hiroko quickly left.", "Iloko pasuti pasu lepo.", 'en'],
    ["How many times a month do you write home?", "tu aua opi kako ituse monata tote usa ka?", 'en'],
    ["How they found it is a secret.", "awa no mo lisu aua pasu paino li ka.", 'en'],
    ["I acknowledge my mistake.", "mi awumo mi misupa.", 'en'],
    ["I advertised my car for sale.", "mi pasu juo mi putu selo mi kala.", 'en'],
    ["I can go there on foot.", "mi kani teli wako.", 'en'],
    ["I couldn't wait to see her.", "mi leai pasu wonuto siona li.", 'en'],
    ["I gave him what money I had.", "mi pasu kipo epule mopa ta mi pasu oto ta tote li.", 'en'],
    ["I had to cancel the plan.", "mi masi pasu kanuko puloa.", 'en'],
    ["I have no more money.", "mi no oto moli mopa.", 'en'],
    ["I heard from Tom.", "mi pasu leso sita pulomute Tomu.", 'en'],
    ["I never saw such a thing.", "mi nepi pasu sio suse sina.", 'en'],
    ["I read a passage from the book.", "mi loto patala pulomute pupa.", 'en'],
    ["I see you every now and then.", "mi somi sio tu.", 'en'],
    ["I shudder to think of it.", "mi pio apupe, wenute mi omo paute li.", 'en'],
    ["I spend a lot of time listening to music.", "mi opi enuso oona musa.", 'en'],
    ["I spent most of the day reading.", "mi elumi loto ose teia.", 'en'],
    ["I spent the day reading.", "mi pasu peno teia atute lotona.", 'en'],
    ["I think it hard for him to win.", "mi omo li pio aluke pote li pote winona.", 'en'],
    ["I took up tennis a few months ago.", "mi pasu sutato tenisa sepele monata pipolu.", 'en'],
    ["I warned you not to do so, didn't I?", "mi pasu juo tu sati no topo teliu.", 'en'],
    ["I was about to leave.", "mi suni pasu lepo.", 'en'],
    ["I was not able to sleep.", "mi kani pasu no neo.", 'en'],
    ["I was still wrong.", "mi jeti pasu pio lone.", 'en'],
    ["I was wondering when she would come.", "mi pasu omo li putu komo atute wena ka.", 'en'],
    ["I went to bed at 10 p.m. last night.", "mi pasu neo sese naita atute ula pa pulu atute naita.", 'en'],
    ["I will take part in the game.", "mi putu joino kema.", 'en'],
    ["I'd like to book a single room.", "mi wonuto topona losela pote luma pote pa mana.", 'en'],
    ["I'd like to book a table for two.", "mi wonuto topona losela pote tepa pote to mana.", 'en'],
    ["I'm cool with that.", "teliu pio oke.", 'en'],
    ["I'm out of gas.", "mi no oto kaja.", 'en'],
    ["In 1970, this song was popular.", "iliu soma pasu pio popule inute ila pa mipulu ja kupulu se pulu.", 'en'],
    ["Is anyone looking?", "somena konu sio ka?", 'en'],
    ["It costs 2,000 yen.", "li kosuto to mipulu jena.", 'en'],
    ["It is better to be alone.", "piona aloni pio moli kute.", 'en'],
    ["It is good to be rich.", "piona lise pio kute.", 'en'],
    ["It is hard to be honest.", "piona one pio tipike.", 'en'],
    ["It is not easy to be honest.", "piona one no pio ise.", 'en'],
    ["It is not right to lie.", "juona lija no pio kolete.", 'en'],
    ["It seems like a fraud.", "li simo kasolu numota.", 'en'],
    ["It sounds like a fraud.", "li simo kasolu numota.", 'en'],
    ["It was a day like any other.", "li pasu pio nome teia.", 'en'],
    ["It was a great privilege working with you.", "mi peli pasu pio ape, pikosu mi woko witute tu.", 'en'],
    ["It was nice to be home.", "piona atute usa pasu pio naise.", 'en'],
    ["It was worth the time.", "li pasu oto woleta pote jusona taima.", 'en'],
    ["It's about the size of an egg.", "li pio seme lase tote eka.", 'en'],
    ["It's time to take my pills.", "li pio taima tote talina metisa.", 'en'],
    ["It's too bad we're not out fishing.", "li pio sae, pikosu misu no pio nisina.", 'en'],
    ["Ken usually walks to school.", "Kenu usui wako tote sukula.", 'en'],
    ["Kimura has never seen it.", "Kimula nepi pinu sio li.", 'en'],
    ["Let's get everything fixed here and now.", "misu naui pikuso eja!", 'en'],
    ["Let's go skiing.", "misu iko pote mukia!", 'en'],
    ["Like two years?", "luwi to ila ka?", 'en'],
    ["Make your body strong while you are young.", "koso tu pota tulone, wailu tu pio jowe!", 'en'],
    ["Masako always cooks dinner.", "Masako aloi kuko tinepa.", 'en'],
    ["Masako always walks to school.", "Masako aloi wako tote sukula.", 'en'],
    ["Masako often walks to school.", "Masako opi wako tote sukula.", 'en'],
    ["Masako usually cooks dinner.", "Masako usui kuko tinepa.", 'en'],
    ["Masako usually walks to school.", "Masako usui wako tote sukula.", 'en'],
    ["Masako usually walks.", "Masako usui wako.", 'en'],
    ["Masako walks to school.", "Masako wako tote sukula.", 'en'],
    ["Masako walks to work every day.", "Masako wako tote soja epule teia.", 'en'],
    ["May I call on you some day?", "mi kani someti wiso tu ka?", 'en'],
    ["Mike often helps me.", "Maiku opi elupo mi.", 'en'],
    ["My brother is an engineer.", "mi pulata pio enina.", 'en'],
    ["My father is a banker.", "mi pama pio puka wolupa.", 'en'],
    ["Never mind.", "no kelo!", 'en'],
    ["None of the passengers escaped injury.", "somena pasu ato epule tasena.", 'en'],
    ["Please advise me what to do.", "pilisu, juo sati topo wata ka tote mi!", 'en'],
    ["Please move your car out of here.", "pilisu, mujo tu kala pulomute ili!", 'en'],
    ["Press here to increase the volume.", "ili pupeso, ipu tu wonuto kosona souna lase!", 'en'],
    ["Press here to stop.", "ili pupeso, ipu tu wonuto sutopona!", 'en'],
    ["She dreamed that she was a princess.", "li pasu tulimo li pasu pio nuwiwa.", 'en'],
    ["She hung up her coat.", "li pasu awo li kuta.", 'en'],
    ["She is an experienced nurse.", "li pio nulusa witute mene ekesa.", 'en'],
    ["She is dressed like a bride.", "li simo petita.", 'en'],
    ["She was fired from her job last week.", "somena pasu tasumo li pulomute li soja sese wika.", 'en'],
    ["She will probably not come.", "li puloki putu no komo.", 'en'],
    ["She works as hard as her brothers.", "li woko seme aluki tote mene li pulata.", 'en'],
    ["She's better at it than I am.", "li pio moli kute tanute mi atute li.", 'en'],
    ["Such a thing can be done.", "somena kani topo suse sina.", 'en'],
    ["That was the year that he died.", "teliu pasu pio ila ta li pasu taio ta.", 'en'],
    ["That's your problem, not mine.", "teliu pio tu pulopa. li no pio mi sina.", 'en'],
    ["The 1990's saw various incidents.", "mene pakie isesa pasu alo inute luwi pa mipulu ja kupulu ja pulu.", 'en'],
    ["The boy is bad.", "poa pio male.", 'en'],
    ["The cat lay hidden behind the bushes.", "kata pasu konu ipo peite mene tulia.", 'en'],
    ["The dog shook its tail.", "tuka pasu suwuno li kila.", 'en'],
    ["The electric car is quiet.", "eleme kala pio kue.", 'en'],
    ["The fire got out of control.", "somena kani pasu no kono paila.", 'en'],
    ["The parts of the car are expensive.", "kala mene patala pio ekepe.", 'en'],
    ["The party reached the village.", "kijepa pasu liwo pilama.", 'en'],
    ["The plane landed at Narita.", "palana pasu laneto atute Nalita.", 'en'],
    ["The police found no clue.", "kopa pasu no paino wusa.", 'en'],
    ["The sea can be heard from here.", "somena kani oo sia atute ili.", 'en'],
    ["The service in this restaurant is none too fast.", "sepa inute iliu sokuta peli no pio pasute.", 'en'],
    ["The station is situated between the two towns.", "sutea alo petute to tona.", 'en'],
    ["The town is 1,500 meters high.", "tona pio pa mipulu pe kupulu metela inute esa.", 'en'],
    ["The train is about to leave.", "tulena suni lepo.", 'en'],
    ["The trouble is that I have no money.", "pulopa alo. mi no oto mopa.", 'en'],
    ["The village is free from thieves.", "pilama no oto mene tima.", 'en'],
    ["There is no likelihood of his getting well soon.", "li no pio pose ta li suni putu leketo ta.", 'en'],
    ["There is no time like now.", "naui pio mosi kute taima.", 'en'],
    ["They have something in common.", "lisu pio sime.", 'en'],
    ["They met rough seas.", "lisu pasu mito mene lule sia.", 'en'],
    ["This clock is always broken.", "iliu wuta no aloi woko.", 'en'],
    ["This dog minds well.", "iliu tuka polo.", 'en'],
    ["This fault admits of no excuse.", "ekuna no alo pote iliu polosa.", 'en'],
    ["This is how I mastered English.", "mi pasu liluno emula inute iliu weia.", 'en'],
    ["This letter is addressed to you.", "iliu sita alo pote tu.", 'en'],
    ["This road is closed.", "somena kuloso iliu loka.", 'en'],
    ["This street runs due north.", "iliu sutala lano noluna.", 'en'],
    ["This time, it's different.", "li naui pio tipe.", 'en'],
    ["To be kind is important.", "piona kaie pio ime.", 'en'],
    ["To make matters worse, he fell ill.", "li pasu pekomo sike.", 'en'],
    ["Tom and I each ate a couple of bananas.", "pope Tomu e mi pasu ito sepele panama.", 'en'],
    ["Tom and Mary were angry with each other.", "Tomu e Meali mutui pasu pio ane.", 'en'],
    ["Tom skipped class again.", "Tomu aki pasu no iko tote kulasa.", 'en'],
    ["Tom took a deep breath.", "Tomu timi pasu pusijo.", 'en'],
    ["Tom was talking louder than he needed to.", "Tomu tui noii pasu konu toko.", 'en'],
    ["Tomatoes usually cost more.", "mene tomata usui moli kosuto.", 'en'],
    ["Tomoko really likes tea.", "Tomoko leai laiko tia.", 'en'],
    ["Try to make good use of your spare time.", "poni tolo jusona tu ekate taima!", 'en'],
    ["Try your best.", "sunupo!", 'en'],
    ["We appreciate your advice.", "misu pio kupape pote tu atena.", 'en'],
    ["We buy flour from America.", "misu puo wumila pulomute Amelika.", 'en'],
    ["We entered into a serious conversation.", "misu pasu sutato lole kokepa.", 'en'],
    ["We ran out of milk.", "misu naui no oto miluka.", 'en'],
    ["We went out and never returned.", "misu pasu tepato, e misu nepi pasu letulo.", 'en'],
    ["We were out of milk.", "misu pasu no oto miluka.", 'en'],
    ["What do you spend most of your time doing?", "tu usui topo wata ka?", 'en'],
    ["What happened to you two?", "wata pasu apo to tote tu ka?", 'en'],
    ["What is it that makes you think that way?", "wata koso tu tote omona teliu weia ka?", 'en'],
    ["What's it like to be rich?", "mene lise mana aua pilo ka?", 'en'],
    ["Where are you headed?", "tu konu iko tote wela ka?", 'en'],
    ["Why are you taking this medication?", "tu waia konu liko iliu metisa ka?", 'en'],
    ["Why didn't you come?", "tu waia pasu no komo ka?", 'en'],
    ["Why didn't you do it at that time?", "tu waia tapi pasu no topo li ka?", 'en'],
    ["Why didn't you do so?", "tu waia pasu no topo teliu ka?", 'en'],
    ["Would you like some coffee?", "tu wonuto kupa ka?", 'en'],
    ["You can do such a thing.", "tu kani topo suse sina.", 'en'],
    ["You need to be more careful!", "tu masi moli pio kalepe.", 'en'],
    ["Yumi often plays tennis.", "Jumi opi puleo tenisa.", 'en'],
    ["あなたって本当にすばらしい人ね。", "tu leai pio kulipe mana.", 'ja'],
    ["あなたと仕事ができて光栄でした。", "pikosu kani pasu topo soja witute tu, pasu pio kulate.", 'ja'],
    ["あなたの時計では今何時ですか。", "li naui pio wata ula ka?", 'ja'],
    ["あの夜って、トムと一緒にいた？", "tuki pasu alo witute Tomu inute teliu naita ka?", 'ja'],
    ["あんまり期待しすぎないでね。", "meni no topo oka!", 'ja'],
    ["いつ始まるか教えて。", "tituso sutato atute wena ka!", 'ja'],
    ["いとこたちは２、３日中にくるでしょう。", "mene kusina putu komo sepele teia aputi.", 'ja'],
    ["お会いできるのを楽しみにしています。", "api konu mato mitona.", 'ja'],
    ["お腹がぺこぺこだ。", "peli pio unupe.", 'ja'],
    ["お茶が飲みたいと言った。", "pasu juo wonuto likona tia.", 'ja'],
    ["けれども、彼は行った。", "patu li pasu iko.", 'ja'],
    ["このケーキは美味しそう。", "iliu keka simo telise.", 'ja'],
    ["この手紙は君宛てです。", "iliu sita pio sina tote tu.", 'ja'],
    ["この手紙をポストに落としといて。", "tulopo iliu sita tote mejata!", 'ja'],
    ["この暑さは我慢できない。", "kani no ejeto iliu ika.", 'ja'],
    ["この本が高いことは知っている。", "mo iliu pupa pio ile.", 'ja'],
    ["この本を預かってくれませんか。", "tu kani oto iliu pupa ka?", 'ja'],
    ["この歌は1970年ごろ人気があった。", "iliu soma pasu oto popala inute luwi ila pa mipulu ja kupulu se pulu.", 'ja'],
    ["この通りは真北に伸びている。", "iliu sutala konu situlo tote noluna.", 'ja'],
    ["この道は閉まっている。", "iliu loka konu kuloso.", 'ja'],
    ["これはテスト文です。", "iliu pio tesa sena.", 'ja'],
    ["これは彼の本だと思います。", "omo iliu pio li pupa.", 'ja'],
    ["これ買っといて。", "puo iliu!", 'ja'],
    ["ごみを出した。", "pasu tisako tutasa.", 'ja'],
    ["ごみを出そう。", "misu tisako tutasa!", 'ja'],
    ["ご迷惑をお掛けします。", "mi pio moke.", 'ja'],
    ["さらに悪いことに彼は病気になった。", "li motei pasu pekomo sike.", 'ja'],
    ["しゃっくり出てる。", "konu topo ikeka.", 'ja'],
    ["ずっと生きていたいよ。", "suti wonuto wuluwona.", 'ja'],
    ["そこへ歩いて行けます。", "kani wako tote teli.", 'ja'],
    ["その店は私の家の真向かいです。", "teliu sopa pio mi usa pukona.", 'ja'],
    ["その歌の歌詞を思い出せない。", "kani no lekalo teliu soma wota.", 'ja'],
    ["その話を信じてしまうの？", "pinu pipo teliu taluka ka?", 'ja'],
    ["それが何か分からない。", "mi no weko li pio wata ka.", 'ja'],
    ["それが本当かどうか知らない。", "mi no mo li pio tulue ka.", 'ja'],
    ["それはお前の問題で、俺の問題じゃない。", "li pio tu pulopa, patu li no pio mi pulopa.", 'ja'],
    ["それは卵くらいの大きさです。", "li pio seme lase tote eka.", 'ja'],
    ["それは当然でしょう。", "natupi pio li.", 'ja'],
    ["それは疑う余地がない。", "li pio sule.", 'ja'],
    ["それは詐欺のようだ。", "li simo numota.", 'ja'],
    ["それを考えるとぞっとする。", "wenute kanao li, pio apupe.", 'ja'],
    ["それ以上はお役に立てません。", "kani moli no elupo.", 'ja'],
    ["できてますね。", "kani pasu topo.", 'ja'],
    ["できる限りのことはしてみるつもりだ。", "epuli pulao lanona topona.", 'ja'],
    ["とにかく私たちは頑張った。", "misu aniwi pasu sunupo.", 'ja'],
    ["どうすればいいか教えて。", "tituso sati topo wata ka!", 'ja'],
    ["どうやって行くか知っていますか？", "tu mo aua iko ka ka?", 'ja'],
    ["どこに行くか決めた。", "pasu poso iko tote wela ka.", 'ja'],
    ["どちらになさいますか？", "wonuto wata ka?", 'ja'],
    ["なぜ怒ったのか分からない。", "mi no weko waia pio ane ka.", 'ja'],
    ["また授業をサボった。", "aki pasu no iko tote lekika.", 'ja'],
    ["もうくたくただよ。", "oleti peli pio tilete.", 'ja'],
    ["もう寝ろ。", "naui neo!", 'ja'],
    ["よく眠れた？", "kani poni pasu neo ka?", 'ja'],
    ["よく眠れましたか。", "kani poni pasu neo ka?", 'ja'],
    ["わたしの父は銀行員です。", "mi pama pio mana ta li woko atute puka.", 'ja'],
    ["アメリカから小麦粉を買っている。", "konu puo wumila pulomute Amelika.", 'ja'],
    ["カメラを盗られちゃったんだ。", "somena pasu satilo kamela.", 'ja'],
    ["ガス欠です。", "kasosa no alo.", 'ja'],
    ["コーヒーをもっといかがですか。", "moli wonuto kupa ka?", 'ja'],
    ["タクシーを拾って、帰ろう。", "laio takuta, e misu letulo!", 'ja'],
    ["チューリップは今が満開です。", "tunika naui meni konu putumo.", 'ja'],
    ["トムと一緒じゃないわよ。", "tuki no alo witute Tomu.", 'ja'],
    ["トムに知らせろ。", "iniko tote Tomu!", 'ja'],
    ["トムのためなら何だってするよ。", "topo aja pote Tomu.", 'ja'],
    ["トムはプールに飛び込んだ。", "Tomu pasu enato puma.", 'ja'],
    ["トムは君のこと好きじゃないよ。", "Tomu no laiko tu.", 'ja'],
    ["トムは必要以上に大きな声で話していた。", "Tomu pasu konu toko witute peli lase pisa.", 'ja'],
    ["トムは段々よくなっている。", "Tomu kulapi pasu pekomo kute.", 'ja'],
    ["トムは深呼吸をした。", "Tomu timi pasu pusijo.", 'ja'],
    ["トムを好きな人はあまりいない。", "Tomu suke mana meni no alo.", 'ja'],
    ["ドアを開けてもらってもいいですか。", "pilisu, tu kani apelo tola ka?", 'ja'],
    ["バス停は、ここから歩いて5分です。", "puwa sutea alo atute pupaka ta pasu wako pe minuta pulomute ili atute ta.", 'ja'],
    ["パイをもう一ついかがですか。", "oleti wonuto pa jija ka?", 'ja'],
    ["パジャマを着て学校に行った。", "pasu kio nasawa, e pasu iko tote sukula.", 'ja'],
    ["ホットチョコレートが欲しい。", "wonuto ote sokola.", 'ja'],
    ["マジで嬉しい！", "leai pio kulate.", 'ja'],
    ["ワインはブドウから作られる。", "somena meko wona pulomute julawa.", 'ja'],
    ["一人で行くのはいやです。", "ikona aloni pio uwape.", 'ja'],
    ["一人につき二つ食べた。", "ituse mana pasu ito to.", 'ja'],
    ["乗客の誰一人、けがをしていなかった。", "epule tasena pasu konu no leso inila.", 'ja'],
    ["事故はいつ起きましたか。", "akika pasu apo atute wena ka?", 'ja'],
    ["二月には少なくとも三日に一度は雪が降ります。", "sunoa sukati olusi pao inute monata to epule te teia.", 'ja'],
    ["京都へ何度か行った。", "pasu iko tote Kioto sepele taima.", 'ja'],
    ["今回だけは許してください。", "pilisu, naui onuli pokio!", 'ja'],
    ["今夜は上着を持っていったほうがいいですよ。", "sati kalo sakepa tonita.", 'ja'],
    ["今度は、いつ会うことができる？", "kani mito nete taima atute wena ka?", 'ja'],
    ["今日はとても寒い。", "li peli pio kole tuteia.", 'ja'],
    ["他人からの援助をあまりあてにしてはいけない。", "tu masi no lelo tote susuja supona.", 'ja'],
    ["代わり映えのない1日だった。", "pasu pio nome pa teia.", 'ja'],
    ["会議において彼が話した。", "li pasu toko atute kopuka.", 'ja'],
    ["体を強くしなさい。", "koso pota tulone!", 'ja'],
    ["何が起きたの？", "wata pasu apo ka?", 'ja'],
    ["何を買えばいいか分からない。", "mi no weko sati puo wata ka.", 'ja'],
    ["信頼無くして、友情はありえない。", "ipu tukusona no alo, pijina no alo.", 'ja'],
    ["兄は今、外に出ています。", "pulata naui alo atute utuwa.", 'ja'],
    ["兄は学校へでかけた。", "pulata pasu tepato tote sukula.", 'ja'],
    ["兄は技師です。", "pulata pio enina.", 'ja'],
    ["免許の期限が切れた。", "lisepa titija pasu ejumo.", 'ja'],
    ["列車は九時に到着する予定です。", "tulena pulao alimona atute ula ja.", 'ja'],
    ["受付で聞いてご覧なさい。", "oo atute leseka!", 'ja'],
    ["君がそんな風に考えるのはどうしてだい。", "tu waia kanao tote suse wuna ka?", 'ja'],
    ["君は毎日そこへいかなくてはならないのですか。", "tu masi iko tote teli epule teia ka?", 'ja'],
    ["問題は彼が若いことだ。", "pulopa alo. li pio jowe.", 'ja'],
    ["問題は難しい。", "pulopa pio tipike.", 'ja'],
    ["囚人は釈放された。", "somena pasu lipalo numima.", 'ja'],
    ["困ったことは、彼らにお金がないことです。", "pulopa alo. mopa no alo atute lisu.", 'ja'],
    ["地図にも載ってない。", "olusi no alo atute mapa.", 'ja'],
    ["夜明け前が一番暗い。", "tepuwa pukona pio mosi take.", 'ja'],
    ["天気に関係なく、試合をする。", "topo maka atute epule weta.", 'ja'],
    ["子供だって分かる。", "silupa olusi weko.", 'ja'],
    ["子供にでも分かる。", "silupa olusi weko.", 'ja'],
    ["学校に遅れた。", "pasu telo tote sukula.", 'ja'],
    ["学校まで歩いて行った。", "pasu wako tote sukula.", 'ja'],
    ["実際のところ、私は知らない。", "mi akupi no mo.", 'ja'],
    ["家に帰ると安心する。", "wenute letulo tote usa, topo lelita.", 'ja'],
    ["寝ているふりをした。", "pasu puweto konu neo.", 'ja'],
    ["寿司屋に行く。", "iko tote tusa sopa.", 'ja'],
    ["小麦粉をアメリカから買っている。", "konu puo wumila pulomute Amelika.", 'ja'],
    ["少女は魔法のように消えた。", "metana pasu panaso kasolu makita.", 'ja'],
    ["川の流れが早い。", "lipa wuwika pio pasute.", 'ja'],
    ["平気だよ。", "pio oke.", 'ja'],
    ["式は順調に進んだ。", "selema sumuki pasu atapo.", 'ja'],
    ["彼が2週間前に亡くなったって、聞いたよ。", "pasu oo li pasu taio to wika pipolu.", 'ja'],
    ["彼が忙しいことを知っている。", "mo li pio wuje.", 'ja'],
    ["彼が時間どおり来るかどうかは疑わしいと思う。", "teto li komo ka wipate telona.", 'ja'],
    ["彼が来ないと思う。", "omo li no komo.", 'ja'],
    ["彼が来ないのはなぜですか。", "li waia no komo ka?", 'ja'],
    ["彼が来るかどうか疑う。", "teto li komo ka.", 'ja'],
    ["彼が誰だか知らない。", "mi no mo li pio kua ka.", 'ja'],
    ["彼に以前どこかで会った記憶がある。", "upo poluli pasu mito li atute some pupaka.", 'ja'],
    ["彼に任せろ。", "eneno tote li!", 'ja'],
    ["彼に見せろ。", "mowo tote li!", 'ja'],
    ["彼の態度は先生とは違う。", "li itiwa tipelo witute titusa.", 'ja'],
    ["彼はいすから跳び降りた。", "li pasu jupo pulomute sila.", 'ja'],
    ["彼はすばらしい個性を持っている。", "li oto kulipe peluja.", 'ja'],
    ["彼はなんてたくさんの本を持っているんだろう。", "li oto peli mene pupa.", 'ja'],
    ["彼はもう着いたはずだ。", "li sati oleti pasu alimo.", 'ja'],
    ["彼はハンサムで頭もよい。", "li pio piete, e li pio sumae.", 'ja'],
    ["彼は休もうと提案した。", "li pasu juo misu sati lesuno.", 'ja'],
    ["彼は会議に遅れるだろう。", "li putu telo tote kopuka.", 'ja'],
    ["彼は元気かもしれないと言った。", "li pasu juo selu mei pio miwe.", 'ja'],
    ["彼は先生かもしれないと思う。", "omo li mei pio titusa.", 'ja'],
    ["彼は先生になると言った。", "li pasu juo li pekomo titusa.", 'ja'],
    ["彼は先生のはずだと思う。", "omo li sati pio titusa.", 'ja'],
    ["彼は先生らしいと聞いた。", "pasu oo li simo titusa.", 'ja'],
    ["彼は全部食べちゃう。", "li epuli pinu ito.", 'ja'],
    ["彼は勉強しようと言った。", "li pasu juo misu sati sutuko.", 'ja'],
    ["彼は医者になりたいと言った。", "li pasu juo selu wonuto pekomona toka.", 'ja'],
    ["彼は家が恋しいに違いない。", "li masi wonuto letulona tote usa.", 'ja'],
    ["彼は強い意志を持っている。", "li oto tulone wiluma.", 'ja'],
    ["彼は彼女の前で気取って見せた。", "li pasu topo wujita atute li pukona.", 'ja'],
    ["彼は彼女の要求については一言も触れなかった。", "li pasu no juo aja paute li temawa.", 'ja'],
    ["彼は忙しいかもしれないと思う。", "omo li mei pio wuje.", 'ja'],
    ["彼は忙しいことを知っている。", "mo li pio wuje.", 'ja'],
    ["彼は忙しいに違いないと思う。", "omo li masi pio wuje.", 'ja'],
    ["彼は恐ろしい病気にとりつかれた。", "li pasu leso tolite wisisa.", 'ja'],
    ["彼は成長して偉大な科学者になった。", "li pasu kulo, e li pasu pekomo kulipe ninota.", 'ja'],
    ["彼は早く起きた。", "li ewi pasu oko.", 'ja'],
    ["彼は明日は暇でしょう。", "li putu pio lasula moloa.", 'ja'],
    ["彼は映画に行こうと勧めた。", "li pasu juo misu sati iko tote mupa.", 'ja'],
    ["彼は来なかったと思う。", "omo li pasu no komo.", 'ja'],
    ["彼は来るだろうと思う。", "omo li komo.", 'ja'],
    ["彼は来るだろうと言った。", "li pasu juo selu putu komo.", 'ja'],
    ["彼は来るに違いないと思う。", "omo li masi komo.", 'ja'],
    ["彼は来るはずだと言った。", "li pasu juo selu sati komo.", 'ja'],
    ["彼は株式に投資した。", "li pasu ijomo tote nutoka.", 'ja'],
    ["彼は正しくないと思う。", "omo li no pio kolete.", 'ja'],
    ["彼は気立てが良い。", "li pio kaie.", 'ja'],
    ["彼は疲れたと言った。", "li pasu juo selu pio tilete.", 'ja'],
    ["彼は疲れていると言った。", "li pasu juo selu pio tilete.", 'ja'],
    ["彼は病気のふりをした。", "li pasu puweto selu pio sike.", 'ja'],
    ["彼は眠っているふりをしていた。", "li pasu konu puweto selu konu neo.", 'ja'],
    ["彼は知らないふりをする。", "li puweto selu no mo.", 'ja'],
    ["彼は財布からお金を出した。", "li pasu teko mopa pulomute waleka.", 'ja'],
    ["彼は遅れた。", "li pasu telo.", 'ja'],
    ["彼は長い間、だまっていた。", "li pasu pio kue lote taima.", 'ja'],
    ["彼は間違っていると思う。", "omo li pio lone.", 'ja'],
    ["彼らはお昼をすませてから出かけた。", "aputi lisu pino lunusa, lisu pasu tepato.", 'ja'],
    ["彼らは同じに見える。", "lisu simo seme.", 'ja'],
    ["彼を愛しているふりはしない。", "no puweto lopo li.", 'ja'],
    ["彼を愛しているふりをしない。", "no puweto lopo li.", 'ja'],
    ["彼を雇うことに決まった。", "somena pasu poso emukona li.", 'ja'],
    ["彼女に会いたくて仕方がなかった。", "peli pasu wonuto mitona li.", 'ja'],
    ["彼女の親切をあてにするな。", "kaii no lelo li!", 'ja'],
    ["彼女の話が本当かどうか考えた。", "pasu kanao li taluka pio tulue ka.", 'ja'],
    ["彼女はなんて美しいのだろう。", "li peli pio piete.", 'ja'],
    ["彼女はよく授業に遅刻したものだった。", "li opi pasu telo tote lekika.", 'ja'],
    ["彼女は健康を取り戻した。", "li aki pasu ojopo ilapa.", 'ja'],
    ["彼女は来週は忙しいでしょう。", "li putu pio wuje nete wika.", 'ja'],
    ["彼女は歌うのが上手だと思う。", "mi omo li pio sukile atute sinona.", 'ja'],
    ["彼女は涙をぬぐった。", "li pasu wipo tipa.", 'ja'],
    ["彼女は王女になった夢を見た。", "li pasu tulimo nuwiwa.", 'ja'],
    ["彼女は英語を流暢に話す。", "li nuluni toko emula.", 'ja'],
    ["彼女は裕福だけれども、幸福ではない。", "li pio lise, patu li no pio ojina.", 'ja'],
    ["彼女は論争の間眠っているふりをした。", "li pasu puweto selu konu neo wailu elona.", 'ja'],
    ["急げ、さもないと遅れる。", "ulo! ipu no topo li, telo.", 'ja'],
    ["息子は雨の中遊んでるのよ。", "sona konu puleo inute lena.", 'ja'],
    ["手紙を出しましょう。", "misu seno sita!", 'ja'],
    ["授業に遅刻した。", "pasu telo tote lekika.", 'ja'],
    ["教師はすべての生徒を公平に扱うべきだ。", "titusa sati pepi amuto epule punila.", 'ja'],
    ["新しいやつを買った。", "pasu puo nue sina.", 'ja'],
    ["新年おめでとう。", "kute nue ila.", 'ja'],
    ["新聞はそのニュースを報道しなかった。", "nusupa pasu no koneko teliu nota.", 'ja'],
    ["日本の時計は海外でよく売れる。", "somena poni selo Sapanu wuta atute otese kanuta.", 'ja'],
    ["明日は雨が降ると思う。", "mi omo lena pao moloa.", 'ja'],
    ["明日は雨だと思う。", "mi omo pio lena moloa.", 'ja'],
    ["春を待ちわびている。", "konu mato supila tote pusisa.", 'ja'],
    ["昨日はよく眠れました。", "kani poni pasu neo jesutea.", 'ja'],
    ["時々あなたを見掛ける。", "somi sio tu.", 'ja'],
    ["暑さが厳しい。", "ika pio sutete.", 'ja'],
    ["暗いから、足下に気をつけて。", "pikosu pio take, puajo, e wako!", 'ja'],
    ["月曜日は家にいなきゃいけない。", "masi alo atute moputa atute usa.", 'ja'],
    ["木で鳥が鳴いた。", "pata pasu sino atute tulia.", 'ja'],
    ["本を出した。", "pasu teko pupa.", 'ja'],
    ["本屋さんに行った。", "pasu iko tote pupa sopa.", 'ja'],
    ["東京で働いていたことがあります。", "pinu woko atute Tokio.", 'ja'],
    ["東京といえば何を思い浮かべますか？", "kanao wata paute Tokio ka?", 'ja'],
    ["楽しそう。", "li simo enuke.", 'ja'],
    ["母が恋しい。", "wonuto mitona mama.", 'ja'],
    ["水が不足したら植物は育たない。", "ipu jeta no supiko, putana no matulo.", 'ja'],
    ["泥棒は窓から侵入したらしい。", "li simo tima pasu enato pulomute winuta.", 'ja'],
    ["火は手に負えなくなった。", "kani naui no kono paila.", 'ja'],
    ["火事によって家が消えた。", "usa pasu panaso pikosu paila.", 'ja'],
    ["熱を出した。", "pepela pasu alo.", 'ja'],
    ["父は私に本を読もうと言った。", "pama pasu juo misu sati loto pupa tote mi.", 'ja'],
    ["目が見えないって、どんな感じ？", "mana ta li kani no sio aia pilo wata ka?", 'ja'],
    ["着いたら店はもう閉まっていた。", "wenute pasu alimo, sopa oleti pasu kuloso.", 'ja'],
    ["私、あなたの本名、知らないんだけど。", "mi no mo tu tulue nema.", 'ja'],
    ["私の息子は、高校に入学した。", "mi sona pasu enato ile sukula.", 'ja'],
    ["私はどの車を買うか決めあぐねています。", "mi kani no poso puo wata kala ka.", 'ja'],
    ["私は仕事を休んだ。", "mi pasu no iko tote soja.", 'ja'],
    ["私は前に札幌に住んでた事がある。", "mi poluli pinu lipo atute Sapolo.", 'ja'],
    ["私は弟の宿題を手伝う約束をした。", "mi pasu pulomiso selu elupo witute pulata omua.", 'ja'],
    ["私は英語をマスターした。", "mi pasu liluno emula.", 'ja'],
    ["私は計画を中止しなければならなかった。", "mi masi pasu kanuko puloa.", 'ja'],
    ["私達は通例、１日に３回食事をする。", "misu usui ito te taima epule teia.", 'ja'],
    ["空を飛ぶ夢を見た。", "pasu sio tulima ta li pulaio suka.", 'ja'],
    ["窓を開けろ。", "apelo winuta!", 'ja'],
    ["笑いすぎてお腹痛くなってきた。", "pikosu tui lapo, peja pasu pekomo penupe.", 'ja'],
    ["箱を全部出しましょう。", "misu epuli teko peka!", 'ja'],
    ["箱を出した。", "pasu teko peka.", 'ja'],
    ["約束を忘れたりしない。", "no poko pulomisa.", 'ja'],
    ["紙袋をいただけますか。", "pilisu, eno pipa saja tote mi!", 'ja'],
    ["聞こえないふりをするな。", "no puweto no souno!", 'ja'],
    ["腹ぺこだ。", "peli pio unupe.", 'ja'],
    ["自己紹介をお願いします。", "pilisu, toko paute tu!", 'ja'],
    ["荷物を出した。", "pasu seno lukapa.", 'ja'],
    ["行こうと言った。", "pasu juo misu sati iko.", 'ja'],
    ["親には、このことは一切話さなかった。", "iliu sina nepi pasu toko tote palepa.", 'ja'],
    ["誕生日おめでとう！", "ape liluta!", 'ja'],
    ["読んどいた。", "pasu loto.", 'ja'],
    ["誰が来たか知っている。", "mi mo kua pasu komo ka.", 'ja'],
    ["警察は何の手がかりも見つけられなかった。", "kopa kani olusi pasu no paino wata wusa.", 'ja'],
    ["財布を出した。", "pasu teko waleka.", 'ja'],
    ["足元に気をつけて。", "puajo, e wako!", 'ja'],
    ["足元に気をつけて歩いて。", "puajo, e wako!", 'ja'],
    ["足元に注意してください。", "pilisu, puajo, e wako!", 'ja'],
    ["車の部分は高い。", "kala patala pio ile.", 'ja'],
    ["遅れてすみません。", "pikosu pio jame, pio moke.", 'ja'],
    ["部屋がめちゃくちゃだ。", "luma pio telape.", 'ja'],
    ["酒は米から作られる。", "somena meko kikua pulomute laisa.", 'ja'],
    ["銀行はもうあいていますか。", "puka oleti pio apele ka?", 'ja'],
    ["雨がひどく降り始めた。", "lena telapi pasu sutato tesenona.", 'ja'],
    ["雨が降りそう。", "lena simo paona.", 'ja'],
    ["電車が遅れた。", "tulena pasu telo.", 'ja'],
    ["電車が遅れている。", "tulena pio jame.", 'ja'],
    ["電車に遅れた。", "pasu telo tote tulena.", 'ja'],
    ["食べろ。", "ito!", 'ja'],
    ["食事時に客が来た。", "kesuta pasu komo petute mipa.", 'ja'],
    ["駅がどこにあるか知っていますか？", "tu mo sutea alo atute wela ka ka?", 'ja'],
    ["駅はその二つの町の中間にある。", "sutea alo petute teliu to tona.", 'ja'],
    ["高そう。", "li simo ile.", 'ja'],
    ["鳥が楽しそうにさえずっている。", "pata enuki konu sino.", 'ja'],
    ["黙ってて、じゃなきゃ追い出すわよ。", "pio kue! ipu no topo li, ukupo.", 'ja'],
    ["Two apples are left.", "to apa lemeno.", 'en'],
    ["No milk is left.", "miluka no alo.", 'en'],
    ["彼女は歌が上手だと思う。", "mi omo li pio sukile atute soma.", 'ja'],
    ["彼は泳ぐのが好きだと思う。", "mi omo li laiko suwimona.", 'ja'],
    ["He came, and he quickly left.", "li pasu komo, e li pasuti pasu lepo.", 'en'],
    ["He ran, and he often fell.", "li pasu lano, e li opi pasu pao.", 'en'],
    ["I went home, and I never slept.", "mi pasu letulo, e mi nepi pasu neo.", 'en'],
    ["彼はハンサムで背が高い。", "li pio piete, e li pio wawe.", 'ja'],
    ["静かにしてください、さもないと怒ります。", "pilisu, pio kue! ipu no topo li, pekomo ane.", 'ja'],
    ["水なしに人は生きられない。", "ipu jeta no alo, mana kani no wuluwo.", 'ja'],
    ["この部屋は私の部屋と同じ広さです。", "iliu luma pio seme wite tote mi luma.", 'ja'],
    ["彼はなんて不運なのだろう。", "li peli pio ulile.", 'ja'],
    ["もう少しで転びそうになった。", "noki elumi pasu tumupo.", 'ja'],
  ];
  for (const [text, want, lang] of rows) {
    const r = translator.translate(text, lang);
    assert.equal(r.logi, want, text);
    assert.deepEqual(r.unknown, [], text);
  }
});

test('第41弾の語（v0.69）', () => {
  const rows = [
    ["写真家が私の家の写真を取った。", "notosa pasu teko mi usa popa.", 'ja'],
    ["A photographer took a photograph of my house.", "notosa pasu teko mi usa popa.", 'en'],
    ["I've found a golden beetle!", "mi pinu paino kolome piwuja.", 'en'],
    ["それらは西洋の風呂よりずっといいです。", "lisu suti pio moli kute tanute wesupe papa.", 'ja'],
    ["They are much better than Western baths.", "lisu suti pio moli kute tanute mene wesupe papa.", 'en'],
    ["あれがモスクなの？", "teliu pio mosiwa ka?", 'ja'],
    ["Is that a mosque?", "teliu pio mosiwa ka?", 'en'],
    ["刺青があるの？", "jaka alo ka?", 'ja'],
    ["Do you have a tattoo?", "tu oto jaka ka?", 'en'],
    ["象は猟師に殺された。", "somena pasu kilo eleka atute unuta.", 'ja'],
    ["The elephant was killed by the hunter.", "unuta pasu kilo eleka.", 'en'],
    ["The owner sold the building for what he wanted.", "onela pasu selo nuila pote sina ta li pasu wonuto ta.", 'en'],
    ["最小限度の世話で、立派に育つ植物もある。", "putana ta li suputi matulo miwiwa atute kelona olusi alo.", 'ja'],
    ["トマトソースって、体にいいの？", "tomata nona pio kute tote pota ka?", 'ja'],
    ["Is tomato sauce healthy?", "tomata nona pio ilupe ka?", 'en'],
    ["ロケットは月を回る軌道に乗っている。", "lokaka konu laio oluta ta li sukino muna.", 'ja'],
    ["The rocket is in orbit around the moon.", "lokaka alo inute oluta ilate muna.", 'en'],
    ["ボブはいろいろな種類の木の実を見つけた。", "Popu pasu paino pakie sola nusa.", 'ja'],
    ["Bob found various kinds of nuts.", "Popu pasu paino nusa mene pakie sola.", 'en'],
    ["You have missed an important clue.", "tu pinu miso ime wusa.", 'en'],
    ["What are the origins of the Olympics?", "Olimupikusu olipa pio wata ka?", 'en'],
    ["Each individual is different.", "ituse inota pio tipe.", 'en'],
    ["The exception proves the rule.", "ekula luloko lula.", 'en'],
    ["彼はまだ意識を回復していない。", "li jeti pinu no leketo wonila.", 'ja'],
    ["He has not yet recovered consciousness.", "li jeti pinu no leketo wonila.", 'en'],
    ["Slaves find power in religion.", "mowapa paino paua inute lilika.", 'en'],
    ["The bullet glanced off the target.", "nepeta pasu kelano otate talosa.", 'en'],
    ["私たちは銀河に住んでいます。", "misu lipo atute nawaka.", 'ja'],
    ["We live in a galaxy.", "misu lipo inute nawaka.", 'en'],
    ["彼はテレビの音量を大きくした。", "li pasu koso tipia wopuwa lase.", 'ja'],
    ["He turned up the volume on the television.", "li pasu emepo wopuwa onute tipia.", 'en'],
    ["Singapore's Central Fund provides pensions.", "Sinukapolu senune nunula kunano menika.", 'en'],
    ["冬でもなおアスパラガスが食べられる。", "asuka kani olusi puluni ito inute winapa.", 'ja'],
    ["You can still get asparagus in the winter.", "tu kani jeti leso asuka inute winapa.", 'en'],
    ["彼はハーバードの生物学教授だ。", "li pio Apato piola mupopa.", 'ja'],
    ["He's a professor of biology at Harvard.", "li pio piola mupopa atute Apato.", 'en'],
    ["Olive oil is extracted from olives.", "somena ekino olita oila pulomute olita.", 'en'],
    ["私たちの中にスパイがいると彼は信じている。", "li pipo jusa alo inute misu.", 'ja'],
    ["He believes that there is a spy among us.", "li pipo jusa alo emote misu.", 'en'],
    ["私は規則的な生活をしています。", "mi konu topo lekeke lipasa.", 'ja'],
    ["I lead a regular life.", "mi lito lekeke liwa.", 'en'],
    ["Let's pretend we're aliens.", "misu puweto misu pio alina!", 'en'],
    ["ドライバーは車を加速させた。", "wikila pasu koso kala tote akusona.", 'ja'],
    ["The driver accelerated his car.", "tulapa pasu akuso li kala.", 'en'],
    ["昨日の日食見た？", "pasu sio jesutea ekuwa ka?", 'ja'],
    ["Did you see the eclipse yesterday?", "tu pasu sio ekuwa jesutea ka?", 'en'],
    ["彼は私にウインクした。", "li pasu winuno tote mi.", 'ja'],
    ["He gave me a wink.", "li pasu kipo winunona tote mi.", 'en'],
    ["He majors in modern literature.", "li masopo inute motele lita.", 'en'],
    ["サミは喘息だったんだ。", "Sami pasu pio asuma.", 'ja'],
    ["Sami had asthma.", "Sami pasu oto asuma.", 'en'],
    ["大使は戻りました。", "amuma pasu letulo.", 'ja'],
    ["The ambassador has returned.", "amuma pinu letulo.", 'en'],
    ["熱意は移る。", "enuka mujo.", 'ja'],
    ["トムは典型的なイギリス人だ。", "Tomu pio tipepe Pulitenu mana.", 'ja'],
    ["Tom's a typical Englishman.", "Tomu pio tipepe Enukulisumanu.", 'en'],
    ["私の個人的な問題に干渉しないで下さい。", "pilisu, no iwimo tote mi pesuse pulopa!", 'ja'],
    ["彼はなんて不運なのだろう。", "li peli pio ulile.", 'ja'],
    ["How unlucky he is.", "li pio aua ulile ka.", 'en'],
    ["そこでは台風が秋に頻繁に起こっている。", "tipuma teli puneti konu apo inute otuna.", 'ja'],
    ["Typhoons are frequent there in fall.", "mene tipuma teli pio punete inute otuna.", 'en'],
  ];
  for (const [text, want, lang] of rows) {
    const r = translator.translate(text, lang);
    assert.equal(r.logi, want, text);
    assert.deepEqual(r.unknown, [], text);
  }
});

test('提案065: 日本語の複合動詞の言いかえ', () => {
  const rows = [
    ["彼は部屋に取り残された。", "somena pasu lipipo li atute luma.", 'ja'],
    ["古い橋が取り壊された。", "somena pasu puleko ole pumita.", 'ja'],
    ["彼女は健康を取り戻した。", "li aki pasu ojopo ilapa.", 'ja'],
    ["兄はケーキを三つに切り分けた。", "pulata pasu kato keka tote te.", 'ja'],
    ["彼は手紙を引き裂いた。", "li pasu tipo sita.", 'ja'],
    ["馬が柵を飛び越えた。", "oluwa pasu ewuno peneka.", 'ja'],
    ["彼女は突然泣き出した。", "li suteni pasu sutato kulaiona.", 'ja'],
    ["彼は家から飛び出した。", "li pasu lepo pulomute usa.", 'ja'],
    ["私は彼を追い越した。", "mi pasu opono li.", 'ja'],
    ["彼女は一人で町を歩き回った。", "li aloni pasu wako tona.", 'ja'],
    ["父はいつも本を持ち歩いている。", "pama aloi konu kalo pupa.", 'ja'],
    ["誰かが戸を押し開けた。", "somena pasu apelo tola.", 'ja'],
  ];
  for (const [text, want, lang] of rows) {
    const r = translator.translate(text, lang);
    assert.equal(r.logi, want, text);
    assert.deepEqual(r.unknown, [], text);
  }
});

test('提案065b: 日本語のよく出る言い方', () => {
  const rows = [
    ["この辞書って新しい？", "iliu tikupa pio nue ka?", 'ja'],
    ["赤ん坊はぐっすり眠っている。", "pepa timi konu neo.", 'ja'],
    ["昨日、駅で先生にばったり会った。", "akasi pasu mito titusa atute sutea jesutea.", 'ja'],
    ["彼女はちっとも疲れていない。", "li komuti no pio tilete.", 'ja'],
    ["この橋はかつて赤かった。", "iliu pumita poluli pasu pio lete.", 'ja'],
    ["牛乳を買い忘れた。", "pasu poko puona miluka.", 'ja'],
    ["私たちは少しずつ歩いた。", "misu suloi pasu wako.", 'ja'],
    ["彼はこの仕事に専念した。", "li pasu ponuso tote iliu soja.", 'ja'],
    ["弟はまだ独身です。", "pulata jeti no malo.", 'ja'],
    ["彼女は京都出身です。", "li pasu komo pulomute Kioto.", 'ja'],
    ["その問題をすぐに処理してください。", "pilisu, suni soluko teliu pulopa!", 'ja'],
    ["兄は三十分遅れで着いた。", "pulata leti pasu alimo te pulu minuta.", 'ja'],
    ["東京へようこそ。", "misu weluko tu atute Tokio.", 'ja'],
    ["私は両方とも好きだ。", "mi laiko iliu mene sina.", 'ja'],
    ["姉は犬と共に暮らしている。", "sula tuki konu tuwelo witute tuka.", 'ja'],
    ["彼は切手を買いに郵便局に行った。", "li pasu iko tote posa pote puona sutima.", 'ja'],
    ["バスは何時に出ますか。", "puwa tepato atute wata ula ka?", 'ja'],
    ["この机、穴があいてるよ。", "ola alo iliu tesuka.", 'ja'],
    ["父は毎週、週末に魚を釣る。", "pama anepo tosa inute wikepa epule wika.", 'ja'],
    ["彼はもう来るまい。", "li oleti putu no komo.", 'ja'],
    ["彼女は笑うまいとした。", "li pasu poso no lapona.", 'ja'],
    ["時間の無駄遣いだ。", "pio taima wasupa.", 'ja'],
    ["彼の話は疑いの余地がない。", "li taluka pio sule.", 'ja'],
    ["あなたのおっしゃるとおりです。", "tu pio kolete.", 'ja'],
    ["お金があればなあ。", "ipu mopa alo, pio kute.", 'ja'],
    ["ここではどのような本を売っていますか。", "ili konu selo wata pupa ka?", 'ja'],
    ["彼は病院の前でじっと待っていた。", "li pasu konu mato atute osa pukona.", 'ja'],
    ["どちらでもいいです。", "no kelo.", 'ja'],
    ["この仕事では早く寝られない。", "kani ewi no neo atute iliu soja.", 'ja'],
    ["私はそうは考えない。", "mi no omo li.", 'ja'],
  ];
  for (const [text, want, lang] of rows) {
    const r = translator.translate(text, lang);
    assert.equal(r.logi, want, text);
    assert.deepEqual(r.unknown, [], text);
  }
});

test('提案065c: 英語の熟語', () => {
  const rows = [
    ["She is aware of the problem.", "li mo pulopa.", 'en'],
    ["They were not aware of the danger.", "lisu pasu no mo losa.", 'en'],
    ["My brother is dependent on his wife.", "mi pulata tepepo onute li waipa.", 'en'],
    ["He was reluctant to help us.", "li pasu no wonuto elupona misu.", 'en'],
    ["Children are apt to forget things.", "mene silupa opi poko mene sina.", 'en'],
    ["We are short of water.", "misu no oto nipe jeta.", 'en'],
    ["I got acquainted with her in Tokyo.", "mi pasu mito li atute Tokio.", 'en'],
    ["The music kept us awake.", "misu kani pasu no neo pikosu musa.", 'en'],
    ["She came close to falling.", "li elumi pasu pao.", 'en'],
    ["He lost his temper again.", "li aki pasu pekomo ane.", 'en'],
    ["Her work leaves nothing to be desired.", "li woka pio peline.", 'en'],
    ["The twins look alike.", "mene tuwina pio sime.", 'en'],
    ["A new problem came up.", "nue pulopa pasu emepo.", 'en'],
    ["The bell went off.", "lela pasu lijo.", 'en'],
    ["He presented her with a ring.", "li pasu kipo lina tote li.", 'en'],
    ["Our school dates back to 1900.", "misu sukula pasu sutato inute ila pa mipulu ja kupulu.", 'en'],
    ["You must abide by the law.", "tu masi polo loa.", 'en'],
    ["She put up her hand.", "li pasu leto li ena.", 'en'],
    ["He asked it out of curiosity.", "li pasu asuko li pikosu kijia.", 'en'],
    ["That is out of the question.", "teliu pio imupoe.", 'en'],
    ["My watch is out of order.", "somena puleko mi wuta.", 'en'],
    ["We went for a walk in spite of the snow.", "misu pasu wako, oluto sunoa pasu alo.", 'en'],
    ["There is plenty of food.", "mene puta alo.", 'en'],
    ["The lesson is over.", "lesa pinu pino.", 'en'],
    ["It is no use crying.", "kulaiona pio usule.", 'en'],
    ["The story turned out to be true.", "juwola pasu pio tulue.", 'en'],
    ["He caught hold of my arm.", "li pasu katuso mi alawa.", 'en'],
    ["I am no match for him.", "mi kani no io li.", 'en'],
    ["This answer doesn't make sense.", "mi kani no weko iliu anusa.", 'en'],
    ["We were amused by his story.", "misu pasu enuso li juwola.", 'en'],
    ["The man was taken in by a friend.", "pulena pasu tesapo mata.", 'en'],
    ["A cat was run over by a truck.", "tuloka pasu io kata.", 'en'],
    ["Tom is accustomed to hard work.", "Tomu pasu atijo tote aluke soja.", 'en'],
    ["The plan was successful.", "puloa pasu mukuto.", 'en'],
    ["Despite the rain, we went out.", "misu pasu tepato, oluto lena pasu alo.", 'en'],
  ];
  for (const [text, want, lang] of rows) {
    const r = translator.translate(text, lang);
    assert.equal(r.logi, want, text);
    assert.deepEqual(r.unknown, [], text);
  }
});

test('第42弾の語（v0.71）', () => {
  const rows = [
    ["私は海産物を食べるのが大好きだ。", "mi peli laiko itona jipota.", 'ja'],
    ["I really like eating seafood.", "mi leai laiko itona jipota.", 'en'],
    ["決してうそをつかないことは美徳である。", "no juona lija pio liloja.", 'ja'],
    ["It is a virtue never to tell a lie.", "li nepi pio liloja pote juona lija.", 'en'],
    ["Let's put this in the safe.", "misu puto iliu inute sutula!", 'en'],
    ["日本の漫画やアニメは世界中で人気がある。", "Sapanu komika e anima oto popala atute totale kanuta.", 'ja'],
    ["Japanese manga and anime are popular around the world.", "mene Sapanu komika e anima pio popule ilate wola.", 'en'],
    ["この段落はどういう意味なんですか？", "iliu jawata mino wata ka?", 'ja'],
    ["What does this paragraph mean?", "iliu jawata mino wata ka?", 'en'],
    ["ウサギが茂みから飛び出してきた。", "lapata pasu lepo pulomute muwa.", 'ja'],
    ["Tom is applying for a visa.", "Tomu konu awalo pote jasa.", 'en'],
    ["He gave away all his money to charity.", "li pasu kipo epule li mopa tote mawika.", 'en'],
    ["クラシックはありません。", "kolase musa no alo.", 'ja'],
    ["I don't have any classical music.", "mi no oto kolase musa.", 'en'],
    ["財政的援助が彼らに与えられている。", "lisu kunano pinane supona.", 'ja'],
    ["Financial support is given to them.", "somena kipo pinane supona tote lisu.", 'en'],
    ["トムは口笛を吹き続けた。", "Tomu pasu konupo wisetona.", 'ja'],
    ["Tom kept whistling.", "Tomu pasu konupo wisetona.", 'en'],
    ["このアスピリンを飲みなさい。", "liko iliu asuna!", 'ja'],
    ["Take this aspirin.", "teko iliu asuna!", 'en'],
    ["私は魔女ではありません。", "mi no pio wema.", 'ja'],
    ["I am not a witch.", "mi no pio wema.", 'en'],
    ["Koalas are more popular than kangaroos.", "mene josa moli pio popule tanute mene kasala.", 'en'],
    ["パンダは中国にしかいません。", "wanopa onuli oto Saina.", 'ja'],
    ["Giant pandas live only in China.", "mene jaona wanopa onuli lipo atute Saina.", 'en'],
    ["ピーターはそのプリンが甘すぎるといった。", "Pita pasu juo teliu netina tui pio suwike.", 'ja'],
    ["トムには完璧なアリバイがある。", "peline alipa alo atute Tomu.", 'ja'],
    ["彼はオペラを書いた。", "li pasu kako opepa.", 'ja'],
    ["He wrote the score of the opera.", "li pasu kako opepa pona.", 'en'],
    ["海賊は降伏するしかなかった。", "jimata masi pasu saleko.", 'ja'],
    ["The pirates had no choice but to surrender.", "jimata masi pasu saleko.", 'en'],
    ["今日は、二日酔いだよ。", "tuteia pio anopa.", 'ja'],
    ["I have a hangover today.", "mi oto anopa tuteia.", 'en'],
    ["彼女は庭の雑草を抜いた。", "li pasu ekino kaloma wawa.", 'ja'],
    ["アルファベットを後ろから言ってください。", "pilisu, juo alapa pulomute lila!", 'ja'],
    ["Please say the alphabet in reverse.", "pilisu, juo alapa inute lepepa!", 'en'],
    ["七面鳥の日おめでとう。", "mi selepo tu pote tuluka teia.", 'ja'],
    ["彼らは復讐として隣人の家に火をつけた。", "lisu pasu ikajo paila kasolu mepesa tote nepa usa.", 'ja'],
    ["The plane flew at an altitude of 3,000 meters.", "palana pasu pulaio atute te mipulu metela alata.", 'en'],
    ["君は大麦と小麦の区別ができますか。", "tu kani tosuno jama e wima ka?", 'ja'],
    ["Can you tell wheat from barley?", "tu kani tosuno wima pulomute jama ka?", 'en'],
    ["ボウリングは得意？", "nomina pio sukile ka?", 'ja'],
    ["Are you good at bowling?", "tu pio kute atute nomina ka?", 'en'],
    ["７時までにロビーに来てください。", "pilisu, komo pipolu ula se tote lewa!", 'ja'],
    ["Please come to the lobby by 7 o'clock.", "pilisu, komo tote lewa pipolu ula se!", 'en'],
    ["The riot was suppressed without difficulty.", "somena pasu saputo liota wipate mipika.", 'en'],
    ["我々の中に裏切り者がいる。", "takeja alo inute misu.", 'ja'],
    ["We have a traitor among us.", "misu oto takeja emote misu.", 'en'],
    ["英国人は概して保守的である。", "Pulitenu mana komi pio konese.", 'ja'],
    ["私の父は道徳的な生活をした。", "mi pama pasu topo molale lipasa.", 'ja'],
    ["My father led a moral life.", "mi pama pasu lito molale liwa.", 'en'],
    ["The Japanese yen is a stable currency.", "Sapanu jena pio sujawe mumena.", 'en'],
    ["トムってロマンチックだよね？", "Tomu pio lomape ka?", 'ja'],
    ["Tom is romantic, isn't he?", "Tomu pio lomape ka?", 'en'],
    ["Scientific knowledge has greatly advanced since the 16th century.", "sinate nolesa lasi pinu atapo pulomute senuka pa pulu so.", 'en'],
    ["核兵器は全人類への脅威である。", "nokila pio taweta tote epule mamuma.", 'ja'],
    ["Nuclear weapons are a threat to all humanity.", "mene nokila pio taweta tote epule mamuma.", 'en'],
    ["嵐で彼らは家の中に閉じ込められた。", "somena pasu sonujo lisu atute lata inute usa.", 'ja'],
    ["A storm confined them to the house.", "lata pasu sonujo lisu tote usa.", 'en'],
    ["Rugs absorb sound.", "mene kakopa apuso souna.", 'en'],
    ["この単語はラテン語に由来している。", "iliu wota konu telawo pulomute Latenu lanua.", 'ja'],
    ["This word is derived from Latin.", "iliu wota telawo pulomute Latenu.", 'en'],
    ["私はハンカチにアイロンをかけた。", "mi pasu ujoto anewa.", 'ja'],
    ["I ironed the handkerchief.", "mi pasu ujoto anewa.", 'en'],
  ];
  for (const [text, want, lang] of rows) {
    const r = translator.translate(text, lang);
    assert.equal(r.logi, want, text);
    assert.deepEqual(r.unknown, [], text);
  }
});

test('提案066: 地名・人名と、カタカナの語の言いかえ（v0.71）', () => {
  const rows = [
    ["アラビア語は右から左へ書きます。", "kako Alapia lanua pulomute laie sesa tote lope sesa.", 'ja'],
    ["I speak Arabic.", "mi toko Alapia lanua.", 'en'],
    ["マユコは視力が良い。", "Majuko easa pio kute.", 'ja'],
    ["エスペラントを話せますか。", "kani toko Esupelanuto ka?", 'ja'],
    ["Do you speak Esperanto?", "tu toko Esupelanuto ka?", 'en'],
    ["I went to Saudi Arabia.", "mi pasu iko tote Sausialapia.", 'en'],
    ["彼はハンガリー人だ。", "li pio Anukali mana.", 'ja'],
    ["ジョーは来た。", "So pasu komo.", 'ja'],
    ["I like classical music.", "mi laiko kolase musa.", 'en'],
    ["クラシック音楽が好きだ。", "kolase musa pio suke.", 'ja'],
    ["昨日怪我した。", "pasu topo inila jesutea.", 'ja'],
    ["昨日ケガをした。", "pasu leso inila jesutea.", 'ja'],
    ["フェンスを飛び越えた。", "pasu ewuno peneka.", 'ja'],
    ["レースに勝った。", "pasu wino momupa.", 'ja'],
    ["ドライブに行こう。", "misu iko atute kala tote utuwa!", 'ja'],
    ["小麦と大麦を育てる。", "nuluko wima e jama.", 'ja'],
    ["彼は無実だ。", "li konu no topo male sina.", 'ja'],
    ["ボスは怒った。", "pusa pasu pekomo ane.", 'ja'],
    ["リスクが高い。", "losa pio ile.", 'ja'],
    ["核兵器は全人類への脅威である。", "nokila pio taweta tote epule mamuma.", 'ja'],
    ["多くの経済学者はその事実に気づいていない。", "mene kona sotapa konu no noto teliu pakuka.", 'ja'],
    ["He opened the safe.", "li pasu apelo sutula.", 'en'],
    ["The safe was empty.", "sutula pasu pio eme.", 'en'],
    ["It is safe.", "li pio sape.", 'en'],
    ["We went camping last week.", "misu pasu iko tote kamuka sese wika.", 'en'],
    ["There is water in the basement.", "jeta alo inute sejaja.", 'en'],
    ["I have no option.", "mi no oto tusona.", 'en'],
    ["How do you pronounce this word?", "tu aua juo iliu wota ka?", 'en'],
    ["This is a wooden box.", "iliu pio wupa peka.", 'en'],
    ["She is unmarried.", "li no malo.", 'en'],
    ["This word was derived from Latin.", "iliu wota pasu telawo pulomute Latenu.", 'en'],
    ["The president launched a new plan.", "putesa pasu sutato nue puloa.", 'en'],
    ["The rocket was launched yesterday.", "somena pasu lonaso lokaka jesutea.", 'en'],
  ];
  for (const [text, want, lang] of rows) {
    const r = translator.translate(text, lang);
    assert.equal(r.logi, want, text);
    assert.deepEqual(r.unknown, [], text);
  }
});

test('提案066b: 漢字の語の言いかえ（v0.71）', () => {
  const rows = [
    ["彼女は両腕に赤ん坊を抱いていた。", "li pasu konu ako pepa tote alawa.", 'ja'],
    ["給料日はいつですか。", "solala teia pio wena ka?", 'ja'],
    ["彼は留学生だ。", "li pio poleke sutua.", 'ja'],
    ["体温を測った。", "pasu misulo pota temupa.", 'ja'],
    ["彼の年収は高い。", "li ila inuka pio ile.", 'ja'],
    ["彼はその犯罪者を見た。", "li pasu sio teliu kumuwa.", 'ja'],
    ["私は夜空を見た。", "mi pasu sio naita suka.", 'ja'],
    ["拳銃は危険だ。", "kuja pio tene.", 'ja'],
    ["彼は歯科医です。", "li pio tenuta.", 'ja'],
    ["宇宙船が着いた。", "supesa sipa pasu alimo.", 'ja'],
    ["招待状を受け取った。", "pasu leso inupona sita.", 'ja'],
    ["卒業式はいつですか。", "kupatona selema pio wena ka?", 'ja'],
    ["死刑に反対だ。", "leko tote tika wunija.", 'ja'],
    ["彼は決意した。", "li pasu topo tetepa.", 'ja'],
    ["彼は切手を収集している。", "li konu kolepo sutima.", 'ja'],
    ["彼は英語に専念した。", "li pasu ponuso tote emula.", 'ja'],
    ["彼の計画は延長された。", "somena pasu ekeko li puloa.", 'ja'],
    ["彼は毎日勤務する。", "li woko epule teia.", 'ja'],
    ["彼は訪日した。", "li pasu wiso Sapanu.", 'ja'],
    ["髪をカットした。", "pasu kato upa.", 'ja'],
    ["彼は判断を放棄した。", "li pasu ajato jutuma.", 'ja'],
    ["ここに駐車しないでください。", "pilisu, no alujo kala tote ili!", 'ja'],
    ["事故が発生した。", "akika pasu apo.", 'ja'],
    ["彼は成果に満足した。", "li pasu pio satase tote leta.", 'ja'],
    ["彼女は金髪だ。", "li pio kolome upa.", 'ja'],
    ["一家で出かけた。", "tuki pasu tepato witute pamipa.", 'ja'],
    ["彼は知人だ。", "li pio okea.", 'ja'],
    ["雑貨店で果実を買った。", "pasu puo puluta atute sopa.", 'ja'],
    ["彼は処刑された。", "somena pasu kilo li.", 'ja'],
    ["店は閉鎖されている。", "somena kuloso sopa.", 'ja'],
    ["その本は発行されなかった。", "somena pasu no pupalo teliu pupa.", 'ja'],
    ["全ての人に話す。", "toko tote epule mana.", 'ja'],
    ["核兵器は全人類への脅威である。", "nokila pio taweta tote epule mamuma.", 'ja'],
  ];
  for (const [text, want, lang] of rows) {
    const r = translator.translate(text, lang);
    assert.equal(r.logi, want, text);
    assert.deepEqual(r.unknown, [], text);
  }
});

test('提案067: 点検 第6回の形と、会話の短い文（日本語、v0.72）', () => {
  const rows = [
    ["その辞書はとても役立つ。", "teliu tikupa peli pio use.", 'ja'],
    ["遅くても九時には寝なさい。", "neo pipolu ula ja!", 'ja'],
    ["お疲れ様です、田中さん。", "kelosu, Tanaka.", 'ja'],
    ["荷物をどうもありがとう。", "mi tanako tu pote lukapa.", 'ja'],
    ["私はどちらかというと犬が好きです。", "mi moli laiko tuka.", 'ja'],
    ["その話はわかっています。", "konu keto teliu taluka.", 'ja'],
    ["手紙は先月送っています。", "pasu seno sita sese monata.", 'ja'],
    ["え、来ないかもってこと？", "pio minona ta li juo mei no komo ka?", 'ja'],
    ["先生に理由を伺いました。", "pasu asuko lisa tote titusa.", 'ja'],
    ["なぜこの学校を選ばれたのですか。", "waia pasu tuso iliu sukula ka?", 'ja'],
    ["出発の時間を先に知らせてください。", "pilisu, pepoli iniko tepopa taima!", 'ja'],
    ["兄は歩くのが早い。", "pulata pasuti wako.", 'ja'],
    ["それは子供にでもできる。", "silupa kani olusi topo li.", 'ja'],
    ["昔からそうだったね。", "poluli pasu pio seme.", 'ja'],
    ["なるほどね、よく考えたな。", "ituti poni pasu kanao.", 'ja'],
    ["連絡が遅れて、すみませんでした。", "pikosu kenuna pio jame, pio moke.", 'ja'],
    ["長いことお待たせしました。", "pikosu pasu koso lote taima tote matona, pio moke.", 'ja'],
    ["受付は三階でございます。", "leseka pio pupula semuna te.", 'ja'],
    ["体のほうは問題ないです。", "pota no oto pulopa.", 'ja'],
    ["いいよ、行こう。", "jesu, misu iko!", 'ja'],
    ["お先に失礼いたします。", "pusi letulo.", 'ja'],
    ["お茶でもどうぞ。", "pilisu, liko tia!", 'ja'],
    ["お電話代わりました、鈴木です。", "kelosu. pio Susuki.", 'ja'],
    ["佐藤は席を外しております。", "Sato naui no alo atute ili.", 'ja'],
    ["私は資料を後で送ります。", "mi moli leti seno tokema.", 'ja'],
    ["自分で作った。", "aloni pasu meko.", 'ja'],
    ["別々に払えますか。", "kani sepapi pako ka?", 'ja'],
    ["あと十分くらいで着くよ。", "alimo pa pulu minuta aputi.", 'ja'],
    ["来週の水曜日までにお願いします。", "pilisu, topo pipolu wetuna nete wika!", 'ja'],
    ["今日はこれで終わりにしましょう。", "misu pino tuteia!", 'ja'],
    ["かけ直してもいいですか。", "mi kani aki pono ka?", 'ja'],
    ["その日はちょっと都合が悪いんです。", "taima sumoli no alo atute teliu teia.", 'ja'],
    ["今日の会議、何時からだっけ？", "tuteia kopuka sutato atute wata ula ka?", 'ja'],
    ["田中と申します。", "mi pio Tanaka.", 'ja'],
    ["上の子は来年から高校生です。", "puse silupa enato ile sukula nete ila.", 'ja'],
    ["役所に行った。", "pasu iko tote sima opisa.", 'ja'],
    ["あらためて連絡します。", "aki monumo.", 'ja'],
    ["満月だ。", "pio pule muna.", 'ja'],
    ["混乱が起きた。", "nonapa pasu apo.", 'ja'],
    ["彼は私を混乱させた。", "li pasu lonuwo mi.", 'ja'],
    ["それは満ちた。", "li pio pule.", 'ja'],
    ["予防接種をした。", "pasu pakumo.", 'ja'],
    ["時間通りに着いた。", "pasu alimo wipate telona.", 'ja'],
    ["新しい役所は大きい。", "nue sima opisa pio lase.", 'ja'],
    ["こちらの席へどうぞ。", "pilisu, sito onute iliu seta!", 'ja'],
    ["今、お時間よろしいですか。", "taima naui alo ka?", 'ja'],
    ["もう少し安くなりませんか。", "pilisu, tu kani lolo pelika ka?", 'ja'],
    ["カビを見た。", "pasu sio meluta.", 'ja'],
    ["シャツにしみがある。", "wujena alo atute sota.", 'ja'],
    ["かすれた声で話した。", "pasu toko witute ojuse pisa.", 'ja'],
    ["取引先に電話した。", "pasu pono kesuta.", 'ja'],
    ["問い合わせ番号を伝えた。", "pasu koneko kuwea numa.", 'ja'],
    ["最後までやり抜く。", "konupo tote enapa.", 'ja'],
    ["今日は穏やかな天気だ。", "tuteia pio tutane weta.", 'ja'],
    ["契約書の内容を隅々まで目を通した。", "epuli pasu loto kula kojuja.", 'ja'],
    ["体調がすぐれないので、今日は早退したい。", "pikosu muta pio male, ewi wonuto letulona tuteia.", 'ja'],
    ["声がかすれた。", "pisa pio ojuse.", 'ja'],
    ["異常が見つからなかったので、ひとまず安心した。", "pikosu somena pasu no paino june pupaka, pusi pasu pilo lelita.", 'ja'],
    ["その国には自由がない。", "jilita no alo atute teliu kanuta.", 'ja'],
    ["困難がない。", "mipika no alo.", 'ja'],
    ["この計画には無理がある。", "tipike pupaka alo atute iliu puloa.", 'ja'],
    ["機械に異常が起きた。", "pujiwa pasu apo tote masina.", 'ja'],
  ];
  for (const [text, want, lang] of rows) {
    const r = translator.translate(text, lang);
    assert.equal(r.logi, want, text);
    assert.deepEqual(r.unknown, [], text);
  }
});

test('提案067b: 点検 第6回の形と、会話の短い文（英語、v0.72）', () => {
  const rows = [
    ["What’s your name?", "tu nema pio wata ka?", 'en'],
    ["Friday should be fine.", "pukipa sati pio oke.", 'en'],
    ["He is fine.", "li pio miwe.", 'en'],
    ["I'll call you later this week.", "mi moli leti putu pono tu inute iliu wika.", 'en'],
    ["You can count on me.", "tu kani lelo onute mi.", 'en'],
    ["What are the main points?", "mene kisusa pio wata ka?", 'en'],
    ["Life is all about balance.", "mosi ime sina inute liwa pio sujasa.", 'en'],
    ["Certain foods are bad for you.", "some puta pio male pote tu.", 'en'],
    ["I'm not allowed to go out.", "mi masi no tepato.", 'en'],
    ["It's raining, but I can't help it.", "lena konu pao, patu mi kani no taso li.", 'en'],
    ["They set out for Kyoto.", "lisu pasu tepato tote Kioto.", 'en'],
    ["With respect to the plan, I have no opinion.", "mi no oto poka paute puloa.", 'en'],
    ["The kite was caught in a tree.", "kiwa kani pasu no mujo inute tulia.", 'en'],
    ["Life was hard back then.", "liwa tapi pasu pio aluke.", 'en'],
    ["Well this soup is good.", "iliu suma pio kute.", 'en'],
    ["He provided us with food.", "li pasu kipo puta tote misu.", 'en'],
    ["Did you write the meeting minutes?", "tu pasu kako mitina lekota ka?", 'en'],
    ["Are you done then?", "tu pasu pino ka?", 'en'],
    ["I can't make it tomorrow.", "mi kani no komo moloa.", 'en'],
    ["She is off today.", "li no woko tuteia.", 'en'],
    ["I just got a letter from my aunt.", "mi naui pasu leso sita pulomute mi onupa.", 'en'],
    ["You might want to bring an umbrella.", "tu sati pulino umuta.", 'en'],
    ["We need to up the price.", "misu nijo letona pelika.", 'en'],
    ["I see, thank you, Ken.", "ituti. Kenu, mi tanako tu.", 'en'],
    ["Suzuki-san is my teacher.", "Susuki pio mi titusa.", 'en'],
    ["I'm a little bit tired.", "mi sumoli pio tilete.", 'en'],
    ["He called me in regards to the party.", "li pasu kolo mi paute naluwa.", 'en'],
    ["You too.", "tu olusi.", 'en'],
    ["That makes sense.", "mi weko.", 'en'],
    ["Tuesday works for me.", "tusuma pio oke.", 'en'],
    ["It's on me.", "mi putu pako pote li.", 'en'],
    ["I'm on my way.", "mi naui konu komo.", 'en'],
    ["Can I pay by card?", "mi kani pako witute jiluwa ka?", 'en'],
    ["I missed the last bus and had to walk home.", "mi pasu no katuso sese puwa, e mi masi wako tote usa.", 'en'],
    ["The bicycle tire went flat on the way to the station.", "pisika teja pasu puleko onute weia tote sutea.", 'en'],
    ["The drain got clogged.", "somena pasu kusoko towena.", 'en'],
    ["The kitchen sink is clogged and the water will not drain.", "somena kusoko kisena towena, e jeta putu no puwo.", 'en'],
    ["All the reserved seats were full, so we stood in the aisle.", "epule seta witute losela pasu pio pule, sonu misu pasu tato inute esula.", 'en'],
  ];
  for (const [text, want, lang] of rows) {
    const r = translator.translate(text, lang);
    assert.equal(r.logi, want, text);
    assert.deepEqual(r.unknown, [], text);
  }
});

test('提案068: 同じくらい・のに・点検 第7回の形（日本語、v0.73）', () => {
  const rows = [
    ["彼は私と同じくらい速く走る。", "li lano seme pasuti tote mi.", 'ja'],
    ["去年と同じ店に行きたい。", "wonuto ikona atute seme sopa tote sese ila.", 'ja'],
    ["昨日と同じ服を着ている。", "pasu kio seme kulosa tote jesutea.", 'ja'],
    ["私は彼と同じ意見だ。", "mi pio seme poka tote li.", 'ja'],
    ["貧しくなければ車を買うのに。", "ipu wutu no pio pue, wutu puo kala.", 'ja'],
    ["彼の住所を知っていれば手紙を書くのに。", "ipu wutu mo li atama, wutu kako sita.", 'ja'],
    ["彼が来ると知っていたら、来たのに。", "ipu wutu mo li komo, wutu pinu komo.", 'ja'],
    ["みんなが驚いた。", "ewa pasu pio sulupe.", 'ja'],
    ["お忙しいところすみませんが、手伝ってください。", "mi pio moke. pilisu, elupo!", 'ja'],
    ["日曜日によろしくお願いします。", "pilisu, topo li onute sunuta!", 'ja'],
    ["明日の準備、よろしくお願いします。", "pilisu, topo moloa pupepa!", 'ja'],
    ["昼ご飯は会社の経費で出ますか。", "komapa pako lunusa ka?", 'ja'],
    ["この前会ったとき、彼は元気だった。", "wenute poluli pasu mito, li pasu pio miwe.", 'ja'],
    ["毎晩、予習をしている。", "konu sutuko pipolu lekika epule naita.", 'ja'],
    ["行く意味があるのかな。", "woleta ta li iko alo ka?", 'ja'],
    ["昨日は電話できなくて、すみませんでした。", "kani pasu no pono jesutea. mi pio moke.", 'ja'],
    ["すっかりお待たせしました。", "pikosu pasu koso mi tote matona, pio moke.", 'ja'],
    ["長いことお待たせしました。", "pikosu pasu koso lote taima tote matona, pio moke.", 'ja'],
    ["値段は問題ないですか。", "pelika pio oke ka?", 'ja'],
    ["この仕事の担当は誰ですか。", "iliu soja lesute mana pio kua ka?", 'ja'],
    ["部長、お疲れ様です。", "kelosu, pusa.", 'ja'],
    ["この町はどちらかというと静かだ。", "iliu tona lateli pio kue.", 'ja'],
    ["使い方はよく分かっています。", "meta ta juso ta poni weko.", 'ja'],
    ["私たちはみな成功を望む。", "epule misu opo saka.", 'ja'],
    ["フランス語は全くと言っていいほど話せません。", "Pulanusu lanua kani elumi no toko.", 'ja'],
  ];
  for (const [text, want, lang] of rows) {
    const r = translator.translate(text, lang);
    assert.equal(r.logi, want, text);
    assert.deepEqual(r.unknown, [], text);
  }
});

test('提案068b: 残っていた語の形と、点検 第7回の形（英語、v0.73）', () => {
  const rows = [
    ["The young man robbed her of her bag.", "jowe mata pasu satilo li teka pulomute li.", 'en'],
    ["An accident often comes of carelessness.", "akika opi komo pulomute newula.", 'en'],
    ["He died quite suddenly of heart failure.", "li lateli suteni pasu taio pikosu aluta pela.", 'en'],
    ["She always boasts of her luck.", "li aloi posumo paute li luna.", 'en'],
    ["Let's do this first of all.", "misu pusi topo iliu!", 'en'],
    ["All the villagers know of the accident.", "pilama epule mana mo paute akika.", 'en'],
    ["The baby must be taken good care of.", "somena masi kelo pepa.", 'en'],
    ["Please copy the first and second pages.", "pilisu, kopo laka semuna pa e laka semuna to!", 'en'],
    ["Sit down and rest.", "sito, e lesuno!", 'en'],
    ["Lie down and rest for a while.", "lalo, e oiti lesuno!", 'en'],
    ["I've been waiting for an hour and a half.", "mi pinu mato ja pulu minuta.", 'en'],
    ["The police searched for the missing child.", "kopa pasu satuso pote silupa ta somena pasu luso ta.", 'en'],
    ["Kenji is always the first to come to school.", "Kenusi aloi pusi komo tote sukula.", 'en'],
    ["He works in the planning section.", "li woko inute sekusa pote pulaona.", 'en'],
    ["My heart ached for the dying birds.", "mi aluta pasu aso pote mene pata ta li tupo.", 'en'],
    ["There's a secret path on the left.", "sekala loka alo onute lope sesa.", 'en'],
    ["We were very sleepy the next morning.", "misu peli pasu pio sulite nete mola.", 'en'],
    ["They were told to play in the nearby park.", "somena pasu juo lisu sati puleo inute paka nilute ili.", 'en'],
    ["Can anyone help out?", "somena kani elupo ka?", 'en'],
    ["If anybody comes, tell him that I am out.", "ipu awa komo, juo mi ili no alo tote li!", 'en'],
    ["Shut up, or I'll kick you out.", "pio kue, o mi putu koso tu tote tepatona!", 'en'],
    ["After a while, he came.", "li pasu komo aputi some taima.", 'en'],
    ["It's been a while since we last met.", "li pio lote taima, pikosu misu pasu mito.", 'en'],
    ["He acted as chairman.", "li pasu akito kasolu selowa.", 'en'],
    ["I acted as interpreter at the meeting.", "mi pasu akito kasolu inuna atute mitina.", 'en'],
    ["I prefer tea with no sugar.", "mi laiko tia wipate seka.", 'en'],
    ["You have absolutely no fashion sense.", "tu no oto pasopa senoma.", 'en'],
    ["I'll see her no more.", "mi aki putu no sio li.", 'en'],
    ["She's much better today than yesterday.", "li suti pio moli kute tanute jesutea.", 'en'],
    ["I like this better than that.", "mi laiko iliu moli tanute teliu.", 'en'],
    ["Don't keep me waiting here like this.", "no koso mi tote matona ili inute iliu weia!", 'en'],
    ["You can do it like that.", "tu kani topo li inute teliu weia.", 'en'],
    ["It sounds like you still love Tom.", "li simo tu jeti lopo Tomu.", 'en'],
    ["Do you remember what Tom was like?", "tu upo Tomu aua pasu pio ka ka?", 'en'],
    ["I want to become a pilot, like my father.", "mi wonuto pekomona piloka inute seme weia tote mi pama.", 'en'],
    ["Let me know if you need help.", "juo tu nijo elupona ka tote mi!", 'en'],
    ["Tell me when to stop.", "juo tote mi, wenute mi sati sutopo!", 'en'],
    ["What are you afraid of?", "tu kowo wata ka?", 'en'],
    ["He was seen to enter the room.", "somena pasu sio li enato luma.", 'en'],
    ["I have no other friend than you.", "mi no oto pulena etete tu.", 'en'],
    ["My aunt gave birth to a son last week.", "mi onupa pasu sapono sona sese wika.", 'en'],
    ["What's going on, Ken?", "Kenu, wata konu apo ka?", 'en'],
    ["What's going on?", "wata konu apo ka?", 'en'],
    ["How about you, Ken, any problems?", "Kenu, tu aua pio ka? tu oto mene pulopa ka?", 'en'],
    ["What did you think of the trip, looking back?", "tu pasu omo wata paute tupipa ka?", 'en'],
    ["That was a good deal.", "teliu pasu pio site.", 'en'],
    ["This job comes with a car.", "iliu soja oto kala.", 'en'],
    ["Hi Mr. Okayama, I have a new idea.", "kelosu. Okajama. mi oto nue aita.", 'en'],
    ["Mr. Fukuoka, can you help me?", "Pukuoka, tu kani elupo mi ka?", 'en'],
    ["She is holding something back from me.", "li konu ipo sema pulomute mi.", 'en'],
    ["That goes for you, too.", "teliu olusi pio tulue pote tu.", 'en'],
    ["Are you off tomorrow?", "tu oto olima moloa ka?", 'en'],
    ["See you next Friday.", "mi putu sio nete pukipa tote tu.", 'en'],
    ["See you tomorrow.", "mi putu sio tu moloa.", 'en'],
    ["Why don't I open the window?", "mi sati apelo winuta ka?", 'en'],
    ["The movie was a big hit.", "mupa peli pasu pio popule.", 'en'],
    ["It is my fault.", "mi pasu koso li.", 'en'],
    ["It was not his fault.", "li pasu no koso li.", 'en'],
    ["Take an umbrella just in case.", "teko umuta pote sapa!", 'en'],
    ["I'll get on it soon.", "mi suni putu topo li.", 'en'],
    ["I see, what time will he come?", "ituti. li putu komo wata ula ka?", 'en'],
    ["I see, that's good.", "ituti. teliu pio kute.", 'en'],
    ["The food was indeed good.", "puta leai pasu pio kute.", 'en'],
    ["Seven o'clock should be fine.", "ula se sati pio miwe.", 'en'],
    ["We will visit her later this month.", "misu moli leti putu wiso li inute iliu monata.", 'en'],
    ["You can always count on your friends.", "tu kani aloi lelo onute mene tu pulena.", 'en'],
    ["The singer waved to his fans.", "sinela pasu seko tote mene mana ta li lopo li.", 'en'],
    ["They upped the rent.", "lisu pasu leto lenala.", 'en'],
    ["You will soon get to like her.", "tu suni putu laiko li.", 'en'],
    ["I can run as fast as he can.", "mi kani lano seme pasuti tote li.", 'en'],
    ["Tom and Mary have no money.", "Tomu e Meali no oto mopa.", 'en'],
    ["I'll do that later.", "mi moli leti putu topo teliu.", 'en'],
    ["You have no right to say so.", "tu no oto enuta pote juona teliu.", 'en'],
    ["He claimed to be an expert.", "li pasu isano li pasu pio ekupa.", 'en'],
  ];
  for (const [text, want, lang] of rows) {
    const r = translator.translate(text, lang);
    assert.equal(r.logi, want, text);
    assert.deepEqual(r.unknown, [], text);
  }
});

test('提案068c: 言いかえて訳した文は reworded に出し、そのまま訳せた文には出さない（v0.73）', () => {
  const r = translator.translate('The young man robbed her of her bag.', 'en');
  assert.equal(r.reworded.length, 1);
  assert.equal(r.reworded[0].from, 'The young man robbed her of her bag.');
  assert.equal(r.reworded[0].to, 'The young man stole her bag from her.');
  assert.equal(translator.translate('彼は忙しい。', 'ja').reworded, undefined);
  assert.equal(translator.translate('I like dogs.', 'en').reworded, undefined);
});

test('提案068d: 5テーマの文から集めた言いかえ45件（v0.73）', () => {
  const rows = [
    ["遅れを取り戻すために急いだ。", "aki pasu ulo pote ojopona telona.", 'ja'],
    ["改札を出て、東口へ向かった。", "pasu lepo sutea kana, e pasu imo tote isuwa elusa.", 'ja'],
    ["駅で乗車券を買った。", "pasu puo tikata atute sutea.", 'ja'],
    ["指定席はいっぱいだった。", "tesimona seta pasu pio pule.", 'ja'],
    ["発車の合図が鳴って、ドアが閉まった。", "tepopa situna pasu lijo, e tola pasu kuloso.", 'ja'],
    ["搭乗口が変わったという放送が流れた。", "punoka ta pupaka ta li laio pasu taso pasu puwo.", 'ja'],
    ["長い船旅のあと、港に着いた。", "pasu alimo aputi lote sipa tupipa tote pomuta.", 'ja'],
    ["途中の休憩所で車を止めた。", "mituwi pasu alujo kala atute lesuna pupaka.", 'ja'],
    ["地図を見て、路地を曲がった。", "pasu sio mapa, e pasu tuluno sulane loka.", 'ja'],
    ["坂道を自転車で上った。", "pasu isewo sulola atute pisika.", 'ja'],
    ["土産物屋で家族への贈り物を買った。", "pasu puo kiputa tote pamipa atute sunena sopa.", 'ja'],
    ["古い町で隠れた名店を見つけた。", "pasu paino pamuse sopa ta li pasu lulumo atute ole tona.", 'ja'],
    ["旅先で出会った人と話した。", "pasu toko witute mana ta li pasu mito atute tupipa pupaka.", 'ja'],
    ["帰りの新幹線の中で、旅を思い出した。", "pasu lekalo tupipa inute pasute tulena ta li letulo.", 'ja'],
    ["近所の商店街は夕方になると人が多い。", "wenute sutala ta nepola sopa pio mene atute ta pekomo ipa, mana pio mene.", 'ja'],
    ["特売日なので、野菜や果物がいつもより安い。", "pikosu pio site teia, weja e puluta peli pio site.", 'ja'],
    ["売り切れになる前に、パンを買いに行った。", "pipolu somena epuli selo, pasu iko pote puona pana.", 'ja'],
    ["通販で注文した荷物が早く届いた。", "lukapa ta li pasu topo oleja atute netuwa sopina ewi pasu liwo.", 'ja'],
    ["先生の一言が、学ぶ気持ちを高めた。", "pasu leto pilipa ta titusa solume wota liluno ta.", 'ja'],
    ["友達と勉強会を開いた。", "pasu apelo sutukona mitina witute pulena.", 'ja'],
    ["ケアレスミスで点を落として悔しい。", "tulopo pina atute misupa ta li kalali pasu topo, e pio pupuse.", 'ja'],
    ["志望校に入るために毎日勉強する。", "sutuko pote enatona sukula ta wonuto ikona atute ta epule teia.", 'ja'],
    ["歴史の年号を覚えておく。", "upo isoa ila pikula.", 'ja'],
    ["少し休めば、きっと見え方が変わる。", "ipu sumoli lesuno, sawa ta kani seluti sio ta taso.", 'ja'],
    ["疲れたら、一度立って背伸びをする。", "ipu pio tilete, tato pa taima, e ekeko pota.", 'ja'],
    ["離れて暮らす両親に、ときどき近況を知らせる。", "somi iniko naue ajiwa tote papena ta li oi tuwelo.", 'ja'],
    ["共通の趣味が見つかって、話が弾んだ。", "somena pasu paino seme opa, e taluka pasu lepano.", 'ja'],
    ["贈り物を選ぶときは、相手の好みを考える。", "wenute tuso kiputa, kanao owopa suke sina.", 'ja'],
    ["職場の関係が良好だと、仕事も楽しい。", "wenute wowuka leleja pio kute, soja olusi pio enuke.", 'ja'],
    ["近所の人との付き合いを大切にしている。", "koso leleja witute nepola mana palese.", 'ja'],
    ["大掃除を家族で手分けして進めた。", "tuki pasu tipito kulenona witute pamipa, e pasu atapo.", 'ja'],
    ["色は濃いが、使い心地は悪くない。", "kolola pio tenuse, patu pilipa ta juso ta no pio male.", 'ja'],
    ["用事を済ませて、遅めの昼食を食べた。", "pasu pino ejana, e pasu ito supe lunusa.", 'ja'],
    ["間違えた問題をあとで解き直す。", "moli leti aki uneko pulopa ta li pasu misato.", 'ja'],
    ["よく考えて、学部を選び直した。", "poni pasu kanao, e aki pasu tuso nakala.", 'ja'],
    ["大人になってからも、学び直す気持ちを持ちたい。", "aputi li pekomo atupa, wonuto otona pilipa ta li aki liluno.", 'ja'],
    ["約束をはっきり決め直した。", "kili aki pasu poso pulomisa.", 'ja'],
    ["長い旅のあと、ようやく港へたどり着いた。", "pinali pasu alimo aputi lote tupipa tote pomuta.", 'ja'],
    ["店で家族への贈り物を買い集めた。", "meni pasu puo kiputa tote pamipa atute sopa.", 'ja'],
    ["The cherry blossoms along the river are in full bloom this week.", "mene sakuma onute lipa komuti konu putumo iliu wika.", 'en'],
    ["The homeroom teacher checked the students at the start of the day.", "kulasa titusa pasu jejo mene sutua atute teia sutatona.", 'en'],
    ["Even though we live far apart, we still stay in touch.", "oluto misu jali oi lipo, misu jeti opi monumo.", 'en'],
    ["I want to stay here for longer.", "mi ili wonuto suteona pote moli lote taima.", 'en'],
    ["昨日ホテルに宿泊しました。", "pasu lotuko tote ota jesutea.", 'ja'],
    ["その問題を解き直しました。", "aki pasu uneko teliu pulopa.", 'ja'],
    ["学び直したい。", "aki wonuto lilunona.", 'ja'],
    ["電車が発車した。", "tulena pasu tepato.", 'ja'],
    ["体調は良好です。", "nonuta pio kute.", 'ja'],
    ["彼は約束に遅れた。", "li pasu telo tote pulomisa.", 'ja'],
    ["一言も話さなかった。", "pasu no toko aja.", 'ja'],
    ["東京って、どんな町？", "Tokio pio wata tona ka?", 'ja'],
  ];
  for (const [text, want, lang] of rows) {
    const r = translator.translate(text, lang);
    assert.equal(r.logi, want, text);
    assert.deepEqual(r.unknown, [], text);
  }
});

test('提案069: 会話に残っていた形と記号つきの名前（A社・Company B）', () => {
  const rows = [
    ["A社の田中です。", "pio komapa A Tanaka.", 'ja'],
    ["B社に電話した。", "pasu pono komapa B.", 'ja'],
    ["私はE社で働いています。", "mi konu woko atute komapa E.", 'ja'],
    ["A社とB社は同じです。", "komapa A e komapa B pio seme.", 'ja'],
    ["本当にそうですね。", "li leai pio kolete.", 'ja'],
    ["確かにそうです。", "li leai pio kolete.", 'ja'],
    ["あ、そうだったの？", "ituti.", 'ja'],
    ["あ、そうなの？", "ituti.", 'ja'],
    ["あ、そうなんだ。", "ituti.", 'ja'],
    ["へえ、そうなんですか。", "ituti.", 'ja'],
    ["私もそう祈っている。", "mi olusi konu pito li.", 'ja'],
    ["私もそう感じる。", "mi olusi pilo li.", 'ja'],
    ["彼はそう信じている。", "li pipo li.", 'ja'],
    ["私はそう言った。", "mi pasu juo li.", 'ja'],
    ["こんなことないですよ。", "li tipelo.", 'ja'],
    ["そんなことないよ。", "li tipelo.", 'ja'],
    ["そんなことはありません。", "li tipelo.", 'ja'],
    ["早めに寝ます。", "ewi neo.", 'ja'],
    ["早めに来てください。", "pilisu, ewi komo!", 'ja'],
    ["早めに準備した。", "ewi pasu putepo.", 'ja'],
    ["あとは、パンを買うだけだ。", "e onuli puo pana.", 'ja'],
    ["あとは、明日話しましょう。", "e misu toko moloa!", 'ja'],
    ["仕事が終わってなくて、行けない。", "pikosu soja konu no pino, kani no iko.", 'ja'],
    ["まだ食べてなくて、お腹が空いた。", "pikosu jeti pinu no ito, pio unupe.", 'ja'],
    ["年末は忙しい。", "pio wuje atute ila enapa.", 'ja'],
    ["年始に帰ります。", "letulo atute ila pekina.", 'ja'],
    ["月末に払います。", "pako atute monata enapa.", 'ja'],
    ["今後ともよろしく。", "pilisu.", 'ja'],
    ["今後ともよろしくお願いします。", "pilisu.", 'ja'],
    ["うーん、難しいですね。", "pio tipike.", 'ja'],
    ["ええっ、もう帰るの？", "naui letulo ka?", 'ja'],
    ["えー、嫌だ。", "pio uwape.", 'ja'],
    ["えーと、今日は月曜日です。", "tuteia pio moputa.", 'ja'],
    ["My father works at Company B.", "mi pama woko atute komapa B.", 'en'],
    ["I work for Company A.", "mi woko pote komapa A.", 'en'],
    ["I took course B.", "mi pasu teko kusa B.", 'en'],
    ["Yeah we know the way.", "jesu, misu mo weia.", 'en'],
    ["Yeah.", "jesu.", 'en'],
    ["We talked about how to save money.", "misu pasu toko paute weia pote akamona mopa.", 'en'],
    ["Do you have any ideas on how to do it?", "tu oto mene aita paute weia pote topona li ka?", 'en'],
    ["It's a hassle to cook every day.", "kukona epule teia pio tukupe.", 'en'],
    ["The table is all set.", "tepa pio lipe.", 'en'],
    ["We are all set.", "misu pio lipe.", 'en'],
    ["He is manufacturing chairs.", "li konu meko mene sila.", 'en'],
    ["The company manufactures cars.", "komapa meko mene kala.", 'en'],
    ["Manufacturing is hard.", "mekona mene sina pio tipike.", 'en'],
    ["Is this Ken speaking?", "iliu pio Kenu ka?", 'en'],
    ["This is Ken speaking.", "iliu pio Kenu.", 'en'],
    ["The view was impressive.", "pawa pasu pio kulipe.", 'en'],
    ["Let's proceed to the next question.", "misu iko tote nete kuwea!", 'en'],
    ["Anyways, let's go.", "misu aniwi iko!", 'en'],
    ["Based on this map, the school is near.", "sukula alo nilute ili pikosu iliu mapa.", 'en'],
    ["We need someone as strong as you.", "misu nijo mana ta li pio seme tulone tote tu.", 'en'],
    ["I want a car as good as yours.", "mi wonuto kala ta li pio seme kute tote tu sina.", 'en'],
    ["You can go by bus just as well as by train.", "tu kani iko atute puwa o tulena.", 'en'],
    ["Compared to last year, it is cold.", "li pio moli kole tanute sese ila.", 'en'],
    ["This is cheap compared to that.", "iliu pio moli site tanute teliu.", 'en'],
    ["Tom was out at a meeting.", "Tomu pasu tepato tote mitina.", 'en'],
    ["He is out right now.", "li naui no alo atute usa.", 'en'],
    ["She is out for lunch.", "li pinu tepato pote lunusa.", 'en'],
    ["C社の製品は高い。", "komapa C paloa pio ile.", 'ja'],
    ["私はD大学の学生です。", "mi pio unipa D sutua.", 'ja'],
    ["Tシャツを買った。", "pasu puo sota.", 'ja'],
    ["Aクラスの先生は優しい。", "kulasa A titusa pio kaie.", 'ja'],
    ["彼はO型です。", "li pio sola O.", 'ja'],
    ["うーん、分かりません。", "no weko.", 'ja'],
    ["うん、そうだね。", "jesu, teliu pio kolete.", 'ja'],
    ["あ、そうだ。", "teliu pio kolete.", 'ja'],
    ["私はそう思わない。", "mi no omo li.", 'ja'],
    ["そうする。", "topo li.", 'ja'],
    ["彼女もそう願っている。", "li olusi konu weso li.", 'ja'],
    ["そんなことを言わないで。", "no juo suse sina!", 'ja'],
    ["彼は早めに帰った。", "li ewi pasu letulo.", 'ja'],
    ["あとは大丈夫です。", "e pio oke.", 'ja'],
    ["あとは私がやります。", "e mi topo.", 'ja'],
    ["雨が降ってなくて、よかった。", "pikosu lena konu no pao, pasu pio kute.", 'ja'],
    ["眠ってなくて、疲れている。", "pikosu konu no neo, pio tilete.", 'ja'],
    ["来年の年末にパーティーがある。", "naluwa alo atute ila enapa nete ila.", 'ja'],
    ["週明けに連絡します。", "monumo atute wika pekina.", 'ja'],
    ["年明けに会いましょう。", "misu mito atute ila pekina!", 'ja'],
    ["月初めは忙しい。", "pio wuje atute monata pekina.", 'ja'],
    ["これからよろしくお願いします。", "pilisu.", 'ja'],
    ["今後ともよろしくお願い致します。", "pilisu.", 'ja'],
    ["田中さんによろしく。", "pilisu, koneko kutitona tote Tanaka!", 'ja'],
    ["へえ、すごいですね。", "pio kulipe.", 'ja'],
    ["えー、本当？", "pio tulue ka?", 'ja'],
    ["We stayed at Hotel C.", "misu pasu suteo atute ota C.", 'en'],
    ["Plan B is better than Plan A.", "puloa B pio moli kute tanute puloa A.", 'en'],
    ["I am in class A.", "mi alo atute kulasa A.", 'en'],
    ["Turn to page A.", "tuluno tote laka A!", 'en'],
    ["Do you like Course C?", "tu laiko kusa C ka?", 'en'],
    ["Yeah, I think so.", "jesu, mi omo teliu.", 'en'],
    ["Yeah I'm fine.", "jesu, mi pio miwe.", 'en'],
    ["She told me about how to cook rice.", "li pasu juo tote mi paute weia tote kuka laisa.", 'en'],
    ["He wrote a book on how to learn English.", "li pasu kako pupa paute weia pote lilunona emula.", 'en'],
    ["Cooking is a hassle.", "kukona pio tukupe.", 'en'],
    ["Are you all set?", "tu pio lipe ka?", 'en'],
    ["The factory manufactured toys.", "pakota pasu meko mene toa.", 'en'],
    ["Who is speaking?", "kua konu toko ka?", 'en'],
    ["He is speaking.", "li konu toko.", 'en'],
    ["Please proceed.", "pilisu, konupo!", 'en'],
    ["He proceeded to the door.", "li pasu iko tote tola.", 'en'],
    ["Based on the weather, we changed the plan.", "misu pasu taso puloa pikosu weta.", 'en'],
    ["The station is near.", "sutea alo nilute ili.", 'en'],
    ["My house is near the station.", "mi usa alo nilute sutea.", 'en'],
    ["Compared with Tokyo, my town is quiet.", "mi tona moli pio kue tanute Tokio.", 'en'],
    ["Compared to him, she is tall.", "li pio moli wawe tanute li.", 'en'],
    ["Compared to my brother, I am not strong.", "mi no pio seme tulone tote mi pulata.", 'en'],
    ["This movie is interesting compared to the last one.", "iliu mupa moli pio inime tanute sese sina.", 'en'],
    ["I met a man as tall as my father.", "mi pasu mito mata ta li pio seme wawe tote mi pama.", 'en'],
    ["He speaks English as well as French.", "li toko emula e Pulanusu lanua.", 'en'],
    ["My sister is out with her friends.", "mi sula pinu tepato witute mene li pulena.", 'en'],
    ["They are out for a walk.", "lisu konu wako.", 'en'],
    ["The fire is out.", "paila no alo atute usa.", 'en'],
    ["He is a person as kind as you.", "li pio mana ta li pio seme kaie tote tu.", 'en'],
    ["俺、音楽が大好きなんだよ。", "mi peli laiko musa.", 'ja'],
    ["その二つの国は、お互いに対立しあっている。", "teliu to kanuta mutui konu kowulo.", 'ja'],
    ["勉強は一生し続けなければならないものだ。", "sutukona masi konupo lipeta.", 'ja'],
    ["座ってばかりいないで、メモを取りなさい。", "aloi alujo sitona, e kako nopa!", 'ja'],
    ["男の子は妹を見下ろしがちである。", "poa poni sio sula.", 'ja'],
    ["彼は遅れがちだ。", "li opi telo.", 'ja'],
    ["これは、全ての中で、断然いちばん良い。", "iliu pio mosi kute inute epule sina.", 'ja'],
    ["彼に必要なだけのお金を貸してやりなさい。", "pilisu, lenuto nese mopa tote li!", 'ja'],
    ["寝室は寝るためです。", "juso petula pote neona.", 'ja'],
    ["黒の携帯の方が、白のより高いです。", "pulake sumawa pio moli ile tanute waite sina.", 'ja'],
    ["こっちの花の方が、あっちのよりきれいだね。", "ili pulaua pio moli kulene tanute teli sina.", 'ja'],
    ["いかない方がよい。", "sati no iko.", 'ja'],
    ["今日中に決めるべきよ。", "sati poso wailu tuteia.", 'ja'],
    ["安全に乗れるようボートを押さえてくれ。", "pilisu, kasolu somena sapi laio, olako sipa!", 'ja'],
    ["トムは満足してそうだったよ。", "Tomu pasu simo satase.", 'ja'],
    ["すぐによくなるよう、お祈りします。", "kasolu li suni pekomo kute, pito.", 'ja'],
    ["彼女が町から出ることはめったにない。", "li laleti lepo pulomute tona.", 'ja'],
    ["彼はテレビを見ることはめったにない。", "li laleti sio tipia.", 'ja'],
    ["そろそろおいとまします。", "oleti letulo.", 'ja'],
    ["お茶を飲んだ後は練習を続けなさい。", "aputi pasu liko tia, konupo putakona!", 'ja'],
    ["テストはなんとかなった。", "tesa pasu pio oke.", 'ja'],
    ["もっとお金があったら、これを買うけどね。", "ipu mopa moli alo, puo iliu.", 'ja'],
    ["彼は根っからの学者だ。", "li pio tulue sotapa.", 'ja'],
    ["彼は私に面と向かって嘘をついた。", "li tilepi pasu juo lija tote mi.", 'ja'],
    ["彼はちょっとしたことですぐ怒る。", "li suni pekomo ane pikosu sumole sina.", 'ja'],
    ["もっと若ければなぁ。", "ipu pio moli jowe, pio kute.", 'ja'],
    ["この本はおもしろいだけでなく、ためにもなる。", "iliu pupa no onuli pio inime, patu iliu pupa olusi pio use.", 'ja'],
    ["ご一緒しますよ。", "tuki iko.", 'ja'],
    ["その若い娘はわっと泣き出した。", "teliu jowe totela suteni pasu sutato kulaiona.", 'ja'],
    ["コップは牛乳でいっぱいになっている。", "kapa pio pule witute miluka.", 'ja'],
    ["彼らは非常に仲良く働いた。", "lisu peli pasu woko kasolu pulena.", 'ja'],
    ["トムの要求は筋が通ってるよ。", "Tomu temawa pio kolete.", 'ja'],
    ["あんた、笑いすぎ！", "tu tui lapo.", 'ja'],
    ["早寝早起きをする。", "ewi neo, e ewi oko.", 'ja'],
    ["私たちは午後９時シカゴ着の予定だった。", "misu pasu pulao alimona atute apuja ula ja tote Sikako.", 'ja'],
    ["トムは何時来てもおかしくない。", "oluto Tomu aloi komo, Tomu no pio june.", 'ja'],
    ["このお茶は緑茶っていうんだ。", "iliu tia pio kupine tia nema.", 'ja'],
    ["これ、生で食べても大丈夫？", "mi kani ito iliu wipate kukona ka?", 'ja'],
    ["His story was made up.", "li juwola pasu pio maluse.", 'en'],
    ["In addition to this, there are other reasons.", "mene otese lisa olusi alo.", 'en'],
    ["They worked in perfect harmony with each other.", "lisu peli poni tuki mutui pasu woko.", 'en'],
    ["The flowers are still in bloom.", "mene pulaua jeti konu putumo.", 'en'],
    ["You might hear a pin drop.", "tu mei oo peli sumole souna.", 'en'],
    ["Tom is photogenic.", "Tomu pio piete inute mene pika.", 'en'],
    ["The professor scolded John for skipping class.", "mupopa pasu sukoto Sonu, pikosu Sonu pasu no iko tote kulasa.", 'en'],
    ["Tom skipped school yesterday.", "Tomu pasu no iko tote sukula jesutea.", 'en'],
    ["Let's play hooky today.", "misu no iko tote sukula tuteia!", 'en'],
    ["I've given up my brother for dead.", "mi pinu omo mi pulata pio tite.", 'en'],
    ["His wife has started to work out of necessity.", "li waipa pinu sutato wokona, pikosu li pio nese.", 'en'],
    ["There is no room for doubt.", "tetona no alo.", 'en'],
    ["I'm a salesperson.", "mi pio kupela.", 'en'],
    ["She prides herself on her driving skill.", "li pio pulae paute li tulaona sukita.", 'en'],
    ["This movie sucks.", "iliu mupa pio telape.", 'en'],
    ["She is inclined to take a nap.", "li opi teko naja.", 'en'],
    ["John and Mary always walk hand in hand.", "Sonu e Meali aloi olako mene ena e waka.", 'en'],
    ["My sons are in the heyday of youth.", "mene mi sona alo inute juwa mosi kute taima.", 'en'],
    ["Tom opened the door and the dog ran out.", "Tomu pasu apelo tola, e tuka pasu lano tote utuwa.", 'en'],
    ["What do you do to stay in shape?", "tu topo wata pote tu ilapa ka?", 'en'],
    ["Santa Claus was standing in the garden.", "Sanuta pasu konu tato inute kaloma.", 'en'],
    ["Italy is bounded on the north by Switzerland.", "Itali pio Suitalanuto susa.", 'en'],
    ["He will succeed to the throne.", "li putu pekomo lulela.", 'en'],
    ["The pond dried up in hot weather.", "ponuma pasu pekomo tulaie inute ote weta.", 'en'],
    ["Let's go eat.", "misu ito!", 'en'],
    ["Children often wet their beds at night.", "mene silupa opi koso lisu pita wete atute naita.", 'en'],
    ["Do I turn left at the first stoplight?", "mi tuluno tote lope sesa atute situna semuna pa ka?", 'en'],
    ["I'm feeling stressed.", "mi konu pilo motuja.", 'en'],
    ["That sword is fit for a prince.", "teliu suwosa pio kute pote jujima.", 'en'],
    ["My new pair of shoes are made of leather.", "somena meko mi nue sua pulomute likema.", 'en'],
    ["I bought a suit with two pairs of pants.", "mi pasu puo suewa witute to pasuna.", 'en'],
    ["Let me think about that a bit more.", "mi moli putu omo paute teliu.", 'en'],
    ["Don't skip class.", "iko tote kulasa!", 'en'],
    ["They walked hand in hand.", "lisu pasu olako mene ena, e lisu pasu wako.", 'en'],
    ["I am so stressed.", "mi pilo motuja.", 'en'],
    ["She got angry because she skipped work.", "li pasu pekomo ane, pikosu li pasu no iko tote soja.", 'en'],
    ["私は彼がすぐに勘定を支払うよう要求した。", "mi pasu tano li sati suni pako ukena.", 'ja'],
    ["医者は私に休むように忠告した。", "toka pasu lekopo mi sati lesuno.", 'ja'],
    ["先生は私に休むように指示した。", "titusa pasu olo mi sati lesuno.", 'ja'],
    ["彼は私に行くように合図した。", "li pasu juo mi sati iko.", 'ja'],
    ["もう一度選ばなければならない。", "masi aki tuso.", 'ja'],
    ["電車通勤です。", "pio ikona atute tulena tote soja.", 'ja'],
    ["みんな仲良くしましょう。", "ewa tuki pekomo pulena!", 'ja'],
    ["The printer's out of ink.", "nilila no oto ijaka.", 'en'],
    ["We are out of milk.", "misu no oto miluka.", 'en'],
    ["He studies much harder than before.", "li sutuko moli aluki tanute pasa.", 'en'],
    ["都会への憧れがある。", "konu jilupo tote metopa.", 'ja'],
    ["仲直りは難しい。", "lewonona pio tipike.", 'ja'],
    ["She showed empathy for him.", "li pasu umajo witute li.", 'en'],
    ["Empathy is important.", "umajona pio ime.", 'en'],
    ["We need reconciliation.", "misu nijo lewonona.", 'en'],
    ["The handover was quick.", "awewona pasu pio pasute.", 'en'],
    ["I always procrastinate.", "mi aloi potuto mene sina.", 'en'],
    ["Don't procrastinate.", "no potuto mene sina!", 'en'],
    ["Underline the word.", "tiwo laina unate wota!", 'en'],
    ["He underlined the word.", "li pasu tiwo laina unate wota.", 'en'],
    ["3月末に行く。", "iko atute enapa inute monata te.", 'ja'],
    ["映画の終わりに泣いた。", "pasu kulaio atute mupa enapa.", 'ja'],
    ["来年の初めに始める。", "sutato atute pekina nete ila.", 'ja'],
    ["年末年始は休みです。", "ila enapa e ila pekina pio olima.", 'ja'],
    ["終わりに近づく。", "apuwo tote enapa.", 'ja'],
    ["3月の初めに会った。", "pasu mito atute pekina inute monata te.", 'ja'],
    ["最初にスープを飲んだ。", "pasu liko suma atute pekina.", 'ja'],
  ];
  for (const [text, want, lang] of rows) {
    const r = translator.translate(text, lang);
    assert.equal(r.logi, want, text);
    assert.deepEqual(r.unknown, [], text);
  }
});

test('提案070: 節のつなぎ、逆の意味になる形、会話に多い語、everyone の持ち主（v0.75）', () => {
  const rows = [
    ["この荷物を預かっていただけますか。", "pilisu, tu kani oto iliu lukapa ka?", 'ja'],
    ["先生から連絡をいただいています。", "konu leso kenuna pulomute titusa.", 'ja'],
    ["その映画、ちょっと興味あるな。", "inuta sumoli alo teliu mupa.", 'ja'],
    ["田中さん、明日学校に行かれますよね。", "Tanaka, iko tote sukula moloa.", 'ja'],
    ["彼の言うことが分かる気がします。", "weko sina ta li juo ta.", 'ja'],
    ["あなたの仰る通りです。", "tu pio kolete.", 'ja'],
    ["一時間ほどいただきたいです。", "wonuto pa ula.", 'ja'],
    ["You don't really have to wait.", "tu no nijo matona.", 'en'],
    ["Oh, like a hotel.", "li alo kasolu ota.", 'en'],
    ["Please put these books in order.", "pilisu, apano mene iliu pupa!", 'en'],
    ["It can't be helped.", "otese weia no alo.", 'en'],
    ["I will call you shortly.", "mi suni putu kolo tu.", 'en'],
    ["Is there an English-speaking doctor?", "toka ta li toko emula alo ka?", 'en'],
    ["Let's go with your plan.", "misu tuso tu puloa!", 'en'],
    ["This field yielded good results.", "iliu pilusa pasu kipo mene kute leta.", 'en'],
    ["I am waiting for a quote from the shop.", "mi konu mato pote pelika pulomute sopa.", 'en'],
    ["Will the company cover the hotel?", "komapa putu pako ota ka?", 'en'],
    ["Can I charge it to my room?", "mi kani ano li tote mi luma pila ka?", 'en'],
    ["We stopped because of the absence of water.", "misu pasu sutopo pikosu jeta soloka.", 'en'],
    ["How have things been at school?", "tu aua alo atute sukula ka?", 'en'],
    ["Were I rich, I would buy it.", "ipu mi wutu pio lise, mi wutu puo li.", 'en'],
    ["Hello, this is Mary speaking.", "kelosu, iliu pio Meali.", 'en'],
    ["Compared to my brother, I am short.", "mi pio moli solume tanute mi pulata.", 'en'],
    ["明後日によろしくお願いします。", "pilisu, topo li to teia aputi!", 'ja'],
    ["タクシー代は経費で出る。", "komapa pako takuta mopa.", 'ja'],
    ["弟は授業の予習をしない。", "pulata no sutuko pipolu lekika.", 'ja'],
    ["Our cat gave birth to three kittens.", "misu kata pasu sapono te silupa kata.", 'en'],
    ["Looking back, I was very lucky.", "wenute mi omo naka, mi peli pasu pio mume.", 'en'],
    ["The dinner comes with soup.", "tinepa palo suma.", 'en'],
    ["Hello Mr. Fukushima, how are you?", "kelosu. Pukusima. tu pio miwe ka?", 'en'],
    ["朝早くにすみません。", "pikosu ewi pasu tipupo inute mola, pio moke.", 'ja'],
    ["He is holding back his anger.", "li konu saputo li ana.", 'en'],
    ["Is your father off on Sunday?", "tu pama lesuno onute sunuta ka?", 'en'],
    ["The delay was my fault.", "mi pasu koso telona.", 'en'],
    ["何回来ることになりますか。", "komo aua mene taima ka?", 'ja'],
    ["この箱を開けていただいてもいいですか。", "pilisu, tu kani apelo iliu peka ka?", 'ja'],
    ["社長から名前は伺っています。", "nema konu oo pulomute putesa.", 'ja'],
    ["必要があれば、手伝います。", "ipu pio nese, elupo.", 'ja'],
    ["Wash the dishes when you're done.", "waso mene pula, wenute tu pino!", 'en'],
    ["What's up, Ken?", "Kenu, wata konu apo ka?", 'en'],
    ["How is your homework coming along?", "tu omua aua konu iko ka?", 'en'],
    ["How do you think your mother is doing?", "tu mama aua pio ka?", 'en'],
    ["We want to switch seats.", "misu wonuto tasona mene seta.", 'en'],
    ["Please hold while I check.", "pilisu, mato, wailu mi jejo!", 'en'],
    ["This area is very quiet.", "iliu pupaka peli pio kue.", 'en'],
    ["He bought a trial ticket.", "li pasu puo tesa tikata.", 'en'],
    ["How familiar are you with this song?", "tu aua poni mo iliu soma ka?", 'en'],
    ["電車が遅れたみたいなので、少し待ってください。", "pilisu, pikosu tulena simo jame, sumoli mato!", 'ja'],
    ["うん、それはそうだったね。", "jesu, li pio kolete.", 'ja'],
    ["本日はお電話ありがとうございました。", "mi tanako tu pote tela.", 'ja'],
    ["ただ、一つ問題がある。", "patu pa pulopa alo.", 'ja'],
    ["母も喜ぶでしょうし。", "pikosu mama olusi putu lemao.", 'ja'],
    ["あと、牛乳も買ってください。", "pilisu, e olusi puo miluka!", 'ja'],
    ["本社のような会社に入りたいです。", "wonuto enatona komapa nenita nuila e sime komapa.", 'ja'],
    ["いつ帰るんでしょうか。", "letulo atute wena ka?", 'ja'],
    ["私の弟なんですが、まだ来ません。", "pio mi pulata, patu jeti no komo.", 'ja'],
    ["手伝おうかと思いまして。", "pulao elupona.", 'ja'],
    ["早く寝といた方がいいよ。", "sati ewi neo.", 'ja'],
    ["では、また後ほど。", "misu aki mito!", 'ja'],
    ["全部でいくらになりますか。", "epuli pio aua mene ka?", 'ja'],
    ["月曜日もしくは火曜日に来てください。", "pilisu, komo tote moputa o tusuma!", 'ja'],
    ["荷物は問題なく届いた。", "lukapa sapi pasu liwo.", 'ja'],
    ["今、母と話していたところだ。", "naui pasu konu toko witute mama.", 'ja'],
    ["鍵を開けとくよ。", "apelo kia.", 'ja'],
    ["Come on in, Tom.", "Tomu, enato!", 'en'],
    ["Really enjoyed it.", "mi leai pasu enuso li.", 'en'],
    ["Well don't work too hard.", "tui aluki no woko!", 'en'],
    ["So here is the new list.", "nue saluna ili alo.", 'en'],
    ["Sorry to hear that you're sick.", "pio moke pikosu li oo tu pio sike.", 'en'],
    ["How much is this chair again?", "iliu sila pio aua mene ka?", 'en'],
    ["近況を手紙に書いた。", "pasu kako naue ajiwa onute sita.", 'ja'],
    ["子どもが背伸びをした。", "silupa pasu ekeko pota.", 'ja'],
    ["家で選び直した。", "aki pasu tuso atute usa.", 'ja'],
    ["あの休憩所は広い。", "teliu lesuna pupaka pio wite.", 'ja'],
    ["新しい勉強会を始めた。", "pasu sutato nue sutukona mitina.", 'ja'],
    ["もう一度選び直した。", "aki pasu tuso.", 'ja'],
    ["切手をたくさん買い集めた。", "meni pasu puo sutima.", 'ja'],
    ["行くとは限らない。", "no suli iko.", 'ja'],
    ["行かないとも限らない。", "mei iko.", 'ja'],
    ["どちらも好きではない。", "iliu mene sina no pio suke.", 'ja'],
    ["行かないでほしい。", "no wonuto tu tote ikona.", 'ja'],
    ["何でもない。", "pulopa no alo.", 'ja'],
    ["I don't really have to go.", "mi no nijo ikona.", 'en'],
    ["Nobody doesn't know.", "ewa mo.", 'en'],
    ["I don't have any friends.", "mi no oto pulena.", 'en'],
    ["I would rather not go.", "mi no wonuto ikona.", 'en'],
    ["Too bad you can't come.", "li pio sae, pikosu tu kani no komo.", 'en'],
    ["It's far from cheap today.", "li no pio site tuteia.", 'en'],
    ["ちょっと時間があるな。", "taima sumoli alo.", 'ja'],
    ["会ったことがないわけではないよ。", "li no pio tulue ta nepi pinu mito ta.", 'ja'],
    ["兄は医者だし。", "pikosu pulata pio toka.", 'ja'],
    ["The road is quiet, to be honest.", "loka oni pio kue.", 'en'],
    ["Yeah, why don't you go?", "tu sati iko.", 'en'],
    ["電車が遅れたので、家に帰った。", "pikosu tulena pio jame, pasu letulo tote usa.", 'ja'],
    ["電車が遅れたそうなので、家に帰った。", "pikosu lisu juo tulena pio jame, pasu letulo tote usa.", 'ja'],
    ["仕事が終わらないわけで、家に帰った。", "pikosu soja no pino, pasu letulo tote usa.", 'ja'],
    ["電車が遅れたということで、家に帰った。", "pikosu tulena pio jame, pasu letulo tote usa.", 'ja'],
    ["兄は医者かもしれないので、父に電話します。", "pikosu pulata puloki pio toka, pulata pono pama.", 'ja'],
    ["兄は医者なんですが、友達と行きたい。", "pulata pio toka, patu pulata wonuto ikona witute pulena.", 'ja'],
    ["仕事が終わりませんし、家に帰った。", "pikosu soja no pino, pasu letulo tote usa.", 'ja'],
    ["先生に質問したくて、家に帰った。", "pikosu wonuto topona kuwea tote titusa, pasu letulo tote usa.", 'ja'],
    ["兄は医者で、父に電話します。", "pulata pio toka, e pulata pono pama.", 'ja'],
    ["電車が遅れたらしいけど、家に帰った。", "tulena simo jame, patu pasu letulo tote usa.", 'ja'],
    ["電車が遅れたところ、父に電話した。", "wenute tulena pio jame, pasu pono pama.", 'ja'],
    ["窓を開けてもらっていいですか。", "pilisu, tu kani apelo winuta ka?", 'ja'],
    ["母に窓を開けてと言われた。", "mama pasu juo sati apelo winuta.", 'ja'],
    ["窓を開けたままにした。", "pasu apelo winuta, e pasu no taso.", 'ja'],
    ["窓を開けるだけでいい。", "apelona winuta onuli pio nese.", 'ja'],
    ["お茶でもどう？", "tu wonuto tia ka?", 'ja'],
    ["それで結構です。", "li pio oke.", 'ja'],
    ["手伝ってくれて助かります。", "elupo, e pio kupape.", 'ja'],
    ["父がお世話になっております。", "mi aloi tanako pote elupona pama tote tu.", 'ja'],
    ["窓を開けていただけると助かります。", "ipu apelo winuta, pio kupape.", 'ja'],
    ["窓を開けさせていただきます。", "apelo winuta.", 'ja'],
    ["窓を開けた方がいいですか。", "sati apelo winuta ka?", 'ja'],
    ["Is it okay to open the window?", "mi kani apelo winuta ka?", 'en'],
    ["I managed to open the window.", "mi kani pinali pasu apelo winuta.", 'en'],
    ["That's too bad.", "teliu pio wita.", 'en'],
    ["お金が全然ないから、寝る。", "pikosu mopa komuti no alo, neo.", 'ja'],
    ["時間がもうないから、帰る。", "pikosu taima oleti no alo, letulo.", 'ja'],
    ["妹は学生でしょう。", "sula putu pio sutua.", 'ja'],
    ["子どもでもうまく書ける。", "silupa kani poni olusi kako.", 'ja'],
    ["母が窓を開けてと言った。", "mama pasu juo sati apelo winuta.", 'ja'],
    ["先生に静かにしてと言われた。", "titusa pasu juo sati no kukamo.", 'ja'],
    ["田中さん、明日行きますか。", "Tanaka, iko moloa ka?", 'ja'],
    ["昨日はありがとう。", "mi tanako tu pote jesutea.", 'ja'],
    ["四半期が終わった。", "te monata pasu pino.", 'ja'],
    ["会社の規模を知りたい。", "wonuto mona komapa kisa.", 'ja'],
    ["Everyone's happy.", "ewa pio ape.", 'en'],
    ["Nobody's perfect.", "awa no pio peline.", 'en'],
    ["It wasn't anyone's fault.", "li pasu no pio awa polosa.", 'en'],
    ["I like someone's new idea.", "mi laiko somena nue aita.", 'en'],
    ["I am the only student here.", "mi onuli ili pio sutua.", 'en'],
    ["He is in his forties.", "li oto luwi ku pulu ila.", 'en'],
    ["I know how long it takes to make the bread.", "mi mo aua mene taima pio nese pote mekona pana ka.", 'en'],
    ["We sold more last quarter.", "misu moli pasu selo sese te monata.", 'en'],
    ["I will follow up tomorrow.", "mi aki putu monumo tu moloa.", 'en'],
  ];
  for (const [text, want, lang] of rows) {
    const r = translator.translate(text, lang);
    assert.equal(r.logi, want, text);
    assert.deepEqual(r.unknown, [], text);
  }
});

test('提案071: 会話の続き、Please と疑問文のつなぎ、言いかえの比べ直し（v0.76）', () => {
  const rows = [
    ["社長も出席されるそうです。", "lisu juo putesa olusi atemo.", 'ja'],
    ["ついでに牛乳を買ってきてくれる？", "tu kani puo miluka pote omoma ka?", 'ja'],
    ["どうして信じてくれないの？", "waia no pipo ka?", 'ja'],
    ["続けられるか自信がないな。", "kowuwa ta konupo ta no alo.", 'ja'],
    ["お土産を買ってきたので、どうぞ。", "pilisu, pikosu pasu puo sunena, leso!", 'ja'],
    ["質問は最後にまとめて受けます。", "epuli leso kuwea atute enapa.", 'ja'],
    ["素直になるのが一番だよ。", "pekomona opeme pio mosi kute.", 'ja'],
    ["時間が経つのは早いですね。", "ewi paso taima.", 'ja'],
    ["今日はここまでにしましょう。", "misu pino tuteia!", 'ja'],
    ["売上が去年より二割も伸びました。", "mopa ta somena pasu selo ta pasu ipuko to pulu pepuka pulomute sese ila.", 'ja'],
    ["次の会議までに各自で考えてきてください。", "pilisu, kanao pipolu nete kopuka!", 'ja'],
    ["発表の時間は一人十五分です。", "anija taima alo pa pulu pe minuta atute ituse mana.", 'ja'],
    ["電気がついたままだよ。", "laita jeti konu sipo.", 'ja'],
    ["駅の近くに新しいラーメン屋ができたらしいよ。", "li simo somena pasu meko nue lamena sopa nilute sutea.", 'ja'],
    ["お子さんはおいくつですか。", "silupa oto wata ila ka?", 'ja'],
    ["一人だとさぼってしまうから、誘ってくれて嬉しいよ。", "wenute pio pa mana, pikosu susalo, pikosu pasu enipo, pio kulate.", 'ja'],
    ["何時までに行かなければなりませんか。", "masi iko pipolu wata ula ka?", 'ja'],
    ["行かなきゃだめ？", "masi iko ka?", 'ja'],
    ["おめでとう、頑張ったかいがあったね。", "mi selepo tu. pasu sunupo, e pasu pio kute.", 'ja'],
    ["折り返しお電話いただけますか。", "pilisu, tu kani moli leti pono ka?", 'ja'],
    ["予算を超えてしまうので、今回は見送ります。", "pikosu pio moli ile tanute lutaka, naui no puo.", 'ja'],
    ["少々お待ちください、確認してまいります。", "pilisu, sumoli mato! jejo.", 'ja'],
    ["席は禁煙ですか、喫煙ですか。", "mi kani sumoko atute seta ka?", 'ja'],
    ["友達とうまくいっていないみたいなの。", "li simo no pio pulena kute pulena.", 'ja'],
    ["そっとしておいてあげよう。", "misu alujo tipupona!", 'ja'],
    ["漢字を覚えるのが苦手です。", "kani poni no upo kanesa.", 'ja'],
    ["締め切りに間に合わないかもしれない。", "mei no alimo tote titija.", 'ja'],
    ["昨日、財布を落としちゃって。", "pinu tulopo waleka jesutea.", 'ja'],
    ["何を着ていけばいいかな。", "sati kio wata ka?", 'ja'],
    ["休みの日は、たいてい本を読んで過ごします。", "usui loto pupa atute olima teia.", 'ja'],
    ["今度みんなで集まろうって話になった。", "tuki pasu poso katelona witute ewa nete taima.", 'ja'],
    ["三日から五日ほどかかると思います。", "puloki teko pulomute te teia pe teia.", 'ja'],
    ["彼、最近元気がないけど、何かあったのかな。", "li leseni no pio miwe, patu li pasu alo sema ka?", 'ja'],
    ["私はこの仕事にやりがいを感じない。", "mi iliu soja no pio enuke.", 'ja'],
    ["お先にお風呂どうぞ。", "pilisu, waso selu atute pekina!", 'ja'],
    ["お客様をお待たせしないようにしてください。", "pilisu, no koso kesuta tote matona!", 'ja'],
    ["こちらこそ、よろしくお願いします。", "mi olusi topo wesa.", 'ja'],
    ["お世話になっております。", "mi aloi tanako tu.", 'ja'],
    ["午後なら空いています。", "taima alo inute apuja.", 'ja'],
    ["この近くにおいしい店を知りませんか。", "mo telise sopa nilute ili ka?", 'ja'],
    ["三日坊主にならないようにね。", "pilisu, suni no alujo!", 'ja'],
    ["父は酒もたばこもやめた。", "pama pasu alujo kikua e sumokona.", 'ja'],
    ["弟とけんかして、口をきいていない。", "topo juala witute pulata, e konu no toko.", 'ja'],
    ["今ちょっと手が離せないんだ。", "naui pio wuje.", 'ja'],
    ["添付ファイルが開けません。", "kani no apelo mela tokema.", 'ja'],
    ["担当者に代わりますので、少々お待ちください。", "pilisu, pikosu otese mana toko, sumoli mato!", 'ja'],
    ["待ち合わせは何時だっけ？", "mito atute wata ula ka?", 'ja'],
    ["割り勘にしよう。", "misu sepapi pako!", 'ja'],
    ["今日は私がおごるよ。", "mi pako tuteia.", 'ja'],
    ["もっと安い部屋はありませんか。", "moli site luma alo ka?", 'ja'],
    ["急ぐ必要はありませんか。", "no nijo ulona ka?", 'ja'],
    ["この本は借りられますか。", "kani popo iliu pupa ka?", 'ja'],
    ["アルバイトは週に三回しています。", "konu woko pa wika te taima.", 'ja'],
    ["空港まで車で送ってあげるよ。", "akojo tote epa atute kala.", 'ja'],
    ["Please answer.", "pilisu, anuso!", 'en'],
    ["Please rest if you are tired.", "pilisu, lesuno, ipu tu pio tilete!", 'en'],
    ["Please answer after you read this email.", "pilisu, anuso, aputi tu loto iliu mela!", 'en'],
    ["Or can you go?", "o tu kani iko ka?", 'en'],
    ["But can you swim?", "patu tu kani suwimo ka?", 'en'],
    ["But is it true?", "patu li pio tulue ka?", 'en'],
    ["Will you eat now, or will you wait?", "tu naui putu ito, o tu putu mato ka?", 'en'],
    ["Do you want to eat out, or should we cook at home?", "tu wonuto itona atute sokuta, o misu sati kuko atute usa ka?", 'en'],
    ["Walking for thirty minutes is useful.", "ipu tu wako te pulu minuta, li pio use.", 'en'],
    ["I usually spend my days off reading.", "mi usui loto onute mi olima.", 'en'],
    ["Whether he comes depends on the weather.", "mi no mo li putu komo ka. li tepepo onute weta.", 'en'],
    ["That must be hard.", "teliu suli pio aluke.", 'en'],
    ["That must have been tough.", "teliu suli pasu pio sutete.", 'en'],
    ["I'll get back to you after I talk to my boss.", "mi putu monumo tu, aputi mi toko tote mi pusa.", 'en'],
    ["We'll pass this time.", "misu putu no topo li iliu taima.", 'en'],
    ["My son is out at the moment.", "mi sona naui no alo atute usa.", 'en'],
    ["She is all right at the moment.", "li naui pio oke.", 'en'],
    ["What did you do over the weekend?", "tu pasu topo wata onute wikepa ka?", 'en'],
    ["I'm going to be working in Osaka starting next month.", "mi putu konu woko atute Osaka pulomute nete monata.", 'en'],
    ["I've been so busy getting ready to move that I haven't slept at all.", "mi peli pio wuje witute pekomona lipe pote mujona, sonu mi enuti pinu no neo.", 'en'],
    ["I'm not sure I can keep it up.", "mi no mo mi kani konupo li ka.", 'en'],
    ["It's hard to bring it up.", "li pio tipike juona li.", 'en'],
    ["We made up.", "misu aki pasu pekomo mene pulena.", 'en'],
    ["Try turning it off and on again.", "elalo li, e aki ikajo li!", 'en'],
    ["Can you get some milk while you're at it?", "tu kani olusi puo some miluka ka?", 'en'],
    ["My alarm didn't go off.", "mi sijeta pasu no lijo.", 'en'],
    ["Whose turn is it to walk the dog?", "kua putu wako tuka iliu taima ka?", 'en'],
    ["That day doesn't work for me.", "teliu teia no pio kute pote mi.", 'en'],
    ["Can I get my money back?", "tu kani letulo mi mopa ka?", 'en'],
    ["It's only been a week since I bought it.", "mi onuli pasu puo li pa wika pipolu.", 'en'],
    ["My bags are too heavy to carry by myself.", "mene mi teka peli pio ipe, sonu mi kani aloni no kalo lisu.", 'en'],
    ["You should stay away from alcohol for a while.", "tu sati oiti no liko kikua.", 'en'],
    ["He isn't getting along with his friends.", "li no pio pulime witute mene li pulena.", 'en'],
    ["My coworkers are all nice, so that helps.", "mene mi loliwa pio naise, sonu teliu elupo.", 'en'],
    ["He's been feeling down lately.", "li leseni pio sae.", 'en'],
    ["Let's leave him alone.", "misu no sao li!", 'en'],
    ["I might not make the deadline.", "mi mei no pino pipolu titija.", 'en'],
    ["Can you make the deadline?", "tu kani pino pipolu titija ka?", 'en'],
    ["My phone was dead.", "mi tela pasu no oto paweka.", 'en'],
    ["Think for yourself without looking at the answer.", "aloni omo wipate siona anusa!", 'en'],
    ["It's nothing serious, so don't worry.", "li no pio lole, sonu no wuwo!", 'en'],
    ["Don't keep the customers waiting.", "no koso mene kesuta tote matona!", 'en'],
    ["I fell asleep with the air conditioner on.", "mi pasu neo, e mi pasu no elalo eluka.", 'en'],
    ["Do you take credit cards?", "mi kani pako witute jiluwa ka?", 'en'],
    ["Is there anywhere you'd like to go?", "tu wonuto ikona atute wela ka?", 'en'],
    ["Are pets allowed?", "mi kani ili kipo anuma ka?", 'en'],
    ["I've already booked the hotel.", "mi oleti pinu topo losela pote ota.", 'en'],
    ["Can I check out this book?", "mi kani popo iliu pupa ka?", 'en'],
    ["It's my treat today.", "mi putu pako tuteia.", 'en'],
    ["There are more people than I expected.", "mi pasu omo mene lese mana pasu alo.", 'en'],
    ["I'm running late.", "mi pio jame.", 'en'],
    ["Can we push the meeting back to four?", "misu kani taso mitina taima tote ula ku ka?", 'en'],
    ["My brother just had a baby.", "mi pulata leseni pasu oto pepa.", 'en'],
    ["Who used it last?", "sese mana ta li pasu juso li pasu pio kua ka?", 'en'],
    ["Can I pay in installments?", "mi kani pako sumole epule monata ka?", 'en'],
  ];
  for (const [text, want, lang] of rows) {
    const r = translator.translate(text, lang);
    assert.equal(r.logi, want, text);
    assert.deepEqual(r.unknown, [], text);
  }
});

test('提案072: よく使う語の穴うめと、点検 第9回の形（v0.77）', () => {
  const rows = [
    ["It is a national holiday.", "li pio kanuta olima.", 'en'],
    ["The national team won the game.", "kanuta tiwa pasu wino kema.", 'en'],
    ["The national football team won.", "kanuta tiwa sowupa pasu wino.", 'en'],
    ["It is a political problem.", "li pio nolita pulopa.", 'en'],
    ["The question is political.", "kuwea alo paute nolita.", 'en'],
    ["He has a military career.", "li oto aluma kawila.", 'en'],
    ["This is new technology.", "iliu pio nue sukita.", 'en'],
    ["The community helped him.", "mene mana kijepa pasu elupo li.", 'en'],
    ["We need global cooperation.", "misu nijo wola kupika.", 'en'],
    ["Global warming is a serious problem.", "limona inute wola temupa pio lole pulopa.", 'en'],
    ["He is a legal expert.", "li pio ekupa ta li pio laie atute loa.", 'en'],
    ["It is legal.", "li pio laie atute loa.", 'en'],
    ["The unknown man came in.", "mata ta somena no mo ta pasu enato.", 'en'],
    ["I saw an unknown animal.", "mi pasu sio anuma ta somena no mo ta.", 'en'],
    ["She helps disabled people.", "li elupo mene mana ta li kani pupi no mujo.", 'en'],
    ["This is an automatic door.", "iliu pio tola ta li kani mujo atute selu.", 'en'],
    ["The door is automatic.", "tola kani mujo atute selu.", 'en'],
    ["He banned smoking.", "li pasu pujio sumokona.", 'en'],
    ["The law bans smoking.", "loa pujio sumokona.", 'en'],
    ["They reported the accident.", "lisu pasu juo akika.", 'en'],
    ["He represented our company.", "li pasu mowo misu komapa.", 'en'],
    ["We analyzed the data.", "misu pasu anajo tewa.", 'en'],
    ["He was inspired by the book.", "pupa pasu enomo li.", 'en'],
    ["The company launched a new product.", "komapa pasu sutato nue paloa.", 'en'],
    ["Several residents complained.", "sepele mana ta li teli lipo pasu kimulo.", 'en'],
    ["The user must enter a password.", "mana ta li juso li masi enato pasiwa.", 'en'],
    ["The gang robbed the bank.", "mene kumuwa kijepa pasu tepumo puka.", 'en'],
    ["He is somewhat tired.", "li sumoli pio tilete.", 'en'],
    ["Previously, he lived here.", "li ili pasu lipo inute pasa.", 'en'],
    ["He was tired; therefore, he went home.", "li pasu pio tilete, sonu li pasu letulo.", 'en'],
    ["Thus, we lost the game.", "sonu misu pasu luso kema.", 'en'],
    ["The box is beneath the table.", "peka alo unate tepa.", 'en'],
    ["We went there via Tokyo.", "misu teli pasu iko tutute Tokio.", 'en'],
    ["The upcoming event is important.", "nete epena pio ime.", 'en'],
    ["He suffered a serious injury in combat.", "li pasu sukelo lole inila inute pamula.", 'en'],
    ["She has mental problems.", "li oto aluta mene pulopa.", 'en'],
    ["Mental health is important.", "aluta ilapa pio ime.", 'en'],
    ["The royal family lives in the palace.", "kina pamipa lipo inute walaja.", 'en'],
    ["The industrial revolution changed the world.", "inuma leposa pasu taso wola.", 'en'],
    ["The civil war ended.", "mene sitia woa pasu pino.", 'en'],
    ["He is a talented musician.", "li pio sukope musaja.", 'en'],
    ["The technique is simple.", "meta pio simupe.", 'en'],
    ["The communities worked together.", "mene mana mene kijepa tuki pasu woko.", 'en'],
    ["Many companies are looking for workers.", "mene komapa konu satuso mene wolupa.", 'en'],
    ["The agencies helped the refugees.", "mene opisa pasu elupo lopika.", 'en'],
    ["The hurricane destroyed the town.", "lata pasu puleko tona.", 'en'],
    ["He was dressed in black.", "li pasu kio pulake kulosa.", 'en'],
    ["The inhabitants of the island are kind.", "mene mana ta li lipo inute aila pio kaie.", 'en'],
    ["The referee stopped the game.", "kema jaja pasu sutopo kema.", 'en'],
    ["The colony became independent.", "ala ta somena pasu kono ta atute otese kanuta pasu pekomo imike.", 'en'],
    ["They condemned the attack.", "lisu pasu pumamo takona.", 'en'],
    ["The tumor was removed.", "somena pasu lemoto male lumata.", 'en'],
    ["He has a sensible plan.", "li oto sumae puloa.", 'en'],
    ["She is obsessed with cats.", "li pio kuluse witute mene kata.", 'en'],
    ["He was reluctant to go.", "li pasu no wonuto ikona.", 'en'],
    ["The survivors were taken to a hospital.", "somena pasu teko luwopa tote osa.", 'en'],
    ["The civilians were killed.", "somena pasu kilo mene sitia.", 'en'],
    ["He is my mentor.", "li pio mi titusa.", 'en'],
    ["The building collapsed.", "nuila pasu kolamo.", 'en'],
    ["The treasure was hidden.", "somena pasu ipo tusila.", 'en'],
    ["This is a memorable day.", "iliu pio ime teia.", 'en'],
    ["The remedy is simple.", "ilona pio simupe.", 'en'],
    ["The infection spread quickly.", "wisisa pasuti pasu supulo.", 'en'],
    ["He was arrested by the patrol.", "kopa pasu aleo wuta tote li.", 'en'],
    ["The meat is toxic.", "mita pio tokuse.", 'en'],
    ["He verified the information.", "li pasu jejo inopa.", 'en'],
    ["They applauded the singer.", "lisu pasu ipojo sinela.", 'en'],
    ["The machine is portable.", "masina pio laite.", 'en'],
    ["Have you made the train reservation yet?", "tu oleti pasu topo losela pote tulena ka?", 'en'],
    ["I made a hotel reservation.", "mi pasu topo losela pote ota.", 'en'],
    ["Please fill out this form at the counter.", "pilisu, kako onute iliu pipa atute tesuka!", 'en'],
    ["May I see your ID?", "mi kani sio tu jiluwa ka?", 'en'],
    ["The people next door are so noisy that I can't sleep.", "mene mi nepa peli pio noie, sonu mi kani no neo.", 'en'],
    ["We'll just have to wait until then.", "misu masi mato utilu teliu taima.", 'en'],
    ["I'm teaching my son how to swim.", "mi konu tituso suwama tote mi sona.", 'en'],
    ["She taught me to drive.", "li pasu tituso tulaona tote mi.", 'en'],
    ["I lent my sister a dress, and she got it dirty.", "mi pasu lenuto tulesa tote mi sula, e li pasu koso li tute.", 'en'],
    ["I'm scared of speaking up in meetings.", "mi pio apupe paute tokona inute mene mitina.", 'en'],
    ["I water them every morning.", "mi kipo jeta tote lisu epule mola.", 'en'],
    ["She waters the flowers.", "li kipo jeta tote mene pulaua.", 'en'],
    ["He forbade smoking.", "li pasu pujio sumokona.", 'en'],
    ["新しい商品が発売された。", "somena pasu selo nue melaja.", 'ja'],
    ["来月、展覧会が開催される。", "somena apelo ekuma nete monata.", 'ja'],
    ["イベントに参加した。", "pasu joino epena.", 'ja'],
    ["この設定を変えてください。", "pilisu, taso iliu posona!", 'ja'],
    ["映像がきれいだ。", "mupa pio kulene.", 'ja'],
    ["彼は勝手な人だ。", "li pio pupe mana.", 'ja'],
    ["新しい制度が導入された。", "somena pasu sutato nue mesena.", 'ja'],
    ["店舗の数が増えた。", "sopa numa pasu ipuko.", 'ja'],
    ["彼女は有名な声優だ。", "li pio pamuse pisa akuwa.", 'ja'],
    ["データを分析した。", "pasu anajo tewa.", 'ja'],
    ["問題は解消した。", "pasu soluko pulopa.", 'ja'],
    ["性能がいい。", "paua pio kute.", 'ja'],
    ["敵の部隊を攻撃した。", "pasu tako enema aluma.", 'ja'],
    ["彼はその提案に懸念を示した。", "li pasu iwuto wuwona tote teliu pusonona.", 'ja'],
    ["この薬は普及している。", "iliu metisa konu etuwo.", 'ja'],
    ["計画の実現は難しい。", "puloa saka pio tipike.", 'ja'],
    ["夢を実現したい。", "wonuto kosona tulima tote mukutona.", 'ja'],
    ["条件を提示した。", "pasu mowo nese sina.", 'ja'],
    ["面白いストーリーだ。", "pio inime juwola.", 'ja'],
    ["一般の人は入れない。", "nome mana no inaso.", 'ja'],
    ["独立したい。", "wonuto pekomona pupe.", 'ja'],
    ["会社の幹部と話した。", "pasu toko witute komapa jiteta.", 'ja'],
    ["敵が撤退した。", "enema pasu talo.", 'ja'],
    ["味方が少ない。", "uta pio sukate.", 'ja'],
    ["彼はベテランだ。", "li pio pejepa.", 'ja'],
    ["スケジュールを確認してください。", "pilisu, jejo setupa!", 'ja'],
    ["機械を起動した。", "pasu pujowo masina.", 'ja'],
    ["スピードを落としてください。", "pilisu, tulopo lupiwa!", 'ja'],
    ["ルールを守りなさい。", "polo lula!", 'ja'],
    ["この地域は地震の後、復興した。", "iliu nulowa pasu leketo aputi ijuta.", 'ja'],
    ["彼はドラマに出演した。", "li pasu lepo tote nula.", 'ja'],
    ["彼は病院に通院している。", "li konu kometo tote osa.", 'ja'],
    ["新種の虫が見つかった。", "somena pasu paino nue sola inusa.", 'ja'],
    ["昼夜の区別がない。", "nuna e naita tisuna no alo.", 'ja'],
    ["彼は敗退した。", "li pasu laso.", 'ja'],
    ["敵を撃退した。", "pasu topulo enema.", 'ja'],
    ["この川の水質は悪い。", "iliu lipa jeta tuneta pio male.", 'ja'],
    ["両側に木がある。", "tulia alo atute pope sesa.", 'ja'],
    ["彼は時事に詳しい。", "li leseni pio tetele tote nota.", 'ja'],
    ["彼女は面談を受けた。", "li pasu leso kopuka.", 'ja'],
    ["悪者を捕まえた。", "pasu katuso male mana.", 'ja'],
    ["私は貧血だ。", "mi pio pulota wisisa.", 'ja'],
    ["校内は静かだ。", "sukula pio kue.", 'ja'],
    ["彼は村長になった。", "li pasu pekomo pilama jiteta.", 'ja'],
    ["深海の魚は不思議だ。", "time sia tosa pio misute.", 'ja'],
    ["手下を集めた。", "pasu kolepo wupola.", 'ja'],
    ["古墳を見に行った。", "pasu iko pote siona ole kunala.", 'ja'],
    ["ここの夜景はきれいだ。", "ili naita seneta pio piete.", 'ja'],
    ["彼は独断で決めた。", "li aloni pasu poso.", 'ja'],
    ["車検に行く。", "iko tote kala iwosa.", 'ja'],
    ["その噂は蔓延した。", "teliu lumola pasu etuwo.", 'ja'],
    ["会社は店を増設した。", "komapa pasu ipuko sopa.", 'ja'],
    ["彼は外国へ亡命した。", "li pasu esako tote otese kanuta.", 'ja'],
    ["機械が大破した。", "masina pasu sanelo.", 'ja'],
    ["薬が効いて安堵した。", "metisa pasu woko, e pasu pilo lelita.", 'ja'],
    ["彼は警察に出頭した。", "li pasu iko tote kopa.", 'ja'],
    ["期間を延長できる。", "kani ekeko pejia.", 'ja'],
    ["本を返却しながら話した。", "wailu letulo pupa, pasu toko.", 'ja'],
    ["Thanks, Mr. Brown, see you.", "Pulaunu, tanako! sio tu!", 'en'],
    ["No problem Mr. Green, I can wait.", "li pio oke. Kulinu. mi kani mato.", 'en'],
    ["Thank you, Ms. Green.", "Kulinu, mi tanako tu.", 'en'],
    ["Oh, then we will not go.", "misu putu no iko inute teliu kawa.", 'en'],
    ["Right, then I will call him.", "jesu, mi putu pono li inute teliu kawa.", 'en'],
    ["We ate dinner, then we slept.", "misu pasu ito tinepa. misu pasu neo aputi teliu.", 'en'],
    ["We ate lunch, then we went to the park.", "misu pasu ito lunusa. misu pasu iko tote paka aputi teliu.", 'en'],
    ["Hi there, I am Tom.", "kelosu, mi pio Tomu.", 'en'],
    ["Hi there!", "kelosu.", 'en'],
    ["Hello there, Mr. Smith.", "kelosu. Sumisu.", 'en'],
    ["エンジンが壊れているようなのです。", "etija simo sanelona.", 'ja'],
    ["あの人は先生の方だったんですが、名前を忘れました。", "teliu mana pasu pio titusa, patu teliu mana pasu poko nema.", 'ja'],
    ["母の気持ちが分かる気がします。", "omo weko mama pilipa.", 'ja'],
    ["週末に、休みがいるな。", "olima pio nese inute wikepa.", 'ja'],
    ["姉が来てくれてよかった。", "pikosu sula pasu komo, pio kulate.", 'ja'],
    ["この薬、苦手なんです。", "iliu metisa no pio suke.", 'ja'],
    ["Can I take Friday off?", "mi kani teko olima onute pukipa ka?", 'en'],
    ["I took a day off.", "mi pasu teko olima.", 'en'],
    ["I will get back to you tomorrow.", "mi putu monumo tu moloa.", 'en'],
    ["The bank is two blocks away.", "puka pio to sutala pulomute ili.", 'en'],
    ["It's kind of hard to explain.", "li sumoli pio tipike esupona.", 'en'],
    ["How many days has it been since the party?", "aua mene teia pasu paso aputi naluwa ka?", 'en'],
    ["She sent me the sheet.", "li pasu seno tokema tote mi.", 'en'],
    ["Fathers can take leave.", "mene pama kani teko olima.", 'en'],
    ["一つ目は値段についてです。", "puse taluka pio pelika.", 'ja'],
    ["雨になるとは限らない。", "li mei no pekomo lena.", 'ja'],
    ["弟はどちらの色も好きではない。", "pulata no laiko to kolola.", 'ja'],
    ["The hotel is far from quiet at night.", "ota enuti no pio kue atute naita.", 'en'],
    ["姉は先生かもしれないので、聞いてみます。", "sula mei pio titusa. sonu asuko.", 'ja'],
    ["海が見たくて、朝早く起きた。", "pikosu wonuto siona sia, ewi pasu oko inute mola.", 'ja'],
    ["そこの席で結構です。", "teli seta pio oke.", 'ja'],
    ["娘がお世話になっております。", "mi aloi tanako pote elupona totela tote tu.", 'ja'],
    ["That's too bad about your dog.", "mi pio moke paute tu tuka.", 'en'],
    ["画像をクリックした。", "pasu puso popa.", 'ja'],
    ["Two potential buyers came.", "to pose mana ta li puo pasu komo.", 'en'],
    ["I paid for shipping.", "mi pasu pako pote senona.", 'en'],
    ["The accounting office is closed.", "somena kuloso mopa opisa.", 'en'],
    ["猫のような目をした人だ。", "pio mana ta li oto aia ta li pasu simo kata.", 'ja'],
    ["The noise can't be helped tonight.", "awa kani no ajio neisa tonita.", 'en'],
    ["The garage gave me a quote.", "kalika pasu juo pelika tote mi.", 'en'],
    ["Charge it to my card.", "mi putu pako witute jiluwa.", 'en'],
    ["先輩に勧められて、始めました。", "pikosu sepeka pasu lekopo, pasu sutato.", 'ja'],
    ["この本は友達に勧められた。", "pulena pasu lekopo iliu pupa.", 'ja'],
    ["Hey there, how are you?", "tu aua pio ka?", 'en'],
    ["Later, he came.", "li pasu komo aputi teliu.", 'en'],
    ["We slept, then he called me.", "misu pasu neo. li pasu pono mi aputi teliu.", 'en'],
    ["私は猫が苦手だ。", "mi no laiko kata.", 'ja'],
    ["明日は晴れる気がします。", "mi omo pilito moloa.", 'ja'],
    ["誰かに見られている気がした。", "pasu omo somena sio.", 'ja'],
    ["Tom apparently waited for three hours.", "li simo Tomu pasu mato te ula.", 'en'],
  ];
  for (const [text, want, lang] of rows) {
    const r = translator.translate(text, lang);
    assert.equal(r.logi, want, text);
    assert.deepEqual(r.unknown, [], text);
  }
});
