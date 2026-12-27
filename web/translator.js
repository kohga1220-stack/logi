/*
 * Logi 翻訳機（辞書ベースの簡易翻訳）
 *
 * 日本語・英語の単純な文を Logi に訳す。辞書は web/lexicon.js（tools/build_web.py が生成）。
 * 機械翻訳ではなく、決まった文型を辞書とルールで変換するだけ。対応外の語や構文は
 * [語?] として残し、notes に理由を書く。
 *
 * ブラウザでは <script> で読み込むと window.LogiTranslator ができる。Node では require できる。
 *
 * createTranslator(lexicon, { pending: coiner }) とすると、英語の入力で辞書にない語に、
 * web/pending.js の仮の語をその場でつける（coiner = LogiPending.createPendingCoiner(lexicon)）。
 * 仮の語は、訳の文字列では「形（仮）」、items では pending: true になる。正式な語ではない。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.LogiTranslator = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var DIGITS = ['ni', 'pa', 'to', 'te', 'ku', 'pe', 'so', 'se', 'wa', 'ja'];
  var PLACES = ['', 'pulu', 'kupulu', 'mipulu'];
  var NUM_WORD_SET = {};
  DIGITS.concat(PLACES.slice(1), ['mimia', 'pina']).forEach(function (w) { NUM_WORD_SET[w] = 1; });

  // 数字 → Logi の数詞列（docs/grammar.md §5）。999兆まで。1万以上は「千」がいくつあるかで数える（docs/proposals/028）
  // 数の範囲（docs/proposals/033）: 約・より多い・未満は数の前、以上・以下は数のあと（te o moli mana = 3人以上）
  var BOUND_WORDS = { about: ['luwi'], almost: ['elumi'], over: ['moli', 'tanute'], under: ['lese', 'tanute'], min: ['o', 'moli'], max: ['o', 'lese'] };
  function boundWords(b, list) {
    if (b !== 'min' && b !== 'max') return BOUND_WORDS[b].concat(list);
    var k = 0;
    while (k < list.length && NUM_WORD_SET[list[k]]) k++;
    if (!k) k = list.length;
    return list.slice(0, k).concat(BOUND_WORDS[b], list.slice(k));
  }

  // 小数（docs/proposals/050）: 訳す途中は、1つの整数に包んで運ぶ（888 + 整数部6桁 + 小数の桁数 + 小数部6桁）
  var DEC_BASE = 8880000000000000, DEC_RE = /888([0-9]{6})([1-6])([0-9]{6})/g;
  function packDecimal(a, b) {
    b = b.replace(/0+$/, '');
    if (!b) return a;
    return a.length > 6 || b.length > 6 ? null : '888' + ('00000' + a).slice(-6) + b.length + ('00000' + b).slice(-6);
  }
  function unpackDecimal(t) { return String(t).replace('xmeans', 'means').replace(DEC_RE, function (m, a, k, b) { return +a + '.' + b.slice(6 - k); }); }

  function numberToLogi(n) {
    if (n === 0) return ['ni'];
    if (n >= DEC_BASE && n < DEC_BASE + 1e13) {
      var dp = unpackDecimal(n).split('.');
      return numberToLogi(+dp[0]).concat(['pina'], dp[1].split('').map(function (c) { return DIGITS[+c] || 'ni'; }));
    }
    if (n > 999999999999999) return ['[' + n + '?]'];
    // 100万以上は「百万」（mimia）がいくつあるかで数える。mimia は、前にある数の全部にかかる（docs/proposals/050）
    if (n > 999999) return numberToLogi(Math.floor(n / 1000000)).concat(['mimia'], n % 1000000 ? numberToLogi(n % 1000000) : []);
    if (n > 9999) {
      var below = n % 1000;
      var tail = [];
      if (below) {
        // 千より下は、これまでどおり、空いた位に ni を置く（12050 = pa pulu to mipulu ni kupulu pe pulu）
        String(below + 1000).slice(1).split('').map(Number).forEach(function (d, k, all) {
          if (d === 0 && !all.slice(k + 1).some(Boolean)) return;
          tail.push(DIGITS[d]);
          if (k < 2) tail.push(PLACES[2 - k]);
        });
      }
      return numberToLogi(Math.floor(n / 1000)).concat(['mipulu'], tail);
    }
    var digits = String(n).split('').map(Number);
    var out = [];
    var len = digits.length;
    for (var i = 0; i < len; i++) {
      var place = len - 1 - i;
      var d = digits[i];
      var laterNonZero = digits.slice(i + 1).some(function (x) { return x !== 0; });
      if (d === 0) {
        if (laterNonZero) { out.push('ni'); if (place > 0) out.push(PLACES[place]); }
      } else {
        out.push(DIGITS[d]);
        if (place > 0) out.push(PLACES[place]);
      }
    }
    return out;
  }

  function item(w, extra) {
    var o = { w: w };
    if (extra) for (var k in extra) o[k] = extra[k];
    return o;
  }
  function unknown(text) { return { w: '[' + text + '?]', unknown: text }; }
  // 訳の文字列で、仮の語のあとにつける印（docs/proposals/026 の段階2: `[walrus?]` の代わりに `wakesa（仮）`）
  var PENDING_MARK = '（仮）';
  function words(list) { return list.map(function (w) { return item(w); }); }

  function createTranslator(lexicon, options) {
    options = options || {};
    var byW = {};
    lexicon.forEach(function (e) { byW[e.w] = e; });

    // ---------------------------------------------------------------- 日本語の辞書
    var jaMap = {};
    var jaMax = 1;
    function addJa(surface, tok) {
      if (!surface) return;
      if (!jaMap[surface]) jaMap[surface] = tok;
      if (surface.length > jaMax) jaMax = surface.length;
    }

    // ---------------------------------------------------------------- 人名・地名（docs/proposals/029。dictionary/names.csv）
    var NAME_JA = {}, NAME_EN = {}, ADJ_EN = {}, NAME_BY_KEY = {}, nameMaxJa = 0;
    function nameKey(en) { return 'xnm' + en.toLowerCase().replace(/^the /, '').replace(/[^a-z]/g, ''); }
    function nameEntry(w, ja, en, kind) { return { w: w, pos: 'noun', ja: [ja], jaNote: ja, en: [en], name: kind }; }
    (lexicon.names || []).forEach(function (r) {
      var e = nameEntry(r.w, r.ja[0], r.en[0], r.kind);
      byW[r.w] = byW[r.w] || e;
      r.ja.forEach(function (j) { NAME_JA[j] = { e: e, guard: /ja/.test(r.guard) }; nameMaxJa = Math.max(nameMaxJa, j.length); });
      r.en.forEach(function (n) { NAME_EN[n] = { e: e, guard: /en/.test(r.guard) }; NAME_BY_KEY[nameKey(n)] = e; });
      if (r.adj) ADJ_EN[r.adj] = nameKey(r.en[0]);
    });
    // カタカナの音 → Logi の音（tools/names.py の kana_to_logi と同じ規則）
    var KANA_LOGI = {};
    [['', 'アイウエオ'], ['', 'ハヒフヘホ'], ['k', 'カキクケコ'], ['k', 'ガギグゲゴ'], ['s', 'サシスセソ'], ['s', 'ザジズゼゾ'], ['t', 'タチツテト'], ['t', 'ダヂヅデド'],
      ['n', 'ナニヌネノ'], ['p', 'バビブベボ'], ['p', 'パピプペポ'], ['m', 'マミムメモ'], ['l', 'ラリルレロ']].forEach(function (r) {
      r[1].split('').forEach(function (ch, k) { KANA_LOGI[ch] = r[0] + 'aiueo'.charAt(k); });
    });
    Object.assign(KANA_LOGI, { 'チ': 'si', 'ヂ': 'si', 'フ': 'pu', 'ヴ': 'pu', 'ヤ': 'ja', 'ユ': 'ju', 'ヨ': 'jo', 'ワ': 'wa', 'ヲ': 'o', 'ン': 'nu', 'ッ': '', 'ー': '' });
    var KANA_SMALL = { 'ァ': 'a', 'ィ': 'i', 'ゥ': 'u', 'ェ': 'e', 'ォ': 'o', 'ャ': 'a', 'ュ': 'u', 'ョ': 'o' };
    function kanaToLogi(kana) {
      var out = [];
      kana.replace(/ン(?=[ナニヌネノ])/g, '').split('').forEach(function (ch) {
        var prev = out[out.length - 1];
        if (KANA_SMALL[ch] && prev) {
          if ('ャュョ'.indexOf(ch) >= 0 && prev.charAt(0) !== 's') out.push(KANA_SMALL[ch]);
          else if (prev === 'u' && 'ァィェォ'.indexOf(ch) >= 0) out[out.length - 1] = 'w' + KANA_SMALL[ch];
          else out[out.length - 1] = prev.slice(0, -1) + KANA_SMALL[ch];
        } else if (KANA_SMALL[ch]) out.push(KANA_SMALL[ch]);
        else if (KANA_LOGI[ch] !== undefined) out.push(KANA_LOGI[ch]);
      });
      return capitalName(out.join(''));
    }
    function capitalName(x) { x = x.replace(/([aiueo])\1+/g, '$1'); return x.charAt(0).toUpperCase() + x.slice(1); }
    // 表にない英語の名前: つづり → 音（tools/coin_words.py の sound とほぼ同じ規則）→ 子音の連続と語末の子音に u
    function spellToLogi(en) {
      var x = en.toLowerCase();
      if (x.length > 3 && /[^aiueo]e$/.test(x)) x = x.slice(0, -1);
      x = x.replace(/c([eiy])/g, 's$1');
      [['tch', 's'], ['sh', 's'], ['ch', 's'], ['ph', 'p'], ['th', 't'], ['ck', 'k'], ['wh', 'w'], ['kn', 'n'], ['wr', 'l'], ['gh', ''], ['qu', 'ku'], ['x', 'ks'],
        ['ee', 'i'], ['ea', 'i'], ['ie', 'i'], ['oo', 'u'], ['ou', 'u'], ['ew', 'u'], ['ue', 'u'], ['ay', 'e'], ['ey', 'e'], ['oa', 'o'], ['ow', 'o'], ['aw', 'o']].forEach(function (r) { x = x.split(r[0]).join(r[1]); });
      x = x.replace(/^y|y(?=[aiueo])/g, 'J').replace(/y/g, 'i').replace(/[bfvdgcqzjrh]/g, function (c) { return { b: 'p', f: 'p', v: 'p', d: 't', g: 'k', c: 'k', q: 'k', z: 's', j: 's', r: 'l', h: '' }[c]; }).toLowerCase();
      x = x.replace(/([^aiueo])\1+/g, '$1').replace(/([ptkmnslwj])(?![aiueo])/g, '$1u');
      return capitalName(x);
    }
    var HONORIFIC = /^(さん|さま|様|くん|君|ちゃん|氏)(?![一-鿿])/;
    // 位置 i から始まる名前。カタカナの名前は、前後がカタカナでないときだけ（トムソン の トム を拾わない）
    function nameAt(text, i) {
      var KATA = /[ァ-ヶー]/;
      if (KATA.test(text.charAt(i)) && i > 0 && KATA.test(text.charAt(i - 1))) return null;
      for (var len = Math.min(nameMaxJa, text.length - i); len >= 1; len--) {
        var sub = text.substr(i, len);
        if (!own(NAME_JA, sub)) continue;
        var nx = text.charAt(i + len);
        if (KATA.test(sub.charAt(len - 1)) && KATA.test(nx)) continue;
        var hon = HONORIFIC.test(text.slice(i + len));
        if ((NAME_JA[sub].guard || NAME_JA[sub].e.name === 'person' && /^[一-鿿]{1,2}$/.test(sub) && jaMap[sub]) && !hon) continue;
        return { e: NAME_JA[sub].e, len: len };
      }
      // 表にないカタカナの語に さん・くん などが付けば、音から名前を作る
      var m = /^([ァ-ヶ][ァ-ヶー・]+)(?=さん|さま|様|くん|君|ちゃん|氏)/.exec(text.slice(i));
      if (m && !own(jaMap, m[1])) return { e: soundName(kanaToLogi(m[1]), m[1], ''), len: m[1].length, made: true };
      return null;
    }
    function soundName(w, ja, en) {
      if (!byW[w]) byW[w] = nameEntry(w, ja || en, en, 'sound');
      return byW[w];
    }
    // 英語の文の中の名前を、xnm で始まる1語に置きかえる（小文字にしても、ふつうの語と混ざらない）
    var nameRe = Object.keys(NAME_EN).concat(Object.keys(ADJ_EN)).sort(function (a, b) { return b.length - a.length; }).map(function (n) { return n.replace(/^the /, '[Tt]he '); }).join('|');
    nameRe = nameRe ? new RegExp("\\b(?:" + nameRe + ")(s?)\\b", 'g') : null;
    var LANG_BEFORE = /\b(speaks?|spoke|spoken|speaking|learns?|learned|learnt|learning|stud(?:y|ies|ied|ying)|teach(?:es|ing)?|taught|understands?|understood|knows?|know|in|into|from|write|read|your|my|his|her|their|our|is|of|good|fluent|some|and|to)\s+$/;
    function markNames(text, made) {
      if (!nameRe) return text;
      var initialAt = function (src, at) { return !src.slice(0, at).replace(/[\s"'(]+$/, '') || /[.!?:;]\s*["'(]*$/.test(src.slice(0, at)); };
      var soundKey = function (m) {
        var w = spellToLogi(m), key = nameKey(m);
        if (!NAME_BY_KEY[key]) NAME_BY_KEY[key] = soundName(w, '', m);
        made.push(m + ' → ' + NAME_BY_KEY[key].w);
        return key;
      };
      // Mr. Hill・Ms. King の Hill・King は、ふつうの名詞や形容詞ではなく名前（docs/proposals/053）
      text = text.replace(/\b(?:Mr|Mrs|Ms|Dr|Miss|Prof)\.?\s+([A-Z][a-z]+)\b/g, function (m, n) { return own(NAME_EN, n) && NAME_EN[n].guard && / /.test(m) ? nameKey(n) : own(NAME_EN, n) || own(ADJ_EN, n) || !knownToTranslator(n.toLowerCase()) ? n : soundKey(n); });
      // Mark told her の Mark: ふつうの語と同じつづりの名前（docs/proposals/063）
      text = text.replace(/(^|[.?!]\s+)(Mark|Bill|Frank|Grace|Rose|Jack|Pat|Rob|Nick|Dean|Faith|Joy|Ivy|Lily|Daisy|Ray|Sue|Dick|Drew|Chase|Penny|Ruby|Robin)(?= (?:told|said|says|tells|asked|asks|came|comes|went|goes|has|had|likes|liked|wants|wanted|knows|knew|thinks|thought|gave|bought|called|lives|lived|loves|loved|works|worked|and I)\b)/g, function (m, p, n) { return own(NAME_EN, n) || findVerb(n.toLowerCase()) && !/^(?:Mark|Bill|Rob|Nick|Ray|Sue|Chase|Drew)$/.test(n) ? m : p + soundKey(n); });
      var CAPS_AFTER = /^(?:,\s+(?:I|you|he|she|it|we|they|this|that|please|come|are|is|do|did|can|could|will|would|what|where|who|when|why|how|your|my|the|let|don't|have|look|wait|listen|thank|thanks|sorry)\b)|^\s+(is|was|has|had|will|can|could|would|must|should|may|and|does|did|says|said|likes|went|came|got|made|took|gave|saw|ran|ate|bought|told|thought|knew|found|left|lost|won|met|sat|stood|wrote|spoke|felt|kept|sent|slept|fell|broke|began|brought|caught|taught|built|heard|held|paid|sold|spent|drove|flew|swam|sang|drank|chose|wore|grew|became|forgot|[a-z]+ed|[a-z]+s)\b/;
      text = text.replace(nameRe, function (m, pl, at, src) {
        if (typeof at !== 'number') return m;
        var base = m.replace(/^The /, 'the ');
        var hit = own(NAME_EN, base) ? base : own(ADJ_EN, base) ? base : own(NAME_EN, base.replace(/s$/, '')) ? base.replace(/s$/, '') : own(ADJ_EN, base.replace(/s$/, '')) ? base.replace(/s$/, '') : null;
        if (!hit) return m;
        var after = src.slice(at + m.length);
        if (own(NAME_EN, hit)) {
          var vAfter = findVerb((/^\s+([a-z]+)/.exec(after) || [])[1] || '');
          if (NAME_EN[hit].guard && initialAt(src, at) && !CAPS_AFTER.test(after) && !(vAfter && vAfter.form === 'past')) return m;
          return nameKey(hit);
        }
        // French: 名詞の前 → 国の名前で修飾、a French・the French・複数形・be のあとの文末 → 人、ほか → 言葉
        var nextW = (/^\s+([a-z]+)/.exec(after) || [])[1];
        var key = ADJ_EN[hit];
        if (pl) return key + ' people';
        if (/(?:^|[.?!]\s+)(?:Is|Was)\s+$/.test(src.slice(0, at)) && /^\s+[a-z]+\s*\?/.test(after)) return key + ' language';   // Is Japanese difficult?
        if (nextW && !BE[nextW] && !PREPS[nextW] && !AUX_START[nextW] && nextW !== 'and' && nextW !== 'or' && (findNoun(nextW) || findAdj(nextW)) && !findAdv(nextW)) return key;
        var before = src.slice(0, at);
        if (/(?:^|[.?!,]\s*)(?:Is|Are|Was|Were) (?!This|That|It)[A-Z][a-z]+(?: and [A-Z][a-z]+)? $/.test(before) || /\b(an?|the|am|are|was|were)\s+$/i.test(before) || (/\b(he|she|who|i|not)\s+(is|am|was)?\s*(not\s+)?$/i.test(before) || /\b(he|she|i|you|we|they) (?:isn't|aren't|wasn't|weren't|am not|is not|are not)\s+$/i.test(before) || /xnm[a-z]+\s+(is|was)\s+$/.test(before)) || /(?:^|[.?!,]\s*|\b(?:and|but|if|why|that)\s+)(?:am|are|is|was|were|aren't|isn't|wasn't|weren't)\s+(?:not\s+)?(?:i|you|he|she|we|they|(?:your|his|her|my|our|their|\w+'s) \w+)\s+(?:not\s+|really\s+)?$/i.test(before) || /\b(?:am|are|is|was|were)\b(?!.*\b(?:speak|language)\b)[^.?!]*\s([a-z]+),?\s+(?:or|and|but not)\s+$/i.test(before) && own(ADJ_EN, /([a-z]+),?\s+(?:or|and|but not)\s+$/i.exec(before)[1]) && !/\b(?:this|that|it|language)\s+is\s/i.test(before) || /\bis\s+$/.test(before) && !/\b(this|that|it|language)\s+is\s+$/i.test(before)) return key + ' person';
        return key + ' language';
      });
      // in Japan（場所の名前）は、日本語の「日本で」と同じ atute（docs/proposals/029）
      text = text.replace(/\b([Ii])n (xnm[a-z]+)(?! (?:language|people|person)\b)/g, function (m, i0, k) {
        return NAME_BY_KEY[k] && /^(country|place)$/.test(NAME_BY_KEY[k].name) ? (i0 === 'I' ? 'At ' : 'at ') + k : m;
      });
      // 表にない、文の途中の大文字の語（辞書にもない）→ つづりから音を作る
      text = text.replace(/\b[A-Z][a-z]+\b/g, function (m, at, src) {
        var low = m.toLowerCase();
        if (m.length < 2 || knownToTranslator(low) || own(MONTHS, low) || own(EN_ABSORBED, low)) return m;
        if (initialAt(src, at) && !(/^(?:(?:[kgsztdnhbpmyrwjf]|sh|ch|ts|ky|ry)?[aiueo]n?){2,}$/i.test(m) && CAPS_AFTER.test(src.slice(at + m.length)))) return m;
        return soundKey(m);
      });
      // Tom Brown・Mary Jackson: 名と姓を1つの名前にする（docs/proposals/063）
      return text.replace(/\b(xnm[a-z]+) (xnm[a-z]+|Brown|White|Black|Green|Young|King|Hill|Wood|Cook|Baker|Bell|Stone|Gray|Hall|Long|Rice|Fox|Park|Bush|Ford|Mason|Cooper|Miller|Taylor|Carter|Parker|Turner|Walker|Fisher|Hunter|Gardner)\b(?! (?:language|people|person)\b)/g, function (m, a, b) {
        var x = NAME_BY_KEY[a], y = NAME_BY_KEY[b] || (own(NAME_EN, b) ? NAME_EN[b].e : null);
        if (!x || x.name !== 'person' && x.name !== 'sound') return m;
        if (!y && /^[A-Z]/.test(b)) y = NAME_BY_KEY[soundKey(b)];
        if (!y || y.name !== 'family' && y.name !== 'sound' || / /.test(x.w)) return m;
        var k = a + b.replace(/^xnm/, '').toLowerCase();
        NAME_BY_KEY[k] = NAME_BY_KEY[k] || nameEntry(x.w + ' ' + y.w, y.ja[0] ? x.ja[0] + '・' + y.ja[0] : '', x.en[0] + ' ' + y.en[0], 'person');
        return k;
      });
    }
    function unmarkNames(x) {
      return x.replace(/xnm[a-z]+/g, function (k) { return NAME_BY_KEY[k] ? NAME_BY_KEY[k].en[0] : k; });
    }

    var ICHIDAN_KANJI = { '見': 1, '着': 1, '寝': 1, '出': 1, '似': 1, '煮': 1, '得': 1, '経': 1 };
    var GODAN = {
      'う': { i: 'い', a: 'わ', ta: 'っ' }, 'く': { i: 'き', a: 'か', ta: 'い' },
      'ぐ': { i: 'ぎ', a: 'が', ta: 'い', voiced: true }, 'す': { i: 'し', a: 'さ', ta: 'し', plainTa: true },
      'つ': { i: 'ち', a: 'た', ta: 'っ' }, 'ぬ': { i: 'に', a: 'な', ta: 'ん', nasal: true },
      'ぶ': { i: 'び', a: 'ば', ta: 'ん', nasal: true }, 'む': { i: 'み', a: 'ま', ta: 'ん', nasal: true },
      'る': { i: 'り', a: 'ら', ta: 'っ' }
    };

    // 五段動詞の「お段」（意向形 行こう の こ）
    var O_ROW = { 'う': 'お', 'く': 'こ', 'ぐ': 'ご', 'す': 'そ', 'つ': 'と', 'ぬ': 'の', 'ぶ': 'ぼ', 'む': 'も', 'る': 'ろ' };

    // 動詞の活用形（表層形 → タグ）を作る
    var VERB_LEMMA = null;
    // 対の他動詞が「〜える」の自動詞（立つ／立てる）。「旗を立てた」を「立てた＝立つことができた」と読まない
    var NO_POTENTIAL = /^(立つ|育つ|並ぶ|進む|付く|つく|届く|沈む|痛む|緩む|傾く|向く|縮む|空く|開く|続く|浮かぶ|片付く|揃う|整う|違う|間違う|静まる|叶う|かなう)$/;
    function verbLemmas() {
      if (!VERB_LEMMA) { VERB_LEMMA = {}; lexicon.forEach(function (e) { if (e.pos === 'verb') e.ja.forEach(function (j) { VERB_LEMMA[j] = 1; }); }); }
      return VERB_LEMMA;
    }
    function verbForms(ja) {
      var forms = [];
      var stemI, stemA, stemTa, stemTe, vol = null, plain = ja;
      var last = ja.slice(-1);
      var base = ja.slice(0, -1);
      if (ja === 'ある') {
        stemI = 'あり'; stemA = null; stemTa = 'あっ'; stemTe = 'あって';
        forms.push([ja, {}]);
      } else if (ja === '来る') {
        stemI = '来'; stemA = '来'; stemTa = '来た'; stemTe = '来て'; vol = '来よう';
      } else if (/する$/.test(ja)) {
        var sb = ja.slice(0, -2);
        stemI = sb + 'し'; stemA = sb + 'し'; stemTa = sb + 'した'; stemTe = sb + 'して'; vol = sb + 'しよう';
        forms.push([ja, {}], [sb + 'しない', { neg: true }], [sb + 'しなかった', { neg: true, past: true }]);
      } else if (last === 'る' && (/[いきぎしじちぢにひびぴみりえけげせぜてでねへべぺめれ]る$/.test(ja) || ICHIDAN_KANJI[ja.charAt(ja.length - 2)])) {
        stemI = base; stemA = base; stemTa = base + 'た'; stemTe = base + 'て'; vol = base + 'よう';
        forms.push([ja, {}], [base + 'ない', { neg: true }], [base + 'なかった', { neg: true, past: true }]);
      } else if (GODAN[last]) {
        var g = GODAN[last];
        stemI = base + g.i;
        stemA = base + g.a;
        vol = base + O_ROW[last] + 'う';
        if (ja === '行く') { stemTa = '行っ'; stemTe = '行って'; stemTa = '行った'; }
        else if (g.plainTa) { stemTa = base + 'した'; stemTe = base + 'して'; }
        else if (g.nasal) { stemTa = base + 'んだ'; stemTe = base + 'んで'; }
        else if (last === 'ぐ') { stemTa = base + 'いだ'; stemTe = base + 'いで'; }
        else if (last === 'く') { stemTa = base + 'いた'; stemTe = base + 'いて'; }
        else { stemTa = base + g.ta + 'た'; stemTe = base + g.ta + 'て'; }
        forms.push([ja, {}], [stemA + 'ない', { neg: true }], [stemA + 'なかった', { neg: true, past: true }]);
      } else {
        return [[ja, {}]];
      }
      if (ja === 'ある') {
        forms.push(['あった', { past: true }]);
      } else {
        forms.push([stemTa, { past: true }]);
      }
      if (stemI) forms.push([stemI + 'ながら', { sub: 'wailu' }]);
      if (stemTe) forms.push([stemTe + 'から', { sub: 'aputi' }]);
      forms.push([stemI + 'ます', {}], [stemI + 'ました', { past: true }],
        [stemI + 'ません', { neg: true }], [stemI + 'ませんでした', { neg: true, past: true }]);
      // 命令・依頼・禁止・勧誘（docs/proposals/003）。文末だけで使う（endOnly）
      forms.push([stemI + 'なさい', { imp: true, endOnly: true }], [stemI + 'ましょう', { hort: true, endOnly: true }],
        [ja + 'な', { imp: true, neg: true, endOnly: true }]);
      if (vol) forms.push([vol, { hort: true, endOnly: true }]);
      if (stemTe) forms.push([stemTe + 'ください', { imp: true, polite: true, endOnly: true }],
        [stemTe + 'いただけます', { req: true, pol: true, endOnly: true }], [stemTe + 'いただけません', { req: true, pol: true, endOnly: true }]);
      if (stemA) forms.push([stemA + 'ないでください', { imp: true, polite: true, neg: true, endOnly: true }]);
      if (stemTe) {
        forms.push([stemTe, { te: true }]);
        var te = stemTe;
        // 〜てみる（ためす）・〜ておく・〜てくる・〜ていく は、もとの動詞だけにする（docs/proposals/030）
        if (ja !== 'ある' && ja !== 'いる') {
          [['みる', {}], ['みた', { past: true }], ['みます', {}], ['みました', { past: true }], ['みない', { neg: true }], ['みよう', { hort: true, endOnly: true }], ['みましょう', { hort: true, endOnly: true }], ['みて', { te: true }], ['みたい', { aux: 'wonuto' }],
            ['おく', {}], ['おいた', { past: true }], ['おきます', {}], ['おきました', { past: true }], ['おいて', { te: true }], ['おこう', { hort: true, endOnly: true }],
            ['くる', {}], ['きている', { past: true }], ['きています', { past: true }], ['きていた', { past: true }], ['いっている', {}], ['いっています', {}], ['きた', { past: true }], ['きます', {}], ['きました', { past: true }], ['きて', { te: true }], ['来る', {}], ['来た', { past: true }], ['来ます', {}], ['来ました', { past: true }], ['来て', { te: true }],
            ['いく', {}], ['いった', { past: true }], ['いきます', {}], ['いきました', { past: true }], ['いって', { te: true }], ['行く', {}], ['行った', { past: true }], ['行きます', {}], ['行きました', { past: true }],
            ['いて', { te: true }], ['いらっしゃる', { prog: true }], ['いらっしゃいます', { prog: true }], ['いなかった', { prog: true, neg: true, past: true }], ['いませんでした', { prog: true, neg: true, past: true }], ['しまって', { te: true, perf: true }],
            ['おいてください', { imp: true, polite: true, endOnly: true }], ['みてください', { imp: true, polite: true, endOnly: true }], ['ちょうだい', { imp: true, polite: true, endOnly: true }], ['ほしい', { wantOther: true }]]
            .forEach(function (x) { if (!x[1].wantOther) forms.push([te + x[0], x[1]]); });
          // 〜てある（誰かがしておいた）→ 完了の能動文
          ['ある', 'あります', 'あった', 'ありました'].forEach(function (x) { forms.push([te + x, { pass: true, perf: true }]); });
          // 〜てほしい・〜てもらいたい → wonuto + 人 + tote + 動名詞
          ['ほしい', 'もらいたい', '頂きたい', 'いただきたい'].forEach(function (b) { iAdjForms(b).forEach(function (f) { forms.push([te + f[0], Object.assign({ aux: 'wonuto', wantOther: true }, f[1])]); }); });
        }
        forms.push([te + 'いる', { prog: true }], [te + 'います', { prog: true }],
          [te + 'いた', { prog: true, past: true }], [te + 'いました', { prog: true, past: true }],
          [te + 'いない', { prog: true, neg: true }], [te + 'いません', { prog: true, neg: true }],
          [te + 'しまう', { perf: true }], [te + 'しまった', { perf: true }],
          [te + 'しまいました', { perf: true }], [te + 'しまいます', { perf: true }]);
      }
      // 来る・する・ある は上の分岐で作った表層形が揃っていないものを補う
      if (ja === '来る') {
        forms.push([ja, {}], ['来ない', { neg: true }], ['来なかった', { neg: true, past: true }],
          ['来た', { past: true }], ['来ます', {}], ['来ました', { past: true }],
          ['来ません', { neg: true }], ['来ませんでした', { neg: true, past: true }]);
      }
      if (ja === 'ある') {
        forms.push(['あります', {}], ['ありました', { past: true }], ['ありません', { neg: true }]);
      }
      // ～なければならない（masi）・可能形（kani）
      if (stemA) {
        // 〜なくてもいい（docs/proposals/006）の「〜なくて」
        forms.push([stemA + 'なくて', { te: true, neg: true }]);
        forms.push([stemA + 'なければならない', { modal: 'masi' }], [stemA + 'なければならなかった', { modal: 'masi', past: true }],
          [stemA + 'なくてはならない', { modal: 'masi' }]);
      }
      var potential = null;
      var E_ROW = { 'う': 'え', 'く': 'け', 'ぐ': 'げ', 'す': 'せ', 'つ': 'て', 'ぬ': 'ね', 'ぶ': 'べ', 'む': 'め', 'る': 'れ' };
      if (ja === '来る') potential = '来られ';
      else if (/する$/.test(ja)) potential = ja.length > 2 ? ja.slice(0, -2) + 'でき' : null;
      else if (forms.length && last === 'る' && stemI === base && stemTa === base + 'た') potential = base + 'られ';
      else if (E_ROW[last] && stemA) potential = base + E_ROW[last];
      var ba = null;
      if (ja === '来る') ba = '来れば';
      else if (ja === 'ある') ba = 'あれば';
      else if (/する$/.test(ja)) ba = ja.slice(0, -2) + 'すれば';
      else if (forms.length && last === 'る' && stemI === base && stemTa === base + 'た') ba = base + 'れば';
      else if (E_ROW[last] && stemA) ba = base + E_ROW[last] + 'ば';
      if (ba) {
        forms.push([ba, { cond: true }], [(ja === 'ある' ? 'あった' : stemTa) + 'ら', { cond: true }]);
        // 〜ばいい・〜たらいい（助言）→ sati、〜ばよかった → sati pasu（docs/proposals/031）
        if (ja !== 'ある' && ja !== 'いる') [ba, stemTa + 'ら'].forEach(function (c) {
          ['いい', 'よい', '良い'].forEach(function (g) { forms.push([c + g, { modal: 'sati' }], [c + g + 'です', { modal: 'sati' }]); });
          ['よかった', '良かった'].forEach(function (g) { forms.push([c + g, { modal: 'sati', past: true }], [c + g + 'です', { modal: 'sati', past: true }]); });
        });
      }
      // 入れる・開ける・続ける: 同じ形の動詞が辞書にあれば、可能形（入る → 入れる）とは読まない
      if (potential && last !== 'る' || potential && stemI !== base) { if ((verbLemmas()[potential + 'る'] && ja !== '弾く') || NO_POTENTIAL.test(ja)) potential = null; }
      if (potential) {
        forms.push([potential + 'る', { modal: 'kani' }], [potential + 'ない', { modal: 'kani', neg: true }],
          [potential + 'た', { modal: 'kani', past: true }], [potential + 'なかった', { modal: 'kani', neg: true, past: true }],
          [potential + 'ます', { modal: 'kani' }], [potential + 'ません', { modal: 'kani', neg: true }]);
      }
      // 話しことば・助動詞の続き、受け身（docs/proposals/030）
      if (ja !== 'ある' && ja !== 'いる') {
        var neg0 = stemA ? stemA + 'な' : null;
        if (neg0) {
          [['ければ', 1], ['かったら', 1], ['いなら', 1], ['いと', 1]].forEach(function (x) { forms.push([neg0 + x[0], { cond: true, neg: true }]); });
          forms.push([neg0 + 'いで', { te: true, without: true }], [ja.slice(-2) === 'する' ? ja.slice(0, -2) + 'せずに' : stemA + 'ずに', { te: true, without: true }], [neg0 + 'いでね', { imp: true, neg: true, endOnly: true }]);
          ['ければなりません', 'ければいけない', 'ければいけません', 'くてはなりません', 'くてはいけない', 'くてはいけません', 'きゃならない', 'きゃいけない', 'きゃ', 'いといけない', 'いといけません']
            .forEach(function (x) { forms.push([neg0 + x, { modal: 'masi' }]); });
          forms.push([neg0 + 'ければなりませんでした', { modal: 'masi', past: true }], [neg0 + 'ければいけなかった', { modal: 'masi', past: true }]);
          [['いほうがいい', 1], ['い方がいい', 1], ['いほうがよい', 1], ['い方がよい', 1], ['いほうが良い', 1], ['い方が良い', 1]].forEach(function (x) { forms.push([neg0 + x[0], { modal: 'sati', neg: true }]); });
        }
        ['べきだ', 'べきです', 'べきである', 'べき'].forEach(function (x) { forms.push([ja + x, { modal: 'sati' }]); });
        ['べきだった', 'べきでした', 'べきであった'].forEach(function (x) { forms.push([ja + x, { modal: 'sati', past: true }]); });
        ['べきではない', 'べきでない', 'べきじゃない', 'べきではありません'].forEach(function (x) { forms.push([ja + x, { modal: 'sati', neg: true }]); });
        ['べきではなかった', 'べきじゃなかった'].forEach(function (x) { forms.push([ja + x, { modal: 'sati', neg: true, past: true }]); });
        ['必要がある', '必要があります', '必要が有る'].forEach(function (x) { forms.push([ja + x, { modal: 'masi' }]); });
        ['必要があった', '必要がありました'].forEach(function (x) { forms.push([ja + x, { modal: 'masi', past: true }]); });
        ['必要はない', '必要がない', '必要はありません', '必要がありません'].forEach(function (x) { forms.push([ja + x, { aux: 'nijo', neg: true }]); });   // docs/proposals/049
        ['必要はなかった', '必要がなかった', '必要はありませんでした', '必要がありませんでした'].forEach(function (x) { forms.push([ja + x, { aux: 'nijo', neg: true, past: true }]); });
        if (stemTa) ['ほうがいい', '方がいい', 'ほうがよい', '方がよい', '方が良い', 'ほうが良い'].forEach(function (x) { forms.push([stemTa + x, { modal: 'sati' }]); });
        var pas = ja === '来る' ? null : /する$/.test(ja) ? ja.slice(0, -2) + 'され' : potential === base + 'られ' ? potential : stemA ? stemA + 'れ' : null;
        if (pas) {
          // 一段の「〜られる」は可能と同じ形。「〜に・〜によって」の人があるときだけ受け身と読む（passMaybe）
          var pt = potential === pas ? { passMaybe: true } : { pass: true };
          [['る', {}], ['ない', { neg: true }], ['た', { past: true }], ['なかった', { neg: true, past: true }], ['ます', {}], ['ました', { past: true }], ['ません', { neg: true }],
            ['ませんでした', { neg: true, past: true }], ['ている', {}], ['ています', {}], ['ていた', { past: true }], ['ていました', { past: true }], ['ていない', { neg: true }], ['ていません', { neg: true }], ['ていなかった', { neg: true, past: true }], ['ていませんでした', { neg: true, past: true }], ['てきた', { past: true }], ['て', { te: true }], ['ており', { te: true }]].forEach(function (f) {
            var tg = Object.assign({}, f[1], pt);
            if (pt.passMaybe && f[0].charAt(0) !== 'て') tg.modal = 'kani';
            else if (pt.passMaybe) { delete tg.passMaybe; tg.pass = true; }
            forms.unshift([pas + f[0], tg]);
          });
          // 褒められたくない・褒められ続けた・叱られたことがある・褒められなければならない（docs/proposals/039）
          iAdjForms('たい').forEach(function (f) { forms.push([pas + f[0], Object.assign({ aux: 'wonuto', pass: true }, f[1])]); });
          [['続ける', {}], ['続けた', { past: true }], ['続けている', { prog: true }], ['続けました', { past: true }]].forEach(function (f) { forms.push([pas + f[0], Object.assign({ aux: 'konupo', pass: true }, f[1])]); });
          ['たことがある', 'たことがあります'].forEach(function (x) { forms.push([pas + x, { exp: true, pass: true }]); });
          ['たことがない', 'たことはない', 'たことがありません'].forEach(function (x) { forms.push([pas + x, { exp: true, expNeg: true, pass: true }]); });
          ['なければならない', 'なければなりません', 'なきゃいけない', 'なければいけない'].forEach(function (x) { forms.push([pas + x, { modal: 'masi', pass: true }]); });
        }
      }
      forms.stemI = stemI;
      forms.stemTe = stemTe;
      forms.stemTa = stemTa;
      forms.stemA = stemA;
      return forms;
    }

    // い形容詞の活用（〜たい・〜やすい・〜にくい に使う）
    function iAdjForms(s) {
      var st = s.slice(0, -1);
      return [[s, {}], [st + 'かった', { past: true }], [st + 'くない', { neg: true }], [st + 'くなかった', { neg: true, past: true }],
        [s + 'です', {}], [st + 'かったです', { past: true }], [st + 'くないです', { neg: true }], [st + 'くなかったです', { neg: true, past: true }],
        [st + 'くありません', { neg: true }], [st + 'くありませんでした', { neg: true, past: true }]];
    }
    // 一段・五段の動詞の、ふつうの活用だけ（否定・過去・ます形）
    var plainCache = {};
    function plainForms(ja) {
      if (plainCache[ja]) return plainCache[ja];
      return plainCache[ja] = verbForms(ja).filter(function (f) { return Object.keys(f[1]).every(function (k) { return k === 'neg' || k === 'past'; }); });
    }

    // 変化（docs/proposals/015・032）: 〜になる・〜くなる（pekomo）と、〜にする・〜くする（koso）。なる・する の活用を読んでから、前の語と合わせる（resolveAmb）
    var CHG_STEM = {};   // 大きく・静かに → 形容詞
    var CHANGE_KINDS = { CHG: 1, BECOME: 1, CHGMAKE: 1, MAKE: 1 };
    function verbLike(t) { return !!t && (t.k === 'V' || !!CHANGE_KINDS[t.k]); }

    lexicon.forEach(function (e) {
      var pos = e.pos;
      if (pos === 'noun') {
        e.ja.forEach(function (s) { addJa(s, { k: 'N', e: e }); });
      } else if (pos === 'pronoun') {
        e.ja.forEach(function (s) { addJa(s, { k: 'PRON', e: e }); });
      } else if (pos === 'wh') {
        e.ja.forEach(function (s) { addJa(s, { k: 'WH', e: e }); });
      } else if (pos === 'adv') {
        e.ja.forEach(function (s) { addJa(s, { k: 'ADV', e: e }); });
      } else if (pos === 'adj') {
        e.ja.forEach(function (s) {
          if (/い$/.test(s)) {
            var stem = s.slice(0, -1);
            if (/^(青い|白い|黒い|黄色い|茶色い)$/.test(s)) { addJa(stem, { k: 'ANA', e: e }); addJa(stem + 'の', { k: 'ADJ', e: e, tags: {}, attr: true }); if (stem.length < 2) { addJa(stem + '色', { k: 'ANA', e: e }); addJa(stem + '色の', { k: 'ADJ', e: e, tags: {}, attr: true }); } }
            addJa(s, { k: 'ADJ', e: e, tags: {} });
            addJa(stem + 'かった', { k: 'ADJ', e: e, tags: { past: true } });
            addJa(stem + 'くない', { k: 'ADJ', e: e, tags: { neg: true } });
            addJa(stem + 'くなかった', { k: 'ADJ', e: e, tags: { neg: true, past: true } });
            addJa(stem + 'くありません', { k: 'ADJ', e: e, tags: { neg: true } });
            addJa(stem + 'くありませんでした', { k: 'ADJ', e: e, tags: { neg: true, past: true } });
            addJa(stem + 'くはない', { k: 'ADJ', e: e, tags: { neg: true } });
            addJa(stem + 'ければ', { k: 'ADJ', e: e, tags: { cond: true } });
            addJa(stem + 'かったら', { k: 'ADJ', e: e, tags: { cond: true } });
            (s === '良い' ? [stem, 'よ'] : [stem]).forEach(function (st) { addJa(st + 'くて', { k: 'ADJ', e: e, tags: { te: true } }); });   // docs/proposals/030
            (s === '良い' ? [stem, 'よ'] : [stem]).forEach(function (st) {
              if (!own(CHG_STEM, st + 'く')) CHG_STEM[st + 'く'] = e;
            });
            if (s === '良い') {
              addJa('いい', { k: 'ADJ', e: e, tags: {} });
              addJa('よい', { k: 'ADJ', e: e, tags: {} });
              addJa('よかった', { k: 'ADJ', e: e, tags: { past: true } });
              addJa('よくない', { k: 'ADJ', e: e, tags: { neg: true } });
            }
          } else if (/な$/.test(s)) {
            addJa(s, { k: 'ADJ', e: e, tags: {}, attr: true });
            addJa(s.slice(0, -1), { k: 'ANA', e: e });
            if (!own(CHG_STEM, s.slice(0, -1) + 'に')) CHG_STEM[s.slice(0, -1) + 'に'] = e;
          } else if (/の$/.test(s)) {
            addJa(s, { k: 'ADJ', e: e, tags: {}, attr: true });
            // 灰色の → 灰色だ・灰色になる（同じ見出しの名詞がないとき）
            var noS = s.slice(0, -1);
            if (/^(灰色|無料|普通|満員|緑)$/.test(noS)) { addJa(noS, { k: 'ANA', e: e }); if (!own(CHG_STEM, noS + 'に')) CHG_STEM[noS + 'に'] = e; }
          } else {
            addJa(s, { k: 'ANA', e: e });
            if (s === '好き') addJa('好きな', { k: 'ADJ', e: e, tags: {}, attr: true });
            if (/^(紫|ピンク|オレンジ)$/.test(s)) { addJa(s + '色', { k: 'ANA', e: e }); addJa(s + 'の', { k: 'ADJ', e: e, tags: {}, attr: true }); addJa(s + '色の', { k: 'ADJ', e: e, tags: {}, attr: true }); }
            // 開いた → 開いている（結果の状態）。形容詞のまま pio + 形容詞（docs/proposals/023）
            if (/た$/.test(s)) {
              var rs = s.slice(0, -1);
              [['ている', {}], ['ています', {}], ['ていた', { past: true }], ['ていました', { past: true }], ['ていない', { neg: true }],
                ['ていません', { neg: true }], ['ていなかった', { neg: true, past: true }]].forEach(function (f) { addJa(rs + f[0], { k: 'ADJ', e: e, tags: f[1] }); if (s === '酔った') addJa('酔っ払っ' + f[0], { k: 'ADJ', e: e, tags: f[1] }); });
            }
          }
        });
      } else if (pos === 'verb') {
        if (e.w === 'pio') return; // です・だ は COP として扱う
        e.ja.forEach(function (s) {
          verbForms(s).forEach(function (f) { addJa(f[0], { k: 'V', e: e, tags: f[1] }); });
        });
      }
    });
    // 意味がいくつもある動詞（かける・出る・つく…）は、前にある名詞で訳す動詞を選ぶ（docs/proposals/032）。
    // 規則: [前の名詞, 助詞, 結果]。結果は「動詞」「動詞 を」（助詞を を に替える）「動詞 -」（名詞も落とす）「動詞 - を」（名詞を落とし、残った に・の を を に替える）
    // 「=形容詞」は pio + 形容詞、「>形容詞」は pekomo + 形容詞、「!動詞」は somena を主語にする。どれにも合わなければ未登録のまま見せる
    var PLAY_N = 'テニス|野球|サッカー|ゴルフ|バスケットボール|バスケット|バスケ|バレーボール|バレー|卓球|スキー|スケート|トランプ|チェス|将棋|囲碁|ゲーム|フットボール|ラグビー|ボウリング|スポーツ|ポーカー|ビリヤード|かくれんぼ|キャッチボール|バドミントン|水泳';
    var WEAR_N = '眼鏡|めがね|メガネ|サングラス|帽子|指輪|手袋|ネクタイ|マスク|時計|スカーフ|マフラー|ベルト|ネックレス|イヤリング|エプロン|ヘルメット|かつら|シートベルト';
    var MEAL_N = '食事|朝食|昼食|夕食|夕飯|朝ご飯|昼ご飯|晩ご飯|朝ごはん|昼ごはん|晩ごはん|ご飯|ごはん|ランチ';
    var LIGHT_N = '電気|明かり|灯り|明り|テレビ|ラジオ|エアコン|ライト|ストーブ|火|暖房|冷房|ランプ|スイッチ|ヒーター|パソコン|コンピューター|電源|エンジン';
    var AMB = [
      [['出る', 'でる'], [['会議|授業|試合|大会|パーティー|結婚式|葬式|講義|レース|コンサート|会', 'に', 'atemo を'], ['電話', 'に', 'anuso を'], ['外|庭|通り|旅|散歩|海|廊下|ベランダ|道', '[にへ]', 'iko'],
        ['月|太陽|日|星|熱|水|お湯|湯|声|虫|芽|涙|血|煙|虹|霧|咳|汗|幽霊|お化け|結果|答え|証拠|湯気', '[がはも]', 'emepo'], ['.*', 'を', 'lepo'], ['.*', 'から', 'lepo']]],
      [['出す', 'だす'], [['手紙|荷物|メール|小包|葉書|はがき|ハガキ', 'を', 'seno'], ['宿題|レポート|書類|報告書|願書|答案|申請書|案', 'を', 'sipumo'], ['.*', 'から', 'teko']]],
      [['かける', '懸ける', '架ける'], [['電話', 'を', 'pono - を'], ['鍵|かぎ|カギ', 'を', 'loso - を'], [WEAR_N, 'を', 'kio'], ['時間|お金|金|日|年', 'を', 'peno'], ['音楽|レコード|CD|曲', 'を', 'puleo'],
        ['腰', 'を', 'sito -'], ['椅子|いす|イス|ソファー|ソファ|ベンチ', 'に', 'sito'], ['水|お湯|ソース|醤油|シロップ', 'を', 'pumo'], ['壁|フック|ハンガー', 'に', 'awo']]],
      [['かかる', '懸かる', '架かる', '罹る'], [['病気|風邪|かぜ|病|インフルエンザ|がん|癌|はしか|肺炎', 'に', 'leso を'], ['時間|お金|金|費用|年|日', '[がはも]', 'teko を'], ['@期間', '', 'teko'],
        ['鍵|かぎ|カギ', '[がは]', '!loso - を'], ['電話', 'が', '!pono - に'], ['エンジン', 'が', 'sutato'], ['医者', 'に', 'wiso を'], ['橋|霧|虹', 'が', 'alo']]],
      [['ひく', '惹く'], [['風邪|かぜ|カゼ', 'を', 'leso'], ['ピアノ|オルガン', 'を', 'puleo'], ['ギター|バイオリン|チェロ|弦', 'を', 'pusuko'], ['辞書', 'を', 'juso'], ['線', 'を', 'tiwo'], ['手|袖|綱|ロープ', 'を', 'talo']]],
      [['吐く', 'つく', '付く', '就く'], [['嘘|うそ|ウソ', '[をはも]', 'juo を'], ['席|椅子|いす|テーブル', 'に', 'sito'], ['@場所', 'に', 'alimo で'], ['ため息|溜息|溜め息', 'を', 'salo -']]],
      [['空く', 'すく', '減る'], [['お腹|おなか|腹|お腹|なか', '[がはも]', '=unupe']]],
      [['乾く', '渇く', 'かわく'], [['喉|のど|ノド', '[がはも]', '=tiluse']]],
      [['覚ます', '覚める', 'さめる', 'さます'], [['目', '[をがはも]', 'oko -'], ['.*', 'から', 'oajo']]],
      [['浴びる'], [['シャワー', 'を', 'waso selu -']]],
      [['受かる'], [['試験|テスト|大学', 'に', 'paso を']]],
      [['間に合う'], [['電車|バス|列車|飛行機|汽車|便|終電|終バス', 'に', 'katuso を']]],
      [['過ぎる', 'すぎる', '経つ', 'たつ', '過ぎ去る'], [['時間|時|年|日|月|冬|夏|春|秋|休み|休暇|@期間', '[がはも]?', 'paso']]],
      [['立てる', 'たてる'], [['計画|予定|案', 'を', 'meko']]],
      [['かぶる', '被る', 'はめる', '嵌める', '締める', 'しめる', '着ける'], [[WEAR_N, 'を', 'kio'], ['ドア|窓|戸|門|蓋|ふた', 'を', 'kuloso']]],
      [['差す', 'さす', '指す'], [['傘|かさ|カサ', 'を', 'olako']]],
      [['似る'], [['.*', '[にと]', 'simo を']]],
      [['撮る', 'とる'], [['年|歳', 'を', '>ole'], [MEAL_N, 'を', 'ito'], ['メモ|ノート', 'を', 'kako'], ['睡眠', 'を', 'neo -'], ['連絡', 'を', 'monumo - を'], ['.*', 'を', 'teko'], ['.*', '.*', 'teko']]],
      [['点く'], []],
      [['なる', '成る'], []],
      [['鳴らす'], [['.*', 'を', 'lijo']]],
      [['抜く', '抜ける', '当たる', '当てる', '打つ', '外れる', '回す', '張る', '貼る', '沈む', '移る', '黙る', '狙う', '貸す', '返す', '沸く', '並ぶ', '並べる', '向く', '寄る', '効く'], []]
    ];
    // 辞書にある動詞のうち、名詞によって訳を替えるもの（訳す動詞 → 規則）。合わなければ、もとの動詞のまま
    var AMB_W = {
      omo: [['誇り', 'に', '=pulae']],
      teko: AMB.filter(function (a) { return a[0][0] === '撮る'; })[0][1].slice(0, 5), atoso: [['気', 'を', 'puajo - を'], ['日記', 'を', 'kako'], ['日記帳', 'に', 'kako'], [LIGHT_N, 'を', 'ikajo']], enato: [['風呂|お風呂', 'に', 'waso selu -'], ['手', 'に', 'leso - が']],
      inaso: [['お茶|茶|コーヒー|紅茶|ココア', 'を', 'meko'], ['手', 'に', 'leso -'], [LIGHT_N, 'を', 'ikajo']], leso: [['試験|テスト|授業|検査|手術|レッスン', 'を', 'teko']], seno: [['生活|人生|日々|暮らし', 'を', 'lipo']],
      pakako: [['お腹|おなか|腹', '[がはも]', '=unupe']],
      tato: [['役', 'に', '=use -'], ['腹', 'が', '>ane'], ['席', 'を', 'lepo']], pao: [['試験|テスト|大学|入試', 'に', 'pelo を']], pusuko: [['ピアノ|オルガン|曲', 'を', 'puleo']], talo: [['風邪|かぜ', 'を', 'leso'], ['辞書', 'を', 'juso'], ['線', 'を', 'tiwo']],
      inolo: [['タバコ|たばこ|煙草|葉巻', '[をはも]', 'sumoko -']], poto: [['約束', 'を', 'kipo'], ['規則|ルール|法律|法', 'を', 'polo']], tipo: [['約束|規則|ルール|法律|法|記録', 'を', 'puleko']], oajo: [['目', '[をがはも]', 'oko -']],
      topo: [['電話', 'を', 'pono - を'], ['世話', 'を', 'kelo - を'], ['話|おしゃべり|お喋り|会話', 'を', 'toko -'], ['怪我|けが|ケガ|大怪我|大けが', '[をはも]', 'leso inila -'], [WEAR_N, 'を', 'kio'], [PLAY_N, '[をはも]', 'puleo を'], ['食事', 'を', 'ito -'], ['料理', 'を', 'kuko -'],
        ['質問', 'を', 'asuko -'], ['返事', 'を', 'anuso - を'], ['約束', 'を', 'pulomiso -'], ['匂い|におい|臭い|香り|臭', 'が', '@sumeo'], ['味', 'が', '@teso'], ['音|声|物音|足音', '[がはも]', 'oo を'], ['仕事', 'を', 'woko -'], ['あくび', '[をが]', 'jono -']]
    };
    var AMB_LEX = [], AMB_R = {};
    AMB.forEach(function (a, ai) {
      var w = '?' + ai;
      AMB_LEX.push({ w: w, pos: 'verb', ja: a[0], jaNote: a[0][0], en: [], amb: true });
      AMB_R[w] = a[1];
    });
    var AMB_AGA = '?' + AMB.findIndex(function (a) { return a[0][0] === 'なる'; });
    var verbLexicon = lexicon.filter(function (e) { return e.pos === 'verb' && e.w !== 'pio'; }).concat(AMB_LEX);
    AMB_LEX.forEach(function (e) { e.ja.forEach(function (s) { verbForms(s).forEach(function (f) { if (!/^(ならない|なりません|なるな|すくな|つくな|たつな)$/.test(f[0])) addJa(f[0], { k: 'V', e: e, tags: f[1] }); }); }); });

    // 結果の状態の〜ている（錆びている・乾いている）: 動詞の過去形と同じ形の形容詞（錆びた・乾いた）があるときは、進行（konu）にせず、
    // pio + 形容詞にする（docs/proposals/023）
    lexicon.forEach(function (e) {
      if (e.pos !== 'verb' || e.w === 'pio') return;
      e.ja.forEach(function (sj) {
        var vf = verbForms(sj);
        var adjE = vf.stemTa ? lexicon.filter(function (a) { return a.pos === 'adj' && a.ja.indexOf(vf.stemTa) >= 0; })[0] : null;
        if (!adjE || !vf.stemTe) return;
        var adjTok = { e: adjE };
        [['いる', {}], ['います', {}], ['いた', { past: true }], ['いました', { past: true }], ['いない', { neg: true }], ['いません', { neg: true }]].forEach(function (f) {
          jaMap[vf.stemTe + f[0]] = { k: 'ADJ', e: adjTok.e, tags: f[1] };
        });
      });
    });
    // 疲れる・怒る: 「〜た」の形容詞（疲れた）の、動詞の形は 変化（pekomo + 形容詞）。怒って は て形（docs/proposals/032）
    if (byW.pekomo) ['疲れる', '怒る', '酔う', '酔っ払う', '濡れる', '驚く', '緊張する', '興奮する', 'がっかりする', '婚約する', '妊娠する', '落ち込む', '遅刻する', '遅れる', '飽きる', '太る', '混む', '慌てる', '満足する', '困る', '迷う', '乾く', '汚れる', '腐る', '焦げる', '熟す', '凍る', '割れる', '折れる', '破れる'].forEach(function (vj) {
      var vf = verbForms(vj);
      var ae = vf.stemTa ? lexicon.filter(function (a) { return a.pos === 'adj' && a.ja.indexOf(vj === '酔っ払う' ? '酔った' : vf.stemTa) >= 0; })[0] : null;
      if (vj === '破れる') vf.forEach(function (f) { if (!f[1].neg) delete jaMap[f[0]]; });   // 破る の可能の形と同じ
      if (!ae || own(jaMap, vj)) return;
      vf.forEach(function (f) {
        var ks = Object.keys(f[1]);
        if (ks.every(function (k) { return k === 'neg'; }) || (f[1].neg && f[1].past && ks.length === 2)) addJa(f[0], { k: 'CHG', e: ae, tags: f[1] });
        else if (f[1].te && ks.length === 1) addJa(f[0], { k: 'ADJ', e: ae, tags: f[1] });
        else if (f[1].without && !own(jaMap, f[0])) addJa(f[0], { k: 'CHG', e: ae, tags: Object.assign({ neg: true }, f[1]) });   // 怒らないで
        else if (f[1].cond && ks.length === 1) addJa(f[0], { k: 'ADJ', e: ae, tags: f[1] });   // 疲れたら → ipu pio tilete
        else if (f[1].imp && f[1].neg && ks.every(function (k) { return /^(imp|neg|endOnly|polite)$/.test(k); })) addJa(f[0], { k: 'CHG', e: ae, tags: f[1] });   // 怒るな → no pekomo ane!
        else if (f[1].prog && ks.every(function (k) { return /^(prog|past|neg|cond|te)$/.test(k); }) && !own(jaMap, f[0])) { var pt = Object.assign({}, f[1]); delete pt.prog; addJa(f[0], { k: 'ADJ', e: ae, tags: pt }); }
      });
      [['ました', { past: true }], ['た', {}]].forEach(function (x) { if (vf.stemI) addJa(x[0] === 'た' ? vf.stemTa : vf.stemI + x[0], x[0] === 'た' ? { k: 'ANA', e: ae } : { k: 'ADJ', e: ae, tags: {} }); });
    });
    // 2つの動詞をつないだ動詞・かな書き → 辞書にある動詞（docs/proposals/047）
    var VERB_ALIAS47 = [['見上げる', '見る'], ['見下ろす', '見る'], ['見回す', '見る'], ['見直す', '確認する'], ['見抜く', '気づく'], ['見習う', '学ぶ'], ['見積もる', '計算する'], ['見送る', '送る'], ['立ち上がる', '立つ'], ['立ち止まる', '止まる'],
      ['立ち去る', '去る'], ['立ち寄る', '訪れる'], ['立ち直る', '直る'], ['引き返す', '戻る'], ['引き継ぐ', '受け継ぐ'], ['引き止める', '止める'], ['引き出す', '引く'], ['引き上げる', '上げる'], ['取り壊す', '壊す'], ['取りやめる', '中止する'],
      ['取り上げる', '取る'], ['取りかかる', '始める'], ['書き留める', '書く'], ['書き直す', '書く'], ['言い張る', '主張する'], ['言い換える', '言う'], ['話し掛ける', '話す'], ['話し込む', '話す'], ['持ち運ぶ', '運ぶ'], ['思い込む', '信じる'],
      ['飛び乗る', '乗る'], ['飛び上がる', '跳ぶ'], ['飛び降りる', '跳ぶ'], ['差し引く', '引く'], ['仕上げる', '終える'], ['仕上がる', '終わる'], ['出来上がる', '終わる'], ['出くわす', '会う'], ['呼び出す', '呼ぶ'], ['呼び止める', '止める'],
      ['突き止める', '見つける'], ['積み上げる', '積む'], ['燃え尽きる', '燃える'], ['寝入る', '眠る'], ['聞き取る', '聞く'], ['聞き出す', '聞く'], ['聞き入れる', '受け入れる'], ['駆け込む', '走る'], ['駆け寄る', '走る'],
      ['歩き回る', '歩く'], ['走り回る', '走る'], ['走り出す', '走る'], ['動き回る', '動く'], ['泣き出す', '泣く'], ['笑い出す', '笑う'], ['降り出す', '落ちる'], ['溶け込む', '溶ける'], ['投げ捨てる', '捨てる'], ['使い果たす', '使う'],
      ['打ち合わせる', '議論する'], ['打ち切る', '中止する'], ['張り切る', '頑張る'], ['逃げ出す', '逃げる'], ['抱き締める', '抱く'], ['付け加える', '加える'], ['付け足す', '加える'], ['結びつける', '結ぶ'], ['結び付ける', '結ぶ'],
      ['押し付ける', '押す'], ['押し込む', '押す'], ['切り倒す', '切る'], ['切り取る', '切る'], ['申し立てる', '主張する'], ['生まれ育つ', '育つ'], ['亡くす', '失う'], ['無くす', '失う'], ['つかまえる', '捕まえる'], ['なぐる', '殴る'],
      ['奢る', '払う'], ['ねたむ', '羨む'], ['うらやむ', '羨む'], ['さがす', '探す'], ['えらぶ', '選ぶ'], ['ほめる', '褒める'], ['あやまる', '謝る'], ['なおす', '直す'], ['とどける', '届ける'], ['のぼる', '登る'],
      ['おとす', '落とす'], ['こわす', '壊す'], ['こわれる', '壊れる'], ['あける', '開ける'], ['しめる', '閉める'], ['とじる', '閉じる'], ['はらう', '払う'], ['まもる', '守る'], ['やぶる', '破る'], ['やすむ', '休む'],
      ['あそぶ', '遊ぶ'], ['およぐ', '泳ぐ'], ['うたう', '歌う'], ['おどる', '踊る'], ['すわる', '座る'], ['もどる', '戻る'], ['くらべる', '比べる'], ['くらす', '暮らす'], ['はたらく', '働く'], ['てつだう', '手伝う'],
      ['たすける', '助ける'], ['つづける', '続ける'], ['まなぶ', '学ぶ'], ['あらう', '洗う'], ['いやがる', '嫌う'], ['嫌がる', '嫌う'], ['こわがる', '恐れる'], ['すすめる', '勧める'], ['おしゃべりする', '話す'], ['どなる', '怒鳴る'],
      ['ささやく', '囁く'], ['まちがえる', '間違える'], ['まちがう', '間違える'], ['発見する', '見つける'], ['賛成する', '同意する'], ['うなずく', '頷く'], ['討論する', '議論する']];
    // かな書きの、よく使う動詞・名詞（docs/proposals/030）。辞書の見出しは増やさず、表記だけを読む
    [['いう', '言う'], ['わかる', '分かる'], ['つくる', '作る'], ['つかう', '使う'], ['おもう', '思う'], ['みる', '見る'], ['たべる', '食べる'], ['のむ', '飲む'], ['もつ', '持つ'],
      ['まつ', '待つ'], ['かく', '書く'], ['よむ', '読む'], ['はなす', '話す'], ['あう', '会う'], ['しる', '知る'], ['おきる', '起きる'], ['とる', '取る'], ['おしえる', '教える'], ['やめる', '止める'],
      ['みつける', '見つける'], ['おぼえる', '覚える'], ['わすれる', '忘れる'], ['はじめる', '始める'], ['おわる', '終わる'], ['あるく', '歩く'], ['はしる', '走る'], ['ねる', '寝る'], ['みせる', '見せる'],
      ['いく', '行く'], ['くる', '来る'], ['やる', 'する'], ['降る', '落ちる'], ['ふる', '落ちる'], ['こしらえる', '作る'], ['暗記する', '覚える'], ['ねむる', '眠る'], ['見守る', '見る'], ['語る', '言う'], ['引っ越す', '動く']].concat(VERB_ALIAS47).forEach(function (k) {
      var ent = null;
      lexicon.some(function (e) { if (e.pos === 'verb' && e.ja.indexOf(k[1]) >= 0) { ent = e; return true; } return false; });
      if (!ent) return;
      var fs = k[0] === 'くる' ? [['くる', {}], ['きている', { past: true }], ['きています', { past: true }], ['きていた', { past: true }], ['いっている', {}], ['いっています', {}], ['きた', { past: true }], ['きて', { te: true }], ['きている', { prog: true }], ['きています', { prog: true }], ['きていない', { prog: true, neg: true }], ['きます', {}], ['きました', { past: true }], ['こない', { neg: true }], ['こなかった', { neg: true, past: true }], ['きてください', { imp: true, polite: true, endOnly: true }]] :
        k[0] === 'いく' ? [['いく', {}], ['いって', { te: true }], ['いきます', {}], ['いきました', { past: true }], ['いかない', { neg: true }], ['いこう', { hort: true, endOnly: true }], ['いきたい', { aux: 'wonuto' }]] : verbForms(k[0]);
      fs.forEach(function (f) { if (f[1].modal !== 'kani' && !f[1].pass && !f[1].passMaybe && !jaMap[f[0]]) addJa(f[0], { k: 'V', e: ent, tags: f[1] }); });
    });
    [['ひと', '人'], ['こども', '子供'], ['ともだち', '友達'], ['みず', '水'], ['おかね', 'お金'], ['いえ', '家'], ['くるま', '車'], ['ほん', '本'], ['しごと', '仕事'], ['いま', '今'], ['たまご', '卵'], ['とけい', '時計'], ['腕時計', '時計'], ['じかん', '時間'], ['イカ', '烏賊'], ['イワシ', '鰯'], ['いわし', '鰯']].forEach(function (k) {
      if (jaMap[k[1]] && !jaMap[k[0]] && k[0].length > 1 && (k[0].length > 2 || /[ァ-ヶ]/.test(k[0]))) addJa(k[0], jaMap[k[1]]);
    });
    // いる（存在）は ある と同じ alo に対応させる
    verbForms('いる').forEach(function (f) { addJa(f[0], { k: 'V', e: byW.alo, tags: f[1] }); });
    // ここにいたい（頭がいたい は 痛い）
    if (byW.wonuto) iAdjForms('いたい').forEach(function (f) { addJa(f[0], { k: 'V', e: byW.alo, tags: Object.assign({ aux: 'wonuto' }, f[1]) }); });

    // 敬語の動詞（docs/proposals/010）: 敬意は落として、ふつうの動詞に直す。いらっしゃる・参る は助詞で行く・来る・いるを選ぶ（ambig は助詞がないときの訳）
    [['おっしゃる', 'juo'], ['申す', 'juo'], ['申し上げる', 'juo'], ['召し上がる', 'ito'], ['いただく', 'ito'],
      ['ご覧になる', 'sio'], ['拝見する', 'sio'], ['なさる', 'topo'], ['いたす', 'topo'],
      ['いらっしゃる', 'iko', 'alo'], ['参る', 'iko', 'iko']].forEach(function (h) {
      if (!byW[h[1]]) return;
      var extra = h[2] ? { ambig: h[2] } : {};
      var forms = verbForms(h[0]);
      // おっしゃる・いらっしゃる・なさる は ます形が「い」（おっしゃいます）
      if (/(おっしゃ|いらっしゃ|なさ)る$/.test(h[0])) {
        var hb = h[0].slice(0, -1) + 'い';
        forms.push([hb + 'ます', {}], [hb + 'ました', { past: true }], [hb + 'ません', { neg: true }],
          [hb + 'ませんでした', { neg: true, past: true }], [hb + 'なさい', { imp: true, endOnly: true }]);
      }
      if (h[0] === 'ご覧になる') forms.push(['ご覧ください', { imp: true, polite: true, endOnly: true }]);
      forms.forEach(function (f) { addJa(f[0], { k: 'V', e: byW[h[1]], tags: Object.assign({}, f[1], extra) }); });
    });


    // 動詞に続く表現（docs/proposals/018）: 〜たい（wonuto）・〜始める（sutato）・〜終わる（pino）・〜続ける（konupo）は、その語 + 動詞の動名詞。
    // 〜すぎる は副詞 tui。〜やすい（ise）・〜にくい（tipike）は pio + 形容詞 + 動名詞。辞書の語を先に登録したあとに足す（同じ綴りは辞書が優先）
    var AUX_V = [];   // 動詞のあとに付く形: [接尾辞, タグ]（すべての動詞で共通なので、先に作っておく）
    var AUX_ADJ = []; // [接尾辞, 形容詞の語, タグ]
    if (byW.wonuto) iAdjForms('たい').forEach(function (f) { AUX_V.push([f[0], Object.assign({ aux: 'wonuto' }, f[1])]); });
    [['sutato', ['始める', 'はじめる']], ['pino', ['終わる', 'おわる', '終える']], ['konupo', ['続ける', 'つづける', '続く']]].forEach(function (a) {
      if (byW[a[0]]) a[1].forEach(function (x) {
        plainForms(x).forEach(function (f) { AUX_V.push([f[0], Object.assign({ aux: a[0] }, f[1])]); });
        var te = verbForms(x).stemTe;
        [['', { te: true }], ['いる', {}], ['います', {}], ['いた', { past: true }], ['いました', { past: true }]].forEach(function (f) { AUX_V.push([te + f[0], Object.assign({ aux: a[0] }, f[1])]); });
      });
    });
    if (byW.tui) ['すぎる', '過ぎる'].forEach(function (x) { plainForms(x).forEach(function (f) { AUX_V.push([f[0], Object.assign({ too: true }, f[1])]); }); var xb = x.slice(0, -1); ['ないほうがいい', 'ない方がいい'].forEach(function (y) { AUX_V.push([xb + y, { too: true, modal: 'sati', neg: true }]); }); });
    [['ise', ['やすい']], ['tipike', ['にくい', '難い']]].forEach(function (a) {
      if (byW[a[0]]) a[1].forEach(function (x) { iAdjForms(x).forEach(function (f) { AUX_ADJ.push([f[0], byW[a[0]], f[1]]); }); });
    });
    // 〜そうだ（降りそうだ・楽しそうだ）→ simo + 動名詞・形容詞（docs/proposals/032）
    var SOU = [['そうだ', {}], ['そうです', {}], ['そうだった', { past: true }], ['そうでした', { past: true }], ['そうにない', { neg: true }], ['そうもない', { neg: true }], ['そうではない', { neg: true }], ['そうにありません', { neg: true }]];
    if (byW.simo) SOU.forEach(function (f) { AUX_V.push([f[0], Object.assign({ aux: 'simo' }, f[1])]); });
    if (byW.wonuto) plainForms('たがる').concat([['たがっている', {}], ['たがっています', {}], ['たがっていた', { past: true }], ['たがっていました', { past: true }]]).forEach(function (f) { AUX_V.push([f[0], Object.assign({ aux: 'wonuto' }, f[1])]); });
    // 使役の語幹のあとに続く形（させる・させた・させない …）。te・ながら などは対象外
    var CAUS_TAGS = { 'る': {}, 'ます': {}, 'た': { past: true }, 'ました': { past: true }, 'ない': { neg: true }, 'ません': { neg: true },
      'なかった': { neg: true, past: true }, 'ませんでした': { neg: true, past: true }, 'て': { te: true } };
    var CAUS_END = /^(ませんでした|なかった|ました|ません|ます|ない|る|た|て(?=、|[一-鿿]))/;
    // 経験・たばかり・つもり・予定・ことにする（docs/proposals/020）。動詞のあとの決まった言い方を、字面で見て1つの動詞の語にする。
    // 経験は pinu（+ nepi / epepi）、たばかり は onuli + 過去、つもり・予定 は pulao、ことにする は poso（どちらも動詞の動名詞つき）
    var TA_SUFFIX = [[/^こと[がは](ある|あります)/, { exp: true }], [/^こと[がは](ない|ありません)/, { exp: true, expNeg: true }],
      [/^ばかり(だった|だ|です|でした)/, { just: true }], [/^ところ(だった|だ|です|でした)/, { just: true }]];
    // 〜ているところだ（最中）は「ところ」を訳さず、進行（konu）だけ（docs/proposals/022）
    var PROG_SUFFIX = [[/^ところ(?:だ(?!った)|です)/, { prog: true }], [/^ところ(?:でした|だった)/, { prog: true, past: true }]];
    var PLAIN_SUFFIX = [];
    if (byW.pulao) PLAIN_SUFFIX.push([/^(?:つもり|予定)(?:でした|だった)/, { aux: 'pulao', past: true }], [/^(?:つもり|予定)(?:だ(?!った)|です)/, { aux: 'pulao' }],
      [/^つもり(?:はない|はありません|ではない|じゃない)/, { aux: 'pulao', neg: true }]);
    // 〜するところだ（これから）は suni、〜ようになる は pekomo + 動名詞、〜ことになる（他の人が決めた）は somena を主語にした poso + 動名詞（docs/proposals/022）
    if (byW.suni) PLAIN_SUFFIX.push([/^ところ(?:だ(?!った)|です)/, { soon: true }], [/^ところ(?:でした|だった)/, { soon: true, past: true }]);
    if (byW.pekomo) PLAIN_SUFFIX.push([/^ようにな(?:る|ります)/, { aux: 'pekomo' }], [/^ようにな(?:った|りました)/, { aux: 'pekomo', past: true }],
      [/^ようにな(?:らない|りません)/, { aux: 'pekomo', neg: true }], [/^ようにな(?:らなかった|りませんでした)/, { aux: 'pekomo', neg: true, past: true }]);
    if (byW.poso && byW.somena) PLAIN_SUFFIX.push([/^ことにな(?:る|ります)/, { aux: 'poso', agent: true }], [/^ことにな(?:った|りました)/, { aux: 'poso', agent: true, past: true }],
      [/^ことにな(?:らない|りません)/, { aux: 'poso', agent: true, neg: true }]);
    if (byW.poso) PLAIN_SUFFIX.push([/^ことに(?:する|します)/, { aux: 'poso' }], [/^ことに(?:した|しました)/, { aux: 'poso', past: true }],
      [/^ことに(?:しない|しません)/, { aux: 'poso', neg: true }], [/^ことに(?:しなかった|しませんでした)/, { aux: 'poso', neg: true, past: true }]);
    // 〜ている が状態を表す動詞（知っている・結婚している）は、進行（konu）にしない（docs/proposals/022）
    var STATE_JA = ['知る', '結婚する', '住む', '持つ', '着る', '座る', '立つ', '似る', '分かる', '愛する', '信じる', '覚える', '太る', '痩せる', '死ぬ', '壊れる'];
    var STATE_W = {};
    lexicon.forEach(function (e) {
      if (e.pos === 'verb' && e.ja.some(function (j) { return STATE_JA.indexOf(j) >= 0; })) STATE_W[e.w] = 1;
    });
    // 可能形 + ようになる（泳げるようになった）: pekomo + kani + 動詞（動名詞にしない）（docs/proposals/023）
    var ABIL_SUFFIX = [];
    if (byW.pekomo && byW.kani) ABIL_SUFFIX.push([/^ようにな(?:る|ります)/, { aux: 'pekomo', abil: true }], [/^ようにな(?:った|りました)/, { aux: 'pekomo', abil: true, past: true }],
      [/^ようにな(?:らない|りません)/, { aux: 'pekomo', abil: true, neg: true }], [/^ようにな(?:らなかった|りませんでした)/, { aux: 'pekomo', abil: true, neg: true, past: true }]);
    if (byW.wonuto) PLAIN_SUFFIX.push([/^気(?:が|は|に)(?:しない|しません|なれない|なれません|ない|ありません)/, { aux: 'wonuto', neg: true }], [/^気(?:が|は|に)(?:しなかった|しませんでした|なれなかった|なかった)/, { aux: 'wonuto', neg: true, past: true }]);
    PLAIN_SUFFIX.push([/^わけにはいか(?:ない|ません)/, { modal: 'kani', neg: true }], [/^わけにはいかなかった/, { modal: 'kani', neg: true, past: true }], [/^しか(?:ない|ありません)/, { modal: 'masi' }], [/^しかなかった/, { modal: 'masi', past: true }],
      [/^こと(?:は|も)(?:ない|ありません)/, { modal: 'kani', neg: true }]);
    if (byW.somi) PLAIN_SUFFIX.push([/^こと[がも](?:ある|あります)/, { advw: 'somi' }], [/^こと[がも](?:あった|ありました)/, { advw: 'somi', past: true }]);
    function onlyTags(tags, keys) {
      var own = Object.keys(tags || {});
      return own.length === keys.length && own.every(function (k) { return keys.indexOf(k) >= 0; });
    }
    // 動詞の語 tok の直後（rest）が、上の言い方なら、{ tok, len } を返す
    // 手伝ってくれたら・教えてもらったことがある・送ってもらうつもりだ
    function benRest(tok, rest, before) {
      if (tok.via === 'morau' && /^え(?:ます|ません|る|ない)(?:で(?:す|しょう))?(?:か|の)?[？?。]*$/.test(rest) && (/[かの？?][。]*$/.test(rest) || !/に/.test(before))) return null;   // 〜てもらえますか は依頼（docs/proposals/004）
      var st = tok.via === 'morau' ? '使' : '食べ', w0 = jaMap[tok.via === 'morau' ? '使う' : '食べる'];
      for (var n = Math.min(14, rest.length); n >= 1; n--) {
        var c = jaMap[st + rest.slice(0, n)];
        if (!c || c.k !== 'V' || !c.e || !w0 || c.e !== w0.e || (c.tags && (c.tags.pass || c.tags.passMaybe || c.tags.benefit))) continue;
        var vs = verbSuffix(c, rest.slice(n)), t = Object.assign({}, vs ? vs.tok.tags : c.tags);
        if (t.imp) return null;
        if (tok.ben === 'recv' && (t.hort || t.aux)) {
          if (t.hort) { delete t.hort; delete t.endOnly; t.aux = 'pulao'; }
          t.wantOther = true;
        } else if (!t.aux) t.benefit = tok.ben;
        t.via = tok.via;
        return { tags: t, len: n + (vs ? vs.len : 0) };
      }
      return null;
    }
    function headBeforeTa(items) { for (var k = 1; k < items.length; k++) if (items[k].w === 'ta') return items.slice(0, k); return items; }   // 知らない人
    // 使役の語幹 + たい・たことがある・なければならない・られた など: 「食べ」に付く形と同じ（docs/proposals/039）
    function causRest(rest, short) {
      var pr = !short && /^て(は(?:いけない|いけません|ならない|だめだ|ダメだ)|も(?:いい|よい|構わない))/.exec(rest);
      if (pr) return { tags: pr[1].charAt(0) === 'は' ? { aux: 'koso', caus: true, modal: 'masi', neg: true } : { aux: 'koso', caus: true, modal: 'kani' }, len: pr[0].length };
      for (var n = Math.min(14, rest.length); n >= 1; n--) {
        var c = jaMap['食べ' + (short ? 'られ' : '') + rest.slice(0, n)];
        if (!c || c.k !== 'V' || !c.e || c.e.w !== 'ito') continue;
        var vs = verbSuffix(c, rest.slice(n)), t = Object.assign({}, vs ? vs.tok.tags : c.tags);
        if (t.te || t.cond || t.benefit || !Object.keys(t).length || onlyTags(t, ['past', 'neg'])) return null;
        if (t.passMaybe || t.pass) { delete t.passMaybe; delete t.pass; delete t.modal; if (t.aux) return null; t.causPass = true; }
        if (t.aux === 'koso') return null;
        if (t.aux) t.wrap = t.aux;
        t.aux = 'koso'; t.caus = true;
        return { tags: t, len: n + (vs ? vs.len : 0) };
      }
      return null;
    }
    // 〜ないことにする・〜ないつもりだ → poso no + 動名詞・pulao no + 動名詞、〜ないようにする → ajio + 動名詞（docs/proposals/048）
    var NEG_SUFFIX = [];
    if (byW.poso) NEG_SUFFIX.push([/^ことに(?:する|します|決める|決めます)/, { aux: 'poso', innerNeg: true }], [/^ことに(?:した|しました|決めた|決めました)/, { aux: 'poso', innerNeg: true, past: true }], [/^ことに(?:している|しています|してる|してます)/, { aux: 'poso', innerNeg: true, prog: true }],
      [/^ことに(?:しよう|しましょう)/, { neg: true, hort: true }]);
    if (byW.pulao) NEG_SUFFIX.push([/^(?:つもり|予定)(?:だ(?!った)|です)/, { aux: 'pulao', innerNeg: true }], [/^(?:つもり|予定)(?:でした|だった)/, { aux: 'pulao', innerNeg: true, past: true }]);
    if (byW.ajio) NEG_SUFFIX.push([/^ように(?:する|します|努力する|努力します|心がける|心がけます|気を(?:つけ|付け)る|気を(?:つけ|付け)ます)/, { aux: 'ajio' }], [/^ように(?:した|しました|努力した|努力しました|頑張った|がんばった|気を(?:つけ|付け)た|気を(?:つけ|付け)ました)/, { aux: 'ajio', past: true }], [/^ように(?:している|しています|してる|してます|気を(?:つけ|付け)ている|気を(?:つけ|付け)ています)/, { aux: 'ajio', prog: true }]);
    function verbSuffix(tok, rest) {
      var rules = onlyTags(tok.tags, ['past']) ? TA_SUFFIX : onlyTags(tok.tags, []) ? PLAIN_SUFFIX : onlyTags(tok.tags, ['prog']) ? PROG_SUFFIX :
        onlyTags(tok.tags, ['modal']) && tok.tags.modal === 'kani' ? ABIL_SUFFIX : onlyTags(tok.tags, ['neg']) ? NEG_SUFFIX : null;
      if (!rules || tok.e.w === 'alo' || tok.e.w === 'pio') return null;
      for (var r = 0; r < rules.length; r++) {
        var m = rules[r][0].exec(rest);
        if (m) {
          var tags = Object.assign({}, rules[r][1]);
          if (tok.tags.past && tags.aux) tags.past = true;
          return { tok: { k: 'V', e: tok.e, tags: tags }, len: m[0].length };
        }
      }
      return null;
    }
    verbLexicon.forEach(function (e) {
      e.ja.forEach(function (s) {
        var stem = verbForms(s).stemI;
        if (!stem || s === 'いる') return;
        AUX_V.forEach(function (f) { addJa(stem + f[0], { k: 'V', e: e, tags: f[1] }); });
        // 使役（食べさせる・書かせる・来させる）: 語幹だけ登録し、あとに続く る・た・ない などは字面で読む（verbSuffix と同じ作り）
        if (byW.koso) {
          var vfc = verbForms(s);
          var cs = /する$/.test(s) ? s.slice(0, -2) + 'させ' : !vfc.stemA ? null : vfc.stemA === vfc.stemI ? vfc.stemA + 'させ' : vfc.stemA + 'せ';
          if (cs) addJa(cs, { k: 'CAUS', e: e });
          if (cs && /[^さ]せ$/.test(cs)) addJa(cs.slice(0, -1) + 'され', { k: 'CAUS', e: e, short: true });   // 行かされた
        }
        AUX_ADJ.forEach(function (f) { addJa(stem + f[0], { k: 'ADJ', e: f[1], tags: f[2], gerundOf: e }); });
      });
    });
    if (byW.simo) lexicon.forEach(function (e) {
      if (e.pos !== 'adj') return;
      e.ja.forEach(function (s) {
        if (!/[いな]$/.test(s)) return;
        (s === '良い' ? ['よさ', '良さ'] : [s.slice(0, -1)]).forEach(function (st) { SOU.forEach(function (f) { addJa(st + f[0], { k: 'CHG', e: e, tags: f[1], verb: 'simo' }); }); });
      });
    });
    // 形容詞 + すぎる（暑すぎる・静かすぎる）も tui。形容詞の前に置く
    if (byW.tui) lexicon.forEach(function (e) {
      if (e.pos !== 'adj') return;
      e.ja.forEach(function (s) {
        if (!/[いな]$/.test(s)) return;
        var st = s.slice(0, -1);
        (s === '良い' ? [st, 'よ'] : [st]).forEach(function (b) {
          ['すぎる', '過ぎる'].forEach(function (x) {
            plainForms(x).forEach(function (f) { addJa(b + f[0], { k: 'ADJ', e: e, tags: Object.assign({ too: true }, f[1]) }); });
          });
        });
      });
    });

    addJa('私たち（聞き手を含む）', { k: 'PRON', e: byW.misu });
    // 指示詞・場所・はい／いいえ・いくつ（docs/proposals/001）。これ・あれ は辞書の代名詞（iliu・teliu）から入る。それ は前の文を受ける li のまま
    if (byW.iliu && byW.teliu) {
      addJa('この', { k: 'DET', e: byW.iliu });
      ['その', 'あの'].forEach(function (s) { addJa(s, { k: 'DET', e: byW.teliu }); });
    }
    if (byW.ili && byW.teli) {
      addJa('ここ', { k: 'N', e: byW.ili });
      ['そこ', 'あそこ'].forEach(function (s) { addJa(s, { k: 'N', e: byW.teli }); });
    }
    if (byW.jesu) addJa('はい', { k: 'YESNO', w: 'jesu' });
    addJa('いいえ', { k: 'YESNO', w: 'no' });
    // 疑問での依頼（docs/proposals/004）。〜てくれませんか など。文末だけ。pol: 文頭に pilisu を置く
    [['くれません', false], ['くれます', false], ['くれない', false], ['もらえません', true], ['もらえます', true], ['もらえない', true],
      ['くださいません', true], ['くださいます', true], ['いただけません', true], ['いただけます', true]].forEach(function (r) {
      addJa(r[0], { k: 'REQ', pol: r[1] });
    });
    // 授受（docs/proposals/019）: あげる・くれる = kipo、もらう = leso（もらう は「に」「から」が与えた人）。
    // 〜てあげる・〜てくれる は元の動詞の文に pote + 受け手、〜てもらう は与えた人を主語にした文に直す。
    // くれない・くれます・くれません は、〜てくれませんか などの依頼（REQ）として、上で登録済み
    [['あげる', 'kipo', {}], ['くれる', 'kipo', {}], ['もらう', 'leso', { recv: true }]].forEach(function (g) {
      if (!byW[g[1]]) return;
      verbForms(g[0]).forEach(function (f) { addJa(f[0], { k: 'V', e: byW[g[1]], tags: Object.assign({}, g[2], f[1]) }); });
    });
    // 語幹だけ登録し、あとの活用は「食べ」「使」に付く形で読む（benRest。docs/proposals/039）
    var BENEFIT_STEMS = [['くれ', 'give', 'kure'], ['あげ', 'give', 'age'], ['もら', 'recv', 'morau']];
    if (byW.pote) verbLexicon.forEach(function (e) {
      if (e.w === 'kipo' || e.w === 'leso') return;
      e.ja.forEach(function (s) {
        var te = verbForms(s).stemTe;
        if (!te || s === 'いる') return;
        BENEFIT_STEMS.forEach(function (f) { addJa(te + f[0], { k: 'BEN', e: e, ben: f[1], via: f[2] }); });
      });
    });
    // 禁止の言い方（〜てはいけない・〜てはならない。docs/proposals/006）。「て＋は」のあとだけ拾う
    ['いけない', 'いけません', 'ならない', 'なりません'].forEach(function (x) { addJa(x, { k: 'PROHIB' }); });
    // あいさつ（docs/proposals/002）。文頭の「はい」と同じく、文頭か句読点のあとだけ拾う
    if (byW.kelosu) addJa('こんにちは', { k: 'YESNO', w: 'kelosu' });
    if (byW.kupaju) addJa('さようなら', { k: 'YESNO', w: 'kupaju' });
    if (byW.pilisu) addJa('どうぞ', { k: 'YESNO', w: 'pilisu' });
    ['いくつ', 'いくら'].forEach(function (s) { addJa(s, { k: 'QTY' }); });
    addJa('私たち（聞き手を含まない）', { k: 'PRON', e: byW.mipu });
    var COPULAS = {
      'です': {}, 'だ': {}, 'でした': { past: true }, 'だった': { past: true },
      'ではない': { neg: true }, 'じゃない': { neg: true }, 'ではありません': { neg: true },
      'ではなかった': { neg: true, past: true }, 'じゃなかった': { neg: true, past: true },
      'ではありませんでした': { neg: true, past: true }
    };
    Object.keys(COPULAS).forEach(function (s) { addJa(s, { k: 'COP', tags: COPULAS[s] }); });
    addJa('のです', { k: 'COP', tags: {}, expl: true });
    addJa('のだ', { k: 'COP', tags: {}, expl: true });
    addJa('のでした', { k: 'COP', tags: { past: true }, expl: true });
    addJa('んです', { k: 'COP', tags: {}, expl: true });
    addJa('んだ', { k: 'COP', tags: {}, expl: true });
    ['だろう', 'でしょう'].forEach(function (s) { addJa(s, { k: 'FUT' }); });
    // 文末の助動詞（docs/proposals/030）: かもしれない → mei、に違いない → masi、はずだ → sati
    [['かもしれない', 'mei'], ['かもしれません', 'mei'], ['かも知れない', 'mei'], ['かも知れません', 'mei'], ['に違いない', 'masi'], ['に違いありません', 'masi'], ['にちがいない', 'masi'],
      ['はずだ', 'sati'], ['はずです', 'sati'], ['はずがない', 'kani', true], ['はずはない', 'kani', true]].forEach(function (a) { if (byW[a[1]]) jaMap[a[0]] = { k: 'MOD', w: a[1], neg: !!a[2] }; jaMax = Math.max(jaMax, a[0].length); });
    Object.keys({ 'である': 1, 'であります': 1 }).forEach(function (x) { addJa(x, { k: 'COP', tags: {} }); });
    addJa('であった', { k: 'COP', tags: { past: true } });
    addJa('でない', { k: 'COP', tags: { neg: true } });
    addJa('じゃありません', { k: 'COP', tags: { neg: true } });
    // 君・僕・俺 など、代名詞のほかの言い方（docs/proposals/030）。男女・親しさの違いは訳さない
    [['mi', ['僕', 'ぼく', 'ボク', '俺', 'おれ', 'オレ', 'わたし', 'わたくし', 'あたし', '私', '自分たちは']], ['tu', ['君', 'きみ', 'あんた', 'お前', 'おまえ', '貴方', '貴女', 'あなたたち', 'あなた方', 'あなたがた', '君たち', '君達', '君ら', 'お前たち', 'お前ら', '貴方達']],
      ['misu', ['僕たち', '僕達', '僕ら', 'ぼくたち', 'ぼくら', '俺たち', '俺達', '俺ら', '我々', 'われわれ', '我ら', '私達', 'わたしたち', 'わたし達', 'うちら']],
      ['lisu', ['彼女たち', '彼女達', '彼女ら', '彼等', '彼達', '彼たち', 'それら', 'あいつら', 'あの人たち', 'あの人達']], ['li', ['あいつ', 'こいつ', 'そいつ']]].forEach(function (g) {
      if (byW[g[0]]) g[1].forEach(function (x) { if (!jaMap[x]) addJa(x, { k: 'PRON', e: byW[g[0]] }); });
    });
    // 〜が欲しい → wonuto、〜が見える → kani sio
    if (byW.wonuto) ['欲しい', 'ほしい'].forEach(function (b) { iAdjForms(b).forEach(function (f) { addJa(f[0], { k: 'V', e: byW.wonuto, tags: Object.assign({ gaObj: true }, f[1]) }); }); });
    if (byW.sio) plainForms('見える').concat([['見えている', {}]]).forEach(function (f) { addJa(f[0], { k: 'V', e: byW.sio, tags: Object.assign({ modal: 'kani', gaObj: true }, f[1]) }); });
    // 〜ができる・〜することができる → kani + 動詞（docs/proposals/030）
    plainForms('できる').forEach(function (f) { if (!f[1].dummy) jaMap[f[0]] = { k: 'DEKIRU', tags: f[1] }; });
    if (byW.aki) ['もう一度', 'もう1度', 'もう一回', 'もう1回'].forEach(function (x) { addJa(x, { k: 'ADV', e: byW.aki }); });
    ['もう二度と', 'もう2度と'].forEach(function (x) { addJa(x, { k: 'NEVER', again: true }); });
    // もう（すでに。ない と一緒なら「もはや〜ない」）
    if (byW.oleti) addJa('もう', { k: 'MOU' });
    // どう → aua、この・その の複数、〜つもり は辞書の動詞のまま
    if (byW.aua) ['どう', 'いかが'].forEach(function (x) { addJa(x, { k: 'WH', e: byW.aua, how: true }); });
    addJa('いつもより', { k: 'UNK', text: 'いつもより' });
    addJa('どうしても', { k: 'UNK', text: 'どうしても' });
    if (byW.waia) ['どうして', 'なんで', '何で', 'なにゆえ'].forEach(function (x) { addJa(x, { k: 'WH', e: byW.waia }); });
    if (byW.iliu && byW.teliu) { addJa('これらの', { k: 'DET', e: byW.iliu, pl: true }); ['それらの', 'あれらの'].forEach(function (x) { addJa(x, { k: 'DET', e: byW.teliu, pl: true }); }); }
    ['によって', 'により'].forEach(function (x) { addJa(x, { k: 'P', p: 'によって' }); });
    addJa('こと', { k: 'KOTO' });
    // 〜ようだ・〜みたいだ・〜らしい → simo、〜そうだ（聞いた話）→ lisu juo（docs/proposals/032）
    if (byW.simo) {
      ['ようだ', 'ようです', 'ようである', 'みたいだ', 'みたいです', 'みたい', 'らしい', 'らしいです', 'かのようだ', 'かのようです'].forEach(function (x) { addJa(x, { k: 'SEEM' }); addJa('の' + x, { k: 'SEEM' }); });
      ['ようだった', 'ようでした', 'みたいだった', 'みたいでした', 'らしかった', 'らしかったです', 'かのようだった'].forEach(function (x) { addJa(x, { k: 'SEEM', past: true }); addJa('の' + x, { k: 'SEEM', past: true }); });
      ['そうだ', 'そうです', 'という話だ', 'という話です', 'とのことだ', 'とのことです', 'といわれている', 'と言われている', 'と言われています', 'といわれています'].forEach(function (x) { addJa(x, { k: 'HEAR' }); });
    }
    if (byW.sina) ['もの', '物'].forEach(function (x) { if (!own(jaMap, x)) addJa(x, { k: 'N', e: byW.sina }); });
    // 動作の名詞（勉強・結婚・説明）: 辞書に名詞がなければ、「〜する」の動詞の動名詞にする（docs/proposals/032）
    var GERUND_E = {};
    function gerundEntry(v, ja, en) {
      return { w: v.w + 'na', pos: 'noun', ja: ja ? [ja] : v.ja, jaNote: ja || v.jaNote, en: en ? [en] : v.en, gerundV: v.w };
    }
    lexicon.forEach(function (e) {
      if (e.pos !== 'verb') return;
      e.ja.forEach(function (j) {
        var nj = /^(.+)する$/.exec(j);
        if (!nj || !/^[一-鿿々ァ-ヶー]{2,}$/.test(nj[1]) || own(jaMap, nj[1])) return;
        var ge = gerundEntry(e, nj[1]);
        if (!GERUND_E[ge.w]) GERUND_E[ge.w] = e.w;
        addJa(nj[1], { k: 'N', e: ge });
      });
    });
    // 助け・疑い・泳ぎ: 動詞の連用形の名詞・漢語の名詞も、動名詞にする
    [['助け', '助ける'], ['手伝い', '助ける'], ['疑い', '疑う'], ['笑い', '笑う'], ['泳ぎ', '泳ぐ'], ['遊び', '遊ぶ'], ['眠り', '眠る'], ['睡眠', '眠る'], ['読書', '読む'], ['扱い', '扱う'],
      ['働き', '働く'], ['動き', '動く'], ['行い', '行う'], ['行為', '行動する'], ['許し', '許す'], ['許可', '許す'], ['歓迎', '迎える'], ['始まり', '始まる'], ['始め', '始まる'], ['集まり', '集まる'],
      ['誘い', '誘う'], ['殺人', '殺す'], ['誕生', '生まれる'], ['生まれ', '生まれる'], ['死', '死ぬ'], ['走り', '走る'], ['歩き', '歩く'], ['踊り', '踊る'], ['救い', '救う'], ['驚き', '驚かせる'],
      ['話し合い', '話し合う'], ['支払い', '支払う'], ['買い物', '買う'], ['損害', '損なう'], ['被害', '損なう'], ['受験', '受ける'], ['帰宅', '帰る'], ['勝利', '勝つ'], ['勝ち', '勝つ'], ['負け', '負ける'],
      ['増加', '増える'], ['減少', '減る'], ['移動', '動く'], ['開始', '始める'], ['終了', '終わる'], ['購入', '買う'], ['販売', '売る'], ['使用', '使う'], ['利用', '使う'], ['記憶', '覚える'], ['選択', '選ぶ'], ['発見', '見つける']].forEach(function (x) {
      if (own(jaMap, x[0])) return;
      var v = jaMap[x[1]];
      if (!v || v.k !== 'V' || !v.e || v.e.w === 'topo') return;
      var ge = gerundEntry(v.e, x[0]);
      if (!GERUND_E[ge.w]) GERUND_E[ge.w] = v.e.w;
      addJa(x[0], { k: 'N', e: ge });
      // 帰宅する・利用する・購入する: 同じ動詞
      if (/^[一-鿿]{2}$/.test(x[0]) && !own(jaMap, x[0] + 'する')) verbForms(x[0] + 'する').forEach(function (f) { addJa(f[0], { k: 'V', e: v.e, tags: f[1] }); });
    });
    // 見つかる・決まる・捕まる: 受け身と同じに読む（somena が主語。docs/proposals/032）
    [['見つかる', '見つける'], ['決まる', '決める'], ['捕まる', '捕まえる'], ['売れる', '売る'], ['助かる', '助ける'], ['伝わる', '伝える'], ['知られる', '知る'], ['植わる', '植える'], ['掛かる', '掛ける'], ['包まれる', '包む']].forEach(function (x) {
      var v = jaMap[x[1]];
      if (!v || v.k !== 'V' || own(jaMap, x[0])) return;
      verbForms(x[0]).forEach(function (f) { var tg = Object.assign({}, f[1]); if (tg.endOnly || tg.modal) return; tg.pass = true; addJa(f[0], { k: 'V', e: v.e, tags: tg }); });
    });
    addJa('どんな', { k: 'DONNA' });
    addJa('〔と〕', { k: 'P', p: 'と' });
    if (byW.tekila) addJa('〔度〕', { k: 'N', e: byW.tekila });   // 気温の度（docs/proposals/050）
    addJa('〔願〕', { k: 'P', p: 'と', wish: true });   // 〜たらいいな
    if (byW.ujuti || byW.ujute) addJa('〔不運〕', { k: 'ADV', e: byW.ujuti || { w: 'ujuti' } });
    if (byW.mume) addJa('〔幸運〕', { k: 'ADV', e: byW.mumi || { w: 'mumi' } });
    if (byW.wata) {
      ['どちら', 'どっち', 'どれ'].forEach(function (x) { addJa(x, { k: 'WH', e: byW.wata }); });
      addJa('どの', { k: 'DONNA' });
      ['どちらも', 'どっちも', 'どれも', 'どちらか', 'どれか', 'どっちか', 'どれでも', 'どちらでも'].forEach(function (x) { addJa(x, { k: 'UNK', text: x }); });
    }
    ['しか', 'にしか'].forEach(function (x) { addJa(x, { k: 'P', p: x }); });
    ['として', 'にとって', 'にとっては', 'に対して', 'に対し', 'に関して', 'に逆らって', '〔故〕', 'の代わりに', 'に沿って'].forEach(function (x) { addJa(x, { k: 'P', p: x }); });
    if (byW.oiti) addJa('〔暫〕', { k: 'ADV', e: byW.oiti });   // しばらく は oiti。v0.38 からは、まちがって sopusa（箸）にしていた（docs/proposals/063）
    addJa('〔今迄〕', { k: 'UPTONOW' });
    if (byW.lipe) addJa('〔用意済〕', { k: 'ANA', e: byW.lipe });
    if (byW.pusi) addJa('〔先〕', { k: 'ADV', e: byW.pusi });
    if (byW.ajiwa) addJa('見た目', { k: 'N', e: byW.ajiwa });
    addJa('〔限〕', { k: 'ADV', e: { w: 'onuli' } });
    if (byW.aja) addJa('〔何でも〕', { k: 'N', e: byW.aja });
    addJa('〔番〕', { k: 'N', e: { w: 'jewuna', pos: 'noun', ja: ['番'], en: ['turn'] } });
    addJa('〔後〕', { k: 'ADV', e: { w: 'moli leti' } });
    addJa('〔量〕', { k: 'QTY' }); addJa('〔から〕', { k: 'P', p: 'から' });
    // 数の範囲（docs/proposals/033）: 約 = luwi、より多い = moli tanute、未満 = lesi tanute、以上 = 数 o moli、以下 = 数 o lese
    var BOUNDS = { '約': 'about', '殆': 'almost', '超': 'over', '未': 'under', '上': 'min', '下': 'max' };
    var BOUND_JA = { '約': '約', '殆': 'ほぼ', '超': '超', '未': '未満', '上': '以上', '下': '以下' };
    if (byW.luwi && byW.lese) Object.keys(BOUNDS).forEach(function (x) { addJa('〔' + x + '〕', { k: 'BOUND', b: BOUNDS[x], s0: BOUND_JA[x] }); });
    addJa('〔迄〕', { k: 'P', p: '〔迄〕' });   // 〜までに
    addJa('〔価〕', { k: 'P', p: '〔価〕' }); addJa('〔因〕', { k: 'P', p: '〔因〕' }); if (byW.wata) addJa('〔何〕', { k: 'WH', e: byW.wata }); addJa('〔比〕', { k: 'P', p: '〔比〕' });   // 12ドルで買う の「で」
    addJa('〔具〕', { k: 'P', p: '〔具〕' });   // ペンで書く の「で」
    if (byW.ose && byW.naita) addJa('〔終夜〕', { k: 'TIME', items: ['ose', 'naita'] });
    if (byW.epule && byW.teia) addJa('〔終日〕', { k: 'TIME', items: [byW.ose ? 'ose' : 'epule', 'teia'] });
    // 辞書の語を並べて言う場所・人・物（docs/proposals/035）。左が右を修飾する: Logi | 日本語 | 英語
    var PAIRS = [['upa sawa', '髪型|ヘアスタイル', 'hairstyle|hairdo|haircut'], ['silupa sukula', '小学校', 'elementary school|primary school'], ['mitula sukula', '中学校|中学', 'junior high school|middle school'], ['wika teia', '曜日', 'day of the week|weekday'], ['ile sukula', '高校|高等学校', 'high school'],
      ['silupa sukula sutua', '小学生', ''], ['mitula sukula sutua', '中学生', ''], ['ile sukula sutua', '高校生', ''],
      ['pupa sopa', '本屋|書店', 'bookstore|bookshop|book store'], ['pulaua sopa', '花屋', 'flower shop|florist'], ['pana sopa', 'パン屋', 'bakery'], ['mita sopa', '肉屋', 'butcher shop'], ['tosa sopa', '魚屋', 'fish shop'],
      ['weja sopa', '八百屋', 'vegetable shop|greengrocer'], ['kanapa sopa', 'お菓子屋|菓子屋', 'candy store|candy shop'], ['kupa sopa', '喫茶店|カフェ|コーヒーショップ', 'coffee shop|cafe'],
      ['mupa kekisa', '映画館', 'movie theater|cinema'], ['ata nasa', '美術館', 'art museum'], ['kopa opisa', '警察署|交番', 'police station|police box'], ['paila opisa', '消防署', 'fire station'], ['sima opisa', '市役所', 'city hall|town hall'],
      ['kopuka luma', '会議室', 'meeting room|conference room'], ['sukula kaloma', '校庭', 'schoolyard'], ['puleona paka', '遊園地', 'amusement park|theme park'],
      ['lonuna masina', '洗濯機', 'washing machine'], ['kulenona masina', '掃除機', 'vacuum cleaner'], ['oajona wuta', '目覚まし時計|目覚まし', 'alarm clock'],
      ['kupine tia', '緑茶', 'green tea'], ['aisa kuwisa', 'アイスクリーム|アイス', 'ice cream'], ['pika pupa', '絵本', 'picture book'], ['nue ila', '正月|お正月|新年|元日', 'new year'], ['woka tupipa', '出張', 'business trip'],
      // docs/proposals/042
      ['unipa sutua', '大学生', 'college student|university student'], ['kikua sopa', '居酒屋|酒場|バー', 'pub|bar'], ['puwa sutea', 'バス停|停留所', 'bus stop|bus station'], ['papa usa', '銭湯', 'public bath|bathhouse'],
      ['lipona luma', 'リビングルーム|リビング|居間', 'living room'], ['kulupona setoa', '横断歩道', 'crosswalk|pedestrian crossing'], ['supa teia', '運動会|体育祭', 'sports day'], ['sukula pesupa', '文化祭|学園祭', 'school festival'],
      ['paila wolupa', '消防士', 'firefighter|fireman'], ['misa suma', '味噌汁|みそ汁', 'miso soup'], ['ekima sua', 'スニーカー|運動靴', 'sneakers|sneaker|running shoes'], ['netuwa laka', 'ホームページ|ウェブサイト|サイト', 'website|web site|web page|homepage'],
      ['sola kumama', 'サングラス', 'sunglasses'], ['tepa tenisa', '卓球', 'table tennis|ping-pong|ping pong'], ['silupa kata', '子猫', 'kitten'], ['teta pineta', '足の指', 'toe'], ['ima wekola', 'イヤリング|ピアス', 'earring|earrings'], ['ejupa luma', '実験室|研究室', 'laboratory|lab'], ['supa titusa', 'コーチ', 'coach'], ['kuiwa pupa', 'ガイドブック', 'guidebook']];
    PAIRS = PAIRS.filter(function (p) { return p[0].split(' ').every(function (w) { return byW[w] || byW[w.replace(/na$/, '')]; }); });
    PAIRS.forEach(function (p) {
      p[1].split('|').forEach(function (j) { if (!jaMap[j]) addJa(j, { k: 'N', e: { w: p[0], pos: 'noun', ja: [j], en: [] } }); });
    });
    if (byW.aua && byW.lote && byW.taima) addJa('〔長時〕', { k: 'N', e: { w: 'aua lote taima', pos: 'noun', ja: ['長い時間'], en: [] } });
    if (byW.nete && byW.taima) addJa('〔次回〕', { k: 'TIME', items: ['nete', 'taima'] });
    if (byW.olima) [['夏休み', 'sumela'], ['冬休み', 'winapa'], ['春休み', 'supila'], ['昼休み', 'nuna']].forEach(function (x) { if (byW[x[1]] && !own(jaMap, x[0])) addJa(x[0], { k: 'N', e: byW.olima, items: words([x[1], 'olima']) }); });
    if (byW.ote && byW.jeta && !own(jaMap, 'お湯')) addJa('お湯', { k: 'N', e: byW.jeta, items: words(['ote', 'jeta']) });
    // オレンジ のように、な・い の付かない形容詞と同じ形の名詞は、名詞を先に読む
    lexicon.forEach(function (e) { if (e.pos === 'noun') e.ja.forEach(function (x) { var h = own(jaMap, x) ? jaMap[x] : null; if (h && (h.k === 'ADJ' || h.k === 'ANA') && !/[いなの]$/.test(x) && h.e.ja.indexOf(x) >= 0) jaMap[x] = { k: 'N', e: e }; }); });
    addJa('〔方〕', { k: 'HOWTO' });   // 泳ぎ方（どう泳ぐか）
    ['は', 'が', 'を', 'へ', 'に', 'で', 'と', 'の', 'も', 'から', 'より', 'の中に', 'の上に', 'について', 'のために', 'の〔齢〕に']
      .forEach(function (s) { addJa(s, { k: 'P', p: s }); });
    // 辞書の前置詞のうち、助詞で始まる形（の上方に・なしで など）も助詞として扱う
    var DICT_PARTICLE_PREP = {};
    lexicon.forEach(function (e) {
      if (e.pos !== 'prep') return;
      e.ja.forEach(function (s) {
        if (/^(の|に|を|から|なし)/.test(s) && !DICT_PARTICLE_PREP[s]) {
          DICT_PARTICLE_PREP[s] = e.w;
          addJa(s, { k: 'P', p: s });
        }
      });
    });
    addJa('しかし', { k: 'CONJ', w: 'patu' });
    addJa('だが', { k: 'CONJ', w: 'patu' });
    addJa('でも', { k: 'CONJ', w: 'patu' });
    addJa('だから', { k: 'CONJ', w: 'sonu', daka: true });
    addJa('ですから', { k: 'CONJ', w: 'sonu', daka: true });
    ['そのため', 'それで', 'したがって'].forEach(function (c) { addJa(c, { k: 'CONJ', w: 'sonu' }); });
    ['そして', 'それから', 'また'].forEach(function (c) { addJa(c, { k: 'CONJ', w: 'e' }); });
    ['けれども', 'けれど', 'けど'].forEach(function (c) { addJa(c, { k: 'CLC', w: 'patu' }); });
    // 従属接続語: 直前の節（述語で終わる）にかかり、その節の頭に付く
    addJa('ので', { k: 'SUBC', w: 'pikosu' });
    ['とき', '時'].forEach(function (c) { addJa(c, { k: 'SUBC', w: 'wenute' }); });
    ['間', 'あいだ'].forEach(function (c) { addJa(c, { k: 'SUBC', w: 'wailu' }); });
    addJa('前に', { k: 'SUBC', w: 'pipolu' });
    ['後で', 'あとで', '後に', 'あとに'].forEach(function (c) { addJa(c, { k: 'SUBC', w: 'aputi' }); });
    addJa('まで', { k: 'SUBC', w: 'utilu' });
    addJa('のに', { k: 'SUBC', w: 'oluto' });
    // 様態（〜ように）・目的（〜ために）・対比（〜一方）（docs/proposals/007）
    if (byW.kasolu) addJa('ように', { k: 'SUBC', w: 'kasolu' });
    addJa('ために', { k: 'TAMENI' });
    ['一方で', '一方'].forEach(function (c) { addJa(c, { k: 'CLC', w: 'patu' }); });
    addJa('もし', { k: 'IF' });
    ['なら', 'ならば'].forEach(function (c) { addJa(c, { k: 'COND' }); });
    ['だろうに', 'でしょうに'].forEach(function (c) { addJa(c, { k: 'HYP' }); });
    addJa('または', { k: 'OR' });
    addJa('あるいは', { k: 'OR' });
    addJa('か', { k: 'KA' });
    addJa('かどうか', { k: 'KA', whether: true });
    // 比較の続き（docs/proposals/014）
    if (byW.poni) ['上手に', 'うまく', 'よく'].forEach(function (a) { addJa(a, { k: 'ADV', e: byW.poni }); });
    if (byW.mosi) addJa('一番', { k: 'ADV', e: byW.mosi });
    addJa('ほど', { k: 'P', p: 'ほど' });
    if (byW.awa) addJa('〔任人〕', { k: 'N', e: byW.awa });
    if (byW.aja) addJa('〔任物〕', { k: 'N', e: byW.aja });
    addJa('の中で', { k: 'P', p: 'の中で' });
    if (byW.awate) ['の向こうに', 'の向こうで', 'の向こう側に', 'の向こうへ'].forEach(function (x) { addJa(x, { k: 'P', p: 'の向こうに' }); });
    // 机の上の本 → pupa onute tesuka: 名詞にかかる前置詞句は、名詞の後ろに置く（docs/proposals/032）
    [['の下', 'unate'], ['の後ろ', 'peite'], ['のうしろ', 'peite'], ['の裏', 'peite'], ['のそば', 'pesate'], ['の近く', 'nilute'], ['の周り', 'ilate'], ['のまわり', 'ilate'], ['の間', 'petute'], ['の上', 'onute'], ['の中', 'inute']].forEach(function (x) {
      if (byW[x[1]]) ['で', 'に'].forEach(function (y) { if (!DICT_PARTICLE_PREP[x[0] + y]) { DICT_PARTICLE_PREP[x[0] + y] = x[1]; addJa(x[0] + y, { k: 'P', p: x[0] + y }); } });
    });
    if (byW.pulomute) ['の中から', 'の下から', 'の上から', 'の後ろから'].forEach(function (x) { DICT_PARTICLE_PREP[x] = 'pulomute'; addJa(x, { k: 'P', p: x }); });
    var ADNOM = { 'の上の': 'onute', 'の中の': 'inute', 'の下の': 'unate', 'の近くの': 'nilute', '近くの': 'nilute', 'のそばの': 'pesate', 'の隣の': 'pesate', 'のとなりの': 'pesate', 'の横の': 'pesate', 'の後ろの': 'peite', 'のうしろの': 'peite', 'の裏の': 'peite',
      'の間の': 'petute', 'の周りの': 'ilate', 'のまわりの': 'ilate', 'への': 'tote', 'からの': 'pulomute', 'との': 'witute', 'での': 'atute', 'についての': 'paute', 'に関する': 'paute', 'に対する': 'tote', 'のための': 'pote', 'なしの': 'wipate', '以外の': 'etete' };
    Object.keys(ADNOM).forEach(function (x) { if (byW[ADNOM[x]] && x !== '近くの') addJa(x, { k: 'P', p: x }); });
    addJa('同じくらい', { k: 'SAME' });
    addJa('、', { k: 'COMMA' });
    addJa(',', { k: 'COMMA' });
    ['。', '.', '！', '!', '？', '?'].forEach(function (s) {
      addJa(s, { k: 'END', q: s === '？' || s === '?' });
    });
    if (byW.pepuka) { addJa('%', { k: 'N', e: byW.pepuka }); addJa('％', { k: 'N', e: byW.pepuka }); }
    var COUNTERS = { '歳': 'ila', '年': 'ila', '日': 'teia', '分': 'minuta', '週': 'wika', '回': 'taima', '度': 'taima' };
    Object.keys(COUNTERS).forEach(function (s) {
      if (!jaMap[s]) addJa(s, { k: 'CTR', w: COUNTERS[s] });
    });

    // 形容詞から作る副詞（docs/proposals/016）: 語尾 -e を -i に替える（ape → api）。辞書にその形の語があれば派生せず、辞書の語を使う。
    // 日本語は〜く（い形容詞）・〜に（な形容詞）。辞書にすでにある表層形（速く・静かに など）は、辞書の副詞が先
    var DERIVED = {};   // 派生の副詞 → 形容詞の辞書項目
    var ADV_OF = {};    // 形容詞 → 派生の副詞
    lexicon.forEach(function (e) {
      if (e.pos !== 'adj' || !/e$/.test(e.w)) return;
      var dw = e.w.slice(0, -1) + 'i';
      if (byW[dw]) return;
      DERIVED[dw] = e;
      ADV_OF[e.w] = dw;
      e.ja.forEach(function (sj) {
        if (/い$/.test(sj)) addJa(sj.slice(0, -1) + 'く', { k: 'ADV', e: { w: dw } });
        else if (/な$/.test(sj)) addJa(sj.slice(0, -1) + 'に', { k: 'ADV', e: { w: dw } });
      });
    });

    // 赤く（赤い の副詞 leti は 遅く と同じ形なので派生しない）: 赤くなる・赤くする のときだけ使う
    Object.keys(CHG_STEM).forEach(function (x) { addJa(x, { k: 'ADJKU', e: CHG_STEM[x] }); });
    // 数量・程度の言い方（docs/proposals/024）: たくさん → meni（mene の派生副詞）、全部 → epuli（epule の派生副詞）、
    // ほとんどの N → elumi epule N、あまり〜ない → peli（形容詞）／meni（動詞）+ no
    if (ADV_OF.mene) ['たくさん', '沢山', 'いっぱい', 'たっぷり'].forEach(function (a) { addJa(a, { k: 'ADV', e: { w: ADV_OF.mene } }); });
    if (ADV_OF.epule) ['全部', 'すべて', '全て', '全く全部'].forEach(function (a) { addJa(a, { k: 'ADV', e: { w: ADV_OF.epule } }); });
    if (byW.mene) ['たくさんの', '沢山の', '数多くの', 'いっぱいの'].forEach(function (a) { addJa(a, { k: 'ADJ', e: byW.mene, tags: {}, attr: true }); });
    if (byW.elumi && byW.epule) ['ほとんどの', '大半の', '大部分の'].forEach(function (a) { addJa(a, { k: 'ADJ', e: byW.epule, tags: {}, attr: true, pre: 'elumi' }); });
    ['あまり', 'あんまり'].forEach(function (a) { addJa(a, { k: 'DEGNEG' }); });
    // 否定の範囲（docs/proposals/025）: 〜わけではない・〜とは限らない は節を否定する。数量語・いつも・必ず がある節は、その語の直前に no を置く（部分否定）
    ['わけではない', 'わけじゃない', 'わけでもない', 'わけではありません', 'とは限らない', 'とは限りません', 'とは限りません'].forEach(function (a) { addJa(a, { k: 'WAKENEG' }); });
    ['わけではなかった', 'わけじゃなかった', 'わけではありませんでした'].forEach(function (a) { addJa(a, { k: 'WAKENEG', past: true }); });
    if (byW.suli) addJa('必ずしも', { k: 'ADV', e: byW.suli, partial: true });
    if (jaMap['みんな']) ['全員', '皆', '皆さん'].forEach(function (a) { if (!jaMap[a]) addJa(a, jaMap['みんな']); });
    // 誰も・何も + ない（全否定）: 誰でも（awa）・何でも（aja）+ no
    if (byW.awa) ['誰も', 'だれも'].forEach(function (a) { addJa(a, { k: 'NEGPRON', e: byW.awa, particle: 'が' }); });
    if (byW.aja) ['何も', 'なにも'].forEach(function (a) { addJa(a, { k: 'NEGPRON', e: byW.aja, particle: 'を' }); });
    // 〜だけではなく〜も・一度も〜ない・どこにも〜ない（docs/proposals/027）
    if (byW.onuli && byW.olusi) ['だけではなく', 'だけじゃなく', 'だけでなく', 'だけではなくて', 'だけじゃなくて', 'だけでなくて', 'ばかりではなく', 'ばかりでなく', 'のみならず'].forEach(function (a) { addJa(a, { k: 'NOTONLY' }); });
    if (byW.nepi) {
      ['一度も', 'いちども', '決して', 'けっして'].forEach(function (a) { addJa(a, { k: 'NEVER' }); });
      ['二度と', 'にどと', '2度と'].forEach(function (a) { addJa(a, { k: 'NEVER', again: true }); });
    }
    if (byW.pupaka && byW.epule) [['どこにも', 'に'], ['どこへも', 'へ'], ['どこでも', 'で'], ['どこにでも', 'に'], ['どこへでも', 'へ']].forEach(function (a) { addJa(a[0], { k: 'ANYPLACE', p: a[1] }); });
    // 助詞のあとの「ない」（水がない）は、ある（alo）の否定。どこか（不定）は、疑問詞 wela では表せないので、訳さずに示す
    ['ない', 'ありません'].forEach(function (a) { addJa(a, { k: 'NAI', text: a }); });
    ['なかった', 'ありませんでした'].forEach(function (a) { addJa(a, { k: 'NAI', text: a, past: true }); });
    // どこか・どこかに → some pupaka（いくつかの場所のどれか = ある場所）（docs/proposals/028）
    if (byW.pupaka && byW.some) [['どこかに', 'に'], ['どこかへ', 'へ'], ['どこかで', 'で'], ['どこか', null]].forEach(function (a) { addJa(a[0], { k: 'SOMEPLACE', p: a[1] }); });
    else addJa('どこか', { k: 'UNK', text: 'どこか' });
    var PARTIAL_W = { ewa: 1, epule: 1, epuli: 1, aloi: 1, suli: 1 };
    var DEG_ADV = { mosi: 1, moli: 1, peli: 1, ekisi: 1, lateli: 1, sumoli: 1, tui: 1 };

    function toHalfWidth(s) {
      return s.replace(/[０-９]/g, function (c) { return String.fromCharCode(c.charCodeAt(0) - 0xFEE0); });
    }

    // 暦と時刻（docs/proposals/008）: 単位 + 数 = 暦の番号・時刻。数 + 単位（3か月・3時間・3日）は数量のまま
    var TIME_PREFIX = { '毎': 'epule', '来': 'nete', '先': 'sese', '今': 'iliu' };
    var TIME_UNIT = { '週': 'wika', '年': 'ila', '月': 'monata', '日': 'teia', '朝': 'mola', '晩': 'naita' };
    var TIME_REL = /^(?:([毎来先今])(週|年|月|日|朝|晩)|去年|昨年)/;
    var TIME_REL_OK = { '毎': '週年月日朝晩', '来': '週年月', '先': '週月', '今': '週年月朝晩' };
    function calendarUnit(n, rest, prev) {
      var c = rest.charAt(0);
      var noSpan = rest.charAt(1) !== '間';
      var last = prev && prev.k === 'CAL' ? prev : null;
      if (c === '月') return { unit: 'monata', kind: 'month', merge: !!(last && last.kind === 'year') };
      if (c === '年' && noSpan && n >= 100 && !(n % 100 === 0 && /^(?:前(?!半|期)|後(?!半|期)|以上)/.test(rest.slice(1)))) return { unit: 'ila', kind: 'year' };
      if (c === '世' && byW.senuka && rest.charAt(1) === '紀') return { unit: 'senuka', kind: 'year', len: 2 };
      if (c === '時' && noSpan) return { unit: 'ula', kind: 'clock' };
      if (c === '日' && noSpan && last && last.kind === 'month') return { unit: 'teia', kind: 'date', merge: true };
      if (c === '分' && noSpan && last && last.kind === 'clock') return { unit: 'minuta', kind: 'clock', merge: true };
      return null;
    }

    // text[i] から、名詞・動詞・形容詞の語が始まるか（接頭辞の お・ご の判定）
    function startsContentWord(text, i) {
      for (var len = Math.min(jaMax, text.length - i); len >= 1; len--) {
        var cand = jaMap[text.substr(i, len)];
        if (cand && (cand.k === 'N' || cand.k === 'V' || cand.k === 'ADJ' || cand.k === 'ANA')) return true;
      }
      return false;
    }

    // 漢数字（docs/proposals/028）: 単位の語の前だけ、算用数字に直す（二回 → 2回、二十人 → 20人）。一緒・一番 など、辞書にある長い語が先
    var KANSUJI = { '〇': 0, '一': 1, '二': 2, '三': 3, '四': 4, '五': 5, '六': 6, '七': 7, '八': 8, '九': 9 };
    var KANSUJI_UNIT = /^(?:ページ|人(?![々間生気形類前格])|日(?![本中常課])|年(?![齢中])|か月|ヶ月|カ月|ヵ月|月(?!曜)|時(?!代|期)|分(?!か|析|野|別|類|配)|秒|回|度(?!も)|週|歳|才|個|匹|冊|枚|台|本(?!当|気|物)|頭|羽|杯|番目|倍|円|ドル|つ|メートル|キロ|グラム|リットル|パーセント|センチ)/;
    function kansujiValue(x) {
      var total = 0, section = 0, digit = 0, plain = '';
      for (var i = 0; i < x.length; i++) {
        var c = x.charAt(i);
        if (KANSUJI[c] !== undefined) { digit = KANSUJI[c]; plain += digit; }
        else if (c === '万' || c === '億' || c === '兆') { total += (section + digit || 1) * { '万': 1e4, '億': 1e8, '兆': 1e12 }[c]; section = 0; digit = 0; plain = null; }
        else { section += (digit || 1) * { '十': 10, '百': 100, '千': 1000 }[c]; digit = 0; plain = null; }
        if (plain === null) plain = '';
      }
      return /^[〇一二三四五六七八九]+$/.test(x) ? parseInt(x.split('').map(function (c) { return KANSUJI[c]; }).join(''), 10) : total + section + digit;
    }
    function normalizeNumbers(text) {
      // 50,000 → 50000、5万 → 50000、ひとつ・ふたり など
      text = text.replace(/([0-9]),(?=[0-9]{3}(?![0-9]))/g, '$1');
      // 3万円かかった → 費用がかかる、気温は30度 → 程度（degree）、10キロ離れている
      text = text.replace(/^([0-9.]+)(\+|-|−|×|\*|÷|\/)([0-9.]+)(?:=|は)([0-9.]+|[?？]|いくつ(?:ですか|？|\?)?)(?=$|[。だで])/, function (m, a, o, b, x) { return a + { '+': '足す', '-': '引く', '−': '引く', '×': 'かける', '*': 'かける', '÷': '割る', '/': '割る' }[o] + b + 'は' + (/[0-9]/.test(x) ? x + 'だ' : 'いくつですか'); });
      text = text.replace(/([0-9〇一二三四五六七八九十]+)(引く|足す|かける|割る)([0-9〇一二三四五六七八九十]+)は(いくつ|何|なん|[0-9〇一二三四五六七八九十]+)(?=$|[。？?だでか])/g, function (m, a, o, b, x) { return { '引く': a + 'から' + b + 'を引くと', '足す': a + 'に' + b + 'を足すと', 'かける': a + 'に' + b + 'をかけると', '割る': a + 'を' + b + 'で割ると' }[o] + x; });
      text = text.replace(/([0-9〇一二三四五六七八九十]+)に([0-9〇一二三四五六七八九十]+)をかけ(?=ると|て|た|れば)/g, function (m, a, b) { return a + 'を' + b + 'で〔乗〕'; }).replace(/〔乗〕(ると|て|た|れば)/g, function (m, a) { return '殖や' + { 'ると': 'すと', 'て': 'して', 'た': 'した', 'れば': 'せば' }[a]; });
      text = text.replace(/何(?:ひと|一)つ(?=[^。]*な(?:い|か))/g, '何も').replace(/(?:ひと|一)つ(?=お?(?:伺|聞き|尋ね|願い|教え))/g, '');
      text = text.replace(/(円|ドル)(?:も|くらい|ぐらい|は|が)?かか(?=[らりるれっ])/g, '$1費用がかか');
      if (/気温|温度|体温|室温|水温|熱|摂氏|華氏|零下|氷点下|℃/.test(text)) text = text.replace(/([0-9])(?:度|℃)(?![目も])/g, '$1〔度〕');
      // 1億2千万・3.5万・300万 → 算用数字（docs/proposals/050）
      text = text.replace(/[0-9][0-9.]*[百千]?[万億兆](?:[0-9][0-9.]*[百千]?[万億兆]?)*(?:[0-9]+[百千]?)*/g, function (m) {
        var tot = 0, sec = 0, cur = null, bad = false;
        (m.match(/[0-9.]+|[百千万億兆]/g) || []).forEach(function (w) {
          if (/[0-9]/.test(w)) { if (cur !== null || !/^[0-9]+(?:\.[0-9]+)?$/.test(w)) bad = true; cur = parseFloat(w); }
          else if (w === '百' || w === '千') { sec += (cur || 1) * (w === '百' ? 100 : 1000); cur = null; }
          else { tot += (sec + (cur || 0) || 1) * { '万': 1e4, '億': 1e8, '兆': 1e12 }[w]; sec = 0; cur = null; }
        });
        return bad ? m : String(Math.round(tot + sec + (cur || 0)));
      });
      text = text.replace(/(?<![0-9.])([0-9]+)\.([0-9]+)(?![0-9.]|[番節章])/g, function (m, a, b) { return packDecimal(a, b) || m; });
      text = text.replace(/([〇一二三四五六七八九十])点([〇一二三四五六七八九]+)(?=メートル|キロ|センチ|グラム|リットル|倍|パーセント|秒)/g, function (m, a, b) { return packDecimal(String(kansujiValue(a)), b.replace(/./g, function (c) { return KANSUJI[c]; })); });
      // 何百人も・数千冊の → 何人も・何冊もの（たくさん）
      text = text.replace(/(?:何|数)[十百千万億]+(回|度|人(?![々間生気形類前格])|個|匹|冊|枚|台|本|頭|羽|時間|日間|年間|週間|か月|ヶ月|分間|年(?=[前後も])|日(?=[前後も]))も?/g, '何$1も');
      text = text.replace(/([0-9])キロ(?=離|歩|走|泳|先|ある|以)/g, '$1キロメートル').replace(/([0-9]+)千(?=円|ドル|人|年|個|冊|メートル|キロ|グラム)/g, function (m, a) { return a + '000'; });
      [['ひとつ', 1], ['ふたつ', 2], ['みっつ', 3], ['よっつ', 4], ['いつつ', 5]].forEach(function (k) { text = text.replace(new RegExp(k[0] + '(?=[をがはもにのだで、。くとお]|$)', 'g'), k[1] + 'つ'); });
      text = text.replace(/ふたり(?=[のでがはをもと])/g, '2人').replace(/ひとり(?=[のがはをも])/g, '1人');
      var out = '';
      for (var i = 0; i < text.length;) {
        var m = /^[〇一二三四五六七八九十百千万億]+/.exec(text.slice(i));
        if (!m) { out += text.charAt(i); i++; continue; }
        var rest = text.slice(i + m[0].length);
        var prev = text.charAt(i - 1);
        var longer = 0;
        for (var len = Math.min(jaMax, text.length - i); len > m[0].length; len--) if (jaMap[text.substr(i, len)]) { longer = len; break; }
        var whole = m[0] + rest;
        var skip = longer || !KANSUJI_UNIT.test(rest) || /[一-鿿]/.test(prev) && !/[週月日年時分中約第毎今後]/.test(prev) ||
          /^十分(?![間前後])/.test(whole) && !/時/.test(prev) || /^一時(?![間半にか])/.test(whole);
        out += skip ? m[0] : String(kansujiValue(m[0]));
        i += m[0].length;
      }
      return out;
    }

    // カタカナの続きが、辞書の語だけに分けられるか（テニスコート → テニス + コート）
    function kataSplits(text, at) {
      var a = at, b = at;
      while (a > 0 && /[ァ-ヶー]/.test(text.charAt(a - 1))) a--;
      while (/[ァ-ヶー]/.test(text.charAt(b))) b++;
      var run = text.slice(a, b), ok = [true];
      for (var e = 1; e <= run.length; e++) {
        ok[e] = false;
        for (var f = Math.max(0, e - jaMax); f < e; f++) if (ok[f] && (e - f > 1 || run.length === 1) && jaMap[run.slice(f, e)]) { ok[e] = true; break; }
      }
      return ok[run.length];
    }

    var nameNotes = null;   // 音から作った名前（注意に出す）
    function tokenizeJa(text) {
      text = normalizeNumbers(toHalfWidth(text.replace(/\s+/g, '')));
      var tokens = [];
      var i = 0;
      var unk = '';
      function flush() { if (unk) { tokens.push({ k: 'UNK', text: unk }); unk = ''; } }
      while (i < text.length) {
        // 「行くなと言った」: 動詞の辞書形 + なと + 言う・頼む・命じる は間接の禁止（docs/proposals/009）
        var lastT = tokens[tokens.length - 1];
        if (!unk && lastT && lastT.k === 'V' && !(lastT.tags && (lastT.tags.past || lastT.tags.neg || lastT.tags.te)) &&
          /^なと(?=言|頼|命)/.test(text.slice(i))) {
          tokens.push({ k: 'NATO' });
          i += 2;
          continue;
        }
        // 彼はしゃがんだ・彼はした: は + し…（箸 ではない）
        if ((unk || lastT && /^(N|PRON)$/.test(lastT.k)) && /^はし(?=ゃが|がみ|た|て|な|ま|すぎ|よう)/.test(text.slice(i))) { flush(); tokens.push({ k: 'P', p: 'は' }); i += 1; continue; }
        var tachi = /^(たち|達|ども)(?=[はがをにのもとで、。へかだ]|$)/.exec(text.slice(i));
        if (tachi && (unk && !/[ぁ-ん]$/.test(unk) || (!unk && lastT && lastT.k === 'N'))) { flush(); tokens.push({ k: 'TACHI' }); i += tachi[0].length; continue; }
        // 敬称「さん・様」は落とす（docs/proposals/010）。名前（未登録語）か名詞のあとだけ
        var hs = /^(さん|さま|様)(?![一-鿿])/.exec(text.slice(i));
        if (hs && (unk || (lastT && (lastT.k === 'N' || lastT.k === 'PRON')))) { flush(); i += hs[0].length; continue; }
        // 「お待ちください」「ご確認ください」: お・ご + 動詞の連用形 + ください は依頼（待ってください と同じ）
        if (!unk && (text.charAt(i) === 'お' || text.charAt(i) === 'ご')) {
          var pleaseAt = text.indexOf('ください', i + 1);
          var afterPlease = pleaseAt >= 0 ? text.charAt(pleaseAt + 4) : '';
          if (pleaseAt > i + 1 && (!afterPlease || /[、，,。．.！？!?]/.test(afterPlease))) {
            var stemPart = text.slice(i + 1, pleaseAt);
            var hv = jaMap[stemPart + 'ます'] || jaMap[stemPart + 'します'];
            if (hv && hv.k === 'V' && !hv.tags.neg && !hv.tags.past) {
              tokens.push({ k: 'V', e: hv.e, tags: { imp: true, polite: true, endOnly: true } });
              i = pleaseAt + 4;
              continue;
            }
          }
        }
        var rel = TIME_REL.exec(text.slice(i));
        if (rel && rel[1] && TIME_REL_OK[rel[1]].indexOf(rel[2]) < 0) rel = null;
        if (rel) {
          flush();
          tokens.push({ k: 'TIME', items: rel[1] ? [TIME_PREFIX[rel[1]], TIME_UNIT[rel[2]]] : ['sese', 'ila'] });
          i += rel[0].length;
          continue;
        }
        // コーヒーと紅茶のどちら → wata kupa o tia（docs/proposals/033）
        var choose = /^〔択〕(.+?)〔と〕(.+?)〔終〕/.exec(text.slice(i));
        if (choose) {
          flush();
          var chA = chunkJa(tokenizeJa(choose[1]), [], []), chB = chunkJa(tokenizeJa(choose[2]), [], []);
          if (chA.length === 1 && chB.length === 1) tokens.push({ k: 'N', e: byW.wata || { w: 'wata' }, s: 'どちら', items: [item('wata')].concat(chA[0].items, [item('o')], chB[0].items) });
          else tokens.push({ k: 'UNK', text: choose[1] + 'と' + choose[2] });
          i += choose[0].length; continue;
        }
        // もう一度・もう一回 → aki（docs/proposals/028）
        var again = /^もう(1度だけ|1回だけ|1度|1回)(?!も)/.exec(text.slice(i));
        if (again && byW.aki) { flush(); tokens.push({ k: 'ADV', e: byW.aki, s: again[0] }); i += again[0].length; continue; }
        // N回目 → taima semuna N、何回目 も同じ
        var nth = /^([0-9]+|何)(?:回|度)目/.exec(text.slice(i));
        if (nth) { flush(); tokens.push({ k: 'N', e: byW.taima, s: nth[0], nth: nth[1] === '何' ? ['aua', 'mene'] : numberToLogi(parseInt(nth[1], 10)) }); i += nth[0].length; continue; }
        // 何時 → wata ula。何回・何人・何時間 → aua mene …、何回も → mene …、数回・数人・数日前 → sepele …
        var whHour = /^何時(?!間|代)/.exec(text.slice(i));
        if (whHour) { flush(); tokens.push({ k: 'CAL', kind: 'clock', items: ['wata', 'ula'], s: '何時' }); i += 2; continue; }
        var whDay = /^何日(?=です|だ|でし|か|ですか|に|$|[？?。])/.exec(text.slice(i));
        if (whDay) { flush(); tokens.push({ k: 'CAL', kind: 'date', items: ['wata', 'teia'], s: '何日' }); i += 2; continue; }
        // 長い間 → lote taima（期間。文の最後）
        if (text.substr(i, 3) === '〔長〕') { flush(); tokens.push({ k: 'SPAN', items: ['lote', 'taima'], s: '長い間' }); i += 3; continue; }
        // 何人か・いくつか → some（文末の か は疑問）
        var someN = /^(?:何(?:人|個|匹|冊|枚|台|本|羽|杯|つ)|いくつ)か(?=[のはがをいあぁ-ん一-鿿ァ-ヶ]|$)/.exec(text.slice(i));
        if (someN && byW.some && i + someN[0].length < text.replace(/[。？！?!]+$/, '').length) { flush(); tokens.push({ k: 'NUMC', nw: ['some'], s: someN[0] }); i += someN[0].length; if (text.charAt(i) === 'の') { tokens.push({ k: 'P', p: 'の' }); i++; } continue; }
        var vague = /^(何|数)(回|度|人|個|匹|冊|枚|台|本|頭|羽|杯|時間|日間|年間|週間|か月|ヶ月|カ月|分間|秒|日(?=[前後も])|年(?=[前後も])|分(?=[前後も])|日(?!本))(前|後)?(に)?(も)?/.exec(text.slice(i));
        if (vague && !(vague[1] === '何' && vague[2] === '日' && !vague[3] && !vague[5]) && byW.sepele) {
          flush();
          var vq = vague[1] === '数' ? ['sepele'] : vague[5] ? ['mene'] : ['aua', 'mene'];
          var vu = { '回': 'taima', '度': 'taima', '時間': 'ula', '日間': 'teia', '日': 'teia', '年間': 'ila', '年': 'ila', '週間': 'wika', 'か月': 'monata', 'ヶ月': 'monata', 'カ月': 'monata', '分間': 'minuta', '分': 'minuta', '秒': 'sekopa' }[vague[2]];
          var vlen = vague[0].length;
          if (vague[4] && !vague[3] && !vague[5]) vlen--;           // 「何人に」の に は助詞として残す
          var vs0 = text.substr(i, vlen);
          if (vu) tokens.push({ k: 'SPAN', items: vq.concat([vu], vague[3] ? [vague[3] === '前' ? 'pipolu' : 'aputi'] : []), rel: !!vague[3], s: vs0 });
          else if (vague[2] === '人' && !/^の[一-鿿ァ-ヶ]/.test(text.slice(i + vlen))) tokens.push({ k: 'NUM', nw: vq, s: vs0 }, { k: 'N', e: byW.mana, s: '人' });
          else tokens.push({ k: 'NUMC', nw: vq, s: vs0 });
          i += vlen;
          continue;
        }
        var ordPre = /^第([0-9]+)/.exec(text.slice(i));
        if (ordPre) { flush(); tokens.push({ k: 'ORD', n: parseInt(ordPre[1], 10) }); i += ordPre[0].length; continue; }
        // 2対0 → to tote ni（docs/proposals/050）
        var scoreM = /^([0-9]{1,3})対([0-9]{1,3})/.exec(text.slice(i));
        if (scoreM) { flush(); tokens.push({ k: 'CAL', kind: 'num', items: numberToLogi(+scoreM[1]).concat(['tote'], numberToLogi(+scoreM[2])), s: scoreM[0] }); i += scoreM[0].length; continue; }
        // N分のM（分数）: 3分の1 → FRAC（docs/proposals/017）。3分（3 minutes）とは「の」で区別する
        var fracM = /^([0-9]+)分の([0-9]+)/.exec(text.slice(i));
        if (fracM) { flush(); tokens.push({ k: 'FRAC', d: parseInt(fracM[1], 10), n: parseInt(fracM[2], 10) }); i += fracM[0].length; continue; }
        var m = /^[0-9]+/.exec(text.slice(i));
        if (m) {
          flush();
          var num = parseInt(m[0], 10);
          var calRest = text.slice(i + m[0].length);
          var cal = calendarUnit(num, calRest, tokens[tokens.length - 1]);
          if (cal) {
            var prevTok = tokens[tokens.length - 1];
            if (cal.merge) { prevTok.items = prevTok.items.concat([cal.unit], numberToLogi(num)); prevTok.kind = cal.kind; }
            else tokens.push({ k: 'CAL', kind: cal.kind, items: [cal.unit].concat(numberToLogi(num)) });
            i += m[0].length + (cal.len || 1);
            if (cal.kind === 'clock' && text.charAt(i) === '半' && byW.alema) { var ct = tokens[tokens.length - 1]; ct.items = ct.items.concat(['alema']); i++; }
            continue;
          }
          // 助数詞（個・匹・冊・枚・台・羽・杯。本・頭は、助詞のあとだけ）は落とす。N番目 は順序数（docs/proposals/013）
          var restAfter = text.slice(i + m[0].length);
          // N倍（docs/proposals/017）: 直前の文節（〜の・〜より）に付ける
          if (/^倍/.test(restAfter)) { tokens.push({ k: 'MULT', n: num }); i += m[0].length + 1; continue; }
          // 3日に（月なし）は日付（onute teia te）。1日に3回 は回数
          if (/^日に(?![0-9何数])/.test(restAfter) && num <= 31) { tokens.push({ k: 'CAL', kind: 'date', items: ['teia'].concat(numberToLogi(num)), s: text.substr(i, m[0].length + 1) }); i += m[0].length + 1; continue; }
          // 期間（3時間・3日間・3年間・3か月・3週間）と、〜前・〜後（docs/proposals/028）
          var spanM = /^(時間|日間?|年間?|週間|か月間?|ヶ月間?|カ月間?|ヵ月間?|分間?|秒間?)(前|後|ぶり)?/.exec(restAfter);
          if (spanM && !/^分の/.test(restAfter)) {
            var su = { '時': 'ula', '日': 'teia', '年': 'ila', '週': 'wika', 'か': 'monata', 'ヶ': 'monata', 'カ': 'monata', 'ヵ': 'monata', '分': 'minuta', '秒': 'sekopa' }[spanM[1].charAt(0)];
            var rel2 = spanM[2] === '前' || spanM[2] === '後';
            if (byW[su] && (rel2 || /間|か月|ヶ月|カ月|ヵ月|秒/.test(spanM[1])) && spanM[2] !== 'ぶり') {
              var spanLen = spanM[0].length + (rel2 && restAfter.charAt(spanM[0].length) === 'に' ? 1 : 0);
              tokens.push({ k: 'SPAN', items: numberToLogi(num).concat([su], rel2 ? [spanM[2] === '前' ? 'pipolu' : 'aputi'] : []), rel: rel2, s: text.substr(i, m[0].length + spanLen) });
              i += m[0].length + spanLen;
              continue;
            }
          }
          // 三人の中で: 数は主語ではなく、くらべる範囲の人に付く（docs/proposals/061）
          if (/^人の中/.test(restAfter)) { tokens.push({ k: 'NUM', n: num }, { k: 'N', e: byW.mana, s: '人' }); i += m[0].length + 1; continue; }
          var ctrM = /^(つ|人(?=の[一-鿿ァ-ヶ]|も)|個(?!人|性|別|室|体)|匹(?!敵)|冊(?!子)|枚(?!挙)|台(?!風|所|詞|本)|羽(?!根|織)|杯|本(?!日|当|気|物|人|来|質|屋|棚|社|店|音|文|格)|頭(?!痛|脳|部))/.exec(restAfter);
          var prevT = tokens[tokens.length - 1];
          if (ctrM && (ctrM[1] !== '本' && ctrM[1] !== '頭' || (prevT && prevT.k === 'P' && /^[をがはも]$/.test(prevT.p)))) {
            tokens.push({ k: 'NUMC', n: num });
            i += m[0].length + ctrM[1].length;
            continue;
          }
          if (/^番目/.test(restAfter)) { tokens.push({ k: 'ORD', n: num }); i += m[0].length + 2; continue; }
          tokens.push({ k: 'NUM', n: num });
          i += m[0].length;
          continue;
        }
        // 人名・地名（docs/proposals/029）。辞書に、もっと長い語があればそちらを先に。日本人・フランス語 は 国 + 人・言語
        var nm = nameAt(text, i);
        if (nm) for (var nl = Math.min(jaMax, text.length - i); nl > nm.len; nl--) if (jaMap[text.substr(i, nl)]) { nm = null; break; }
        if (nm) {
          flush();
          tokens.push({ k: 'N', e: nm.e, s: text.substr(i, nm.len), name: true });
          if (nm.made && nameNotes) nameNotes.push(text.substr(i, nm.len) + ' → ' + nm.e.w);
          i += nm.len;
          var hn = HONORIFIC.exec(text.slice(i));
          if (hn) i += hn[0].length;
          else if (nm.e.name === 'country' && /^人(?![一-鿿])/.test(text.slice(i))) { tokens[tokens.length - 1].mod = true; tokens.push({ k: 'N', e: byW.mana, s: '人', name: true }); i++; }
          else if (nm.e.name === 'country' && text.charAt(i) === '語' && byW.lanua) { tokens[tokens.length - 1].mod = true; tokens.push({ k: 'N', e: byW.lanua, s: '語', name: true }); i++; }
          continue;
        }
        var found = null;
        for (var len = Math.min(jaMax, text.length - i); len >= 1; len--) {
          var cand = jaMap[text.substr(i, len)];
          // 「はい」「いいえ」は文頭か句読点のあとだけ（「これはいくら」の「はい」を拾わない）
          if (cand && cand.k === 'YESNO' && i > 0 && !/[、，,。．.！？!?\s]/.test(text.charAt(i - 1))) cand = null;
          // 命令・勧誘の形（食べなさい・食べるな・食べましょう など）は文末だけ（「食べるなら」「食べようと」を壊さない）
          if (cand && cand.k === 'V' && cand.tags && cand.tags.endOnly) {
            var nx = text.charAt(i + len);
            // 勧誘の形のあとの「か」は、申し出（食べましょうか）
            if (nx && !/[、，,。．.！？!?\s]/.test(nx) && !((cand.tags.hort || cand.tags.req) && nx === 'か')) cand = null;
          }
          if (cand && cand.k === 'ADV' && /こで$/.test(text.substr(i, len)) && /^す(?=$|[かよねが、。？?！!])/.test(text.slice(i + len))) cand = null;   // ここです
          // カタカナの長い語の途中で、短い語を拾わない（テキスト の キスト、キスマーク の キス）
          if (cand && cand.k === 'N' && len <= 3 && /^[ァ-ヶー]+$/.test(text.substr(i, len)) && !kataSplits(text, i)) cand = null;
          if (cand && /^(何で|なんで)$/.test(text.substr(i, len)) && /^(す(?=$|[かよねが、。？?！!])|し[ょた])/.test(text.slice(i + len))) cand = null;   // 何ですか
          if (cand && cand.k === 'BEN' && !benRest(cand, text.slice(i + len), text.slice(0, i))) cand = null;
          if (cand && cand.k === 'CAUS' && !CAUS_END.test(text.slice(i + len)) && !causRest(text.slice(i + len), cand.short)) cand = null;
          if (cand && cand.k === 'CAUS' && cand.short && !causRest(text.slice(i + len), true)) cand = null;
          if (cand && cand.k === 'NAI') {
            var beforeNai = tokens[tokens.length - 1];
            if (unk || !beforeNai || !(beforeNai.k === 'ANYPLACE' || (beforeNai.k === 'P' && beforeNai.p !== 'の'))) cand = null;
          }
          if (cand && cand.k === 'PROHIB') {
            var lastTok = tokens[tokens.length - 1];
            if (unk || !lastTok || lastTok.k !== 'P' || lastTok.p !== 'は') cand = /^なら|^なり/.test(text.substr(i, len)) && !unk && lastTok && !/^V|^COP/.test(lastTok.k) ? { k: 'V', e: byW[AMB_AGA] || AMB_LEX.filter(function (x) { return x.w === AMB_AGA; })[0], tags: { neg: true } } : null;
          }
          if (cand && cand.k === 'REQ') {
            var nr = text.charAt(i + len);
            if (nr && !/[、，,。．.！？!?\sか]/.test(nr)) cand = null;
          }
          if (cand) { found = { tok: cand, len: len }; break; }
        }
        if (found && found.tok.k === 'BEN') {
          flush();
          var br = benRest(found.tok, text.slice(i + found.len), text.slice(0, i));
          tokens.push({ k: 'V', e: found.tok.e, tags: br.tags, s: text.substr(i, found.len + br.len) });
          i += found.len + br.len;
        } else if (found && found.tok.k === 'CAUS') {
          flush();
          var cr = causRest(text.slice(i + found.len), found.tok.short);
          if (cr) {
            tokens.push({ k: 'V', e: found.tok.e, tags: cr.tags, s: text.substr(i, found.len + cr.len) });
            i += found.len + cr.len;
            continue;
          }
          var cm = CAUS_END.exec(text.slice(i + found.len));
          tokens.push({ k: 'V', e: found.tok.e, tags: Object.assign({ aux: 'koso', caus: true }, CAUS_TAGS[cm[1]]), s: text.substr(i, found.len + cm[0].length) });
          i += found.len + cm[0].length;
        } else if (found) {
          flush();
          var vs = found.tok.k === 'V' && found.tok.e ? verbSuffix(found.tok, text.slice(i + found.len)) : null;
          var used = found.len + (vs ? vs.len : 0);
          tokens.push(Object.assign({}, vs ? vs.tok : found.tok, { s: text.substr(i, used) }));
          i += used;
        }
        else if (!unk && (text.charAt(i) === 'お' || text.charAt(i) === 'ご') && startsContentWord(text, i + 1)) { i++; }   // 接頭辞のお・ごは落とす（docs/proposals/010）
        else { unk += text.charAt(i); i++; }
      }
      flush();
      // 約10人・10人以上: 範囲を表す語を、数の前に置く（docs/proposals/033）
      for (var bi = tokens.length - 1; bi >= 0; bi--) {
        if (tokens[bi].k !== 'BOUND') continue;
        var bn = tokens[bi + 1];
        if (bn && (bn.k === 'NUM' || bn.k === 'NUMC') && !(bn.nw && bn.nw[0] === 'some')) bn = Object.assign({}, bn, { nw: boundWords(tokens[bi].b, bn.nw || numberToLogi(bn.n)) });
        else if (bn && (bn.k === 'SPAN' || bn.k === 'CAL')) bn = Object.assign({}, bn, { items: boundWords(tokens[bi].b, bn.items) });
        else bn = null;
        if (bn) tokens.splice(bi, 2, bn); else tokens[bi] = { k: 'UNK', text: tokens[bi].s0 };
      }
      // トムだけが来た → トム が だけ 来た（onuli は動詞の前。docs/proposals/041）
      for (var oi = 1; oi < tokens.length - 1; oi++) {
        if (tokens[oi].k === 'ADV' && tokens[oi].e && tokens[oi].e.w === 'onuli' && /だけ$/.test(tokens[oi].s || '') && tokens[oi + 1].k === 'P' && /^[がは]$/.test(tokens[oi + 1].p) && tokens[oi + 2] && !(tokens[oi + 2].k === 'V' && tokens[oi + 2].e.w === 'alo')) { var op = tokens[oi]; tokens[oi] = tokens[oi + 1]; tokens[oi + 1] = op; oi++; }
      }
      return resolveAmb(joinKanji(tokens));
    }
    // 漢字の熟語を、1文字の名詞に割って訳さない（日本 → 日 + 本、東京 → 東 + 京）。漢字どうしが直接つながり、
    // 片方でも1文字なら、つなげて1つの未登録語にする
    function joinKanji(tokens) {
      var KANJI = /^[一-鿿々]+$/;
      function kanjiText(t) {
        if (!t || t.name || (t.k !== 'N' && t.k !== 'UNK')) return null;
        var x = t.k === 'UNK' ? t.text : t.s;
        return x && KANJI.test(x) ? x : null;
      }
      var out = [];
      tokens.forEach(function (t) {
        var prev = out[out.length - 1];
        var a = kanjiText(prev), b = kanjiText(t);
        if (a && b && (a.length === 1 || b.length === 1 || prev.joined)) out[out.length - 1] = { k: 'UNK', text: a + b, joined: true };
        else out.push(t);
      });
      return out;
    }

    // 〜に が英語の目的語にあたる動詞（会う・乗る・入る・触る…）は、を と同じに読む（docs/proposals/032）
    var NI_OBJ = { mito: 1, laio: 1, enato: 1, noto: 1, polo: 1, sao: 1, atemo: 1, joino: 1, pono: 1, monumo: 1, anuso: 1, kiso: 1, paso: 1, wino: 1 };
    // 意味がいくつもある動詞の訳を、前にある名詞と助詞で選ぶ（docs/proposals/032）
    var NO_ADJ = {};
    ['病気', '金持ち', 'お金持ち', '裸', '本物', '普通', '別', '当たり前', '同時', '無限', '公式'].forEach(function (x) { var a = jaMap[x + 'の'] || (x === 'お金持ち' ? jaMap['金持ちの'] : null); if (a && a.k === 'ADJ') NO_ADJ[x] = a.e; });
    // 親切だ・安全だ: 名詞と「〜な」の形容詞が両方あるとき、だ・です の前は形容詞
    lexicon.forEach(function (e) { if (e.pos === 'adj') e.ja.forEach(function (j) { var st = /な$/.test(j) ? j.slice(0, -1) : ''; if (st && lexicon.some(function (n) { return n.pos === 'noun' && n.ja.indexOf(st) >= 0; })) NO_ADJ[st] = e; }); });
    // 前の名詞の照合: 1文字の語は全体が同じとき、2文字以上は後ろが同じとき（国際電話 の 電話）
    var nounReCache = {};
    function nounRe(nr) {
      return nounReCache[nr] || (nounReCache[nr] = new RegExp(nr.split('|').map(function (x) { return x.length > 1 && !/[.@]/.test(x) ? '(?:^|[^ぁ-んァ-ヶ]|(?=[一-鿿]))' + x + '$' : '^' + x + '$'; }).join('|')));
    }
    // 「この本は母が書いた」: は が目的語（docs/proposals/036）。は を を に読み替える
    function topicObject(ts) {
      var wa = -1, ga = -1, vb = -1, k;
      for (k = 0; k < ts.length; k++) {
        if (ts[k].k === 'P') {
          if (ts[k].p === 'を' || ts[k].p === 'と' && ga > wa && wa > 0 && ts[k + 1] && ts[k + 1].k === 'V' && /^(omo|juo|pipo)$/.test(ts[k + 1].e.w) && (ts[wa - 1].k === 'PRON' || ts[wa - 1].e && isAnimate([item(ts[wa - 1].e.w)]))) return;   // 「あなたは彼が正しいと思うか」の は は、思う人（docs/proposals/048）
          if (ts[k].p === 'は') { if (wa >= 0) return; wa = k; }
          if ((ts[k].p === 'が' || ts[k].p === 'も') && wa > 0) { if (ga >= 0) return; ga = k; }
        } else if (ts[k].k === 'V' || ts[k].k === 'SUBC' || ts[k].k === 'CONJ' || ts[k].k === 'CHG') { if (ga < 0) return; vb = k; break; }
      }
      if (wa < 1 || ga < wa || vb < ga) return;
      var v = ts[vb], a = ts[wa - 1], g = ts[ga - 1], tg = v.tags || {};
      if (v.k !== 'V' || tg.pass || tg.passMaybe || tg.caus || !(TRANS_W[v.e.w] || TOPIC_OBJ[v.e.w])) return;
      if (ts[vb + 1] && !/^(COP|KA|FUT|SEEM|MOD|REQ|PUNCT)$/.test(ts[vb + 1].k)) return;
      var an = function (t) { return t && (t.k === 'PRON' || t.k === 'WH' && t.e && t.e.w === 'kua' || t.e && (t.e.w === 'kua' || isAnimate([item(t.e.w)]))); };
      if (!(an(g) || g.k === 'UNK') || !a || !(a.k === 'N' || a.k === 'PRON' || a.k === 'UNK') || a.e && timeNounKind([item(a.e.w)])) return;
      if (an(a) && (ts[ga].p === 'も' || tg.modal || tg.aux)) return;
      ts[wa] = Object.assign({}, ts[wa], { p: 'を' });
      if (ts[ga].p === 'も') ts.splice(vb, 0, { k: 'ADV', e: byW.olusi });
    }
    function resolveAmb(ts) {
      ts = ts.slice();
      topicObject(ts);
      var nounText = function (t) { return t && (t.k === 'N' || t.k === 'UNK' || t.k === 'PRON' || t.k === 'WH') ? (t.k === 'UNK' ? t.text : t.s || '') : null; };
      for (var i = 0; i < ts.length; i++) {
        var t = ts[i];
        // 来ないと思う・行かないと言った: 条件の「ないと」ではなく、否定＋引用の と（docs/proposals/037）
        if (t.tags && t.tags.cond && t.tags.neg && /ないと$/.test(t.s || '') && ts[i + 1] && ts[i + 1].k === 'V' && /^(思|言|信じ|聞|考|感じ|約束|決め|決心|答え|伝え|主張|いう|いっ|おも|書|誓|断言|説明|予想|心配|分か|わか|気づ|気付)/.test(ts[i + 1].s || '')) {
          var qt = Object.assign({}, t.tags); delete qt.cond;
          ts.splice(i, 1, Object.assign({}, t, { tags: qt, s: t.s.slice(0, -1) }), { k: 'P', p: 'と' }); t = ts[i];
        }
        // 彼は病気だ・金持ちらしい: 「〜の」の形容詞（docs/proposals/032）
        if (t.k === 'N' || t.k === 'UNK') {
          var tz = t.s || t.text, na = ts[i + 1];
          if (own(NO_ADJ, tz) && (!na || na.k === 'COP' || na.k === 'SEEM' || na.k === 'KA' || na.k === 'MOD' || na.k === 'CLC' || na.k === 'FUT' || na.k === 'COND') && !(ts[i - 1] && ts[i - 1].k === 'P' && ts[i - 1].p === 'の') && !(ts[i - 1] && ts[i - 1].attr)) ts[i] = { k: 'ANA', e: NO_ADJ[tz], s: tz };
        }
        // 親切で優しい → 親切 は形容詞（docs/proposals/037）
        if (t.k === 'N' && own(NO_ADJ, t.s) && jaMap[t.s + 'な'] && ts[i + 1] && ts[i + 1].k === 'P' && ts[i + 1].p === 'で' && ts[i + 2] && (/^(ADJ|ANA|ADV)$/.test(ts[i + 2].k) || ts[i + 2].k === 'COMMA' || own(NO_ADJ, ts[i + 2].s || ''))) { ts.splice(i, 2, { k: 'ADJ', e: NO_ADJ[t.s], s: t.s + 'で', tags: { te: true } }); t = ts[i]; }
        if ((t.k === 'ANA' || t.k === 'ADJ') && t.e.w === 'use' && ts[i - 1] && ts[i - 1].k === 'P' && ts[i - 1].p === 'の') ts[i - 1] = { k: 'P', p: 'のために' };
        if (t.k !== 'V' || !t.e) continue;
        var tags = t.tags || {}, p1 = ts[i - 1], p2 = ts[i - 2];
        // 〜になる・〜くなる・〜くする の活用（なって・なりたい・なれる…）
        if (t.e.w === AMB_AGA || t.e.w === 'topo') {
          var make = t.e.w === 'topo', from = 0, tok = null;
          var advAdj = p1 && (p1.k === 'ADV' || p1.k === 'ADJKU' || p1.s === '遠く') ? (own(CHG_STEM, p1.s || '') ? CHG_STEM[p1.s] : DERIVED[p1.e.w]) : null;
          if (tags.prog && !make) { tags = Object.assign({}, tags, { past: true }); delete tags.prog; }   // 暗くなっている → 暗くなった
          if (advAdj) { from = 1; tok = { k: make ? 'CHGMAKE' : 'CHG', e: advAdj }; }
          else if (p1 && p1.k === 'P' && p1.p === 'に' && p2 && (p2.k === 'ANA' || own(NO_ADJ, p2.s || p2.text || ''))) { from = 2; tok = { k: make ? 'CHGMAKE' : 'CHG', e: p2.k === 'ANA' ? p2.e : NO_ADJ[p2.s || p2.text] }; }
          else if (p1 && p1.k === 'P' && p1.p === 'に' && p2 && isNpStart(p2) && !(make && (tags.pass || /^(楽しみ|気|自慢|夢中|参考|馬鹿|ばか)$/.test(p2.s || p2.text || '')))) { from = 1; tok = { k: make ? 'MAKE' : 'BECOME' }; }
          else if (!make && tags.aux === 'wonuto' && p1 && p1.k === 'SUBC' && p1.w === 'kasolu' && p2 && p2.k === 'V' && p2.tags && p2.tags.modal === 'kani' && !p2.tags.neg) { ts.splice(i - 2, 3, { k: 'V', e: p2.e, s: p2.s, tags: Object.assign({}, tags) }); i -= 2; continue; }   // 話せるようになりたい（docs/proposals/037）
          else if (!make && p1 && p1.k === 'SUBC' && p1.w === 'kasolu' && p2 && p2.k === 'V' && onlyTags(p2.tags, [])) { ts.splice(i - 2, 3, { k: 'V', e: p2.e, s: p2.s, tags: Object.assign({ aux: 'pekomo' }, tags) }); i -= 2; continue; }
          if (tok) { tok.tags = tags; tok.s = (from === 1 && p1.k === 'P' ? '' : ts.slice(i - from, i).map(function (x) { return x.s || x.p; }).join('')) + (t.s || ''); ts.splice(i - from, from + 1, tok); i -= from; continue; }
          if (!make) { ts[i] = { k: 'UNK', text: t.s, tags: tags }; continue; }
        }
        // 若く見える・先生に見える → simo（docs/proposals/032）
        if (t.e.w === 'sio' && tags.gaObj && tags.modal === 'kani' && byW.simo && p1) {
          var stg = {}; if (tags.past) stg.past = true; if (tags.neg) stg.neg = true;
          var sAdj = (p1.k === 'ADV' || p1.k === 'ADJKU') && own(CHG_STEM, p1.s || '') ? CHG_STEM[p1.s] : null;
          if (sAdj && !/^(よく|早く|遠く)$/.test(p1.s)) { ts.splice(i - 1, 2, { k: 'CHG', e: sAdj, verb: 'simo', tags: stg, s: p1.s + t.s }); i--; continue; }
          if (p1.k === 'P' && p1.p === 'に' && p2 && (p2.k === 'N' || p2.k === 'ANA' || p2.k === 'WH') && !(p2.e && PLACE_W[p2.e.w]) && !/ここ|そこ|[上下前後横左右]$/.test(p2.s || '')) {
            if (p2.k === 'ANA') { ts.splice(i - 2, 3, { k: 'CHG', e: p2.e, verb: 'simo', tags: stg, s: p2.s + t.s }); i -= 2; } else { ts.splice(i - 1, 2, { k: 'BECOME', verb: 'simo', tags: stg, s: t.s }); i--; }
            continue;
          }
        }
        // 箱に入っている → alo … の中に
        if (t.e.w === 'enato' && tags.prog && /^入/.test(t.s || '')) {
          for (var en = i - 1; en > 0; en--) if (ts[en].k === 'P' && ts[en].p === 'に') { ts[en] = { k: 'P', p: 'の中に' }; ts[i] = { k: 'V', e: byW.alo, s: t.s, tags: tags.past ? { past: true } : tags.neg ? { neg: true } : {} }; break; } else if (ts[en].k === 'V' || ts[en].k === 'COMMA') break;
          if (ts[i] !== t) continue;
        }
        var rules = AMB_R[t.e.w] || AMB_W[t.e.w];
        if (!rules) continue;
        var hit = null, at = -1;
        for (var r = 0; r < rules.length && !hit; r++) {
          var nr = rules[r][0], re = nounRe(nr), pr = new RegExp('^(?:' + rules[r][1] + ')$');
          for (var j = i - 1; j >= 0; j--) {
            var q = ts[j];
            if (q.k === 'V' || q.k === 'SUBC' || q.k === 'CLC' || q.k === 'COMMA' && j < i - 1) break;
            var pt = q.k === 'P' ? q.p : null, nj = pt !== null ? j - 1 : j;
            if (pt === null && (j !== i - 1 || !pr.test('')) && !(q.k === 'SPAN' && pr.test(''))) continue;
            if (pt !== null && !pr.test(pt)) continue;
            var nt = ts[nj], tx = nounText(nt);
            if (nt && nt.k === 'SPAN' && /@期間/.test(nr)) { hit = rules[r][2]; at = nj; break; }
            if (tx === null || pt === null) continue;
            if (nr === '.*' || re.test(tx) || (/@場所/.test(nr) && nt.e && (PLACE_W[nt.e.w] || /^(country|place)$/.test((byW[nt.e.w] || {}).name || '')))) { hit = rules[r][2]; at = nj; break; }
          }
        }
        if (hit === '?' || (!hit && t.e.amb)) { ts[i] = { k: 'UNK', text: t.s, tags: tags }; continue; }
        if (!hit) continue;
        var f = hit.split(' '), kind = /^[=>!@]/.test(f[0]) ? f[0].charAt(0) : '', w = kind ? f[0].slice(1) : f[0];
        if (!byW[w]) { ts[i] = { k: 'UNK', text: t.s, tags: tags }; continue; }
        var obj = f.filter(function (x, k) { return k > 0 && /^[a-z]+$/.test(x); })[0], drop = f.indexOf('-') > 0, toP = f.filter(function (x) { return /^[をがでに]$/.test(x); })[0];
        var hasP = ts[at + 1] && ts[at + 1].k === 'P', nEnd = at + (hasP ? 2 : 1), nTok = ts[at], repl = [];
        if (kind === '@') {
          // いい匂いがする → kuti sumeo、煙の臭いがする → sumeo emena
          var bm = ts[at - 1];
          if (bm && bm.k === 'ADJ' && ADV_OF[bm.e.w]) { ts.splice(at - 1, i - at + 2, { k: 'ADV', e: { w: ADV_OF[bm.e.w] }, s: bm.s }, { k: 'V', e: byW[w], tags: tags, s: t.s, was: nTok.s }); i = at; }
          else if (bm && bm.k === 'P' && bm.p === 'の') { ts.splice(at - 1, i - at + 2, { k: 'P', p: 'を' }, { k: 'V', e: byW[w], tags: tags, s: t.s }); i = at; }
          else ts[i] = { k: 'UNK', text: t.s, tags: tags };
          continue;
        }
        if (kind === '=' && tags.aux && w === 'use') { ts[i] = { k: 'V', e: byW.elupo, tags: tags, s: t.s }; if (ts[at - 1] && ts[at - 1].k === 'P' && ts[at - 1].p === 'の') ts[at - 1] = { k: 'P', p: 'を' }; ts.splice(at, nEnd - at); i -= nEnd - at; continue; }
        if (kind === '=' || kind === '>') {
          var tg = Object.assign({}, tags); if (tg.past && !tg.prog) delete tg.past; delete tg.prog; delete tg.perf;
          repl = [kind === '=' ? { k: 'ADJ', e: byW[w], tags: tg, s: t.s, idiom: true } : { k: 'CHG', e: byW[w], tags: tags, s: t.s }];
          ts.splice.apply(ts, [i, 1].concat(repl));
          if (ts[at - 1] && ts[at - 1].k === 'P' && ts[at - 1].p === 'の') ts[at - 1] = { k: 'P', p: w === 'use' ? 'のために' : 'は' };
          if (w === 'pulae') for (var pz = 0; pz < at; pz++) if (ts[pz].k === 'P' && ts[pz].p === 'を') ts[pz] = { k: 'P', p: 'について' };
          ts.splice(at, nEnd - at); i -= nEnd - at;
          continue;
        }
        var nv = { k: 'V', e: byW[w], tags: kind === '!' ? Object.assign({}, tags, { pass: true }) : tags, s: t.s };
        if (kind === '!') delete nv.tags.prog;
        ts[i] = nv;
        if (drop) {
          var bf = ts[at - 1];
          if (bf && ((bf.k === 'ADJ' && bf.attr) || bf.k === 'DET' || bf.k === 'DONNA' || bf.k === 'NUMC' || (bf.k === 'ADJ' && !bf.tags.past))) continue;   // 大きなけがをする: 名詞を残す
          if (bf && bf.k === 'P' && bf.p === 'の') ts[at - 1] = { k: 'P', p: toP || 'を' };
          ts.splice(at, nEnd - at); i -= nEnd - at;
          if (toP === 'を') for (var z = 0; z < i; z++) if (ts[z].k === 'P' && ts[z].p === 'に' && ts[z - 1] && !timeNounKind([item((ts[z - 1].e || {}).w || '')]) && ts[z - 1].k !== 'CAL') ts[z] = { k: 'P', p: 'を' };
          if (toP === 'が') for (z = 0; z < i; z++) if (ts[z].k === 'P' && ts[z].p === 'が') ts[z] = { k: 'P', p: 'を' };
        } else if (toP && hasP) ts[at + 1] = { k: 'P', p: toP };
        if (obj) ts.splice(i, 0, { k: 'N', e: byW[obj] }, { k: 'P', p: 'を' });
        if (obj) i += 2;
      }
      return ts.map(function (t) { return t.k === 'ADJKU' ? { k: 'UNK', text: t.s, s: t.s } : t; });
    }

    // ---------------------------------------------------------------- 日本語の構文
    function isNpStart(t) {
      return !!t && (t.k === 'N' || t.k === 'PRON' || t.k === 'WH' || t.k === 'NUM' || t.k === 'UNK' ||
        t.k === 'DONNA' || t.k === 'DET' || (t.k === 'ADJ' && t.attr) || t.k === 'ANA' || (t.k === 'ADJ' && !t.tags.past && !t.tags.neg));
    }

    function verbItems(t) {
      var out = [];
      if (t.tags && t.tags.too) out.push(item('tui'));
      if (t.tags && t.tags.past) out.push(item('pasu'));
      if (t.tags && t.tags.neg) out.push(item('no'));
      if (t.tags && t.tags.aux) out.push(item(t.tags.aux), item(t.e.w + 'na', { gerund: t.e.w }));
      else out.push(item(t.e.w));
      return out;
    }

    function chunkJa(tokens, advs, notes) {
      var chunks = [];
      var prefix = [];
      var mods = [];
      var i = 0;
      var n = tokens.length;
      var pend = null;   // 名詞にかかる前置詞句（机の上の…）
      function finish(headItems, extra) {
        // 目が青い猫・屋根が赤い家・父が医者の友達: N1 は N2 のもの → N2 ta li N1 pio …（docs/proposals/040）
        var pc = chunks[chunks.length - 1], pw = pc && pc.particle === 'が' && !pc.top && pc.items.length && pc.items[pc.items.length - 1].w, partOf = null;
        var pmods = prefix.concat(mods);
        if (pw && !pend && !extra && pmods.length && pmods[0].w !== 'ta' && headItems.length === 1 && headItems[0].w) {
          var hw = headItems[0].w, headTime = !!TIME_HEAD[hw] || !!timeNounKind(headItems);
          var many = !prefix.length && mods.length === 1 && /^(mene|sukate)$/.test(mods[0].w) && tokens.slice(Math.max(0, i - 4), i + 1).some(function (t) { return /^(多い|少ない|多かった|少なかった)$/.test(t.s || ''); });
          if (many && !isAnimate(headItems)) headTime = true;   // 人が多い所・雪が多い国
          if (many || !prefix.length && partNouns()[pw] && mods.every(function (m) { return m.w && (byW[m.w] || {}).pos !== 'noun'; }) || kinNouns()[pw] && !(tokens[i] && tokens[i].k === 'P' && /^(に|と|を)$/.test(tokens[i].p) && !chunks.some(function (c) { return c !== pc && (c.top || /^[はが]$/.test(c.particle || '')); })) && headPeople()[hw] && isAnimate(pmods) && pmods.every(function (m) { return m.w && !PRONOUN_W[m.w] && !kinNouns()[m.w]; })) {
            chunks.pop();
            partOf = many && !headTime ? [item('ta'), item('li'), item('oto')].concat(mods, pc.items) : [item('ta')].concat(headTime ? [] : [item('li')], pc.items, [item('pio')], pmods, headTime ? [item('atute'), item('ta')] : []);
            mods = []; prefix = [];
          }
        }
        var items = prefix.concat(mods, headItems, partOf || [], pend || []);
        pend = null;
        prefix = [];
        mods = [];
        var particle = null;
        if (i < n && tokens[i].k === 'P' && tokens[i].p !== 'の') { particle = tokens[i].p; i++; }
        if (particle && own(ADNOM, particle) && (isNpStart(tokens[i]) || tokens[i] && tokens[i].k === 'ADV' && (tokens[i].e.w === ADV_OF.epule || DEG_ADV[tokens[i].e.w] && isNpStart(tokens[i + 1]) && isNpStart(tokens[i + 2])))) { pend = [item(ADNOM[particle])].concat(items); return; }
        // 「彼と同じくらい」: と + 同じくらい（docs/proposals/014）
        var same = false;
        if (particle === 'と' && i < n && tokens[i].k === 'SAME') { same = true; i++; }
        var c = { items: items, particle: particle };
        if (particle && tokens[i - 1] && /は$/.test(tokens[i - 1].s || '')) c.top = true;
        if (same) c.same = true;
        if (extra) for (var k in extra) c[k] = extra[k];
        chunks.push(c);
      }
      // 動名詞句に取り込む直前の文節: を（目的語）と、前置詞になる助詞（に・で・へ など）の文節
      function takeClauseChunks(vw) {
        var obj = [];
        var pps = [];
        while (chunks.length) {
          var last = chunks[chunks.length - 1];
          // 彼に会う・バスに乗る: に は目的語（NI_OBJ。docs/proposals/032）
          var niObj = vw && NI_OBJ[vw] && last.particle === 'に' && !obj.length && !last.timeKind && !timeNounKind(last.items) && !last.counter && !(last.items.length === 1 && WEEKDAYS[last.items[0].w]);
          if (last.particle === 'を' || niObj) obj = last.items.concat(obj);
          else if (last.particle && last.particle !== 'は' && last.particle !== 'が' && last.particle !== 'も' &&
            !last.counter && prepItems(last)) pps = prepItems(last).concat(pps);
          else break;
          chunks.pop();
        }
        return obj.concat(pps);
      }
      var marks = [];
      function viaNi63(ct, h, sub, objOnly) {
        if (!NI_REL63[sub.verb] || !byW[h.w] || !ct.length || ct.some(function (x) { return x.k === 'P' && x.p === 'に'; })) return false;
        var t2 = ct.slice(0, -1).concat([{ k: 'N', e: byW[h.w], s: '' }, { k: 'P', p: 'に' }, ct[ct.length - 1]]), n2 = [], s2 = parseJaClause(t2, false, n2);
        if (!s2 || s2.verb !== sub.verb || s2.fragment || n2.length) return false;
        if (s2.object && s2.object.length === 1 && s2.object[0].w === h.w) { sub.object = [item('ta')]; return true; }
        if (objOnly) return false;
        var hit = (s2.pps || []).filter(function (p) { return p.length === 2 && p[1].w === h.w; })[0];
        if (!hit) return false;
        sub.pps = (sub.pps || []).concat([[hit[0], item('ta')]]);
        return true;
      }
      // 「トムが作ったケーキ」: 動詞 vi までの節を読み、直後の名詞にかかる ta の節にする（docs/proposals/031）
      function relClause(vi, headItems) {
        var topic = -1, gas = [];
        chunks.forEach(function (c, k) { if ((c.top || c.particle === 'は' || c.particle === 'も') && !c.counter) topic = k; });
        // 「これが私が設計した庭です」: が が2つあれば、あとの が からが関係節
        chunks.forEach(function (c, k) { if (k > topic && c.particle === 'が') gas.push(k); });
        if (gas.length > 1) topic = gas[gas.length - 2];
        var starts = marks.filter(function (m) { return m.nc === topic + 1 && !m.open; }).slice(0, 1);
        if (!starts.length) starts = [{ i: vi, nc: chunks.length, na: advs.length }];
        for (var g = chunks.length - 1; g > topic; g--) {
          if (chunks[g].particle === 'が') { var af = marks.filter(function (m) { return m.nc === g + 1 && !m.open; })[0]; if (af) starts.push(af); break; }
        }
        for (var a = 0; a < starts.length; a++) {
          var st = starts[a], tmp = [];
          var ct = tokens.slice(st.i, vi + 1).map(function (x, k, all) {
            return x.k === 'P' && x.p === 'の' && all[k + 1] && all[k + 1].k === 'V' && all[k - 1] && (all[k - 1].k === 'N' || all[k - 1].k === 'PRON') ? { k: 'P', p: 'が' } : x;
          });
          var v = ct[ct.length - 1], tg = v.tags || {};
          var h = headItems[headItems.length - 1];
          var anim = isAnimate(headItems) && !PLACE_W[h.w], place = !!PLACE_W[h.w], time = !!TIME_HEAD[h.w] || !!timeNounKind(headItems);
          if (tg.passMaybe && tg.past && !anim) { tg = Object.assign({}, tg, { pass: true }); delete tg.modal; delete tg.passMaybe; ct[ct.length - 1] = Object.assign({}, v, { tags: tg }); }
          var sub = parseJaClause(ct, false, tmp);
          if (!sub || !sub.verb || sub.fragment) continue;
          sub.aspect = sub.aspect === 'prog' ? null : sub.aspect;
          var subj63 = sub.subject;
          var trans = !!TRANS_W[sub.verb] || !!subj63 && !(place && !/^(?:lepelo|puleko)$/.test(sub.verb)) && !time && !!(TOPIC_OBJ[sub.verb] || REL_TRANS63[sub.verb] || REL_JA63.test(v.s || '')) && (!INTR_JA.test(v.s || '') || REL_JA63.test(v.s || '')) || sub.verb === 'oto' || ((h.w === 'sina' || h.w === 'wota') && !!SAY_W[sub.verb]), subj = sub.subject, gap = false;
          // 何か食べるもの → sema ta ito ta
          if (h.w === 'sina' && sub.object && sub.object.length === 1 && /^(sema|aja)$/.test(sub.object[0].w)) { headItems[headItems.length - 1] = sub.object[0]; sub.object = null; }
          // 彼女が泣いている理由: 空いた所のない節（docs/proposals/038）
          if (CONTENT_H[h.w] && subj || subj && (/^(?:losima|nujosa)$/.test(h.w) || /^(?:souna|lujuna)$/.test(h.w) && !/^(?:oo|liso|kiko|laiko)$/.test(sub.verb) || /^(?:oka|souna|lujuna|pilipa|koja|kawa|losa|pakuka|leta|tana|lumola|jukupa)$/.test(h.w) && !trans && !sub.object)) gap = true;
          // あなたが知りたいもの → sina ta tu wonuto mona ta（docs/proposals/039）
          else if (subj && !place && !time && sub.verb === 'wonuto' && sub.object && sub.object.length === 1 && sub.object[0].gerund && (TRANS_W[sub.object[0].gerund] || /^(mo|mito|juo|topo)$/.test(sub.object[0].gerund))) { sub.object = sub.object.concat([item('ta')]); gap = true; }
          // 見たい映画・買いたいもの: 主語がなくても、かかる名詞は見る物（docs/proposals/058）
          else if (!subj && !anim && !place && !time && sub.verb === 'wonuto' && sub.object && sub.object.length === 1 && sub.object[0].gerund && (TRANS_W[sub.object[0].gerund] || /^(mo|mito|juo|topo|toko|asuko)$/.test(sub.object[0].gerund))) { sub.object = sub.object.concat([item('ta')]); gap = true; }
          else if (!subj && anim && sub.verb === 'wonuto' && sub.object && sub.object.length === 1 && sub.object[0].gerund === 'mito' && !(sub.pps || []).length) { sub.pps = [[item('tote'), item('ta')]]; gap = true; }
          else if (tg.pass || (subj && subj.length === 1 && subj[0].w === 'somena')) { sub.object = [item('ta')].concat(sub.object || []); gap = true; }
          else if (sub.verb === 'alo' && subj && !isAnimate(subj)) { sub.verb = 'oto'; sub.object = subj; sub.subject = [item('li')]; sub.pps = sub.pps || []; gap = true; }
          else if (subj && place && /^(?:enato|liwo|lepo|pisito|wiso)$/.test(sub.verb) && !sub.object && viaNi63(ct, h, sub, true)) gap = true;
          else if ((place || time) && (subj || sub.object || time || REL_PLACE_V[sub.verb]) && !(trans && !sub.object)) { sub.pps = (sub.pps || []).concat([[item(MOTION_W[sub.verb] && place ? 'tote' : 'atute'), item('ta')]]); gap = true; }
          else if ((trans || sub.verb === 'kio' || (topic >= 0 || ((tokens.slice(vi + 1).filter(function (t) { return t.k === 'P' && t.p !== 'の'; })[0] || {}).p === 'が')) && /^(laiko|amo)$/.test(sub.verb)) && !sub.object && (subj || !anim)) { sub.object = [item('ta')]; gap = true; }
          else if (subj && anim && PARTNER_W[sub.verb] && !(sub.pps || []).length) { sub.pps = [[item(PARTNER_W[sub.verb]), item('ta')]]; gap = true; }
          else if (!subj) { sub.subject = [item('li')]; gap = true; }
          // 彼が出席した会議・彼が座った椅子: 「会議に出席した」と同じ形で読み、かかる名詞の所を ta にする（docs/proposals/063）
          // 私が一緒に来た人・働いている人々
          else if (anim && !sub.object && !(sub.pps || []).length && (sub.advs || []).some(function (a) { return a.w === 'tuki'; })) { sub.pps = [[item('witute'), item('ta')]]; gap = true; }
          else if (!sub.object && !time && !place && viaNi63(ct, h, sub, false)) gap = true;
          if (!gap) continue;
          chunks.length = st.nc; advs.length = st.na; prefix = []; mods = [];
          tmp.forEach(function (x) { notes.push(x); });
          return [item('ta')].concat(generate(sub));
        }
        return null;
      }
      // 「友達と映画を見る」: 人 と 物 を（に・で・へ）は、並べる と ではなく 〜といっしょに（docs/proposals/034）
      function withPerson(at) {
        var a = tokens[at - 1];
        if (!a || !a.e || !isAnimate(headItemsOf(a))) return false;
        for (var j = at + 1; j < n; j++) {
          var x = tokens[j];
          if (x.k === 'V' || x.k === 'COMMA') return false;
          if (x.k === 'P' && x.p !== 'の') { var h = tokens[j - 1]; return /^[をにでへ]$/.test(x.p) && !!h.e && h.k === 'N' && !isAnimate(headItemsOf(h)); }
        }
        return false;
      }
      while (i < n) {
        var t = tokens[i];
        marks.push({ i: i, nc: chunks.length, na: advs.length, open: prefix.length + mods.length > 0 });
        // 名詞を修飾する形容詞の前の程度の副詞（とても大きい家 → peli lase usa）は、形容詞の直前に置く
        if (t.k === 'ADV' && DEG_ADV[t.e.w] && tokens[i + 1] && (tokens[i + 1].k === 'ADJ' || tokens[i + 1].k === 'ANA') && !(tokens[i + 1].tags && (tokens[i + 1].tags.past || tokens[i + 1].tags.neg)) && isNpStart(tokens[i + 2])) { mods.push(item(t.e.w)); i++; continue; }
        if (t.k === 'ADV') { if (t.negFirst || t.partial) advs.push(item('no')); advs.push(item(t.e.w)); i++; continue; }
        if (t.k === 'WH' && (t.e.w === 'waia' || t.e.w === 'aua')) { advs.push(item(t.e.w)); i++; continue; }
        if (t.k === 'NUMC') {
          var qn = words(numWords(t));
          if (tokens[i + 1] && tokens[i + 1].k === 'P' && /^[をがはもにで]$/.test(tokens[i + 1].p) && !mods.length) { i++; finish(qn); continue; }
          var pc = chunks[chunks.length - 1];
          if (tokens[i + 1] && tokens[i + 1].k === 'P' && tokens[i + 1].p === 'の') { mods = mods.concat(qn); i += 2; continue; }
          // トムは二冊本を買った: 数は、あとの「本を」に付く（docs/proposals/061）
          var qa = tokens[i + 1] && tokens[i + 1].k === 'N' && tokens[i + 2] && tokens[i + 2].k === 'P' && (tokens[i + 2].p === 'を' && pc && pc.particle !== 'を' || tokens[i + 2].p === 'が' && pc && /^[はも]$/.test(pc.particle || ''));
          if (!qa && pc && !pc.counter && /^[をがはも]$/.test(pc.particle || '')) { pc.items = qn.concat(pc.items); i++; continue; }
          mods = mods.concat(qn); i++; continue;
        }
        // 倍（docs/proposals/017）: 直前の文節（あれの・彼より）に付ける。形容詞文で seme + 形容詞 + tote の前に置く
        if (t.k === 'MULT') {
          var lastC = chunks[chunks.length - 1];
          if (lastC) lastC.mult = t.n; else notes.push('「' + t.n + '倍」の比べる相手が見つからないため、省いています。');
          i++;
          continue;
        }
        // 分数 3分の1 → pa semuna te。「3分の1のリンゴ」は分数を名詞の前に置く
        if (t.k === 'FRAC') {
          var fracItems = words(numberToLogi(t.n)).concat([item('semuna')], words(numberToLogi(t.d)));
          i++;
          if (tokens[i] && tokens[i].k === 'P' && tokens[i].p === 'の' && tokens[i + 1] && tokens[i + 1].k === 'N') {
            var fracHead = headItemsOf(tokens[i + 1]);
            i += 2;
            finish(fracItems.concat(fracHead));
            continue;
          }
          finish(fracItems);
          continue;
        }
        if (t.k === 'ORD') {
          var ordItems = [item('semuna')].concat(words(numberToLogi(t.n)));
          var ordHead = null;
          if (tokens[i + 1] && tokens[i + 1].k === 'P' && tokens[i + 1].p === 'の' && tokens[i + 2] && tokens[i + 2].k === 'N') { ordHead = tokens[i + 2]; i += 3; }
          else if (tokens[i + 1] && tokens[i + 1].k === 'N') { ordHead = tokens[i + 1]; i += 2; }
          else i++;
          finish(ordHead ? headItemsOf(ordHead).concat(ordItems) : ordItems);
          continue;
        }
        if (t.k === 'NUM') {
          var nums = words(numWords(t));
          // 「水を2リットル飲む」: 数 + 単位の語 は、直前の「〜を・〜が」の名詞に付ける（to litapa jeta）
          var unitTok = tokens[i + 1];
          var unitPc = chunks[chunks.length - 1];
          if (unitTok && unitTok.k === 'N' && UNIT_WORDS[unitTok.e.w] && unitPc && !unitPc.counter && /^[をが]$/.test(unitPc.particle || '') &&
            !(tokens[i + 2] && tokens[i + 2].k === 'P')) {
            unitPc.items = nums.concat([item(unitTok.e.w)], unitPc.items);
            i += 2;
            continue;
          }
          if (tokens[i + 1] && tokens[i + 1].k === 'CTR') {
            var ctr = tokens[i + 1];
            i += 2;
            var times = nums.concat(item(ctr.w));
            // 週に2回・1日に3回 → to taima epule wika（docs/proposals/028）
            var per = ctr.w === 'taima' ? chunks[chunks.length - 1] : null;
            var perUnit = per && per.particle === 'に' && !per.span ? per.items[per.items.length - 1].w : null;
            var perSpan = per && (per.fromNi || per.particle === 'に') && per.items.length === 2 && per.items[0].w !== 'pa' && numberWords(per.items[0].w) && /^(teia|wika|monata|ila)$/.test(per.items[1].w);   // 二日に一回（docs/proposals/038）
            if (perSpan) { chunks.pop(); times = times.concat([item('epule')], per.items); }
            if (perUnit && PER_UNIT[perUnit] && (per.items.length === 1 || (per.items.length === 2 && per.items[0].w === 'pa'))) {
              chunks.pop();
              times = times.concat([item('epule'), item(perUnit)]);
            }
            finish(times, { counter: true });
            var tc = chunks[chunks.length - 1];
            if (tc.particle === 'は' || tc.particle === 'も' || tc.particle === 'で' || tc.particle === 'に') tc.particle = null;
          } else { mods = mods.concat(nums); i++; }
          continue;
        }
        // 期間（3時間）と 〜前・〜後（3年前）: 前置詞なしの数量として、文の最後に置く。「3時間の旅」は名詞の前
        if (t.k === 'SPAN') {
          i++;
          var afterSpan = tokens[i];
          if (afterSpan && afterSpan.k === 'P' && afterSpan.p === 'の' && isNpStart(tokens[i + 1])) { mods = mods.concat(words(t.items)); i++; continue; }
          var spanC = { items: words(t.items), particle: null, counter: true, span: true };
          if (afterSpan && afterSpan.k === 'P') { spanC.particle = afterSpan.p; i++; if (afterSpan.p === 'に') spanC.fromNi = true; if (/^[にはもで]$/.test(afterSpan.p)) spanC.particle = null; }
          chunks.push(spanC);
          continue;
        }
        if (t.k === 'CAL' || t.k === 'TIME') {
          i++;
          finish(words(t.items), t.kind === 'num' ? {} : { timeKind: t.k === 'TIME' ? 'rel' : t.kind });
          continue;
        }
        if (t.k === 'DONNA') { mods.push(item('wata')); i++; continue; }
        if (t.k === 'DET') { mods.push(item(t.e.w)); i++; continue; }
        // 「何歳」: 年齢の疑問（tu oto wata ila ka?）
        if (t.k === 'WH' && t.e.w === 'wata' && tokens[i + 1] && tokens[i + 1].k === 'CTR') {
          var wctr = tokens[i + 1];
          i += 2;
          finish([item('wata'), item(wctr.w)], { counter: true });
          continue;
        }
        // 「いくつ」「いくら」: aua mene。「リンゴをいくつ」は直前の名詞句の前に置く（aua mene apa）
        if (t.k === 'QTY') {
          var qty = [item('aua'), item('mene')];
          var prevChunk = chunks[chunks.length - 1];
          var after = tokens[i + 1];
          if (after && after.k === 'P' && after.p === 'の' && isNpStart(tokens[i + 2])) { mods = mods.concat(qty); i += 2; continue; }
          if (prevChunk && (prevChunk.particle === 'を' || prevChunk.particle === 'が') && !prevChunk.counter) {
            prevChunk.items = qty.concat(prevChunk.items);
            i++;
            continue;
          }
          i++;
          finish(qty);
          continue;
        }
        // 「読みやすい本」: 関係節（本 ta li pio ise lotona）（docs/proposals/018）
        if (t.k === 'ADJ' && t.gerundOf && isNpStart(tokens[i + 1])) {
          var rcA = [item('ta'), item('li')].concat(t.tags.past ? [item('pasu')] : [], t.tags.neg ? [item('no')] : [],
            [item('pio'), item(t.e.w), item(t.gerundOf.w + 'na', { gerund: t.gerundOf.w })]);
          var headA = headItemsOf(tokens[i + 1]);
          i += 2;
          finish(headA.concat(rcA));
          continue;
        }
        // 正直であることは大切だ・早いことは良い → piona + 形容詞、良いことだ → kute sina（docs/proposals/045）
        if ((t.k === 'ADJ' && !(t.tags && (t.tags.neg || t.tags.past)) || t.k === 'ANA' || t.k === 'N') && !mods.length) {
          var bk = i + 1, bCop = tokens[bk] && tokens[bk].k === 'COP' && !(tokens[bk].tags && (tokens[bk].tags.past || tokens[bk].tags.neg)) && t.k !== 'ADJ';
          if (bCop) bk++;
          var bTo = tokens[bk], bP = tokens[bk + 1], bN = 0;
          if (bTo && bTo.k === 'KOTO' && (bCop || t.k !== 'N')) bN = 1;
          else if (bTo && bTo.k === 'P' && bTo.p === 'の' && bP && bP.k === 'P' && /^[はがをも]$/.test(bP.p) && (bCop || t.k === 'ANA' || t.attr && /な$/.test(t.s || ''))) bN = 1;
          if (bN && bTo.k === 'KOTO' && !bCop && (!bP || bP.k === 'COP')) { i = bk + 1; finish([item(t.e.w), item('sina')]); continue; }
          var bPred = bP && bP.k === 'P' && (bCop || /^[はもが]$/.test(bP.p) && (!tokens[bk + 2] || /^(ADJ|ANA)$/.test(tokens[bk + 2].k)));
          if (!bN && t.k === 'ADJ' && !t.attr && bTo && bTo.k === 'P' && bTo.p === 'の' && bP && bP.k === 'P' && /^[はがをも]$/.test(bP.p)) { i = bk + 1; finish([item(t.e.w), item('sina')]); continue; }   // 大きいのは高い
          if (bN && bPred) { i = bk + 1; finish([item('piona', { gerund: 'pio' }), item(t.e.w)]); continue; }
        }
        // あの家より大きい家 → usa ta li pio moli lase tanute teliu usa（docs/proposals/045）
        var cmpPrev = chunks[chunks.length - 1];
        if ((t.k === 'ADJ' && !(t.tags && (t.tags.neg || t.tags.past)) || t.k === 'ANA') && isNpStart(tokens[i + 1]) && tokens[i + 1].k !== 'UNK' && cmpPrev && cmpPrev.particle === 'より' && !mods.length) {
          var cmpH = headItemsOf(tokens[i + 1]);
          if (cmpH && t.e.w === 'mene') { chunks.pop(); i += 2; finish([item('moli')].concat(cmpH, [item('tanute')], cmpPrev.items)); continue; }
          if (cmpH) {
            chunks.pop(); i += 2;
            finish(cmpH.concat([item('ta'), item('li'), item('pio'), item('moli'), item(t.e.w), item('tanute')], cmpPrev.items));
            continue;
          }
        }
        // 高くない店・静かではない部屋 → sopa ta li no pio ile（docs/proposals/043）
        var ngA = (t.k === 'ADJ' && t.tags && t.tags.neg && !t.negFirst && isNpStart(tokens[i + 1])) ? 1 : t.k === 'ANA' && tokens[i + 1] && tokens[i + 1].k === 'COP' && tokens[i + 1].tags && tokens[i + 1].tags.neg && isNpStart(tokens[i + 2]) ? 2 : 0;
        if (ngA && tokens[i + ngA].k !== 'UNK') {
          var headN = headItemsOf(tokens[i + ngA]);
          if (headN) {
            var ngT = ngA === 2 ? tokens[i + 1].tags : t.tags;
            i += ngA + 1;
            finish(headN.concat([item('ta'), item('li')], ngT.past ? [item('pasu')] : [], [item('no'), item('pio'), item(t.e.w)]));
            continue;
          }
        }
        if (t.k === 'ADJ' && (t.attr || isNpStart(tokens[i + 1])) && isNpStart(tokens[i + 1])) {
          if (t.tags && t.tags.too) mods.push(item('tui'));
          if (t.negFirst) mods.push(item('no'));
          if (t.pre) mods.push(item(t.pre));
          mods.push(item(t.e.w)); i++; continue;
        }
        if (t.k === 'ANA' && isNpStart(tokens[i + 1])) { mods.push(item(t.e.w)); i++; continue; }
        // 「行きたいという手紙」「してはいけないという理由」: 内容の節（名詞 ta 節。空いた所はない。docs/proposals/031）
        if (t.k === 'TOIU') {
          var tTop = -1;
          chunks.forEach(function (c, k) { if (c.top || c.particle === 'は') tTop = k; });
          var tSt = marks.filter(function (m) { return m.nc === tTop + 1 && !m.open; })[0];
          var tSub = tSt && tSt.i < i ? parseJaClause(tokens.slice(tSt.i, i), false, notes) : null;
          i++;
          if (tSub && isNpStart(tokens[i])) {
            chunks.length = tSt.nc; advs.length = tSt.na; prefix = []; mods = [];
            var tHead = headItemsOf(tokens[i]);
            i++;
            finish(tHead.concat([item('ta')], generate(tSub)));
          }
          continue;
        }
        if (t.k === 'V') {
          // 「Vこと」「Vのが／のは／のを」: 動詞を動名詞（V + na）にして、直前の目的語・前置詞句を取り込む
          var nominal = 0;
          // 「彼が言ったこと」「私がしたこと」: 中身を指す こと は sina（docs/proposals/031）
          if (saidThing(tokens, i)) {
            var sayRc = relClause(i, [item('sina')]);
            if (sayRc) { i += 2; finish([item('sina')].concat(sayRc)); continue; }
          }
          if (tokens[i + 1] && tokens[i + 1].k === 'KOTO') nominal = 2;
          else if (tokens[i + 1] && tokens[i + 1].k === 'P' && tokens[i + 1].p === 'の' &&
            tokens[i + 2] && tokens[i + 2].k === 'P' && NOMINAL_PARTICLES[tokens[i + 2].p]) nominal = 2;
          // 「Vために」（目的）: pote + 動名詞（docs/proposals/007）。目的語・前置詞句を取り込み、文の最後に置く
          if (tokens[i + 1] && tokens[i + 1].k === 'TAMENI') {
            if (t.tags && (t.tags.neg || t.tags.past || t.tags.te)) notes.push('「' + t.e.jaNote + '」を名詞にするときの否定・過去は表せないため、省略しました。');
            var pgerund = item(t.e.w + 'na', { gerund: t.e.w });
            i += 2;
            finish([pgerund].concat(takeClauseChunks(t.e.w)), { particle: 'のために', purpose: true });
            continue;
          }
          if (nominal) {
            if (t.tags && (t.tags.aux || t.tags.too)) notes.push('「' + t.e.jaNote + '」に続く〜たい・〜始める・〜すぎる などは、名詞にするときは表せないため、省略しました。');
            if (t.tags && t.tags.past) notes.push('「' + t.e.jaNote + '」を名詞にするときの過去は表せないため、省略しました。');
            var gerund = item(t.e.w + 'na', { gerund: t.e.w });
            i += nominal;
            var gerRest = takeClauseChunks(t.e.w);
            // 「彼が来ることは」: した人は動名詞の前（li komona）
            var gerWho = chunks[chunks.length - 1];
            var gerNext = tokens[i] && tokens[i].k === 'P' ? tokens[i].p : null;
            if (gerWho && gerWho.particle === 'が' && gerNext && /^[はがもを]$/.test(gerNext)) { chunks.pop(); prefix = []; mods = []; finish(gerWho.items.concat(t.tags && t.tags.neg ? [item('no')] : [], [gerund], gerRest)); }
            else finish((t.tags && t.tags.neg ? [item('no')] : []).concat([gerund], gerRest));
            continue;
          }
          if (isNpStart(tokens[i + 1])) {
            // 関係節の中の「〜を」「〜に」は、動詞のあとに置く（私にリンゴをくれた人 → ta li pasu kipo apa tote mi）
            // 「君が見ているあの絵」: 間に あの・形容詞 があれば、名詞の前に置く
            var preH = [], hj = i + 1;
            while (tokens[hj + 1] && isNpStart(tokens[hj + 1]) && (tokens[hj].k === 'DET' || tokens[hj].k === 'ANA' || (tokens[hj].k === 'ADJ' && !tokens[hj].gerundOf))) { preH.push(item(tokens[hj].e.w)); hj++; }
            var headItems = headItemsOf(tokens[hj]);
            var rc = relClause(i, headItems) || [item('ta'), item('li')].concat(verbItems(t), takeClauseChunks(t.e.w));
            // 関係節は直後の名詞にかかる: 名詞を読んだあとに rc を差し込む
            i = hj + 1;
            headItems = preH.concat(headItems);
            finish(headItems.concat(rc));
            continue;
          }
          i++; continue;
        }
        if (t.k === 'N' || t.k === 'PRON' || t.k === 'WH' || t.k === 'UNK') {
          var head = headItemsOf(t);
          i++;
          var nxt = tokens[i];
          // 「リンゴの3分の1」: 分数を名詞の前に置く（docs/proposals/017）
          if (nxt && nxt.k === 'P' && nxt.p === 'の' && tokens[i + 1] && tokens[i + 1].k === 'FRAC') {
            var fq = tokens[i + 1];
            i += 2;
            finish(words(numberToLogi(fq.n)).concat([item('semuna')], words(numberToLogi(fq.d)), head));
            continue;
          }
          // 「友達の何人か」→ some pulena
          if (nxt && nxt.k === 'P' && nxt.p === 'の' && tokens[i + 1] && tokens[i + 1].k === 'NUMC' && tokens[i + 1].nw && tokens[i + 1].nw[0] === 'some') { i += 2; prefix = [item('some')].concat(prefix); finish(head); continue; }
          // 「リンゴを半分食べる」: 半分（alema）は直前の「〜を・〜が」の名詞の前に置く
          var halfPc = chunks[chunks.length - 1];
          if (head.length === 1 && head[0].w === 'alema' && halfPc && !halfPc.counter && /^[をが]$/.test(halfPc.particle || '') &&
            !prefix.length && !mods.length && !(nxt && nxt.k === 'P')) {
            halfPc.items = head.concat(halfPc.items);
            continue;
          }
          // 午後2時・朝7時: 時間帯の語は時刻の前に付ける
          if (nxt && nxt.k === 'CAL' && nxt.kind === 'clock' && head.length === 1 && DAYPARTS[head[0].w]) {
            prefix = prefix.concat(head); continue;
          }
          // 私の一番好きな本: 程度の副詞 + 形容詞 + 名詞 も、名詞句の始まり（docs/proposals/037）
          var degNp = tokens[i + 1] && tokens[i + 1].k === 'ADV' && DEG_ADV[tokens[i + 1].e.w] && tokens[i + 2] && (tokens[i + 2].k === 'ADJ' || tokens[i + 2].k === 'ANA') && isNpStart(tokens[i + 2]) && isNpStart(tokens[i + 3]);
          if (nxt && nxt.k === 'P' && nxt.p === 'の' && (degNp || isNpStart(tokens[i + 1]))) {
            prefix = prefix.concat(mods, head); mods = []; i++; continue;
          }
          // 名詞 + 名詞（ミステリー小説・テニスクラブ）: 「の」と同じく、前の名詞が後ろの名詞にかかる
          if (isCompoundPart(t) && (t.mod || isCompoundPart(nxt)) && !timeNounKind(head) && !WEEKDAYS[head[0].w]) {
            prefix = prefix.concat(mods, head); mods = []; continue;
          }
          if (nxt && nxt.k === 'P' && nxt.p === 'と' && (isNpStart(tokens[i + 1]) || tokens[i + 1] && tokens[i + 1].k === 'NUMC') && !withPerson(i)) {
            prefix = prefix.concat(mods, head, [item('e')]); mods = []; i++; continue;
          }
          if (nxt && (nxt.k === 'OR' || nxt.k === 'KA' && !nxt.whether && (t.k === 'N' || t.k === 'PRON')) && isNpStart(tokens[i + 1])) {   // 犬か猫（docs/proposals/038）
            prefix = prefix.concat(mods, head, [item('o')]); mods = []; i++; continue;
          }
          // 助詞のない「昨日」「朝」は、時を表す文節（文末の語は補語なので除く）
          if (nxt && nxt.k !== 'P' && nxt.k !== 'COP' && timeNounKind(head)) {
            finish(head, { timeKind: timeNounKind(head) });
            continue;
          }
          finish(head);
          // 二人で行く: 人数の「で」は場所ではないので、前置詞をつけない
          var hc = chunks[chunks.length - 1];
          if (hc && hc.particle === 'で' && hc.items.length > 1 && t.e && t.e.w === 'mana' && isNumberWord(hc.items[0].w)) { hc.particle = null; hc.span = true; }
          continue;
        }
        i++;
      }
      return chunks;
    }

    function isCompoundPart(t) {
      if (!t || (t.k !== 'N' && t.k !== 'UNK')) return false;
      if (t.mod) return true;   // 日本 + 人、フランス + 語
      var x = t.k === 'UNK' ? t.text : t.s;
      return !!x && x.length > 1 && !/[ぁ-ん]/.test(x) && !(t.e && (t.e.w === 'ili' || t.e.w === 'teli'));
    }
    function numWords(t) { return t.nw || numberToLogi(t.n); }
    function headItemsOf(t) {
      if (t.items && t.k === 'N') return t.items;
      if (t.nth) return [item(t.e.w), item('semuna')].concat(words(t.nth));
      if (t.k === 'UNK') return [unknown(t.text)];
      if (t.k === 'NUM' || t.k === 'NUMC') return words(numWords(t));
      if (t.k === 'DONNA') return [item('wata')];
      if (t.k === 'ADJ' || t.k === 'ANA') return [item(t.e.w)];
      return t.negFirst ? [item('no'), item(t.e.w)] : [item(t.e.w)];
    }

    // 〜てもらう のとき、受け手を目的語にする動詞（人を助ける）。ほかの動詞は pote + 受け手
    // 〜に立つ・座る・残る・泊まる は場所（atute）、〜に掛ける・置く・書く は上（onute）。椅子・床・ベッド などは onute（docs/proposals/034）
    var LOC_NI = { poko: 'atute', tato: 'atute', sito: 'atute', neo: 'atute', lalo: 'atute', suteo: 'atute', lemeno: 'inute', kuo: 'atute', awo: 'onute', puto: 'onute', kako: 'onute' };
    var ON_W = { sila: 1, jopa: 1, pita: 1, pupula: 1, nenosa: 1, seta: 1, wala: 1, pipa: 1, kelena: 1 };
    var GA_OBJ_W = { weko: 1, nijo: 1, laiko: 1 };
    var QUANT_ADJ = { sepele: 1, epule: 1, mene: 1, piue: 1, some: 1, ituse: 1, pope: 1, totale: 1, sukate: 1 };
    var BENEFIT_OBJECT = { elupo: 1 };
    var NON_DEGREE_ADV = { kani: 1, masi: 1, sati: 1, mei: 1, olusi: 1, kuni: 1, no: 1, mosi: 1, moli: 1 };
    var UNIT_WORDS = { metela: 1, kipoma: 1, milima: 1, lulama: 1, kikoka: 1, litapa: 1, pepuka: 1 };
    var PER_UNIT = { wika: 1, teia: 1, ila: 1, monata: 1, ula: 1, minuta: 1 };
    var DAYPARTS = { mola: 1, apuja: 1, ipa: 1, naita: 1 };
    var WEEKDAYS = { moputa: 1, tusuma: 1, wetuna: 1, tupusa: 1, pukipa: 1, satuka: 1, sunuta: 1 };
    // 助詞なしで時を表せる名詞（昨日映画を見た）。昨日・今日・明日・今夜 は前置詞なし、朝・夜・夏 などは inute（朝に = inute mola）
    var DAY_NOUN = { jesutea: 1, tuteia: 1, moloa: 1, tonita: 1 };
    var SPAN_NOUN = { mola: 1, apuja: 1, ipa: 1, naita: 1, supila: 1, sumela: 1, otuna: 1, winapa: 1, wikepa: 1, liluta: 1, olima: 1, sesisa: 1, tata: 1 };
    var UNTIL_W = { wena: 1, naui: 1, nuna: 1, lesuno: 1, mitena: 1 }; Object.keys(WEEKDAYS).forEach(function (w) { UNTIL_W[w] = 1; });
    var TIME_BARE = { jesutea: 1, tuteia: 1, moloa: 1, tonita: 1 };
    function timeNounKind(items) {
      var w = items.length ? items[items.length - 1].w : null;
      return SPAN_NOUN[w] || w === 'nue ila' ? 'span' : DAY_NOUN[w] ? 'rel' : null;
    }
    // 時を表す語の前置詞（docs/proposals/008）: 時刻 atute、曜日・日付 onute、月・年 inute。毎〜・来〜・先〜は前置詞なし
    var TIME_PREP = { clock: 'atute', date: 'onute', weekday: 'onute', month: 'inute', year: 'inute', span: 'inute', rel: null };
    // 文節の助詞から前置詞句の語列を作る。前置詞にならない助詞は null
    function prepItems(c) {
      var tk = c.timeKind;
      if (!tk && c.particle === 'に') tk = c.items.length === 1 && WEEKDAYS[c.items[0].w] ? 'weekday' : timeNounKind(c.items);
      if (c.particle === 'に' && c.items.length && c.items[c.items.length - 1].w === 'olima') return [item('inute')].concat(c.items);   // 夏休みに
      if (tk && (c.particle === 'に' || !c.particle)) {
        return TIME_PREP[tk] ? [item(TIME_PREP[tk])].concat(c.items) : c.items;
      }
      // 雨の日に・忙しい時期に・天気がいい日に: 時の名詞なら atute（docs/proposals/040）
      if (c.particle === 'に' && c.items.length > 1) { var hb = headBeforeTa(c.items); if (/^(teia|taima|ila|monata|wika|mola|naita|sisona)$/.test(hb[hb.length - 1].w || '')) return [item('atute')].concat(c.items); }
      if (c.particle === 'まで') return [item(tk || c.counter || UNTIL_W[(c.items[c.items.length - 1] || {}).w] || c.items.some(function (x) { return timeNounKind([x]) || PER_UNIT[x.w] && !c.items.some(function (y) { return y.w === 'ta'; }); }) ? 'utilu' : 'tote')].concat(c.items);
      if (c.particle === 'の代わりに' && byW.suwuka) return [item('kasolu')].concat(c.items, [item('suwuka')]);
      return c.particle && PARTICLE_PREP[c.particle] ? [item(PARTICLE_PREP[c.particle])].concat(c.items) : null;
    }

    var PARTICLE_PREP = {
      'へ': 'tote', 'に': 'tote', 'で': 'atute', 'と': 'witute', 'から': 'pulomute',
      'の中に': 'inute', 'の向こうに': 'awate', 'の中で': 'inute', 'の上に': 'onute', 'の〔齢〕に': 'atute', 'について': 'paute', 'のために': 'pote'
    };
    Object.assign(PARTICLE_PREP, { 'のように': 'kasolu', 'に逆らって': 'amete', 'によって': 'atute', 'のまえに': 'pipolu', 'のあとで': 'aputi', 'のあいだ': 'wailu', 'までずっと': 'utilu', 'として': 'kasolu', 'にとって': 'pote', 'にとっては': 'pote', 'に対して': 'tote', 'に対し': 'tote', 'に関して': 'paute', '〔故〕': 'pikosu' });
    Object.assign(PARTICLE_PREP, { '〔迄〕': 'pipolu', '〔具〕': 'witute', '〔価〕': 'pote', '〔因〕': 'pikosu', '〔比〕': 'tote' });
    Object.assign(PARTICLE_PREP, { 'の代わりに': 'kasolu', 'に沿って': 'pesate', 'に沿った': 'pesate' });
    Object.keys(DICT_PARTICLE_PREP).forEach(function (s) { if (!PARTICLE_PREP[s]) PARTICLE_PREP[s] = DICT_PARTICLE_PREP[s]; });

    var NOMINAL_PARTICLES = { 'が': 1, 'は': 1, 'を': 1, 'も': 1 };
    var PRED_KINDS = { V: 1, COP: 1, ADJ: 1, ANA: 1, FUT: 1, CHG: 1, BECOME: 1, CHGMAKE: 1, MAKE: 1, SEEM: 1, HEAR: 1 };
    function isPredLike(t) { return !!t && !!PRED_KINDS[t.k] && !(t.k === 'ADJ' && t.attr); }
    var COMPLEMENT_VERBS = { oo: 1, esupo: 1, anuso: 1, pulomiso: 1, kako: 1, wuwo: 1, suno: 1, omo: 1, juo: 1, pipo: 1, mo: 1, kanao: 1, keso: 1, opo: 1, noto: 1, lekopo: 1 };

    // 「AはBがCと思う」: 思う・言う などの前にある節を、目的語（節）にする
    function splitComplement(toks, question, notes) {
      var k = -1;
      for (var j = 1; j < toks.length - 1; j++) {
        if (toks[j].k === 'P' && toks[j].p === 'と' && isPredLike(toks[j - 1]) && toks[j + 1].k === 'V' && COMPLEMENT_VERBS[toks[j + 1].e.w]) { k = j; break; }
      }
      if (k < 1) return null;
      var embedded = toks.slice(0, k);
      var tail = toks.slice(k + 1);
      var mainSubj = null;
      // この本は母が書いたと思う: 物は思わないので、この本は中身の目的語（docs/proposals/048）
      if (toks[k + 1].e.w === 'omo') {
        var w0 = embedded.findIndex(function (t) { return t.k === 'P' && t.p === 'は'; });
        if (w0 > 0 && embedded[w0 - 1].k === 'N' && embedded[w0 - 1].e && !isAnimate([item(embedded[w0 - 1].e.w)])) topicObject(embedded);
      }
      for (var s = 0; s < embedded.length; s++) {
        if (embedded[s].k === 'P' && (embedded[s].p === 'は' || embedded[s].p === 'が')) {
          var later = embedded.slice(s + 1).some(function (t) { return t.k === 'P' && (t.p === 'は' || t.p === 'が'); });
          if (later) { mainSubj = embedded.slice(0, s + 1); embedded = embedded.slice(s + 1); }
          break;
        }
      }
      // 「彼は来ると言った」: 言った人（は）を主節の主語にし、中身の主語は同じ人なので selu（docs/proposals/009 Q3）
      var reflexive = false, reflexiveW = false;
      if (!mainSubj && (toks[k + 1].e.w === 'juo' || toks[k + 1].e.w === 'pulomiso' || toks[k + 1].e.w === 'anuso')) {
        for (var s2 = 0; s2 < embedded.length; s2++) {
          if (embedded[s2].k === 'P' && embedded[s2].p === 'は') { mainSubj = embedded.slice(0, s2 + 1); embedded = embedded.slice(s2 + 1); reflexive = true; }
          if (embedded[s2] && embedded[s2].k === 'P') break;
        }
      }
      // 私は難しいと思う: 思う人（私）は、中身の主語にしない（docs/proposals/048）
      if (!mainSubj && /^(omo|pipo)$/.test(toks[k + 1].e.w) && embedded.length > 2 && embedded[0].k === 'PRON' && embedded[1].k === 'P' && /^[はも]$/.test(embedded[1].p) && embedded[0].e && (embedded[0].e.w === 'mi' || embedded[0].e.w === 'tu' && question || toks[k + 1].tags && toks[k + 1].tags.prog && embedded[0].e.w !== 'tu')) { mainSubj = embedded.slice(0, 2); embedded = embedded.slice(2); var wantL = embedded[embedded.length - 1]; if (wantL && (wantL.tags && (wantL.tags.want || wantL.tags.aux === 'wonuto') || wantL.e && wantL.e.w === 'wonuto')) reflexiveW = true; }
      // 父は遅すぎると思っている: 〜と思っている は、ほかの人なら は の人が思う人（docs/proposals/058）
      if (!mainSubj && /^(omo|pipo)$/.test(toks[k + 1].e.w) && toks[k + 1].tags && (toks[k + 1].tags.prog || toks[k + 1].e.w === 'pipo')) {   // 彼女は勝つと信じている も同じ（docs/proposals/060）
        var hp = embedded.findIndex(function (t) { return t.k === 'P' && t.p !== 'の'; });
        if (hp > 0 && hp < embedded.length - 1 && /^[はも]$/.test(embedded[hp].p) && (embedded[hp - 1].k === 'N' && isAnimate(headItemsOf(embedded[hp - 1])) || embedded[hp - 1].k === 'PRON' && toks[k + 1].e.w === 'pipo') && !embedded.slice(0, hp).some(function (t) { return t.k === 'V'; })) { mainSubj = embedded.slice(0, hp + 1); embedded = embedded.slice(hp + 1); }
      }
      // 〜たらいいな（願い）: 「たら」の時制・条件は外す
      var wish = embedded[embedded.length - 1];
      if (toks[k].wish && wish && wish.tags) embedded = embedded.slice(0, -1).concat([Object.assign({}, wish, { tags: Object.assign({}, wish.tags, { past: false }) })]);
      var sub = parseJaClause(embedded, false, notes);
      if (sub.impersonal && !sub.subject) sub.subject = [item('li')];
      if ((reflexive || reflexiveW) && !sub.subject && (sub.verb || sub.aux)) sub.subject = [item('selu')];
      var main = parseJaClause(tail, question, notes);
      main.object = generate(sub);
      if (mainSubj) {
        var ch = chunkJa(mainSubj, [], notes);
        if (ch.length) main.subject = ch[0].items;
        if (ch.length && ch[0].particle === 'も' && byW.olusi) main.advs = [item('olusi')].concat(main.advs || []);
      }
      return main;
    }

    // 「彼が来たことを知っている」「トムが走るのを見た」: 節をそのまま目的語にする（mi mo li pasu komo。docs/proposals/031）
    var SAY_W = { juo: 1, topo: 1, toko: 1, wonuto: 1, pulomiso: 1 };
    function saidThing(toks, i) {
      var v = toks[i];
      if (!v || v.k !== 'V' || !SAY_W[v.e.w] || !toks[i + 1] || toks[i + 1].k !== 'KOTO' || !byW.sina) return false;
      if (!(v.tags && v.tags.past) && !toks.slice(0, i).some(function (x) { return x.k === 'P' && x.p === 'が'; })) return false;
      for (var j = i - 1; j >= 0; j--) { if (toks[j].k === 'P' && /^[はも]$/.test(toks[j].p)) break; if (toks[j].k === 'P' && /^[をと]$/.test(toks[j].p)) return false; }
      return !(toks[i + 2] && toks[i + 2].k === 'P' && toks[i + 2].p === 'が' && toks[i + 3] && toks[i + 3].k === 'V' && toks[i + 3].e.w === 'alo');
    }
    var FACT_VERBS = { mo: 1, omo: 1, pipo: 1, poko: 1, upo: 1, noto: 1, oo: 1, sio: 1, weko: 1, iwuto: 1, opo: 1 };
    function splitFact(toks, question, notes) {
      var end = toks.length - 1, k = -1;
      if (!toks[end] || toks[end].k !== 'V' || !FACT_VERBS[toks[end].e.w]) return null;
      for (var j = 1; j < end; j++) {
        if ((toks[j].k === 'KOTO' || (toks[j].k === 'P' && toks[j].p === 'の')) && isPredLike(toks[j - 1]) && toks[j + 1] && toks[j + 1].k === 'P' && (/^[をがは]$/.test(toks[j + 1].p) || toks[j + 1].p === 'に' && toks[end].e.w === 'noto')) { k = j; break; }
      }
      if (k > 0 && saidThing(toks, k - 1)) return null;
      if (k < 1 || toks.slice(k + 2, end).some(function (t) { return t.k !== 'ADV'; })) return null;
      var embedded = toks.slice(0, k), mainSubj = null;
      for (var s = 0; s < embedded.length; s++) if (embedded[s].k === 'P' && embedded[s].p === 'は') { mainSubj = embedded.slice(0, s); embedded = embedded.slice(s + 1); break; }
      if (!embedded.length) return null;
      var tg = embedded[embedded.length - 1].tags || {};
      var ga = embedded.some(function (t) { return t.k === 'P' && t.p === 'が'; });
      if (!ga && !((tg.past || tg.neg) && toks[end].e.w !== 'sio' && toks[end].e.w !== 'oo')) return null;
      var sub = parseJaClause(embedded, false, notes);
      if (!sub.verb) return null;
      if (!sub.subject && mainSubj) sub.subject = [item('selu')];
      var main = parseJaClause(toks.slice(k + 2), question, notes);
      main.object = generate(sub);
      if (mainSubj) { var ch = chunkJa(mainSubj, [], notes); if (ch.length) main.subject = ch[ch.length - 1].items; }
      return main;
    }

    // 間接疑問と間接命令（docs/proposals/009）
    //   何を食べたか聞いた → li pasu asuko mi pasu ito wata ka.（節 + ka。? は付けない）
    //   食べるように言った → li pasu juo mi sati ito apa.（言い換え: 私が食べるべきだと言った）
    var QUESTION_VERBS = { esiso: 1, asuko: 1, mo: 1, upo: 1, oo: 1, weko: 1, tituso: 1, esupo: 1, liluno: 1, poso: 1, poko: 1, lekalo: 1, kanao: 1, konato: 1, jejo: 1, okuso: 1 };
    // か のあとが「まだ分からない」「彼に聞く」「誰も知らない」だけか（docs/proposals/040）
    function indirectTail(toks, j) {
      var lv = toks[toks.length - 1], rest = toks.slice(j + 1, -1), pv = toks[j - 1];
      if (lv.k !== 'V' || !QUESTION_VERBS[lv.e.w] || rest.length > 3 || rest.some(function (t) { return t.k === 'V' || t.k === 'KA' || t.k === 'P' && t.p === 'を'; })) return false;
      return /^(V|ADJ|ANA|COP|HOW)$/.test(pv.k) || /どうか/.test(toks[j].s || '') || toks.slice(0, j).some(function (t) { return /^(WH|HOW|DONNA|QTY)$/.test(t.k); });
    }
    // 〜てはいけないと言った・〜てもいいと言った: 引用の中の禁止・許可（docs/proposals/049）。
    // 言う・頼む・命じる は「だれに」を中身の主語にし（splitIndirect）、思う・書く などは中身の文のまま（splitComplement）
    // 名詞のない数（答えは5だ・3つ買った）は、数だけで名詞の代わりにする（docs/proposals/050）
    function bareNumber(toks) {
      var out = [];
      toks.forEach(function (t, i) {
        var nx = toks[i + 1], pv = toks[i - 1];
        if (t.k === 'NUM' && (!t.nw || t.n !== undefined) && (!nx && pv && pv.k === 'P' || nx && (nx.k === 'COP' || nx.k === 'BECOME' || nx.k === 'MAKE' || nx.k === 'P' && (/^[はがをも]$/.test(nx.p) || /^(?:から|に|で)$/.test(nx.p) && toks.slice(i + 2, i + 5).some(function (x, k) { return x.k === 'V' && x.e && (/^(?:ano|talo|suposo|mululo|tipito)$/.test(x.e.w) || k === 0 && x.e.w === 'pekomo' && nx.p === 'に'); }))))) { out.push({ k: 'CAL', kind: 'num', items: t.nw || numberToLogi(t.n), s: t.s || unpackDecimal(t.n) }); return; }
        out.push(t);
        if (t.k !== 'NUMC' || !nx || nx.k !== 'V' || t.nw) return;
        var own = toks.slice(0, i).some(function (x, k) { var p = toks[k + 1]; return (x.k === 'N' || x.k === 'UNK') && p && p.k === 'P' && (p.p === 'を' || /^[はがも]$/.test(p.p) && !(x.e && x.e.name) && !(x.e && /^[a-z]/.test(x.e.w || '') && isAnimate([item(x.e.w)]))); });
        if (!own && !toks.slice(i + 1).some(function (x) { return x.k === 'P' && x.p === 'を'; }) && !toks.slice(0, i).some(function (x) { return INTRANS_NUM[nx.e && nx.e.w] && x.k === 'P' && /^[はがも]$/.test(x.p); })) out.push({ k: 'P', p: INTRANS_NUM[nx.e && nx.e.w] ? 'が' : 'を' });
      });
      return out;
    }
    var INTRANS_NUM = { alo: 1, oto: 1, komo: 1, iko: 1, nese: 1, taio: 1, popo: 1, lemeno: 1, poluno: 1 };
    function quotedModal(toks) {
      // 食べなくてもよかった → no nijo（kani pasu no は「できなかった」と同じ形になる）
      var z = toks.length, z3 = toks[z - 3], z1 = toks[z - 1];
      if (z > 2 && z3.k === 'V' && z3.tags && z3.tags.te && z3.tags.neg && toks[z - 2].k === 'P' && toks[z - 2].p === 'も' && z1.k === 'ADJ' && z1.e && z1.e.w === 'kute' && z1.tags && z1.tags.past && !z1.tags.neg && byW.nijo) return toks.slice(0, z - 3).concat([{ k: 'V', e: z3.e, s: z3.s, tags: { aux: 'nijo', neg: true, past: true } }]);
      for (var r = 0; r < toks.length - 2; r++) {   // 来てと言った・行かないでと頼んだ → 〜するように・〜しないように言った
        var rv = toks[r], rs = toks[r + 2];
        if (rv.k !== 'V' || !rv.tags || rv.tags.past || !(rv.tags.te || rv.tags.without) || toks[r + 1].k !== 'P' || toks[r + 1].p !== 'と' || rs.k !== 'V' || !COMMAND_VERBS[rs.e.w]) continue;
        return toks.slice(0, r).concat([{ k: 'V', e: rv.e, s: rv.s, tags: {} }, { k: 'NATO', modal: 'sati', neg: !!(rv.tags.without || rv.tags.neg) }], toks.slice(r + 2));
      }
      for (var i = 0; i < toks.length - 4; i++) {
        var v = toks[i], p = toks[i + 1], m = toks[i + 2], to = toks[i + 3], say = toks[i + 4];
        if (v.k !== 'V' || !v.tags || !v.tags.te || v.tags.past || p.k !== 'P' || to.k !== 'P' || to.p !== 'と' || say.k !== 'V') continue;
        var ban = p.p === 'は' && m.k === 'PROHIB' && !v.tags.neg, may = p.p === 'も' && m.k === 'ADJ' && m.e && m.e.w === 'kute' && !(m.tags && (m.tags.neg || m.tags.past));
        if (!ban && !may) continue;
        var modal = ban ? 'masi' : 'kani', neg = ban || !!v.tags.neg;
        return toks.slice(0, i).concat([{ k: 'V', e: v.e, s: v.s, tags: may && neg ? { aux: 'nijo', neg: true } : neg ? { modal: modal, neg: true } : { modal: modal } }],
          COMMAND_VERBS[say.e.w] ? [{ k: 'NATO', modal: may && neg ? 'nijo' : modal, neg: neg }] : [to], toks.slice(i + 4));
      }
      return toks;
    }

    function splitIndirect(toks, question, notes, howTo) {
      var k = -1;
      var kind = null;
      for (var j = 1; j < toks.length - 1; j++) {
        var nx = toks[j + 1];
        // 来るかどうかまだ分からない: か と動詞の間の副詞（docs/proposals/040）
        if (toks[j].k === 'KA' && nx.k !== 'V' && !(nx.k === 'P') && indirectTail(toks, j)) { k = j; kind = 'question'; break; }
        if (toks[j].k === 'KA' && nx.k === 'V' && QUESTION_VERBS[nx.e.w] && (nx.e.w !== 'oo' || true)) { k = j; kind = 'question'; break; }
        if (toks[j].k === 'KA' && nx.k === 'P' && (nx.p === 'は' || nx.p === 'を') && toks[j + 2] && toks[j + 2].k === 'V' && QUESTION_VERBS[toks[j + 2].e.w]) { k = j; kind = 'question'; break; }
        if ((toks[j].k === 'YOUNI' || toks[j].k === 'NATO') && nx.k === 'V' && COMMAND_VERBS[nx.e.w] && toks[j - 1].k === 'V') { k = j; kind = 'command'; break; }
      }
      if (k < 0) {
        // 彼が何を買ったかは秘密だ: 節 + ka を主語にする（docs/proposals/040）
        var kh = toks.findIndex(function (t, x) { return x > 1 && t.k === 'KA' && toks[x + 1] && toks[x + 1].k === 'P' && /^[はが]$/.test(toks[x + 1].p) && toks[x + 2] && (/^(V|ADJ|ANA)$/.test(toks[x - 1].k) || /どうか/.test(t.s || '') || toks.slice(0, x).some(function (z) { return /^(WH|HOW|DONNA|QTY)$/.test(z.k); })); });
        if (kh > 1 && !toks.slice(kh + 1).some(function (t) { return t.k === 'KA'; })) {
          var shT = toks.slice(0, kh);
          if (/^(N|PRON|QTY|NUM|NUMC|SPAN)$/.test(shT[shT.length - 1].k)) shT = shT.concat([{ k: 'COP', tags: {}, s: 'だ' }]);
          var shSub = parseJaClause(shT, false, notes);
          var shMain = shSub && shSub.verb && !shSub.fragment ? parseJaClause([{ k: 'PRON', e: byW.li, s: 'それ' }, { k: 'P', p: 'は', s: 'は' }].concat(toks.slice(kh + 2)), question, notes) : null;
          if (shMain && shMain.verb) { shMain.subject = generate(shSub).concat([item('ka')]); return shMain; }
        }
      }
      if (k < 1) return null;
      var embedded = toks.slice(0, k);
      var tail = toks.slice(k + 1);
      if (kind === 'question' && tail[0].k === 'P') tail = tail.slice(1);
      var verbE = tail[tail.length - 1].e;
      if (!verbE) return null;
      if (kind === 'question' && verbE.w === 'oo') {
        var lastTail = tail[tail.length - 1];
        tail = tail.slice(0, -1).concat([{ k: 'V', e: byW.asuko, tags: lastTail.tags }]);
        verbE = byW.asuko;
      }
      // 主語: 聞く・命じる などは最初の「は」が主節の主語。知る・覚える は「は」も中身の主語
      var mainSubj = null;
      var topicIsMain = howTo || !/^(mo|upo|weko|lekalo)$/.test(verbE.w);
      for (var s = 0; s < embedded.length; s++) {
        if (embedded[s].k === 'P' && (embedded[s].p === 'は' || embedded[s].p === 'が')) {
          var laterSubj = embedded.slice(s + 1).some(function (t) { return t.k === 'P' && (t.p === 'は' || t.p === 'が'); });
          // そういうことはやらないでと言った: 物は命じないので、中身の目的語（docs/proposals/049）
          var tpE = embedded[s - 1];
          if (kind === 'command' && embedded[s].p === 'は' && !embedded.some(function (t) { return t.k === 'P' && t.p === 'に'; }) && tpE && tpE.k === 'N' && tpE.e && /^[a-z]/.test(tpE.e.w) && !isAnimate([item(tpE.e.w)]) && !timeNounKind([item(tpE.e.w)]) && !embedded.some(function (t) { return t.k === 'P' && t.p === 'を'; })) { embedded = embedded.slice(); embedded[s] = { k: 'P', p: 'を' }; break; }
          if ((embedded[s].p === 'は' && topicIsMain) || laterSubj) { mainSubj = embedded.slice(0, s + 1); embedded = embedded.slice(s + 1); }
          break;
        }
      }
      var recipient = null;
      if (embedded.length > 2 && (embedded[0].k === 'N' || embedded[0].k === 'PRON') && embedded[1].k === 'P' && embedded[1].p === 'に' && (kind !== 'command' || embedded[0].k === 'PRON' || !embedded[0].e || /^[A-Z]/.test(embedded[0].e.w) || isAnimate([item(embedded[0].e.w)]))) {
        recipient = embedded[0];
        embedded = embedded.slice(2);
        if (kind === 'command') embedded = [recipient, { k: 'P', p: 'は' }].concat(embedded);
      }
      if (kind === 'question') {
        if (embedded.length && embedded[embedded.length - 1].k === 'P' && embedded[embedded.length - 1].p === 'の') embedded = embedded.slice(0, -1);
      } else {
        var pv = embedded[embedded.length - 1];
        var negated = toks[k].modal ? toks[k].neg : toks[k].k === 'NATO' || (pv.tags && pv.tags.neg);
        embedded = embedded.slice(0, -1).concat([{ k: 'V', e: pv.e, tags: toks[k].modal === 'nijo' ? { aux: 'nijo', neg: true } : { modal: toks[k].modal || 'sati', neg: !!negated } }]);
      }
      // 歩くか、自転車で行くか決める: 選ぶものを o でつなぐ（docs/proposals/042）
      var altIrs = [];
      if (kind === 'question') for (var ka1; (ka1 = embedded.findIndex(function (t, x) { return x > 0 && t.k === 'KA' && embedded[x - 1].k === 'V' && x < embedded.length - 1; })) > 0;) {
        altIrs.push(parseJaClause(embedded.slice(0, ka1), false, notes)); embedded = embedded.slice(ka1 + 1); while (embedded[0].k === 'COMMA') embedded = embedded.slice(1);
      }
      if (kind === 'question') {   // これが何か・今日が何曜日か → pio を入れる（docs/proposals/063）
        var z0 = embedded[embedded.length - 1];
        if (z0 && /^(N|WH|QTY|PRON|NUM|NUMC|CAL|CTR)$/.test(z0.k) && embedded.some(function (t) { return t.k === 'P' && /^[はが]$/.test(t.p); }) && embedded.some(function (t) { return /^(WH|DONNA|QTY|HOW)$/.test(t.k) || t.k === 'CAL' && /^何/.test(t.s); }) && !embedded.some(function (t) { return t.k === 'V'; })) embedded = embedded.concat([{ k: 'COP', tags: {}, s: 'だ' }]);
      }
      var sub = parseJaClause(embedded, false, notes);
      if (sub.impersonal && !sub.subject) sub.subject = [item('li')];
      if (kind === 'question' && !sub.subject && sub.verb && !sub.imperative && !embedded.some(function (t) { return t.k === 'WH' || t.k === 'HOW'; }) && !/ (wata|wela|aua|kua|wenu|waia) /.test(' ' + generate(sub).map(function (x) { return x.w; }).join(' ') + ' ')) notes.push('中身の主語が文にないため、省いています。');
      var main = parseJaClause(tail, question, notes);
      var wantV = main.verb === 'wonuto' && kind === 'question' && main.object && main.object[0] && main.object[0].gerund ? [main.object[0]] : [];   // 〜か知りたい → wonuto mona …（docs/proposals/038）
      var altIt = []; altIrs.forEach(function (x) { altIt = altIt.concat(generate(x), [item('o')]); });
      main.object = wantV.concat(altIt, generate(sub), kind === 'question' ? [item('ka')] : []);
      if (kind === 'question') {
        if (recipient && !main.pps.length) main.pps.push([item('tote'), item(recipient.e ? recipient.e.w : 'mi')]);
        if (verbE.w === 'upo' && main.aspect === 'prog') main.aspect = null;
      }
      if (mainSubj) {
        var ch = chunkJa(mainSubj, [], notes);
        if (ch.length) main.subject = ch[0].items;
      }
      if (!main.subject && /^(mo|upo|weko|poko|lekalo)$/.test(verbE.w)) main.subject = [item(question ? 'tu' : 'mi')];
      if (kind === 'command' && !recipient) notes.push('命じられた相手が文にないため、中身の主語を省いています。');
      return main;
    }

    // 壁を白く塗った・髪を短く切った・部屋をきれいに保つ → 目的語のあとに形容詞（英語の paint the wall white と同じ形。docs/proposals/063）
    var OBJ_COMP63 = { penuko: /^(?:赤|青|白|黒|黄色|茶色|緑|灰色|ピンク|紫|明る|暗)/, tupo: /^(?:赤|青|白|黒|黄色|茶色|緑|灰色|ピンク|紫|明る)/, kato: /^(?:短|小さ|薄|細か|細|丸|長)/, menupo: /^(?:きれい|綺麗|清潔|静か|安全|暖か|温か|涼し|冷た|新鮮|秘密|健康)/ };
    function parseJaClause(tokens, question, notes) {
      for (var ox = tokens.length - 1; ox > 0; ox--) {
        var ov = tokens[ox], oa = tokens[ox - 1], ok = ov && ov.k === 'V' && ov.e && OBJ_COMP63[ov.e.w], os = oa && (oa.s || oa.text || '');
        var two = ok && oa.k === 'P' && oa.p === 'に' && tokens[ox - 2], oe = null;
        if (ok && /^(?:ADV|UNK)$/.test(oa.k) && own(CHG_STEM, os) && ok.test(os)) oe = CHG_STEM[os];
        else if (two && two.e && (two.k === 'ANA' || two.e.pos === 'adj') && ok.test(two.s || two.text || (two.e.ja || [''])[0])) oe = two.e;
        if (!oe) continue;
        oa.oc = oe.w; if (oe === (two || {}).e) two.oc = oe.w;
        var orel = tokens[ox + 1] && /^(?:N|PRON|DET|ADJ|ANA)$/.test(tokens[ox + 1].k);   // 青く塗った壁: 関係節の動詞のうしろに置く
        var oir = parseJaClause0(tokens.slice(0, ox - (oe === (two || {}).e ? 2 : 1)).concat(tokens.slice(ox)), question, notes);
        if (oir && orel) {
          [oir.subject, oir.object, oir.complement].concat(oir.pps || []).some(function (arr) {
            var vi = arr ? arr.findIndex(function (x) { return x.w === ov.e.w; }) : -1, ti = vi < 0 ? -1 : arr.findIndex(function (x, xi) { return xi > vi && x.w === 'ta'; });
            var on = tokens[ox - 2] && tokens[ox - 2].p === 'を' && tokens[ox - 3] && tokens[ox - 3].e, oi = on ? arr.findIndex(function (x, xi) { return xi > vi && x.w === on.w; }) : -1;
            if (vi >= 0 && oi > 0) ti = oi + 1;
            if (ti < 0) { ti = vi < 0 ? -1 : vi + 1; }
            if (ti < 0) return false;
            arr.splice(ti, 0, item(oe.w)); return true;
          });
        } else if (oir && oir.object) oir.object = oir.object.concat([item(oe.w)]);
        else if (oir) oir.object = [item(oe.w)];
        return oir;
      }
      return parseJaClause0(tokens, question, notes);
    }
    function parseJaClause0(tokens, question, notes) {
      // どのくらい遠いですか → pio aua jale（docs/proposals/043）
      for (var qa = 0; qa < tokens.length - 1; qa++) if (tokens[qa].k === 'QTY' && tokens[qa].s === '〔量〕' && /^(ADJ|ANA)$/.test(tokens[qa + 1].k) && !(tokens[qa + 1].e && tokens[qa + 1].e.w === 'nese') && tokens[qa + 1].e && !/ /.test(tokens[qa + 1].e.w) && !isNpStart(tokens[qa + 2])) {
        tokens = tokens.slice(0, qa).concat([Object.assign({}, tokens[qa + 1], { e: Object.assign({}, tokens[qa + 1].e, { w: 'aua ' + tokens[qa + 1].e.w }) })], tokens.slice(qa + 2));
      }
      var lz = tokens[tokens.length - 1];
      if (lz && (lz.k === 'SEEM' || lz.k === 'HEAR')) {
        var rz = tokens.slice(0, -1), pz = rz[rz.length - 1];
        if (lz.k === 'SEEM' && pz && pz.k === 'COP' && !pz.tags.past && !pz.tags.neg) { rz.pop(); pz = rz[rz.length - 1]; }
        var ztg = lz.past ? { past: true } : {};
        if (!pz || !(isPredLike(pz) || pz.k === 'N' || pz.k === 'UNK' || pz.k === 'PRON' || pz.k === 'WH' || (pz.k === 'ADJ' && pz.attr))) return parseJaClause(rz.concat([{ k: 'UNK', text: lz.s || 'ようだ' }]), question, notes);
        var zt = pz.tags || {}, plainZ = Object.keys(zt).every(function (k) { return k === 'prog'; });
        if (lz.k === 'SEEM' && plainZ && !pz.gerundOf) {
          if (pz.k === 'V') return parseJaClause(rz.slice(0, -1).concat([{ k: 'V', e: pz.e, s: pz.s, tags: Object.assign({ aux: 'simo' }, ztg) }]), question, notes);
          if (pz.k === 'ADJ' || pz.k === 'ANA') return parseJaClause(rz.slice(0, -1).concat([{ k: 'CHG', e: pz.e, verb: 'simo', tags: ztg }]), question, notes);
          if (pz.k === 'N' || pz.k === 'UNK' || pz.k === 'PRON' || pz.k === 'WH') return parseJaClause(rz.concat([{ k: 'BECOME', verb: 'simo', tags: ztg }]), question, notes);
        }
        if (lz.k === 'HEAR' && !isPredLike(pz)) return parseJaClause(rz.concat([{ k: 'UNK', text: lz.s || 'そうだ' }]), question, notes);
        var zs = parseJaClause(rz, false, notes);
        if (zs.impersonal && !zs.subject) zs.subject = [item('li')];
        return { subject: [item(lz.k === 'SEEM' ? 'li' : 'lisu')], advs: [], tense: lz.past ? 'past' : null, aspect: null, neg: false, question: question, verb: lz.k === 'SEEM' ? 'simo' : 'juo', object: generate(zs), pps: [], notes: notes };
      }
      var advs = [];
      var tense = null, aspect = null, neg = false;
      var howTo = tokens.some(function (t) { return t.k === 'HOWTO'; });
      var toks = tokens.filter(function (t) { return t.k !== 'COMMA' && t.k !== 'HOWTO'; });
      // 「英語の勉強をする」→ 英語を勉強する（docs/proposals/032）
      for (var gi = 0; gi < toks.length - 2; gi++) {
        if (toks[gi].k === 'N' && toks[gi].e.gerundV && toks[gi + 1].k === 'P' && toks[gi + 1].p === 'を' && toks[gi + 2].k === 'V' && toks[gi + 2].e.w === 'topo') {
          if (gi > 1 && toks[gi - 1].k === 'P' && toks[gi - 1].p === 'の' && TRANS_W[toks[gi].e.gerundV]) toks[gi - 1] = { k: 'P', p: 'を' };
          toks.splice(gi, 3, Object.assign({}, toks[gi + 2], { e: byW[toks[gi].e.gerundV] }));
        }
      }
      // 「トムという男」→ Tomu mata、「〜という手紙」→ TOIU（docs/proposals/031）
      for (var ti = 1; ti < toks.length - 2; ti++) {
        if (toks[ti].k === 'P' && toks[ti].p === 'と' && toks[ti + 1].k === 'V' && toks[ti + 1].e.w === 'juo' && /^(いう|言う)$/.test(toks[ti + 1].s || '')) {
          var tn = toks[ti + 2], tb = toks[ti - 1];
          if (tn.k === 'KOTO' && isPredLike(tb)) toks.splice(ti, 2);
          else if (isNpStart(tn) && (tb.k === 'N' || tb.k === 'UNK' || tb.k === 'PRON')) toks.splice(ti, 2, { k: 'P', p: 'の' });
          else if (isNpStart(tn) && isPredLike(tb)) toks.splice(ti, 2, { k: 'TOIU' });
        }
      }
      // あまり〜ない（docs/proposals/024）: 述語が形容詞なら peli、動詞なら meni を、副詞の位置に置く。否定のないあまりは訳さない
      var degNeg = toks.some(function (t) { return t.k === 'DEGNEG'; });
      if (degNeg) toks = toks.filter(function (t) { return t.k !== 'DEGNEG'; });
      // 一度も・決して・二度と + ない は nepi（二度と は nepi aki）。ない は nepi に含める（docs/proposals/027）
      var never = toks.filter(function (t) { return t.k === 'NEVER'; })[0];
      if (never) toks = toks.filter(function (t) { return t.k !== 'NEVER'; });
      // 〜わけではない・〜とは限らない（docs/proposals/025）: 前の節を否定する。「わけ」は訳さない
      var wakeNeg = null;
      if (toks.length && toks[toks.length - 1].k === 'WAKENEG') wakeNeg = toks.pop();
      // 誰も・何も（全否定）: 誰でも・何でも + が／を。述語は否定にする
      var negPron = toks.some(function (t) { return t.k === 'NEGPRON'; });
      if (negPron) {
        var rebuilt = [];
        toks.forEach(function (t) {
          if (t.k !== 'NEGPRON') { rebuilt.push(t); return; }
          var asObj = t.particle === 'を';
          rebuilt.push({ k: 'PRON', e: t.e }, { k: 'P', p: asObj ? 'を' : 'が' });
        });
        toks = rebuilt;
      }
      var comp = splitComplement(toks, question, notes) || splitIndirect(toks, question, notes, howTo) || splitFact(toks, question, notes);
      // 二度と来るなと言った・決して忘れないと約束した: nepi は中身の no の所に入れる（docs/proposals/063）
      if (comp && never && !(comp.advs || []).some(function (a) { return a.w === 'nepi'; })) {
        var nvAt = (comp.object || []).findIndex(function (x) { return x.w === 'no'; }), nvIt = [item('nepi')].concat(never.again ? [item('aki')] : []);
        if (nvAt >= 0 && !(comp.object || []).some(function (x) { return x.w === 'nepi'; })) comp.object = comp.object.slice(0, nvAt).concat(nvIt, comp.object.slice(nvAt + 1));
        else if (comp.neg) { comp.neg = false; comp.advs = nvIt.concat(comp.advs || []); }
      }
      if (comp) return comp;
      var pred = null;
      var last = toks[toks.length - 1];
      // 〜かもしれない・〜に違いない・〜はずだ（docs/proposals/030）
      if (last && last.k === 'MOD') {
        advs.unshift(item(last.w)); if (last.neg) neg = true;
        toks.pop(); last = toks[toks.length - 1];
        if (last && (last.k === 'N' || last.k === 'PRON' || last.k === 'UNK')) { last = { k: 'COP', tags: {} }; toks.push(last); }
      }
      // 「これは骨。」: 名詞で終わる文は だ を補う
      if (last && (last.k === 'N' || last.k === 'PRON' || (last.k === 'UNK' && /[一-鿿ァ-ヶー]$/.test(last.text) && !/^[らよねなか]/.test(last.text))) && toks.some(function (t) { return t.k === 'P' && t.p === 'は'; }) && toks[toks.length - 2].k !== 'KOTO') { last = { k: 'COP', tags: {} }; toks.push(last); }
      if (last && last.k === 'FUT') { tense = 'future'; toks.pop(); last = toks[toks.length - 1]; }
      var copTags = null;
      var explFlag = false;
      if (last && last.k === 'COP') { copTags = last.tags; explFlag = !!last.expl; toks.pop(); last = toks[toks.length - 1]; }
      if (copTags && last && ((last.k === 'P' && last.p === 'の') || explFlag)) {
        // 「食べないのです」の「の」は説明の「の」。述語は直前の語。
        if (!explFlag) { toks.pop(); last = toks[toks.length - 1]; }
        if (last && (last.k === 'V' || last.k === 'ADJ')) {
          if (copTags.past && last.k === 'V') last = { k: 'V', e: last.e, tags: Object.assign({}, last.tags, { past: true }) };
          if (last.k === 'V') toks.push(last);
          copTags = null;
        }
      }
      // 変化（docs/proposals/015）: 〜になる・〜くなる は pekomo + 補語、〜にする・〜くする は koso + 目的語 + 補語
      var changePred = null;
      if (last && !copTags && CHANGE_KINDS[last.k]) {
        changePred = { make: last.k === 'MAKE' || last.k === 'CHGMAKE', adj: (last.k === 'CHG' || last.k === 'CHGMAKE') ? last.e : null, verb: last.verb, tags: last.tags };
        if (last.tags.modal) advs.unshift(item(last.tags.modal));
        if (last.tags.too) advs.push(item('tui'));
        if (last.tags.past) tense = 'past';
        if (last.tags.neg) neg = true;
        toks.pop();
        if (!changePred.adj) {
          var ct = toks[toks.length - 1];
          if (ct && ct.k === 'ANA') toks[toks.length - 1] = { k: 'N', e: ct.e };
        }
        last = null;
      }
      if (last && last.k === 'V' && !copTags) {
        pred = { kind: 'verb', e: last.e, imp: !!last.tags.imp, polite: !!last.tags.polite, hort: !!last.tags.hort, ambig: last.tags.ambig };
        if (last.tags.past) tense = 'past';
        if (last.tags.neg) neg = true;
        if (last.tags.prog && !STATE_W[last.e.w]) aspect = 'prog';
        if (last.tags.perf || aspect === 'prog' && neg && tokens.some(function (x) { return x.k === 'ADV' && x.e.w === 'jeti'; })) aspect = 'perf';   // まだ〜ていない → jeti pinu no
        if (last.tags.modal) advs.unshift(item(last.tags.modal));
        // 〜すぎる（tui）・〜たい／〜始める／〜終わる／〜続ける（wonuto／sutato／pino／konupo + 動名詞）（docs/proposals/018）
        if (last.tags.too) advs.push(item('tui'));
        if (last.tags.aux) { pred.gerundOf = last.e; pred.e = byW[last.tags.aux]; pred.innerNeg = last.tags.innerNeg; }
        pred.benefit = last.tags.benefit;
        // 手伝ってくれない？・手伝ってくれますか → tu kani …（docs/proposals/004・039）
        if (question && last.tags.via === 'kure' && !last.tags.past && !last.tags.modal && !last.tags.aux && !last.tags.cond && !toks.some(function (t) { return t.k === 'P' && /^[がは]$/.test(t.p) || t.k === 'Q' || t.wh || t.e && t.e.w === 'waia'; })) {
          neg = false; advs.unshift(item('kani')); pred.askYou = true;
          last.tags = Object.assign({}, last.tags, { neg: false });
        }
        pred.recv = last.tags.recv;
        // 〜たことがある（pinu。ない は nepi、疑問は epepi）・〜たばかり（onuli + 過去）（docs/proposals/020）
        if (last.tags.exp) {
          aspect = 'perf';
          if (last.tags.expNeg) advs.push(item('nepi'));
          else if (question) advs.push(item('epepi'));
        }
        if (last.tags.just) { advs.push(item('onuli')); tense = 'past'; }
        if (last.tags.soon) advs.push(item('suni'));
        if (last.tags.advw) advs.push(item(last.tags.advw));
        pred.gaObj = last.tags.gaObj;
        pred.wantOther = last.tags.wantOther;
        pred.pass = last.tags.pass;
        pred.passMaybe = last.tags.passMaybe;
        pred.agent = last.tags.agent;
        pred.abil = last.tags.abil;
        pred.caus = last.tags.caus;
        pred.causPass = last.tags.causPass;
        pred.wrap = last.tags.wrap;
        toks.pop();
      } else if (last && (last.k === 'ADJ' || last.k === 'ANA') && !last.attr) {
        pred = { kind: 'adj', e: last.e, gerundOf: last.gerundOf };
        var tg = last.tags || {};
        if (tg.too) advs.push(item('tui'));
        if (tg.past || (copTags && copTags.past)) tense = 'past';
        if (tg.neg || (copTags && copTags.neg)) neg = true;
        toks.pop();
      } else if (copTags) {
        pred = { kind: 'cop' };
        if (copTags.past) tense = 'past';
        if (copTags.neg) neg = true;
      }
      if (degNeg) {
        if (neg && pred && (pred.kind === 'adj' || pred.kind === 'verb')) advs.push(item(pred.kind === 'adj' ? 'peli' : 'meni'));
        else notes.push('否定のない「あまり」は訳しません。');
      }
      if (never) {
        var hasNepi = advs.some(function (a) { return a.w === 'nepi'; });
        if (neg || hasNepi) {
          neg = false;
          if (!hasNepi) advs.push(item('nepi'));
          if (never.again && byW.aki) advs.push(item('aki'));
        } else notes.push('否定のない「一度も・決して・二度と」は訳しません。');
      }
      if (negPron && pred && (pred.kind === 'verb' || pred.kind === 'adj')) neg = true;
      // 必ずしも〜ない: 「ない」は必ずしもの否定に含める（li no suli komo）
      if (toks.some(function (t) { return t.k === 'ADV' && t.partial; }) && neg && !wakeNeg) neg = false;
      if (wakeNeg) {
        if (wakeNeg.past && !tense) tense = 'past';
        var pIdx = -1;
        toks.forEach(function (t, ix) {
          var w = t.e && t.e.w;
          if (pIdx < 0 && w && PARTIAL_W[w] && (t.k === 'N' || t.k === 'PRON' || t.k === 'ADJ' || t.k === 'ADV')) pIdx = ix;
        });
        if (pIdx >= 0) toks[pIdx] = Object.assign({}, toks[pIdx], { negFirst: true });
        else neg = true;
      }
      var chunks = chunkJa(toks, advs, notes);
      var subjectChunk = null;
      var rest = [];
      // 「昨日は」「夏は」は、ほかに主語があるか、述語が動詞・形容詞なら、主語ではなく時を表す語（今日は彼も来た・昨日は寒かった）
      var topicTime = false;
      chunks.forEach(function (c) {
        if (c.particle !== 'は') return;
        var tk = c.timeKind || !c.items.some(function (x) { return x.w === 'ta'; }) && (timeNounKind(c.items) || (c.items.length === 1 && WEEKDAYS[c.items[0].w] ? 'weekday' : null));   // 昨日買った靴は、時の語ではない
        if (!tk) return;
        var other = chunks.some(function (d) { return d !== c && /^[はがも]$/.test(d.particle || '') && !timeNounKind(d.items) && !d.timeKind; });
        if (other || (pred && (pred.kind === 'verb' || pred.kind === 'adj' && tk !== 'weekday')) || changePred) { c.particle = null; c.timeKind = tk; topicTime = !other; }
      });
      chunks.forEach(function (c) {
        if (!subjectChunk && (c.particle === 'は' || c.particle === 'が' || c.particle === 'も')) {
          subjectChunk = c;
          if (c.particle === 'も') advs.push(item('olusi'));
        } else rest.push(c);
      });
      var ir = { subject: subjectChunk ? subjectChunk.items : null, advs: advs, tense: tense, aspect: aspect,
        neg: neg, question: question, object: null, pps: [], notes: notes, subjGa: !!subjectChunk && subjectChunk.particle === 'が' };
      var bare = rest.filter(function (c) { return !c.particle; });
      var withP = rest.filter(function (c) { return c.particle; });

      if (changePred) {
        var cp = changePred;
        var chgComp;
        var yoriC = withP.filter(function (c) { return c.particle === 'より'; })[0];
        if (cp.adj) {
          // もっと・一番 は形容詞の前に置く（pekomo moli kole）。ますます（initi）・だんだん（kulapi）は副詞のまま
          var degIdx = -1;
          ir.advs.forEach(function (a, k2) { if (a.w === 'moli' || a.w === 'mosi') degIdx = k2; });
          var deg = degIdx >= 0 ? ir.advs.splice(degIdx, 1)[0] : null;
          chgComp = yoriC ? [item('moli'), item(cp.adj.w), item('tanute')].concat(yoriC.items) : (deg ? [deg, item(cp.adj.w)] : [item(cp.adj.w)]);
        } else {
          var cc = bare.length ? bare[bare.length - 1] : null;
          if (cc && !cc.timeKind && !cc.counter) { chgComp = cc.items; bare = bare.filter(function (c) { return c !== cc; }); }
          else {
            chgComp = [];
            notes.push('「〜になる」「〜にする」の前に名詞が見つからないため、補語を省いています。');
          }
        }
        var objC = cp.make ? withP.filter(function (c) { return c.particle === 'を'; })[0] : null;
        if (cp.make) {
          ir.verb = 'koso';
          if (objC) ir.object = objC.items.concat(chgComp);
          else if (cp.adj && (cp.tags.imp || cp.tags.te || (question && cp.tags.modal === 'kani'))) { ir.verb = 'pio'; ir.complement = chgComp; }   // 静かにして → pio kue!
          else if (!cp.adj && chgComp.length && byW.tuso) {
            // 「コーヒーにする」は、変えるのではなく選ぶ意味（tuso）で読む
            ir.verb = 'tuso';
            ir.object = chgComp;
            notes.push('目的語のない「〜にする」は「選ぶ」の意味と読んで、tuso で訳しています。');
          } else {
            ir.object = chgComp;
            notes.push('「〜にする」「〜くする」は、目的語（〜を）がないため、補語だけを置いています。');
          }
        } else {
          ir.verb = 'pekomo';
          ir.complement = chgComp;
          if (!ir.subject) ir.impersonal = true;
        }
        withP.filter(function (c) { return c !== objC && c !== yoriC; }).forEach(function (c) {
          if (prepItems(c)) ir.pps.push(prepItems(c));
          else notes.push('助詞「' + c.particle + '」は未対応です。');
        });
        if (cp.verb && !cp.make) ir.verb = cp.verb;   // 〜ようだ・〜そうだ → simo（docs/proposals/032）
        if (cp.tags.aux) {
          // 医者になりたい → wonuto pekomona toka
          ir.object = [item(ir.verb + 'na', { gerund: ir.verb })].concat(ir.complement || [], ir.object || []);
          if (cp.tags.wantOther) {
            var wIx = ir.pps.findIndex(function (pp) { return pp[0] && pp[0].w === 'tote'; });
            var wWho = wIx >= 0 ? ir.pps.splice(wIx, 1)[0].slice(1) : [];
            if (!wWho.length && ir.subject && subjectChunk && subjectChunk.particle === 'が') { wWho = ir.subject; ir.subject = null; }
            if (wWho.length) ir.object = wWho.concat([item('tote')], ir.object);
          }
          ir.verb = cp.tags.aux; ir.complement = null; ir.impersonal = false;
        }
        if (cp.tags.benefit === 'give' && question && !ir.subject) { ir.subject = [item('tu')]; ir.advs.unshift(item('kani')); }
        // 私は行こう・私が払おう: 一人称の意志なので、命令ではなく putu（docs/proposals/062）
        var willC = cp.tags.hort && !question && ir.subject && ir.subject.length === 1 && ir.subject[0].w === 'mi';
        if (willC) { ir.tense = 'future'; ir.impersonal = false; }
        else if (cp.tags.imp || cp.tags.hort) { ir.imperative = true; ir.impersonal = false; }
        if (cp.tags.polite) ir.polite = true;
        if (cp.tags.hort && !ir.subject) ir.subject = [item('misu')];
        var bareLeftC = [];
        bare.forEach(function (c) {
          if (c.timeKind) ir.pps.push(prepItems(c));
          else bareLeftC.push(c);
        });
        leftover(ir, bareLeftC, notes);
        return ir;
      }

      if (pred && pred.kind === 'verb') {
        // いらっしゃる・参る（docs/proposals/010）: へ・に があれば行く、から があれば来る、なければ既定
        if (pred.ambig) {
          var hasTo = withP.some(function (c) { return c.particle === 'へ' || c.particle === 'に'; });
          var hasFrom = withP.some(function (c) { return c.particle === 'から'; });
          pred.e = byW[hasTo ? 'iko' : hasFrom ? 'komo' : pred.ambig];
        }
        ir.verb = pred.e.w;
        // 「車が欲しい」「山が見える」の が は目的語
        // 「文句が言いたい」「ピアノが弾ける」の が も同じ
        if (subjectChunk && subjectChunk.particle === 'が' && !isAnimate(subjectChunk.items) && !subjectChunk.items[subjectChunk.items.length - 1].unknown &&
          ((pred.gerundOf && pred.e.w === 'wonuto' && !pred.wantOther) || (last.tags && last.tags.modal === 'kani' && !pred.passMaybe && TRANS_W[pred.e.w]) ||
            (GA_OBJ_W[pred.e.w] && !(last.tags && last.tags.pass) && !isAnimate(subjectChunk.items)))) pred.gaObj = true;   // 英語が分かる・お金が要る・それが気に入った
        if (pred.gaObj && subjectChunk && subjectChunk.particle === 'が' && !withP.some(function (c) { return c.particle === 'を' || c.particle === 'が'; })) {
          ir.object = subjectChunk.items;
          ir.subject = null;
        }
        if (subjectChunk && ir.subject === subjectChunk.items && subjectChunk.particle !== 'が' && (TRANS_W[pred.e.w] || TOPIC_OBJ[pred.e.w] && !ORG_W[subjectChunk.items[subjectChunk.items.length - 1].w]) && !INTR_JA.test(last.s || '') && !pred.pass && !pred.passMaybe && !pred.gerundOf && !pred.benefit &&
          !subjectChunk.items[subjectChunk.items.length - 1].unknown && !isAnimate(subjectChunk.items) && !withP.some(function (c) { return c.particle === 'を' || c.particle === 'が'; }) &&
          !(last.tags && (last.tags.prog && !/^(oto|loto|kako|juso|mo|upo)$/.test(pred.e.w) || last.tags.pass))) {
          ir.object = subjectChunk.items;
          ir.subject = null;
        }
        // 私の二倍食べる → ito to taima seme tote mi（docs/proposals/040）
        [withP, bare].forEach(function (list) {
          var mk = list.findIndex(function (c) { return c.mult; });
          if (mk < 0) return;
          var mcV = list.splice(mk, 1)[0];
          ir.pps.push(words(numberToLogi(mcV.mult)).concat([item('taima'), item('seme'), item('tote')], mcV.items));
        });
        // 受け身 → 能動文（docs/proposals/030。文法書 §7: 受動態は使わない）。した人（に・によって・から）を主語に、なければ somena
        if (pred.pass || pred.passMaybe) {
          var byC = withP.filter(function (c) { return c.particle === 'によって'; })[0] ||
            withP.filter(function (c) { return (c.particle === 'に' || c.particle === 'から') && !c.timeKind && isAnimate(headBeforeTa(c.items)); })[0];
          // 「寺は1900年に建てられた」: 物が主語の、過去の「〜られた」は受け身
          var thing = pred.passMaybe && tense === 'past' && ir.subject && !isAnimate(ir.subject) && !withP.some(function (c) { return c.particle === 'を' || c.particle === 'が'; });
          // 彼は助けられた・褒められた: 人を目的語にする動詞の、過去の「〜られた」も受け身（docs/proposals/045）
          if (pred.passMaybe && tense === 'past' && !ir.neg && (!ir.subject || isAnimate(ir.subject)) && /^(elupo|peleso|katuso|paino|nuluko|pumamo|koluso|onamo|upujo|sapo|inaso|tasumo)$/.test(pred.e.w) && !withP.some(function (c) { return c.particle === 'を' || c.particle === 'が'; })) thing = true;
          // 彼女に話しかけられなかった: できなかった、と読む（docs/proposals/045）
          if (pred.passMaybe && ir.neg && !pred.pass && byC && byC.particle === 'に' && /^(toko|anuso)$/.test(pred.e.w) && !thing) byC = null;
          if (byC || pred.pass || thing) {
            withP = withP.filter(function (c) { return c !== byC; });
            withP.forEach(function (c) { if (c.particle === 'に' && !c.timeKind && !timeNounKind(c.items)) c.particle = 'によって'; });
            if (pred.passMaybe) ir.advs = ir.advs.filter(function (a) { return a.w !== 'kani'; });
            var woC = withP.filter(function (c) { return c.particle === 'を'; })[0];
            var affectedP = ir.subject;
            if (woC) {
              // 私は財布を盗まれた → 私の財布を（持ち主）。を の語に持ち主がもうあれば、そのまま
              withP = withP.filter(function (c) { return c !== woC; });
              ir.object = (affectedP && isAnimate(affectedP) ? affectedP : []).concat(woC.items);
            } else ir.object = affectedP;
            ir.subject = byC ? byC.items : [item('somena')];
            ir.passRead = true;
            // 褒められたい → wonuto + する人 + tote + 動名詞 + 本人
            if (pred.gerundOf && pred.e.w === 'wonuto') {
              var selfP = affectedP && affectedP.length === 1 && /^(mi|tu|misu|tusu|li|lisu)$/.test(affectedP[0].w) ? affectedP : [item(affectedP ? 'li' : 'mi')];
              ir.object = ir.subject.concat([item('tote'), item(pred.gerundOf.w + 'na', { gerund: pred.gerundOf.w })], woC ? selfP.concat(woC.items) : selfP);
              ir.subject = affectedP || null;
              pred.gerundOf = null;
            }
          }
        }
        if (pred.hort && !question && subjectChunk && subjectChunk.items && subjectChunk.items.length === 1 && subjectChunk.items[0].w === 'mi') ir.tense = 'future';
        else if (pred.imp || pred.hort) ir.imperative = true;
        if (pred.polite) ir.polite = true;
        if (pred.hort && !ir.subject) ir.subject = [item('misu')];
        // 食べましょうか（申し出）: mi sati … ka?（docs/proposals/004）。命令の ! にはしない
        if (pred.hort && question) {
          ir.imperative = false;
          if (!subjectChunk) ir.subject = [item('mi')];
          ir.advs.unshift(item('sati'));
        }
        // 授受（docs/proposals/019）: 〜てあげる・〜てくれる は、に の人を pote で受け手にする。〜てもらう は、に・から の人を主語に、元の主語を受け手にする
        var recipientObj = null;
        if (pred.askYou && !ir.subject) ir.subject = [item('tu')];
        if (pred.benefit === 'recv') ir.benefitTo = subjectChunk ? subjectChunk.items : [];
        else if (pred.benefit === 'give' && last.tags.via === 'kure' && subjectChunk && subjectChunk.particle === 'が') ir.benefitTo = [];
        if (pred.benefit === 'give') {
          var giveTo = withP.filter(function (c) { return c.particle === 'に' && !c.timeKind && !(MOTION_W[pred.e.w] && !isAnimate(c.items)); })[0];
          if (giveTo) {
            withP = withP.filter(function (c) { return c !== giveTo; });
            ir.pps.push([item('pote')].concat(giveTo.items));
          }
        } else if (pred.benefit === 'recv') {
          var giver = withP.filter(function (c) { return (c.particle === 'に' || c.particle === 'から') && !c.timeKind; })[0];
          if (giver) withP = withP.filter(function (c) { return c !== giver; });
          var recv = subjectChunk ? subjectChunk.items : [item('mi')];
          ir.subject = giver ? giver.items : null;
          if (BENEFIT_OBJECT[pred.e.w] && !withP.some(function (c) { return c.particle === 'を'; })) recipientObj = recv;
          else ir.pps.push([item('pote')].concat(recv));
        }
        // 〜をもらう の「に」も与えた人（から と同じ）
        if (pred.recv) {
          var srcNi = withP.filter(function (c) { return c.particle === 'に' && !c.timeKind; })[0];
          if (srcNi && !withP.some(function (c) { return c.particle === 'から'; })) {
            withP = withP.filter(function (c) { return c !== srcNi; });
            ir.pps.push([item('pulomute')].concat(srcNi.items));
          }
        }
        if ((pred.gerundOf ? NI_OBJ[pred.gerundOf.w] && !pred.wantOther : NI_OBJ[pred.e.w]) && !withP.some(function (c) { return c.particle === 'を'; })) {
          var niO = withP.filter(function (c) { return c.particle === 'に' && !c.timeKind && !timeNounKind(c.items) && !c.counter && !(c.items.length === 1 && WEEKDAYS[c.items[0].w]); }).pop();
          if (niO) niO.particle = 'を';
        }
        var isExist = pred.e.w === 'alo' || pred.e.w === 'lipo' || (pred.gerundOf && (pred.gerundOf.w === 'alo' || pred.gerundOf.w === 'lipo'));
        var purposePps = [];
        // 動詞文の「より」（docs/proposals/014）: 私より上手に歌う → moli poni tanute mi
        var yoriV = withP.filter(function (c) { return c.particle === 'より'; })[0];
        if (yoriV) {
          var advIdx = -1;
          ir.advs.forEach(function (a, k2) { if (!NON_DEGREE_ADV[a.w]) advIdx = k2; });
          var hasMoli = ir.advs.some(function (a) { return a.w === 'moli'; });
          if (advIdx >= 0 || hasMoli) {
            // 動詞のあとに、moli + 副詞 + tanute + 基準 をひとまとまりで置く（形容詞の比較と同じ並び）
            var cmp = [item('moli')];
            if (advIdx >= 0) cmp.push(ir.advs.splice(advIdx, 1)[0]);
            else ir.advs = ir.advs.filter(function (a) { return a.w !== 'moli'; });
            ir.pps.push(cmp.concat([item('tanute')], yoriV.items));
            withP = withP.filter(function (c) { return c !== yoriV; });
          }
        }
        // 「この本は母が書いた」: は が目的語、が が主語（docs/proposals/036）。英語が話せる・音が聞こえる の が は、これまでどおり目的語
        if (subjectChunk && subjectChunk.particle !== 'が' && ir.subject && (TRANS_W[pred.e.w] || TOPIC_OBJ[pred.e.w]) && !pred.gaObj && !withP.some(function (c) { return c.particle === 'を'; })) {
          var gaW = withP.filter(function (c) { return (c.particle === 'が' || c.particle === 'も' && isAnimate(c.items) && !isAnimate(ir.subject)) && !c.timeKind; });
          var gaHead = gaW.length === 1 ? gaW[0].items[gaW[0].items.length - 1] : null;
          if (gaHead && (isAnimate(gaW[0].items) || gaHead.unknown || /^(mi|tu|li|misu|lisu|kua|somena)$/.test(gaHead.w || '')) && (!isAnimate(ir.subject) || !ir.advs.some(function (a) { return a.w === 'kani'; })) && !timeNounKind(ir.subject)) {
            withP = withP.filter(function (c) { return c !== gaW[0]; });
            ir.object = ir.subject; ir.subject = gaW[0].items;
          }
        }
        // 「私は車がある」「この部屋は窓がある」: ある の主語の は は、持ち主（oto）
        if (pred.e.w === 'alo' && subjectChunk && subjectChunk.particle !== 'が' && !pred.modalless && withP.some(function (c) { return c.particle === 'が'; }) && byW.oto) { pred.e = byW.oto; ir.verb = 'oto'; }
        withP.forEach(function (c) {
          if (c.purpose) purposePps.push([item('pote')].concat(c.items));
          else if (c.particle === 'を' || (c.particle === 'が' && !ir.object)) ir.object = c.items;
          else if (c.timeKind && prepItems(c)) ir.pps.push(prepItems(c));
          else if (c.particle === 'に' && isExist) ir.pps.push([item('atute')].concat(c.items));
          else if (c.particle === 'に' && LOC_NI[(pred.gerundOf || pred.e).w] && !timeNounKind(c.items) && !((pred.gerundOf || pred.e).w === 'kako' && isAnimate(c.items))) ir.pps.push([item(LOC_NI[(pred.gerundOf || pred.e).w] === 'onute' && !/^(ili|teli)$/.test(c.items[0].w) || ON_W[c.items[c.items.length - 1].w] ? 'onute' : 'atute')].concat(c.items));
          else if (prepItems(c)) ir.pps.push(prepItems(c));
          else notes.push('助詞「' + c.particle + '」は未対応です。');
        });
        ir.pps = ir.pps.concat(purposePps);
        var bareLeft = [];
        // 生徒が三人いる: 人数は、「〜が・〜を」の名詞の前に置く。その名詞がなければ、人数が主語（何人来た）
        bare = bare.filter(function (c) {
          var nh = c.items.length - 1;
          if (c.counter || nh < 1 || c.items[nh].w !== 'mana' || !c.items.slice(0, nh).every(function (x) { return isNumberWord(x.w) || PLACES.indexOf(x.w) > 0; })) return true;
          var cnt = c.items.slice(0, nh);
          if (ir.object) ir.object = cnt.concat(ir.object);
          else if (subjectChunk && subjectChunk.particle === 'が') ir.subject = cnt.concat(ir.subject);
          else if (!ir.subject) ir.subject = c.items;
          else return true;
          return false;
        });
        var quantity = bare.filter(isQuantity);
        bare = bare.filter(function (c) { return !isQuantity(c); });
        bare.forEach(function (c) {
          var w0 = c.items.length === 1 ? c.items[0].w : null;
          if (!c.timeKind && !c.particle && timeNounKind(c.items)) c.timeKind = timeNounKind(c.items);
          if (w0 === 'wela' || w0 === 'wena') ir.pps.push([item('atute')].concat(c.items));
          else if (c.timeKind) ir.pps.push(prepItems(c));
          else if (!ir.object) ir.object = c.items;
          else bareLeft.push(c);
        });
        leftover(ir, bareLeft, notes);
        quantity.forEach(function (c) { ir.pps.push(c.items); });   // 回数・期間は文の最後（docs/proposals/028）
        if (recipientObj && !ir.object) ir.object = recipientObj;
        if (pred.gerundOf) {
          // 〜ことになる: 主語を somena にし、もとの主語（なる人）は動名詞の前に置く（受動態を避ける。docs/proposals/022）
          var affected = pred.agent && ir.subject ? ir.subject : [];
          // 泳げるようになる: 動名詞ではなく kani + 動詞（docs/proposals/023）
          var inner = pred.abil ? [item('kani'), item(pred.gerundOf.w)] : [item(pred.gerundOf.w + 'na', { gerund: pred.gerundOf.w })];
          if (pred.innerNeg) inner.unshift(item('no'));
          if (pred.wantOther) {
            // 君に来てほしい → mi wonuto tu tote komona
            var who = -1;
            ir.pps.forEach(function (pp, k3) { if (who < 0 && pp[0] && pp[0].w === 'tote' && isAnimate(pp.slice(1))) who = k3; });
            if (who < 0) who = ir.pps.findIndex(function (pp) { return pp[0] && pp[0].w === 'atute' && isAnimate(pp.slice(1)) && !/^(wela|ili|teli)$/.test(pp[1].w); });   // トムにここに残ってほしい
            var person = who >= 0 ? ir.pps.splice(who, 1)[0].slice(1) : [];
            if (!person.length && ir.subject && subjectChunk && subjectChunk.particle === 'が') { person = ir.subject; ir.subject = null; }
            // 残ってほしい: 相手がなければ聞き手（疑問なら 私）。「私が残りたい」と分ける（docs/proposals/060）
            if (!person.length) { person = [item(question ? 'mi' : 'tu')]; ir.wantDflt = true; }
            if (person.length) ir.object = person.concat([item('tote')], inner, ir.object || []);
            else ir.object = inner.concat(ir.object || []);
          } else if (pred.caus) {
            // 使役: koso + させられる人 + tote + 動名詞（+ 目的語）。に の人があればその人、なければ を の人（私は彼を来させる → mi koso li tote komona）
            var toIdx = -1;
            ir.pps.forEach(function (pp, k2) { if (toIdx < 0 && pp[0] && pp[0].w === 'tote') toIdx = k2; });
            var causee, causeRest;
            if (toIdx >= 0) { causee = ir.pps.splice(toIdx, 1)[0].slice(1); causeRest = ir.object || []; }
            else { causee = ir.object || []; causeRest = []; }
            // 皿を洗わせた（人が文にない）→ koso somena tote wasona pula（docs/proposals/045）
            if (toIdx < 0 && !pred.causPass && causee.length && !isAnimate(headBeforeTa(causee)) && TRANS_W[pred.gerundOf.w] && !causee.some(function (x) { return x.unknown || x.pending; })) { causeRest = causee; causee = [item('somena')]; }
            if (pred.causPass) { var cp = causee; causee = ir.subject || [item('mi')]; ir.subject = toIdx >= 0 && cp.length ? cp : [item('somena')]; causeRest = ir.object || []; ir.passRead = true; }
            ir.object = causee.concat([item('tote')], inner, causeRest);
            if (pred.wrap) { ir.object = [item(ir.verb + 'na', { gerund: ir.verb })].concat(ir.object); ir.verb = pred.wrap; }
          } else ir.object = affected.concat(inner, ir.object || []);
        }
        if (pred.agent) ir.subject = [item('somena')];
        return ir;
      }
      if (pred && pred.kind === 'adj') {
        var adjW = pred.e.w;
        var ga = withP.filter(function (c) { return c.particle === 'が'; })[0];
        if (adjW === 'suke' && ga && ir.subject) {
          ir.verb = 'laiko';
          ir.object = ga.items;
          var yoL = withP.filter(function (c) { return c.particle === 'より'; })[0];   // 夏より冬が好きだ → laiko winapa moli tanute supila
          if (yoL) { ir.advs = ir.advs.filter(function (a) { return a.w !== 'moli'; }); ir.pps.push([item('moli'), item('tanute')].concat(yoL.items)); }
          withP.forEach(function (c) { if (c !== ga && c.particle !== 'より' && prepItems(c)) ir.pps.push(prepItems(c)); });
          return ir;
        }
        // どの教科が好きですか → laiko + 目的語
        if (adjW === 'suke' && question && subjectChunk && subjectChunk.particle === 'が' && !ga && !withP.some(function (c) { return c.particle === 'より' || c.particle === 'ほど'; }) && subjectChunk.items.some(function (x) { return x.w === 'wata' || x.w === 'kua'; })) {
          ir.verb = 'laiko';
          ir.object = subjectChunk.items;
          ir.subject = null;
          withP.forEach(function (c) { var pi = c.particle === 'の中で' ? [item('inute')].concat(c.items) : null; if (pi) ir.pps.push(pi); });   // 食べ物の中で何が一番好き
          return ir;
        }
        // 二重の主語（docs/proposals/032）: 象は鼻が長い → 象の鼻が長い、友達が多い → oto mene + 友達、テニスが上手だ → atute + テニス、犬が怖い → paute + 犬
        var gaPp = null;
        if (ga && ir.subject && subjectChunk && subjectChunk.particle !== 'が' && !topicTime) {
          if (adjW === 'mene' || (byW.puwe && adjW === 'puwe')) {
            ir.verb = 'oto'; ir.object = [item(adjW)].concat(ga.items);
            return ir;
          }
          if (adjW === 'nese' && byW.nijo) { ir.verb = 'nijo'; ir.object = ga.items; return ir; }
          if (/^(sukile|unise)$/.test(adjW)) gaPp = [item('atute')].concat(ga.items);
          else if (/^(apupe|piwe|kuliwe|kulase|pulaute)$/.test(adjW)) gaPp = [item('paute')].concat(ga.items);
          else if (ga.items.length === 1 && /^(mi|tu|li|misu|mipu|lisu)$/.test(ga.items[0].w)) { gaPp = [item('atute')].concat(ir.subject); ir.subject = ga.items; }
          else ir.subject = ir.subject.concat(ga.items);
        }
        if (gaPp) ir.pps.push(gaPp);
        // 「猫は好きではない」: 前の節に主語があるとき、は の語は対比の目的語（translateJa で組み替える）
        if (adjW === 'suke' && !ga && ir.subject && subjectChunk && subjectChunk.particle === 'は') ir.contrastObject = true;
        var comp = [];
        var multC = rest.filter(function (c) { return c.mult; })[0];
        var yori = withP.filter(function (c) { return c.particle === 'より'; })[0];
        var to = withP.filter(function (c) { return c.particle === 'と'; })[0];
        var hodo = withP.filter(function (c) { return c.particle === 'ほど'; })[0];
        if (multC) {
          // これはあれの2倍大きい: pio to taima seme lase tote teliu（docs/proposals/017）
          comp = words(numberToLogi(multC.mult)).concat([item('taima'), item('seme'), item(adjW), item('tote')], multC.items);
        } else if (adjW === 'seme' && to) {
          comp = [item('seme'), item('tote')].concat(to.items);
        } else if (hodo) {
          // 彼ほど速くない: 同じくらい（seme）の否定（docs/proposals/014）
          comp = [item('seme'), item(adjW), item('tote')].concat(hodo.items);
        } else if (to && to.same) {
          comp = [item('seme'), item(adjW), item('tote')].concat(to.items);
        } else if (yori) {
          comp = [item('moli'), item(adjW), item('tanute')].concat(yori.items);
        } else {
          comp = [item(adjW)];
        }
        // 〜やすい・〜にくい: 形容詞のあとに、動詞の動名詞（と〜を の目的語）を置く（docs/proposals/018）
        var gerWo = null;
        if (pred.gerundOf) {
          gerWo = withP.filter(function (c) { return c.particle === 'を'; })[0];
          comp = comp.concat([item(pred.gerundOf.w + 'na', { gerund: pred.gerundOf.w })], gerWo ? gerWo.items : []);
        }
        // 一番・最も・もっと は形容詞の直前（mosi 大きい）
        for (var ai = ir.advs.length - 1; ai >= 0; ai--) {
          if ((ir.advs[ai].w === 'mosi' || ir.advs[ai].w === 'moli') && comp.length && !yori && !multC) {
            comp.splice(comp.map(function (x) { return x.w; }).indexOf(adjW), 0, ir.advs.splice(ai, 1)[0]);
          }
        }
        ir.verb = 'pio';
        ir.complement = comp;
        if (topicTime && !ir.subject && !(ir.complement && (STATE_JA[(ir.complement[ir.complement.length - 1] || {}).w] || FEEL_JA[(ir.complement[ir.complement.length - 1] || {}).w]))) { ir.subject = [item('li')]; ir.itSubj = true; }   // 昨日は寒かった → It was cold yesterday
        withP.filter(function (c) { return c !== yori && c !== to && c !== ga && c !== hodo && c !== multC && c !== gerWo; }).forEach(function (c) {
          if (prepItems(c)) ir.pps.push(prepItems(c));
        });
        bare.filter(function (c) { return c.timeKind || timeNounKind(c.items) || c.items.length === 1 && TIME_BARE[c.items[0].w]; }).forEach(function (c) { ir.pps.push(prepItems(c) || c.items); });
        bare.filter(isQuantity).forEach(function (c) { ir.pps.push(c.items); });   // 三日間寒かった・三歳年上
        return ir;
      }
      if (pred && pred.kind === 'cop') {
        var compChunk = bare.length ? bare[bare.length - 1] : null;
        if (bare.length > 1 && bare[bare.length - 2].items.length === 1 && bare[bare.length - 2].items[0].w === 'wata') compChunk.items = [item('wata')].concat(compChunk.items);
        if (!compChunk && withP.length) {
          // 「私は20歳」のように最後の語に助詞が付かない場合は subject を除いた最後の chunk
          compChunk = null;
        }
        if (compChunk && compChunk.counter) {
          ir.verb = 'oto';
          ir.object = compChunk.items;
          return ir;
        }
        ir.verb = 'pio';
        ir.complement = compChunk ? compChunk.items : null;
        // 「3時です」: 時刻・日付の文の主語は li（It is 3 o'clock.）
        if (compChunk && !subjectChunk && (compChunk.timeKind === 'clock' || compChunk.timeKind === 'date')) ir.subject = [item('li')];
        if (!compChunk && subjectChunk && ir.advs.some(function (a) { return a.w === 'aua'; })) return ir;   // 休みはどうだった
        // 三年前、彼は学生だった・この町では有名人だ: 名詞の述語でも、時と場所を落とさない（docs/proposals/039）
        if (compChunk && (subjectChunk || !compChunk.timeKind && withP.length)) {
          withP.forEach(function (c) { if (!/^[がはをもの]$/.test(c.particle || '') && prepItems(c)) ir.pps.push(prepItems(c)); });
          bare.forEach(function (c) { if (c === compChunk) return; if (c.timeKind) ir.pps.push(prepItems(c)); else if (isQuantity(c)) ir.pps.push(c.items); });
        }
        if (!compChunk && subjectChunk) { ir.complement = subjectChunk.items; ir.subject = null; }
        return ir;
      }
      // 述語がない: 名詞句だけを返す
      if (chunks.length) {
        ir.fragment = chunks.map(function (c) { return c.items; }).reduce(function (a, b) { return a.concat(b); }, []);
      }
      return ir;
    }

    // 人や動物を指す名詞句か（受け身の「〜に」が、した人かどうかを見分ける）
    var ANIMATE = { mi: 1, tu: 1, li: 1, misu: 1, mipu: 1, lisu: 1, selu: 1, kua: 1, ewa: 1, awa: 1, somena: 1 };
    ('person people man woman child boy girl baby father mother parent brother sister son daughter wife husband uncle aunt cousin grandfather grandmother family friend teacher student doctor nurse ' +
      'police president king queen prince princess soldier enemy thief neighbor boss lawyer judge officer driver farmer artist writer author scientist customer guest crowd dog cat bird mosquito snake bee ' +
      'lion tiger wolf bear horse cow pig monkey mouse rat animal insect fish shark ghost god adult lady gentleman kid professor leader member owner player singer actor engineer company government').split(' ').forEach(function (g) {
      lexicon.forEach(function (e) { if (e.pos === 'noun' && e.en.indexOf(g) >= 0) ANIMATE[e.w] = 1; });
    });
    var STEM_I = null;
    // お待ちになる → 待つ、お持ちします → 持ちます
    function honorPlain(m, stem, e) {
      if (!STEM_I) { STEM_I = {}; verbLexicon.forEach(function (x) { x.ja.forEach(function (j) { var f = verbForms(j); if (f.stemI && !STEM_I[f.stemI]) STEM_I[f.stemI] = f.stemTe; }); }); }
      var te = STEM_I[stem];
      if (!te || /^(願い)$/.test(stem) && !/^(して)/.test(e)) return m;
      if (/^になってい|^してい/.test(e)) return te + e.replace(/^になって|^して/, '');
      if (/^(ですか|です|でしたか)$/.test(e)) return te + (e === 'です' ? 'います' : e === 'ですか' ? 'いますか' : 'いましたか');
      if (/^(ください|下さい)$/.test(e)) return te + 'ください';
      if (e === 'になって') return te;
      if (/たい$/.test(e)) return stem + 'たい';
      return stem + (/しょう$/.test(e) ? 'ましょう' : /ません$/.test(e) ? 'ません' : /(した|った)$/.test(e) ? 'ました' : 'ます');
    }
    var PART_N = null, KIN_N = null;
    function wordSet(list) { var o = {}; list.forEach(function (x) { var t = jaMap[x]; if (t && t.e && t.e.pos === 'noun') o[t.e.w] = 1; }); return o; }
    function partNouns() { return PART_N || (PART_N = wordSet(['頭', '目', '髪', '髪の毛', '鼻', '口', '顔', '手', '足', '耳', '腕', '指', '首', '肌', '声', '心', '体', '歯', '尻尾', '羽', '毛', '色', '形', '値段', '価格', '天気', '景色', '屋根', '壁', '窓', 'ドア', '床', '味', '匂い', '香り', '性格', '人気', '数', '量', '仲', '表紙', '空気', '水', '画面', '袖', '葉', '花', '枝', '車', '服', '帽子', 'シャツ', '靴', '名前', '年齢', '家賃', '給料', '階段', '庭', '部屋', '人口', '面積', '音', '字', '文字', '角', '背中', '袋', '蓋', '電池', '画質', '内容', '最後', '値段', '成績', '仕事', '趣味', '興味'])); }
    var HEAD_P = null;
    function headPeople() { return HEAD_P || (HEAD_P = wordSet(['男', '女', '人', '男性', '女性', '友達', '子', '少年', '少女', '友人', '男の子', '女の子'])); }
    function kinNouns() { return KIN_N || (KIN_N = wordSet(['父', '母', '兄', '弟', '姉', '妹', '妻', '夫', '息子', '娘', '両親', '親', '子供', '祖父', '祖母', '先生', '上司'])); }
    var ENV_W = { loka: 1, luma: 1, suka: 1, weta: 1, tulena: 1, puwa: 1, sopa: 1, lena: 1, sia: 1, wuna: 1, jeta: 1, mota: 1 };   // 道が狭いので・部屋が暗いから
    // the book I want to read → pupa ta mi wonuto lotona ta（docs/proposals/039）
    function wantGap(its) {
      for (var k = 0; k + 3 < its.length; k++) if (/^(wonuto|laiko|pulao|tolo|nijo|opo)$/.test(its[k].w) && its[k + 1].w === 'ta' && its[k + 2].w === 'tote' && its[k + 3].gerund) return its.slice(0, k + 1).concat([its[k + 3], its[k + 1]], its.slice(k + 4));
      return its;
    }
    // 人だけがすること（読む・食べる・買う・したい など）
    var AGENT_W = {};
    ('loto ito liko puo kako sino toko juo neo waso kuleno kuko sutuko oo sio wonuto pulao omo kio jejo laiko asuko seno apelo kuloso puto teko lesuno wako mato poko upo tituso liluno suwimo tolo piliso tano kipo').split(' ').forEach(function (w) { AGENT_W[w] = 1; });
    function isThing(items) {
      var h = items[items.length - 1], e = h && !h.unknown && byW[h.w];
      if (h && !h.unknown && !e && /na$/.test(h.w) && byW[h.w.replace(/na$/, '')] && byW[h.w.replace(/na$/, '')].pos === 'verb') return true;   // 説明するのは難しいけど、やってみます
      return !!e && e.pos === 'noun' && !e.name && !/^(komapa|kuna|kijepa|tiwa|kanuta|ota|osa|kopa|puka|kulasa|sukula|sopa)$/.test(h.w);
    }
    function isAnimate(items) {
      var h = items && items[items.length - 1];
      if (!h || !h.w) return false;
      if (h.w.charAt(0) !== h.w.charAt(0).toLowerCase()) return !!byW[h.w] && !/^(country|place)$/.test(byW[h.w].name || '');
      return own(ANIMATE, h.w);
    }
    // 関係節の名詞が、場所や時を指すか（住んでいる家・生まれた日。docs/proposals/031）
    var PLACE_W = {}, TIME_HEAD = { taima: 1, teia: 1, ila: 1, monata: 1, wika: 1, ula: 1, sisona: 1, sasona: 1 };
    ('place house home room school town city country village shop store restaurant park station hotel hospital library office building kitchen garden island university college church bank theater museum factory ' +
      'cafe airport beach street road area company apartment farm forest hall market classroom gym temple shrine castle bathroom bedroom').split(' ').forEach(function (g) {
      lexicon.forEach(function (e) { if (e.pos === 'noun' && e.en.indexOf(g) >= 0) PLACE_W[e.w] = 1; });
    });
    var MOTION_W = { iko: 1, komo: 1, letulo: 1, kometo: 1, wiso: 1 }, PARTNER_W = { mito: 'tote', toko: 'witute', malo: 'witute' };
    var REL_PLACE_V = { lipo: 1, iko: 1, woko: 1, puleo: 1, neo: 1, kometo: 1, sutuko: 1, ito: 1, mito: 1 };
    // 「この習慣は廃止しなければならない」: 物が「は」で、動詞が「を」を取る語なら、「は」は目的語（docs/proposals/030）。
    // 一覧は、対訳文（Tatoeba）で「を」の直後に来る割合が 45% 以上だった動詞
    // 他動詞と同じ Logi の語になる自動詞の形（閉まる・開く・売れる）: は は主語のまま
    var INTR_JA = /^(?:閉ま|開[かきくこい]|捕ま|売れ|変わ|焼け|建[ちつっ]|続[かきくこい]|広ま|暖ま|温ま|集[まい]|揃|沸|刺さ|締ま|繋が|つなが|冷え|冷め|転が|混ざ|交ざ|剥げ|裂け|分かれ|煮え|こぼれ|零れ|塞が|強ま|尖|儲か|弱[まっるり]|乱れ|映|治[らりるっ]|埋ま|揺れ)/;
    var ORG_W = {};
    'company shop store school government bank team police country hospital city group university restaurant hotel army party committee newspaper computer machine car train bus plane robot'.split(' ').forEach(function (g) {
      lexicon.forEach(function (e) { if (e.pos === 'noun' && (e.en || []).indexOf(g) >= 0) ORG_W[e.w] = 1; });
    });
    // 関係節（彼が直した車・彼が燃やした紙）で、かかる名詞を目的語に読める動詞の追加分。日本語で自動詞と他動詞が同じ Logi の語になるものは、語の形で見分ける（docs/proposals/063）
    var REL_JA63 = /^(?:燃や|焦が|沈め|進め|散らか|漏ら|溶か|鳴ら|増や|返|貯め|溜め|固め|緩め|膨らま|覚ま|垂ら|染め|浸[さしすせそ]|濡ら|浮かべ|干|乾か|間違え|終え|済ませ|覚え|落と|倒|飛ば|動か|始め|憎|嫌[いうっ]|含|招|潤|目指|狙|訴え|見つめ|見詰め|奏で|洗|変え|止め|曲げ|伸ば|延ば|残[さしすせそ]|直[さしすせそ]|起こ[さしすせそ]|壊[さしすせそ]|出[さしすせそ]|無く|失|広げ|下げ|上げ|冷や|温め|暖め|割[らりるっ]|破[らりるっ]|切[らりるっ]|隠[さしすせそ]|移[さしすせそ]|通[さしすせそ]|回[さしすせそ]|集め|並べ|重ね|育て|消[さしすせそ]|汚[さしすせそ]|揺ら|弱め|強め|高め|深め|気に入|行[うわ]|沸か|転が[さしすせそ]|震わ|散ら[さしすせそ]|揃え|映[さしすせそ]|生や)/;
    var REL_TRANS63 = {}, NI_REL63 = {};
    'atemo laio kimo wino laso leko ejeto sito sutano tato lelo sukelo akulo mito pekomo anuso powo kiso kutito apomo toselo pamo kolilo atijo enato liwo lepo pisito wiso sotupo kokuwo titopo pelono tisepo otumo jilupo joso kato lemao polupo ponuso kometo'.split(' ').forEach(function (w) { NI_REL63[w] = 1; });
    'include advise miss beckon resent equip explore unite threaten warn exaggerate deduce tickle compensate diagnose disparage oppress torment urge slander regulate resist tolerate stimulate fascinate commemorate evacuate rehearse persuade deny tease envy distinguish involve kidnap post expose assign bother disappoint contact phone hate dye soak sift soften mourn neutralize extinguish quench improve hint quarantine regret flatter liken distill curse slice crumple pinch murmur whisper perform crave'.split(' ').forEach(function (g) {
      lexicon.forEach(function (e) { if (e.pos === 'verb' && (e.en || []).indexOf(g) >= 0) REL_TRANS63[e.w] = 1; });
    });
    var TRANS_W = {}, TOPIC_OBJ = {};   // TOPIC_OBJ: 「この本は母が読んだ」の は を目的語に読める動詞
    'oto joino kanao kalo kimo kio kipo pulo koto kulio lepo lito luso mano mato olo pako paso peno pulao puleko pulomiso puno puto sao sino supeo supo tano tolo elo asuko juo keso poso kumo noto omo liso teto olako liluno enuso anuso inupo tanako unuto tamapo ipo suko maluko sumoko sikuko siwo poiwo tekolo leliso losupo topo amuto katelo komuko inaso kopo wapo teseno sulono piwo sukapo tilo iniko lekopo topulo tesapo koneko lato konimo pijo papo akojo lepelo pumo apano lomo misulo lemoto sepalo sijo lono sumaso lotato nopo tuto tipito konono upujo tonuko simelo ajato enipo omupo kupuso teposo limito tukano kopumo amiko kinumo piluko unilo lapiso sukumo ukupo minapo temopo sumuwo sakupo sipilo kuwuto pinato enomo paloko mululo eneno imipo tetaso putilo opono kopelo sujiwo menupo sujeto pikalo sotupo salumo mutupo puwuwo wututo pumipo wikeno sileto tipupo talano solito nesuto sowilo ameso sopio nalato kamupo ijulo lesiko isujo teloko tesimo esoto uwuso ewiko poseto asawo kuojo sekujo kenulo umulo tutamo putoto ajono ikepo ewopo ipeso nekulo isopo pukopo pusono tisino lapulo epowo tepino anajo anino linuso kilino sepupo tiloto etono piputo esemo onito imako tiono oewo lunuko sinepo ejilo itamo okemo upemo omaso lipalo taseko ojujo itiso peniso ujipo ijomo lekimo tewuto kujaso etimo kuawo pololo kusajo lenoko polo monopo sopuwo ilo pasuso umeto muloto sokulo muleso tenuno tikipo ukewo imejo loso lemupo emijo pupalo isano iwono luloko temito ojopo tasumo itowo ojalo ikajo tulo wuliso luko tejiso wito lowo niko solo sawuko lipuwo mutimo onamo kolo'.split(' ').forEach(function (w) { TOPIC_OBJ[w] = 1; });
    ('mino sako okapo tilulo iwelo akeno ososo ewuno peseko tepumo wasupo lolo kuleno leto kaso peneto kuino masuto kolepo satepo satako aseto awoto apelo ' +
      'sapo wiso pulino opepo iwuto esoto oteno konupo kanuko jejo womo inolo temano kalulo supulo pupito pisupo tulopo mowo tito wipo ato paino tetoto unono ' +
      'katuso ono tutulo satuso nijo lenuto putano kunano peko kiko piko taso suluto popo suwepo poto tituso peluto pikuso leteko ikiwo saputo kono kuloso ' +
      'kowo mikupo kotuno petupo lekalo notipo sipumo tako atoso milo sutiso kupato titeno emawo sulo kutapo tiko pumamo pusuko lepano osuwo tekiko leso ' +
      'puluso wolumo pilo teso selepo konato sunito sumo meko teko tiwo alujo punoso niolo lekuko poko tuwako potuto puo waso putako kelito sepo silo weso ' +
      'lopo soluko kako ano satilo okuso unapo penuko upo tukuso kulupo pomito nulaso talo liko opo ekaso tisako sujuo koluso pokio loto sio amopo puwuwo ' +
      'nuluko ilumo suso paliso emuko awumo ako juso esupo putepo ajio ototo keto polato lepito eno puso pipo kuko telipo elupo kato seno tulao pujowo ito ' +
      'ekuto noko ekeko pilepo seluno tinuwo aleo oo tipo awalo sutuko lepuso sukoto io pito saso tisuto jilato omimo pujio uneko jawo wuwo ineto lupo peleso ' +
      'pekuwo suwawo ileno pepulo awo kupipo ekino sapono seko asolo mo puimo elalo selo tuso suposo kolo kilo sato weluko nito').split(' ').forEach(function (w) { TRANS_W[w] = 1; });
    // 回数・期間の文節（3回・3時間・3年前・何回）
    function isNumberWord(w) { return DIGITS.indexOf(w) >= 0 || w === 'sepele' || w === 'mene' || w === 'aua'; }
    function isQuantity(c) {
      if (c.span) return !c.particle;
      return !!c.counter && !c.particle && c.items.some(function (it) { return it.w === 'taima' || it.w === 'teia' || it.w === 'ila' || it.w === 'minuta'; });
    }
    function leftover(ir, chunks, notes) {
      chunks = chunks.filter(function (c) { if (!(isQuantity(c) || timeNounKind(c.items) || c.items.length === 1 && TIME_BARE[c.items[0].w])) return true; ir.pps.push(c.items); return false; });
      if (!chunks.length) return;
      ir.extra = (ir.extra || []);
      chunks.forEach(function (c) { ir.extra = ir.extra.concat(c.items); });
      notes.push('文の構造を解析できなかった語は、そのまま末尾に並べています。');
    }

    function splitJa(text) {
      var tokens = tokenizeJa(text);
      var sentences = [];
      var cur = [];
      tokens.forEach(function (t) {
        if (t.k === 'END') { sentences.push({ tokens: cur, q: t.q }); cur = []; }
        else cur.push(t);
      });
      if (cur.length) sentences.push({ tokens: cur, q: false });
      return sentences;
    }

    // 節に分ける前の、語の並びの読み替え（docs/proposals/027）
    function prepareJa(tokens) {
      // 医者になるために・強くなることが: なる を動名詞にできる形（補語 + を + pekomo）に直す（docs/proposals/036）
      if (byW.pekomo && tokens.some(function (t) { return t.k === 'BECOME' || t.k === 'CHG'; })) {
        var bt = [];
        tokens.forEach(function (t, i) {
          var a = tokens[i + 1], b = tokens[i + 2], tg = t.tags || {};
          if ((t.k === 'BECOME' || t.k === 'CHG') && !t.verb && !Object.keys(tg).length && a && (a.k === 'TAMENI' || a.k === 'KOTO' || a.k === 'P' && a.p === 'の' && b && b.k === 'P')) {
            if (t.k === 'CHG') bt.push({ k: 'N', e: t.e, s: t.s });
            bt.push({ k: 'P', p: 'を' }, { k: 'V', e: byW.pekomo, s: t.s, tags: {} });
          } else bt.push(t);
        });
        tokens = bt;
      }
      var out = [];
      tokens.forEach(function (t, ti) {
        var prev = out[out.length - 1];
        // どこにも・どこでも → すべての場所（epule pupaka）+ 助詞
        if (t.k === 'ANYPLACE') { out.push({ k: 'ADJ', e: byW.epule, tags: {}, attr: true }, { k: 'N', e: byW.pupaka }, { k: 'P', p: t.p }); return; }
        if (t.k === 'SOMEPLACE') {
          var lastV = tokens[tokens.length - 1];
          var goV = lastV && lastV.k === 'V' && (lastV.e.w === 'iko' || lastV.e.w === 'komo');
          out.push({ k: 'ADJ', e: byW.some, tags: {}, attr: true }, { k: 'N', e: byW.pupaka }, { k: 'P', p: t.p || (goV ? 'へ' : 'で') });
          return;
        }
        // 名詞 + まで（駅まで・明日まで）、名詞 + の前に／の後で（docs/proposals/028・030）
        if (t.k === 'SUBC' && t.w === 'utilu' && prev && (prev.k === 'N' || prev.k === 'UNK' || prev.k === 'CAL' || prev.k === 'TIME' || prev.k === 'PRON' || prev.k === 'WH')) { out.push({ k: 'P', p: 'まで' }); return; }
        if (t.k === 'SUBC' && prev && prev.k === 'P' && prev.p === 'の' && { pipolu: 1, aputi: 1, wailu: 1, kasolu: 1 }[t.w]) { out[out.length - 1] = { k: 'P', p: { pipolu: 'のまえに', aputi: 'のあとで', wailu: 'のあいだ', kasolu: 'のように' }[t.w] }; return; }
        // 子供たち・学生達 → mene + 名詞
        if (t.k === 'TACHI') {
          if (prev && (prev.k === 'N' || prev.k === 'UNK')) out.splice(out.length - 1, 0, { k: 'ADJ', e: byW.mene, tags: {}, attr: true });
          return;
        }
        // 〜することができる → kani + 動詞、N ができる → kani topo N（docs/proposals/030）
        if (t.k === 'DEKIRU') {
          var p2 = out[out.length - 2], p3 = out[out.length - 3];
          if (prev && prev.k === 'P' && /^[がはも]$/.test(prev.p) && p2 && p2.k === 'KOTO' && p3 && p3.k === 'V' && onlyTags(p3.tags, [])) {
            out.splice(out.length - 3, 3, { k: 'V', e: p3.e, s: p3.s, tags: Object.assign({ modal: 'kani' }, t.tags) });
            return;
          }
          // 「友達ができた」（得る・現れる）は kani では表せないので、訳さずに示す
          if (t.tags.past && prev && prev.k === 'P' && prev.p === 'が') { out.push({ k: 'UNK', text: t.s || 'できた' }); return; }
          out.push({ k: 'V', e: byW.topo, tags: Object.assign({ modal: 'kani', gaObj: true }, t.tags) });
          return;
        }
        if (t.k === 'CONJ' && t.s === 'また' && byW.aki && !(tokens[ti + 1] && tokens[ti + 1].k === 'COMMA')) { out.push({ k: 'ADV', e: byW.aki }); return; }
        if (t.k === 'MOU') {
          var lastM = tokens[tokens.length - 1];
          if (lastM && lastM.tags && lastM.tags.neg) out.push({ k: 'ADV', e: byW.naui, s: 'もう' });   // もう〜ない → naui no（docs/proposals/032）
          else out.push({ k: 'ADV', e: byW.oleti });
          return;
        }
        // どう思う・どうする → wata omo・wata topo
        if (t.how) {
          var nx = tokens[ti + 1];
          if (nx && nx.k === 'V' && (nx.e.w === 'omo' || nx.e.w === 'topo') && byW.wata) { out.push({ k: 'WH', e: byW.wata }, { k: 'P', p: 'を' }); return; }
        }
        if (t.pl) { out.push(t, { k: 'ADJ', e: byW.mene, tags: {}, attr: true }); return; }
        if (t.k === 'UPTONOW') { out.push({ k: 'N', e: byW.naua, s: '今' }, { k: 'P', p: 'までずっと' }); if (tokens[ti + 1] && tokens[ti + 1].k === 'COMMA') tokens[ti + 1] = { k: 'SKIP' }; return; }
        if (t.k === 'SKIP') return;
        if (t.k === 'NAI') { out.push({ k: 'V', e: byW.alo, tags: t.past ? { neg: true, past: true } : { neg: true } }); return; }
        // にも・でも・へも など: も は olusi（副詞の位置）
        if (t.k === 'P' && t.p === 'も' && prev && prev.k === 'P' && /^(に|へ|で|と|から|まで)$/.test(prev.p) && byW.olusi) { out.push({ k: 'ADV', e: byW.olusi }); return; }
        out.push(t);
      });
      // 水しか飲まない → onuli + 水 + 飲む（docs/proposals/032）
      var sk = out.findIndex(function (t) { return t.k === 'P' && /しか$/.test(t.p); }), sl = out[out.length - 1];
      if (sk > 0 && byW.onuli && sl && sl.tags && sl.tags.neg) {
        out[out.length - 1] = Object.assign({}, sl, { tags: Object.assign({}, sl.tags, { neg: false }) });
        delete out[out.length - 1].tags.neg;
        var np = sk - 1;
        while (np > 0 && (isNpStart(out[np - 1]) || (out[np - 1].k === 'P' && out[np - 1].p === 'の') || (out[np - 1].k === 'ADJ' && !out[np - 1].tags.past) || /^NUM/.test(out[np - 1].k))) np--;
        var prevP = out.slice(0, np).some(function (t) { return t.k === 'P' && (t.p === 'は' || t.p === 'が'); });
        var hd = out[sk - 1], skP = out[sk].p === 'にしか' ? 'に' : sl.k === 'V' && !INTRANS_W[sl.e.w] && (prevP || !(hd.k === 'PRON' || hd.e && isAnimate([item(hd.e.w)]))) ? 'を' : 'が';
        if (sl.k === 'V' && sl.e.w === 'alo' && prevP) skP = 'が';
        if (/^(SPAN|NUMC)$/.test(hd.k)) out.splice(sk, 1); else out[sk] = { k: 'P', p: skP };
        out.splice(np, 0, { k: 'ADV', e: byW.onuli, only: true });
      }
      return bothMo(out);
    }
    // A も B も → pope A e B（両方。ない があれば、どちらも〜ない）（docs/proposals/028）
    function bothMo(ts) {
      var isMo = function (t) { return t.k === 'P' && t.p === 'も'; };
      var a = ts.findIndex(isMo);
      if (a < 1 || !byW.pope) return ts;
      var b = -1;
      for (var j = a + 1; j < ts.length; j++) {
        if (isMo(ts[j])) { b = j; break; }
        if (!(isNpStart(ts[j]) || (ts[j].k === 'P' && ts[j].p === 'の') || ts[j].k === 'COMMA')) return ts;
      }
      if (b < a + 2) return ts;
      var st = a - 1;
      while (st > 0 && (isNpStart(ts[st - 1]) || (ts[st - 1].k === 'P' && ts[st - 1].p === 'の'))) st--;
      var last = ts[ts.length - 1];
      var hasSubj = ts.slice(0, st).some(function (t) { return t.k === 'P' && (t.p === 'は' || t.p === 'が'); });
      var part = last.k === 'V' && !INTRANS_W[last.e.w] && (hasSubj || !(ts[a - 1].k === 'PRON' || ts[a - 1].e && ts[a - 1].e.w === 'mana')) &&
        !ts.some(function (t) { return t.k === 'P' && t.p === 'を'; }) ? 'を' : 'が';
      return ts.slice(0, st).concat([{ k: 'ADJ', e: byW.pope, tags: {}, attr: true }], ts.slice(st, a), [{ k: 'P', p: 'と' }],
        ts.slice(a + 1, b).filter(function (t) { return t.k !== 'COMMA'; }), [{ k: 'P', p: part }], ts.slice(b + 1));
    }
    // 主語（〜は）のあとの「N も V」の も は、目的語（私はバナナも食べる）。いる・来る などの自動詞の前は、これまでどおり
    var INTRANS_W = { alo: 1, komo: 1, iko: 1, lipo: 1, lano: 1, neo: 1 };
    function objectMo(tokens) {
      if (!byW.olusi) return tokens;
      var last = tokens[tokens.length - 1];
      if (!last || last.k !== 'V' || INTRANS_W[last.e.w] || (last.tags && last.tags.aux)) return tokens;
      if (tokens.some(function (t) { return t.k === 'P' && t.p === 'を'; })) return tokens;
      var mo = tokens.map(function (t) { return t.k === 'P' && t.p === 'も'; });
      // この本は母も読んだ: も は、した人（docs/proposals/036）
      var waT = tokens.findIndex(function (t) { return t.k === 'P' && t.p === 'は'; }), moT = mo.indexOf(true);
      if (waT > 0 && moT > waT + 1 && tokens[moT - 1].e && tokens[waT - 1].e && (tokens[moT - 1].k === 'PRON' || isAnimate([item(tokens[moT - 1].e.w)])) && tokens[waT - 1].k === 'N' && !isAnimate([item(tokens[waT - 1].e.w)]) && !timeNounKind([item(tokens[waT - 1].e.w)])) {
        tokens = tokens.slice(); tokens[waT] = Object.assign({}, tokens[waT], { p: 'を' }); return tokens;
      }
      var at = mo.indexOf(true);
      if (at < 0 || mo.indexOf(true, at + 1) >= 0) return tokens;
      var ha = tokens.findIndex(function (t) { return t.k === 'P' && t.p === 'は'; });
      if (ha < 1 || ha > at || tokens[ha - 1].k === 'TIME' || tokens[ha - 1].k === 'CAL') return tokens;
      return tokens.slice(0, at).concat([{ k: 'P', p: 'を' }, { k: 'ADV', e: byW.olusi }], tokens.slice(at + 1));
    }
    // A だけではなく B も V → A V（no onuli）, patu B V（olusi）
    function expandNotOnly(seg) {
      var ts = seg.tokens;
      var at = ts.findIndex(function (t) { return t.k === 'NOTONLY'; });
      if (at < 1) return [Object.assign({}, seg, { tokens: objectMo(ts) })];
      var before = ts.slice(0, at), after = ts.slice(at + 1);
      var notOnly = { k: 'ADV', e: byW.onuli, negFirst: true }, also = { k: 'ADV', e: byW.olusi };
      function two(a, b) {
        return [Object.assign({}, seg, { tokens: [notOnly].concat(a) }), { tokens: [also].concat(b), conn: 'patu', sub: null }];
      }
      var x = before[before.length - 1];
      var topic = before.findIndex(function (t) { return t.k === 'P' && (t.p === 'は' || t.p === 'が'); });
      if (x.k === 'V' || x.k === 'ADJ' || x.k === 'ANA') {
        // 述語どうし（賢いだけではなく優しい）。主語は両方の節に置く。前の述語の時制は、文末に合わせる
        var end = after[after.length - 1];
        var past = end && end.tags && end.tags.past;
        if (x.k === 'ANA') before = before.concat([{ k: 'COP', tags: past ? { past: true } : {} }]);
        else before = before.slice(0, -1).concat([Object.assign({}, x, { attr: false, tags: Object.assign({}, x.tags, past ? { past: true } : {}) })]);
        return two(before, before.slice(0, topic + 1).concat(after));
      }
      var start = at;
      while (start > 0 && !(ts[start - 1].k === 'P' && ts[start - 1].p !== 'の')) start--;
      var pre = ts.slice(0, start), a = ts.slice(start, at);
      var pi = after.findIndex(function (t) { return t.k === 'P' && t.p !== 'の'; });
      if (pi < 1) return [seg];
      var part = after[pi].p, rest = after.slice(pi + 1);
      if (part === 'も') {
        var v = rest[rest.length - 1];
        part = topic >= 0 && topic < start && v && v.k === 'V' && !INTRANS_W[v.e.w] ? 'を' : 'が';
      }
      rest = rest.filter(function (t) { return !(t.k === 'ADV' && t.e.w === 'olusi'); });
      var p = { k: 'P', p: part };
      return two(pre.concat(a, [p], rest), pre.concat(after.slice(0, pi), [p], rest));
    }

    // 文を節に分け、節どうしをつなぐ語（patu・sonu・e）と、節の頭に付く従属接続語（ipu・pikosu・wenute など）を決める
    // 〜と思う・〜と言った で終わる文か（docs/proposals/051）
    function quoteEnd(ts) {
      var z = ts.length, v = ts[z - 1], k = z - 2;
      if (z < 3 || v.k !== 'V' || !v.e || !/^(omo|juo|oo|pipo)$/.test(v.e.w)) return 0;
      if (ts[k].k === 'P' && /^[はが]$/.test(ts[k].p) && z > 4 && /^(N|PRON|UNK)$/.test(ts[k - 1].k)) k -= 2;   // 〜と医者は言った
      return k > 0 && ts[k].k === 'P' && ts[k].p === 'と' && isPredLike(ts[k - 1]) ? k : 0;
    }
    // 彼は忙しいから来ないと思う: 理由・条件の節も、思う・言う の中身。中身の主節 + 従属節 の順に並べる（docs/proposals/051）
    // 思う（今の気持ち）の は は中身の主語、言う・思った などの は は話し手
    function quoteScope(segs, q) {
      var a = segs[0], b = segs[1];
      if (q || segs.length !== 2 || !/^(pikosu|ipu|wenute)$/.test(a.sub || '') || b.conn || !quoteEnd(b.tokens)) return false;
      var v = b.tokens[b.tokens.length - 1], tg = v.tags || {}, wa = a.tokens.findIndex(function (c) { return c.k === 'P' && c.p !== 'の'; });
      if (b.tokens.some(function (c) { return c.k === 'KA'; }) || b.tokens.length < 3) return false;
      var topic = wa > 0 && a.tokens[wa].p === 'は' ? a.tokens.slice(0, wa) : null, h = topic && topic[topic.length - 1];
      var own = b.tokens.some(function (c) { return c.k === 'P' && /^[はが]$/.test(c.p); });
      if (topic && !own && h.e && (h.k === 'PRON' || isAnimate([item(h.e.w)]))) {
        var think = v.e.w === 'omo' && !tg.past && !tg.prog && !/て|た/.test(v.s || '') && !/^(mi|misu)$/.test(h.e.w);
        b.tokens = topic.concat([{ k: 'P', p: think ? 'が' : 'は' }], b.tokens);
      }
      return true;
    }
    function segmentJa(tokens) {
      var segs = [];
      var cur = [];
      var connBefore = null;
      var ifFlag = false;
      var hyp = false;
      var extra = [];
      // 「私は彼が来るまで待つ」: は は後ろの節の主語。前の節の主語は が（docs/proposals/038）
      function outerTopic(rest) {
        var wa = cur.findIndex(function (c) { return c.k === 'P' && c.p !== 'の'; }), last = cur[cur.length - 1];
        if (wa < 1 || cur[wa].p !== 'は' || !last || !rest.some(function (c) { return c.k !== 'COMMA'; }) || rest.some(function (c) { return c.k === 'P' && c.p === 'は'; })) return null;
        var head = cur[wa - 1];
        if (!(head.k === 'PRON' || head.k === 'N' && isAnimate([item(head.e.w)]))) return null;
        var inner = cur.slice(wa + 1), ga = inner.findIndex(function (c) { return c.k === 'P' && c.p === 'が'; });
        if (ga < 1 || inner.some(function (c, x) { return c.k === 'P' && c.p === 'は' || c.k === 'WH' || x < inner.length - 1 && x > ga && isPredLike(c) && c.k !== 'COP' && c.k !== 'ANA' && !(c.k === 'ADJ' && c.attr); })) return null;
        var gh = inner[ga - 1], lt = last.tags || {}, who = gh.k === 'PRON' || (gh.k === 'N' && isAnimate([item(gh.e.w)])) || gh.k === 'UNK';
        if (last.k === 'V' ? GA_OBJ_W[last.e.w] || /^(alo|kani|oo|sio|oto)$/.test(last.e.w) || lt.modal || lt.aux || lt.pass || lt.passMaybe : !(who || gh.e && ENV_W[gh.e.w]) || last.e && last.e.w === 'laiko') return null;
        if (inner.some(function (c) { return c.e && /^(laiko|suke|amo)$/.test(c.e.w) || c.k === 'LIKE'; })) return null;
        return wa;
      }
      function push(sub, at) {
        var wa = (sub || ifFlag) && at != null && !segs.length ? outerTopic(tokens.slice(at + 1)) : null, moved = [];
        if (wa) { moved = cur.slice(0, wa + 1); cur = cur.slice(wa + 1); }
        if (cur.length) {
          segs.push({ tokens: cur, conn: connBefore, sub: sub || (ifFlag ? 'ipu' : null), extra: extra });
          connBefore = null; ifFlag = false; extra = [];
        }
        cur = moved;
      }
      for (var i = 0; i < tokens.length; i++) {
        var t = tokens[i];
        if (t.k === 'COMMA') continue;
        // 本を読むか、音楽を聞く → 節を o でつなぐ（docs/proposals/042）
        if (t.k === 'KA' && !t.whether && cur.length && !cur.some(function (c) { return c.k === 'KA'; }) && cur[cur.length - 1].k === 'V' && !(cur[cur.length - 1].tags || {}).past && !cur.some(function (c) { return c.k === 'WH'; }) && i < tokens.length - 1 && tokens[i + 1].k !== 'P') {
          var orV = lastV(tokens.slice(i + 1));
          if (orV && (!QUESTION_VERBS[orV.e.w] || tokens.slice(i + 1).some(function (c) { return c.k === 'P' && c.p === 'を'; })) && !tokens.slice(i + 1).some(function (c) { return c.k === 'KA'; })) { push(null); connBefore = 'o'; continue; }
        }
        if (t.k === 'HYP') { hyp = true; continue; }
        if (t.k === 'IF') { push(null); ifFlag = true; continue; }
        if (t.k === 'CONJ') {
          // 「先生だから」のように、述語の直後の だから・ですから は理由（pikosu）。文頭や「〜だ、だから」は結果（sonu）。
          var prevTok = cur[cur.length - 1];
          if (t.daka && prevTok && (prevTok.k === 'N' || prevTok.k === 'PRON' || prevTok.k === 'ANA' || prevTok.k === 'UNK')) {
            cur.push({ k: 'COP', tags: {} });
            push('pikosu', i);
            continue;
          }
          push(null); connBefore = t.w; continue;
        }
        // 「トムなら成功する」「フランス語なら教えられる」: 人、または「を」を取る動詞の相手が なら の前にあるときは、は と同じ
        if (t.k === 'COND' && t.s !== 'だったら' && cur.length && i < tokens.length - 1 && !cur.some(function (c) { return c.k === 'P' && c.p !== 'の'; })) {
          var npN = cur[cur.length - 1], endV = tokens[tokens.length - 1];
          var after2 = tokens.slice(i + 1);
          if ((npN.k === 'N' || npN.k === 'PRON') && !after2.some(function (c) { return c.k === 'P' && /^[はが]$/.test(c.p); }) &&
            (isAnimate([item(npN.e.w)]) || (endV.k === 'V' && TRANS_W[endV.e.w] && !after2.some(function (c) { return c.k === 'P' && c.p === 'を'; })))) { cur.push({ k: 'P', p: 'は' }); continue; }
        }
        if (t.k === 'COND') {
          if (!isPredLike(cur[cur.length - 1])) cur.push({ k: 'COP', tags: {} });
          push('ipu', i); continue;
        }
        if ((t.k === 'ADJ' || verbLike(t)) && t.tags && t.tags.cond) { cur.push(t); push('ipu', i); continue; }
        // 〜くて・〜で（安くて良い・静かで美しい・彼は先生で、…）（docs/proposals/030）
        var adjTe = t.k === 'ADJ' && t.tags && t.tags.te ? { k: 'ADJ', e: t.e, s: t.s, tags: {} } : null;
        var prevC = cur[cur.length - 1];
        var isDe = t.k === 'P' && t.p === 'で' && i < tokens.length - 1;
        var anaDe = isDe && prevC && prevC.k === 'ANA' && !(tokens[i + 1].k === 'P');
        var nounDe = isDe && prevC && (prevC.k === 'N' || prevC.k === 'UNK') && tokens[i + 1].k === 'COMMA' && cur.some(function (c) { return c.k === 'P' && c.p === 'は'; }) &&
          tokens.slice(i + 1).some(function (c) { return c.k === 'P' && c.p === 'は'; });
        if (adjTe || anaDe || nounDe) {
          var nxA = tokens[i + 1];
          if (adjTe && nxA && nxA.k === 'P' && nxA.p === 'も') { cur.push(adjTe); push('oluto', i); i += 1; continue; }
          if (!nounDe && nxA && (nxA.k === 'ADJ' || nxA.k === 'ANA') && isNpStart(tokens[i + 2])) {
            if (adjTe) cur.push(Object.assign(adjTe, { attr: true })); else cur[cur.length - 1] = { k: 'ADJ', e: prevC.e, s: prevC.s, tags: {}, attr: true };
            continue;
          }
          if (adjTe && i === tokens.length - 1) { cur.push(adjTe); continue; }
          cur.push(adjTe || { k: 'COP', tags: {} }); push(null); if (segs.length && !nounDe) segs[segs.length - 1].te = true; connBefore = 'e'; continue;
        }
        // 〜と（春になると・押すと）→ wenute。引用の と（〜と言う・思う）は、splitComplement が読む
        if (t.k === 'P' && t.p === 'と' && i < tokens.length - 1 && prevC && (prevC.k === 'V' || CHANGE_KINDS[prevC.k] || prevC.k === 'COP' || (prevC.k === 'ADJ' && !prevC.attr)) && !(prevC.tags && prevC.tags.past) &&
          (!tokens.slice(i + 1).some(function (c) { return c.k === 'V' && QUOTE_W[c.e.w]; }) || tokens[i + 1].k === 'COMMA' && !(lastV(tokens) && QUOTE_W[lastV(tokens).e.w]) || !(tokens[i + 1].k === 'V' && QUOTE_W[tokens[i + 1].e.w]) && i < quoteEnd(tokens) - 1 && !(tokens[i + 1].k === 'P'))) { push('wenute', i); continue; }
        // 〜ても（雨が降っても）→ oluto（docs/proposals/030）。「〜てもいい」は、ここに来る前に許可として読む。疑問詞がある「どこに行っても」は表せない
        if (t.k === 'V' && t.tags && t.tags.te && !t.tags.without && tokens[i + 1] && tokens[i + 1].k === 'P' && tokens[i + 1].p === 'も' && i + 2 < tokens.length) {
          if (cur.some(function (c) { return c.k === 'WH' || c.k === 'DONNA' || c.k === 'QTY'; })) { cur.push({ k: 'UNK', text: 'ても' }); i += 1; continue; }
          cur.push({ k: 'V', e: t.e, s: t.s, tags: t.tags.neg ? { neg: true } : {} }); push('oluto', i); i += 1; continue;
        }
        if (verbLike(t) && t.tags && t.tags.sub) { cur.push(t); push(t.tags.sub, i); continue; }
        // 〜ないで・〜ずに → wipate + 動名詞（docs/proposals/030）
        if (t.k === 'V' && t.tags && t.tags.without && i < tokens.length - 1 && byW.wipate) {
          var cut = 0;
          cur.forEach(function (c, ix) { if (c.k === 'P' && c.p === 'は') cut = ix + 1; });
          var sub = parseJaClause(cur.slice(cut).concat([{ k: 'V', e: t.e, tags: {} }]), false, []);
          extra.push([item('wipate'), item(t.e.w + 'na', { gerund: t.e.w })].concat(sub.object || [], [].concat.apply([], sub.pps), sub.advs));
          cur = cur.slice(0, cut);
          continue;
        }
        if (verbLike(t) && t.tags && t.tags.te && i < tokens.length - 1) { cur.push(t); push(null); if (segs.length) segs[segs.length - 1].te = true; connBefore = 'e'; continue; }
        // 「食べるように言った」（間接命令）の ように は、様態（kasolu）ではない。間接命令として splitIndirect が読む（docs/proposals/009）
        if (t.k === 'SUBC' && t.w === 'kasolu' && tokens[i + 1] && tokens[i + 1].k === 'V' && COMMAND_VERBS[tokens[i + 1].e.w]) {
          cur.push({ k: 'YOUNI' }); continue;
        }
        if (t.k === 'SUBC' && isPredLike(cur[cur.length - 1])) { push(t.w, i); continue; }
        if (t.k === 'SUBC') { cur.push({ k: 'UNK', text: SUBC_TEXT[t.w] || t.w }); continue; }
        if (t.k === 'P' && t.p === 'から' && isPredLike(cur[cur.length - 1])) { push('pikosu', i); continue; }
        if (t.k === 'CLC' || (t.k === 'P' && t.p === 'が' && isPredLike(cur[cur.length - 1]))) {
          var w = t.k === 'CLC' ? t.w : 'patu';
          push(null); connBefore = w; continue;
        }
        cur.push(t);
      }
      push(null);
      return { segs: [].concat.apply([], segs.map(expandNotOnly)), hyp: hyp };
    }
    function lastV(ts) { for (var k = ts.length - 1; k >= 0; k--) if (ts[k].k === 'V') return ts[k]; return null; }
    var QUOTE_W = { juo: 1, omo: 1, piliso: 1, tano: 1, oo: 1, asuko: 1, kako: 1, anuso: 1, mo: 1, api: 1, kanao: 1, kipina: 1, taluka: 1, toko: 1, pipo: 1, esupo: 1, pulomiso: 1, kako: 1, wuwo: 1, suno: 1, lekopo: 1 };
    var COMMAND_VERBS = { juo: 1, tano: 1, olo: 1, lekopo: 1 };   // 言う・頼む・命じる
    var SUBC_TEXT = { kasolu: 'ように', pikosu: 'ので', wenute: 'とき', wailu: '間', pipolu: '前に', aputi: '後で', utilu: 'まで', oluto: 'のに' };

    // 日常のあいさつ（docs/proposals/005）。文の全体がこの言い方のときだけ、決まった語列にする
    var GREETINGS = [
      { ja: ['おはよう', 'おはようございます'], en: ['good morning'], w: ['kute', 'mola'] },
      { ja: ['おやすみ', 'おやすみなさい'], en: ['good night'], w: ['kute', 'naita'] },
      { ja: ['すみません', 'すいません', 'ごめん', 'ごめんなさい'], en: ['sorry', 'excuse me'], w: ['mi', 'pio', 'moke'] },
      { ja: ['ありがとう', 'ありがとうございます', 'ありがとうございました'], en: ['thanks'], w: ['mi', 'tanako', 'tu'] },
      // 敬語の定型句（docs/proposals/010）
      { ja: ['いらっしゃいませ'], en: [], w: ['weluko'], imp: true },
      { ja: ['ごちそうさま', 'ごちそうさまでした'], en: [], w: ['mi', 'tanako', 'tu'] },
      { ja: ['お願いします', 'お願いいたします'], en: ['here you are', 'here you go', 'go ahead'], w: ['pilisu'] },
      // 日常のあいさつの続き（docs/proposals/011）
      { ja: ['こんばんは'], en: ['good evening'], w: ['kute', 'ipa'] },
      { ja: [], en: ['good afternoon'], w: ['kute', 'apuja'] },
      { ja: [], en: ['good luck'], w: ['kute', 'luna'], imp: true },
      { ja: ['誕生日おめでとう', 'お誕生日おめでとう', '誕生日おめでとうございます', 'お誕生日おめでとうございます'], en: ['happy birthday', 'happy birthday to you'], w: ['ape', 'liluta'], imp: true },
      { ja: ['あけましておめでとう', 'あけましておめでとうございます', '明けましておめでとう', '明けましておめでとうございます'], en: ['happy new year'], w: ['ape', 'nue', 'ila'], imp: true },
      // あいさつの続き（docs/proposals/035）
      { ja: ['ただいま'], en: [], w: ['mi', 'pinu', 'letulo'] },
      { ja: ['おかえり', 'おかえりなさい', 'お帰り', 'お帰りなさい'], en: ['welcome back'], w: ['weluko'], imp: true },
      { ja: ['お疲れ様', 'お疲れ様です', 'お疲れ様でした', 'お疲れさま', 'お疲れさまです', 'お疲れさまでした', 'ご苦労様', 'ご苦労様でした'], en: [], w: ['mi', 'tanako', 'tu'] },
      { ja: ['よろしく', 'よろしくお願いします', 'よろしくお願いいたします', 'よろしくお願い致します'], en: [], w: ['pilisu'] },
      { ja: ['行ってきます', '行って来ます', 'いってきます'], en: [], w: ['mi', 'iko'] },
      { ja: ['行ってらっしゃい', 'いってらっしゃい'], en: [], w: ['kute', 'teia'], imp: true },
      { ja: ['おめでとう', 'おめでとうございます'], en: ['congratulations', 'congrats'], w: ['mi', 'selepo', 'tu'] },
      { ja: ['どういたしまして'], en: ['you are welcome', 'no problem'], w: ['li', 'pio', 'oke'] },
      { ja: ['久しぶり', '久しぶりです', '久しぶりですね', '久しぶりだね', 'お久しぶりです', 'お久しぶりですね'], en: ['long time no see'], w: ['misu', 'pinu', 'no', 'mito', 'lote', 'taima'] },
      { ja: ['またね', 'じゃあね', 'じゃあまた', 'バイバイ', 'じゃあ、また', 'さよなら', 'さよなら、また'], en: [], w: ['kupaju'] },
      { ja: ['もしもし'], en: [], w: ['kelosu'] },
      { ja: [], en: ['take care'], w: ['puajo'], imp: true },
      { ja: [], en: ['cheers'], w: ['tosula'], imp: true },
      { ja: ['よくやった'], en: ['good job', 'well done', 'nice work', 'great job'], w: ['tu', 'pasu', 'poni', 'topo'] },
      { ja: [], en: ['have a nice day', 'have a good day'], w: ['kute', 'teia'], imp: true },
      // 短い返事（docs/proposals/043）
      { ja: ['まあまあ', 'まあまあです', 'まあまあだ', 'まあまあだね', 'まあまあかな', '悪くない', '悪くないね', '悪くないよ'], en: ['not too bad', 'not so bad', 'so so'], w: ['no', 'pio', 'male'] },
      { ja: ['まだです', 'まだ', 'まだだ', 'まだだよ'], en: ['not yet'], w: ['jeti', 'no'] },
      { ja: ['その通り', 'その通りです', 'そのとおり', 'そのとおりです', 'そうです', 'そうだ', 'そうだよ', 'そうだね', 'そうですね'], en: ['that is right', 'exactly'], w: ['teliu', 'pio', 'kolete'] },
      { ja: ['そうですか', 'そうなんだ', 'そうなんですか', 'そっか', 'そうか'], en: ['i see'], w: ['ituti'] },
      { ja: ['静かに', 'お静かに'], en: ['quiet'], w: ['pio', 'kue'], imp: true },
      { ja: ['早く'], en: [], w: ['ulo'], imp: true },
      { ja: ['どうぞ', 'どうぞどうぞ', 'お先にどうぞ', '先にどうぞ'], en: ['please do'], w: ['pilisu'] },
      { ja: ['結構です', 'けっこうです'], en: [], w: ['mi', 'tanako', 'tu'] },
      { ja: ['また明日', 'また明日ね'], en: [], w: ['mi', 'putu', 'sio', 'tu', 'moloa'] },
      { ja: ['また来週', 'また来週ね'], en: ['see you next week'], w: ['mi', 'putu', 'sio', 'tu', 'nete', 'wika'] },
      { ja: ['お先に失礼します', 'お先に', '失礼します'], en: [], w: ['mi', 'naui', 'letulo'] },
      { ja: [], en: ['merry christmas'], w: ['ape', 'sesisa'], imp: true },
      { ja: ['どうしたの', 'どうしました', 'どうしましたか', 'どうかしましたか'], en: [], w: ['wata', 'pio', 'lone'], q: true },
      { ja: [], en: ['see you tomorrow'], w: ['mi', 'putu', 'sio', 'tu', 'moloa'] },
      // 形容詞だけの文に主語を補うのは、この 2 つに限る（提案011 Q2）
      { ja: ['元気です'], en: [], w: ['mi', 'pio', 'miwe'] },
      { ja: ['お元気ですか', '元気ですか'], en: ['how are you'], w: ['tu', 'pio', 'miwe'], q: true }
    ];
    var JA_GREETING = {}, EN_GREETING = {}, JA_GREETING_IMP = {}, EN_GREETING_IMP = {}, GREETING_Q = {};
    GREETINGS.forEach(function (g) {
      if (!g.w.every(function (w) { return byW[w]; })) return;
      if (g.q) {
        g.ja.concat(g.en).forEach(function (k) { GREETING_Q[k] = g.w; });
        return;
      }
      g.ja.forEach(function (k) { JA_GREETING[k] = g.w; JA_GREETING_IMP[k] = !!g.imp; });
      g.en.forEach(function (k) { EN_GREETING[k] = g.w; EN_GREETING_IMP[k] = !!g.imp; });
    });

    // 訳に出てこない語を探す。文型を読み切れずに落とした語を、黙って消さないための最後の確認
    var SAME_VERB = { alo: 'oto', oo: 'asuko', iko: 'komo', suke: 'laiko', nese: 'nijo', sonu: 'pikosu' };   // 規則で別の語に替わる語
    // 頭が痛くて眠れない・電車が遅れて間に合わない・友達が来なくて寂しい: 前の節の が の主語は、次の節の主語ではない（docs/proposals/036）
    var PRONOUN_W = { mi: 1, tu: 1, misu: 1, tusu: 1, lisu: 1 };
    function numberWords(w) { return /^(to|te|po|pe|so|se|ho|ja|pulu|kupulu)$/.test(w); }
    var CONTENT_H = { lisa: 1 };
    var STATE_JA = { tilete: 1, unupe: 1, tiluse: 1, sulite: 1, wuje: 1 };
    var FEEL_JA = { lonele: 1, sate: 1, ape: 1, kulate: 1, ane: 1, kawe: 1, enuke: 1, tisepo: 1, lemao: 1, moke: 1, sae: 1, jame: 1 };
    function noCarry(subj, ir) {
      if (!isAnimate(subj)) return !(ir.verb === 'pio' && ir.complement && !FEEL_JA[(ir.complement[ir.complement.length - 1] || {}).w]) || BODY_JA[subj[subj.length - 1].w];
      return !!(ir.complement && FEEL_JA[(ir.complement[ir.complement.length - 1] || {}).w] || FEEL_JA[ir.verb]);
    }
    var BODY_JA = { ita: 1, aia: 1, nosa: 1, pusaso: 1, peja: 1, teta: 1, ena: 1, oko: 1 };
    function missingJa(tokens, irs) {
      var seen = {};
      irs.forEach(function (ir) {
        generate(ir).concat(ir.conn ? [item(ir.conn)] : [], ir.sub ? [item(ir.sub)] : [], ir.answer ? [item(ir.answer)] : [], ir.call || []).forEach(function (it) {
          seen[it.w] = 1; if (/^aua /.test(it.w || '')) seen[it.w.slice(4)] = 1;
          if (it.gerund) seen[it.gerund] = 1;
          if (it.unknown) seen['?' + it.unknown] = 1;
        });
      });
      var out = [];
      tokens.forEach(function (t, ti) {
        var need = [];
        if (t.oc && seen[t.oc]) return;
        if (t.k === 'UNK') { if (!seen['?' + t.text]) out.push(t.text); return; }
        if (t.k === 'NUM' && t.n === 1 && seen.epule && seen.taima) return;   // 1日に3回
        if (t.s === '人' && !seen.mana && tokens[ti - 1] && /^NUM/.test(tokens[ti - 1].k)) return;   // 生徒が3人 → te punila
        if (t.k === 'NUM' || t.k === 'NUMC') { if (!numWords(t).every(function (w) { return seen[w]; })) out.push(t.s || String(t.n)); return; }
        if (t.k === 'V' && t.e.w === 'juo' && /^(いう|言う)$/.test(t.s || '') && tokens[ti - 1] && tokens[ti - 1].p === 'と') return;   // 〜という（訳さない）
        if (t.k === 'CAL' || t.k === 'TIME' || t.k === 'SPAN') { if (!t.items.every(function (w) { return seen[w.w || w]; })) out.push(t.s || '日付・時刻'); return; }
        if (!t.s) return;
        if (t.k === 'V' && t.e.w === 'topo' && tokens[ti - 1] && tokens[ti - 1].p === 'を' && tokens[ti - 2] && tokens[ti - 2].e && tokens[ti - 2].e.gerundV) return;   // 勉強をする
        if (t.e && t.e.w) need.push(t.e.gerundV && !seen[t.e.w] ? t.e.gerundV : t.e.w);
        if (t.gerundOf) need.push(t.gerundOf.w);
        if ((t.k === 'SUBC' || t.k === 'CONJ') && t.w && !(t.w === 'utilu' && seen.tote) && !(t.s === 'また' && seen.aki)) need.push(t.w);
        if (t.how && seen.wata) return;
        if (t.tags && t.tags.modal && !(t.tags.passMaybe && irs.some(function (x) { return x.passRead; }))) need.push(t.tags.modal);
        if (t.k === 'ADJ' && t.e.w === 'mene' && seen.moli && seen.tanute) need = [];   // 私より多くの本 → moli pupa tanute mi
        if (t.k === 'KOTO' || t.k === 'P' || t.k === 'YESNO' || t.w === 'kasolu' || (t.k === 'N' && t.e.w === 'sina' && (seen.sema || seen.aja))) need = [];
        // 〜てもいい（kani）
        if (t.k === 'ADJ' && t.e.w === 'kute' && (seen.kani || seen.nijo) && tokens[ti - 1] && tokens[ti - 1].p === 'も') need = [];
        var lost = need.some(function (w) { return !seen[w] && !(SAME_VERB[w] && seen[SAME_VERB[w]]) && !(t.tags && t.tags.ambig); });
        if (!lost && t.tags && t.tags.neg && !seen.no && !seen.nepi && !(seen.onuli && tokens.some(function (x) { return x.k === 'P' && /しか$/.test(x.p); }))) lost = true;
        if (lost) out.push(t.s);
      });
      return out;
    }
    function dropNote(list) { return '訳に入れられなかった語があります: ' + list.join('、'); }

    // 話しことばを、ふつうの形に直す（docs/proposals/030）。気持ち・親しさを表す文末（よ・ね・な・わ・の）は訳さない
    var PRED_END = '(?:だ|です|ます|ません|でした|ました|った|んだ|いた|した|きた|えた|けた|せた|てた|ねた|べた|めた|れた|見た|来た|寝た|出た|る|う|く|ぐ|す|つ|ぬ|ぶ|む|い|さい|か)';
    var FINAL_RE = new RegExp('(' + PRED_END + '|[一-鿿ァ-ヶー])(?:よね|よな|よ|ねえ|ねぇ|ね|なあ|なぁ|わよ|わね|わ|ぞ|ぜ|さ|のよ|のね)(?=[。！？!?]*$)');
    function endsWithWord(str, min) {   // 文末の よ・ね が、辞書の語の一部か（骨・狐 など）
      for (var n = Math.min(jaMax, str.length); n > min; n--) { var t = jaMap[str.slice(-n)]; if (t && !/^(P|COP|SUBC|CONJ|KA)$/.test(t.k) && !(t.tags && t.tags.endOnly)) return true; }
      return false;
    }
    // 連用形の一部から辞書形を探す（泳ぎ → 泳ぐ、使い → 使う、食べ → 食べる）
    function howVerb(k, st) {
      var I_TO_U = { 'い': 'う', 'き': 'く', 'し': 'す', 'ち': 'つ', 'に': 'ぬ', 'び': 'ぶ', 'み': 'む', 'り': 'る', 'ぎ': 'ぐ' };
      var c = [k + st + 'る', I_TO_U[st] ? k + I_TO_U[st] : '', st === 'し' ? k + 'する' : ''];
      for (var i = 0; i < c.length; i++) if (c[i] && jaMap[c[i]]) return c[i];
      return null;
    }
    // 決まった言い方を、辞書の語で言える形に直す（docs/proposals/032）
    var FOOD_N = 'コーヒー|お茶|紅茶|ビール|ワイン|お酒|酒|水|ジュース|牛乳|ミルク|ケーキ|お菓子|スープ|サラダ|果物|デザート|パン|アイスクリーム|クッキー|リンゴ|りんご|ご飯|ごはん';
    var V_U = '[うくすつぬぶむるぐ]';
    var JA_REWRITE = [
      [/^(?:ねえ|ねぇ|ねー|あの|あのう|あのー|えっと|ええと|ああ|あぁ|あー|あっ|へえ|へぇ|へー|まあ|まぁ|さあ|さぁ|ほら|おい|おーい|やあ|わあ|わぁ|うわ|うわあ|おお|おや|もしもし|なあ|えっ|え|あら|あれ|いやあ|はあ|よし|じゃあ|では|それでは|それじゃ|それじゃあ|おっと|ちょっと|ところで|さて|なんだ)[ー～っ]*[、,…]+/, ''],
      [/^(?:うん|ええ|そう|そうそう)[、,]/, 'はい、'], [/^(?:いや|ううん|いえ|いやいや)[、,]/, 'いいえ、'], [/^(はい|ええ|うん)[、,]?そうです$/, 'はい'],
      [/そうに見え(?=る|ます|た|ました|て)/g, 'そうだ〔見〕'], [/そうだ〔見〕(?:る|ます)/g, 'そうだ'], [/そうだ〔見〕(?:た|ました)/g, 'そうだった'], [/そうだ〔見〕/g, 'そうに見え'],
      [/の臭い(?=[がを])/g, 'の匂い'], [/良さそう/g, 'よさそう'],
      // 比べる言い方
      [new RegExp('(' + V_U + '|[ただ])(?:ほう|方)が(?!いい|良い|よい|よか|良か|よさ|よろし|まし)', 'g'), '$1ことがもっと'],
      [new RegExp('(' + V_U + ')より(?=[^もし])', 'g'), function (m, a, at, all) { return /[ァ-ヶー一-鿿]$/.test(all.slice(0, at)) || /[ぁ-ん]$/.test(all.slice(0, at)) && !/[はがをにのでと]$/.test(all.slice(0, at)) ? a + 'ことより' : m; }],
      [/の(?:ほう|方)が(?=[^、。])/g, 'がもっと'], [/(より.*)がもっと/, '$1が'], [/がもっと(.*より)/, 'が$1'], [/もっと(ずっと|はるかに|もっと|少し|ちょっと)/g, '$1'],
      // 食べに行く → 食べるために行く
      [/([一-鿿]{0,2}[ぁ-んー]{0,2})に(?=行[くっきかこけ]|来[るたてま]|出かけ|出掛け|出て|戻[るっり]|帰[るっり]|い[くっきか](?!る)|き[たて])/g, function (m, a) {
        for (var k = 0; k < a.length; k++) {
          var st = a.slice(k), hit = jaMap[st + 'ます'];
          if (!hit || hit.k !== 'V' || Object.keys(hit.tags || {}).length || own(jaMap, st) && jaMap[st].k === 'N' && !jaMap[st].e.gerundV) continue;
          var u = { 'い': 'う', 'き': 'く', 'し': 'す', 'ち': 'つ', 'に': 'ぬ', 'び': 'ぶ', 'み': 'む', 'り': 'る', 'ぎ': 'ぐ' }[st.slice(-1)];
          var c = [st + 'る', u ? st.slice(0, -1) + u : '', /し$/.test(st) ? st.slice(0, -1) + 'する' : ''].filter(function (x) { return x && own(jaMap, x) && jaMap[x].k === 'V' && jaMap[x].e === hit.e; })[0];
          if (c) return a.slice(0, k) + c + 'ために';
        }
        return m;
      }],
      [/([一-鿿々ァ-ヶー]{2,})に(?=行[くっきかこけ]|来[るたて]|出かけ|出掛け)/g, function (m, a) { return own(jaMap, a) && jaMap[a].k === 'N' && jaMap[a].e.gerundV && own(jaMap, a + 'する') ? a + 'するために' : m; }],
      // 泣き出す → 泣き始める、愛し合う → 互いに愛する
      [/([一-鿿][いきしちにびみりぎえけせてねべめれげ])出(し|す|さ|そ)/g, function (m, st, e) {
        if (own(jaMap, st + '出す') || /思い|作り|取り|見|抜け|飛び|逃げ|引き|言い|追い|送り|貸し|探し|乗り|切り|踏み|持ち|呼び|届け|申し/.test(st)) return m;
        return own(jaMap, st + 'ます') ? st + '始め' + ({ 'し': '', 'す': 'る', 'さ': '', 'そ': 'よ' })[e] : m;
      }],
      [/([一-鿿][いきしちにびみりぎえけせてねべめれげ]?)合([うっいわ])/g, function (m, st, e) {
        if (own(jaMap, st + '合う') || /^(似|付き|付|知り|取り|間に|出|見|試|話し|組み|触れ|釣り|向かい|隣り|掛け)$/.test(st)) return m;
        var hit = jaMap[st + 'ます'];
        if (!hit || hit.k !== 'V') return m;
        var last = st.slice(-1), row = { 'い': 'うわいっ', 'き': 'くかきい', 'し': 'すさしし', 'ち': 'つたちっ', 'び': 'ぶばびん', 'み': 'むまみん', 'り': 'るらりっ', 'ぎ': 'ぐがぎい' }[last];
        var ix = { 'う': 0, 'わ': 1, 'い': 2, 'っ': 3 }[e];
        if (row && own(jaMap, st.slice(0, -1) + row.charAt(0))) return '互いに' + st.slice(0, -1) + row.charAt(ix);
        return '互いに' + st + (e === 'う' ? 'る' : '');
      }],
      // そう言う → それを言う、そんなに〜ない → あまり〜ない
      [/(^|[はがもをにでと、])そう(?=言[っいわうえ]|思[っいわうえ]|考え|し(?!た[いが])[たてまなよ]|す[るれ]|感じ)/g, '$1それを'],
      [/(?:その|この|あの)ような|(?:そう|こう|ああ)(?:いう|いった|した)(?=[一-鿿ァ-ヶ]|こと|もの)|こういう|そういう|ああいう/g, 'そんな'],
      [/(?:そんなに|こんなに|あんなに)(?=.*(?:ない|ません|なかった)(?:です|と思う)?$)/, 'あまり'], [/そんなに|こんなに|あんなに/g, 'とても'],
      [/気が変わ(?=[るっり])/g, '考えが変わ'],
      // 嫌い・得意・苦手
      [/(?:が|は)(大)?嫌い(?=(?:だ|です|な(?![一-鿿ァ-ヶ]))?(?:けど|が|から|ので|$|か$|、))(?:だ|です|な)?/g, 'を$1嫌う'], [/(?:が|は)(大)?嫌い(?:だった|でした)/g, 'を$1嫌った'], [/(?:が|は)(大)?嫌い(?:では|じゃ)(ない|ありません)/g, 'を$1嫌わない'],
      [/大嫌/g, 'とても嫌'], [/嫌いな(?=[一-鿿ァ-ヶ])/g, '嫌う'], [/嫌いになった/g, '嫌い始めた'],
      [/得意(?=(?:だ|です|な|では|じゃ|に|$|か$))/g, '上手'], [/苦手(?=(?:だ|です|な|では|じゃ|$|か$))/g, '下手'],
      [/(?:残念ながら|残念なことに|悲しいことに|あいにく)、?/g, '〔不運〕'], [/(?:幸運にも|運よく|運良く|幸いにも|幸いなことに|幸い(?!な|だ|で))、?/g, '〔幸運〕'],
      // 天気予報によると… → 天気予報は…と言う
      [/^([^、はが]+?)に(?:よると|よれば)、?(.+?)(?:そうだ|そうです|らしい|とのことだ|とのことです|という|ということだ)?$/, '$1は$2〔と〕言う'],
      [new RegExp('^(' + FOOD_N + ')(?:を|は|でも)?(もう少し|もう1杯|もう一杯|もうひとつ)?(?:は)?(?:いかが|どう)(?:ですか|でしょうか)?$'), 'あなたは$1がもっと$2欲しいか'], [/がもっと欲しいか$/, function (m) { return m; }],
      [/いつも通り|いつもどおり/g, 'いつものように'], [/どれくらい|どれぐらい|どのくらい|どのぐらい|どれだけ/g, '〔量〕'],
      // 決まり文句の言いかえ（続き）
      [/(て|で)くれ(?:よ|ね|よね)?$/, '$1ください'], [/(て|で)(?:よ|ね|よね|くださいな)$/, '$1'], [/だろ$/, 'だろう'],
      [/今まで(?:に|は|も)?/g, '〔今迄〕'], [/いつまでも/g, 'ずっと'], [/いつものように/g, 'いつも'], [/どのように/g, 'どう'],
      [/(子供|子ども|こども|学生|大学生|高校生|中学生|小学生|赤ん坊|赤ちゃん|少年|少女|若者)の(?:頃|ころ|時|とき)(?=[はに、も]|$)/g, '$1だった時'],
      [/([いたるうくすつむぶぬぐの])(?:頃|ころ)(?=[はに、]|$)/g, '$1時'], [/(?:しばらく|暫く)(?:の間)?/g, '〔暫〕'], [/(?:長い?間|長いこと|長時間|長年)(?!の)に?/g, '〔長〕'],
      [/(病気|風邪|雨|雪|風|台風|嵐|事故|怪我|けが|渋滞|霧|暑さ|寒さ)のため(?=、|、?[一-鿿])/g, '$1〔故〕'], [/の(?:せい|おかげ)で/g, '〔故〕'], [/のおかげ(?=だ|です|$)/g, 'のおかげである'],
      [/([0-9０-９一二三四五六七八九十]+[年分])(?=(?:も|は)?かか[っるり])/g, '$1間'],
      [/より先に/g, 'の前に'], [/(^|[^のかり行])先に(?=[一-鿿])/g, '$1初めに'],
      [/([がも])いたい/g, '$1痛い'], [/背が(?=[高低])/g, ''], [/身長が(?=[高低])/g, ''], [/本日/g, '今日'], [/老人/g, '年配の人'], [/(^|[^お])けが(?=[をはも]|人|し[たてな])/g, '$1怪我'], [/おばけ/g, '幽霊'],
      [/最高の(?=[一-鿿ァ-ヶ])/g, '一番良い'], [/最高(?=(?:だ|です)|$)/g, '一番良い'], [/([0-9〇一二三四五六七八九十]+)(?:歳|才|つ|年)(?:も)?年上/g, '$1年間古い'], [/([0-9〇一二三四五六七八九十]+)(?:歳|才|つ|年)(?:も)?年下/g, '$1年間若い'], [/年上/g, '古い'], [/年下/g, '若い'], [/こっち/g, 'ここ'], [/そっち/g, 'そこ'], [/あっち/g, 'あそこ'],
      [/を自慢(?:に)?し(?:ている|ています|てる)/g, 'を誇りに思っている'], [/が自慢だ|が自慢です/g, 'を誇りに思っている'], [/と(?:強く|固く)?確信し/g, 'と信じ'],
      [/事(?=じゃ|では|な[のい]|、|や|ばかり|だけ|ができ)/g, 'こと'], [/([この]の|そんな|どんな|大切な|大事な|重要な)こと(?=[はをがもに])/g, '$1もの'],
      [/立ち去([らりるれろっ])/g, '去$1'], [/やり(?:終え|遂げ)/g, '終え'], [/取り違え/g, '間違え'],
      [/(いい|良い|よい|な|の)(?:所|ところ)(?=(?:だ|です|だった|でした)(?:よ|ね)?$)/g, '$1場所'], [/((?<!い)とこ|(?<!場)所|処)(?=(?:だ|です|だった|でした)$)/g, 'ところ'],
      [/今までに?(?=[^、]*(?:ない|なかった|ません)(?:でした)?$)/, 'まだ'], [/それ以来/g, 'その時から']
    ];
    // V た形・て形 → 辞書形（飲んだ → 飲む）
    function lemmaOf(w) { var h = jaMap[w]; return h && h.k === 'V' && h.e ? (/する$/.test(h.e.ja[0]) && /し[たて]$/.test(w) ? w.replace(/し[たて]$/, 'する') : h.e.ja.filter(function (j) { return j.charAt(0) === w.charAt(0); })[0] || null) : null; }
    var NUM_J = '(?:[0-9０-９〇一二三四五六七八九十百千万]+)', UNIT_J = '(?:年間|週間|日間|時間|分間|か月間?|ヶ月間?|キロメートル|キログラム|メートル|センチ|キロ|グラム|パーセント|ドル|ポンド|マイル|人|個|匹|冊|枚|台|本|頭|回|度|歳|才|円|年|日|分|秒|つ|杯|軒|km|kg|%|％)?';
    var NUM_UNIT = NUM_J + UNIT_J;
    var BOUND_RW = [
      [new RegExp('(?:少なくとも|最低(?:でも)?|せめて)(?:、)?(' + NUM_UNIT + ')(?:以上|は)?', 'g'), '〔上〕$1'], [new RegExp('(?:多くても|せいぜい|最大(?:で)?|長くても)(?:、)?(' + NUM_UNIT + ')(?:以下)?', 'g'), '〔下〕$1'],
      [new RegExp('(' + NUM_UNIT + ')以上', 'g'), '〔上〕$1'], [new RegExp('(' + NUM_UNIT + ')以下', 'g'), '〔下〕$1'], [new RegExp('(' + NUM_UNIT + ')未満', 'g'), '〔未〕$1'], [new RegExp('(' + NUM_UNIT + ')(?:を超える|を越える|より多くの)', 'g'), '〔超〕$1の'],
      [new RegExp('(?:約|およそ|おおよそ|だいたい|大体)(' + NUM_J + ')', 'g'), '〔約〕$1'], [new RegExp('(?:ほぼ|ほとんど)(' + NUM_J + ')', 'g'), '〔殆〕$1'],
      [new RegExp('(^|[^〕0-9０-９〇一二三四五六七八九十百千万])(' + NUM_J + UNIT_J.slice(0, -1) + ')(?:くらい|ぐらい|ほど|程度|ばかり)(?=[^、]|$)', 'g'), '$1〔約〕$2'],
      [new RegExp('(^|[^〕0-9０-９〇一二三四五六七八九十百千万])(' + NUM_UNIT + ')以内に', 'g'), '$1$2の中に']
    ];
    var TARI = /([ぁ-ん一-鿿ァ-ヶー]+?[ただ])り、?/g;
    // 読んだり書いたりできる・泳ぐことも走ることもできる → 読んで、書くことができる（docs/proposals/042）
    var tariShare = false;
    function verbFormOf(lemma, tag) { var f = verbForms(lemma).filter(function (x) { var k = Object.keys(x[1] || {}); return x[1] && x[1][tag] && k.length === 1; })[0]; return f ? f[0] : null; }
    function rewriteTari2(b) {
      var ko = /^(.*?)([ぁ-ん一-鿿ァ-ヶー]+)こと(?:も|と)([ぁ-ん一-鿿ァ-ヶー]+)こと(?:も|が)(でき.*)$/.exec(b);
      var w1 = null, pre = '', x;
      if (ko) {
        for (x = 0; x < ko[2].length; x++) if (verbLemmas()[ko[2].slice(x)]) { w1 = ko[2].slice(x); pre = ko[2].slice(0, x); break; }
        var te1 = w1 && verbFormOf(w1, 'te');
        if (te1) { tariShare = true; return ko[1] + pre + te1 + '、' + ko[3] + 'ことが' + ko[4]; }
        return b;
      }
      var m = /^(.*[ただ])り(?:も)?(でき|し(?![てた]|ま)|した(?=い|く|か[っろ]|ほうが|方が)|しまし(?=ょう)|してはい|しても|してい[いけ]|するな|するつもり|すること|する必要|するの|するべき|すべき)/.exec(b);
      if (!m || !/[ただ]り/.test(m[1])) return b;
      var head = m[1], cut = head.search(/[ただ]り、?(?!.*[ただ]り)/), tail = b.slice(m[0].length - m[2].length), last = head.slice(cut).replace(/^[ただ]り、?/, '');
      var lv = null, lk = 0;
      for (var k = last.length; k >= 2; k--) { lv = lemmaOf(last.slice(-k)); if (lv) { lk = k; break; } }
      if (!lv) return b;
      var te = last.slice(-lk).replace(/た$/, 'て').replace(/だ$/, 'で'), want = (verbForms(lv).filter(function (x) { return /ます$/.test(x[0]) && !/[てで]/.test(x[0].slice(1)); }).sort(function (p, q) { return p[0].length - q[0].length; })[0] || [])[0], no = verbFormOf(lv, 'neg'), v2;
      if (/^でき/.test(tail)) v2 = lv + 'ことが' + tail;
      else if (/^して/.test(tail)) v2 = te + tail.slice(2);
      else if (/^する/.test(tail)) v2 = lv + tail.slice(2);
      else if (/^すべき/.test(tail)) v2 = lv + tail.slice(1);
      else if (/^した(?:ほう|方)が/.test(tail)) v2 = last.slice(-lk) + tail.slice(2);
      else if (/^し(?:な[いくけきか]|ません)/.test(tail)) v2 = no && /ない$/.test(no) && !/^しません/.test(tail) ? no.slice(0, -2) + tail.slice(1) : null;
      else v2 = want ? want.slice(0, -2) + tail.slice(1) : null;
      if (!v2) return b;
      tariShare = true;
      return head.slice(0, cut + 1).replace(/たり、?/g, 'て').replace(/だり、?/g, 'で').replace(/た$/, 'て').replace(/だ$/, 'で') + '、' + last.slice(0, -lk) + v2;
    }
    // 京都に行ってお寺を見たい: たい・つもり・なければならない・できる は、て でつないだ前の動詞にもかかる（docs/proposals/042）
    function shareModality(irs) {
      for (var i = irs.length - 2; i >= 0; i--) {
        var a = irs[i], b = irs[i + 1];
        if (!a.te || b.conn !== 'e' || b.sub || !a.verb || a.verb === 'pio' || a.neg || a.aspect || a.tense && a.tense !== b.tense || a.subjGa || a.passRead || a.benefitTo || a.imperative || a.itSubj) continue;
        if (tariShare && b.verb === 'pio' && b.subject && b.subject[0].gerund) {
          var two = [item(a.verb + 'na', { gerund: a.verb })].concat(a.object || [], [].concat.apply([], a.pps || []), [item('e')], b.subject);
          if (a.subject && b.complement && b.complement.length === 1 && b.complement[0].w === 'suke') { b.verb = 'laiko'; b.subject = a.subject; b.object = two; b.complement = null; }
          else if (a.subject && b.complement && b.complement.length === 1 && /^(sukile|kute)$/.test(b.complement[0].w)) { b.subject = a.subject; b.pps = [[item('atute')].concat(two)].concat(b.pps || []); }
          else b.subject = two;
          b.conn = a.conn; b.sub = a.sub; irs.splice(i, 1); continue;
        }
        if (tariShare && !a.subject && b.subject) a.subject = b.subject;
        if (!tariShare && !MODAL_SHARE[a.verb] && !(TRANS_W[a.verb] && a.object && a.object[0] && !/^(leso|tumupo|naso|luso|poko|alo)$/.test(a.verb)) || a.advs.some(function (x) { return /^(kani|masi|sati|mei)$/.test(x.w); }) || b.subject && a.subject && b.subject[0].w !== a.subject[0].w) continue;
        var tw = b.verb === 'wonuto' && b.object ? b.object.findIndex(function (x, y) { return x.w === 'tote' && (b.object[y + 1] || {}).gerund; }) + 1 : 0;   // tu tote komona e elupona（来て手伝ってほしい）
        var g = b.object && b.object[tw], mod = b.advs.filter(function (x) { return /^(kani|masi|sati)$/.test(x.w); })[0];
        if ((b.verb === 'wonuto' || b.verb === 'pulao') && g && g.gerund && (!b.neg || tariShare)) {
          var before = [item(a.verb + 'na', { gerund: a.verb })].concat(a.complement || [], a.object || [], [].concat.apply([], a.pps || []), a.extra || []);
          var wp = b.wantDflt ? (a.pps || []).findIndex(function (pp) { return pp[0] && pp[0].w === 'tote' && isAnimate(pp.slice(1)); }) : -1;   // 彼に来て手伝ってほしい
          if (wp >= 0) { b.object = a.pps[wp].slice(1).concat(b.object.slice(tw - 1)); tw = a.pps[wp].length; a.pps.splice(wp, 1); before = [item(a.verb + 'na', { gerund: a.verb })].concat(a.complement || [], a.object || [], [].concat.apply([], a.pps || []), a.extra || []); }
          b.object = b.object.slice(0, tw).concat(before, [item('e')], b.object.slice(tw));
          b.subject = b.subject || a.subject; b.advs = (a.advs || []).concat(b.advs); b.conn = a.conn; b.sub = a.sub; b.te = false;
          irs.splice(i, 1);
        } else if (mod && b.neg && !tariShare && mod.w !== 'kani' || b.neg && b.imperative && !tariShare) {
          b.pps = (b.pps || []).concat([[item('aputi'), item(a.verb + 'na', { gerund: a.verb })].concat(a.complement || [], a.object || [], [].concat.apply([], a.pps || []))]);
          b.subject = b.subject || a.subject; b.advs = (a.advs || []).concat(b.advs); b.conn = a.conn; b.sub = a.sub;
          irs.splice(i, 1);
        } else if (mod && !(b.neg && !tariShare) && (mod.w !== 'kani' || tariShare || !b.tense)) {
          a.advs = [item(mod.w)].concat(a.advs || []); a.neg = b.neg;
          if (b.imperative) a.imperative = true;
          a.shared = true;
        } else if (b.neg && tariShare) { a.neg = true; if (b.imperative) a.imperative = true; }
      }
      return irs;
    }
    var MODAL_SHARE = {};
    ('loto ito liko puo kako sino toko juo waso kuleno kuko sutuko oo sio kio jejo asuko seno apelo kuloso puto teko lesuno wako mato tituso suwimo piliso kipo iko komo letulo enato mito woko elupo tulao oko sito tato lano puleo oto akamo topo tupapo lepo pao__ popo soko katapo miko laio tanuso').split(' ').forEach(function (w) { MODAL_SHARE[w] = 1; });
    // 食べなくなった・寒くなくなった・お金がなくなった → もう食べない・もう寒くない（docs/proposals/042）
    function rewriteNakunaru(b) {
      b = b.replace(/([てで])(行|来)った(?=(?:ほう|方)が)/, '$1、$2った');
      b = b.replace(/([ぁ-ん一-鿿ァ-ヶー]+)なくな(?:った|りました|ってしまった|ってしまいました)(?=[。、]|$|ので|から|と)/, function (m, h) {
        for (var x = 0; x < h.length; x++) if (jaMap[h.slice(x) + 'ない'] && jaMap[h.slice(x) + 'ない'].tags && jaMap[h.slice(x) + 'ない'].tags.neg) return h.slice(0, x) + 'もう' + h.slice(x) + 'ない';
        return m;
      });
      b = b.replace(/((?:お金|時間|水|食べ物|米|薬|元気|仕事|自信|興味))がなくなった/, 'もう$1がない').replace(/がなくなった/, 'が消えた').replace(/がなくなりました/, 'が消えました');
      return b;
    }
    function rewriteTari(b) {
      // 食べたり飲んだりした → 食べて飲んだ（docs/proposals/033）
      var m = /^(.*[ただ])り(?:も)?(する|した|している|していた|します|しました|しています|していました|して)/.exec(b);
      if (!m || !/[ただ]り/.test(m[1])) return b;
      var head = m[1], cut = head.search(/[ただ]り、?(?!.*[ただ]り)/), rest = b.slice(m[0].length);
      var last = head.slice(cut).replace(/^[ただ]り、?/, ''), firsts = head.slice(0, cut + 1).replace(/たり、?/g, 'て').replace(/だり、?/g, 'で').replace(/た$/, 'て').replace(/だ$/, 'で');
      var lv = null, lk = 0;
      for (var k = last.length; k >= 2; k--) { lv = lemmaOf(last.slice(-k)); if (lv) { lk = k; break; } }
      if (!lv) return b;
      var end = /^(した|しました|していた|していました)$/.test(m[2]) ? last.slice(-lk) : m[2] === 'したい' ? null : m[2] === 'して' ? last.slice(-lk).replace(/た$/, 'て').replace(/だ$/, 'で') : m[2] === 'するのが' ? lv + 'のが' : lv;
      return end === null ? b : firsts + last.slice(0, -lk) + end + rest;
    }
    // どこに行っても・誰が来ても・何を言っても → すべての場所に行っても・誰でもが来ても（docs/proposals/033）
    function rewriteWhTemo(b) {
      return b.replace(/^(.*?)(どこ|誰|何|いつ|どんなに|いくら)(に|へ|で|が|を|と|から)?([^、はが]*?[てで]も)(?=、|.)/, function (m, pre, w, p, v, at, all) {
        if (/^(でも|ても)$/.test(v) || /まで/.test(v) || /^も/.test(v) || !/(?:[っいしきえけせてねべめれぎじちびみりん見来着寝出似]て|んで|くて|く)も$/.test(v) && !/で$/.test(v.slice(0, -1))) return m;
        if (/^(いい|よい|良い|かまわない|構わない)/.test(all.slice(m.length))) return m;
        if (w === 'どこ') return pre + 'すべての場所' + (p || 'に') + v;
        if (w === 'いつ') return pre + 'いつも' + v;
        if (w === 'どんなに' || w === 'いくら') return p ? m : pre + 'とても' + v;
        return pre + (w === '誰' ? '〔任人〕' : '〔任物〕') + (p || 'を') + v;
      });
    }
    // 話し言葉の終わり方・つなぎ方（docs/proposals/033）
    var E_TO_U = { 'え': 'うい', 'け': 'くき', 'せ': 'すし', 'て': 'つち', 'ね': 'ぬに', 'べ': 'ぶび', 'め': 'むみ', 'れ': 'るり', 'げ': 'ぐぎ' };
    function rewriteTalk(b, q) {
      b = b.replace(/なの(?:よね|よ|ね|さ)$/, 'だ').replace(/([うくすつぬぶむぐるたい])の(?:よね|よ|ね|さ)$/, '$1').replace(/(から)(?:ね|な|さ|よ)$/, '$1');
      b = b.replace(/(もの|好き|同じ|きれい|[一-鿿ァ-ヶー])(?:よね|よ|ね)$/, '$1だ').replace(/(今日|明日|昨日|今|後|前|が|は)ね、/g, '$1、').replace(/([一-鿿ァ-ヶー])ね、/g, '$1は');
      if (q) b = b.replace(/([たるいうくすつぬぶむぐ])かい$/, '$1か').replace(/(?:なん|の|つもり)だい$/, function (m) { return m.replace(/だい$/, 'ですか'); }).replace(/んでしょう?$/, 'か');
      // トムって背が高い → トムは（言って・待って などの て形は除く）
      b = b.replace(/^([^、はがをにで]*[一-鿿ァ-ヶー])って、?(?=.)(?![るたいまなおみくかもはあし]|言|い[うっわい]|思|話|呼|聞|書|名)/, function (m, a) { for (var k = 1; k <= 4 && k <= a.length; k++) { var h = jaMap[a.slice(-k) + 'って'] || jaMap[a.slice(-k) + 'った']; if (h && h.k === 'V') return m; } return a + 'は'; });
      b = b.replace(/^([^、はがをにで]*[一-鿿ァ-ヶー])なんて、?(?=.)/, '$1は');
      // 遊んでばかりいる → いつも遊んでいる、文句ばかり言う → 文句だけ言う
      b = b.replace(/([^、はがをに]+[てで])ばかりい(?=[るたま])/, 'いつも$1い').replace(/([一-鿿ァ-ヶー])ばかり(?:を)?(?=[一-鿿])/, '$1だけを');
      b = b.replace(/(い|の|た|る)(?:ころ|頃)(?=[はにもの、か]|$)/g, '$1時').replace(/(い|の|た|る|な)ところ(?=[にへがをまか]|で(?!す|し|は|も))/g, '$1場所').replace(/([0-9０-９]+)の時/g, '$1歳の時');
      b = b.replace(/たいへん(?=[一-鿿ぁ-ん])/g, 'とても').replace(/たまたま、?/g, '偶然').replace(/しておか(?=な)/g, 'し').replace(/のは間違い(?:が)?ない/g, 'のは確かだ').replace(/おれ(?=たち|が|は|の|も|に)/g, '俺').replace(/おまえ/g, 'お前');
      b = b.replace(/(今日|明日|昨日|今夜|今朝|来週|来月|来年|先週|先月|去年)(?=[一-鿿ァ-ヶ])(?!中|以|頃|間|夜|朝|晩|[0-9])/g, function (m, d, at, all) { return jaMap[d + all.charAt(at + d.length)] ? m : d + '、'; });
      // 約束を守れ → 守りなさい
      if (!q) b = b.replace(/([一-鿿]+[ぁ-ん]{0,2}?)([えけせてねべめれげ])よ?$/, function (m, a, e) { for (var k = 0; k < a.length; k++) { var h = jaMap[a.slice(k) + E_TO_U[e].charAt(0)]; if (jaMap[a.slice(k) + e]) return m; if (h && h.k === 'V' && !Object.keys(h.tags || {}).length) return a + E_TO_U[e].charAt(1) + 'なさい'; } return m; });
      return b;
    }
    function rewriteBetter(b) {
      if (!/[はが]/.test(b)) b = b.replace(/^誰でも、?(?=.)/, '〔任人〕は');
      // 食べてもむだだ → 食べることは役に立たない、手伝ってくれてありがとう → 手伝うことのために感謝する
      b = b.replace(/^(.*?)([^、はがをにへで]+[てで])も(?:無駄|むだ|仕方(?:が)?ない|しかた(?:が)?ない|しょうがない)(?:だ|です)?$/, function (m, pre, v) { var l = lemmaOf(v); return l ? pre + l + 'ことは役に立たない' : m; });
      b = b.replace(/^(.*?)([^、はがをにで]+[てで])(?:くれて|くださって)、?(?:ありがとう(?:ございます|ございました)?|感謝します)$/, function (m, pre, v) { var l = lemmaOf(v); var no = pre.match(/^(?:君は|あなたは)?(.*のに)、?(.*)$/), hd = no ? '君は' + no[1] + '、' : ''; if (no) pre = no[2]; return l ? hd + '私はあなたに' + pre + l + 'ことのために感謝する' : m; });
      b = b.replace(/^(.*?[てで])(?:ごめん(?:なさい|ね)?|すみません(?:でした)?|申し訳ありません(?:でした)?|申し訳ない)$/, function (m, v) { var w = v.replace(/て$/, 'た').replace(/で$/, 'だ'); for (var k = w.length; k >= 2; k--) if (jaMap[w.slice(-k)] && jaMap[w.slice(-k)].k === 'V') return 'すみません、' + w; return m; });
      return b;
    }
    // 日常文の取りこぼし（docs/proposals/034）
    var isNounJa = function (x) { var h = own(jaMap, x) ? jaMap[x] : null; return h ? h.k === 'N' && !timeNounKind([item(h.e.w)]) : /^[ァ-ヶー]{2,}$/.test(x); };
    var DRINK_JA = '[^、。はが]*(?:ジュース|茶)|水|お茶|コーヒー|紅茶|牛乳|ミルク|ビール|酒|お酒|ワイン|ジュース|スープ';
    // 十五分おきに → 時の語（epule pa pulu pe minuta）
    function everyJa(a) {
      var m = /^([0-9０-９]+|[一二三四五六七八九十]+)(分|時間|日|週間|か月|年)/.exec(a), U = { '分': 'minuta', '時間': 'ula', '日': 'teia', '週間': 'wika', 'か月': 'monata', '年': 'ila' };
      if (!m || !byW.epule) return null;
      var n = m[1].replace(/[０-９]/g, function (d) { return String.fromCharCode(d.charCodeAt(0) - 0xFEE0); });
      if (!/^[0-9]+$/.test(n)) { var p = n.split('十'), K = ' 一二三四五六七八九'; n = p.length > 1 ? (p[0] ? K.indexOf(p[0]) : 1) * 10 + (p[1] ? K.indexOf(p[1]) : 0) : K.indexOf(n); }
      var key = '〔毎' + n + U[m[2]] + '〕';
      if (!jaMap[key]) addJa(key, { k: 'TIME', items: ['epule'].concat(+n === 1 ? [] : numberToLogi(+n), [U[m[2]]]) });
      return key;
    }
    ['自由', '困難', '貧乏', '無駄'].forEach(function (j) { var e = lexicon.filter(function (x) { return x.pos === 'noun' && x.ja.indexOf(j) >= 0; })[0]; if (e) addJa('〔' + j + '〕', { k: 'N', e: e }); });
    // 持ってくる・連れてくる → pulino（bring）
    if (byW.pulino) [['くる', {}], ['くるよ', {}], ['きた', { past: true }], ['きて', { te: true }], ['きます', {}], ['きました', { past: true }], ['こない', { neg: true }], ['こなかった', { neg: true, past: true }], ['きません', { neg: true }],
      ['きませんでした', { neg: true, past: true }], ['きてください', { imp: true, polite: true, endOnly: true }], ['きてくれ', { imp: true, endOnly: true }], ['こよう', { hort: true, endOnly: true }], ['きましょう', { hort: true, endOnly: true }],
      ['きたい', { aux: 'wonuto' }], ['こい', { imp: true, endOnly: true }], ['きなさい', { imp: true, endOnly: true }], ['くれば', { cond: true }], ['きたら', { cond: true }]].forEach(function (x) {
        ['持って', '連れて'].forEach(function (p) { [x[0], x[0].replace(/^[くきこ]/, '来')].forEach(function (y) { jaMap[p + y] = { k: 'V', e: byW.pulino, tags: x[1] }; }); });
      });
    if (byW.tulue && !own(jaMap, '本当')) addJa('本当', { k: 'ANA', e: byW.tulue });
    if (byW.jame) addJa('〔晩〕', { k: 'ADJ', e: byW.jame, tags: {} });
    if (byW.kipo && byW.wonuto) [['あげたい', {}], ['あげたかった', { past: true }], ['あげたくない', { neg: true }], ['あげたくなかった', { neg: true, past: true }]].forEach(function (x) { jaMap[x[0]] = { k: 'V', e: byW.kipo, tags: Object.assign({ aux: 'wonuto' }, x[1]) }; });
    addJa('〔思〕', { k: 'N', e: byW.sina, items: words(['sina', 'ta', 'mi', 'pasu', 'omo', 'ta']) });
    if (byW.wika && byW.teia) addJa('何曜日', { k: 'CAL', kind: 'weekday', items: ['wata', 'wika', 'teia'], s: '何曜日' });
    if (byW.kuloke) ['混雑していて', '混雑してて', '混雑して'].forEach(function (x) { jaMap[x] = { k: 'ADJ', e: byW.kuloke, tags: { te: true } }; });
    if (byW.awope) jaMap['〔大変〕'] = { k: 'ANA', e: byW.awope };
    if (jaMap['いつ']) addJa('〔何時〕', Object.assign({}, jaMap['いつ']));
    if (byW.epule) [['私たち', 'misu'], ['彼ら', 'lisu'], ['あなたたち', 'tusu']].forEach(function (p) { if (byW[p[1]]) addJa('〔' + p[0] + '全員〕', { k: 'N', e: byW[p[1]], items: words(['epule', p[1]]) }); });   // 私たちはみんな → epule misu（docs/proposals/048）
    if (byW.awa) addJa('〔誰も〕', { k: 'N', e: byW.awa });
    if (byW.aja) addJa('〔何も〕', { k: 'N', e: byW.aja });
    if (byW.noka) addJa('〔無〕', { k: 'N', e: byW.noka });
    if (byW.imike) addJa('〔独〕', { k: 'ANA', e: byW.imike });
    if (byW.ane) [['〔怒〕', byW.ane], ['〔驚〕', byW.sulise], ['〔濡〕', byW.wete], ['〔破〕', byW.tolune], ['〔太〕', byW.pake], ['〔乾〕', byW.tulaie], ['〔酔〕', byW.tupune], ['〔妊娠〕', byW.pupeke], ['〔婚約〕', byW.ename], ['〔破産〕', byW.panuke], ['〔独立〕', byW.imike], ['〔絶滅〕', byW.epese], ['〔錆〕', byW.lusupe]].forEach(function (x) { if (x[1]) addJa(x[0], { k: 'CHG', e: x[1], tags: { past: true } }); });
    // 健康に悪い・危険に気づく・自由に慣れる: 「健康に」は、様子（健康的に）ではなく名詞 + に（docs/proposals/062）
    var NOUN_NA = {};
    lexicon.forEach(function (e) { if (e.pos === 'adj') (e.ja || []).forEach(function (j) { if (/..な$/.test(j)) NOUN_NA[j.slice(0, -1)] = null; }); });
    lexicon.forEach(function (e) { if (e.pos === 'noun') (e.ja || []).forEach(function (j) { if (NOUN_NA[j] === null) { NOUN_NA[j] = e; addJa('〔' + j + '〕', { k: 'N', e: e }); } }); });
    var NOUN_NA_W = Object.keys(NOUN_NA).filter(function (k) { return NOUN_NA[k]; }).sort(function (a, b) { return b.length - a.length; }).join('|');
    if (byW.lelike) if (byW.lipe) addJa('〔備〕', { k: 'ANA', e: byW.lipe });
    if (byW.olusi) addJa('〔又〕', { k: 'ADV', e: byW.olusi });
    if (byW.eme) ['空っぽ', 'からっぽ', 'カラッポ'].forEach(function (x) { addJa(x, { k: 'ANA', e: byW.eme }); });
    addJa('〔ほっと〕', { k: 'ANA', e: byW.lelike });
    if (byW.uteme) addJa('〔失業〕', { k: 'ANA', e: byW.uteme });
    if (byW.osele) addJa('〔太過〕', { k: 'ANA', e: byW.osele });
    var COLOR_I = { '青': '青', '白': '白', '黒': '黒', '赤': '赤', '黄色': '黄色', '茶色': '茶色' };
    var COLOR_RE = '青|白|黒|赤|黄色|茶色|緑|紫|灰色|ピンク';
    // 形容動詞の語幹: 静かなら → 静かであるなら、静かだけど → 静かだが（docs/proposals/037）
    var NA_RE = lexicon.reduce(function (a, e) { if (e.pos === 'adj') e.ja.forEach(function (j) { if (/..な$/.test(j)) a.push(j.slice(0, -1)); }); return a; }, []).sort(function (a, b) { return b.length - a.length; }).join('|');
    // 基本の形の抜け（docs/proposals/047）
    var NAI_T = '(ない|なかった|ありません|ありませんでした|ないです|なかったです)';
    var naiJa = function (x) { return { 'ないです': 'ない', 'なかったです': 'なかった' }[x] || x; };
    var pastJa = function (v) { var l = lemmaOf(v); return l && verbFormOf(l, 'past'); };
    // 滅多に〜ない → 滅多に + 肯定（laleti は、それだけで「滅多に〜ない」）
    var affJa = function (v) {
      var ga = /^(.+(?:が|は))(ない|なかった|ありません|ありませんでした)$/.exec(v);
      if (ga) return ga[1] + (/た$|でした$/.test(ga[2]) ? 'あった' : 'ある');
      for (var k = 0; k < v.length - 1; k++) {
        var w = v.slice(k).replace(/ません$/, 'ます').replace(/ませんでした$/, 'ました'), h = jaMap[v.slice(k)] || jaMap[w], l = h && h.k === 'V' && lemmaOf(jaMap[v.slice(k)] ? v.slice(k) : w);
        if (l) return v.slice(0, k) + (/(なかった|でした)$/.test(v) ? verbFormOf(l, 'past') || l : l);
      }
      return null;
    };
    var taiJa = function (v) { for (var k = 0; k < v.length - 1; k++) { var l = lemmaOf(v.slice(k)); if (l) { var f = verbForms(l).filter(function (x) { return /ます$/.test(x[0]); }).sort(function (p, q) { return p[0].length - q[0].length; })[0]; return f ? v.slice(0, k) + f[0].replace(/ます$/, 'たく') : null; } } return null; };
    // 訳の正しさの点検 第1回（docs/review/translation_check_v051.md）で見つかった、意味の変わる誤り（docs/proposals/048）
    // 訳の正しさの点検 第2回（docs/review/translation_check_v062.md）で見つかった誤り（docs/proposals/058）
    var KIN58 = '(?:お?父さん|お?母さん|父|母|兄|姉|弟|妹|祖父|祖母|妻|夫|息子|娘|先生|社長|部長|課長|上司|友達|友人|彼女|彼ら|彼|みんな|皆|両親|[ァ-ヶー]{2,}(?:さん|くん|君)?|[一-鿿]{1,3}さん)';
    var THIS58 = '(?:私の|僕の|彼の|彼女の|うちの)?';
    var N48 = '[^、。はがをにでとも]+?', CNT48 = '[0-9０-９一二三四五六七八九十百]+(?:台|冊|個|本|枚|匹|頭|人|杯|羽|軒|足|着|つ|通|皿|袋|箱|切れ|脚|膳)';
    // 人を指す名詞か（犬・猫などの動物は含めない）
    function human58(e) { var it = headItemsOf(e), w = (it[it.length - 1] || {}).w, x = byW[w]; return isAnimate(it) && !(x && /^(dog|cat|bird|mosquito|snake|bee|lion|tiger|wolf|bear|horse|cow|pig|monkey|mouse|rat|animal|insect|fish|shark)$/.test(x.en[0])); }
    // 払わなくてもいい人・急がなくてもいいので: 文の途中では 払う必要はない と読む（docs/proposals/059）
    function noNeed59(m, st) {
      for (var k = 0; k < st.length; k++) {
        var h = jaMap[st.slice(k) + 'なくて'];
        if (h && h.k === 'V' && h.tags && h.tags.neg && h.e) { var l = h.e.ja.filter(function (j) { return j.charAt(0) === st.charAt(k); })[0]; if (l) return st.slice(0, k) + l + '必要はない'; }
      }
      return m;
    }
    // 〜て の形から、辞書形を作る（言って → 言う）。docs/proposals/060
    function dictOf60(te) {
      for (var k = 0; k < te.length - 1; k++) {
        var h = jaMap[te.slice(k)];
        if (h && h.k === 'V' && h.tags && h.tags.te && !h.tags.neg && h.e) { var l = h.e.ja.filter(function (j) { return j.charAt(0) === te.charAt(k); })[0]; if (l) return te.slice(0, k) + l; }
      }
      return null;
    }
    function isN60(x) { var e = jaMap[x]; return !!e && e.k === 'N'; }
    var UNIT60 = '(?:時間|週間|日|分|年|か月|ヶ月|カ月|秒)(?:間)?';
    // 行こう → 行く、食べよう → 食べる、しよう → する（意志の形から辞書の形へ）
    // ます の前の形から た形を作る: 着き→着いた・帰り→帰った（docs/proposals/063）
    function taOf63(a, b) {
      if (a === '行' && b === 'き') return 'った';
      if (/^[見着借起降落足過来出]$/.test(a) && (b === '' || a !== '着' && /[きりち]/.test(b))) return b + 'た';
      return { い: 'った', き: 'いた', ぎ: 'いだ', し: 'した', ち: 'った', に: 'んだ', び: 'んだ', み: 'んだ', り: 'った' }[b] || b + 'た';
    }
    function volOf61(v) {
      if (/しよう$/.test(v)) return v.slice(0, -3) + 'する';
      if (/来よう$/.test(v)) return v.slice(0, -2) + 'る';
      var u = { お: 'う', こ: 'く', ご: 'ぐ', そ: 'す', と: 'つ', の: 'ぬ', ぼ: 'ぶ', も: 'む', ろ: 'る' }[v.charAt(v.length - 2)], w = /よう$/.test(v) ? v.slice(0, -2) + 'る' : u && v.slice(0, -2) + u;
      if (!w) return null;
      for (var k = Math.min(w.length, 6); k > 1; k--) { var t = jaMap[w.slice(-k)]; if (t && t.k === 'V') return w; }
      return null;
    }
    // 立っていられない → 立つことができない（て形 → 辞書の形）
    function dicOfTe62(x) {
      for (var k = 0; k < x.length - 1; k++) {
        var t = jaMap[x.slice(k)]; if (!(t && t.k === 'V' && t.e && t.tags && t.tags.te)) continue;
        for (var i = 0; i < (t.e.ja || []).length; i++) { var d = t.e.ja[i]; if (jaMap[d] && jaMap[d].k === 'V' && d.charAt(0) === x.charAt(k)) return x.slice(0, k) + d; }
        return null;
      }
      return null;
    }
    // ひらがなの切れ端が残っていた形（とき・まま・ところ・よう・あと・ほう・なんて など）を、知っている言い方にする（docs/proposals/061）
    // 道具の「で」（ペンで書く）は、場所の「で」（atute）ではなく、英語の with と同じ witute（docs/proposals/062）
    var TOOL_JA = '(?:ボール|万年)?ペン|鉛筆|えんぴつ|色鉛筆|チョーク|クレヨン|筆|ブラシ|歯ブラシ|消しゴム|定規|ナイフ|包丁|はさみ|ハサミ|鋏|のこぎり|ノコギリ|斧|おの|剣|刀|槍|やり|銃|ピストル|弓|矢|(?:お)?箸|フォーク|スプーン|さじ|ストロー|手|両方の手|両手|右手|左手|素手|片手|指|親指|人差し指|肘|膝|足|両方の足|両足|歯|舌|目|両目|耳|唇|拳|こぶし|頭|ハンマー|金づち|かなづち|ドライバー|スパナ|レンチ|ペンチ|ドリル|シャベル|スコップ|ほうき|モップ|雑巾|ぞうきん|タオル|布|ハンカチ|紙|ティッシュ|スポンジ|石鹸|石けん|せっけん|シャンプー|洗剤|針|糸|ミシン|ロープ|縄|紐|ひも|鎖|テープ|のり|接着剤|釘|くぎ|ねじ|鍵|カギ|かぎ|棒|杖|つえ|石|バット|ラケット|ボール|おもちゃ|人形|網|釣り竿|望遠鏡|双眼鏡|顕微鏡|虫眼鏡|拡大鏡|カメラ|スマホ|スマートフォン|パソコン|コンピューター?|電卓|計算機|そろばん|ミキサー|アイロン|マッチ|ライター|懐中電灯|(?:クレジット)?カード|現金|小切手|笑顔|(?:[^、。はがをにでと]{1,6}[なのい])?声|涙|毛布|傘|道具|機械|武器';
    var TOOL_RE = new RegExp('(^|[、。はがもをのなにいたるとて])(' + TOOL_JA + ')で(?=[、]?[一-鿿ァ-ヶぁ-んA-Za-z0-9])(?!(?:す[。よねがかけ]?|す$|す(?=よ|か|ね|が|け)|し[たょ]|あ[るっりろ]|は|も|の|ない|なく|なかっ|い[いけ]|よ[かい]|十分|いっぱい|一杯|大丈夫|作[らりるっ]|でき|出来))', 'g');
    function passTo62(m, h, a, b, v, t) {
      var ichi = /^(?:与え|割り当て|教え|見せ)$/.test(v), te = ichi ? 'て' : { 送: 'って', 渡: 'して', 贈: 'って', 手渡: 'して', 支払: 'って' }[v], ta = ichi ? 'た' : te.replace('て', 'た'), ru = ichi ? 'る' : { 送: 'る', 渡: 'す', 贈: 'る', 手渡: 'す', 支払: 'う' }[v];
      return h + '誰かが' + a + 'に' + b + 'を' + v + (/^(?:た|ました)$/.test(t) ? ta : /^て/.test(t) ? te + 'いる' : ru);
    }
    // 〜のは X だ（強調の文）: 目的語・主語・時・場所のどれを取り立てているかで、名詞の節か、ふつうの語順に直す（docs/proposals/063）
    var CLEFT_SKIP63 = /^(?:(?:とても|本当に|全く|まったく|ごく|かなり|ほとんど|少し|すごく|確かに|やはり|もちろん|どうやら)?(?:本当|ほんと|嘘|うそ|事実|真実|確か|明らか|明白|残念|無理|大変|簡単|容易|困難|危険|安全|楽しみ|得意|苦手|好き|大好き|嫌|いや|嫌い|大嫌い|初めて|はじめて|久しぶり|当然|当たり前|自然|もちろん|不思議|意外|変|妙|必要|不要|大切|重要|大事|可能|不可能|無駄|失礼|無礼|問題|間違い|普通|幸運|幸い|幸せ|不幸|奇跡|苦痛|面倒|迷惑|異常|違法|礼儀|賢明|馬鹿|ばか|バカ|愚か|勝手|自由|禁止|習慣|仕事|趣味|義務|役目|夢|楽|平気|確実|確実なこと|めったに|まれ|稀|珍しいこと|どう|いかが|よう|なんて|そう|こう|偶然|まったくの偶然|退屈|有名|親切|残酷|もうごめん|ごめん|不作法|無作法|重労働|疑問|極めて|もっとも|ひどい).*|.*(?:しるし|印|証拠|証|原因|理由|秘訣|目的|結果|サイン|合図|罪|マナー違反)|.*(?:こと|もの|はず|わけ|ところ|つもり|ため|から|せい|おかげ|お陰|おかげさま|くらい|ぐらい|ほど|よう|の))$/;
    var CLEFT_TIME63 = /^(?:いつ|最近|先日|この前|昨日|今日|明日|明後日|一昨日|おととい|昨夜|今朝|今夜|今|先週|先月|去年|昨年|来週|来月|来年|今週|今月|今年|[^、。]*(?:時|時半|分|日|曜日|月|年|朝|夜|夕方|午後|午前|昼|頃|ころ|ごろ|前|後|春|夏|秋|冬|世紀)(?:頃|ごろ|ころ)?)$/;
    var CLEFT_PERSON63 = /(?:^(?:誰|だれ|彼|彼女|彼ら|私|僕|俺|君|きみ|あなた|お前|おまえ|私たち|あいつ)|人|者|さん|君|くん|ちゃん|たち|達|先生|医者|医師|兄|弟|姉|妹|父|母|親|両親|息子|娘|子供|子ども|子|友達|友人|男|女|少年|少女|妻|夫|学生|生徒|社長|警察|警官|客|教師|歌手|作家|選手|神|女性|男性|夫婦|科学者)$/;
    var CLEFT_PLACE63 = /(?:^(?:どこ|ここ|そこ|あそこ)|駅|町|街|村|市|国|県|都|府|店|学校|大学|病院|公園|家|部屋|京都|東京|大阪|名古屋|日本|アメリカ|中国|フランス|ドイツ|イギリス|ロンドン|パリ|ボストン|海|山|川|島|会社|図書館|駅前|ホテル|空港|教会)$/;
    function cleftJa63(m, pre, x, cop, q) {
      var only = /だけ$/.test(x) ? 'だけ' : '', X = x.replace(/だけ$/, ''), last = pre.replace(/^.*[、はがをにでと]/, ''), past = /た$/.test(pre), S = /^((?:昨日|今日|今朝|昨夜|先週|最初に|最後に)?[^、。はがをにで]+)が(.+)$/.exec(pre);
      var insert = function (v, w) { return v.slice(0, v.length - v.replace(/^.*[、はがをにでとへ]/, '').length) + w + v.replace(/^.*[、はがをにでとへ]/, ''); };
      if (/(?:という|っていう|て)$/.test(pre) || !cop && !/^(?:いつ|どこ|誰|だれ|何|どれ|どっち|どちら|私|僕|俺|君|彼|彼女)$/.test(x) || own(jaMap, x) && /^(?:ANA|ADJ)$/.test(jaMap[x].k)) return m;
      if (!cop) cop = /^(?:いつ|どこ|誰|だれ|何|どれ|どっち|どちら)$/.test(x) ? 'ですか' : 'です';
      var why = /^(.+?)の(ため|せい|おかげ|お陰)$/.exec(x), nb = /^(.+?)ではなく(?:て)?、?(.+)$/.exec(x);
      if (why && S) return S[1] + 'は' + why[1] + '〔因〕' + S[2] + (/か$/.test(cop) ? 'のですか' : '');
      if (nb && past && (S || /を/.test(pre))) return pre + (CLEFT_PERSON63.test(nb[2]) || CLEFT_PERSON63.test(nb[1]) ? '人' : 'もの') + 'は' + nb[1] + 'ではなく、' + nb[2] + cop;
      if (CLEFT_SKIP63.test(x) || /にかけて|から/.test(x)) return m;
      var isQ = /(?:か|だろう|でしょう)$/.test(cop) || !!q || /^(?:いつ|どこ|誰|だれ|何)$/.test(X), person = CLEFT_PERSON63.test(X) || /^[ァ-ヶー]{2,}$/.test(X) && (own(NAME_JA, X) && NAME_JA[X].e && NAME_JA[X].e.name === 'person' || !own(jaMap, X) || jaMap[X].e && /^[A-Z]/.test(jaMap[X].e.w || '')) && !CLEFT_PLACE63.test(X);
      var neg = /^(?:ではな|じゃな|ではあり)/.test(cop);
      if (person && /^([^、。はがを]+)が((?:上手に|うまく)?(?:話せ|でき|弾け|書け|読め|解け|歌え|泳げ|使え|食べられ|答えられ)[^、。はがを]*)$/.test(pre)) return pre.replace(/が/, 'を') + '人は' + x + cop;
      if (/な$/.test(pre)) {   // 私が好きなのは猫だ・必要なのは時間だ
        var lk = /^(.+?)が((?:一番|最も|本当に|特に)?)(好き|嫌い|大好き|大嫌い)な$/.exec(pre);
        if (lk && !isQ && !neg) return lk[1] + 'は' + X + only + 'が' + lk[2] + lk[3] + 'だ';
        return /(?:必要|大切|重要|大事|好き|嫌い)な$/.test(pre) ? pre + (person ? '人' : 'もの') + 'は' + x + cop : m;
      }
      if (/ない$|い$/.test(pre) && !/(?:たい|ている|てる|いない)$/.test(pre)) return /欲しい$|ほしい$/.test(pre) && !person ? pre + 'ものは' + x + cop : m;
      if (CLEFT_TIME63.test(X) && !person && (past || isQ || S)) return neg ? (S ? S[1] + 'は' : '') + insert(S ? S[2] : pre, X + 'に') + 'のではない' : (S && !isQ ? X + (/^(?:昨日|今日|明日|明後日|一昨日|おととい|昨夜|今朝|今夜|今|最近|先日|この前|先週|先月|去年|昨年|来週|来月|来年|今週|今月|今年)$|前$|頃$|ごろ$|ころ$|^(?:ほんの|わずか|数)/.test(X) ? '' : 'に') + '、' + S[1] + 'が' + S[2] : (S ? S[1] + 'は' : '') + insert(S ? S[2] : pre, X + (/^(?:いつ|昨日|今日|明日|明後日|一昨日|おととい|昨夜|今朝|今夜|今|先週|先月|去年|昨年|来週|来月|来年|今週|今月|今年)$|前$|頃$|ごろ$|ころ$/.test(X) ? '' : 'に'))) + (isQ ? 'のですか' : '');
      if (CLEFT_PLACE63.test(X) && /(?:行|来|着い|戻|帰|向か|生まれ|住|育|働|会|見|起こ|起き|買|見つけ|死ん|出会|あった|あっ)/.test(last)) return (S ? S[1] + 'は' : '') + X + (/^(?:行|来|着い|戻|帰|向か|住)/.test(last) ? 'に' : 'で') + (S ? S[2] : pre) + (neg ? 'のではない' : isQ ? 'のですか' : '');
      if (/(?:行|来|着い|戻|帰|向か|生まれ|死ん)[^、。はがを]*$/.test(last) && S && !/を/.test(pre)) return m;
      if (/を/.test(pre) && S) return m;
      if (person) return pre + '人は' + x + cop;
      return S || /(?:た|ている|てる|ある|たい)$/.test(pre) && !/(?:育|捨|建|立|当|隔|慌|企)てる$/.test(pre) ? pre + 'ものは' + x + cop : m;
    }
    var JA_REWRITE62 = [
      [/([きみりいしちびぎえけせてねべめれげじ])たがって(?:い)?(る|ます)(?!の[をにが])/g, '$1たい'], [/を(?:欲し|ほし)がって(?:い)?(る|ます)/g, 'が欲しい'], [/を(?:欲し|ほし)がって(?:い)?(た|ました)/g, 'が欲しかった'], [/(?:欲し|ほし)がって(?:い)?る(?=の|もの|人)/g, '欲しい'],
      [/((?:私|僕|俺|彼女?|君|あなた|トム)が(?:[^、。はがを]*?))あった(?=(?:人|少年|少女|男|女|男性|女性|友達|先生)(?!が))/g, '$1会った'],
      [/行った(?=(?:仕事|実験|調査|研究|演説|試験|作業|活動|計算|手術|運動|事業|行為))/g, 'した'],
      [/([^、。はがを]+を[^、。はがを]*た)のは(誰|だれ)か(?=[をは]?(?:知|ご存|分|わか|教))/g, '$1人が$2であるか'], [/何名/g, '何人'],
      [/^([^、。「」]{1,40}(?:[たいな]|[るうくすむぶぐつぬ]))のは、?([^、。はがを「」]{1,14}?|[^、。はがを「」]{1,10}ではなく(?:て)?、?[^、。はがを「」]{1,10}?)((?:です|だ|でした|だった|である|であった|ですか|でしたか|だったの|なの|なのか|なのです|なんだ|なんです|なんですか|だろう|でしょう|だろうか|でしょうか|ではない|ではないです|じゃないです|ではありません|じゃない|ではなかった|か)?)(?:よ|ね|よね)?([？?]?)$/, cleftJa63],
      // 読んで見つけた形（docs/proposals/062）
      [/(て|で)(?:き|来)ていな(い|かった)/g, '$1こな$2'], [/((?:^|[はも、])(?:まだ|ずっと|一晩中|夜遅くまで|遅くまで|[^、。はがを]{1,4}時まで))起きて(いる|います|いた|いました|る|た)(?=よ|ね|の\？|んだ|$)/g, function (m, a, b) { return a.replace(/まだ$/, '今も') + '眠ってい' + (/た$/.test(b) ? 'なかった' : 'ない'); }],
      [/たい(?:ような)?気(?:分|持ち)(だ|です|だった|でした)(?:よ|ね)?$/, function (m, a) { return /た$/.test(a) ? 'たかった' : 'たい'; }],
      [/(は|が)、?(すぐに?|もう|やがて)?見えなくな(った|りました)(?:よ|ね)?$/, '$1$2消えた'], [/優勝(?=[しす])/g, '勝利'], [/勝利し(?=[たて])/g, '勝っ'], [/勝利(?:する|します)/g, '勝つ'],
      [/([うくぐすつぬぶむる])決心を(?=[しす])/g, '$1ことに決心'], [/ことに決心し(?=[たてま])/g, 'ことに決め'], [/ことに決心する/g, 'ことに決める'],
      [/真実(だ|です|である|だった|でした)(?=$|と|よ|ね)/g, '本当$1'], [/親友/g, '良い友達'],
      [/((?:二度と|もう|決して|誰も|めったに)[^、。]*?[うくぐすつぬぶむる])ことは(?:もう)?(?:ない|ありません)(だろう|でしょう)?$/, function (m, a, b) { for (var k = 1; k < Math.min(a.length, 7); k++) { var t = jaMap[a.slice(-k)]; if (t && t.k === 'V' && k > 1) { var n = naiOf60(a.slice(-k)); if (n) return a.slice(0, -k) + n + 'ない' + (b ? 'だろう' : ''); } } return m; }],
      [/((?:特に|何も)[^、。]*)(?:言う|話す)こと(?:は|が)(?:何も)?(ない|ありません)/g, '$1言いたいことは$2'],
      [/([0-9０-９一二三四五六七八九十百千万]+(?:ドル|円|ポンド|セント|ユーロ))で(?=[^、。]*(?:買|売|手に入|借り))/g, '$1〔価〕'],
      [/^(彼女?|私|僕|俺|君|あなた)、(?=[^、。]+$)/, '$1は'],
      [/ひもで/g, '紐で'], [/両手(?=[をがでに])/g, '両方の手'], [/両足(?=[をがでに])/g, '両方の足'], [TOOL_RE, function (m, a, b, at, all) { return /[はが]$/.test(all.slice(0, at + a.length)) && /^(?:石|紙|布|人形)$/.test(b) && /^.{2}(?:作|でき)/.test(all.slice(at + a.length)) ? m : a + b + '〔具〕'; }],
      [/([^、。はがを]+)(?:で(?=(?:混雑|混ん|覆|おおわ|飾[らりっる]|満たさ|満ち|みち))|に(?=(?:覆わ|おおわ)))/g, '$1〔具〕'], [/([はも])([^、。はがをにで]+)に(?=満ち)/g, '$1$2〔具〕'], [/のに(?=(?:使|つか)(?:う|い|わ|え|っ))/g, 'ために'],
      // 健康に悪い・危険に気づく・困難に直面する
      [new RegExp('(^|[、。はがもをのな])(' + NOUN_NA_W + ')に(は|も)?(?=[^、。はがを]{0,8}(?:直面|出会|遭|慣れ|耐え|悪[いかく]|良[いくか]|よ[いくか]|いい|害|注意|気[をが]?[つ付]|気づ|影響|役[に]?立|必要|大切|重要|関[すしわ]|つなが|導|反対|打ち勝|勝[つたち]|陥|さら|満足|感謝|貢献|備え|対[すしたち]|憧れ|あこがれ|飽き|驚))', 'g'), '$1〔$2〕に$3'],
      [/([^、。はがをもに]{1,6}[てで])(?:い|は)?られ(ない|ません|なかった|ませんでした)(?=$|よ|ね|ので|から|ほど|くらい)/g, function (m, a, b, at, all) { if (!/^.*[てで]い?られ/.test(m) || !/いられ/.test(m)) return m; var d = dicOfTe62(a); return d ? d + 'ことができ' + b : m; }],
      [/(一緒に|そばに|側に|隣に|ここに|そこに|家に|[^、。はがを]に)い[てで](?=(?:ほし|欲し|もらい|くださ|下さ))/g, '$1滞在して'],
      [/一人暮らしを(?=[しす])/g, '一人で暮ら'], [/一人で暮らす(る)/g, '一人で暮らす'],
      [/^([^、。はがをにも]+)、(君|あなた|お前|彼|彼女|みんな)に(?=(?:あげ|やる|やろ|貸|返|売))/, '$1を$2に'],
      [/と(?:は)?(?:馬が合わな|(?:あまり|そんなに|それほど)?仲が(?:(?:良|よ)くな|悪))(い|かった)(?:です)?(?=$|[。、]|よ|ね|ん|の)/g, 'の良い友達ではな$1'], [/仲が(?:(?:良|よ)くな|悪)(い|かった)(?:です)?(?=$|[。、]|よ|ね|ん|の)/g, '良い友達ではな$1'],
      [/([^、。はがをにもで]{1,6}い)(?:こと|事)(が(?=(?:起こ|起き))|は(?=(?:もう|あまり|すぐ|絶対に?|決して)?(?:気に|忘れ|考え|言|話|し[なたて]|聞|書|覚え|心配))(?=[^、。]*$)|を(?=[^、。]*$)(?![^、。]*(?:知|分か|わか|気づ|気付|信じ|認め|示|証明|願|望|祈|期待|ない$|ません$|確か|明らか|事実|本当)))/g, function (m, a, b) { for (var k = 0; k < a.length - 1; k++) { var t = jaMap[a.slice(k)]; if (t) return t.k === 'ADJ' && !/^(?:ほし|欲し)/.test(a.slice(k)) && !/たい$/.test(a) ? a + '物' + b : m; } return m; }], [/が何もない/g, 'がない'], [/が何もなかった/g, 'がなかった'], [/が何もありません/g, 'がありません'], [/(う|る|く|す)ことが(?=な(?:い|かった)(?:んだ|のだ|の|よ|ね)?$)/g, function (m, a, at, all) { return /(?:書|言|話|す|や|見|食べ|読)[うくするむ]?$/.test(all.slice(0, at + 1)) && !/に|は|を/.test(all.slice(0, at)) ? a + 'ものが' : m; }],
      [/亡くなられ(?=[たてま])/g, '亡くなり'], [/亡くなり(た|て)/g, '亡くなっ$1'], [/((?:先生|社長|部長|課長|お客様|お客さん|教授|様|さん|陛下|殿下|ご両親|皆様)(?:は|が|も)[^、。]*?)(来|帰|行か|戻|出かけ)られ(?=(?:ました|ます)(?:か|よ|ね)?$)/g, function (m, a, b) { return a + ({ 来: '来', 帰: '帰り', 行か: '行き', 戻: '戻り', 出かけ: '出かけ' })[b]; }],
      [/名前は何(?:て|と)(?:言う|いう|言います|いいます)(?:の|ん)?(?:ですか|か)?$/, '名前は何ですか'], [/((?:こと|事|もの))は(?=(?:気にし|心配し|忘れ|考え)(?:ないで|な$|て))/g, '$1を'],
      [/一番(?:後ろ|うしろ)(に|で|の|から)/g, '最後$1'], [/^ここに来て(?:から)?(?:もう)?(?:どのくらい|どれくらい)(?:ですか|になりますか|経ちますか)?$/, 'あなたはどのくらいここにいますか'],
      [/(何[年月日]も|何ヶ月も|何か月も|何時間も|何週間も|長く|長い間|一日中|ずっと)もつ(?=[。よね]|$)/g, '$1続く'], [/(何[年月日]も|長く|長い間)もっ(?=[たて])/g, '$1続い'],
      [/^(誰|何|どこ|どれ)なのか見に行(きなさい|って|ってください|こう|け)(?=[。！]|$)/, function (m, a, b) { return '行って、それが' + a + 'であるかを' + ({ きなさい: '見なさい', って: '見て', ってください: '見てください', こう: '見よう', け: '見ろ' })[b]; }],
      [/^(それ|これ|あれ|そのこと|このこと|その話)は(?=[^、。]*(?:言う|話す|伝える|教える|知らせる)べき)/, '$1を'],
      [/しないでは(?=(?:い|お)られ)/g, 'せずには'], [/ないでは(?=(?:い|お)られ)/g, 'ずには'],
      [/((?:休日|休暇|日々|日|一日|夏|冬|週末|青春|正月|夏休み|冬休み|クリスマス|老後)を)送(る|り|っ)/g, function (m, a, b) { return a + '過ご' + ({ る: 'す', り: 'し', っ: 'し' })[b]; }],
      [/(点|席|切符|予約|休み|休暇|資格|免許|賞|連絡|魚)が取れ(た|ました)(?=[。よねん]|$)/g, function (m, a, b) { return a + 'を取' + (b === 'た' ? 'った' : 'りました'); }],
      [/というのは(?:事実|真実)(?=だ|です|である)/g, 'というのは本当'], [/^((?:概して、?)?[^、。はが]+は[^、。はが]*(?:い|な|の))気候(?:である|だ|です)/, '$1気候を持つ'],
      [/どれ?(?:くらい|ぐらい)なら/g, 'どのくらい'], [/((?:手紙|はがき|葉書|封筒)を)(忘れずに|必ず)?ポストに入れ(る|よう|ろ)?/g, function (m, a, b, c) { return a + (b || '') + '投函し' + (c === 'る' ? '' : c || ''); }], [/投函し(?=(?:の|こと|つもり|前|と|べき|$|。))/g, '投函する'], [/^(手紙|はがき|葉書)を忘れずに投函し/, '忘れずに$1を投函し'],
      [/([^、。はが]+)は((?:あまり|全く|まったく|特に|それほど)?)好ま(ない|なかった|ない人)/g, function (m, a, b, c) { return /(?:私|僕|俺|君|あなた|彼女?|彼ら|人|トム|さん|母|父|客|たち)$/.test(a) ? m : a + 'は' + b + '好きでは' + c; }],
      [/^((?:そんな|こんな|あんな|その|この|あの)[^、。はがを]+)は([^、。はがを]*たく(?:は)?な(?:い|かった))/, function (m, a, b) { return /(?:人|子|男|女|者|たち|達|さん)$/.test(a) || /(?:めで|くすぐっ|後ろめ|うしろめ|ありが|つめ|冷|重|眠|煙|平|硬|堅|じれっ|うざっ)たく/.test(b) ? m : a + 'を' + b; }],
      [/(この|その|あの|こういう)手の(?!中|上|下|ひら|平|指|甲|ほう|方|大き|動)/g, '$1種類の'], [/(私|僕|俺|彼|彼女|あなた|君)(たち|ら|達)[二三四]人の間/g, '$1$2の間'], [/何かの(?=誤解|間違い|理由|病気|問題|事故|縁|役|拍子)/g, ''],
      [/([^、。はが]+?)(?:のこと)?が(とても|本当に|すごく)?心配(だ|です|だった|でした|なの|なん)(?=[。よねん]|だ|で|$)/g, function (m, a, b, c) { return /^(?:何|誰|どこ)$/.test(a) ? m : a + 'を' + (b || '') + '心配して' + ({ だ: 'いる', です: 'います', だった: 'いた', でした: 'いました', なの: 'いるの', なん: 'いるん' })[c]; }],
      [/([^、。はが]+)と(友達|友人|知り合い|親戚|同級生|クラスメート|恋人)(だ(?!け)|です|なの|なん|だった|でした|じゃない|ではない|にな[るりっろ])/g, function (m, a, b, c) { return /^(?:ずっ|もっ|きっ|やっ)$/.test(a) || /という?$/.test(a) ? m : a + 'の' + b + c; }],
      [/(?:の)?(?:この|その|あの)?(辺|地域|町|土地)の地理に弱い/g, function (m, a) { return m.slice(0, -5) + '地理をよく知らない'; }], [/(欠席|出席|到着|出発|結婚|入院|退院|卒業|帰国|引退|成功|死去|逝去|参加|来日|離婚)され(?=[たて])/g, '$1し'], [/(欠席|出席|到着|出発|結婚|入院|退院|卒業|帰国|引退|参加|来日)され(?=ま[しすせ])/g, '$1し'],
      [/誰にも(?!ら[いうえおっわ])(?=[^、。]*(?:[うくぐすつぬぶむる]|い|だ|です|ます|た)(?:よ|ね|の)?[。！]?$)(?![^、。]*(?:な(?:い|かっ|く)|ませ[んぬ]|ずに|まい|な[。！]?$))/g, 'みんなに'],
      [/^([^、。はがを]+)(?:は|を)([^、。はがを]*[うくぐすつぬぶむる])ようにして(?:い)?(る|ます)(?=[。よねん]|$)/, function (m, a, b, c) { return jaMap[a] && jaMap[a].k === 'N' && !/(?:私|僕|俺|彼|彼女|君|たち|さん)$/.test(a) ? a + 'をいつも' + b : m; }],
      [/予約(?:は|を)(?:なさって|されて|して)(?:い)?(ますか|る(?:の)?(?=か|？|\?))/g, '予約を持ってい$1'], [/(?:文)?字が(とても)?(きれい|綺麗|上手|下手|汚い|うまい)(?=だ|です|な|$|。|で)/g, '筆跡が$1$2'],
      [/これまで(?:のところ|のところは|に)?(?=[、はに]?[^、。のとも])/g, '今まで'],
      [/(ハエ|蝿|はえ|鳥|虫|蝶|チョウ|ちょう|トンボ|蚊|蜂|ハチ|セミ|カラス|スズメ|小鳥)が([^、。が]*?)(?:とま|止ま|留ま)って(い)?(?=[るたま])/g, '$1が$2い'], [/(気分|具合|体|頭|お腹|調子)でも(?=(?:悪|痛))/g, '$1が'], [/^誰か、?(気分|具合|体|頭|お腹)が/, '誰かの$1が'],  [/どこかしら(?=[。？?]*$)/, 'どこですか'],
      [/(の|こと)(?:は|も)もっとも(?=だ|です|な)/g, '$1は当然'], [/^((?:[^、。]{1,8}、)?)(?:本当に)?よくできた(?:ね|な|よ|ましたね)?(?=[。！!]*$)/, '$1上手にそれをやった'], [/([しいなくきるたか]く)また(?=[一-鿿ぁ-ん]{1,5}い(?:$|[。、のもよねで]))/g, '$1て'],
      [/(驚き|喜び|悲しみ|怒り|恐怖|恐ろしさ|寒さ|暑さ|疲れ|寂しさ|うれしさ|嬉しさ)の(?:あまり|余り)(?:に)?、?/g, function (m, a) { return 'とても' + ({ 驚き: '驚いた', 喜び: '嬉しかった', 悲しみ: '悲しかった', 怒り: '怒った', 恐怖: '怖かった', 恐ろしさ: '怖かった', 寒さ: '寒かった', 暑さ: '暑かった', 疲れ: '疲れた', 寂しさ: '寂しかった', うれしさ: '嬉しかった', 嬉しさ: '嬉しかった' })[a] + 'ので、'; }],
      [/^([^、。はがを]{1,10}?)(?:って|は)、?(?:わか|分か)(る|ります)(?:か)?(?=[？?]+$)/, function (m, a, b) { return /^(?:これ|それ|あれ|意味|答え|理由|私.*|言.*)$/.test(a) ? m : a + 'を知ってい' + (b === 'る' ? 'る' : 'ます') + 'か'; }],
      [/(その|この|あの)(こと|件|問題|話)で、?(?=[^、。]*(?:話|相談|議論|質問|連絡|電話))/g, '$1$2について'],
      [/^((?:[^、。はが]+[はが])?(?:もう)?)(結婚して(?:から)?)((?:[0-9０-９]+|[一二三四五六七八九十]+)年)(?:目)?(?:です|だ|(?:が)?経ち?(?:つ|った|ます|ました))$/, '$1$2$3になる'], [/(木材|木|紙|石|鉄|革|ガラス|布|金|銀|レンガ|粘土|プラスチック)で(作|造)られて(い)?(る|ます|た|ました)/g, '$1でできて$3$4'], [/(^|[はが、。])木で(?=[^、。はが]+を(?:作|造))/g, '$1木材〔具〕'],
      [/(^|[はが、。])木で(?=(?:でき|出来|作ら|造ら|作っ|作り))/g, '$1木材で'], [/木製の/g, '木材の'], [/(?:は|が)木製(です|だ|である|でした|だった)/g, function (m, a) { return m.charAt(0) + '木材からでき' + ({ です: 'ています', だ: 'ている', である: 'ている', でした: 'ていました', だった: 'ていた' })[a]; }],
      [/(は|が)([^、。はが]{1,8}?)(?:から|で)(?:でき|出来)て(?:い)?(る|ます|た|ました)(?=$|[。よね、んのか])/g, function (m, a, b, c) { return /(?:[てで]|自分|一人|ひとり|完全|全部|すぐ|もう)$/.test(b) ? m : a + b + 'から作られてい' + c; }],
      [/(は|が)(牛乳|木|石|紙|鉄|金|銀|プラスチック|ガラス|革|布|綿|米|小麦|小麦粉|大豆|豆|ぶどう|ブドウ|麦|竹|粘土|土|レンガ|羊毛|絹|水)(?:から|で)(?:でき|出来)(る|ます)/g, '$1$2から作られ$3'],
      [/([^、。]*[一-鿿ァ-ヶぁ-ん])だと(?:わか|分か)った/g, '$1であることがわかった'], [/([^、。]*が[^、。]*[うくぐすつぬぶむるたい])と(?:わか|分か)った/g, '$1ことがわかった'], [/([^、。]*が[^、。]*)だと気(?:づ|付)いた/g, '$1であることに気づいた'],
      [/^(今日|明日|今晩|今夜|今週|来週|週末)は、?([^、。は]*が[^、。]*)と思いますか/, 'あなたは$1は$2と思いますか'], [/他の(?:何|どんなもの|どんな物|どれ)よりも/g, '他のすべてのものより'], [/([てで])上げ(?=る|ま|よ|た|て|な)/g, '$1あげ'],
      [/^(わたし|私|僕|俺|彼|彼女|トム)は、?自分が(?=[^、。]*(?:て|で)(?:うれし|嬉し|幸せ|悲し|恥ずかし))/, '$1は'], [/([^、。はが]+)と(どのように|どうやって|どこで|いつ)(友達|知り合い)にな/g, '$2$1の$3にな'], [/風邪(?=[引ひ](?:[くいきか]))/g, '風邪を'],
      [/([^、。はが]+)と([^、。はがと]+)が([0-9０-９一二三四五六七八九十]+)(枚|冊|本|個|匹|台|つ)(?=(?:必要|要|い[るり]|あ[るり]|欲し|ほし))/g, '$1と$3$4の$2が'], [/^(?:どうしたら|どうすれば)、?(?=[^、。]*[えけせてねべめれげ](?:る|ます|るの)(?:です)?(?:か|？|\?))/, 'どうやって'],
      [/(?:は|、)お手の(?:物|もの)(?=だ|です)/g, 'はとても簡単'], [/([^、。はがを]*)たいと(?:は)?思(?:っている|っています|います|う|ってる)(?=$|[。よねんの])/g, function (m, a) { return /(?:めで|くすぐっ|後ろめ|うしろめ|ありが|つめ|冷|重|眠|煙|平|硬|堅|じれっ|うざっ)$/.test(a) ? m : a + 'たい'; }],
      [/お静かに(?:お)?願いします|お静かに願います/g, '静かにしてください'], [/目が見え(る|ない|ます|ません|なかった|た|ました)(?=[。よねかの？]|$|人)/g, '見ることができ$1'], [/([ただいる])と(?:しましょう|しよう)(?=[。よか]|$)/g, '$1と言いましょう'],
      [/(?:もの|物)?(?:すごく|凄く)(?!な|は|も|て|し[たてまなろ])/g, 'とても'], [/(?:全て|すべて|全部)を(?=[^、。]*(?:説明|勝ち取|話|語|知|失|見|理解|忘れ))/g, 'すべての物を'], [/準備(?:が|は)?(?:でき|出来)て(?:い)?(る|ます|た|ました|ない|ません)/g, function (m, a) { return '〔備〕' + ({ る: 'だ', ます: 'です', た: 'だった', ました: 'でした', ない: 'ではない', ません: 'ではない' })[a]; }], [/〔備〕だ(?=[の？?ん]|か)/g, '〔備〕な'], [/〔備〕な(?=[？?か])/g, '〔備〕です'], [/準備(?=(?:でき|出来)(?:た|る|ま))/g, '準備が'],
      [/^(?:私|僕|俺|わたし)に(?!は|も|と)([^、。はがに]+を)(?=(?:下さい|ください|くれ|ちょうだい)[。！!]*$)/, '$1'], [/(?:焼け|割れ|裂け|刺|張り裂け)(?:る|す)ように(?=痛|熱|暑)/g, 'とても'],
      [/([うくぐすつぬぶむる])ように(?:する|します)(?=(?:よ|ね|わ)?[。！!]*$)/, '$1'], [/俺ん(?=だ|です|じゃ)/g, '俺のもの'], [/(その|この|あの)金(?=(?:は|を)[^、。]*(?:もの|返|払|使|貸|借|盗|稼))/g, '$1お金'],
      [/(長い間|しばらく|ずっと|最近|久しく|何年も|まだ|一度も)あって(?=い?な)/g, '$1会って'],
      // v0.68（docs/proposals/063）
      [/^([^、。はが]{0,7}[一-龥ァ-ヶー日時])では(どう(?:です)?か?[？?]?)$/, '$1は$2'], [/^(昨日|今日|明日|来週|今週|今日中|月曜日|火曜日|水曜日|木曜日|金曜日|土曜日|日曜日|[^、。はが]{1,8}[時日])は(どう)$/, '$1はどうですか'],
      [/^(.+[るたい])(?:って|というのは|っていうのは)(本当|ほんと|本当に|嘘|うそ)(?:なの|なのか|ですか|か|なんですか)?$/, '$1ことは$2ですか'], [/([ぁ-ん一-龥][てで])る(?=(?:こと|の)は(?:本当|嘘))/g, '$1いる'],
      [/(?:という|っていう)のは(?=(?:本当|嘘|うそ|事実|真実)(?:だ|です|で|か|$))/g, 'のは'],
      [/^([^、。]+のは[^、。はが]+)であって、?([^、。はが]+?)(?:では|じゃ|で)ない(?:です)?$/, '$1です'],
      [/やる気になった/g, 'やる気を持った'], [/やる気になれない/g, 'やる気がない'], [/^早く([^、。はがを]+)が来(?:ない|ねえ)かな(?:あ|ぁ)?$/, '私は$1が早く来ることを望む'], [/とは決して(思|考え|信じ)/g, 'とは全然$1'],
      [/(て|んで|いで)や(ろう|り(?:ました|ます)|った|る)(?=$|[よ。！!と]|つもり|ん)/g, function (m, a, b) { return a + ({ ろう: 'あげよう', りました: 'あげました', ります: 'あげます', った: 'あげた', る: 'あげる' })[b]; }],
      [/([うくぐすつぬぶむる])(?:決心|決意)を(?=[しす])/g, '$1ことに決心'], [/([うくぐすつぬぶむる])ことに決(?:心|意)(?:し)(?=[たてま])/g, '$1ことに決め'],
      [/とばかり(?=思)/g, 'と'], [/からな$/, ''], [/もう(ここ|そこ|この[^、。はが]{1,4})は/, '$1はもう'], [/([一-鿿]{2,}|[ァ-ヶー]{2,})と(?=思(?:え|わ|う|い|っ))/g, function (m, a, at, all) { return /(?:しよう|なに|何)$/.test(a) || !jaMap[a + 'な'] && !jaMap[a] || !/[はがも](?:もう|とても|本当に|全く|少し|かなり)?$/.test(all.slice(0, at)) ? m : a + 'だと'; }],
      [/(^|[、。はがにを])([0-9０-９一二三四五六七八九十百千万]+(?:分|時間|日|日間|週間|か月|ヶ月|年|年間|回|人|個|冊|本|枚|匹|杯|キロ|メートル|円|ドル))も(?=[^、。もな]*$)/, function (m, a, b) { return /^[一1１](?:人|つ|回|個|冊|本|枚|匹|杯|円|日)$/.test(b) ? m : a + b; }],
      [/(出張|休暇|商用|観光)で(?=[^、。]*(?:行|来|訪|い(?:る|た|ます|まし)|出かけ|発))/g, '$1のために'], [/^([^、。はが]+)が([^、。はが]+[てで])から([0-9０-９一二三四五六七八九十百]+(?:分|時間|日|週間|か月|ヶ月|ヵ月|カ月|年|年間))(?:に(?:なる|なります|なった|なりました)|(?:が)?(?:経つ|経ちます|経った|経ちました|たつ|たった|たちました)|だ|です)$/, function (m, a, b, c) { return a + 'は' + c.replace(/間$/, function (x) { return /週間$|時間$/.test(c) ? x : ''; }) + '前に' + b.replace(/て$/, 'た').replace(/で$/, 'だ'); }],
      [/((?:月|火|水|木|金|土|日)曜日?|週末|平日|午前中|午後)は(?=[^、。はが]*(?:忙し|暇|休み))/g, '$1に'], [/(プレゼント|贈り物|お?土産|おみやげ|ご?褒美|お祝い|お返し)に(?=(?:何|なに)|[^、。]*(?:欲し|ほし|もら|貰))/g, '$1として'],
      [/楽しみにして(?:おります|おる)/g, '楽しみにしています'], [/^楽しみにして(?:い)?(る|ます)/, 'それを楽しみにしてい$1'], [/をだいて(?=い|る|$|、)/g, 'を抱いて'],
      [/([うくぐすつぬぶむる])(才能|能力|余裕|権利|資格|気力)(?=[がはも](?:な[いか]|あ[るりっ]))/g, '$1ために$2'], [/([うくぐすつぬぶむる])(才能|能力|余裕|権利|資格|気力)を(?=持|もっ|もた)/g, '$1ために$2を'], [/(問題|謎|なぞ|数式|暗号|方程式|パズル|クイズ)を(すぐに|簡単に|自分で|一人で)?解([いかきくけこ])/g, function (m, a, b, c) { return a + 'を' + (b || '') + '解決' + ({ い: 'し', か: 'し', き: 'し', く: 'する', け: 'でき', こ: 'しよ' })[c]; }],
      [/([うくぐすつぬぶむる])時間(だ|です|でした|だった)(?=$|[。よね])/g, function (m, a, b) { return a + 'ための時間' + b; }], [/([^、。はが]+)(は|が)([^、。はがを]+)に囲まれて(?:い)?(る|た|ます|ました)$/, function (m, a, p, b, c) { return b + 'が' + a + 'を囲んでい' + c; }],
      [/(痛|頭痛|腹痛|寒気|吐き気|めまい)がして(?:い)?(て|る|た|ます|ました)/g, function (m, a, b) { return a === '頭痛' ? '頭が痛く' + ({ て: 'て' })[b] || m : m; }], [/([えけせてねべめれげ])るはず(?:が|は)(?:無い|ない)/g, '$1ない'],
      [/今も(?=[^、。]*[てで](?:い)?(?:る|ます)(?:の)?(?:か)?$)/, 'まだ'], [/^(.+?)へはどう(?:行|い)(?:けば|ったら|くと)(?:いい|良い|よい)(?:の)?(?:でしょう|です|だろう)?か(?:を)?(教えて.*)?$/, function (m, a, b) { return a + 'への道を' + (b || '教えてください'); }],
      [/よく(?=[^、。]*(?:思い出|見かけ|思い浮か))/g, 'しばしば'], [/([^、。]?)([うくぐすつぬぶむる])ようにし(なさい|て(?:ください|下さい))$/, function (m, p, v, a) {
        var ichi = v === 'る' && /[いきしちにひみりぎじびぴえけせてねべめれげぜでぺ見寝着煮似出得居経]/.test(p), st;   // 〜ようにしなさい → 〜しなさい（v0.68）
        if (p === 'す' && v === 'る') { p = ''; st = 'し'; } else if (p === '来') st = ''; else st = ichi ? '' : { う: 'い', く: 'き', ぐ: 'ぎ', す: 'し', つ: 'ち', ぬ: 'に', ぶ: 'び', む: 'み', る: 'り' }[v];
        return p + st + 'なさい';
      }],
      [/^([^、。はが]+)(は|が)([^、。はがを]+)を(?:とても|非常に|本当に)?(?:誇り|自慢)に(思|感じ)/, '$1$2$3について誇りに$4'], [/([0-9０-９一二三四五六七八九十]+(?:分|時間|日|週間|か月|ヶ月|年))(?:ぐらい|くらい|ほど)で(?=[^、。]*(?:回復|終|着|直|治|来|戻|帰|でき|完成|行け|届|読|書|覚))/g, '約$1で'],
      [/(?:とても)?(?:そこ|それ|これ)まで(?:は)?手が回らない/g, 'それはできない'], [/必ず(?=[^、。]*(?:戻|帰|来(?:る|ます)|電話|連絡|成功|勝つ|勝ち|手伝|助け))/g, 'きっと'], [/(?<!もっと)たくさん(?=[一-鿿ァ-ヶー]{1,5}が(?:い|あ)(?:る|た|ます|まし|っ|り))/g, 'たくさんの'],
      [/^((?:私|僕|俺|君|あなた|彼|彼女|父|母|兄|姉|弟|妹|先生)|[ァ-ヶー]+)は(?:まだ|決して|今まで|これまで)?誰も(?=(?:殺|愛|信用|信頼|憎|傷つけ|責め|招待|招か|助け|手伝|裏切|疑|尊敬|待|怒ら|雇|選ば|好き|嫌|恐れ|怖が)[^、。]*たことが?(?:ない|ありません|なかった))/, function (m, a) { return a + 'は' + '人を'; }],
      [/(それ|これ|あれ|事故|事件|火事|地震)が(?:あった|ありました)(時|とき|後|日)/g, '$1が起こった$2'], [/([ァ-ヶー]{2,}|中華|中国|日本|韓国|外国|家庭|母の|彼女の|彼の|君の|あなたの)料理(?=が(?:大)?(?:好き|嫌い)|を(?:食べ|注文|試)|は(?:おいし|美味し|うま|辛|まず)|が(?:おいし|美味し|食べ))/g, function (m, a) { return a + (/の$/.test(a) ? '' : 'の') + '食べ物'; }],
      [/^(あいつ|こいつ|そいつ|彼|彼女|[ァ-ヶー]+)、(?=[^、。]*(?:って|と)(?:言って|いって|言った|いった)(?:い)?た?(?:よ|ね|わ)*$)/, '$1は'], [/^火(?:は|が)([^、。はがを]+から)?出(た|ました|ている)$/, function (m, a, b) { return '火事が' + (a || '') + ({ た: '始まった', ました: '始まりました', ている: '始まっている' })[b]; }],
      [/^(宿題|仕事|運動|勉強|掃除|洗濯|料理|化粧|準備|練習|買い物)は(まだ|もう|今日は?|全然|あまり)?(?=(?:して|しな|しま|やって|やら|やり|終えて)[^、。]*(?:ない|ません|なかった)$)/, '$1を$2'], [/(^|[^をに、。])やってみ(る|た|ます|ました|よう|たい|て|なさい)(?=$|[。よねわかと、決こ]|く)/g, function (m, p, a) { return p + ({ る: '試す', た: '試した', ます: '試します', ました: '試しました', よう: '試そう', たい: '試したい', て: '試して', なさい: '試しなさい' })[a]; }],
      [/^(.*[^、。])?お?名前は$/, function (m, a) { return /^(?:この|その|あの)?$/.test(a || '') || /[のご]$/.test(a) ? (a || '') + '名前は何ですか' : m; }], [/((?:川|旗|海|町|街|空|夜景|鳥|蝶|石|星|月|島|村|桜|山|声|絵|字|ドレス|着物)(?:って)?(?:は|が|、)、?(?:とても|本当に|すごく|なんて)?)(?:きれい|綺麗)(?=だ|です|で|ね|$)/g, function (m, a) { return a.replace(/って、?$|、$/, 'は').replace(/って(?=は|が)/, '') + '〔麗〕'; }], [/〔麗〕(だった|でした|だ|です|で|ね|$)/g, function (m, a) { return ({ だった: '美しかった', でした: '美しかった', だ: '美しい', です: '美しい', で: '美しくて', ね: '美しい' })[a] || '美しい'; }],
      [/に(?:二度と|もう)?会うことはなかった/g, 'に会わなかった'], [/([^、。])([うくぐすつぬぶむる])ことはなかった$/, function (m, p, v) { var i = v === 'る' && /[いきしちにひみりぎじびえけせてねべめれげぜでぺ見寝着煮似出得]/.test(p); if (p === 'す' && v === 'る') return 'しなかった'; if (p === '来') return '来なかった'; return p + (i ? '' : { う: 'わ', く: 'か', ぐ: 'が', す: 'さ', つ: 'た', ぬ: 'な', ぶ: 'ば', む: 'ま', る: 'ら' }[v]) + 'なかった'; }],
      [/(心配|遠慮|後悔|緊張|謝罪|我慢)することは(?=ない|ありません)/g, '$1する必要は'], [/(恥ずかしが|怖が|恐れ|急ぐ|急|あわて|慌て|謝|悩|気にす|落ち込)(る|む|ぐ)?ことは(?=ない|ありません)/g, '$1$2必要は'], [/([たるうくすつぬぶむぐいだ])場合(?:は|には|、)、?/g, function (m, a) { return a + 'なら、'; }], [/(^|[、。])(雨|雪)(降|ふ)/g, '$1$2が降'], [/、(雨|雪)降/g, '、$1が降'],
      [/([0-9０-９一二三四五六七八九十]+)(?:歳|才)で(?=[^、。]*(?:死|亡|結婚|卒業|引退|留学|始め|なくな|生まれ|家を出))/g, '$1歳の〔齢〕に'], [/([0-9０-９一二三四五六七八九十]+)(?:歳|才)の(?:時|とき|頃|ころ)(?:に)?(?:は)?(?=[、。]|[^、。のもか])(?!から|まで)、?/g, '$1歳だった時、'], [/^(?:何|なに)よりも?、?([^、。はが]+)(が|は)(?!何)/, '$1$2一番'], [/よりも(?=[高低深早速遅遠近長美強]く[一-鿿])/, 'より'],
      [/夢にも思(?=わ)/g, '全然思'], [/そこまで(?=[^、。へに行来]*(?:ない|なかった|ません)(?:です|でした)?$)/, 'あまり'], [/疲れ(?:切|き)って(?=い|る|$)/g, 'とても疲れて'], [/読書で(?=[^、。]*疲れ)/g, '読書〔因〕'],
      [/((?:仕事|練習|訓練|作業|生活|運動|日程|スケジュール|トレーニング|授業)(?:は|が)(?:とても|かなり|少し)?)きつ(い|かった)/g, function (m, a, b) { return a + (b === 'い' ? '大変だ' : '大変だった'); }],
      [/^((?:私|僕|俺|君|あなた|彼|彼女|父|母|兄|姉|弟|妹|性格)|[ァ-ヶー]+)(は|が)(いつも|いつでも|とても|本当に)?明るい/, '$1$2$3陽気な人だ〔除〕'], [/陽気な人だ〔除〕(?:です|人(?:だ|です)?)?/g, '陽気だ'], [/((?:冷め|おいし|美味し|温か|冷た|まず)[^、。]*)料理/g, '$1食べ物'], [/料理(?=(?:が|は|を)[^、。]*(?:冷め|冷た|温か|おいし|美味し|まず|注文|残し|運|出てき|食べ))/g, '食べ物'],
      // 点検 第4回の型（docs/proposals/063）: ひらがなの切れ端
      [/([一-鿿]{0,3}(?:食|会議|仕事|出発|到着|帰宅|入院|授業|試験|就寝|入浴|運転|作業|開店|閉店|出産|離陸|着陸))(?:の)?時(?:に(?:は)?|、)(?=[^、。]*[一-鿿])/g, '$1の間に'],
      [/([るむすくぐつぬぶうい])よう(?=、?(?:(?:[^、。]{1,10}(?:に|は|が))?)(?:言[いうえおっわ]|頼[んまみむめも]|勧め|命じ|命令|伝え|注意し|お願いし|説得し|忠告し|すすめ|指示し|求め))/g, function (m, a, i, all) { return /(?:だろ|でしょ|まし)$/.test(all.slice(0, i + 1)) ? m : a + 'ように'; }],
      [/([一-鿿ァ-ヶー々]{1,6}|変わり)のない(?=[一-鿿ァ-ヶー])/g, '$1がない'],
      [/([てで])(?:いただけ|頂け|もらえ|貰え|くれ|下さら|くださら)(?:ない|ません)(?:でしょうか|だろうか|かしら|ものでしょうか)$/, '$1ください'], [/([てで])(?:いただけ|頂け|もらえ)ますでしょうか$/, '$1ください'],
      [/^((?:もし)?(?:[^、。]*は、?)?[^、。はがを]{1,14})が(?:なかったら|なければ|なきゃ|ありませんでしたら)(?!なら|なり)、?(?=[^、。だけよかった])/, '$1がないなら、'],
      [/([一-鿿]?)([いきぎしちにびみりえけげせてねべめれ])ましたら/g, function (m, a, b) { return a + taOf63(a, b) + 'ら'; }],
      [/結局の(?:ところ|所)、?/g, '結局'], [/休み(?:も)?なく/g, '休まずに'], [/絶え間なく/g, '絶えず'], [/間違いなく/g, 'きっと'],
      [/([0-9０-９一二三四五六七八九十]+)(?:歳|才)に(?:なります|なる)(?:よ|ね)?$/, '$1歳だ'],
      [/^([^、。はがを]+?)(?:は|が)(?:、)?(その後|それから|後で|あの後)?(?:、)?どうな(?:った|りました)(?:の|ん)?(?:です|だ)?(?:か|のか|の)?$/, function (m, a, b) { return (b ? b + '、' : '') + a + 'に何が起こりましたか'; }],
      [/(窓|ドア|戸|扉|門|店|銀行|郵便局|図書館|ふた|蓋)(が|は)あいて(?=い|る|ま)/g, '$1$2開いて'], [/(席|部屋|手|座席)(が|は)あいて(?=い|る|ま)/g, '$1$2空いて'],
      [/([一-鿿ァ-ヶー]|それ|これ)の(?:あと|後)(?=[一-鿿ァ-ヶー、](?!ろ))(?!後)/g, '$1の後で'],
      [/(?:何|なん)だって(?=[すやしで])/g, '何でも'], [/((?:毎[日晩朝夜週]|いつも|一日中)[^、。はがを]*[てで])ばかり(いる|いた|だ|です)$/, function (m, a, b) { return a + (b === 'いた' ? 'いた' : 'いる'); }], [/(^|は)([^、。はがを]*[一-鿿][^、。はがを]*[てで])ばかり(いる|いた|だ|です)$/, function (m, p, a, b) { return p + 'いつも' + a + (b === 'いた' ? 'いた' : 'いる'); }],
      [/(静かに|大人しく|おとなしく)するように(?=言|注意|頼)/g, '$1しなさいと'], [/しなさいと(?:注意し|頼ん)(?=[ただ])/g, 'しなさいと言っ'], [/しなさいと言っだ/g, 'しなさいと言った'], [/([^んな])ない(?:でしょう)(?=$|[がけよねし])/g, '$1ないだろう'], [/と?いっしょに/g, function (m) { return m.charAt(0) === 'と' ? 'と一緒に' : '一緒に'; }], [/(^|[^んそこどあ])なんの(?=[一-鿿ァ-ヶー])/g, '$1何の'],
      [/([月火水木金土日])曜(?:日)?ごとに/g, '毎週$1曜日に'], [/の(?:うち|内)で(?=(?:は)?[^。]*(?:一番|いちばん|最も|もっとも|誰|どれ|どちら))/g, 'の中で'],
      [/^([^、。はがを]{1,8})に(?:よって|よると、?)(?=[^、。]{1,10}は)/, function (m, a) { return /によって/.test(m) && !/時|場合|人|国|所/.test(a) ? a + 'のおかげで' : m; }],
      [/まさに(?=[^。]*ところ)/g, 'ちょうど'], [/まさに/g, '本当に'], [/([るうくぐすつぬぶむ])ための(?=(?:お金|金|時間|力|勇気|場所|部屋|道具|チャンス|機会)(?:が|は|も)(?:ない|ある|あり|なか|必要))/g, '$1ために'],
      [/(?:ちょっと|少し)(?=ひと休み|一休み)/g, ''], [/ひと月/g, '一か月'], [/ひと休み(?:し)?(?=[たまよてし])/g, '少し休み'], [/ひと休み/g, '休み'], [/((?:る|ない)ように)(?:忠告|注意|指示|説得|助言)(し(?:た|ました)|する)(?=$|。)/g, function (m, a, b) { return a + ({ した: '言った', しました: '言いました', する: '言う' })[b]; }], [/((?:る|ない)ように)(?:求め|伝え)(た|ました|る)(?=$|。)/g, function (m, a, b) { return a + ({ た: '言った', ました: '言いました', る: '言う' })[b]; }], [/ひと晩/g, '一晩'], [/ひと口/g, '一口'], [/ひと言/g, '一言'], [/(微笑|ほほえ|微笑ん|ほほえん)みかけ(た|て|る|ました|ます)/g, function (m, a, b) { return '微笑' + { た: 'んだ', て: 'んで', る: 'む', ました: 'みました', ます: 'みます' }[b]; }],
      [/どんな(?:こと|事)が(?:あって|起きて|起こって)も/g, '何が起きても'], [/([^、。はがをに]+)に([^、。はがをに]+)を([0-9０-９一二三四五六七八九十]+(?:つ|個|本|枚|冊|杯|匹))ずつ(?=配|あげ|渡|与え)/g, 'それぞれの$1に$2を$3'], [/([^、。はがをに]+)を([0-9０-９一二三四五六七八九十]+(?:つ|個|本|枚|冊|杯|匹))ずつ(?=配|あげ|渡|与え)/g, 'それぞれの人に$1を$2'],
      [/(家|うち|友人|友達|おじ|おば|町|市|国|村|美術館|寺)をたずね/g, '$1を訪ね'], [/((?:[^、。はがを]に)[^、。はがを]*を|[かと]|に)たずね/g, '$1尋ね'],
      [/([0-9０-９一二三四五六七八九十]+)(年|か月|ヶ月|週間|日)ぶり(?:に|で)/g, function (m, a, b) { return a + b + (b === '年' || b === '日' ? '間' : '') + 'の後で初めて'; }], [/今(?:ごろ|頃)(?=[^、。]*(?:だろう|でしょう|はず|いる))/g, '今'],
      [/(いい|良い|よい|悪い|嫌な|いやな|変な|賢い|面白い|ひどい)(?:やつ|奴)(?=だ|で|と|$)/g, '$1人'], [/(?:を|は)(?:あて|当て|頼り)に(?:して)(い|る|た|く)/g, 'に頼って$1'], [/をあてにし(ない|なかった|ません)/g, function (m, a) { return 'に頼' + { ない: 'らない', なかった: 'らなかった', ません: 'りません' }[a]; }], [/をあてにするな/g, 'に頼るな'],
      [/(?:たいした|大した)(?=[一-鿿ァ-ヶー])/g, '大きな'], [/(?:たいして|大して)(?=[^、。]*(?:ない|ません|なかった))/g, 'あまり'], [/一(日|週間|か月|ヶ月|年|時間)につき/g, '一$1に'], [/(簡単|大切|重要|便利|静か|丈夫|安全|単純|清潔|健康|自由|複雑)さ(?=[がはをも])/g, '$1であること'],
      [/(?:いったい|一体)(?:全体)?(?=(?:どこ|何|なに|なん|誰|だれ|どう|なぜ|どうして|いつ|どれ|どの))/g, ''], [/お会い(?:でき|出来)/g, '会え'], [/(^|[^そんあこどみ][にはがも]|、)なに(?=[をが])/g, '$1何'], 
      [/^([^、。はがを]*(?:君|私|彼|彼女|母|父|兄|姉|弟|妹|子供|先生))や(?=[^、。はがを]*の[^、。はがを]*(?:に|を|と|が|は))/, '$1と'],
      // 点検 第4回の §4・§5・拾った40の形
      [/電子メール/g, 'メール'], [/([^、。]*?(?:[おこごそとのぼもろよ]う))か、?([^、。はがを]+は、?)?(?:迷って|迷い)(?:い)?(?=[るまたて])/g, function (m, a, b) { var w = /([一-鿿ァ-ヶー]+[ぁ-ん]*う)$/.exec(a); var d = w && volOf61(w[1]); return d ? (b || '') + a.slice(0, w.index) + d + 'べきか迷ってい' : m; }],
      [/どういう意味で(?=[^すし。])/g, 'どんな意味で'], [/どう(?:いう|いった)(?=(?:人|もの|物|方|所|場所|本|仕事|会社|映画|音楽|理由|種類|話|関係|国|家|店|料理|番組|問題))/g, 'どんな'], [/(母|父|兄|姉|弟|妹|彼|彼女|私|先生|誰|だれ|警察|医者|友達|友人|さん|くん|君)(に(?:は|も)?)聞か(?=ない|な[くけ]|ず)/g, '$1$2尋ね'],
      [/(?:何か)?(?:分|わ)からない(?:こと|事|点|ところ|場所)が(?:あったら|あれば|ありましたら|ある(?:時|場合)(?:は|に)?)、?/g, '何か分からないなら、'], [/((?:なら|たら|れば)、?)聞いて(?=ください|下さい|くださ|ね|$)/g, '$1尋ねて'], [/(?:もう一つ|もうひとつ)(?:だけ)?(?:聞いて|尋ねて|質問して)も(?=いい|よい|良い|よろしい)/g, '別の質問をしても'],
      [/^(この|その|あの)?(会議|試合|旅行|パーティー|計画|予定|結婚|工事|授業|大会|コンサート|仕事|式)は([^、。はがを]*(?:延期|中止|変更|キャンセル))(?=する(?:こと|つもり|予定)|しよう|し(?:た|ました)$|しなければ)/, '$1$2を$3'], [/([一-鿿ァ-ヶーんち])に手紙を(?=書|送|出|くれ)/g, '$1へ手紙を'], [/だけに(興味|関心)(?:が|を)(?=あ|持|も)/g, 'にだけ$1が'], [/(興味|関心)がも?持って(?=い|る|ま)/g, '$1がある〔持〕'], [/がある〔持〕(いる|る)/g, 'がある'], [/がある〔持〕(いた|た)/g, 'があった'], [/がある〔持〕(?:い)?(ます|ました|ません|ない)/g, function (m, a) { return 'が' + { ます: 'あります', ました: 'ありました', ません: 'ありません', ない: 'ない' }[a]; }],
      [/([^、。はがを]+?)(?:という|の)ことになると、?/g, '$1については、'], [/(?:ほう|方)が([^、。はがを]+?)(?:の(?:ため|為)|〔為〕)(?:だ|です|になる|になります)$/g, 'ほうが$1に良い'], [/([てで]、?|^|^(?:さあ|じゃあ|では|そろそろ|もう)、?|に|で|へ)((?:(?<=[てで、])行きましょう)|(?:(?<=[てで、])行こう)|始めましょう|始めよう|帰ろう|帰りましょう|出かけよう|出かけましょう|休もう|休みましょう|やめよう|やめましょう)か$/, function (m, a, b, i, all) { return /が/.test(all) ? m : a + ({ 行こう: '行きましょう', 始めよう: '始めましょう', 帰ろう: '帰りましょう', 出かけよう: '出かけましょう', 休もう: '休みましょう', やめよう: 'やめましょう' }[b] || b); }],
      [/^((?:それ|これ|そんなの)は)当然(だ|です|だった|でした)(?:よ|ね)?$/, '$1自然$2'], [/^([^、。はがを]+に)は([^、。はがを]+)が与えられ(なかった|ませんでした|ない)$/, function (m, a, b, c) { return '誰も' + a + b + 'を与え' + c; }], [/^((?:この|その|あの)[^、。はがを]+|それ|これ|あれ)は([^、。は]*(?:こと|の|と))(が|は)?((?:わか|分か)[っりる])/, function (m, a, b, c, d) { return a + 'が' + b + (c || '') + d; }],
      [/しか(?:方法|道|手|選択肢|仕方)が(ない|ありません|なかった)/g, 'しか$1'], [/([へに])行く道(?=を)/g, 'への道'], [/^((?:この|その|あの)?[^、。はがを]{1,8})[、は]?人気(?:が)?あ(る|ります)(?:よ|ね|よね)?$/, '$1は人気があ$2'], [/(やって|行って|食べて|聞いて|試して|考えて|着て|飲んで|使って|して|書いて|会って|読んで|来て|触って)見(?=ます|まし|よう|たい|る$|ると|た$|て(?:くだ|下|ね|よ|も|$))/g, '$1み'], [/([^くじ])なくて$/, '$1なかった'],
      [/^(?:もし)?(?:あなた|君|よろし)(?:が|さえ)?(?:よ|良|い|宜し|け)(?:け)?れば/, 'もしよければ'], [/^(?:どちらにしても|いずれにせよ|いずれにしても|どっちみち|どのみち|どちらにせよ)、?/, 'とにかく、'], [/^正直(?:言って|、)、?/, '正直に言うと、'], [/もうすでに|もう既に|すでにもう/g, 'もう'], [/締め出(?=[しすさそせ])/g, '追い出'], [/(ほこり|埃)を払(う|い|って|った|わ|え)/g, function (m, a, b) { return a + 'を取' + ({ う: 'る', い: 'り', わ: 'ら', え: 'れ' }[b] || b); }], [/(散歩|運動|料理|旅行|喧嘩|電話|買い物|勉強|病気|遅刻|質問|ゲーム|掃除|洗濯|テニス|釣り)をよくす/g, 'よく$1をす'], [/普段より/g, 'いつもより'], [/(楽しみに|大切に|心配|計画|利用|使用)されて(?=い(?:ます|る)$)/g, function (m, a, i, all) { return /(?:客|先生|社長|様|方)(?:たち|方)?[はが]/.test(all.slice(0, i)) && /を/.test(all.slice(0, i)) ? a + 'して' : m; }],
      [/どうかした(?=よう|みたい|らしい)/g, '何か問題がある'], [/(?:何か|なにか)?(腐った|焦げた|変な|嫌な|いい|良い|甘い)(?:臭い|匂い|におい)が(?=す[るま]|し[てたま])/g, '$1ものの匂いが'],
      [/独立(?:し|になり)た(?=い|く|が)/g, '〔独〕になりた'],
      [/^((?:[^、。]*の)?(?:天気|気分|調子|具合|景気)|旅行|試験|試合)(は|も)どう(?:なる)?(?:の)?(?:だろう|でしょう)か?$/, '$1$2どうですか'],
      [/^([^、。はも]{1,10})(?:は|も)(?:これから|今後|将来)?どうなる(?:の)?(?:だろう|でしょう|か|んだろう|のですか|のでしょう|んですか)*$/, '$1に何が起こるでしょうか'], [/これから(?:いったい)?どうなるの?か(?:が|は)?(?=分から|わから|知ら|心配)/g, 'これから何が起こるか'],
      [/(^|それは|あれは|これは|もう)([0-9０-９一二三四五六七八九十百千何]+(?:年|日|か月|ヶ月|カ月|週間|時間|分))前(?:だった|でした|だ|です)(?=か?$)/g, '$1$2前に起こった'],
      [/^(家族|友達|友人|クラス)?みんなで(?:一緒に|いっしょに)?(?=[^、。]*(?:た|う|る|く|す|む|ぶ|ぐ|つ|ぬ|ます|ました|ましょう)$)(?![^、。]*[はが])/, function (m, a) { return (a ? a + 'は一緒に' : 'みんなが一緒に'); }], [/([はも])みんなで(?:一緒に|いっしょに)?/g, '$1みんな一緒に'],
      [/忘れず(?=[^にも、。])/g, '忘れずに'], 
      [/気付かれずに/g, '気付かれないで'],
      [/([をにもは]|^)([^、。をにもは]{1,8})に(見|気付か|知ら|聞か)(?:ら)?れ(?:ずに|ないで)/g, function (m, a, n, v) { return a + n + 'が' + { '見': '見ない', '気付か': '知らない', '知ら': '知らない', '聞か': '聞かない' }[v] + 'うちに、'; }],
      [/足元に(?:気をつけ|注意し)/g, '気をつけて歩い'],
      [/よく分かんない/g, 'よく分からない'],
      [/分かんない/g, '分からない'],
      [/次から次(?:へ)?と|次々(?:に|と)/g, '順番の中で'],
      [/(彼|彼女|私|父|母|兄|姉|僕|あなた|君)は一人暮らし(?:です|だ|をしています|をしている)/g, '$1は一人で住んでいる'],
      [/にさからって/g, 'に逆らって'],
      [/(?<!の)順番に(?=[^はもな])/g, '順番の中で'],
      [/一人ずつ(?!に)/g, '順番の中で'],
      [/(?:残念ながら|たぶん|多分|きっと)?そうだと(思|信じ)/g, 'そう$1'],
      [/([ァ-ヶー一-鿿]+)部に(?:所属して|入って)いる/g, '$1クラブに入っている'],
      [/(旅行|散歩|仕事|買い物)にでかけ/g, '$1に出かけ'],
      [/(.{1,6})の(?:お)?助けになりたい/g, '$1を助けたい'],
      [/(.{1,6})の(?:お)?助けになる人/g, '$1を助ける人'],
      [/(.{1,6})の(?:お)?助けになれる人/g, '$1を助けることができる人'],
      [/彼たち/g, '彼ら'], [/というもの(?=は)/g, ''], [/^何か(変わった|新しい|おかしな|面白い)(こと|もの)(?:は)?ない(?:か|の|ですか)?$/, '何か$1$2がありますか'], [/^(君|きみ|あなた|お前)、(?=(?:どこか)?(?:具合|体調|顔色|気分))/, '$1は'], [/(?:どこか)?(?:体調|具合|体の具合)が悪いんじゃないか/g, '病気かもしれない'], [/((?:あなた|先生|あなた方)は[^、。]*?)(話|読|行か|書か|飲ま)され(ます|る|ました|た)/g, function (m, a, v, t) { var st = ({ 話: '話し', 読: '読み', 行か: '行き', 書か: '書き', 飲ま: '飲み' })[v]; return a + st + ({ ます: 'ます', る: 'ます', ました: 'ました', た: 'ました' })[t]; }],
      [/どこか(?=(?:故障|壊れ|具合|体調|悪い|おかし))/g, ''], [/(?:体|からだ|体調|具合|体の具合)(?:の具合|の調子)?が悪い(?=[人と子]|$|[。？]|です|の|ん)/g, '病気だ'], [/(?:体調|具合)が悪かった/g, '病気だった'], [/病気だ(?=[人子])/g, '病気の'], [/病気だ(?=の|ん)/g, '病気な'], [/病気だです/g, '病気です'],
      [/い(毛|髪|目|肌|顔|体|鼻)をした(?=[一-龥])/g, 'い$1を持った'], [/変わった(?=(?:こと|もの|物|人|名前|癖|習慣|音|味))/g, '奇妙な'], [/昔の(?=(?:先生|友|恋人|仲間|写真|家|教科書|手紙))/g, '古い'], [/なかなかどうして/g, '全然'],
      [/(散歩|仕事|旅|旅行|運動|労働|作業|勉強|残業)で(とても|少し|かなり|すっかり)?(?=疲れ|くたびれ)/g, function (m, a, b) { return a + '〔因〕' + (b || ''); }], [/ののし(?=[らりるれっ])/g, '〔侮〕'], [/〔侮〕(る|った|って|り|ら)/g, function (m, a) { return ({ る: '侮辱する', った: '侮辱した', って: '侮辱して', り: '侮辱し', ら: '侮辱さ' })[a]; }],
      [/^(お?父さん|お?母さん|パパ|ママ|おじいちゃん|おばあちゃん|お兄ちゃん|お姉ちゃん)、?大?好き(?:だ|です)?(?:よ)?$/, '$1、私はあなたが大好きです'],
      [/何にでも誰にでも/g, '誰にでも'], [/のことなら(?:何でも|なんでも)(?=知)/g, 'について何でも'], [/([色い]の?)(毛|髪|目|肌|顔|体|鼻)をして(い)?(た|る|ます|ました)/g, function (m, a, b, c, d) { return a + b + 'を持って' + 'い' + d; }],
      [/どちらに(?=お?住)/g, 'どこに'], [/(恐怖|怒り|喜び|悲しみ|寒さ|暑さ|驚き|疲れ|ショック|緊張)で(?=[^、。]*(?:固ま|震え|泣|倒れ|死|動け|叫|凍|眠|声|寝))/g, '$1〔因〕'],
      [/(?:もう|すでに)?いい(?:年|歳)(?:だ|です)(ろう|ろ|よ|ね|な)*$/, 'もう若くない'], [/([一-龥ァ-ヶー]{2,})の?生まれ(です|だ|である|でした|だった)(?=$|[。よね])/g, function (m, a) { return /年|月|日|朝|夜|世紀|昭和|平成/.test(a) ? m : a + 'で生まれた'; }],
      [/((?:星|月|虹|太陽)が)出(?=て(?:い)?[るたま])/g, '$1〔有〕'], [/〔有〕て(?:い)?(る|た|ます|ました)/g, function (m, a) { return ({ る: 'ある', た: 'あった', ます: 'あります', ました: 'ありました' })[a]; }],
      [/(クリスマス|誕生日|正月|バレンタインデー|記念日)に(?=[^、。はが]*(?:もらい|もらっ|もらう|貰))/g, '$1のために'], [/いくらでも(?=[^、。]*(?:あ[るり]|作|でき|出来|買|食べ|飲))/g, 'たくさん'],
      [/救い出(?=[しすさ])/g, '救〔出〕'], [/救〔出〕(し|す|さ)/g, function (m, a) { return ({ し: '救', す: '救う', さ: '救わ' })[a]; }], [/救(?=た|て)/g, '救っ'], [/救(?=ま)/g, '救い'],
      [/^([^、。はが]+は)([^、。はがを]+)を([^、。はがを]+(?:ている|た)(?:家|車|船|建物|部屋|ビル|火)から)(?=(?:救|助け|連れ|運|引))/, '$1$3$2を'],
      
      [/((?:どんな|何の|誰の|どの|何)[一-鿿ァ-ヶー]+|いくら|いくつ|どれ|どちら|どっち)なのか(?=[をは]?(?:知|分|わか|教|説明|聞|尋|覚|忘|言|当て|訊|調べ|決め))/g, '$1か'], [/(^|は、?)今(?:は|が)?、?何時(?:なの|であるの)?か(?=[をは]?(?:知|分|わか|教|聞|尋))/g, '$1それが何時か'],
      [/((?:^|は、?)[^、。はがを]+が、?)(誰|どこ)か(?=[をは]?(?:知|分|わか|教|説明|聞|尋|覚|忘|言|当て|訊|調べ|決め|思い出))/g, '$1$2であるか'], [/((?:^|は、?)[^、。はがを]+が、?)いつか(?=[をは]?(?:知|分|わか|教|説明|聞|尋|言|訊|調べ|決め|思い出))/g, '$1いつであるか'],
      [/((?:^|は、?)(?!私|僕|俺|君|あなた|彼|彼女|誰|みんな|[^、。はが]*(?:人|者|さん|君|たち|達|子|父|母|親|兄|弟|姉|妹|先生|医者|[ァ-ヶー]{2,})が)[^、。はがを]+が、?)何か(?=[をは]?(?:知|分|わか|教|説明|聞|尋|覚|忘|言|当て|訊|調べ|決め|思い出))/g, '$1〔何〕であるか'], [/^(これ|それ|あれ)は(何|誰|どこ)か(?=[をは]?(?:知|分|わか|教|説明))/, function (m, a, b) { return a + 'が' + (b === '何' ? '〔何〕' : b) + 'であるか'; }],
      [/(者|人|私|僕|俺|君|彼|彼女|あなた|自分|親|会社)の金(?=[をはがも])/g, '$1のお金'], [/(学校|会社|仕事|授業)をよく(?=休)/g, 'よく$1を'], [/(私|僕|俺|君|あなた|彼|彼女)と同じ(?=[一-鿿ァ-ヶー]+[をにがで])/g, '$1〔比〕同じ'],
      [/(待|座|歌|話|休)(?:って|して|んで)いましょう/g, function (m, a) { return a + ({ 待: 'ち', 座: 'り', 歌: 'い', 話: 'し', 休: 'み' })[a] + 'ましょう'; }],
      [/^([^、。はがを]+)(?:について|に関して)は(私|僕|俺|君|あなた|彼|彼女|[ァ-ヶー]+)に責任が(ある|あります|あった)/, '$2は$1に責任が$3'], [/(いつか[^、。]*)忘れてしまう(?=さ|よ|$|。)/g, '$1忘れるだろう'],
      [/^(週末|休み|夏休み|冬休み|夏|冬|春|秋|人生|一日|朝|夜)は、?(?=(?:いつも|とても|あまり|本当に|すごく)?(?:短|長|楽し|退屈|大切))/, '$1が'], [/^([^、。はが]+)は([^、。は]+(?:る|い|た))ときです$/, '$1が$2時間です'],
      [/(泣|笑|走|歩|話|叫|怒|動|降)(?:き|い|り|し|び)出(し|す)(?!た?い)/g, function (m, a, t) { return a + ({ 泣: 'き', 笑: 'い', 走: 'り', 歩: 'き', 話: 'し', 叫: 'び', 怒: 'り', 動: 'き', 降: 'り' })[a] + '始め' + (t === 'す' ? 'る' : ''); }],
      [/(宿題|仕事|家事|準備|掃除|片付け|片づけ|引っ越し|勉強|料理)を手伝/g, '$1〔具〕手伝'], [/を置き忘れて(?:い)?(る|ます|た|ました)(?!ら)/g, function (m, a) { return 'を忘れ' + (/ま/.test(a) ? 'ました' : 'た'); }], [/^(.*何人かの[^、。はがを]*?)(?:たち|達)(?=[をはがに])/, '$1'],
      [/((?<!く)て|で)いい(?=(?:んだ|んです|の|です|よ|ですか)?[よねか？。]*$)/, '$1もいい'], [/(やり方|方法|使い方|作り方|書き方|読み方|運転)を覚え/g, '$1を習い'], [/を習い(?=た(?![いく])|る|て|な|よ|ま)/g, function (m, at, all) { return { た: 'を習っ', て: 'を習っ', る: 'を習〔う〕', な: 'を習わ', よ: 'を習お', ま: 'を習い' }[all.charAt(at + m.length)]; }], [/習〔う〕る/g, '習う'], [/習およ/g, '習お'],
      [/((?:[0-9０-９]+|[一二三四五六七八九十百千]+)(?:時間|日|週間|か月|ヶ月|年|分|回|度|日間|年間))も(?=[^、。はがを]*(?:座|待|寝|眠|働|歩|話|勉強|住|続|かか|雨|会|行|読|見))(?!.*(?:ない|ません|なかった))/g, '$1'],
      [/(.+(?:[るたうつ]))といい(?:です)?(?:ね|な|なあ|なぁ|のに|けど|のですが)?$/, function (m, a) { return /ている$|てる$|役に立つ$/.test(a) ? a + 'ことを望んでいます' : m; }], [/の事(?=[をがはに])/g, 'のこと'], [/(将来|未来|過去|老後|明日|昔)のことを(?=[^、。はが]{0,6}(?:考|話|心配|思))/g, '$1について'], [/([^、。はがをにへ]+)を([^、。はがをにへ]+)[にへ](行か|帰ら|来さ|戻ら|入ら|通わ)せ/g, '$1に$2へ$3せ'], [/([^、。はがをにへ]+)[にへ]([^、。はがをにへ]+)を(行か|帰ら|来さ|戻ら|入ら|通わ)せ/g, '$2に$1へ$3せ'], [/役に立(?:つ|って(?:い)?る)ことを望/g, '有益であることを望'], [/^(それ|これ|あれ)、(?=(?:取|見せ|貸|持って|食べ|飲|読|使|やめ|直|捨て|返)[^、。はがを]*(?:て|で|ください|下さい|ちょうだい|くれる|くれない)(?:よ|ね|か)*$)/, '$1を'],
      [/^(それ|これ|あれ)、(?=[^、。をがは]*(?:です|だ|い)(?:よ|ね|よね|か|の)*$|あなたが|君が|私が|彼が)(?!.*(?:たい|ない|ください|下さい|ちょうだい)(?:よ|ね|よね|か|の)*$)/, '$1は'],
      [/^(学校|会社|仕事|外|家|そこ|ここ|病院|戦争)[へに](行か|来さ|戻ら|帰ら|入ら)せないで/, '私に$1へ$2せないで'], [/(私|僕|俺)によく(?=[^、。はが]*(?:くれ|くる|きた|来))/g, '$1にしばしば'], [/(よく|しばしば)([^、。はがを]+?)の話を(し|聞)/g, '$2についてしばしば話を$3'], [/について(しばしば)?話をし/g, 'について$1話し'],
      [/どこに(隠れ|かくれ)/g, 'どこで$1'], [/(仕事|勉強|家事|育児)に追われて(?:い)?(る|ます|た|ました)/g, function (m, a, b) { return a + 'でとても忙し' + ({ る: 'い', ます: 'いです', た: 'かった', ました: 'かったです' })[b]; }], [/(?<=[^、。])日に(?=(?:帰|戻)(?:り|る|ろ|れ))/g, '日へ'], [/と金(?=[をはがも])/g, 'とお金'],
      [/(リンゴ|りんご|林檎|みかん|実|果物|柿|桃|梨|ミカン|さくらんぼ|オレンジ)(は|が)(?:木に)なる/g, '$1$2木で育つ'], [/(リンゴ|りんご|林檎|みかん|実|果物|柿|桃|梨|ミカン|さくらんぼ|オレンジ)(は|が)なる/g, '$1$2育つ'],
      [/^((?:[^、。はが]+[はが])?)もう((?:[0-9０-９]+|[一二三四五六七八九十百]+)(?:時間|日|日間|週間|年|年間|か月|ヶ月|分))も?前から、?(?=.*(?:い[るま]|住|待|知))/, '$1$2'], [/(幸運|成功|健康|幸福|幸せ|無事|回復|活躍)を(?:お)?祈(?:り|っ)し?(ます|ています|ている)/g, '$1を願い$2'], [/を願いて(い[るま])/g, 'を願って$1'],
      [/ど(?:っち|ちら)(?:の方)?[にへ](?=(?:行|曲が|向か|進|逃げ|走))/g, 'どの方向へ'], [/([^、。夏冬春秋休日年月週時朝夜昼い])の間を(?=(?:歩|通|走|抜|縫|飛|進|流れ))/g, '$1の間で'],
      [/^(きっと|たぶん|すぐに?|多分)?(?:いい|よい|良い)?友達になれ(?=る|ます|そう)/, '私たちは$1友達になれ'], [/は同じ(クラス|学校|会社|チーム|部屋|大学|グループ)(です|だ)(?=$|[よね。])/g, function (m, a, b) { return 'は同じ' + a + 'に' + (b === 'です' ? 'います' : 'いる'); }],
      [/^((?:お願いだから、?|頼むから、?|もう)?)待たせ(?=ないで|るな|て)/, '$1私を待たせ'], [/^ここが(?=[^、。]+(?:[るたう]|いる|ある)(?:場所|所|ところ|町|村|家|店|部屋|駅|国|街)(?:です|だ|ですか|なの|でした|だった)(?:か|よ|ね|の)*$)/, 'ここは'],
      [/体重が(?:少し|かなり|すごく|とても)?増え(た|ました|てきた|ている|ています)/g, function (m, a) { return ({ た: '太った', ました: '太りました', てきた: '太ってきた', ている: '太っている', ています: '太っています' })[a]; }], [/体重が減(った|りました)/g, function (m, a) { return a === 'った' ? '痩せた' : '痩せました'; }],
      [/([^、。はがを]+)が((?:上手に|うまく|もっと|自由に)*)(?=(?:話せ|弾け|書け|読め|買え|食べられ|歌え|使え)(?:たら|れば)(?:いい|よかった|良い))/g, '$1を$2'], [/すぐ(?:そこ|近く|そば)に(?=(?:あり|ある|あった|い[るまた]))/g, '近くに'], [/ちょっとした(?=[一-鿿ァ-ヶー])/g, '小さな'],
      [/(?<=[^、。])なのでは(?=(?:ない|ありません)(?:よ|ね)?$)/, 'では'],
      [/([るたうない])のではなく(?:て)?、?(?=.*(?:のだ|んだ|のです|んです)$)(.*?)(?:のだ|んだ|のです|んです)$/, '$1のではなく、$2'], 
      [/何(年|日|時間|週間|ヶ月|か月|分)(?:間)?か前/g, '数$1前'], [/何(年|日|時間|週間|ヶ月|か月|分)(?:間)?か(?:の間)?、?(?=(?:ここ|そこ|[ァ-ヶー一-鿿]+)(?:に|で))/g, '数$1間'], [/数時間間/g, '数時間'], [/数週間間/g, '数週間'],
      [/(?:一つ|ひとつ|ちょっと|少し)?お伺いしたい(?:のですが|ことがあります|ことがあるのですが|んですが)$/, '質問があります'],
      [/^((?:昨日|今日|今朝|昨夜|さっき|先週)?)([^、。はがに]+)から((?:[^、。はがをら]+に)?)電話が(?:あった|ありました|来た|来ました|かかってきた|かかってきました)$/, '$2が$1$3電話した'],
      [/お手伝いさせて(?=ください|下さい)/g, '手伝わせて'], [/(試合|ゲーム|勝負|選挙|戦い|レース)は([^、。はが]+)の勝ち(?:に終わ|で終わ)(?:った|りました)$/, '$2は$1に勝った'], [/腰(?:掛け|かけ|を掛け|をかけ|を下ろし|をおろし)(?=[てた])/g, '座っ'], [/腰(?:掛け|かけ|を掛け|をかけ)(?=[なまよ])/g, '座り'], [/腰(?:掛け|かけ|を掛け|をかけ)る/g, '座る'],
      [/(は|が|、)どうも(?=[^、。]*(?:悪い|変|おかし|苦手|好き|信じ|怪し|違|よう|らし))/g, '$1'], [/([てで])((?:私|僕|俺|彼|彼女)に)は(?=[^、。はがを]{1,5}[えけげせてねべめれ](?:ない|ません|なかった))/g, function (m, a, b) { return a + '、' + b.slice(0, -1) + 'は'; }],
      [/([0-9０-９]日|[0-9０-９]年|[0-9０-９]月)生まれ(です|だ|でした|だった)/g, function (m, a, b) { return a + 'に生まれ' + (/す|した/.test(b) ? 'ました' : 'た'); }], [/^(春|夏|秋|冬)は(?=[^、。はが]*(?:来る|来た|来ます|やって来|やってく|近づ|始ま|終わ))/, '$1が'],
      [/^([^、。]+(?:[いるた]|です|ます|だ))から[ねよな]$/, '$1'], [/^大きくなったら、?/, '大人になった時、'], [/^(?:どうぞ|どうか)?、?お幸せに(?:ね)?$/, 'あなたの幸福を願います'], [/^(本当に|私も)?そうだといい(?:ん(?:だ|です)(?:けど|が)|のですが|のだが|です)?(?:ね|な|なあ)?$/, '$1それを望みます'],
      [/熱で(?=[^、。はがを]*(?:寝|休|苦し|倒れ|うなされ|起きられ))/g, '病気の熱〔因〕'], [/仕事で(?=[^、。はがを]+[にへ](?:よく|時々|ときどき)?(?:行|来|出張|出かけ|滞在))/g, '仕事のために'],
      [/ボールペン|万年筆/g, 'ペン'],   // 1つの語 pena で言う
      // 病気で死んだ・雪で遅れた: わけの「で」= pikosu（英語の because of と同じ。docs/proposals/062）
      [/(病気|癌|がん|ガン|肺炎|風邪|高熱|熱|雪|大雪|雨|大雨|嵐|台風|地震|津波|霧|渋滞|寒さ|暑さ|恐怖|恐ろしさ|怖さ|怒り|空腹|飢え|心臓発作|過労|疲れ|悲しみ|騒音|インフルエンザ|悪天候)で(?=(?:昨日|今日|今朝|まだ|亡くな|死[んにぬ]|[^、。はがをでに]{0,6}[をにが](?:休|欠席|遅れ|遅刻|行け|来られ|行かな|来な|倒れ|壊れ|止ま|中止|眠れ)|休[んみむ]|欠席|遅れ|遅刻|震え|倒れ|寝|眠れ|行け|来られ|動け|中止|止ま|壊れ|苦し))/g, '$1〔因〕'],
      // 彼に賞が与えられた・彼は賞を与えられた: 受け身は somena（主語にならない相手を主語にしない）
      [/(^|[、。])([^、。はがをにで]+?)に(?:は)?([^、。はがを]+)が(与え|送|割り当て|渡|贈|手渡|支払|教え|見せ)ら?れ(た|ました|る|ます|ている|ています)(?=[。よねんのか？]|$)/g, passTo62], [/(^|[、。])([^、。はがをにで]+?)は([^、。はがをに]+)を(与え|割り当て|渡|贈|手渡|支払|教え|見せ)ら?れ(た|ました)(?=[。よねんのか？]|$)/g, passTo62],
      [/(何|事件|問題|事故|火事|こと|変化|戦争|地震|奇跡)(が|も|は)起き(て|た|ま|な|る)/g, function (m, a, p, k) { return a + p + '起こ' + ({ て: 'って', た: 'った', ま: 'りま', な: 'らな', る: 'る' })[k]; }],
      [/^([^、。はがを]+)って、?(?:わか|分か|知って)(?:る|ります|いる|います|いますか)?[？?か]*$/, '$1を知っていますか'], [/幸福に(?=暮ら|生き|過ご|な[らりるっ])/g, '幸せに'], [/^([^を]*)に(?=耐え(?!ら))/, '$1を'], [/^((?:[^、。]*?[^、。])?)(て|で)(?:み(?:たら|ては)|は(?=どう|いかが|$))(?:どう|いかが)?(?:ですか|でしょうか|だろうか|か)?[？?]*$/, function (m, a, t) { if (t === 'で' ? !/[んい]$/.test(a) : /(?:の|と|何|なく|てみ)$/.test(a) || !a) return m; return a + (t === 'で' ? 'だ' : 'た') + 'ほうがいい'; }], [/^([^、。]*(?:た|んだ|いだ))ら(?:どう|いかが)(?:ですか|でしょうか|だろうか|か)?[？?]*$/, '$1ほうがいい'],
      [/^([^、。はが]+[をにへ][^、。はが]*)[てで](?:あげ|上げ|差し上げ|さしあげ)ましょう(?!か)/, '私は$1〔上〕'], [/私は([^〔]*)〔上〕/g, function (m, a) { return '私は' + a + 'てあげるつもりです'; }],
      // 日曜日でも働く・日本でも人気だ: 「日曜日だが」ではなく、「日曜日にも」（docs/proposals/062）
      [/(^|は、?|[、。])今で(?:も|さえ)(?:まだ)?、?(?=[^、。])/g, '$1まだ'],
      [/(^|は、?|[、。])((?:[月火水木金土日]曜日?|平日|休日|休みの日|祝日|週末|春|夏|冬|秋|朝|昼|夜|夜中|真夜中|早朝|夕方|クリスマス|正月|一月|八月|昼間|冬の間|夏の間))で(?:も|さえ|すら)、?(?=[^、。])(?!い[いけ]|よ[いかろ]|良|構|かま|大丈夫|な[いかく]|ある|OK|オーケー)/g, '$1$2にも'],
      [/^((?:(?!どこ|何|誰|いつ|どれ|それ|これ|あれ|どんな)[^、。はがをにでも]){1,10}(?:家|学校|会社|日本|外国|中国|アメリカ|イギリス|フランス|ドイツ|公園|店|部屋|海外|電車|仕事場|職場|図書館|病院|駅|村|町|都市|都会|田舎|国|島|山|海|川)|家|学校|会社|日本|外国|中国|アメリカ|イギリス|フランス|公園|海外|職場|図書館|病院|駅|村|町|都会|田舎)で(?:も|さえ|すら)、?(?=[^、。])(?!い[いけ]|よ[いかろ]|良|構|かま|大丈夫|な[いかく]|ある)([^、。]*[。]?)$/, function (m, a, b) { return /^(?:行|寄|出かけ)/.test(b) ? a + 'に' + b : /[はがも]/.test(b) ? m : '〔又〕' + a + 'で' + b; }],
      [/^([^、。は]+は)((?:日本|外国|中国|アメリカ|イギリス|フランス|海外|学校|会社|家|職場|田舎|都会|世界))で(?:も|さえ|すら)、?(?=[^、。])(?!い[いけ]|よ[いかろ]|良|構|かま|大丈夫|な[いかく]|ある)([^、。はが]*[。]?)$/, '$1〔又〕$2で$3'], [/(^|は、?)([^、。はがを]{1,6}の日)でも(?=[^、。])(?!い[いけ]|よ[いかろ]|良|構|かま|大丈夫|な[いかく]|ある)/g, '$1$2にも'],
      [/^([^、。はがをにで]*(?:子供|子ども|大人|人|先生|学生|生徒|男|女|母|父|老人|赤ちゃん|専門家|素人|初心者|医者|猿|犬|猫))で(?:も|さえ|すら)(?=[^、。はが]*(?:る|う|く|す|つ|ぬ|ぶ|む|ぐ|た|ます|い|ません|です)(?:よ|ね)?[。]?$)(?!い[いけ]|よ[いかろ]|良|構|かま|大丈夫)/, '$1も'],
      // 第39弾の語の使い方
      [/ジョギングを(?=[すし])/g, 'ジョギング'], [/生命(?!保険)/g, '命'], [/子供の(?:頃|ころ)の/g, '子供時代の'], [/万事/g, 'すべて'],
      [/順調(だ|です|だった|でした)(?=よ|ね|$)/g, function (m, a) { return '順調に進んで' + (/た$/.test(a) ? 'いた' : 'いる'); }], [/順調に(?:い|行)っ([てた])/g, function (m, a) { return '順調に進ん' + (a === 'て' ? 'で' : 'だ'); }],
      [/(?<=[^、。])に直面(?=[すし])/g, 'を直面'], [/打ち勝/g, '勝'], [/に富(?:んでいる|んでいます|む)(?=よ|ね|$)/g, 'がたくさんある'], [/を回想(?=[すし])/g, 'を思い出'], [/思い出する/g, '思い出す'], [/やる気が出(?:ない|ません)/g, 'やる気がない'], [/([てで])み?たら(?=よ?$)/, function (m, a, at, all) { return a + 'みてはどうですか'; }],
      [/失業(?:中)?(だ|です|だった|でした)/g, '〔失業〕$1'], [/失業して(いる|います|いた|いました)/g, function (m, a) { return '〔失業〕' + (/た$/.test(a) ? 'だった' : 'だ'); }],
      [/太り(?:す|過)ぎ(だ|です|だった|でした)(?=よ|ね|$)/g, '〔太過〕$1'], [/太り(?:す|過)ぎ(?:て(?:いる|います))?(?=よ|ね|$)/g, '〔太過〕だ'],
      [/国内(?=[一-鿿ァ-ヶ]{2})/g, '国内の'], [/個人的な?(?=[一-鿿]{2})/g, '私的な'], [/(社会|肉体|身体)的(?=[一-鿿]{2})/g, '$1的な'],
      [/(^|[はがも、])(?:とても|本当に|すごく)?ほっと(?:した|しました)(?:よ|ね)?$/, '$1〔ほっと〕だった'], [/ほっと(?:する|します|している|しています)(?:よ|ね)?$/, '〔ほっと〕だ'],
      [/わくわく(?=させ)/g, '興奮'], [/わくわくして(?=い?[るたま])/g, '興奮して'], [/(^|[とはもに、])わくわくす(?:る|ます)(?:よ|ね)?$/, '$1興奮している'], [/興奮(?:する|させる)(?=[一-鿿ァ-ヶ])/g, 'わくわくする'],
      [/いらいらする(?:よ|ね)?$/, 'いらいらしている'], [/ご記入(?:くだ|下)さ/g, '書いてくださ'], [/を記入(?=[しす])/g, 'を記入'],
      [/害になる(?=[一-鿿ァ-ヶ])/g, '害を与える'], [/害に(?:なる|なります)(?:よ|ね)?$/, '害を与える'], [/離陸(?=[しす])/g, '出発'], [/上昇し(?=[てた])/g, '上がっ'], [/上昇(?:する|します)/g, '上がる'],
      [/不注意(?=だ|です|な)/g, 'そそっかし'], [/そそっかし(だ(?!っ)|です|な(?=[一-鿿]))/g, 'そそっかしい'], [/そそっかし(だった|でした)/g, 'そそっかしかった'],
      [/の名人(?=だ|です)/g, 'の専門家']
    ];
    var JA_REWRITE61 = [
      [/ばっかり/g, 'ばかり'], [/なにか/g, '何か'], [/ひも(?=[をがはで])/g, '紐'], [/おじぎ/g, 'お辞儀'], [/どっか(?=[でにへの他、]|行)/g, 'どこか'], [/^いや、/, 'いいえ、'], [/がん(?=で(?:亡|死))/g, '癌'], [/大体/g, 'だいたい'], [/なんでも(?!ない|あり)/g, '何でも'], [/お辞儀(?=し|す)/g, 'お辞儀を'], [/(何|なん)とおっしゃ(った|いました)/g, function (m, a, b) { return '何と言' + (b === 'った' ? 'った' : 'いました'); }], [/(?:何|なん)と(?:いって|言って)も/g, '何を言っても'],
      // 〜に過ぎない・ただの・ほんの
      [/((?:^|[はが、])(?:まだ)?)(?:ただの|単なる|ほんの)?([^、。はがを]+?)に(?:過|す)ぎ(?:ない|ません)(?:んだ|のだ|です)?(?:よ|ね)?$/, '$1$2だけだ'], [/((?:^|[はが、])(?:まだ)?)(?:ただの|単なる|ほんの)(?=[^、。はがを0-9０-９一二三四五六七八九十])([^、。はがを]+?)(だ|です|だった|でした|だよ|さ)(?:よ|ね)?$/, function (m, a, b, c) { return a + b + 'だけ' + (/^だ?[よさ]$/.test(c) ? 'だ' : c); }], [/ほんの(?=[0-9０-９一二三四五六七八九十])/g, 'たった'],
      // 空だ = 空っぽだ（そら ではない）
      [/^(.+?[はがも])、?(?:空|空っぽ|からっぽ|カラ)(だ|です|だった|でした|だとわかった)(?:よ|ね)?$/, function (m, a, b) { return /天気|^[はがも]$/.test(a) ? m : a + '空の物' + b; }], [/空っぽの|からっぽの/g, '空の'], [/^(?:空っぽ|からっぽ)(だ|です|だった|でした)/, '空の物$1'],
      // そのまま・このまま・昔のまま・閉まったまま
      [/(?:それは|それを)?(?:その|この)ままに(?:して|しと)(?:お(?:いて|き))?(?:ください|下さい|くれ|なさい|いて|ね)?$/, 'それを変えないでください'], [/^([^、。はが]+)は(?:その|この)ままに(?:して|しと)(?:お(?:いて|き))?(?:ください|下さい|くれ|なさい|いて|ね)?$/, '$1を変えないでください'],
      [/^(.+?は、?)(?:今も|まだ)?(?:昔|前|以前|その|もと|元)のまま(?:だ|です|である)(?:よ|ね)?$/, '$1変わっていない'], [/^([^、。]+[はが])、?([^、。はが]*?)た(?:まま)(だった|でした)$/, '$1まだ$2ていた'], [/^([^、。]+[はが])、?([^、。はが]*?)た(?:まま)(だ|です|である)$/, '$1まだ$2ている'], [/([っいし])たまま、?(?=[^だでに])/g, '$1て、'],
      // 〜どころではない・AどころかBも
      [/^(.+?は)、?([^、。はがを]+?)な?どころ(?:では|じゃ)(ない|ありません)(?:よ)?$/, '$1全然$2では$3'], [/([^、。はがを]+)どころか、?([^、。はがを]+)(?:さえ|すら|も)(?=[^、。]*(?:ない|ません)$)/, '$1も$2も'],
      // ところ
      [/^(?:今|これ|現在)までのところ、?/, '今まで、'], [/^今のところ、?/, '今、'], [/^このところ、?/, '最近'], [/([一-鿿ァ-ヶー](?:さん|くん|ちゃん)?)の(?:ところ|所)(?=[でに](?!は))/g, function (m, a, at, all) { return /[彼君私僕俺女者員生人]$|さん$|くん$|ちゃん$/.test(a) ? m : a; }],
      [/((?:たい|いる|いない|できる|住む|静かな|[^、。はがを]{1,4}しい|[^、。はがを]{1,4}な|よい|いい|暗い|高い|広い|狭い|寒い|暑い|明るい|近い|遠い|安全な))(?:ところ|所)(?=[はがもに]|で(?!す)|を|へ)/g, '$1場所'], [/所(?=(?:は|が)(?:ない|ありません|ある|あります))/g, function (m, a, all) { return /[たいるなの]$/.test(all.slice(0, a)) ? '場所' : m; }], [/いろんな/g, 'いろいろな'],
      // 点検 第3回の §5 の型: 〜でもいい・人に聞く・もう二つ・どういう意味・お名前・日が昇る・迷っている・もらいたくない
      [/^([^、。はがを]*?(?:明日|明後日|あさって|来週|来月|今日|今度|今週|今夜|後|曜日|月|日|時|午後|午前|朝|夜|週末))でも(?:いい|よい|良い|大丈夫|構わない|かまわない)(です|だ)?(か|かな|の)?(?:よ|ね)?$/, function (m, a, b, c) { return a + 'は良い' + (b === 'です' ? 'です' : '') + (c ? 'か' : ''); }],
      [/^([^、。はがを]{1,8}(?![てで]).)でも(?:いい|よい|良い|大丈夫|構わない|かまわない)(です|だ)?(か|かな|の)?(?:よ|ね)?$/, function (m, a, b, c) { return isN60(a) && !/何|誰|どこ|いつ|どれ/.test(a) ? a + 'も良い' + (b === 'です' ? 'です' : '') + (c ? 'か' : '') : m; }],
      [/((?:先生|友達|友人|警官|警察|医者|店員|駅員|彼|彼女|私|僕|君|あなた|母|父|兄|姉|弟|妹|両親|人|誰|誰か|さん|くん|君|ちゃん|社長|上司|トム|メアリー|みんな|本人|係員|専門家)(?:たち|達|ら)?)に(?:も|は)?((?:[^、。はがに]{1,12}を)?)聞(?=い(?:た|て|てい)|き(?:ま|な|に|たい)|く(?:$|べき|の|と|ため|つもり|よ)|け|こう)(?!いてもら|いてくれ|いてほし)/g, function (m, a, b, at, all) { return /(?:話|音楽|歌|声|噂|ニュース|曲|音)を$/.test(b) || /^聞いた(?:話|と|ところ)|^聞こえ/.test(all.slice(at + m.length - 1)) ? m : a + 'に' + b + '尋ね〔聞〕'; }],
      [/尋ね〔聞〕(い(?=た|て)|き|く|け(?:ば|る)|こう)/g, function (m, a) { return '尋ね' + { 'い': '', 'き': '', 'く': 'る', 'けば': 'れば', 'ける': 'られる', 'こう': 'よう' }[a]; }],
      [/もう([0-9０-９一二三四五六七八九十]+)(つ|個|枚|冊|本|杯|匹)(?=(?:くだ|下さ|お願|欲し|ほし|必要|いる|買|食べ|飲))/g, function (m, a, b) { return /^(?:1|１|一)$/.test(a) ? m : '別の' + a + 'つの物を'; }], [/(別の)([0-9０-９一二三四五六七八九十]+)つの物を(?=欲し|ほし|必要|いる)/g, '$2つの別の物が'], [/別の([0-9０-９一二三四五六七八九十]+)つの物を/g, '$1つの別の物を'], [/もう(?:一|1|１)人(?:が|は)?(?=来|い(?:る|た|ま)|必要|増)/g, '別の人が'],
      [/^(.+?)(?:は|って|、)、?(?:どういう|どんな|何の)意味(?:です|なの|なん|だ)?(?:ですか|か|の|だ)?$/, '$1は何を意味しますか'], [/^(?:それは)?(?:どういう|どんな)意味(?:です|なの)?(?:か)?$/, 'それは何を意味しますか'],
      [/^(?:あなたの|君の)?(?:お)?名前(?:を|は)?(?:教えて|伺って|聞いて|お?伺い|お?聞かせて|うかがって|お教え)(?:も)?(?:いただけます|くれます|くださいます|くださいません|もらえます|いただけません|もらえません|くれません|いいです|よろしいです|よろしいでしょう|できます|いいでしょう)か$/, 'あなたの名前は何ですか'], [/^(?:お|あなたの)名前(?:を|は)?(?:教えて|聞かせて)(?:ください|下さい|くれ|ちょうだい|ね)?$/, 'あなたの名前を教えてください'],
      [/(^|[、はがにとの])日が(?=昇|沈|出て|のぼ|しず)/g, '$1太陽が'], [/日の入り/g, '日没'],
      [/(か(?:どうか)?)(?:で)?(?:を)?迷って(?:い)?(る|ます|た|ました)(?:の|ん)?(?:です|だ)?(?:よ|ね)?$/, function (m, a, b) { return a + '決められ' + { る: 'ない', ます: 'ません', た: 'なかった', ました: 'ませんでした' }[b]; }],
      [/^((?:[^、。はがを]*の)?(?:学生|生徒|友達|友人|子供|客|選手|先生|隣人|同僚|仲間|乗客|住民|人)(?:たち|達)?)の誰も(?=[^、。]*(?:ない|ません|なかった)(?:でした|よ|と|ん|$))/, '$1は誰も'],
      [/^(?:私は|僕は)?([^、。はがを]+に)(?:お願いしたい|頼みたい|お頼みしたい)(?:こと|事)が(?:ある|あります|あるんです|あるんだ)(?:が|けど)?(?:よ|ね)?$/, '私は$1頼みたいことがあります'], [/^(?:お願いしたい|頼みたい)(?:こと|事)が(?:ある|あります|あるんです|あるんだ)(?:が|けど)?(?:よ|ね)?$/, '私はあなたに頼みたいことがあります'],
      [/^(.+?)で(?:は)?(十分|充分)(だ|です|だった|でした)(?:よ|ね)?$/, function (m, a, b, c) { return /[はがを]/.test(a) ? m : a + 'は十分' + c; }],
      [/残りの(?=[一-鿿ァ-ヶー])(?!人生|時間)/g, '残っている'], [/残り(?=[をはが])/g, '残った物'],
      // 気・身・見・仲・腹・方・中・辺 など、1字だけ残っていた形
      [/身長が(?=高|低)/g, '背が'], [/のことが気になる$/, 'について考えている'], [/^([^、。はがを]+は、?)?([^、。はがを]+)が気にな(る|ります|って(?:い)?(?:る|ます))$/, function (m, a, b) { return (a || '') + b + 'について考えている'; }], [/気が進(?:まない|みません)/g, 'したくない'], [/気の?せい(?:だ|です)$/, 'それは想像だ'],
      [/曲がり角/g, '角'], [/(^|[のをがは])見方(?=を変|が変|が違|は違)/g, '$1考え'], [/生き方/g, '生きる方法'], [/見ていられ(ない|なかった|ません)/g, function (m, a) { return '見ることができ' + a; }], [/見覚えがある/g, '前に見たことがある'], [/見かけより/g, '見えるより'], [/身を守(?=[るりっら])/g, '自分を守'], [/ないより(?:は)?(?:まし|マシ)(だ|です)/g, '何もないより良い'],
      [/近ごろ|近頃/g, '最近'], [/(?:一晩中|夜通し|夜中ずっと)/g, '〔終夜〕'], [/一日じゅう/g, '一日中'],
      [/お金持ち/g, '金持ち'], [/金持ち(なら|だったら)(?=[^、。]*[、一-鿿])/g, '裕福$1'],
      [/(?:すっかり|とても|ひどく)?腹を立て(た|て|る|ました|ます|ている)(?!直)/g, function (m, a) { return ({ た: '怒った', て: '怒って', る: '怒る', ました: '怒りました', ます: '怒ります', ている: '怒っている' })[a]; }], [/仲の(?:良い|いい|よい)友達/g, '親しい友達'], [/仲が(?:良い|いい|よい)(?=$|です|よ|ね)/g, '良い友達だ'], [/([^、。はがを]+)と仲(?:良|よ)く(?:して|やって)(?:い)?(?:る|ます)(?:よ|ね)?$/, '$1の良い友達だ'], [/仲(?:良|よ)く(?:して|やって)(?:い)?(?:る|ます)(?:よ|ね)?$/, '良い友達だ'],
      [/大いに/g, 'とても'], [/([がは])(昨日|昨夜|今朝|先週)(?:の)?(?:事|こと)(だった|でした|だ|です)/g, '$1$2$3'], [/息を引き取(った|りました)/g, function (m, a) { return '亡くな' + (a === 'った' ? 'った' : 'りました'); }], [/卵を生(?=[むみんま])/g, '卵を産'],
      [/から(?:の)?便り/g, 'から手紙'], [/便り(?=[をがは])/g, '手紙'], [/([たる])後は(?=[^、。])/g, '$1後に'], [/([^、。はがをに\s]{1,6}(?:おう|こう|ごう|そう|とう|のう|ぼう|もう|ろう|よう))と(提案|決心|決意|決め|誘)/g, function (m, a, b) { var d = volOf61(a); return d ? d + 'ことを' + (/^決(?:心|意)$/.test(b) ? '決め〔決心〕' : b) : m; }], [/決め〔決心〕(した|しました|している|して|する)/g, function (m, a) { return { した: '決めた', しました: '決めました', している: '決めている', して: '決めて', する: '決める' }[a]; }],
      [/医者を呼びに(?:やり|行かせ|やっ)(なさい|た)/g, function (m, a) { return '医者を呼' + (a === 'た' ? 'んだ' : 'びなさい'); }], [/(この|その|あの)語(?=[はがをの])/g, '$1単語'], [/(^|[はがをに、])実に/g, '$1とても'], [/我が家/g, '私の家'], [/(?<!怪)我が(?=[一-鿿])/g, '私の'], [/今週末/g, 'この週末'], [/のほうが/g, 'の方が'], [/(赤|青|白|黒)のより/g, '$1い物より'], [/時計(は|が)狂って(?:い)?(?:る|ます)(?=$|よ|ね)/g, '時計$1正しくない'], [/(?:気が)?狂って(?:い)?(る|ます)(?=$|よ|ね)/g, 'クレイジーだ'], [/(?<!通)([えみきりびしっ])過ぎ(?=[だる])/g, '$1すぎ'], [/すぎだ(?:よ|ね)?$/, 'すぎる'],
      [/もう([0-9０-９一二三四五六七八九十]+時)過ぎ(だ|です)?/g, 'もう$1を過ぎた'], [/試験に通(?=[るりっら])/g, '試験に合格す〔通〕'], [/合格す〔通〕(る|り|った|って|らな)/g, function (m, a) { return '合格' + { る: 'する', り: 'し', った: 'した', って: 'して', らな: 'しな' }[a]; }], [/この間の(?=[月火水木金土日]曜)/g, '前の'], [/概して|一般に(?=[^、。]*[はがも])/g, '一般的に'], [/申し出(?=[をはが])/g, '提案'], [/皿洗い(?!を?[しす])/g, '皿を洗うこと'],
      [/置き忘れ/g, '忘れ'], [/(^|[はがも、])余り(?=[^、。]*(?:ない|なかった|ません|なくて))/g, '$1あまり'], [/信じれな/g, '信じられな'], [/([0-9０-９一二三四五六七八九十]+(?:分|時間))おきに/g, '$1ごとに'], [/(騒音|雨|雪|病気|事故|風|嵐|台風|怪我|けが|地震|火事|渋滞|暑さ|寒さ|ストライキ)のために、?/g, '$1のせいで'], [/([^、。はがを]+[てで])くれる(?:ん)?(?:だったら|なら)/g, function (m, a) { var d = dictOf60(a); return d ? d + 'なら' : m; }], [/([のい]方が)ずっと(?=[^、。]*[いだるす]$)/g, '$1もっと'], [/ゆっくりし(?=て|た|ま)/g, '休〔息〕'], [/休〔息〕(ていた|てました|ていました|ている|てる|ています|て|た|ました|ます)/g, function (m, a) { return '休' + (/^[てた]/.test(a) ? 'ん' + a.replace(/^て/, 'で').replace(/^た/, 'だ') : 'み' + a); }], [/(その|あの)辺(?=[でにはのを])/g, '$1場所'],
      [/([てで])みな(?=$|[よ。！!])/, '$1みて'], [/よく(?=[^、。]*(?:聴い|聞い|行っ|来|見|食べ|飲ん|読ん|泣い)て(?:い)?(?:る|ます)(?:よ|ね)?$)/, 'しばしば'], [/二度と再び/g, '二度と'], [/取って来てあげ(る|ます|よう)/g, function (m, a) { return '取って来' + a; }], [/([^、。はが]+)を(?:背中に)?(?:おぶって|おんぶして|背負って)(?:行|い)った/g, '$1を背中で運んだ'],
      [/([^、。\s]{1,4})くて\1くて$/, 'とても$1い'], [/用意ができて/g, '準備ができて'],
      [/(彼氏|彼女|彼|恋人|私|僕|俺|君|あなた|トム|メアリー)を振った/g, '$1と別れた'], [/はいかがなさいますか/g, 'は何がいいですか'], [/心[行ゆ]くまで/g, '十分に'], [/(?<![太電火加体放情])熱が(ある|あった|あります|ありました)(?=$|[^、。]{0,6}$|ので|から|けど|のに)/, function (m, a, i, t) { return /(?:スープ|鍋|部屋|水|お?湯|鉄|石|機械|太陽)(?:は|に)/.test(t) ? m : '発熱が' + a; }],
      // 持って行く は「持つ」ではなく「運ぶ」（kalo）
      [/持って(?:行|い)(か|き|く|け|こう|っ)(?=($|.)(.?))/g, function (m, a, b, c) { return a === 'っ' && !/[てた]/.test(b) ? m : a === 'き' && /^(?:た|て)$/.test(b) && c !== 'い' ? m : { か: '運ば', き: '運び', く: '運ぶ', け: '運べ', こう: '運ぼう', っ: '運ん' }[a]; }], [/運ん([てた])/g, function (m, a) { return '運ん' + (a === 'て' ? 'で' : 'だ'); }], [/([てで])あげて(?=$|[。！!]|ください|くれ)/g, '$1'],
      [/([^、。はがをにで]+と)((?:約)?[0-9０-９一二三四五六七八九十]+(?:分|時間|日間|週間|か月|ヶ月|年間)(?:も|ほど|くらい)?)(?=話|電話|おしゃべり|喋|しゃべ)/g, '$2$1'],
      [/([^、。はが]+)は、?(?:朝の|午前の?)?([^、。]*?時(?:半)?|明日|来週|来月|来年|[一二三四五六七八九十0-9０-９]+月)から(?:だ|です)(?:よ|ね)?$/, '$1は$2に始まる'], [/([ぁ-んァ-ヶ一-鿿]{1,6})中心に(回|動)/g, '$1を中心に$2'],
      [/(りんご|リンゴ|みかん|桃|梨|果物|実|サクランボ|レモン|オレンジ)([はが])木になる/g, '$1$2木に育つ'], [/([^、。]+)のは(当然|当たり前|自然|不思議|変|おかしい|残念|明らか|本当|事実)(だった|でした|だ|です|である)?$/, function (m, a, b, c) { return b === '当然' || b === '当たり前' ? a + 'ことは自然' + (c || 'だ') : m; }],
      [/^(今まで|これまで)(?:に)?([^、。]+[ただ])(?:もの|者|人)は(?:誰も)?いない$/, '誰も$2ことがない'],
      [/(名前|年齢|道|理由|住所|電話番号|意見|時間|時刻)を(?:聞|訊)か(れ)/g, '$1を尋ねら$2'], [/((?:スカート|ズボン|ジーンズ|靴下?|くつ|ブーツ|パンツ|サンダル|スリッパ|スニーカー|タイツ)を)は(い|き|く|け|こう|かな)/g, '$1着〔履〕$2'], [/着〔履〕(い(?=[てた])|き(?=[またな])|く|け|こう|かな)/g, function (m, a) { return { い: '着', き: '着', く: '着る', け: '着ろ', こう: '着よう', かな: '着な' }[a]; }],
      [/^どうして([^、]*と(?:知|分か|わか)[^、]*)$/, 'どうやって$1'], [/話をして聞かせ(た|る|て|ま)/g, '話を話し$1'], [/を話し(る|た|て|ま)/g, function (m, a) { return 'を話' + { る: 'す', た: 'した', て: 'して', ま: 'しま' }[a]; }], [/話を話/g, '話を話'],
      [/^(?!.*(?:昨日|今日|あなた|君|きみ))([^、。はが]+)は(?:一体|いったい)?どうしたの?(?:です)?か?$/, '$1に何が起こりましたか'], [/会ってきて$/, '会いに行って'], [/^(それ|これ)は((?:とても|すごく|本当に)?)助か(る|ります|った|りました)(?:よ|ね|わ)?$/, function (m, a, b, c) { return a + 'は' + b + '役に立' + (/た$/.test(c) ? 'った' : 'つ'); }],
      [/([^、。]+)のためなら、?/g, '$1のために'], [/準備(?:は|も)?できて/g, '準備ができて'],
      [/喜んで(?=する|し(?:ます|ましょう|た|よう)|や[るりろ])/g, '嬉しくそれを'], [/喜んで(?=[^、。]*(?:行|参加|手伝|助け|会|し(?:ます|ましょう|た|よう)|する|やり|やる|引き受|受け|働|歌|貸|教え|払|待|話|あげ|来|食べ|飲|着|読|買))(?!い)/g, '嬉しく'], [/([うくぐすつぬぶむる])(?:ため(?:の)?)?(?:準備|用意|支度)[がは](?:できて(?:い)?(る|ます|た|ました)|できた|できました)/g, function (m, a) { return a + 'ために〔用意済〕だ' + (/いた|てた/.test(m) ? 'った' : ''); }], [/([一-鿿]{2})の(?:準備|用意|支度)が(?:できて(?:い)?(?:る|ます)|できた|できました)/g, function (m, a) { return /(?:夕食|夕飯|朝食|昼食|食事|料理|風呂)/.test(a) ? m : a + 'のために〔用意済〕だ'; }],
      [/(で(?:[^、。はが]*)|昨日|今日|先週|今朝|昨夜|偶然|ばったり|たまたま)、?([ァ-ヶー]+|[^、。はが]*(?:さん|先生|友達|彼|彼女))にあ(った|う|って|わ|い(?=ま|た))/g, '$1$2に会$3'], [/([ァ-ヶー]+さん|友達|彼|彼女|人|先生)にあ(ったこと|いた|いま|えて|えた|える|うため|うつもり|わな)/g, '$1に会$2'],
      [/^([^、。はが]+)なら、?(?=[^、。]+(?:の[上下中横隣前後]|に(?:ある|あります|いる|います))(?:だ|です)?(?:わ?よ|ね)?$)/, '$1は'], [/を耳に(し|する)/g, function (m, a) { return a === 'し' ? 'を聞い' : 'を聞く'; }], [/を聞い(ま|な)/g, 'を聞き$1'],
      [/(?:いろいろ|色々)?(?:と)?お世話になりました/g, '助けてくれてありがとう'], [/^([^、。はが]+)は(見|読ん|聞い|話し)て(?:い)?て(楽し|面白|おもしろ|つまらな|退屈)/, function (m, n, v, a) { return n + 'を' + { 見: '見る', 読ん: '読む', 聞い: '聞く', 話し: '話す' }[v] + 'のは' + a; }], [/(?:いろいろ|色々)と?(?=助けてくれて|手伝ってくれて)/g, ''],
      [/(学校|仕事|会社|授業|クラス|練習|大学)を休(んだ|む|みました|みます|んで(?:い)?る|んで|もう|みたい)/g, function (m, a, b) { return a + 'に行' + { んだ: 'かなかった', む: 'かない', みました: 'きませんでした', みます: 'きません', んでる: 'っていない', んでいる: 'っていない', んで: 'かないで', もう: 'くのをやめよう', みたい: 'きたくない' }[b]; }], [/^([0-9０-９二三四五六七八九十]+)人とも/, '$1人は'],
      [/([てで])しまってい(る|ます)/g, '$1しまった'], [/^(春|夏|秋|冬|[^、。はが]*(?:春|夏|秋|冬|朝|夜|季節))は((?:あまり|とても|本当に)?)(好き|嫌い|大好き|大嫌い)/, '$1が$2$3'], [/のももっとも(?=だ|です)/g, 'のは当然'], [/^((?:僕|俺|私|我々|あたし|うち)(?:たち|達|ら)?)(?=一緒に|みんなで|二人で)/, '$1は'],
      [/雨[はが]上が(っ|る|ら|り)/g, function (m, a) { return '雨がや' + { っ: 'ん', る: 'む', ら: 'ま', り: 'み' }[a]; }], [/雨がやんた/g, '雨がやんだ'], [/([えけせてねべめれ])ばどう(?:ですか|でしょうか|だろう|かな|か)?$/, '$1ばいいですか'], [/一緒に行けばいいですか$/, '一緒に行くべきです'], [/([^、。はが]+)のどちらか(が|は)/g, function (m, a, b) { return /[二２2]人/.test(a) ? a + 'の一人' + b : m; }],
      [/(は|も|が)([^、。はが]*(?:私|僕|俺|君|きみ|あなた|彼|彼女|誰|だれ|[ァ-ヶー]|さん|先生|父|母|兄|姉|弟|妹|友達|おじ|おば|叔父|叔母|たち|達|僕ら|俺ら|彼ら|われわれ|我々))の(?:だ|です|なの|なんです|でした|だった)?(か)?(よ|ね|わ)?(?=$|。)/g, function (m, a, n, k, y) { return a + n + 'のもの' + (/でした|だった/.test(m) ? 'だった' : k || /の$/.test(m) ? 'ですか' : 'です') + (y || ''); }],
      [/(^|、)([^、。はが]*(?:私|僕|俺|君|あなた|彼|彼女|[ァ-ヶー]|さん|先生|父|母|兄|姉|弟|妹|たち|達))の(は|が|より|も(?![のとっう]))(?=[^、。])/g, '$1$2のもの$3'],
      [/のもとで(?=[^、。]*(?:学|勉強|働|習))/g, 'と一緒に'],
      [/を勝ち取(った|る|ります|りました)/g, function (m, a) { return 'を得' + { った: 'た', る: 'る', ります: 'ます', りました: 'ました' }[a]; }], [/^どうした(?:んだ|んです|のです|のだ)?(?:か)?$/, 'どうしたの'],
      [/((?:花|月|空|星|景色|声|顔|夕日|夕焼け|虹|湖|海|山|目|髪|絵|写真|歌|ドレス|庭|桜|紅葉|雪|彼女|君|あなた|お母さん|母|妹|姉|娘|妻|女性|女の子|女|さん|(?<![ァ-ヶー])(?!キッチン|トイレ|テーブル|シャツ|ホテル|レストラン|ベッド|バス|コップ|グラス|ナイフ|タオル|シーツ)[ァ-ヶー]{2,}|こと)(?:は|が|も)(?:とても|本当に|すごく|実に|なんて|一番)?)きれい(?=だ|です|で|よ|ね|$|。)/g, '$1綺麗'], [/(とても|本当に|すごく|一番)?きれいな(?=花|月|空|星|景色|声|顔|夕日|虹|湖|海|山|目|髪|絵|写真|歌|ドレス|庭|女|人|娘|少女|色|町|街|国|島|鳥|蝶|字)/g, function (m, a) { return (a || '') + '綺麗な'; }],
      [/(きれい|綺麗|静か|元気|好き|本当|簡単|便利|必要|可能|正直|安全|親切|幸せ|本気|人|物|者|日)でない(?=$|。|です)/g, '$1ではない'], [/(が|の)(?:(一番|本当に|今|とても))?欲しい(?=物|もの|本|車|人|服|家|おもちゃ|の(?:は|が))/g, function (m, a, b) { return 'が' + (b || '') + '欲する'; }],
      [/([^、。はがをも]+ない)と$/, function (m, a) { return a.replace(/ない$/, 'なければならない'); }], [/(あなた|先生|社長|皆さん|さん|様)(は|も|が)([^、。]*)行かれ(ます|る|ました|た)/g, function (m, a, b, c, d) { return a + b + c + { ます: '行きます', る: '行く', ました: '行きました', た: '行った' }[d]; }],
      [/^(.+?)から(.+?)まで(?:は)?どれ(?:ぐらい|くらい|ほど)(?:の距離が)?(?:ある|あります|離れている|離れています)/, '$2は$1からどれくらい遠い'], [/^((?:もっと|少し|もう少し)?)([一-龥]{1,2}[ぁ-ん]{0,1})くして(ください|下さい|くれ|よ)?$/, '$1それを$2くして$3'],
      [/雨の場合の用心に/g, '雨に備えて'], [/雨が降るといけないから/g, '雨に備えて'], [/に(は)?(親切|優しく|正直|誠実|寛大|寛容|忠実)であれ/g, 'に$2にしなさい'], [/に優しくにしなさい/, 'に優しくしなさい'], [/(正直|誠実|勇敢|謙虚|親切|勤勉|幸せ)であれ$/, '$1にしなさい'], [/うまくやった(?=ね|よ|$)/, '成功した'],
      [/に侵略(?=し|する)/g, 'を侵略'], [/^((?:今日|今夜|今朝|外|夜|朝)は)?冷えます(ね|よ|な)?$/, '$1寒いです$2'], [/うまくいっ(?=て|た)/g, 'うまく行っ'], [/(何|なん)のことを(?:言って|いって|話して)/g, '何について話して'],
      [/([えけせてねべめれげぜじび見])ずに(?:は)?(?:いられ|おれ)(ない|ません|なかった|ませんでした)/g, '$1るのを止められ$2'], [/せるのを止められ/g, 'するのを止められ'], [/([わかがさたなばまら])ずに(?:は)?(?:いられ|おれ)(ない|ません|なかった|ませんでした)/g, function (m, a, b) { return { わ: 'う', か: 'く', が: 'ぐ', さ: 'す', た: 'つ', な: 'ぬ', ば: 'ぶ', ま: 'む', ら: 'る' }[a] + 'のを止められ' + b; }],
      [/でありますように$/, 'だといいな'], [/できますように$/, 'できるといいな'], [/([いきしちにびみりぎ])ますように$/, function (m, a) { return { い: 'う', き: 'く', し: 'する', ち: 'つ', に: 'ぬ', び: 'ぶ', み: 'む', り: 'る', ぎ: 'ぐ' }[a] + 'といいな'; }], [/来くといいな$/, '来るといいな'], [/([えけせてねべめれげ見])ますように$/, '$1るといいな'],
      [/すぐ(?=後ろ|隣|そば|近く|前に|上に|下に)/g, ''], [/^(.+?は|)(.*(?:[っいんし][ただ]))もの(?:だ|です)$/, function (m, a, b) { return /^(?:こ|そ[れのこ]|あれ|あの)|という/.test(a) || /が/.test(b.replace(/ながら/g, '')) || !a && !/^(?:昔|若い|子供の|以前)/.test(b) ? m : a + (/よく/.test(b) ? '' : 'しばしば') + b; }], [/^(これ|それ|あれ|ここ|そこ|あそこ)が(?=(?:(?:昨日|今日|今朝|昨夜|先週|去年|昨年|明日|毎日|いつも)、)?[^、。はがを]*(?:[一-龥ァ-ヶ]の)?[^、。はがを]*[たるうくぐすつぬぶむい][一-龥ァ-ヶ]{1,4}(?:だ|です|なんだ|なのだ|なんです)?(?:よ|ね|な)?$)/, '$1は'], [/(^|、)(?:まったく|まるで|本当に)?([^、。はが]+)のように見え(?=た|ました|る|ます)/g, '$1$2に見え'],
      [/^([^、。？]*(?:は|が)[^、。？]*[をに][^、。？]*(?:に|く)(?<!親切に|よく|良く|優しく)し)て(?:くれる|くれます)(?:よ|ね|の|んだ|んです)?$/, '$1ます'], [/^どうか(?=[^、。]*(?:下さい|ください|ように))/, ''], [/(?<![はがも])なんでしょうか$/, 'ですか'], [/^[、,]/, ''], [/少しも(?=[^、。]*(?:ない|ません|なかった|ぬ))/g, '全く'], [/(帽子|靴|コート|上着|手袋|眼鏡)を(?:とら|取ら)な/g, '$1を脱がな'], [/(帽子|靴|コート|上着|手袋|眼鏡)を(?:とり|取り)(ました|ます|なさい|たい)/g, '$1を脱ぎ$2'],
      [/ように告げ(た|る|ました|ます)/g, 'ように言$1'], [/ように言(た|る|ました|ます)/g, function (m, a) { return 'ように言' + { た: 'った', る: 'う', ました: 'いました', ます: 'います' }[a]; }], [/さえ(?=あれば|いれば)/g, 'が'], [/でも試して(?:み)?(た|ました)/g, function (m, a) { return 'も試し' + a; }], [/([0-9０-９一二三四五六七八九十]+時)近い(です)?/g, 'ほとんど$1$2'], [/まで乗せて(?:行って|いって)?(もらえ|くれ)/g, 'まで乗せて$1'],
      [/([一-龥]{2})する準備をして/g, '$1の準備をして'], [/る準備をして/g, 'るために準備して'], [/を(?:一人|ひとり)にしない/g, 'を置いて行かない'], [/(?:(私|僕|俺)を)?(?:一人|ひとり)にして(?=おいて|くれ|くだ|下|$)(?:おいて)?/g, function (m, a) { return (a || '私') + 'を乱さないで'; }], [/^お邪魔/g, 'お〔邪〕魔'], [/(?:の|を)?邪魔(?:を)?し(?=た|て|ま)/g, 'を乱し'], [/(?:の|を)?邪魔(?:を)?しない/g, 'を乱さない'], [/(?:の|を)?邪魔(?:を)?する/g, 'を乱す'], [/^を乱/, '乱'], [/([、。])を乱/g, '$1乱'], [/お〔邪〕魔/g, 'お邪魔'], [/(?<!(?:間|ずっと)[、]?[^、。]*)(ウェイター|ウエイター|教師|先生|医者|看護師|看護婦|秘書|運転手|店員|記者|弁護士|歌手|コック)(?:を)?して(?:い)?(る|ます|た|ました)/g, function (m, a, b) { return a + { る: 'だ', ます: 'です', た: 'だった', ました: 'でした' }[b]; }], [/なんて(?=[^、。]*たらいい)/g, 'どう'], [/故障して(?:い)?(る|ます)/g, '壊れてい$1'], [/(る|た)(?:場所|ところ|所)を想像/g, '$1のを想像'], [/^([^、。]*[がは])?ほとんど([^、。]*る)(?:見込み|可能性|望み)[はが]ない/, '$1多分$2ことはない'], [/(る)(?:見込み|可能性|望み)(?:は)?(?:ほとんど)?(?:は|が)?(?:ほとんど)?(?:ない|ありません)/g, function (m, a) { return a + 'ことはない'; }], [/(昨日|一昨日|昨夜|先週|昨晩)(は|も)(雨|雪)(だった|でした)/g, '$1$2$3が降った'], [/(今日|今|外)(は|も)(雨|雪)(だ|です)(?=$|。|よ|ね)/g, '$1$2$3が降っている'], [/(明日|あした|今夜|今晩|明後日|来週)(は|も)(雨|雪)(だろう|でしょう|らしい|だ|です)?(?=$|。|よ|ね)/g, function (m, a, b, c, d) { return a + b + c + 'が降る' + (d === 'だろう' || d === 'でしょう' || d === 'らしい' ? d : 'でしょう'); }],
      [/ある程度(まで|は|なら)?(?!の)/g, '少し'], [/昔々/g, '昔'], [/ある(夏|冬|春|秋)の日/g, 'ある$1'], [/(^|、|。|は|昔)ある(?=[一-龥ァ-ヶ]|おじいさん|おばあさん)(?![^、。]*[一二三四五六七八九十]人)(?!(?:前|程度|限り|時は|事|物|訳|筈|為|間|様|故|点で?は))/g, '$1一つの'],
      [/(右|左)側の/g, '$1の'], [/(右|左)(手|足|目|耳|腕)(?=[がをにはもで])/g, '$1の$2'], [/注意して(?=調べ|見|聞|読|運転|扱|歩)/g, '注意深く'], [/を高く評価し/g, 'を尊敬し'], [/な人気を呼(んだ|びました)/g, function (m, a) { return 'な人気を得' + (a === 'んだ' ? 'た' : 'ました'); }], [/腰を下ろし/g, '座っ'],
      [/(きれい|綺麗|いい|良い|美しい|優しい|大きい|大きな|青い|長い|悲しい|かわいい)(な)?(声|顔|目|足|髪)をして(?:い)?(?:る|ます)(?:のよ|んだ|んです|よ|ね)?$/, '$1$2$3を持っています'],
      [/(.+(?:る|た))って(?:いうのは|のは)?(?:本当|ほんと)(?:なの|ですか|か)?$/, '$1というのは本当ですか'], [/(.+る)のは本当ですか$/, '$1というのは本当ですか'],
      [/がっかりだ(?=$|よ|ね|な|。)/g, 'がっかりしている'],
      // 読んで見つけた形（どうも・お風呂は…入る・やってみます・君の帽子は、どれ・急ぎで・静かにしていましょう）
      [/^どうも、?(?=[^、。]*(?:そう|よう|らしい|みたい))/, ''], [/お?風呂は(?=[^、。はがを]*入)/g, 'お風呂に'], [/(けど|が|から|ので)、(?:とにかく|一応)?やってみ(る|ます|よう|ましょう)(?:よ|ね)?$/, function (m, a, b) { return a + '、試' + { る: 'す', ます: 'します', よう: 'そう', ましょう: 'しましょう' }[b]; }],
      [/^([^、。はが]+は)、(?=(?:どれ|どっち|どちら|何|誰|いつ|どこ|いくら)(?:です|だ|なの)?(?:か)?$)/, '$1'], [/^([^、。はが]+は(?:どれ|どっち|どちら))$/, '$1ですか'], [/急ぎで(?:お願いします|お願い|頼む|頼みます)/g, '急いでください'],
      [/([^、。はがを]+[くに])して(?:い)?(ましょう|よう)$/, function (m, a, b) { return a + 'し' + b; }],
      // うち
      [/の中では(?=一番|最も)/g, 'の中で'],
      [/((?:[0-9０-９]+|[一二三四五六七八九十]+)(?:人|つ|匹|個|冊|台|本|枚|頭|羽)(?:の[^、。はがをの]{1,6})?)のうち(で|の|、)/g, function (m, a, b) { return a + 'の中' + (b === '、' ? 'で' : b); }], [/^うちの(?=[^、。]*[はがもをに])/, '私たちの'],
      // そのように・好きなように・とおり
      [/(この|その|あの)ように(?!な|思|見え|感じ|言|聞|考|し(?:て|、))/g, '$1方法で'], [/^(?:好きな|好き)ように(?:しなさい|して(?:ください|いい|よい|もいい)?|しろ|やって|やりなさい)(?:よ|ね)?$/, '好きなことをしなさい'], [/([^、。はがをにでとの]{1,6})の(言|おっしゃ)(う|った|っている|る)(?:とおり|通り)に(?!なっ|なる|なり)/g, function (m, a, b, c) { return a + 'が言' + (c === 'る' ? 'う' : c) + 'ように'; }], [/([るうくすつぬぶむたい])とおりに(?!なっ|なる|なり)/g, '$1ように'], [/^(?:全く|まったく|本当に|実に)?(?:その|おっしゃる|あなたのおっしゃる|あなたの言う|君の言う)(?:とおり|通り)(?:だ|です|でございます)?(?:よ|ね)?$/, 'あなたは正しいです'], [/^それは(?:全く)?その(?:とおり|通り)(?:だ|です)$/, 'それは正しいです'], [/こう(?:やって|して)(?=[^、。]*[はがに])/g, 'この方法で'], [/そう(?:やって|して)(?=(?:彼|私|僕|彼女|トム|人)[^、。]*は)/g, 'その方法で'],
      // そう願う・そう呼ぶ
      [/([はも])そう(?=(?:願|信じ|呼|望|希望|予想))/g, '$1それを'], [/^そう(?=(?:願|信じ|望|希望|予想))/, 'それを'], [/そうね$/, 'そうだ'],
      // という
      [/あっという間に/g, 'すぐに'], [/^(これ|それ|あれ)(?:は|、|って)?(?:何て|なんて|何と)(?:いう|言う)([^、。はがを]{1,5})(?:ですか|なの|だ|か)?$/, function (m, a, b) { return { これ: 'この', それ: 'その', あれ: 'あの' }[a] + b + 'の名前は何ですか'; }], [/というわけ(?:では|じゃ)(ない|ありません)$/, 'とは限ら$1'], [/^どちらかと(?:いえば|言えば|いうと|言うと)、?|、?どちらかと(?:いえば|言えば|いうと|言うと)、?/g, ''],
      // はず
      [/はず(?=ありません|あるまい|ない(?:$|よ|だろう|でしょう))/g, 'はずが'],
      // あと
      [/([ただ])あと(?:に|で|、)?(?=[^、。])/g, function (m, a, at, all) { return at && /^[^、。]/.test(all.slice(at + m.length)) && a === 'た' ? 'た後、' : m; }], [/([一-鿿ァ-ヶー])のあと(?=[、でに])/g, '$1の後'], [/^あとで/, '後で'], [/^あと(?:どれ|どの)(?:くらい|ぐらい)で(.+?[はが])(.*始ま|.*終わ|.*着)(.*)$/, 'いつ$1$2$3'], [/(^|[、は])あと(?=(?:[0-9０-９]+|[一二三四五六七八九十]+|少し)[^、。]*?待)/g, '$1もう'],
      // なんて・なんか
      [/(?:^|は|、)なんて(?:[一-鿿ァ-ヶー]{1,4}?[くに])(?=[^、。]*(?:だろう|でしょう|んだ)$)/, function (m) { return m.replace('なんて', '感嘆とても'); }], [/^(.*)感嘆(とても[^、。]*?)(?:んだ|ん)?(?:ろう|だろう|でしょう)?$/, '$1$2'], [/なんと(?=おっしゃ|言|いい|いっ)/g, '何と'], [/なんて(?=言|謝|書|答)/g, '何と'],
      [/([一-鿿ァ-ヶー])(?:なんか|なんて)(?=どう(?:です|だ|$|かな))/g, '$1は'], [/([一-鿿ァ-ヶー])のことなん(?:て|か)、?/g, '$1のことを'], [/([一-鿿ァ-ヶーいた])(?:なんか|なんて)(?=(?:は)?(?:ない|ありません|いない|いらない|要らない)(?:$|よ|ね|の|です))/g, function (m, a) { return a + 'は'; }], [/([たるうくすつぬぶむ])ことなんてない/g, '$1ことがない'], [/([たるうくすつぬぶむ])ことなんて(?=ありません)/g, '$1ことが'], [/^なんか(?=用)/, '何か'], [/^(?:何か|私に|僕に|何か私に)*(?:ご)?用(?:ですか|かい|か|なの)$/, 'あなたは何が欲しいですか'],
      // だった（ら）・んだけど・じゃん・わけ
      [/^([^、。はがを]{1,8})だったら(?=、|[^、。]*(?:何|どう|電話|言|て$|てね$|ください$))/, '$1なら'], [/(?:んだ)?けど(?:ね|さ|な)?$/, function (m, at, all) { return /いい$|たら/.test(all.slice(0, at)) && !/んだけど/.test(m) ? m : ''; }], [/べきじゃん$/, 'べきです'], [/([るたいだ])じゃん(?:か)?$/, '$1'], [/^そういうわけで、?/, 'だから、'], [/([たるい])わけ(?:です|だ|である)$/, '$1'],
      [/([^、。はがを]*?)た(?:りしない)(?=$|よ)/g, function (m, a) { var h = naiOf60 && dictOf60(a + 'て'); var n = h && naiOf60(h); return n || m; }],
      // 〜のためである（原因）・〜のためなら
      [/^(.+?は)、?([^、。はがを]+)(?:の|が)(?:ため|せい|理由)(?:だ|です|である|だった|でした)$/, function (m, a, b) { return /^(?:彼|彼女|私|君|あなた|僕|みんな|子供|家族)$/.test(b) || isN60(b) && isAnimate(headItemsOf(jaMap[b])) ? m : a + b + 'の結果だ'; }], [/のためなら、?/g, 'のために'], [/安全のため(?!に)/g, '安全のために'], [/([るいた])ため、/g, '$1ために、'],
      // とき・ころ
      [/^何時来ても/, 'いつ来ても'], [/(^|[^0-9０-９一二三四五六七八九十何た時い])時には(?=[^、。]*(?:か|ます|る|い)$)/g, '$1時々'], [/(?:時|とき)が(?=過ぎ|経|たつ|たて|たっ)/g, '時間が'], [/のころの/g, 'の時の'],
      // 〜のほう
      [/([東西南北右左上下])(?:のほう|の方)に(?=あ)/g, '$1に'], [/([一-鿿ァ-ヶー])の(?:ほう|方)(?:に|へ)(?:目を|顔を)(?:向|む)け/g, '$1を見'], [/([一-鿿ァ-ヶー])の(?:ほう|方)は(?=うまく|順調|大丈夫|どう)/g, '$1は'], [/(?:なるべく|できるだけ)?([^、。はがを]{1,5}い)(?:ほう|方)が(?:いい|良い|よい|好き)(です|だ)?(?:よ|ね)?$/, function (m, a, b, at, all) { return /(?:ない|たい|が|は|を|に)$/.test(a) || /[^、。]*(?:より|ない)/.test(all.slice(0, at)) ? m : 'もっと' + a + '物が' + (/好き/.test(m) ? '好き' : '良い') + (b || ''); }],
      // どうなった・どうなっている
      [/^(.+?)は、?どうなっ(?:た|てしまった)(?:の|ん)?(?:です|だろう|でしょう|だ)?(?:か)?$/, '$1に何が起きましたか'], [/^(.+?)は、?どうなって(?:い)?(?:る|ます)(?:の|ん)?(?:です|だ|だろう)?(?:か)?$/, '$1はどうですか'],
      // 思いつく・考え出す
      [/(?:思い(?:つ|付)|考え(?:つ|付))(いた|いて|く|きま|かな|け)/g, function (m, a) { return '想像' + { 'いた': 'した', 'いて': 'して', 'く': 'する', 'きま': 'しま', 'かな': 'しな', 'け': 'でき' }[a]; }], [/([をが])考え出(した|して|す|しま|さな)/g, function (m, p, a) { return p + '想像' + { 'した': 'した', 'して': 'して', 'す': 'する', 'しま': 'しま', 'さな': 'しな' }[a]; }],
      [/職場(?:に|へ)つ(?=[いくき])/g, '職場に着'], [/(?:床|とこ)に(?:つ|就)(?:く|き)/g, function (m) { return /く$/.test(m) ? '寝る' : '寝'; }], [/区別がつ(く|かない|きます|きません)/g, function (m, a) { return '区別でき' + { く: 'る', かない: 'ない', きます: 'ます', きません: 'ません' }[a]; }],
      // よろしい
      [/てもよろしい(?:でしょうか|ですか)/g, 'てもいいですか'], [/てよろしい$/, 'てもいい'], [/ばよろしい$/, 'ばいい'], [/てもよろしい$/, 'てもいい'],
      // そっくり
      [/([一-鿿ァ-ヶー])(?:に|と)?そっくり(だ|です|だった|でした|だね)$/, function (m, a, b) { return a + 'にとてもよく似てい' + ({ 'だった': 'た', 'でした': 'ました', 'です': 'ます' }[b] || 'る'); }], [/そっくり(?=承認|残|返|消)/g, '全部'], [/そっくりの双子/g, '双子'],
      [/もはや/g, 'もう'], [/(?:が|は)やだ(?:な|よ|ね)?$/, 'は嫌いだ'], [/^(.+?)に(?:は)?(?:もう)?うんざり(?:だ|です|している|した|しています|だった)(?:よ|ね)?$/, function (m, a) { return /[はが]/.test(a) ? m : '私は' + a + 'について疲れている'; }], [/こりごり/g, '嫌'],
      // 〜するほかない・仕方がない
      [/([うくすつぬぶむぐる])(?:より)?(?:ほか|他)(?:に|は)?(?:ない|仕方がない|仕方ない|しかたがない|ありません)$/, '$1しかない'],
      [/(ぶかぶか|だぶだぶ|ダブダブ|ブカブカ)(です|だ|だった|でした)(?:よ|ね)?$/, function (m, a, b) { return /た$/.test(b) ? '大きすぎた' : '大きすぎる'; }], [/どっと(?=笑)/g, '急に'], [/のあちこち(に|で|を|へ|と)/g, function (m, a) { return 'のすべての場所' + (a === 'と' ? 'で' : a); }], [/あちこち(と|に|で|を|へ)?(?=[^、。])/g, 'すべての場所で'],
      [/([、は]|^)([一二三四五六七八九十0-9]+人)とも(?=結婚)/g, '$1$2は'], [/がおり、/g, 'がいて、'], [/([てで])おり、/g, '$1いて、'], [/(?:は|が)?(?:あり得|ありえ)(?:ない|ません|ねぇ|ねえ)(?:よ|ね|！)?$/, function (m, at) { return at ? 'は不可能だ' : 'それは不可能だ'; }],
      [/の(?:うちの)?どちらか(?=[がを])/g, 'の一人'], [/([ぁ-ん一-鿿])ようと(?=決心|決意|決め|考え)/g, function (m, a) { return m; }], [/^僕だったら、?(?=それは?)/, '僕なら、'],
      [/大(?:ひと|一)つ/g, '一つ'], [/(?:連れて行|連れてい)かれ(た|ました|る|ます)/g, function (m, a) { return '運ばれ' + a; }]
    ];
    // 訳を読んで見つけた、注意の出ない誤り（docs/proposals/060）
    var JA_REWRITE60 = [
      // もしかすると = たぶん。文末に かも があれば、それだけで足りる
      [/^(?:もしかすると|もしかしたら|もしかして|ひょっとすると|ひょっとしたら|ひょっとして)、?(.*)$/, function (m, r) { return /かも/.test(r) || /[？?]|か$|の$/.test(r) ? r : 'たぶん' + r; }],
      // トムって呼んでもいい？・あの犬、ケンって言うんだ・この花は何と言いますか
      [/([ァ-ヶー一-鿿]{2,8})って(?=呼(?:ん|ぶ|び|ば))/g, '$1と'],
      [/^([^、。はがをに]{1,8})と呼んでも(?=いい|よい|良い|かまわ|構わ)/, 'あなたを$1と呼んでも'], [/^([^、。はがをに]{1,8})と呼んで(?=$|ください|くれ|ね|よ)/, '私を$1と呼んで'],
      [/^([^、。はがをでと]{1,10})(?:は|って|、)、?([ァ-ヶー]{2,}|[一-鿿]{2,3})(?:って|と)(?:言う|いう|言い|いい|申し)(?:ます|んです|のです|んだ|のだ)?(?:よ|ね)?$/, function (m, a, b) { return /^(?:これ|それ|あれ|ここ|そこ|人|みんな|何|[ァ-ヶー]+)$/.test(a) || /^(?:何|意見|本当|真実|文句|冗談|賛成|反対|無理|駄目)$/.test(b) || isN60(b) && !/^[ァ-ヶー]+$/.test(b) && !(jaMap[b].e || {}).name ? m : a + 'の名前は' + b + 'だ'; }],
      [/^((?:この|その|あの)[^、。はがをでと]{1,8})は(?:何|なん)(?:と|て|って)(?:言い|いい)ますか$/, '$1の名前は何ですか'],
      // どこ行くの・学校行ってくる: 助詞の抜けた行き先
      [/どこ(?=行(?!な|か|け))/g, 'どこへ'], [/(^|、|今日|明日|昨日|今から)(学校|会社|トイレ|病院|図書館|公園|駅|スーパー|コンビニ|銀行|東京|京都|大阪)(?=行(?:く|っ|き|こ))/g, '$1$2へ'],
      [/(どこ)も(?=行(?:か|け|き(?:ま|た)))/g, '$1へも'],
      // ここ空いてますか・この席は空いていますか
      [/^(ここ|(?:この|その|あの|隣の)?(?:席|椅子|いす|シート))(?:は|って|、|が)?空いて(?:い)?(ますか|る|ます|るの|るか)$/, function (m, a, b) { return (a === 'ここ' ? 'この席' : a) + 'は空' + (/か$|の$/.test(b) ? 'ですか' : 'です'); }],
      // その絵は、私には奇妙に思える
      [/^([^、。はが]+)は、?([^、。はがを]+に)は?([^、。はがを]{1,8}[にく])思え(る|た|ます|ました)$/, '$1は$2$3見え$4'],
      // 良くしてくれる = 親切だ
      [/(?:良く|よく|親切に)してくれ(る|ます|た|ました|ている|ています)$/, function (m, a) { return '親切' + ({ 'た': 'だった', 'ました': 'でした' }[a] || 'です'); }],
      [/(優し|やさし)くしてくれ(る|ます|た|ました|ている|ています)$/, function (m, a, b) { return a + ({ 'た': 'かった', 'ました': 'かったです' }[b] || 'いです'); }],
      [/^いいとも(?=、|$|よ)/, 'もちろん'],
      [/([^、。はがをにとの])と([^、。はがをにとの]{1,6})が(?=したい|したく|できる|でき(?:て|た))/g, function (m, a, b) { return /^(?:話|仕事|結婚|電話|食事|旅行|勉強|会話|相談|練習|散歩|取引|仲直り|デート|約束|ゴルフ|テニス|野球|サッカー|バスケットボール|バスケ|バドミントン|卓球|ゲーム|チェス|将棋|キャッチボール|ダンス|買い物|料理|喧嘩|キス|旅|議論|交渉|契約|競争|仕事の話)$/.test(b) ? a + 'と' + b + 'を' : m; }],
      // 試してみなければ → 試さなければ（みる は落とす）
      [/([^、。はがを\s]+[てで])み(なければ|ないと|なくては|なきゃ)(?=[^なはいだ])/g, function (m, a, b) { var d = dictOf60(a), h = d && jaMap[d.slice(-Math.min(d.length, 6))]; var n = d && naiOf60(d); return n ? n + b : m; }],
      [/^([^、。]+)に(?:は|も)頭が下が(?:る|ります)(?:よ|ね|な)?$/, '$1を尊敬する'], [/^(?:それは|これは)?よくあること(?:だ|です|さ|だよ|ですよ)?(?:よ|ね)?$/, 'それはしばしば起こる'], [/^(?:だいたい|大体|まあ)、?そんなところ(?:だ|です)?(?:よ|ね|かな)?$/, 'それはだいたい正しい'],
      // 私だったら、買うよ = 私があなたなら
      [/^(?:私|僕|俺|わたし)(?:だったら|なら)、?(?=[^、。はが]*[うくすつぬぶむぐるいだ](?:よ|ね|な|わ|と思う)?$)(?![^、。]*(?:できる|大丈夫|平気|いい|知って|いる))/, 'もし私があなただったら、私は'],
      // 三日したら = 三日後に
      [new RegExp('((?:[0-9０-９]+|[一二三四五六七八九十]+|数|何)' + UNIT60 + '|しばらく|少し)(?:し(?:たら|て(?=戻|帰|来|出|、|[^、。はがを]{1,8}[がは]))|すれば|すると)(?!い|よか)', 'g'), function (m, a) { return (/^(しばらく|少し)$/.test(a) ? '短い時間の' : a.replace(/間$/, function (x, at, all) { return /[時週]間$/.test(all) ? x : ''; })) + '後に'; }],
      // どの子も・どの店も・どの町にも
      [/どの([^、。はがをにでともの]{1,8})(に|で|から)も/g, 'すべての$1$2'],
      [/どの([^、。はがをにでともの]{1,8})も(?!.*(?:ない|ません|なかった|ず)(?:$|[、。]))/g, 'すべての$1が'], [/どの([^、。はがをにでともの]{1,8})も(?=.*(?:ない|ません|なかった)$)/g, 'すべての$1は'],
      // やって来る = 来る
      [/(^|[がはもに、]|から|まで|まもなく|もうすぐ|車で|電車で|バスで|時に|急いで|走って)やって(?:来|き(?=た|て|ま))/g, '$1来'], [/(^|[がはもに、]|から|まで|車で|電車で|バスで|時に)やってくる/g, '$1来る'],
      [/([^、。はがを]+)[とに]恋に落ち(た|ました|る|て)/g, function (m, a, b) { return a + 'を愛し' + ({ 'る': 'ている' }[b] || b); }],
      [/(な)(?:くて|くっちゃ|くちゃ)は?$/, function (m, a, at, all) { return /ては$/.test(m) ? 'なければならない' : m; }],
      [/休み(?=取(?:る|っ|ら|り|れ))/g, '休みを'],
      // 彼の言った通りになった・言われた通りにした・説明書の通りに
      [/^(?:(私|僕|彼|彼女|[^、。はが]+)が)?([^、。はがの]*(?:予想|想像|期待|心配|計画)(?:し(?:た|ていた)))(?:通り|とおり)(?:になった|になりました|だった|でした)$/, function (m, a, b) { return (a || '私') + 'が' + b + 'ように起こった'; }],
      [/([^、。はが]+)の(言った|言う|いう|思った|予想した|話した)(?:通り|とおり)(?:になった|になりました)$/, '$1が$2ように起こった'], [/([たる])(?:通り|とおり)に(?=[^な])/g, '$1ように'], [/(説明書|計画|予定|指示|約束|規則|ルール|レシピ|地図|言葉|希望|命令|教え|見本|手本|手順|図)の?(?:通り|とおり|どおり)に(?=[^な])/g, '$1のように'],
      // この辞書でよろしいですか
      [/^([^、。はがを]{1,10})で(?:よろしい|いい|良い|大丈夫|構わない|かまわない)(?:です|でしょう)か$/, function (m, a) { return isN60(a.replace(/^(?:この|その|あの|私の|僕の)/, '')) || /^(?:これ|それ|あれ|ここ|明日|今日)$/.test(a) || /[0-9０-９一二三四五六七八九十]+(?:時|日|個|人|円|本|枚)$/.test(a) ? a + 'は良いですか' : m; }],
      [/正確な時を刻(?:む|みます|んでいる)$/, '正確だ'], [/(?<=[^一-鿿])時を(?=過ご|刻|止|戻|待|超え|忘れ)/g, '時間を'],
      // 言ってくれればよかったのに = あなたは言うべきだった
      [/^(?:([^、。はが]+(?:さん)?)[はが]|それ、|それを)?([^、。はが]*?[てで])くれれば(?:よ|良)かったのに(?:な|ね|なあ)?$/, function (m, a, b) { var d = dictOf60(b); return d ? (a && a !== 'それ' ? a : 'あなた') + 'は' + (/^それ/.test(m) ? 'それを' : '') + d + 'べきだった' : m; }],
      [/([るたうくすつぬぶむぐだ])もの(?:だ)?と(?=(?:固く)?(?:確信|思|信じ|考え|期待|予想))/g, '$1と'], [/([をと])確信し(て|た|ま)/g, '$1信じ$2'],
      // ジョンは何をするべきか分からない: 分からないのはジョン
      [/^([^、。はが]{1,8})(?:は|も)、?([^。はが]*(?:何|誰|どこ|どう|いつ|どれ|どの|どちら)[^。はが]*(?:べき|ばいい|ばよい|ばいいの|たらいい|たらよい|たらいいの)か)(?:は|が|、)?(?=(?:全く|まだ|よく)?(?:分から|分かって|わから|わかって|知ら|迷))/, function (m, a, b) { return /^(?:今|今日|明日|次|それ|これ|本当)$/.test(a) ? m : b + a + 'は'; }],
      // 何か悪いことでもあったの・何か計画はある？
      [/^何か([^、。はがをにで]*?[^、。はがをにでか])(?:でも|は|が)(?=(?:あ[るっり]))(?!あるもの)/, function (m, a) { return /^(?:質問)$|こと$/.test(a) && !/いこと$/.test(a) || /^言いたい/.test(a) ? m : a + 'が'; }],
      // お越しください・今晩、空いてる？・準備できてる
      [/お(?:越|こ)し(?=くださ|になる|になり|いただ)/g, function (m, at, all) { return /^お.{1,2}し(?:に|い)/.test(all.slice(at)) ? m : '来て'; }], [/来てください(ませ)$/, '来てください'],
      [/^((?:今日|明日|今晩|今夜|今週末|週末|明後日|来週|[日月火水木金土]曜日?)(?:の[朝昼夜晩])?)(?:は|って|、)?、?空いて(?:い)?(ますか|る|るの|るか|ます)$/, function (m, a, b) { return a + 'は' + (/ます$/.test(b) ? '暇です' : '暇ですか'); }],
      [/準備(?=でき(?:て|た|ま|る))/g, '準備が'],
      // コーヒーを一杯いただけませんか
      [/^([^、。はがに]+?を?(?:[0-9０-９一二三四五]+[杯枚つ個本])?)(?:いただけ|頂け)(?:ませんか|ますか|ないでしょうか|ますでしょうか)$/, function (m, a) { return /[てで]$/.test(a) || /^(?:お|ご)/.test(a) && !/を|[0-9０-９一二三四五]/.test(a) && !isN60(a.replace(/^[おご]/, '')) || /を(?:お|ご)[^、。]+$/.test(a) || /電話|連絡|返事|説明/.test(a) ? m : a + 'ください'; }],
      [/(?:何の|なんの)役にも(?:立た|たた)ない/g, '全く役に立たない'], [/(見物|見学|訪問)する価値/g, '見る価値'],
      // 彼が来ないかな = 来るといいな
      [/^([^、。はが]+?(?:から)?[^、。はが]*)が(?:早く)?(来|止ま|降ら|やま|晴れ|終わら|くれ|治ら)ないかなあ?$/, function (m, a, b) { return a + 'が' + { '来': '来る', '止ま': '止む', '降ら': '降る', 'やま': '止む', '晴れ': '晴れる', '終わら': '終わる', 'くれ': 'くれる', '治ら': '治る' }[b] + 'といいな'; }],
      [/^((?:[^、。はが]+に)は?、?)?([^、。はがのに]+)(?:は|が)(?:一人|1人|１人)もい(ない|ません|なかった|ませんでした)(?=$|よ|ね|の|ん|です|と)/, function (m, p, n, e) { return /^(?:他|ほか|そこ|ここ|今|今日|昨日|明日|昨夜|今夜|家|部屋|教室|店|町|.*(?:の中|の外|の上))$/.test(n) ? m : (p || '') + 'すべての' + n + 'はい' + e; }],
      [/^((?:[^、。はが]+に)は?、?)?(?:一人|1人|１人)も([^、。はがのにを]+)(?:は|が)い(ない|ません|なかった|ませんでした)(?=$|よ|ね|の|ん|です|と)/, function (m, p, n, e) { return (p || '') + 'すべての' + n + 'はい' + e; }],
      [/^([^、。は]*曜日|[^、。は]*の(?:朝|夜|日|午後|午前))は([^、。]+が[^、。]+)(?:とき|時)(?:である|だ|です)$/, '$1に$2'],
      [/^([^、。]*?[はがも])([^、。はがもをにで]+)で(?:いっぱい|一杯)(だ|です|だった|でした|である|であった)(?=$|よ|ね|と|か)/, function (m, a, n, e) { return a + n + '〔具〕満ちて' + (/た$/.test(e) ? 'いた' : 'いる'); }],
      [/([^、。]*?)(は|も|が)(?:いっぱい|一杯)(だ|です|だった|でした|である|であった)(?=$|よ|ね|と|か)/, function (m, n, j, e) { return /(?:お腹|おなか|腹|胸)$/.test(n) || /[でに]$/.test(n) ? m : n + j + '満員' + e; }],
      [/一人もい(?=ない|ません|なかった)/g, '誰もい'], [/((?:ので|から|、)(?:私|僕|俺)?は?)いけない$/, '$1行けない'], [/(?:タバコ|たばこ|煙草)を(?:やめ|止め)/g, '喫煙をやめ'], [/お日(?:様|さま)/g, '太陽'],
      [/どこかに(?:やっ|無くし|置き忘れ)(?=ちゃった|てしまった|た$)/g, 'なくし'], [/(^|[、はもにで])(?:1|１)人で/g, '$1一人で'],
      // どんな生徒でも・客は一人も来なかった
      [/どんな([^、。はがをにでともの]{1,8})(?:で)?も(?=[^、。]*(?:できる|られる|れる|える|ある|いる|る)$)/g, 'すべての$1が'],
      [/^([^、。はがを]{1,10})は(一人|ひとり|1人|１人|一匹|一台|一軒|一つ|ひとつ|誰|だれ)も([^、。はがを]*(?:なかった|ない|ませんでした|ません))$/, function (m, a, c, b) { return /^(?:私|僕|彼|彼女|君|あなた|ここ|そこ)$/.test(a) || /誰|だれ/.test(c) && !(isN60(a) && isAnimate(headItemsOf(jaMap[a]))) || /(?:い|あり|い)(?:なかった|ない|ません|ませんでした)$|知ら/.test(b) && /^[^にと]*$/.test(b) && /^(?:い|あり|な)/.test(b) ? m : 'すべての' + a + 'は' + b; }],
      [/^([^、。はが]{1,8}は)?([^、。はがを]{1,8})[はを]一(?:冊|つ|枚|個|本|匹|台)も(?=[^、。はがを]*(?:なかった|ない|ません|ませんでした)$)(?![^、。]*(?:なかった|ない)と)/, function (m, a, b, at, all) { return /一(?:冊|つ|枚|個|本|匹|台)も(?:ない|なかった|あり|い(?:な|ま))/.test(all) ? m : (a || '') + b + 'を'; }], [/^([^、。はが]{1,8}は)?一つも(食べ|飲ま|買わ|言わ|書か|作ら)/, '$1何も$2'],
      // 〜てはだめだ・〜ことにした・〜たいものです
      [/([てで])は(?:だめ|ダメ|駄目)(?:だ|です|だよ|よ|だぞ)?$/, '$1はいけない'], [/いることにし(た|ました|ます|よう|ている|たんだ)(?=よ|$)/, 'とどまることにし$1'], [/たい(?:もの|もん)です(?=$|ね|な)/, 'たいです'], [/(?:を)?耳にする(?=こと|よう)/g, 'を聞く'],
      // 笑わずにはいられない
      [/([^、。はがを\s]*[わかがさたなばまら])ずにはいられ(ない|ません|なかった|ませんでした)$/, function (m, a, t) { var e = jaMap[a.slice(-Math.min(a.length, 4)) + 'ない'] || jaMap[a + 'ない'], d = e && e.k === 'V' && e.e ? a.slice(0, -1) + ({ 'わ': 'う', 'か': 'く', 'が': 'ぐ', 'さ': 'す', 'た': 'つ', 'な': 'ぬ', 'ば': 'ぶ', 'ま': 'む', 'ら': 'る' }[a.slice(-1)]) : null; return d ? d + 'のを止められ' + t : m; }],
      [/^([^、。はが]{1,8})は([^、。はが]*?)([^、。はがをに]く)?([^、。はがをにく]*[うくすつぬぶむぐる])(?:に|ため)に?は?太りすぎて(?:いる|います)$/, function (m, a, b, c, v) { return a + 'は' + '太りすぎて' + b + (c || '') + v + 'ことができない'; }], [/([^、。\s])(?:すぎ|過ぎ)てい(る|ます|た|ました)(?=よ|ね|から|ので|$)/g, '$1すぎ$2'], [/太りすぎていて/g, '太りすぎて'],
      [/(手|袖|腕|顔|頭|旗|声|足|目)をあげ/g, '$1を上げ'], [/^([^、。はがを]{1,8})は(?:二人|ふたり|2人|２人|両方)とも/, '両方の$1は'], [/^(?:悪い|わるい|すまん)、/, 'すみませんが、'], [/(^|、)(俺|僕|私)(?=行か|帰ら|寝|やら)/g, '$1$2は'],
      [/^((?:その|この|あの)[^、。はが]{1,8})は?どうした(?:んだ|の|のですか|んですか|のか)$/, function (m, a) { return isN60(a.slice(2)) && !isAnimate(headItemsOf(jaMap[a.slice(2)])) ? a + 'に何が起こったのですか' : m; }],
      [/一人暮らし(?:をすること)?(?=に(?:は)?慣)/g, '一人で暮らすこと'], [/^乗せてくれ(?:る|ます|ませんか|ますか|ない)$/, '車に乗せてくれますか'],
      // 存在する = ある・いる
      [/存在(?:する|している)(?=$|か|と|の|こと|、|[^、。])/g, 'ある'], [/存在し(?=ます|ません|ました)/g, 'あり'], [/存在し(?:ない|ていない)/g, 'ない'], [/存在した/g, 'あった'],
      // トムの助けは必要ないと彼に伝えて
      [/^((?:明日|今日|昨日|来週|今夜)、)?([^、。]+)と([^、。はがをと]{1,8})に(?:伝えて|言って)(ください|くれ|下さい)?$/, function (m, d, a, b, c) { return b + 'に、' + (d || '').replace('、', '') + a + 'と言って' + (c || ''); }],
      [/^([^、。はが]+)[、は]、?どうして(?:い)?る(?:の)?(?:かな|かしら|だろう)$/, '$1は元気だろうか'], [/^([^、。はが]+)は、?どうして(?:い)?ますか$/, '$1は元気ですか'],
      [/(^|に|で|は|、|本当に|とても)(?:驚いた|驚きました|びっくりした|びっくりしました)(よ|ね|な)?$/, '$1驚いていた'], [/について(は|も)?(.{0,4})聞かないで/g, 'について$1$2尋ねないで'],
      [/^(?:約|およそ|だいたい|ほぼ)?(?:[0-9０-９]+|[一二三四五六七八九十]+)(?:日|分|キロ|メートル)(?:です|だ)$/, function (m) { return 'それは' + m; }]
    ];
    // 〜ない の形を、辞書にある動詞の表から探す
    function naiOf60(d) {
      var e = null, k = 0;
      for (; k < d.length; k++) { e = jaMap[d.slice(k)]; if (e && e.k === 'V' && e.e && !Object.keys(e.tags || {}).length) break; e = null; }
      if (!e) return null;
      var w = d.slice(k), st = w.slice(0, -1), last = w.slice(-1), c = (/する$/.test(w) ? [w.slice(0, -2) + 'し'] : /[来く]る$/.test(w) ? [/^来/.test(w) ? '来' : 'こ'] : last === 'る' ? [st, st + 'ら'] : [st + ({ 'う': 'わ', 'く': 'か', 'ぐ': 'が', 'す': 'さ', 'つ': 'た', 'ぬ': 'な', 'ぶ': 'ば', 'む': 'ま' }[last] || '')]);
      for (var i = 0; i < c.length; i++) { var h = jaMap[c[i] + 'ない']; if (h && h.k === 'V' && h.e === e.e) return d.slice(0, k) + c[i]; }
      return null;
    }
    var JA_REWRITE58 = [
      [/([^、。\s]+)なくて(?:も)?(?:いい|よい|良い|(?:構|かま)わない|大丈夫)(?:です|だ|な)?(?=[一-鿿ァ-ヶ]|ので|から|が、|けど|けれど|し、|なら|とき)/g, noNeed59], [/必要([はが])ない(?:です|の|のです|んです)か(?=[。？?]*$)/, '必要$1ないか'],
      // 聞きたいこと = 尋ねたいこと
      [/聞(?:きたい|いてみたい)(こと|事)/g, '尋ねたい$1'], [/^((?:いつか|また|ぜひ|一度|もう一度|今度|早く|もっと|本当に|お|ご)[^、。はが]*たい)もの(?:だ|です)(?:ね|な|よ)?(?=[。！!]?$)/, '$1'],
      // もう10分待って = さらに10分
      [/もう(?=(?:[0-9０-９]+|[一二三四五六七八九十]+)(?:時間|週間|日|分|年|か月|ヶ月|秒)(?:間)?(?:ほど|くらい|ぐらい|だけ)?(?:お?待ち|待と|待た[なせ]|待って(?!い(?!ただ))|休[みも]|休んで(?!い(?!ただ))|寝たい|寝かせ|くださ|頑張ろ|頑張って(?!い)))/g, 'さらに'],
      // 果物は何が好きですか → どの果物が好きですか
      [/^([^、。はがをにでと]{1,8})(?:は|って)、?(何|なに|なん|どれ|どんなの|どんな物|どんなもの|誰|だれ)が(一番|いちばん|最も)?(お好き|好き)(です|なの|なのです|なんです|だ)?(か)?(?=[？?。]*$)/, function (m, a, w, b, k) {
        var e = jaMap[a]; if (!e || e.k !== 'N' || new RegExp('^' + KIN58 + '$').test(a) && !/^[ァ-ヶー]+$/.test(a)) return m;
        if (/[ァ-ヶー]$/.test(a) && isAnimate(headItemsOf(e))) return m;
        if (isAnimate(headItemsOf(e)) !== /誰|だれ/.test(w) && !/動物|犬|猫|鳥|魚|花|虫/.test(a)) return m;
        return 'どの' + a + 'が' + (b || '') + '好きですか';
      }],
      // 彼は犬が好きだが、私は嫌いだ: 人なら は は主語、目的語は前の節と同じ。犬は好きだが、猫は嫌いだ: 物・動物なら目的語
      [new RegExp('^([^、。はが]+)は([^、。はがを]+)が(大)?(好き|嫌い)(だ|です)(が|けど|けれど|けれども)、?(' + THIS58 + '(?:私|僕|俺|わたし|' + KIN58.slice(3) + ')(は|も)(大)?(好き|嫌い)(では|じゃ)?(だ|です|ない|ありません)(?=[。]?$)'), function (m, a, o, d1, l1, c1, bu, p, h, d2, l2, n2, e) { var x = jaMap[o]; return x && x.k !== 'PRON' && (x.k !== 'N' || !human58(x)) ? a + 'は' + o + 'が' + (d1 || '') + l1 + c1 + bu + '、' + p + 'は' + o + 'が' + (d2 || '') + l2 + (n2 || '') + e : m; }],
      [/^(私|僕|俺|わたし)は(大)?嫌い(?:だ|です)(?=[。]?$)/, '$1は$2嫌う'],
      [/^([^、。はがをにで]{1,8})は(大)?好き(だ|です)(?=(?:が|けど|けれど|けれども)、)/g, function (m, a, d, c) { var x = jaMap[a]; return x && x.k === 'N' && !human58(x) ? a + 'を' + (d ? 'とても' : '') + '好む' : m; }],
      // どれくらい古いものですか
      [/((?:どれ|どの)(?:くらい|ぐらい|ほど)(?:の)?[^、。はがを]+[いな])もの(?=(?:です|なのです|だろう|でしょう)か)/g, '$1の'],
      // 目を通す = 確認する
      [/(^|[、。はがも]|[^、。はがをに]+)に(?:もう一度|一度|ざっと|さっと|全部|すべて)?目を通(す|した|して|します|しました|しましょう|さない|そう)/g, function (m, a, v) { return a + 'を確認' + ({ 'す': 'する', 'した': 'した', 'して': 'して', 'します': 'します', 'しました': 'しました', 'しましょう': 'しましょう', 'さない': 'しない', 'そう': 'しよう' })[v]; }],
      // 母は私の友達の誰も覚えていない
      [new RegExp('^(' + THIS58 + KIN58 + ')は([^、。はが]+)の(?:誰|だれ)も(?=[^、。はがをに]*(?:覚え|知ら|信じ|好き|愛し|見|招待|呼ば|助け|待っ|理解|尊敬|嫌)[^、。]*(?:ない|ません|なかった)(?:$|。))'), '$1は$2を全く'],
      // 旅行が楽しいといいですね・雪が降らないといいね・元気だといいですね
      [/^([^。、]*?)((?:[^はが、。]*?)[いだ])と(?:いい|良い|よい)(?:ん)?(?:です|だ)?(?:な|なあ|なぁ|ね|ねえ|けど|けれど|けれども|が|のに|のですが|のだが)?(?=[。！!]?$)/, function (m, a, b) { return /[うくすつむぶぬぐ]だ$/.test(b) ? m : (a + b).replace(/^([^はが]+)は(?=[^はが]*$)/, '$1が').replace(/([^ん])だ$/, '$1である') + (/ない$/.test(b) ? 'こと' : 'の') + 'を望む'; }],
      [/([るうくすつぬむぶぐ])と(?:いい|良い|よい)(?:の|ん)ですが(?=[。]?$)/, '$1といいな'],
      // 許可をいただきました: もらう（食べ物・飲み物は、食べる・飲む のまま）
      [/([^、。はがを]+)を(たくさん|少し|もう)?(?:頂|いただ)(いた|きました|いて|く|きます|いている)(?=$|[。よねのかがけの、])/g, function (m, a, b, v) { return /(?:食|飯|茶|コーヒー|ご飯|ごはん|料理|ケーキ|お菓子|酒|ビール|ワイン|水|スープ|パン|肉|魚|果物|りんご|昼|夕|朝)$/.test(a) ? m : a + 'を' + (b || '') + 'もら' + ({ 'いた': 'った', 'きました': 'いました', 'いて': 'って', 'く': 'う', 'きます': 'います', 'いている': 'っている' })[v]; }],
      // お待ちいただけますか → 待ってください
      [/お([一-鿿][ぁ-ん]{0,2}?[いきしちにびみりえけせてねべめれ])(?:に)?(?:いただけ|頂け|もらえ)(?:ますか|ませんか|ないでしょうか|ますでしょうか|ないですか)(?=[。？?]?$)/g, 'お$1ください'],
      // 2週間でやる = 2週間以内にやる
      [/(?<![時0-9０-９一二三四五六七八九十])((?:[0-9０-９]+|[一二三四五六七八九十]+|何)(?:時間|週間|日間?|分間?|年間?|か月間?|ヶ月間?|秒))で(?=[^、。すもはがいあ十一最])(?!し[たてょ]|よい|良い|充分|終わ(?=[るりっ])|とても|[一-鿿]+(?:です|だ))/g, '$1の中に'],
      // お父さん、朝です・みんな、時間です: 呼びかけのあとの〜です
      [/^([^、。はがをにで]{1,8})、((?:もう)?(?:朝|昼|夜|時間|春|夏|秋|冬))(です|だ)(?:よ|ね)?(?=[。！!]*$)/, function (m, a, b, c) { var x = jaMap[a.replace(/^お?([父母兄姉])さん$/, '$1')]; return x && (x.k === 'N' && human58(x)) || /^(?:みんな|皆|皆さん|みなさん|皆様)$/.test(a) || /^[ァ-ヶー]{2,}$/.test(a) || /(?:さん|君|くん|ちゃん|先生|様)$/.test(a) ? a + '。' + b + c : m; }],
      [/(お金|金|水|貯金|力|ストレス|ごみ|ゴミ)をため(?!息|に|ら)/g, '$1を貯め'],
      // するべきこと・しなければならないこと が ある
      [/(べき|なければならない|なければいけない|なきゃいけない|ないといけない)こと(?=(?:が|は|も)(?:ある|あり|あっ|ない|多|たくさん|いくつ|山ほど|まだ))/g, '$1もの'], [/やりたい(?=こと|もの)/g, 'したい'],
      // 大人2人と子供3人で行く
      [new RegExp('(^|[、はがも])(' + N48 + ')(' + CNT48 + ')と(' + N48 + ')(' + CNT48 + ')で(?=[^すし])', 'g'), '$1$3の$2と$5の$4と'],
      [/どこででも/g, 'どこでも'], [/([0-9０-９一二三四五六七八九十])膳/g, '$1個'], [/昼寝て、?(?=夜)/g, '昼に寝て、'],
      // 先生、質問です
      [/^([^、。はがをにで]{1,8})、(質問|お願い|相談|提案|電話|お電話|荷物|手紙|お客さん|お客様|来客)(?:が|の)?です(?=[よ。！!]*$)/, function (m, a, b) { return new RegExp('^' + KIN58 + '$').test(a) || /ママ|パパ|君|すみません|あの/.test(a) ? a + '、' + b.replace(/^お(?=電話)/, '').replace('お願い', '頼み') + (/客/.test(b) ? 'がいます' : 'があります') : m; }],
      [/に従事(?=し|す)/g, 'の仕事を'], [/([^、。はがを]+)を注文(し(?:た|て|ます|ました|ましょう|よう|たい|ない)|する|したい)/g, function (m, a, v) { return a + 'のために注文を' + v; }]
    ];
    var JA_REWRITE49 = [
      // 引用の中の禁止・許可の言い方をそろえる（docs/proposals/049）
      [/([てで])(?:は(?:ならない|なりません|駄目だ?|だめだ?|ダメだ?|いけません)|[はゃ]いけない)(?=と)/g, '$1はいけない'], [/ちゃ(?:いけない|駄目だ?|だめだ?|ダメだ?)(?=と)/g, 'てはいけない'], [/じゃ(?:いけない|駄目だ?|だめだ?|ダメだ?)(?=と)/g, 'ではいけない'],
      [/([てで])も(?:よい|良い|構わない|かまわない|大丈夫だ?)よ?(?=と)/g, '$1もいい'], [/([てで]もいい)よ(?=と)/g, '$1'],
      // 雨が降ると彼は言った → 彼は雨が降ると言った
      [/^「?([^「」。]*[るうくすつぬぶむぐただいん])」?と、?((?:(?:私|彼|彼女|僕|君|その|この|あの)の?)?(?:彼女|彼ら|彼|私たち|私|僕|俺|先生|医者|父|母|兄|姉|弟|妹|祖父|祖母|友達|警官|男|女|少年|少女|人|男の子|女の子|子供|みんな|[ァ-ヶー]{2,}(?:さん|君)?))[はが]((?:[^、。はがをと]{0,8}?)(?:言[^。]*|思[^。]*|信じ[^。]*|答え[^。]*|叫[^。]*|伝え[^。]*|考え[^。]*|感じ[^。]*|約束し[^。]*))$/, function (m, a, b, c) { var d = /^([^、]{1,6}に)(?=[言思信答叫伝考感約])/.exec(c); return b + 'は' + (d ? d[1] : '') + a + 'と' + (d ? c.slice(d[1].length) : c); }], [/必要のない(?=[一-鿿ァ-ヶ])/g, '必要がない'],
      // 命令の形: 勉強しろ・来い（文末）は 〜なさい、止まれと言った（引用の中）は 〜するように言った
      [/(?:しろ|せよ)よ?(?=[。！!]*$)/g, 'しなさい'], [/(^|[、。にへでをは]|早く|すぐ)(?:来|こ)いよ?(?=[。！!]*$)/g, '$1来なさい'],
      [/^([^、。はが「]{1,10}?(?:ろ|れ|え|け|せ|て|ね|べ|め|げ|い|な))」?と(彼女|彼ら|彼|私|僕|先生|父|母|[ァ-ヶー]+)は(言(?:った|いました)|命じ(?:た|ました)|叫(?:んだ|びました))(?=$|。)/, '$2は$1と$3'],
      [/挙げろ(?=」?と)/g, '上げろ'], [/「?([一-鿿ぁ-ん]*)(しろ|せよ|来い|こい|[一-鿿ぁ-ん][えけせてねべめれげろ])よ?」?と(?=言(?:っ|い|う|わ)|命じ|注意)/g, function (m, a, e) {
        if (/^(?:しろ|せよ)$/.test(e)) return a + 'するように';
        if (/^(?:来|こ)い$/.test(e)) return /^$|[にへで、く]$/.test(a) ? a + '来るように' : m;
        var w = a + e, st = w.slice(0, -1), last = w.slice(-1), end = last === 'ろ' ? 'る' : E_TO_U[last].charAt(0);
        for (var k = Math.max(0, st.length - 4); k < st.length; k++) {
          var h = jaMap[st.slice(k) + end];
          if (jaMap[st.slice(k) + last] && jaMap[st.slice(k) + last].k !== 'V') return m;
          if (h && h.k === 'V' && !Object.keys(h.tags || {}).length) return st + end + 'ように';
        }
        return m;
      }],
      [/早くする(?=ように(?:言|命|注意))/g, '急ぐ'], [/(?:駄目|だめ|ダメ)だ(?=と(?:言|思))/g, '良くない'],
      // 来てください・来てくれ・来てほしいと頼んだ → 来てと頼んだ
      [/([てで])(?:ください|下さい|くださいませんか|くれませんか|くれないか|くれ|ちょうだい|頂戴|ほしい|欲しい|もらえないか)(?:と|って)(?=(?:言(?:っ|い|う)|頼(?:ん|む|み)|命じ))/g, '$1と'], [/((?:ない)で|[一-鿿ぁ-ん]て)って(?=(?:言(?:っ|い|う)|頼(?:ん|む|み)))/g, '$1と'],
      // 先生に走ってはいけないと言われた: に の人が言った人
      [/^(?:([^、はがを]+?)は、?)?((?:[^、はがを]{0,6}?)(?:先生|医者|父|母|お父さん|お母さん|兄|姉|弟|妹|祖父|祖母|両親|友達|友人|上司|部長|社長|店長|コーチ|監督|警官|警察|妻|夫|彼女|彼ら|彼|誰か|みんな|さん|君|人|[ァ-ヶー]{2,}))に、?([^。]+?(?:[てで]はいけない|[てで]もいい|なさい|[うくすつぬぶむぐる]な)と)(?:(?:よく)?言われ)(た|ました)(?=$|[。よね])/, function (m, a, b, c) { return b + 'は' + (a ? a + 'に' : '') + c + '言った'; }]
    ];
    var JA_REWRITE48 = [
      // 1日おき（全角の数字）
      [/[１1]日おき/g, '一日おき'], [/(?:二、三|2、3|２、３|二・三)(?=日|人|回|週間|時間|分|年|か月|冊|個)/g, '数'],
      // 嫌いだ・嫌いではない（目的語なし）
      [/^嫌い(?:では|じゃ)な(い|かった)(?:です)?(?:よ|ね|けど)?$/, function (m, a) { return a === 'い' ? '嫌わない' : '嫌わなかった'; }], [/^嫌い(?:だ|です|なの)?(?:よ|ね)?(?=か?$)/, '嫌う'],
      // 〜はないです
      [/(が|は|も|で|くは)ないです(?=[よねけ]|が、|$|。)/g, '$1ない'], [/(が|は|も|で)なかったです(?=[よね]|$|。)/g, '$1なかった'],
      // お電話いただけますか
      [/(?:お|ご)([一-鿿]{2,4})(?:を)?(?:いただけ|もらえ)(?:ますか|ませんか|ないでしょうか|ますでしょうか)/g, '$1してもらえますか'], [/何か(?:変わった|変な|新しい|いい|良い|面白い)?こと(?:は)?ない(?=[？?]|$)/g, '何か新しいことはありますか'],
      // 影響はないと私は思う → 私は、影響はないと思う
      [/^(.+?)と(私|僕|俺|わたし|ぼく)(は|も)(思う|思います|思った|思いました|信じる|信じている|信じています|考える|考えている)(?=$|。)/, '$2$3$1と$4'],
      // 車2台とバイク1台を買った → 2台の車と1台のバイクを買った
      [new RegExp('(' + N48 + ')(?:を|が)?(' + CNT48 + ')(?:と|、)(' + N48 + ')(を|が)?(' + CNT48 + ')(を|が)?(?=[^の])', 'g'), function (m, a, b, c, d, e, f) { return (d || f) ? b + 'の' + a + 'と' + e + 'の' + c + (d || f) : m; }],
      // どのようにして → どうやって
      [/(?:どのように|どういうふうに|どんなふうに|どんな風に|いかに)して/g, 'どうやって'],
      // 誰にでも・お茶でも
      [/(誰|だれ)にでも(?=[^。]*(?:でき|出来|わか|分か|解け|読め|使え))/g, '誰でも'], [/(?:誰|だれ)でも(それ|これ|あれ)(?:は|が)(でき|出来)(る|ます)/g, '$1は誰でも$2$3'],
      [/(?:誰|だれ)(と|に|から)でも/g, 'すべての人$1'],
      [/(^|[、。はも]|今夜|今晩|明日|今度|一緒に|そこで|ここで)((?:お|ご)?[一-鿿ァ-ヶー]{1,6})でも(?=(?:一緒に|少し|ちょっと)?(?:飲|食べ|見|読|聞|買|し(?:よう|ません|ましょ|ない|たら)|いかが|どう))/g, function (m, a, b) { return /[誰何]|いつ|どこ|子供|今|後|朝|夜|日$/.test(b) ? m : a + b + 'を'; }],
      [/(私|僕|俺|我々|彼|彼女|あなた|君|お前)(?:たち|達|ら)(?:は|の)?、?(?:みんな|みな|皆|全員|誰も)(?:が|は|、)(?!好き|嫌い|[^。]*(?:ない|ません|なかった)(?:$|。))/g, function (m, a) { return '〔' + (/^彼/.test(a) ? '彼ら' : /^[あ君お]/.test(a) ? 'あなたたち' : '私たち') + '全員〕は'; }],
      [/(私|僕|俺|彼|彼女|あなた|君)(?:たち|達|ら)は(?:みんな|みな|皆|全員)(?=[^はがをにのでと、][^。]*[^いん]$|[^はがをにのでと、][^。]*[^んい]。)(?![^。]*(?:ない|ません|なかった)(?:$|。))/g, function (m, a) { return '〔' + (/^彼/.test(a) ? '彼ら' : /^[あ君お]/.test(a) ? 'あなたたち' : '私たち') + '全員〕は'; }],
      // 誰もが（みんな）は、誰も（〜ない）ではない
      [/(?:誰|だれ)もが/g, 'すべての人が'],
      [/ないと(?:決心し|決め)(た|ました)/g, 'ないことに決め$1'],
      [/^([^。]*二度と[^。]*)ないように気を(?=つけ|付け)/, '$1ないように、気を'],
      // 水をくれませんか
      [/([^、。はがをてで])を(?:くれ|もらえ|いただけ)(?:ないか|ませんか|ないですか|ないでしょうか|ますか|ますでしょうか|る|ない)(?:な|ね)?[？?。]*$/, function (m, a) { return /か[。？?]*$|[？?]$|ない$/.test(m) ? a + 'をください' : m; }],
      // 〜といいね（願い）
      [/^(そう|こう)なるといい(?:です)?(?:な|なあ|なぁ|ね|けど|のに|のだが|んだけど)$/, 'それを望む'],
      [/([るうくすつぬむぶぐ])といい(?:です)?(?:な|なあ|なぁ|ね|けど|けれど|のに|のだが|んだけど|んですが)(?:。)?$/, function (m, a, at, all) { return a + 'ことを〔願〕'; }],
      [/([^、。はが]+[^、。はが])(が|は)([^、。]*)ことを〔願〕$/, function (m, a, p, b) { return /(?:明日|明後日|今日|今夜|今晩|今度|来週|来月|来年|次|将来|いつか|週末)$/.test(a) ? a + b + 'ことを望む' : a + 'が' + b + 'ことを望む'; }], [/ことを〔願〕$/, 'ことを望む'],
      // あまりにも重くて…ない → 重すぎて
      [/あまりに(?:も)?([^、。]*?)くて/g, '$1すぎて'], [/あまりに(?:も)?(?=[^、。]*(?:すぎ|過ぎ))/g, ''], [/あまりに(?:も)?/g, 'とても'], [/(すぎて|過ぎて)、?(私|僕|俺|彼|彼女|彼ら|子供)(一人|ひとり)?に?(?:では|は|には)(?=[^、。]*(?:ない|ません|なかった)(?:$|。))/g, function (m, a, b, c) { return a + '、' + b + 'は' + (c ? '一人で' : ''); }],
      // 私はその3人の誰も知らない
      [/^(私|僕|俺|彼|彼女|彼ら|私たち)は([^、。はが]+)の(?:誰|だれ)も(?=[^、。]*(?:ない|ません|なかった)(?:$|。))/, '$1は$2を全く'],
      // 知っていれば → 知っているなら
      [/([てで])い(?:れば|りゃ)(?!いい|よ|良)、?/g, '$1いるなら、'],
      // 高いからといって
      [/([いたるうくすつぬむぶぐだ])から(?:と|って)い(?:って|うのは|う理由で)(?:も)?、?/g, '$1けれど、'], [/([いたるうくすつぬむぶぐだ])からって、?(?=[^。]*(?:ない|ません))/g, '$1けれど、'],
      // 自分の考えをわかってもらうのに苦労した
      [/(?:を|が)(?:わか|分か|理解し)って?もらうのに苦労した/g, 'を説明するために頑張った'],
      // 今は少し休まないと。
      [/^((?:今|もう|そろそろ|早く|ちょっと|少し|明日|今日)[^、。]*[わかさたなばまらがべけせてねめれえりじみきちにび])ないと(?:な|ね|なあ)?$/, '$1なければならない'],
      // 彼をトムと呼ぶ・ケンと名付ける → 〜として呼ぶ
      [/([^、。はがをもにとてこ])と(?=呼(?:ぶ|ば|び|ん))/g, '$1として'], [/([^、。はがをもにとて])と名(?:付|づ)け(?=[たてるらま])/g, '$1として呼〔名〕'], [/呼〔名〕られ/g, '呼ばれ'], [/呼〔名〕る/g, '呼ぶ'], [/呼〔名〕(?=ま)/g, '呼び'], [/呼〔名〕た/g, '呼んだ'], [/呼〔名〕て/g, '呼んで']
    ];
    var JA_REWRITE47 = [
      [/思ってもい(?=な|ま)/g, '思ってい'], [/(?:なの|の)?(?:では|じゃ)ないか(?:なあ?|しら)?と(?=思|疑)/g, 'だと'], [/([いたるうくすつぬむぶぐ])だと(?=思|疑|心配)/g, function (m, a, at, all) { return /(?:幸い|そう|よう|みたい|くらい|ぐらい|嫌い|違い|大体|きれい|間違い|せい|お互い|ふつう|普通|とう|るす|うそ|いい)$/.test(all.slice(0, at + 1)) || !/(?:[いたるうくすつぬむぶぐ])$/.test(a) ? m : a + 'と'; }],
      [/([うくすつぬむぶるぐ])(?:より|以外)(?:に)?(?:他に|ほかに)?(?:仕方|方法|道|手)(?:が|は)?ない/g, '$1ことが必要だ'], [/([るうくすつぬむぶぐ]か)(?:しないか|どうか|否か)は/g, '$1は'], [/なとき(?=[がは](?:な[いか]|あ[るりっ]))/g, 'な時間'], [/場所でも(?=[^、])/g, '場所で'],
      [/^(.+?)は、?((?:私|僕|君|あなた|彼|彼女|彼ら|お前)(?:たち)?)次第(?:だ|です|である)(?:よ|ね)?/, '$2が$1を決める'], [/の([0-9０-９一二三四五六七八九十]+)つ(下|上)(?=だ|です)/g, 'より$1歳年$2'],
      [/言い張(る|った|って|り)/g, function (m, a) { return '言' + { る: 'う', った: 'った', って: 'って', り: 'い' }[a]; }], [/([ただるいう])って(?=分か|わか)/g, '$1ことが'], [/必要(?:が)?(ない|なかった|ありません)/g, function (m, a, at, all) { return /([うくすつぬむぶるぐの])$/.test(all.slice(0, at)) ? '必要が' + a : '必要では' + a; }], [/他に(?:やる|する)ことがある(?:の|んだ|んです)?/g, '他の仕事がある'], [/よく(?=間違|忘れ|思い出|夢を)/g, 'しばしば'],
      [/([てで])いたらいいのに(?:と思う|なあ?|ね)?(?=$|。)/g, '$1いることを望む'], [/こ(?:ちら)?の方が/g, 'これの方が'],
      [/飼い(?=[犬猫])/g, ''],
      [/(が|は|を|に|へ|で)([^、。がはをにへで]*[うくすつぬむぶぐる])なんて(信じられない|信じられません|信じられなかった|驚いた|思わなかった|思いもしなかった)/g, '$1$2ことが$3'],
      // 〜のに驚いた・〜のに怒った: 気持ちのわけは ので（docs/proposals/051）。逆接の のに は oluto のまま
      [/([うくすつぬむぶぐるただい])のに(?:は|、)?(?=(?:とても|本当に|すごく|ひどく|少し|私は|僕は)?(?:驚|おどろ|びっくり|感心|感動|感激|怒っ|腹が立|呆れ|あきれ|がっかり|ほっと))/g, '$1ので'],
      [/半額/g, '半分の値段'],
      // 注意の出ない誤りの直し（docs/proposals/052）
      [/(釣り|買い物|旅行|遊び|散歩|見舞い|食べ|飲み|会い|見|買い|迎え|泳ぎ|取り|学校|駅|病院|会社|公園|店|海|山|トイレ|コンサート|パーティー|スーパー|デパート|レストラン|プール|ホテル|映画|映画館|図書館|美術館|銀行|大学|教会|空港|家|うち|[都道府県市町村国]|東京|京都|大阪|海外)([にへ])いっ(?=た|て)/g, '$1$2行っ'], [/へいっ(?=た|て)/g, 'へ行っ'],
      [/(水|餌|えさ|エサ|肥料|こづかい|小遣い|褒美)をや(る|った|って|り|ら|ろう)(?!直|方|過|す)/g, function (m, n, v) { return n + 'をあげ' + ({ 'る': 'る', 'った': 'た', 'って': 'て', 'り': '', 'ら': '', 'ろう': 'よう' })[v]; }],
      [/((?:弟|妹|子供|子ども|息子|娘|孫|犬|猫|鳥|魚|花|彼|彼女|あなた|君|お前)に[^、。にはがを]+を)や(る|った)(?=$|[。！!？?よねかの])/g, function (m, a, v) { return a + 'あげ' + (v === 'る' ? 'る' : 'た'); }],
      [/を((?:弟|妹|子供|子ども|息子|娘|彼|彼女|あなた|君|お前|トム|犬|猫)に)や(る|った|ろう)(?=$|[。！!？?よねか])/g, function (m, a, v) { return 'を' + a + 'あげ' + ({ 'る': 'る', 'った': 'た', 'ろう': 'る' })[v]; }],
      [/ないように(?:ね|な)?(?=[。！!]?$)/g, 'ないで'], [/電話(?:を)?くれ(る|た|ない|ます|ました)/g, function (m, v) { return '電話' + ({ 'る': 'する', 'た': 'した', 'ない': 'しない', 'ます': 'します', 'ました': 'しました' })[v]; }],
      [/電話を(?:下さい|ください)/g, '電話してください'], [/^((?:(?!のは)[^、。])+)から(?:だ|です)(?:よ|ね|な|わ)?(?=[。！!]?$)/g, '$1から'],
      [/(?:どうぞ|どうか)?、?(?:お体を)?(?:お)?大事に(?:なさって|して)(?:下さい|ください)/g, '体に気をつけてください'],
      [/^(?:では|じゃあ?|それでは)?、?また近いうちに(?=[。！!]?$)/g, 'またすぐに会いましょう'],
      [/^(それ|これ|あれ|そんなこと|そのこと)は(?=[^、。はがを]+(?:たくない|たくありません|たくなかった))/g, '$1を'],
      [/当地/g, 'ここ'], [/(?<![ァ-ヶー])プラン(?![ァ-ヶー])/g, '計画'], [/([ァ-ヶー]{2,})夫人/g, '$1さん'],
      [/(?:時代|流行)遅れ(だ|です|の|に|な|じゃ|では|で)/g, function (m, a) { return ({ 'だ': '古い', 'です': '古いです', 'の': '古い', 'な': '古い', 'に': '古く', 'じゃ': '古く', 'では': '古く', 'で': '古くて' })[a]; }], [/(?:もう)?手遅れ(?:だ|です)/g, 'もう遅い'],
      [/たった今/g, '今'], [/たった(?=[0-9０-９一二三四五六七八九十]+[^、。]{1,3}しか)/g, ''],
      [/^([^、。はが]+は)(?:以前|昔|前)ほど([^、。はがを]+)(?:でない|ではない|じゃない|ではありません)(?=[。]?$)/, '$1以前はもっと$2だった'], [/^([^、。はが]+は)(?:以前|昔|前)ほど([^、。はがを]+)くない(?:です)?(?=[。]?$)/, '$1以前はもっと$2かった'],
      [/([はも])、?よく(?=[^、。はがを]+を(?:見る|見ます|見た|見ました|聴く|聴きます|聞く|聞きます|飲む|飲みます|飲んだ|飲みました|食べる|食べます|食べた|食べました|読む|読みます|読んだ|読みました|書く|書きます|作る|作ります|使う|使います|買う|買います|忘れる|忘れます|なくす|なくします|する|します|歌う|歌います|弾く|弾きます|つく|つきます)(?:$|[。？?]))/g, '$1、しばしば'], [/たった(?:の)?([0-9０-９一二三四五六七八九十]+(?:時間|分|秒|日|週間|か月|ヶ月|年|人|つ|個|回|冊|ドル|円))(?!しか)/g, '$1だけ'],
      [/早起き(?=を?(?:す|し)(?:る|た|て|ま|な))/g, '早起き〔〕'], [/早起き〔〕を?(する|した|して|します|しました|しない|しなさい|しなければ)/g, function (m, v) { return '早く' + ({ 'する': '起きる', 'した': '起きた', 'して': '起きて', 'します': '起きます', 'しました': '起きました', 'しない': '起きない', 'しなさい': '起きなさい', 'しなければ': '起きなければ' })[v]; }], [/早起き〔〕/g, '早起き'],
      [/皿洗いを(する|した|して|します|しました)/g, function (m, v) { return '皿を洗' + ({ 'する': 'う', 'した': 'った', 'して': 'って', 'します': 'います', 'しました': 'いました' })[v]; }],
      [/([^、。]+)([しりいきびみちにぎ])がち(?:だ|です|である)(?=[。]?$)/, function (m, a, i) { var u = { 'し': 'する', 'り': 'る', 'い': 'う', 'き': 'く', 'び': 'ぶ', 'み': 'む', 'ち': 'つ', 'に': 'ぬ', 'ぎ': 'ぐ' }[i]; return /[れえけせてねべめげ]$/.test(a) ? m : a.replace(/(は|が)([^はが]*)$/, '$1、しばしば$2') + u; }], [/^([^、。はが]+(?:は|が))([^、。]*[れえけせてねべめげ])がち(?:だ|です|である)(?=[。]?$)/, '$1、しばしば$2る'],
      [/([一-鿿ァ-ヶー])(?<![撫茹愛奏秀出詣])でない(?=[。！!]?$)/g, '$1ではない'], [/([んこりき])でない(?=[。！!]?$)/g, '$1ではない'], [/([とも])一緒(だ|だった|です|でした)(?=[。？?]?$)/g, function (m, a, v) { return a + '一緒にい' + ({ 'だ': 'る', 'だった': 'た', 'です': 'ます', 'でした': 'ました' })[v]; }],
      [/引き起こ(?=[さしすせそ])/g, '起こ'],
      // この車は高い・高い時計: 品物の 高い は、値段のこと（docs/proposals/056）
      [/((?:車|自転車|バイク|時計|服|洋服|ドレス|靴|鞄|かばん|カバン|バッグ|切符|チケット|本|辞書|カメラ|パソコン|コンピューター|携帯|スマホ|電話|指輪|宝石|料理|ワイン|酒|肉|野菜|果物|食べ物|薬|ホテル|レストラン|おもちゃ|家具|ピアノ|ギター|絵|傘|帽子|切手|ケーキ|コーヒー)(?:は|が|も)、?(?:[^、。はが]*(?:より|ほど|くらい|ぐらい))?(?:とても|かなり|すごく|本当に|少し|もっと|ずっと|一番|最も|あまり|非常に|それほど|そんなに|[0-9０-９一二三四五六七八九十]+倍)?)高(い|かった|くない|くなかった|すぎる|すぎた|くありません)(です)?(?=[。？?！!かよねのとしが]|$)/g, function (m, a, k, d) { return a + '高価' + ({ 'い': 'だ', 'かった': 'だった', 'くない': 'ではない', 'くなかった': 'ではなかった', 'すぎる': 'すぎる', 'すぎた': 'すぎた', 'くありません': 'ではない' })[k]; }],
      [/(?<![^、。はがをにのもで]|値段が|価格が)高い(?=(?:車|自転車|時計|服|洋服|ドレス|靴|鞄|かばん|カバン|バッグ|切符|チケット|本(?!棚)|カメラ|パソコン|携帯|スマホ|指輪|宝石|料理|ワイン|酒|肉|野菜|果物|食べ物|薬|おもちゃ|家具|ピアノ)(?:を|が|は|に|で|です|だ|も|$))/g, '高価な'],
      [/([1-9１-９一二三四五六七八九])割引き?/g, function (m, d) { var k = '123456789'.indexOf(d); if (k < 0) k = '１２３４５６７８９'.indexOf(d); if (k < 0) k = '一二三四五六七八九'.indexOf(d); return (k + 1) + '0パーセントの割引'; }], [/パーセント(?:割引き?|引き)(?=で|だ|です|の|に|$)/g, 'パーセントの割引'],
      [/^([^、。はが]+)は([^、。はが]+)の([0-9０-９一二三四五六七八九十]+倍)の(大きさ|広さ|長さ|高さ|重さ|速さ|深さ|強さ|古さ|値段)(だ|です|だった|でした|がある|があります)?(?=[。！!]?$)/, function (m, a, b, n, h, e) { return a + 'は' + b + 'より' + n + ({ '大きさ': '大き', '広さ': '広', '長さ': '長', '高さ': '高', '重さ': '重', '速さ': '速', '深さ': '深', '強さ': '強', '古さ': '古', '値段': '高価' })[h] + (/^(だった|でした)$/.test(e || '') ? (h === '値段' ? 'だった' : 'かった') : h === '値段' ? 'だ' : 'い'); }],
      [/よく((?:雨|雪)が)(?=降)|((?:雨|雪)が)よく(?=降)/g, function (m, a, b) { return (a || b) + 'しばしば'; }],
      [/義理の(?=(?:お?母|お?父|兄|弟|姉|妹|息子|娘|両親))/g, '結婚の'], [/義(母|父|兄|弟|姉|妹|両親)(?!理|務)/g, '結婚の$1'],
      [/((?:^|[、。])(?:ここ|そこ|この(?:町|街|国|村|辺り?|地方)|日本|東京|京都|大阪|北海道|山))は(?=(?:よく|あまり|めったに|冬に|夏に|たくさん)?(?:雨|雪)が)/g, '$1では'],
      [/今に(?=[^、。]*(?:後悔|分か|わか|見て|見つか|泣|困|慣れ|良くな|よくな)[^、。]*[るいうくすつぬむぶぐ](?:ぞ|よ|さ|わ|だろう|でしょう)?[。！!]?$)/g, 'そのうち'],
      [/(元気|やる気|食欲|自信|勇気)がなくな(った|りました)/g, function (m, n, v) { return n === '元気' ? 'もう元気ではない' : n + 'を失' + (v === 'った' ? 'った' : 'いました'); }],
      [/(帰って|戻って)おいで(?:よ|ね)?(?=[。！!]?$)/g, '$1きて'], [/(こっち|こちら|ここ|そば)(へ|に)おいで(?:よ|ね)?(?=[。！!]?$)/g, '$1$2来なさい'],
      [/(て|で)いるのを見て取(った|る|りました)/g, function (m, t, v) { return t + 'いるのに気づ' + ({ 'った': 'いた', 'る': 'く', 'りました': 'きました' })[v]; }],
      [/が、?(?:無駄|むだ|だめ|駄目)だった(?=[。]?$)/g, 'が失敗した'], [/(た|ない)いものだ(?=[。！!]?$)/g, '$1い'],
      [/激しく(雨|雪)が降/g, '、$1が激しく降'], [/((?:雨|雪)が(?:激しく|強く|ひどく|たくさん|少し|よく|しばしば)?)降(りました|ります|りません)/g, function (m, a, v) { return a + ({ 'りました': '降った', 'ります': '降る', 'りません': '降らない' })[v]; }], [/((?:家|部屋|庭|車|店|窓|壁|屋根)に)(?=[^、。に]+を[^、。に]+(?:て|で)もら)/g, function (m, a) { return a.slice(0, -1) + 'で'; }],
      [/お?釣り(?=(?:は|を)(?:取って|とって|いらな|要ら|もら|くださ|下さ|渡))|お釣り/g, '残ったお金'], [/(事故|地震|災難|台風)に(?:あ|遭)(?=っ|い)/g, '$1に会'],
      [/([るうくすつぬむぶぐい])と(?:固く|堅く)?決心(し(?:た|て|ました|ている)|する)/g, function (m, a, v) { return a + 'ことに' + (v === 'している' ? 'した' : v); }],
      [/がないと(?=[。！!]?$)/g, 'が必要だ'], [/((?:小|中|高)?学校|大学|高校|中学|塾|教室|ジム|[ァ-ヶー]{3,})に通って(?=い?(?:る|ます|た|まし))/g, '$1に行って'],
      [/もうお?済みですか/g, 'もう終わりましたか'], [/に(?:よく)?(?:通じて|精通して)(?=い?(?:る|ます))/g, 'をよく知って'],
      [/([いきしちにびみり]|[ん])([てで])や(った|る)(?=$|[。！!？?よねか])/g, function (m, a, t, v) { return a + t + 'あげ' + (v === 'った' ? 'た' : 'る'); }],
      [/([のを])面倒を(?:見|み)(て|た|る|ます|ました|ない)/g, function (m, a, v) { return (a === 'の' ? 'の世話を' : '、世話を') + ({ 'て': 'して', 'た': 'した', 'る': 'する', 'ます': 'します', 'ました': 'しました', 'ない': 'しない' })[v]; }],
      [/何の([^、。はがをもに]{1,8})も(?=(?:ない|なかった|ありま))/g, '$1は'], [/(昨日|今日|今年|最近|今朝|今|先週|先月|去年)になってやっと/g, '$1やっと'],
      [/^(そのこと|そんなこと|それ)は(?=(?:全然|まったく|全く)?(?:思わなかった|考えなかった|知らなかった|忘れていた|覚えていない))/g, '$1を'], [/楽しんでおいで/g, '楽しんで'],
      [/とは(?=(?:驚き|おどろき|意外|びっくり|残念))/g, 'のは'], [/([一二三四五六七八九十0-9０-９]人)でした/g, '$1だった'],
      [/^((?:この|その|あの)?[^、。はがをもにでと]{1,8})、(?=気に入(?:っ|り))/g, '$1が'],
      [/腹を(?:抱|かか)えて(?=笑)/g, '大きな声で'], [/(に(?:は|も)?)(彼女|彼氏)が(?=い(?:る|ます|た|まし|ない|ませ))/g, '$1恋人が'],
      [/(のは|のが)いただけない/g, '$1よくない'], [/([うくすつぬむぶぐる])のに(は?)(?=(?:もう|すっかり|だいぶ)?慣れ)/g, '$1ことに$2'],
      [/(地震|事故|事件|問題|火事|戦争|革命|奇跡|変化|停電|争い|けんか|こと)(が|は|も)((?:よく|たびたび|時々|ときどき|昨日|また|(?:最初|初めて)?[^、。はがをもに]{1,8}で))?起き(る|ます|ました|ません|た|て|ない|なかった)/g, function (m, n, g, a, v) { return n + g + (a === 'よく' ? 'しばしば' : a || '') + '起こ' + ({ 'る': 'る', 'ます': 'ります', 'ました': 'りました', 'ません': 'りません', 'た': 'った', 'て': 'って', 'ない': 'らない', 'なかった': 'らなかった' })[v]; }],
      [/(私|僕|俺|彼|彼女|あなた|君|トム|みんな)のこと(?=(?:呼|見|覚え|忘れ|待|助け|叱|褒め|ほめ|笑))/g, '$1を'],
      [/予定(が|は)(?:もう)?決まって(?:いる|い(?=ま|な|た))/g, function (m, g) { return '予定' + g + (/る$/.test(m) ? 'ある' : 'あり'); }],
      [/(なさい|ください|下さい|[てろれせけげべめ])、?(?:そうすれば|そうしたら)、?/g, '$1。それで、'],
      [/思い切って|思いきって/g, '勇敢に'],
      [/(?:もうちょっとで|あと少しで|あともう少しで|危うく|あやうく)、?(?=.*ところだった|.*ところでした)/g, 'もう少しで'], [/(もう少しで[^。]*れ)るところ(?:だった|でした)/g, '$1た'],

      [/([1-9１-９一二三四五六七八九])割(?!引|り|れ|ら|る|っ|合|増)/g, function (m, d) { var k = '123456789'.indexOf(d); if (k < 0) k = '１２３４５６７８９'.indexOf(d); if (k < 0) k = '一二三四五六七八九'.indexOf(d); return (k + 1) + '0パーセント'; }],
      [/のに(?=気(?:づ|付|が付|がつ))/g, 'ことに'], [/([^、。はがもを]+)でも([^、。はがもを]+)でもない/g, '$1ではないし、$2でもない'], [/([0-9０-９一二三四五六七八九十百千万]+(?:円|ドル|人|個|年|時間))と(?=見積)/g, '$1として'], [/を([^、。はがを]{1,8})と(?=間違え[たてる])/g, 'を$1として'],
      [/([るうくすつぬむぶぐ])ように(?=すべき)/g, function (m, a, at, all) { return a === 'る' ? 'る〔べ〕' : a + '〔べ〕'; }], [/〔べ〕すべき/g, 'べき'], [/避けるようにし(?=[なてろま])/g, '避け'], [/何か変わったこと(?:は|が)?(?:ない|ありません|ある)(?:か|の|？|\?)*/g, '何か新しいことはありますか'], [/^それで(?=問題|大丈夫|いい|良い)/, 'それは'],
      [/([^はがもて、])なんでしょうか/g, '$1でしょうか'], [/([ただるい])ような顔をし(?=[たて])/g, '$1ようだ〔顔〕'], [/([てで])も始まらない/g, '$1もむだだ'], [/ようだ〔顔〕(?:ている|てる|ています)/g, 'ようだ'], [/ようだ〔顔〕(?:ていた|てた|ていました|た)/g, 'ようだった'], [/([一-鿿ァ-ヶー])(?:みたい|のよう)に見え(?:る|ます)/g, '$1のようだ'], [/([一-鿿ァ-ヶー])(?:みたい|のよう)に見え(?:た|ました)/g, '$1のようだった'], [/^((?:彼|彼女|彼ら|彼女ら|トム|メアリー)は[^、。]*[るうくすつぬむぶぐた])ということ(?:だ|です)/, '$1そうだ'],
      [/(?:なんか|など)とは/g, 'と'], [/(私たち|私達|我々|僕たち|彼ら|君たち)(?:は)?(?:二人|2人|２人)とも(?:は|が)?/g, '両方の$1は'], [/(?:など)?はどう(?:だって|でも)いい(?:ことだ|ことです|んだ)?(?=$|。)/g, 'は大切ではない'], [/はどうなの(?=[。？?]|$)/g, 'はどうですか'], [/に聞いて(?=ごらん|みて|みる|みよう|みた|ください|下さい|くれ)/g, 'に尋ねて'], [/(歌|唄)をうた(?=[っういわえ])/g, '$1を歌'], [/付き合っている人(?:間)?(?=に|で)/g, '友達'], [/仲間とつきあう/g, '仲間と一緒にいる'],
      [/その(?=時(?:間|計|代|給|期|刻表|点))/g, 'あの'], [/その(?=上(?:司|着|り|手|級|下|流|映))/g, 'あの'], [/は(?=し(?:っかり|ばしば|ばらく|ぼ[むみん]|ゃべ|くじ|ばる|ばっ|めっ|ゃが|みじみ))/g, 'は、'], [/無く(?=な[るりっれ])/g, 'なく'],
      // 言い方のゆれ
      [/(お)?(父|母|兄|姉|伯父|叔父|伯母|叔母|祖父|祖母)ちゃん/g, function (m, a, b) { return 'お' + b + 'さん'; }], [/([てで])ごらん(?:なさい)?(?=$|[。！])/g, '$1'], [/ありがと(?!う)/g, 'ありがとう'], [/(早く|どおりに|先に|家に|駅に|目的地に|無事に|やっと)つ(?=いた|きま|く$|く。)/g, '$1着'],
      [/金持ち(?=[がはをもと])/g, '金持ちの人'], [/([0-9０-９一二三四五六七八九十]+人)の子持ち(?:な)?(だ|です|の)?/g, '$1の子供がい〔る〕'], [/い〔る〕/g, 'いる'], [/(愚か|正直|怠け)者/g, function (m, a) { return a === '怠け' ? '怠惰な人' : a + 'な人'; }], [/([ただるい])者(?=[がはをもにだで])/g, '$1人'],
      [/(?:その|この)後、?(?=[^、。])(?!輩|悔|ろ|半|任|続|継|者|方|世|退|期|日|部|頭|[のに])/g, 'それから、'], [/今後(?=[^の])/g, '将来'], [/(^|[、。はが])後から(?=[^後])/g, '$1あとで'], [/(?:(?:止|や|休)むことなく|絶え間なく)/g, 'ずっと'], [/言うまでもなく、?/g, 'もちろん、'], [/待つほどもなく|ほどなく/g, 'すぐに'], [/この上もなく|この上なく/g, 'とても'], [/惜しげもなく/g, '自由に'],
      [/横にな(?=[るりっろら])/g, '寝〔横〕'], [/寝〔横〕(る|り|った|って|ろう)/g, function (m, a) { return '寝' + { る: 'る', り: '', った: 'た', って: 'て', ろう: 'よう' }[a]; }], [/が(どう)なった(?:の)?(?=か)/g, 'に何が起こった'], [/([一-鿿])とな(?=った|りま|る$|る。)/g, '$1にな'], [/夢(が|は)(ついに|やっと|とうとう)?(?:かな(?:った|いました)|叶(?:った|いました))/g, '夢$1実現した'], [/夢が〔叶〕/g, '夢が実現'],
      [/電話がな(?=[るっり])/g, '電話が鳴'], [/谷間/g, '谷'], [/(?:その間)?ずっと(?=[^、。])/g, 'ずっと'], [/(?<!時)(少し|まだ|もう)?間があ(?=[るり])/g, '$1時間があ'], [/(その|あの)(?:ころ|頃|とき)(?!の)、?/g, '$1時、'], [/この(?:ころ|ごろ|頃)(?!の)、?/g, '最近'],
      [/(ひと|一人)りのとき/g, '一人の時'], [/どんな(?:時|とき)(?:に)?(?=[^、。]*(?:の|か)?[？?。]?$)/g, 'いつ'], [/(^|は|、)(?:時には|時に|時として)(?=[^、。])/g, '$1時々'], [/(歳)の(?:時|とき)から/g, '$1から'], [/子供の(?:時|とき|頃|ころ)(?=[をのにからは])/g, '子供時代'],
      [/したら(?=…)/g, 'したら'], [/ていたら(?!し|いい|良|よか)、?(?=[^。]*(?:た|でした)(?:$|。))/g, 'ている時、'], [/ていたら(?!し|いい|良|よか)、?/g, 'ているなら、'], [/([てで])みたら[？?]/g, '$1みなさい。'], [/かそこら(?=[でにの])/g, 'くらい'], [/([うくすつぬむぶるぐたい])んなら/g, '$1なら'], [/遠くの方に/g, '遠くに'], [/してない方が/g, 'しない方が'], [/([いただる])(方|ほう)がよい/g, '$1$2がいい'], [/考え方/g, '考え'],
      [/ダイエット中(?=[だでな])/g, 'ダイエットをしている'], [/(夕食|食事|会議|授業|仕事|夏|冬|休み)の間中/g, '$1の間'], [/([ァ-ヶー]{3,}|世界|日本)中を/g, '$1を'], [/([庫箱机屋家袋])の中(?=[をは])/g, '$1'], [/の(中|上|下|横|隣|後ろ|そば)(?:です|だ)(?=$|[。よ])/g, 'の$1にある'],
      [/(^|[^一-鿿])すべき/g, '$1するべき'], [/([ても|でも])(?:かまい|構い)ませんか/g, '$1いいですか'], [/([てで]も)(?:かまわない|構わない|かまいません|構いません)/g, '$1いいです'], [/まにあ(?=[うわいっ])/g, '間に合'], [/まね(?=[るたて])/g, '真似'], [/あした/g, '明日'], [/が(?:大)?っ嫌い/g, 'が大嫌い'], [/あったかい/g, '温かい'], [/つもりだい/g, 'つもりですか'], [/お会いでき(?=ま)/g, '会え'],
      [/([のうるたいなくぐすつぬぶむ])事(?=[をがはもにとで])/g, '$1こと'], [/何事も/g, '何も'], [/同じ事/g, '同じこと'], [/(この|その|あの)事(?=[をがはもにと])/g, '$1こと'], [/話しだ/g, '話だ'], [/たことない(?=ん?で)/g, 'たことがない'], [/([一-鿿])でもない(?=$|[。け])/g, '$1ではない'],
      [/([一-鿿ァ-ヶ])のつもり(だった|でした|だ|です)/g, '$1$2'], [/誰だって/g, '誰でも'], [/これって/g, 'これは'], [/([ァ-ヶ]|さん)って、/g, '$1は、'], [/(いい|よい)って(?=$|。)/g, '$1'], [/持ってって/g, '持って行って'], [/ないでって(?=頼|言)/g, 'ないでと'], [/([一-鿿])そうだった(?=よ|$|。)/g, function (m, a) { return /[好嫌元]/.test(a) ? a + 'なようだった' : a + 'のようだった'; }],
      [/(を|も|は)や(?=った|って|りま|る$|る。)/g, '$1〔や〕'], [/〔や〕(った|って|り|る)/g, function (m, a) { return { った: 'した', って: 'して', り: 'し', る: 'する' }[a]; }], [/([っんい][てで])た(?=[わよねとんの])/g, '$1いた'], [/ただ(?=[一-鿿]+[っんい]?[てで]い)/g, ''], [/がっかりだ/g, 'がっかりした'],
      // うち（家）・そのうち、この件、これら
      [/そのうち(?:に)?(?!の)(?=[^、。はが])/g, 'いつか'], [/(^|[、。]|今日は|今|昨日)うち(?=[はにがでへも])/g, '$1私の家'], [/(^|[、。はがを])うちの(?=[一-鿿ァ-ヶ])/g, '$1私たちの'], [/([一-鿿ァ-ヶ]の)うち(?=に(?:い|行|来|着|泊|帰))/g, '$1家'], [/うちは(?=[^、。]*家(?:だ|で))/g, '私の家は'],
      [/(この|その|あの|例の)件/g, '$1問題'], [/(^|[、。はがを])(?:これら(?=[はがをもに])|こちら(?=[はがを]))/g, '$1これ'], [/だれ(?=[もかがにをのと])/g, '誰'], [/(^|[^一-鿿])俺(?!たち)/g, '$1僕'], [/すいません|済みません/g, 'すみません'], [/^すみませんが、?/, ''], [/すみませんと(?=答|言|謝)/g, 'ごめんなさいと'],
      // 滅多に〜ない・よく〜する
      [/めったに/g, '滅多に'], [/滅多に(.+?)([うくすつぬむぶるぐ])こと(?:は|が)(?:ない|ありません)(?=$|[。よねわ])/g, '滅多に$1$2'], [/滅多に(.+?)(ません(?:でした)?|ない|なかった)(?=$|[。よねわ])/g, function (m, a, b) { var v = affJa(a + b); return v ? '滅多に' + v : m; }],
      [/(^|は|が|、)よく(学校|公園|海|山|川|町|映画|図書館|買い物|スキー|釣り|旅行|店|教会|そこ|ここ|家)(?=[にへでま])/g, function (m, a, b) { return a + (a === 'は' ? '、' : '') + 'しばしば' + b; }],
      // そう思う・そうする
      [/(^|[、。]|は|が|も|どうして|なぜ|みんな)そう(?=思|伝え|信じ|考え|感じ|聞|決め|した(?![らい])|しま|する|言(?:う|い|った|わな|え))/g, '$1それを'], [/(^|[、。]|は)そうしたい/g, '$1それをしたい'], [/(^|[、。]|は)そう(?:で|じ)ゃ?は?ない(?=$|[。と])/g, '$1本当ではない'], [/^そうですね、?/, ''],
      [/このようにして、?|こうして、|こんなふうに|このように(?=[^、。])/g, 'この方法で'], [/そのようにして、?|そんなふうに/g, 'その方法で'], [/([るたいう])ような(?=[一-鿿ァ-ヶ])(?!気|感|場合|予感)/g, '$1'],
      [/([るたいう])(?:ような)?気がす(る|した)/g, function (m, a, b) { return a + 'と思' + (b === 'る' ? 'う' : 'った'); }], [/([るたいう])(?:ような)?気が(し(?:た|ます|ました|ている)|する)/g, function (m, a, b) { return a + 'と思' + ({ した: 'った', します: 'います', しました: 'いました', している: 'っている' }[b] || 'う'); }],
      // なんて
      [/なんて(?=書|言|答|呼|説明)/g, '何と'], [/([るたいう])なんて(?=(?:信じ|考え|思|夢に|知ら|想像))/g, '$1と'], [/([るたいう])なんて、?(?=[^、。])/g, '$1のは'], [/なんでしょうか/g, '何ですか'], [/([一-鿿ァ-ヶ])なんか、?(?=[^、。]*ない)/g, '$1は'],
      // 〜んじゃない？
      [/([いうくすつぬむぶるた])んじゃない(?:の|か|かな|かしら|だろうか|でしょうか|かと思う)?[？?]?$/g, '$1と思う'], [/([うくすつぬむぶる])んじゃない(?:ぞ|よ|！|。)?$/g, '$1な'],
      // 年・年齢
      [/([0-9０-９一二三四五六七八九十]+)つ(下|上)(?=だ|です|の|で)/g, function (m, a, b) { return a + '歳年' + b; }], [/([0-9０-９一二三四五六七八九十]+)歳になる(?:だろう|でしょう|んだ|のだ)?/g, '$1歳だ'], [/歳下(?=の|だ|で)/g, '年下'],
      // 〜次第だ・なる
      [/((?:私|僕|君|あなた|彼|彼女|彼ら|お前)(?:たち)?)次第(?:だ|です|である)(?:よ|ね)?/g, '$1が決める'], [/([一-鿿])次第(だ|です|である)/g, '$1に頼るもの$2'], [/ためになる/g, '役に立つ'], [/(ダメ|だめ|駄目)にな/g, '悪くな'], [/ないと(?:ね|な)(?=$|[。！])/g, 'なければならない'],
      // 〜つもりはなかった・ほうがよさそうだ・そのまま・今のところ・これ以上
      [/([^、。はがを]+[ただ])つもり(?:は|が|も)?(ない|なかった|ありません|ありませんでした)(?:の(?:だ|です)|んです|んだ)?/g, function (m, v) { var t = taiJa(v); return t ? t + 'なかった' : m; }], [/([^、。はがを]+[うくすつぬむぶるぐ])つもり(?:は|が)?(なかった|ありませんでした)(?:の(?:だ|です)|んです|んだ)?/g, function (m, v) { var t = taiJa(v); return t ? t + 'なかった' : m; }],
      [/([一-鿿ぁ-ん]+[ただ])(?:ほう|方)がよさそう(だ|です)/g, '$1方がいい'], [/そのまま(?=お?待)/g, 'ここで'], [/今のところ、?/g, '今は'], [/(?:それ|これ)以上(?:は|の|に)?、?(?=[^、。]*(?:な[いか]|ません))/g, 'もっと'], [/そういうところが/g, 'その点が'], [/(寒|暑|高|低|遠|近|危な|美し|狭|広|暗|明る)いところ(?=[、はがをにでへも])/g, '$1い場所'],
      [/(?<!より)他に(?=[^、。]{1,12}(?:は|が)?(?:あ[るりっ]|な[いか]|い[るま]))/g, 'もっと'], [/(今夜|今晩|一晩|ホテルに|家に|ここに|に)とま(?=[るりっら])/g, '$1泊ま'], [/うそつき/g, '嘘つき'], [/(ゴミ|宿題|手紙|答え|レポート)(?:出|だ)した(?=よ|？|\?|$)/g, '$1を出した'],
      [/こと(?:よ|さ)(?=$|[。！])/g, 'ことだ'], [/([なうくすつぬむぶるぐ]な)よ(?=$|[。！])/g, '$1'], [/([うくすつぬむぶるぐただ])よと(?=言|叫|答|伝)/g, '$1と'], [/([一-鿿])ね(?=$|[。])/g, '$1だ'], [/([一-鿿ァ-ヶ]で)い(?=る)るね/g, '$1いる'], [/([いしっんき][てで])るね(?=$|[。])/g, '$1いる'],
      // 〜だろうと思う・〜でしょうと言った: だろう は 思う と重なるので落とす
      [/([一-鿿ァ-ヶー々])(?:だろう|でしょう)と(?=思|おも|考え|信じ|感じ|期待)/g, '$1だと'], [/([たるいうくすつむぶぬぐ])(?:だろう|でしょう)と(?=思|おも|考え|信じ|感じ|期待)/g, '$1と'],
      [/([たるいうくすつむぶぬぐ])だろうから/g, '$1から'],
      // 嫌いなんだ・嫌いだって言った
      [/(好き|嫌い)な(?:ん|の)(?:だ|です)?(?:よ|ね|よね|わ)?(?=$|[。])/g, '$1だ'], [/(好き|嫌い)だ?って(?=言|話|聞|知|思)/g, '$1だと'], [/嫌いだと(?=言|話|聞|知|思|伝)/g, '嫌うと'], [/好きだと(?=言|話|聞|知|伝)/g, '好むと'],
      [/(が|は)(大)?嫌い(?=と(?:言|話|聞|知|思|伝))/g, 'を$2嫌う'],
      // 〜つもりでいる、おつもり、〜するところ（だ なし）
      [/つもりでい(?:る|ます)/g, 'つもりだ'], [/つもりでい(?:た|ました)/g, 'つもりだった'], [/おつもり/g, 'つもり'],
      // もうない・ほとんどない（助詞のない ない）
      [new RegExp('([^、。はがも]+)[はが](もう|ほとんど|全然|全く|まったく|まだ|特に|あまり)' + NAI_T + '(?=$|[。よねわ])', 'g'), function (m, a, b, c) { return b + a + 'が' + naiJa(c); }],
      [/((?:[^、。はが]|が(?=[^、。はが]*の))*た)こと(?:は|が|も)?(?:、)?(?:一度も|1度も|一回も|まだ|今まで|全然|いまだに)(?=ない|なかった|ありません)/g, '$1ことが'], [/([たるうくすつぬぶむぐ])こと(?=ない(?:$|[。よねわで]))/g, '$1ことが'],
      [/(?:に|は|、|^)?間違い(?:は|が)?(?:ない|ありません|ないです)(?=$|[。よねわとか])/g, function (m, at, all) { return /^に/.test(m) ? 'に違いない' : (/^[は、]/.test(m) ? m.charAt(0) : '') + '確かだ'; }],
      [/(本当|確か|無理|嘘|冗談)に違いない/g, function (m, a) { return 'きっと' + a + 'だ'; }],
      [/(関係|問題|心配|興味|意味|疑い|時間|お金|証拠|理由|秘密|自信|勇気|元気|余裕|予定)(ない|なかった|ありません)(?=$|[。よねわけのとか])/g, '$1が$2'],
      // 〜たら: できたら・よかったら・〜かったら
      [/(^|、)(?:もし)?(?:できたら|できれば|出来たら|出来れば|可能なら)、?/g, '$1もし可能なら、'], [/(^|、)(?:もし)?(?:よかったら|よければ|良かったら|良ければ|よろしければ)、?/g, '$1もし望むなら、'],
      [/(準備|用意|支度)ができたら、?/g, '準備ができた時、'], [/(が|は|も)よ(?:かったら|ければ)、?/g, function (m, a) { return a + '良ければ、'; }], [/(^|[、。])よ(?:かったら|ければ)、?/g, function (m, a) { return (a || '') + '良ければ、'; }], [/くなかったら、?|くなければ、?(?!な)/g, 'くないなら、'], [/([一-鿿し])かったら、?/g, '$1ければ、'],
      // の方を見る・の方へ行く
      [/の(?:方|ほう)を(?=見|向|振)/g, 'を'], [/の(?:方|ほう)(?:に|へ)(?=[^、。]{0,6}(?:行|歩|走|来|進|出発|向|手を|泳|飛))/g, 'に'], [/の(?:方|ほう)から(?=[^、。]{0,6}(?:来|聞|歩|走|音))/g, 'から'],
      [/(この|あの|その)方(?=です|は|を|に|も|と)/g, '$1人'], [/((?:新しい|[一-鿿ァ-ヶ]の))方(?=ですか|ですね|です$|です。)/g, '$1人'], [/こちらの方/g, 'この人'],
      // この間（副詞）・留守の間・年間を通して
      [/この間、?(?=[^のにはも])(?=.*(?:た|ました)(?:$|[。？?]))/g, '最近、'], [/(が|の)?留守の(?:間|あいだ|時)(?:に)?、?/g, 'がいない間に、'], [/年間を通して/g, '一年中、'], [/との間に何が(?:あ|起こ|起き|おき)(?=[たっ])/g, 'に何が起こ'], [/起こた/g, '起こった'],
      // 〜のせいだ・〜のおかげだ
      [/^(.+?[たるいうくすつむぶぬぐ])のは、?([^、。はが]+)の(おかげ|せい)(?:だ|です|である)$/, '$2の$3で$1'], [/([^、。はがも]+)のせい(だ|です|だった|でした|じゃない|ではない|である)/g, '$1の原因$2'], [/([^、。はが]+)を([^、。はがを]+)のせいにす/g, '$1について$2を責め'], [/([^、。はが]+)を([^、。はがを]+)のせいにし(?=た|て|な|ま)/g, '$1について$2を責め'],
      // 〜するだけだった・ただ〜だけだ
      [/ただ、?(?=[^、。]*だけ)/g, ''], [/([^、。はがをにで]+[るうくすつむぶぬぐ])だけ(?:だった|でした)(?=$|[。])/g, function (m, v) { for (var k = 0; k < v.length - 1; k++) { var h = jaMap[v.slice(k)]; if (h && h.k === 'V') { var p = pastJa(v.slice(k)); return p ? '〔限〕' + v.slice(0, k) + p : m; } } return m; }],
      // 食べなきゃだめだ・〜しないとだめだ
      [/(なきゃ|なくちゃ|なくては|なければ|ないと)(?:、)?(?:だめ|ダメ|駄目|いけない|いかん)(?:だ|です)?(?=$|[。よねなわか？?])/g, 'なければならない'], [/(?:は|が)(?:だめ|ダメ|駄目)(だ|です|だった|でした)(?=$|[。よね])/g, function (m, a, at, all) { return /[はが]/.test(all.slice(0, at)) ? m : m.charAt(0) + '悪い' + (/った|した/.test(a) ? '物だった' : '物だ'); }],
      // 〜って話した・〜ってことを・〜って知ってる
      [/([たるいうくすつむぶぬぐだ])って(?=話|知|頼|答|書|叫|信|感じ|約束|伝|尋|噂|気|分|わか)/g, '$1と'], [/([たるいうくすつむぶぬぐだ])ってこと(?=[をがはもに])/g, '$1こと'], [/([たるいうくすつむぶぬぐ])んだって(?=[？?]?$)/g, '$1そうだ'],
      // 出身
      [/((?:どこ|どちら|[^、。はがも]+?))(?:の)?出身(だ|です|である|なの|なんだ|なんです|ですか|か)?(?=$|[。？?よね])/g, function (m, a, b) { return a + 'から来' + (/か$/.test(b || '') ? 'ましたか' : 'た'); }],
      // そのまま・まもなく・まるで〜のよう
      [/(?:まもなく|間もなく|間も無く|ほどなく)、?/g, 'すぐに'], [/である(?:か)?のよう(?=に|だ|な)/g, 'のよう'], [/まるで、?(?=[^。]*(?:よう|みたい))/g, ''], [/まるで(?=[^。]*ない)/g, '全然'], [/(^|[、。はが])実に(?=[^、。])/g, '$1とても'], [/実を言うと、?|(^|[、。])実は、?|実のところ、?/g, function (m, a) { return (a || '') + '本当は、'; }],
      [/夢が(?:実現|かな|叶)/g, '夢が〔叶〕'], [/(願い|望み|希望|夢)(?:が|は)(?:ついに|やっと|とうとう)?(?:〔叶〕|実現)(?:した|しました|った|いました)/g, '$1が本当の物になった'], [/遠慮なく、?/g, '自由に'],
      [/大声で/g, '大きい声で'], [/小声で/g, '小さい声で'], [/(?:全力|最善|ベスト)を尽く(?=[すしせそ])/g, 'とても頑張〔尽〕'], [/〔尽〕(す(?=[$。、とぞよね]|$|べき|こと|つもり)|した|せば|して|し(?=ま)|そう(?=と)|しなさい)/g, function (m, a) { return { す: 'る', した: 'った', せば: 'れば', して: 'って', し: 'り', そう: 'ろう', しなさい: 'りなさい' }[a]; }],
      // 〜行きの列車
      [/([一-鿿ァ-ヶー]{2,})行きの(?=列車|電車|バス|飛行機|船|便|切符)/g, '$1への'], [/([一-鿿ァ-ヶー]{2,})行き(?=です|だ|である)/g, '$1へ行くもの'],
      // なんて〜だろう・なんて〜な
      [/(^|は)なんて、?([^、。]+?(?:い|な))([一-鿿ァ-ヶー]+)(?:だろう|でしょう|なんだろう|なのだろう|なんでしょう|だ|です)?(?:か|ね)?$/, function (m, a, b, c) { return a + 'とても' + b + c + 'だ'; }], [/(^|は)なんて、?([^、。]+?い)(?:ん|の)?(?:だろう|でしょう|だ|です)(?:か|ね)?$/, '$1とても$2'],
      [/(^|は)なんと、?(?=.*(?:だろう|でしょう)(?:か)?$)(.*?)(?:の|ん)?(?:だろう|でしょう)(?:か)?$/, '$1とても$2'], [/(?:なんとか|何とか|どうにか)(?!し|なる|な[らり])(?=[^、。])/g, 'やっと'],
      [/など(?=[はがをにで])/g, ''], [/(?:なんか|なんて)(?=(?:じゃ|では)(?:ない|ありません))/g, ''], [/なんかに(?:は)?(?=[^、。]*ない)/g, 'に'],
      [/他に(?=[^、。]{0,8}(?:何|誰|質問|理由|方法|意見|欲し))/g, 'もっと'], [/その他の/g, '他の'], [/(?:一緒|いっしょ)(だ|です)(?=$|[。よねか])/g, '同じ$1'],
      [/つき合|つきあ(?=[いうわっ])/g, '付き合'], [/に付き合(?=[いうわっ])/g, 'に一緒に行〔合〕'], [/とは?付き合(?=[いうわっ])/g, 'とデート〔合〕'], [/行〔合〕(い|う|わ|っ)/g, function (m, a) { return '行' + { い: 'き', う: 'く', わ: 'か', っ: 'っ' }[a]; }], [/デート〔合〕(?:い|わ)/g, 'デートし'], [/デート〔合〕う/g, 'デートする'], [/デート〔合〕って/g, 'デートして'], [/デート〔合〕っ/g, 'デートし'], [/付き合ってい?(る|た|ます|ました)/g, 'デートしてい$1'], [/(?:にうんざり|に飽き飽き)(?:し(?:た|ている|ています)|だ|です)/g, 'に疲れた'],
      [/とても美人(だ|です|だった|でした)/g, 'とても美しい'], [/美人(?=だ|で|の|が|は|を)/g, '美しい女の人'],
      [/(に|と|が)感動(?:した|しました|している)/g, 'に感動しただ']
    ];
    var JA_REWRITE34 = [
      [/大変(?=(?:だ|です|で(?:した|は|も)|だった|じゃ|かも|そう|な(?:の|ん))|[。！!？?、]|$)/g, '〔大変〕'],
      [new RegExp('(' + NA_RE + '|〔大変〕)なら(?![なべ])', 'g'), '$1であるなら'],
      [/(学生|子供|大人|先生|医者|男|女|人)なら(?=[^なばべ、])/g, '$1であるなら'],
      [/([^、。\s])だけど(?=.)/g, '$1だが'],
      [/^((?!.*一番)[^、。]*い)のは誰(?:ですか|なの|だ)?(?:か)?([？?。]|$)/, '誰が$1ですか$2'],
      [/([はがも])しつこ/g, '$1、しつこ'],
      [/([ただ])ばかりの(?=[^、。])/g, '$1'],
      // docs/proposals/038
      [/(?:私|僕|俺)が思ったより/g, '思ったより'], [/が(?:思って(?:い)?た|思った|考えて(?:い)?た)より(?=も|、|[ぁ-ん一-鿿])/g, 'の考えより'], [/が([^、。]*[うくぐすつぬぶむる])のを待/g, 'が$1まで待'],
      [/([^、。はが]+)[はがに]何と(?:言おう|言って|いって)(?:と|も)(?=、)/g, '$1が何を言っても'], [/みんなに好かれて/g, 'みんなに愛されて'], [/遅くとも([^、。]*時)には/g, '$1までに'],
      [/に([^、。はがをに]*[ぁ-ん一-鿿]+?)(せて)くれ(なかった|ない|た|る)(?=$|[。、？])/g, function (m, v, se, t) { return 'を' + v + { なかった: 'せなかった', ない: 'せない', た: 'せた', る: 'せる' }[t]; }],
      [/([一-鿿])み終え(て|た|る|な)/g, '$1むのを終え$2'], [/中に入(?=[らりるれろっ])/g, '入'],
      [/(^|[。、])([^。、は]+)は([^。、はがをも]+?)(?<!だけ|ばかり|のみ|[るたい]の)(?:では|じゃ)なく(?:て)?、?([^。、はがをも]+?)(だ|です|だった|でした)(?=$|[。！])/g, function (m, p, x, a, b, d) { var past = /た$/.test(d); return p + x + 'は' + a + (past ? 'ではなかった' : 'ではない') + 'が、' + b + d; }],
      [/(いい|良い|よい|悪い|面白い|楽しい|難しい|新しい|大切な|大事な|重要な|簡単な|変な|色々な|いろいろな|多くの|たくさんの|特別な|別の|他の)こと(?=[をがはも])/g, '$1もの'],
      [/が(好き|嫌い)(?:な(?=ので|のに|とき|時)|だ(?=から|が、|けど|し))/g, function (m, b) { return 'を' + (b === '好き' ? '好む' : '嫌う'); }],
      // docs/proposals/039: 節のつなぎと主語
      [/(?<![\u4e00-\u9fffの])(?:以前|前|昔)より(?:も)?(?=[^、。]*(?:い|な|だ|た|です|く)(?:$|[。、？?]))/g, '過去より'],
      [/誰よりも/g, 'ほかの人より'], [/信用(?=さ|し|す|で)/g, '信頼'],
      [/^(今日|昨日|今年|今週|今月|今朝)は、?([^、。]{1,8}?)ほど([^、。]+?)く(ない|なかった)(?=$|[。])/, function (m, a, b, c, d) { return a + 'が' + b + 'と同じくらい' + c + (d === 'ない' ? 'くない' : 'くなかった'); }],
      [/^([^。はが、]+?)と(よく)?言われ(る|ます|た|ました)(?=$|。)/, function (m, a, b, c) { return 'みんなは' + a + 'と' + (b || '') + (/た$/.test(c) ? '言った' : '言う'); }],
      [/(?<=[てで]い)る(?:ところ|場所)を(見|聞|写真)/g, 'るのを$1'], [/(^|、)(みんな|皆|全員)(?=[驚喜笑泣知待帰来行集黙働])/g, '$1$2は'], [/([てで])くれれば(?:よかった|良かった)(?:のに|な)?(?=$|。)/g, '$1ほしかった'],
      [/(電車|バス|飛行機|船)に間に合(わ|い|う|っ|え)/g, function (m, a, b) { return a + 'に' + { 'わ': '乗れ', 'い': '乗れ', 'う': '乗れる', 'っ': '乗れ', 'え': '乗れれ' }[b]; }],
      [/(?:に)?間に合(わない|いません|わなかった|う|います|った|いました)/g, function (m, e) { return (m.charAt(0) === 'に' ? 'に' : '遅れないで') + '着' + { 'わない': 'かない', 'いません': 'きません', 'わなかった': 'かなかった', 'う': 'く', 'います': 'きます', 'った': 'いた', 'いました': 'きました' }[e]; }],
      // docs/proposals/041: 敬語は、ふつうの言い方に直して訳す
      [/^([^、。はも]+)は([^、。はがを]*(?:家|学校|会社|外|ここ|日本|公園|店|部屋|海外|電車の中|仕事場))で(?:も|さえ)(?=[一-鿿]+[^、。]*(?:る|う|く|す|む|ぶ|ぐ|つ|た|ます)(?:$|。))/, '$1も$2で'],
      [/少々お待ち/g, '少しお待ち'], [/ご注文はお決まりですか/g, '注文は決まりましたか'], [/お電話(?=ください|下さい)/g, '電話して'], [/ご案内(?:いた)?し(?=ます|ました)/g, '案内し'],
      [/お話しに?(?=な[るりっ]|し(?:ま|た|て)|くださ|です)/g, 'お話しに'], [/お話しに(?=し|くださ|です)/g, 'お話し'],
      [/(?<=[てで])おり(ます|ません|ました)/g, function (m, e) { return 'い' + e; }], [/本当のこと/g, '真実'],
      [/(お?時間|お?返事|お?名刺|お?水|お?茶|機会|連絡)をいただ(けますか|けませんか|きました|きたい|きます)/g, function (m, n, e) { return n + 'を' + { 'けますか': 'くれますか', 'けませんか': 'くれますか', 'きました': 'もらいました', 'きたい': 'もらいたい', 'きます': 'もらいます' }[e]; }],
      [/([てで])いただ(?:いて|き)、?(?:本当に|どうも)?ありがとう(?:ございました|ございます)?/g, '$1くれてありがとう'], [/([一-鿿ぁ-ん][てで])、ありがとう(?:ございました|ございます)?/g, '$1くれてありがとう'],
      [/お((?:(?![おごをにはがでと])[一-鿿ぁ-ん]){1,5}?)(になっています|になっている|になっていました|になりました|になりません|になります|になった|になって|になる|になりたい|しています|している|していました|しましょう|いたしました|いたします|しました|します|した|する|したい|ですか|です|でしたか|ください|下さい)(?!い)/g, honorPlain],
      [/ご([一-鿿]{1,4})(になりました|になります|になる|いたします|いたしました|しましょう|します|しました|する|ください|下さい|ですか)/g, function (m, n, e) {
        if (!jaMap[n + 'する'] || n === '覧' || n === '存じ') return m;
        return n + { 'になりました': 'しました', 'になります': 'します', 'になる': 'する', 'いたします': 'します', 'いたしました': 'しました', 'ください': 'してください', '下さい': 'してください', 'ですか': 'しますか' }[e] || n + e;
      }],
      [/ご存[じ知]で(す|した|しょうか)/g, function (m, e) { return { 'す': '知っています', 'した': '知っていました', 'しょうか': '知っていますか' }[e]; }], [/存じ(ません|ております|ています)/g, function (m, e) { return e === 'ません' ? '知りません' : '知っています'; }],
      [/(?<![てで])くださ(いました|った|いましたか)(?!ら)/g, function (m, e) { return 'くれ' + e.replace('いました', 'ました').replace('った', 'た'); }], [/([てで])くださ(いました|った)/g, function (m, t, e) { return t + 'くれ' + (e === 'った' ? 'た' : 'ました'); }],
      [/(仕事|勉強|掃除|料理|運動|買い物|散歩|食事|旅行|結婚|話|電話)(を)?なさい(ます|ました|ません)/g, '$1$2し$3'], [/かしこまりました/g, '分かりました'], [/よろしいですか/g, 'いいですか'], [/お気をつけください/g, '気をつけてください'], [/お早めに/g, '早く'], [/こちら(?=[にでへ]|から)/g, 'ここ'], [/こちらの(?=[一-鿿ァ-ヶ])/g, 'この'],
      [/^([^、。はがをにでとの]{1,8}|(?:この|その|あの)[^、。はがをにでとの]{1,6})(だけ|さえ)(?=[^はがをにでともしかなの、。てるたまよろ])/, function (m, a, f) { return /^(半分|少し|一度|[一二三四五六七八九十0-9０-９]|ちょっと|今|それ|これ|あれ)/.test(a) || (f === 'さえ' && /[押抑支]$/.test(a)) ? m : a + (f === 'さえ' ? 'も' : 'だけが'); }],
      [/([にでと])ばかり(?=[一-鿿])/g, '$1だけ'], [/(?<=[一-鿿ァ-ヶー]|に|で|と)さえ(?!も?.*ば|あれ|すれ|[てるたまなよろ])(?=[一-鿿ぁ-ん])/g, 'も'],
      // docs/proposals/040
      [/(返|帰|戻)ってこな(い|かった)/g, '戻らな$2'], [/ているとは知ら/g, 'ていることを知ら'], [/([るたい])とは知ら/g, '$1ことを知ら'], [/遅れた(?=の?か|こと)/g, '遅れました'],
      [/^((?:[^、。は]*[いなるたの])?(?:人|子供|大人|平日|日曜日?|素人|初心者|先生|学生|女性|男性))でも、/, '$1も'], [/(駅|学校|海|会社|店|病院|空港|山)(?:が|に)近い(?=[一-鿿ァ-ヶ])/g, '$1の近くの'],
      [/(子供|兄弟|息子|娘|孫|友達)が((?:[一二三四五六七八九十0-9０-９]+人|たくさん)?)いる(?=[一-鿿])/g, '$1を$2持っている'], [/半分(?:くらい|ぐらい|ほど)/g, '半分'],
      [/か(どうか)?(?:は)?、(?=(?:まだ|誰も|私は?|よく|全然|もう)?[^、。か]*(?:分から|わから|知ら|覚えて|忘れ|聞い|教え))/g, 'か$1'], [/何でも(?=(?:知|でき|食べ|買|話|作|持)[^、。]*(?:る|た|ます)(?:$|。))/g, 'すべてを'],
      [/倍(?:くらい|ぐらい|ほど)/g, '倍'], [/([のより])倍(?=[一-鿿])/g, '$1二倍'], [/警察官/g, '警官'], [/が(?:うらやましい|羨ましい)(?=$|。|です)(?:です)?/g, 'を羨む'], [/うらやましい/g, '羨ましい'], [/安くて(?=(?:おいし|美味し|いい|良い|きれい|新し|大き)[^、。]{0,4}店)/g, '安くて'],
      [/^((?:[^、。]*?は、?)?)([^、。]*?(?:[るうくぐすつぬぶむ]|ない))ことが多(い|いです)(?=$|。)/, function (m, a, b) { return a.replace(/、?$/, a ? '、' : '') + 'しばしば' + b; }], [/には(?=[^、。はが]+が(?:多い|少ない|多かった|少なかった))/g, 'では'], [/値段が安くて/g, '安くて'],
      [/^よく(?=[^、。]*(?:を見る|を聴く|を聞く|を飲む|を食べる|へ行く|に行く|を読む|を書く|を作る|を使う|を買う|と話す|に会う|を忘れる|をなくす)(?:$|。))/, 'しばしば'],
      [/(べき|つもり|予定)な(?:の|ん)(?:です)?(か)?(?=$|[？?。])/g, '$1です$2'], 
      [/((?:[いのな])(?<!この|その|あの|どの|次の|前の))日は、?(?=[^、。]*(?:る|う|く|す|ぬ|む|ぶ|ぐ|つ|た|ない|ます|たい|だ)(?:$|。))(?![^、。]*(?:日だ|嫌い|好き|だ$|です$))/g, '$1日に、'], [/(公園|町|街|森|海辺|海岸|川沿い|庭|近所)を散歩/g, '$1で散歩'],
      [/(濡れ)て(?:しまった|しまいました)/g, '$1た'],
      [/立ち上が(った|って|る|り)/g, function (m, e) { return { 'った': '立った', 'って': '立って', 'る': '立つ', 'り': '立ち' }[e]; }],
      [/(?<![製構創改鋳])造(った|って|る|ります|りました|られた)/g, '作$1'],
      [/(写真|絵|映画|テレビ)に(写って|映って)(いる|いた|います|いました)/g, '$1に$3'],
      [/^([^、。]{1,8}(?:に|から))、(?=[^、。]*(?:言われ|頼まれ|注意され|勧められ|叱られ|褒められ))/, '$1'],
      [/([てで])しまい、/g, '$1しまって、'], [/([てで])い(?:なければ|なかったら)(?=、)/g, '$1いないなら'], [/迷子にな/g, '道に迷'], [/道に迷(る|っ)/g, function (m, a) { return a === 'る' ? '道に迷う' : m; }],
      [/(選手|代表|委員|委員長|会長|社長|リーダー|キャプテン|メンバー)に選ばれ(た|る)/g, function (m, a, b) { return a + 'にな' + (b === 'た' ? 'った' : 'る'); }],
      [/(た|だ|い|である)ため(?:に)?、/g, function (m, a) { return a + 'ので、'; }], [/知る限り/g, '知っている限り'], [/([いうくぐすつぬぶむる])(?<!知っている)限り(?:は)?、/g, '$1間、'], [/が([^、。はがをにで]+?)だったら、/g, 'が$1なら、'], [/が([一-鿿]{1,5})でも、/g, 'が$1であるのに、'], [/が((?!一人|二人|自分|全部)[一-鿿]{0,4}(?:生|者|員|長|人|手|気|因|理|能|便|事|的|婦|師|家族|親|休|雨|雪))で、/g, 'が$1だし、'],
      [/((?:子供|学生)の|若い|若かった|小さい|小さかった|忙しい|暇な|元気な)(とき|時|ころ|頃)(?![にはものをがとで、。代間刻期計]|$)/g, '$1$2、'], [/([はも、])(朝|夜|昼)(?!から|まで)(?=[一-鿿ぁ-んァ-ヶ])(?![型食ごご日刊市礼寝起顔早方間中空道遅寒行景食間休前の、にはも])/g, '$1$2に'],
      [/は([^。、はが]*(?:時|分|日|月|半|頃|朝|夜|年))から(?:だ|です)(?=$|。)/, 'は$1に始まる'], [/は([^。、はが]*(?:時|分|日|月|半|頃|朝|夜|年))まで(?:だ|です)(?=$|。)/, 'は$1に終わる'],
      [/病気の(?:とき|時)[にはも]?、?/g, '病気である時は、'], [/熱を出(した|して|す)/g, function (m, a) { return { した: '熱があった', して: '熱があって', す: '熱がある' }[a]; }],
      [/^([^、。はがをに]+)は([^、。はがをに]+)に([^、。]+を[^、。]*?)([わかまらたばがな])され(た|る|ている)(?=$|。)/, '$2は$1に$3$4せ$5'], [/([^、。はがを]+)が([^、。はがを]*[うくぐすつぬぶむる])のを(手伝|助け)/g, function (m, a, b, c) { return b + 'ために' + a + 'を' + c; }],
      [/([てで])いるのでは(?:なく|ない)(?:て)?、/g, '$1いないが、'], [/に就職し/g, 'で働き始め'], [/昔話/g, '古い話'], [/、([^、。はがを]+)が([^、。はが]+のを(?:やめ|始め|忘れ))/g, '、$1は$2'],
      [/(?:お)?金持ち(?=だ|です|で|に)/g, '裕福'], [/(?:お)?金持ちの(?=[一-鿿])/g, '裕福な'], [/(^|[。、は])好きな(?:とき|時)に/g, '$1いつでも'], [/が([^、。]*[うくぐすつぬぶむる])のを楽しみに待/g, 'が$1まで楽しく待'], [/([てで])いたら(?=、[^。]*(?:のに|だろう))/g, function (m, t) { return t === 'て' ? 'たら' : 'だら'; }],
      [/(電話[^。]*?)、(?:誰も)?出な(かった|い)/g, '$1、返事がな$2'], [/失くし/g, 'なくし'], [/元気なうちに/g, '元気である時に'], [/(.)うちに(?=、)/g, function (m, a) { return /[いうくぐすつぬぶむるな]/.test(a) ? a + '間に' : m; }], [/たいこと(?=[はがを])/g, 'たいもの'],
      [/ないとき(?![めま])/g, 'ない時'], [/暇な(?:とき|時)/g, '暇がある時'], [/暇な(?=[人日])/g, '暇がある'], [/([一-鿿]|きれい|いや|だめ|まれ|しずか|げんき|だいじょうぶ|[やらし静豊確]か)な(?:とき|時(?![刻間期代計差給]))([にはも]?)、?/g, function (m, a, p) { return /[大小]/.test(a) ? m : a + 'である時' + (p === 'も' ? 'も' : 'は') + '、'; }], [/そんな(?:とき|時)(?:に|は)?、?(?!代|間)/g, 'その時'], [/(?:小さな|小さい)(?:とき|時)(?:に|は)?、?(?!代|間)/g, '子供だった時、'], [/((?:この|その|あの)[^、。]+?)で一番((?:[^、。はがを]+?)(?:い|な))(?=[一-鿿ァ-ヶ]+は(?:どこ|何|誰|どれ|いつ|どちら))/g, function (m, a, b) { return /[はがをにも]/.test(a) ? m : a + 'の一番' + b; }],
      [/^((?:私|僕|俺|君|あなた|彼|彼女)|[ァ-ヶー]+)が((?:一番)?(?:好き|嫌い|大切)な)(?=[^、。]+は)/, '$1の$2'], [/かまれ/g, '噛まれ'], [/世界中(?=で|の|に|を)/g, '全部の国'],
      [/^([^。、]+)(か(?:どうか)?)、([^。、はがを]+に)(聞|尋ね)/, '$3$1$2$4'], [/^([^。]+?)(の?か)、?((?:私|僕|俺|彼|彼女))に(?:は|も)((?:分から|わから|理解でき)(?:ない|なかった|ません))(?=$|。)/, '$3は$1$2$4'],
      [/^((?:私|僕|俺|君|あなた|彼|彼女)|[ァ-ヶー]+)は([^。]+?)と(よく)?言われ(る|ます|ている|ています|た|ました)(?=$|。)/, function (m, a, b, c, d) { return 'みんなは' + a + 'が' + b + 'と' + (/た$/.test(d) ? '言った' : '言う'); }],
      [/^([^。]*?)([一-鿿々])([きぎしちにびみりい]|[えけげせてねべめれ]|)なさい」?と(言|注意)/, function (m, h, k, a, v) { var d = { き: 'く', ぎ: 'ぐ', し: 'す', ち: 'つ', に: 'ぬ', び: 'ぶ', み: 'む', り: 'る', い: 'う' }[a]; if (a === 'し' && /[一-鿿々に]$/.test(h + (/[一-鿿]/.test(k) ? '' : k)) ) d = 'する'; return h.replace(/「/, '') + k + (d || a + 'る') + 'ように' + v; }],
      [/と聞いて、?(?=驚|びっくり|嬉し|うれし|悲し|喜|安心|がっかり)/g, 'と聞いたので、'], [/(^|[、。])(?:知らない|見知らぬ)(?:男の人|女の人|人|男|女)(?=[がをはにとから])/g, '$1他人'],
      [/^((?:私|僕|俺|君|あなた|彼|彼女)|[ァ-ヶー]+)は(父|母|兄|姉|弟|妹|息子|娘|夫|妻|祖父|祖母|両親)が(?!好き|嫌い|怖い|必要|心配|い[るまな]|欲し|大好き|誰)([^、。をがは]+(?:だ|です|だった|でした|い))(?=$|。)/, '$1の$2は$3'],
      [/^([^、。はが]+)が言うには、?([^。]+?)(です)?(?=$|。)/, function (m, a, b, d) { return a + 'は' + b + (d ? 'だ' : '') + 'と言っている'; }],
      // 家と予定の言い方
      [/外国(?=へ|に(?:行|住|い))/g, '別の国'],
      [/昔の友達/g, '古い友達'], [/(毎日|毎朝|毎晩|毎週)([^。、]*)ことにしてい(?:る|ます)/g, '$1$2'], [/耳が遠い/g, 'うまく聞こえない'], [/もう(?:これ|それ)以上/g, 'もう'], [/(子供|若い|若かった|学生|小さい|小さかった)([^。、]{1,6})(、[^。]*?)よく(?=[^。、]*(?:た|だ)(?:$|。|もの))/g, '$1$2$3、しばしば'],
      [/((?:私|僕|俺|君|あなた|彼|彼女|彼ら|みんな|子供|母|父|友達|先生)|[ァ-ヶー]+)のことが(好き|嫌い|大好き)/g, '$1が$2'], [/うがい(?:を)?(?=[しす])/g, '嗽を'], [/に診てもら(?=[いうえおっ])/g, 'に会'], [/会(った|って)(ほうが|方が)/g, '会っ' + 'た$2'],
      [/もう少し(?=(?:大き|小さ|安|高|長|短|早|明る|暗|軽|重|近|広|狭|新し)い)/g, 'もっと'], [/(^|[。、は])隣に座/g, '$1私のそばに座'], [/を試着し/g, 'を着てみ'], [/^試着し(て|ても)/, 'これを着$1'], [/資料/g, '書類'], [/課長|部長|係長|店長/g, '上司'],
      [/(仕事|会社|学校)を辞めよう(?:か)?と(?:考えて|思って)い(る|ます)/g, '$1を辞めることを考えてい$2'], [/に間に合いそう(?:に|も)ない/g, 'に間に合わないと思う'], [/うまくいか(?=な)/g, '成功し'], [/うまくいく/g, '成功する'], [/うまくいった/g, '成功した'],
      [/二人で(?=[^、。]*(?:ない[？?]|ませんか|よう))/g, '一緒に'], [/(^|[。、])(悪い|正しい|大切な|大事な|必要な)のは([^。、]+?)(だ|です)(?=$|[。！])/g, '$1$3が$2'],
      [/(転|走|歩|落ち|座|泣|笑)([んっい]?)で膝を擦りむいた/g, '$1$2で膝を傷つけた'], [/を擦りむいた/g, 'を傷つけた'], [/体育(?!館|祭)/g, '運動'], [/(?:びしょ|ずぶ)(?:濡|ぬ)れになった/g, '濡れた'], [/(?:びしょ|ずぶ)(?:濡|ぬ)れだ/g, '濡れている'], [/大好き/g, 'とても好き'], [/のあとは(?=いい|良い|大丈夫|忙し|暇)/g, 'のあとでは'], [/(^|[。、はがをにも])(?:後で|あとで|後ほど)(?=(?:[やし](?:っ|て|ま|ろ|よ|な|り)|(?:お?電話|連絡|返事|掃除|洗濯|勉強|確認)))/g, '$1〔後〕'], [/(^|[。、はがをにもで])前に(?!座|立|進|出|傾|倒|並|移)(?=[^、。の]*(?:た|だ|ことが)(?:$|[。か]|こと|の))(?!な)/g, '$1以前'], [/^お?(?:腹|なか)(?:が)?(?:空|す)いた(?=か?$|の$)/, '空腹です'], [/^([^、はがを]{1,8})のせいで$/, '$1だから'], [/^他には?$/, '他の物'], [/^([^、はがをに]{1,8})(?:まで|に|へ)お願いします$/, '$1へ行ってください'], [/(どこ|誰|だれ|何|なに)から/g, '$1〔から〕'], [/([二三四五六七八数])[かカヶ]国語/g, '$1つの言語'], [/は洗濯したら/g, 'は洗ったら'], [/(置|忘れ|残し)(い?)てきて(しま|も?たい)/g, '$1$2て$3'], [/を洗濯し(た(?!い|が)|て)/g, 'を洗っ$1'], [/を洗濯し(?=ま|たい|よ)/g, 'を洗い'], [/を洗濯しな/g, 'を洗わな'], [/を洗濯する/g, 'を洗う'], [/(た|だ)せいで/g, '$1ので'], [/(生徒|学生|私|僕|クラス|みんな|子供)(たち|達)?に(宿題|課題)を(たくさん|いつも|毎日)?出([しすさ])/g, function (m, a, b, c, d, e) { return a + (b || '') + 'に' + c + 'を' + (d || '') + { 'し': '与え', 'す': '与える', 'さ': '与え' }[e]; }], [/(荷物|鍵|かばん|鞄|バッグ|お金|子供|犬|猫|これ)を預かって(?=も?[らいくほ])/g, '$1を持っていて'], [/窓側/g, '窓'], [/通路側/g, '通路'], [/([0-9０-９一二三四五六七八九十]+)部(?=コピー|印刷|くださ|ほし|欲し|用意|作)/g, '$1枚'], [/折り返し(?=お?電話|連絡)/g, 'あとで'], [/あと(?=[0-9０-９一二三四五六七八九十]+(?:日|時間|分|年|週間|か月|人|つ|個|枚|円)(?:しか|だけ|で))/g, ''], [/([るうくすつぬぶむぐ])のに(?=(?:は、?)?(?:いくら|お金|時間|どのくらい|〔量〕|何[年日時分週か]|[0-9０-９一二三四五六七八九十]+(?:年|日|時間|分|週間|か月|万|円)))/g, '$1ために'], [/何色(?=が|に|の|を|です|か)/g, 'どの色'], [/何語(?=を|で|が|です)/g, 'どの言語'], [/何(日|年|週間|か月|ヶ月|カ月)(?=(?:[ぁ-ん一-鿿ァ-ヶ]+に)?(?:休|住|待|泊|滞在|勉強|働|続|練習|かか|いま|い[たる]))/g, function (m, a) { return '何' + (a === '週間' ? a : a + '間'); }], [/いくら(?:ぐらい|くらい)?かか(ります|りました|る|った)/g, function (m, a) { return 'お金がどのくらい必要' + { 'ります': 'です', 'りました': 'でした', 'る': '', 'った': 'だった' }[a]; }], [/何階に(?=住|あり|あ[るっ]|いま|い[るた])/g, 'どの床に'], [/洗濯物を取り込む/g, '洗濯物を家に運ぶ'], [/洗濯物を取り込んだ/g, '洗濯物を家に運んだ'], [/洗濯物を取り込んで/g, '洗濯物を家に運んで'], [/もう少し(?=[^、。]{1,6}く(?:し|な|話|言|書|歩|走))/g, 'もっと'], [/(誰|何|どこ|いつ|なぜ)なのか、?/g, '$1であるか'], [/何であるか/g, '〔何〕であるか'], [/([のい]|[るうくすつぬぶむぐ])(匂い|におい|臭い|香り)がする/g, '$1$2がある'], [/(匂い|におい|臭い|香り)がし(?=た|ます|ました)/g, function (m, a) { return a + 'があり'; }], [/があり(?=た$)/g, 'があっ'], [/一番になる/g, '勝つ'], [/一番になった/g, '勝った'], [/^外は(?=(?:雪|雨|風|とても)[がは]?)/, '外で'], [/すぎてはいけない/g, 'すぎないほうがいい'], [/すぎてはいけません/g, 'すぎないほうがいい'], [/時間(?:通|どお)りに/g, '遅れないで'], [/なかなか(?=[^、。]*(?:ない|なかった|ません|ず))/g, '簡単に'], [/(^|[、はが])もう一(?:枚|つ|個|本|冊|台|着|足|匹)(?:を)?(?=[^、。はがもにで]*(?:買|食べ|飲|作|取|もら|欲し|ほし|借|選|見せ|くれ|くださ|ちょうだ|注文|頼))/g, '$1別のものを'], [/([くに])して(?:くれ|もらえ|いただけ)(?:ませんか|ないか|ますか|る)?(?=$|[。？?])/g, '$1してください'],
      [/([一-鿿ァ-ヶー])に((?:[^、。]*[をがは])?)借り(?=[たてるま])/g, function (m, a, b) { return /[家図館行]/.test(a) ? m : a + 'から' + b + '借り'; }], [/^([^、。はが]+)は([^、。]+)のが夢(?=だ|です|$)/, '$1の夢は$2こと'],
      [/席を(?:替|代|換)わ(?=っ)/g, '席を交換し'], [/席を交換しっ/g, '席を交換し'], [/席を(?:替|代|換)わる/g, '席を交換する'], [/を乗り過ごし(?=[たて])/g, 'で降りなかっ'], [/で降りなかって/g, 'で降りなくて'],
      [/(^|[は、])よく(?!来[たて])(?=[^、。]*(?:招待|泊ま|遊[びぶん]|怒[らりるっ]|笑[いうっ]|泣[いくか]|出かけ|旅行|散歩|電話|手伝|けんか|喧嘩|遅刻|遅れ|会[いうっ]|食べに|飲みに|見に|行[きくっ])[^、。]*$)/g, function (m, a) { return a === 'は' ? 'は、しばしば' : a + 'しばしば'; }], [/しょっぱ(?=い|く|か)/g, '塩辛'], [/無口(?=[なだで])/g, '静か'], [/は(?:どれも|みんな|みな)(?=[おいしす良面安高新古][^、。]*[いた]$)/g, 'は全て'], [/(電気|テレビ|エアコン|明かり)がついたまま(?:だった|でした)/g, '$1がついていた'], [/元気をもらった/g, '元気になった'], [/元気をもらう/g, '元気になる'], [/残念な(?=[一-鿿ァ-ヶ])/g, '悲しい'], [/復習(?=[すし])/g, 'もう一度勉強'], [/早退し(?=[たてま])/g, '早く帰っ'], [/早く帰っま/g, '早く帰りま'], [/早退す/g, '早く帰'], [/送信し(?=[たて])/g, '送っ'], [/送信す/g, '送'], [/なんと(?=言|い[うえい])/g, '何と'], [/待っていよう/g, '待とう'], [/ランニングを?す(?=る|れば)/g, '走'], [/ランニングを?し(?=[てた])/g, '走っ'], [/ランニングを?し(?=ま|よ|な)/g, '走り'], [/を加工(?=[すし])/g, 'を編集'], [/を加工でき/g, 'を編集でき'], [/くじが当た(?=[るっり])/g, 'くじに勝'], [/久しぶりに/g, 'また'],
      [/((?:店|屋|館|銀行|局|スーパー|レストラン|カフェ)は(?:毎週)?[月火水木金土日]曜日?)[はに](?:お)?休み(?:だ|です)(?=$|[。、])/g, '$1に閉まっている'],
      [/^(?![^。、]*(?:べき|ばいい|ばよい|たらいい|たらよい)か)([^。、]+か(?:どうか)?)、?((?:私|僕|俺|彼|彼女|彼ら|誰も|母|父)は?)((?:知ら|分から|わから|覚えてい)ない|知りません|分かりません|覚えていません)(?=$|。)/, '$2$1$3'], [/(私|僕|俺|君|あなた|彼|彼女|彼ら)のより(?=も|、|[一-鿿ぁ-ん])/g, '$1より'],
      [/無理(?:を)?し(?=ないで)/g, '働きすぎ'], [/ないように(?:して|気をつけて)(ください|ね)/g, function (m, e) { return 'ないで' + e; }], [/が(?:私に)?くれた(?=[一-鿿ァ-ヶ])/g, 'が渡した'],
      [/([一-鿿々])([きぎしちびみりい]|[べめけげれせてえ]|)(?:すぎ|過ぎ)(?:(?=ないで)|るな(?=$|[。！]))/g, function (m, k, a, at, src) {
        var neg = { き: 'か', ぎ: 'が', し: 'さ', ち: 'た', び: 'ば', み: 'ま', り: 'ら', い: 'わ' }[a];
        return 'あまり' + k + (neg == null ? a : neg) + (/るな$/.test(m) ? 'ないで' : '');
      }],
      [/を(食べ|飲み|使い|買い|見|吸い|寝)(すぎ|過ぎ)?ないように(し|気をつけ)て(いる|います)/g, function (m, v, o, k, e) { return (o ? 'をたくさん' : 'を') + ({ 食べ: '食べる', 飲み: '飲む', 使い: '使う', 買い: '買う', 見: '見る', 吸い: '吸う', 寝: '寝る' }[v]) + 'のを避けて' + e; }],
      [/を(食べ|飲ま|使わ|買わ|見|吸わ)ないように(?:し|気をつけ)て(いる|います)/g, function (m, v, e) { return 'を' + ({ 食べ: '食べる', 飲ま: '飲む', 使わ: '使う', 買わ: '買う', 見: '見る', 吸わ: '吸う' }[v]) + 'のを避けて' + e; }],
      [/(嬉し|うれし|悲し|楽し|寂し|苦し|恥ずかし|忙し|美味し|おいし|眠た)そうに(?=[^、。見な])/g, '$1く'], [/([手腕足])を挙げ/g, '$1を上げ'], [/(鳥|虫|蝶|とんぼ|スズメ|雀|カラス)が([^。、]*)(?:とま|止ま)(る|って|った)/g, function (m, a, b, c) { return a + 'が' + b + '座' + c; }],
      [/(^|[。、は])([^。、は]*)に([^。、はに]*)鳥が([^。、]*)座/g, '$1$2に$3鳥が$4座'], [/と(?:は|も)?仲が(?:いい|良い|よい)(です)?(?=$|[。、！])/g, 'の良い友達だ'], [/仲が(?:いい|良い|よい)(です)?(?=$|[。、！])/g, '良い友達だ'], [/仲が(?:悪い)(です)?(?=$|[。、！])/g, '良い友達ではない'], [/やり直(?:そう|しましょう)/g, '始めよう'], [/やり直(?=[さしすせ])/g, 'し直'], [/(?:お)?(?:つり|釣り)(?=[はがを](?:間違|足り|違|もら|くだ|ない|あり|渡))/g, 'お金'],
      [/人前で/g, '多くの人の前で'],
      [/手がふさがってい/g, '忙し'], [/忙し(?:るから|るので|ますので|ますから)/g, '忙しいから'], [/忙し(?:る|ます)(?=$|[。、！])/g, '忙しい'], [/かけ直(?=[さしすせそ])/g, '電話し直'], [/電話し直(?:すね?|します(?:ね)?)(?=$|[。、！])/g, 'もう一度電話する'],
      [/電車の中(?:だ|です)(?=から|ので|けど|が)/g, '電車に乗っている'], [/から、後で/g, 'から、もっと遅く'], [/会えなくて/g, '会えないので'], [/(帰|行|会|読|書|話|乗|買|使|泳|休|飲|起き|寝|食べ|来|終わ)(れ|け|え|め|せ|られ|ら?れ)そう(?:だ|です)(?=$|[。、！])/g, '$1$2ると思う'],
      [/食べ損ね(?=た)/g, '食べられなかっ'], [/なかった(?=た)/g, 'なかっ'], [/何か(?:が)?あった(?:の)?かもしれない/g, '何かが起こったかもしれない'], [/何か(?:が)?あったの(?=$|[？?])/g, '何かが起こったか'],
      [/取り込(?:んで(?:おいて|ください)?)(?=$|[。、！])/g, '家に入れて'], [/取り込んだ/g, '家に入れた'], [/(^|[。、])([^。、]+)のは([^。、]+?)の(?:順)?番(?:だ|です)(?=$|[。！])/g, '$1今は$3が$2べきだ'],
      [/(ゴミ|ごみ)を出(さ|し|す|せ)/g, function (m, g, k) { return g + 'を捨て' + { さ: '', し: '', す: 'る', せ: 'られ' }[k]; }], [/(えさ|エサ|餌)を(?:やっ|あげ)/g, function (m) { return '食べ物をあげ'; }],
      [/(電気|明かり|テレビ|エアコン)をつけっ(?:ぱなし|放し)に(?:しないで|するな)(?:ください)?/g, '$1を消すのを忘れないで'], [/をして|を勉強してどのくらい(?:に)?(?:なりますか|なる[？?]?)/g, function (m) { return m === 'をして' ? m : 'を勉強している時間はどのくらい長いですか'; }],
      [/([一二三四五六七八九])つ目の/g, '$1番目の'], [/(大き|小さ|安|高|新し|古|赤|青|白|黒|長|短|いい|良|軽|重|温か|冷た|甘|辛)(い|)の(?=[をがは](?:ください|欲し|ほし|あり|ある|ない|見|買|選|お願い))/g, '$1$2もの'],
      // あいさつと店での言い方
      [/少々お待ち(?:ください|下さい)/g, '少し待ってください'], [/お先に失礼します/g, '先に帰ります'], [/何名様/g, '何人'], [/(?:お)?(?:すすめ|勧め|薦め)は何(?=です)/g, '何を勧めます'], [/何を勧めますですか/g, '何を勧めますか'],
      [/クレジットカード/g, 'カード'], [/声が出ない/g, '話せない'], [/そんな(?:はず|わけ)(?:は|が)ない/g, 'それは本当ではない'], [/そろそろ/g, 'もう'], [/(^|[、。はがも])(?:やっぱり|やはり|なんだか|何だか|なんとなく)、?/g, '$1'],
      [/もう一度お願いします/g, 'もう一度言ってください'], [/一日おきに/g, '二日に一回'], [/([一-鿿ぁ-ん])(?:なくちゃ|なきゃ)(?:いけない|ならない|だめ|駄目)?(?=$|[。、！]|ね|よ)/g, '$1なければならない'],
      [/^([^、はが]+?)(?:より|ほど)([^、はが]+?)(な|い)(?:もの|こと|人|物)は(?:ない|いない)/, function (m, a, b, c) { return a + 'が一番' + b + (c === 'な' ? 'だ' : 'い'); }],
      [/([一-鿿ァ-ヶー]{1,6})か(どうか)?(?=(?:を|は)?(?:聞|尋|知|分か|わか|確か|確認|調べ|教え|覚え))/g, function (m, n, d) { var h = jaMap[n]; return h && h.k === 'N' && !/^(何|誰|幾)$/.test(n) ? n + 'であるか' + (d || '') : m; }],
      [/(学校|授業)[がは](?:お)?休み(?:だ|です)(?=$|[。、がけ])/g, '$1がない'], [/(店|銀行|図書館|病院)[がは](?:お)?休み(?:だ|です)(?=$|[。、がけ])/g, '$1が閉まっている'],
      [/(雪|雨|風|台風|地震|事故|病気|嵐|熱|渋滞|霧|暑さ|寒さ|火事|停電|風邪)のため(?:に)?(?=[、一-鿿ァ-ヶぁ-ん])(?!の)/g, '$1のせいで'],
      [/^([^、は]+)は([^、]+?)ですか、?(?:それとも)?([^、]+?)ですか/, '$1は$2か$3ですか'], [/もう([0-9一二三四五六七八九]+)(杯|個|枚|つ|本)(?:の)?([^、はがを]+?)を(?!.*(?:いかが|どう))/, '$3を$1$2また'], [/をもう([0-9一二三四五六七八九]+)(杯|個|枚|つ|本)(?!.*(?:いかが|どう))/g, 'を$1$2また'], [/(?:遅れ|遅刻し)たことが/g, '遅れてきたことが'],
      [/よろしく(?=伝え|言)/g, '挨拶を'], [/(今日|明日|今週|今月|今年|来週)中に、?/g, '$1、'], [/を楽しみにし(?=てい|てる)/g, 'を幸せに待っ'],
      [/(晴|曇)れ?り?(?:だった|でした)(?=$|[。、がけ])/g, function (m, a) { return a === '晴' ? '晴れた' : '曇った'; }], [/晴れ(?:だ|です)(?=$|[。、がけ])/g, '晴れる'], [/曇り(だ|です)(?=$|[。、がけ])/g, '曇った日$1'], [/晴れの(?=日)/g, '晴れた'], [/曇りの(?=日)/g, '曇った'],
      [/駅前に/g, '駅の前で'], [/駅前(?=[での])/g, '駅の前'], [/に(賛成|反対)(?:だ|です)(?=$|[。、がけ])/g, 'に$1する'], [/に(賛成|反対)(?:だった|でした)/g, 'に$1した'],
      [/(もっと)?([^、はがをにで]+[てで])おけば(?:よ|良)かった(?:のに|な)?/g, function (m, a, v) { var l = lemmaOf(v); return l ? (a || '') + l + 'べきだった' : m; }],
      [/^(.+?)の(?:言う|言った|言っている)(?:通り|とおり)(?:だ|です)/, '$1は正しい'],
      [/^(?:([^、]+?)は、?)?([^、はがを]+?)に((?:[^、]+?)ように)言われた(?=$|。)/, function (m, a, b, c) { if (/^(?:そこ|ここ|あそこ|.*(?:学校|家|駅|部屋|外|中|席|前|後ろ|店|所|場所))$/.test(b)) return m; return b + 'は' + (a ? a + 'に' : '') + c + '言った'; }],
      [/([^、はがを]+)になる夢がある/g, '$1になりたい'], [/この辺(?=[はがの])/g, 'ここ'], [/([うくすつぬむるぐぶ])たびに、?/g, '$1とき、いつも'], [/無事(?=で|だ|に|な)/g, '安全'],
      [/((?:店|スーパー|屋|駅|橋|道|建物|学校|病院|ビル|公園|図書館|ホテル|ご飯|夕食|朝食|昼食|夕飯|朝ご飯|昼ご飯|晩ご飯|ケーキ)が)でき(?=た|て|まし)/g, '$1作られ'], [/(友達|友だち|彼女|彼氏|恋人)ができ(?=た|て|ま|る)/g, '$1を得'],
      [/出て(?:行|い)っ(?=た|て)/g, '去っ'], [/出て(?:行|い)く/g, '去る'], [/出て(?:行|い)き/g, '去り'], [/出て(?:行|い)か/g, '去ら'],
      [/遅刻し(?=た|て|ま|な|よ)/g, '遅れ'], [/遅刻する/g, '遅れる'], [/(女|男)の人/g, '$1性'],
      [/([0-9０-９一二三四五六七八九十百]+)歳まで生き/g, '$1年間生き'], [/([0-9０-９一二三四五六七八九十百]+)階(?!段)/g, '$1番目の床'], [/ノックし(?=た|て)/g, '叩い'], [/ノックする/g, '叩く'], [/ノックしま/g, '叩きま'],
      [/(る|い|た|な)ように見える/g, '$1ようだ'], [/(る|い|た|な)ように見え(?=た|まし)/g, '$1ようだっ'], [/ようだっまし/g, 'ようでし'],
      [/^((?:(?!私|僕|俺|彼|彼女|父|母|兄|弟|姉|妹|君|あなた|さん|は).)+)[はが]苦手(?=だ|です|$|。)/, '$1が嫌い'],
      [/(^|[。、])(私|僕|俺|あなた|君|彼|彼女|彼ら)だったら/g, '$1$2なら'],
      // 起きたら雪が積もっていた → 起きたとき（後ろが過去なら、仮定ではない）
      [/^((?!もし|どう|何|いつ|誰)[^、。]*?[^、。])(た|だ)ら、?((?!.*(?:のに|だろう|でしょう|はず|よかった|良かった|かもしれな))[^。]*(?:た|だった|ました|でした))(?=[。]|$)/, function (m, a, t, z) { return /(?:か|だ)っ$/.test(a) ? m : a + t + 'とき、' + z; }],
      // 食べようとした → 食べることを試した
      [/([一-鿿ぁ-ん])(こ|ご|そ|と|の|ぼ|も|ろ|お|よ)うと(する|した|し)(?=$|[。、がけ]|て|ま|な)/g, function (m, a, v, t) {
        var st = v === 'よ' ? (a === 'し' ? 'する' : a + 'る') : a + { 'こ': 'く', 'ご': 'ぐ', 'そ': 'す', 'と': 'つ', 'の': 'ぬ', 'ぼ': 'ぶ', 'も': 'む', 'ろ': 'る', 'お': 'う' }[v];
        return st + 'ことを試' + (t === 'する' ? 'す' : t === 'した' ? 'した' : 'し');
      }], [/を試しな(?=い|か)/g, 'を試さな'],
      // 帰ろうと思う → 帰るつもりだ
      [/((?!だ)[一-鿿ぁ-ん])(こ|ご|そ|と|の|ぼ|も|ろ|お|よ)うと(?:思|おも|考え)(う|っている|ってる|った|っていた|ている|た|ていた|います|いました|っています|っていました)(?=$|[。、がけ])/g, function (m, a, v, t) {
        var st = v === 'よ' ? (a === 'し' ? 'する' : a + 'る') : a + { 'こ': 'く', 'ご': 'ぐ', 'そ': 'す', 'と': 'つ', 'の': 'ぬ', 'ぼ': 'ぶ', 'も': 'む', 'ろ': 'る', 'お': 'う' }[v];
        return st + 'つもり' + (/^(った|っていた|た|ていた|いました|っていました)$/.test(t) ? 'だった' : 'だ');
      }],
      [/([てで])くれれば(?:よかった|良かった)(?:のに|な)?/g, '$1ほしかった'], [/の時間に(?=来|着|行|始|起|会|帰|集)/g, 'の時間で'],
      [/どうしても(?=.*(?:ない|なかった|ません))/g, ''], [/どうしても/g, '絶対に'], [/人前で/g, '人の前で'], [/([てで])いてくれ(た|る|ました|ます)/g, function (m, a, b) { return a + 'い' + b; }],
      [/(?:では|じゃ)なく(?:て)?、/g, 'ではないが、'], [/食後に/g, '食事の後に'], [/食前に/g, '食事の前に'], [/どうだった(?:の|か)?(?=[。？?]|$)/g, 'どうでしたか'],
      [/([0-9０-９]+|[一二三四五六七八九十百]+)歳になった(?=[。]|$)/g, '今$1歳だ'], [/(電車|バス|船|飛行機|列車)(は|が)([^、。]*?)出(て|た|る)/g, '$1$2$3〔発〕$4'], [/〔発〕て/g, '出発して'], [/〔発〕た/g, '出発した'], [/〔発〕る/g, '出発する'],
      [/そのこと(?=[をがはに])/g, 'それ'],
      [/(と)([一-鿿]{2,}|[ァ-ヶー]{2,}|買い物|けんか|おしゃべり)(?=し(?:た|て|ま|よ|な)|する)/g, function (m, to, n) { var nn = jaMap[n]; return nn && nn.k === 'N' && !jaMap[n + 'する'] ? to + n + 'を' : m; }],
      [/(?:安心|ほっと)(し|する)(?=た|て|ま|な|$|[。、とのこ])/g, function (m, a) { return '安心を感じ' + (a === 'する' ? 'る' : ''); }],
      [/コンビニ(?:エンスストア)?/g, '便利な店'], [/中止になっ(?=た|て)/g, '取り消され'], [/(電気|明かり|ライト|電灯|テレビ|エアコン|暖房|冷房)がついてい(?=る|た|ま)/g, '$1が点けられてい'],
      [/ちょうど(?=.*[ただ]ところ)/g, ''], [/(誰|何|どこ|いつ|どれ|いくら)(?:だろう|でしょう)(?:か|ね)?(?=$|[。？?])/g, '$1ですか'],
      [/([週月年日])に一度/g, '$1に一回'], [/(^|[、。はがを])月に(?=[0-9０-９一二三四五六七八九十数何]+回)/g, '$1毎月'], [/([いただる])(?:わり|割)(?:に|には)、?/g, '$1のに、'], [/なわりに(?:は)?、?/g, 'なのに、'], [/([^、。はがを]*[うくすつぬむるぐぶ])ようにしている/g, 'いつも$1'],
      [/いつ(から|まで)(?=[^、。]*(?:か|の)?[。？?]?$)/g, '〔何時〕$1'], [/この中で(?=一番|最も)/g, 'これの中で'], [/(^|[はがを、])([一-鿿ァ-ヶー]{2,}?)(?:の中)?で((?:一番|最も)(?:背が)?[^、。はがを]*(?:い|な))(?=[一-鿿ァ-ヶ]+(?:は|が|だ|です|を|に))/g, '$1$2の中の$3'], [/(?:この)?([0-9]+|[二三四五六七八九十]+)つの(?=中で(?:一番|最も))/g, '$1つの物の'],
      [/^([^、。はが]+)が([^、。]+?)のは、?([^、。]+?)からだ(?=。|$)/, '$1は$3から、$2'],
      [/([いきしちにひみりぎじび])そうな顔をし(?:ている|てる)/g, '$1そうだ'], [/([いきしちにひみりぎじび])そうな顔をしていた/g, '$1そうだった'], [/今にも/g, ''],
      [/どれでも(?=好き)/g, ''], [/早くしな(?=いと|ければ)/g, '急がな'], [/早くして(?=[。、！!]|$|くだ)/g, '急いで'],
      [/何と(?=言|いい|いう|書|呼)/g, '何を'], [/([^、。])独身(?:だ|です|である)/g, '$1結婚していない'], [/独身の/g, '結婚していない'], [/一人っ子(?:だ|です)/g, '兄弟がいない'],
      [/^(?:私の|僕の|俺の|私が|僕が)?(?:知っている|知る|知ってる)(?:限り|かぎり)(?:では)?、?(.+?)$/, '$1と思う'],
      [/([^、。はがにでを]+と[^、。はがにでを]*[^、。はがにでをうくすつぬむるぐぶ])しか(い?)な(い|かった)/g, function (m, n, i, t) { return n + 'だけが' + (i ? 'い' : 'あ') + (t === 'い' ? 'る' : i ? 'た' : 'った'); }],
      [/言っていない(?=$|[。、がけの])/g, '言わなかった'],
      [/(^|[、。])(子供|大人|先生|私|僕|彼|彼女|君|あなた|素人|初心者|学生|父|母)でも(?=[^、。い])/g, '$1$2も'], [/雨でも(?=[^、。]*(?:行|出|遊|や))/g, '雨が降っても、'],
      // 私は誰も知らない → 誰も は目的語、誰にも言わない、何も食べない人
      [/^((?:[^、]*、)?(?:私|僕|俺|彼|彼女|彼ら|私たち|君|あなた|[ァ-ヶー]+|父|母|兄|弟|姉|妹)は、?)誰も(?=[^はがをに]*(?:ない|なかった|ません)(?:$|[。、]))/, '$1〔誰も〕を'],
      [/誰に(?:対して)?も(?=.*(?:ない|なかった|ません|なく|ないで|な))/g, '〔誰も〕に'], [/誰とも(?=.*(?:ない|なかった|ません))/g, '〔誰も〕と'],
      [/何も(?=[^、。をがは]*(?:ない|なかった)[一-鿿ァ-ヶ])/g, '〔何も〕を'],
      [/日当たり(?:が|の)?(?:良|よ|い)い/g, '明るい'], [/日当たり(?:が|の)?悪い/g, '暗い'],
      [/が落ちてい(?=[るたまな])/g, 'があ〔落〕'], [/あ〔落〕る/g, 'ある'], [/あ〔落〕た/g, 'あった'], [/あ〔落〕ま/g, 'ありま'], [/があ〔落〕な/g, 'がな'],
      [/(?:できるだけ|出来るだけ|なるべく|可能な限り)(早く|速く|多く|静かに|簡単に)/g, '一番$1'],
      [/(何も[^、]*て)いない(?=$|[。、がけのとか])/g, 'まだ$1いない'],
      [/(雨|雪|風|音|声)がや(?=[むんまめみ])/g, '$1が止'],
      [/遅くまで/g, '遅く'], [/思ったほど/g, '思ったより'],
      [/持って(?:行|い)ったほうが/g, '持ったほうが'], [/持って(?:行|い)くべき/g, '持つべき'], [/持って(?:行|い)きなさい/g, '持ちなさい'], [/連れて(?:行|い)ったほうが/g, '連れたほうが'], [/連れて(?:行|い)くべき/g, '連れるべき'],
      // 開けたまま寝る → 開けて寝る、バスに乗り遅れる → 遅れる、背が伸びる → 高くなる、実は → 実際には
      [/([ただ])まま(?:で)?、?(?=[^、。だで])/g, function (m, a) { return (a === 'だ' ? 'で' : 'て') + '、'; }],
      [/背が伸び(?=[たてるなま])/g, '背が高くな'],
      [/背が高くなた/g, '背が高くなった'], [/背が高くなて/g, '背が高くなって'], [/背が高くなま/g, '背が高くなりま'], [/背が高くなな/g, '背が高くならな'],
      [/(^|[、。]|が、?|けど、?)(?:実は|本当は|実際は|実際)、?(?!の)/g, '$1実際には'],
      [/(^|[^急泳脱騒防稼注継繋嗅研剥ぐ])([がはも])なくても(?!い|よ|良|構|かま|大丈夫)、?/g, '$1$2ないのに、'],
      [/^((?!.*[はがも].*のに)[^、]*のに、?.*てくれて、?(?:本当に)?(?:ありがと|感謝))/, '君は$1'],
      [/([るたいうだ])か(?:どうか)?見(?=て|る|た|よう)/g, '$1かどうか確かめ'],
      // 青が好きだ → 青い色が好きだ、白と黒の猫 → 白くて黒い猫、茶色に染める → 茶色く染める
      [new RegExp('(^|[はがのもと、])(' + COLOR_RE + ')([がをは])(?=.*(?:好|嫌|選|似合|い[いる]))', 'g'), function (m, a, c, p) { return a + (COLOR_I[c] ? c + 'い' : c + 'の') + '色' + p; }],
      [/(青|白|黒|赤|黄色|茶色)と(青|白|黒|赤|黄色|茶色)(?=(?:の|では|とでは|だと)?(?:どちら|どっち))/g, '$1い色と$2い色'],
      [/(^|[、はがを])(青|白|黒|赤|黄色|茶色)と(青|白|黒|赤|黄色|茶色)の(?=[一-鿿ァ-ヶ])/g, '$1$2くて$3い'],
      [/(青|白|黒|赤|黄色|茶色)に(?=染め|塗[っりるらろ])/g, '$1く'],
      [/お(?=水(?:[をがはもの、]|$)|皿|箸|肉|花|酒|米)/g, ''],
      [/(朝|昼|晩|夕)(?:ご飯|ごはん|御飯|飯|食)/g, function (m, a) { return { '朝': '朝食', '昼': '昼食', '晩': '夕食', '夕': '夕食' }[a]; }],
      [/(朝食|昼食|夕食)に(?=[^、。]*を?(?:食べ|飲|作|出))/g, '$1のために'],
      [/背が低/g, '背の低'], [/背が高/g, '背の高'],
      [/([一-鿿ァ-ヶー])ばかり(?:を)?(?=[一-鿿しすや])/g, function (m, a, at, all) { return /[0-9０-９一二三四五六七八九十百千年月日時分回人つ個枚本]/.test(a) ? m : a + 'だけを'; }],
      [/終わらせ/g, '終え'], [/の(?:言|い)うことを聞/g, 'を聞'],
      [/([いきしちにびみりぎえけせてねべめれげ])(終わ|始め|続け)(?:っ)?たら/g, function (m, a, b) { return a + b + (b === '終わ' ? 'った時' : 'た時'); }],
      [/(電話番号|番号|名前|住所|時間|道|理由|値段|場所|秘密|真実|意見|気持ち|予定)を教え(?=[てたるまよろな])/g, function (m, a) { return a + '〔告〕'; }],
      [/〔告〕て/g, 'を言って'], [/〔告〕た/g, 'を言った'], [/〔告〕る/g, 'を言う'], [/〔告〕よう/g, 'を言おう'], [/〔告〕ろ/g, 'を言え'], [/〔告〕な/g, 'を言わな'], [/〔告〕/g, 'を言い'],
      [/^(私|僕|俺|君|あなた|彼|彼女|彼ら|私たち)には(?=[^、。]*(?:でき|[えけせてねべめれげ]ない|られ))/, '$1は'],
      [new RegExp('(' + DRINK_JA + ')を([0-9０-９一二三四五六七八九十]+)杯', 'g'), function (m, a, b, at, all) { return (/[朝晩日週昼夜]$/.test(all.slice(0, at)) ? '、' : '') + b + '個のコップの' + a + 'を'; }], [new RegExp('([0-9０-９一二三四五六七八九十]+)杯の(?=' + DRINK_JA + ')', 'g'), '$1個のコップの'],
      // 結婚して十年になる → 十年間結婚している、日本に来て三年になる → 三年前に日本に来た
      [/^((?:[^、]*?[はが])?、?)([^、はが]*?)((?:来|始め|なっ|入っ|卒業し|死ん|亡くなっ|別れ|出|辞め|やめ|着い|生まれ))[てで](?:から)?、?((?:[0-9０-９]+|[一二三四五六七八九十百]+|何)(?:年|か月|ヶ月|週間|日|時間))(?:間)?になり?(る|ます)(か)?$/, function (m, a, b, c, d, e, q) { return a + d + '前に' + b + c + (/[んだ]$/.test(c) ? 'だ' : 'た') + (q || ''); }],
      [/^((?:[^、]*?[はが])?、?)([^、はが]*?[てで])(?:から)?、?((?:[0-9０-９]+|[一二三四五六七八九十百]+|何)(?:年|か月|ヶ月|週間|日|時間))(?:間)?になり?(る|ます)(か)?$/, function (m, a, b, d, e, q) { return a + d + (/間$/.test(d) ? '' : '間') + b + 'い' + (e === 'ます' ? 'ます' : 'る') + (q || ''); }],
      [/(?:服|洋服|着物)を着替え/g, '服を変え'], [/に着替え/g, 'に服を変え'], [/着替え(?=[てたるまよ])/g, '服を変え'],
      // 〜ませんか（主語がなければ誘い）
      [/^([^はが]*[いきしちにびみりぎえけせてねべめれげ見])ませんか$/, function (m, a) { return /(?:あり|い|分かり|わかり|知り|かまい|構い|すみ|くれ|もらえ|ください|いただけ|でき|見え|[でて]い|られ|え|せ|れ)$/.test(a) && !/(?:食べ|見|出かけ|寝)$/.test(a) ? m : a + 'ましょう'; }],
      [/今度(?=の[^、。])/g, '次'], [/(^|[、はがも])(?:今度|次)(?:は|に)?、?(?=[^のは])/g, '$1〔次回〕'],
      [/までに(?=、?[^、。]*[一-鿿ぁ-ん])(?!は?ない)/g, '〔迄〕'],
      [/(て|で)くれて、?(?=(?:とても|本当に)?(?:嬉し|うれし|よかった|良かった|助か))/g, '$1'],
      [/([一-鿿ァ-ヶー々]+)や(?=[一-鿿ァ-ヶー々])/g, function (m, a, at, all) { for (var k = 0; k < a.length; k++) if (isNounJa(a.slice(k))) return a + 'と'; return m; }],
      [/(仕事|学校|会社|授業)(?:が|は)(?:お)?休み(でした|だった|です|だ)?(?=$|[、。])/g, function (m, a, b) { return a + 'を' + ({ 'でした': '休みました', 'だった': '休んだ', 'です': '休みます' }[b] || '休む'); }],
      [/^((?:毎週)?[月火水木金土日]曜日?|週末|夏|冬|春|秋|夏休み|冬休み)は、?(?=.*[一-鿿ぁ-ん](?:を|に|へ|で|が).*(?:る|た|ます|ました|ません|ない|たい|う|く|す|つ|ぬ|ぶ|む|ぐ)$)/, '$1に'],
      [/何か(?=(?:飲み物|食べ物|果物|薬|本|仕事|道具|音楽|理由)[がを])/g, 'いくつかの'],
      [/(家族|みんな|みな|皆|全員|二人|ふたり|三人)で(?=[、一-鿿])(?!(?:す|し|あ))/g, '$1と一緒に'],
      [/最高(?:の|な)(?=[一-鿿ァ-ヶ])/g, '一番いい'], [/最高(?=です|だ|でし|$)/g, '一番いいの'], [/最低(?:の|な)(?=[一-鿿ァ-ヶ])/g, '一番悪い'], [/最新の(?=[一-鿿ァ-ヶ])/g, '一番新しい'],
      [/明後日|あさって/g, '2日後'], [/一昨日|おととい/g, '2日前'], [/一昨年|おととし/g, '2年前'], [/再来週/g, '2週間後'], [/再来年/g, '2年後'], [/引っ越し(?=[をがはのに])/g, '引っ越すこと'],
      [/(^|、|今朝は|昨日は|今日は)([^、はを]*(?:電車|バス|飛行機|列車|便|到着|出発|彼|彼女|私)[がは])遅れた$/, '$1$2遅れました'],
      [/(^|、|今)外は、?(?=.*(?:降|寒|暑|暗|明る|涼し|暖か|静か|騒が|風))/g, '$1外で'],
      [/(^|[、はがも]|また)(?:後|あと)で、?(?=[^、。]*(?:る|う|く|す|つ|ぬ|ぶ|む|ぐ|ます|ください|て|で|ろ|よ)$)/g, '$1もっと遅く'],
      [/(足|手|腕|指|頭|背中|腰|膝|目|顔|首|肩)を(?:怪我|けが|ケガ)し/g, '$1を傷つけ'], [/(足|手|腕|指|頭|背中|腰|膝|目|顔|首|肩)を(?:怪我|けが|ケガ)する/g, '$1を傷つける'],
      [/この(?=(?:近く|辺り|あたり|辺)(?:に|で))/g, 'ここの'], [/(ここ|そこ|駅|家|学校|[一-鿿]{2})の(?:辺り|あたり|辺)(?=[にで])/g, '$1の近く'],
      [/(家|ここ|そこ|部屋|病院|ホテル)にい[るた](?:方|ほう)がいい/g, '$1に滞在するべきだ'], [/([るうくすつぬぶむぐ])(?:方|ほう)がいい(です)?/g, function (m, a, b) { return a + 'べき' + (b ? 'です' : 'だ'); }],
      [/に乗り遅れ(た|ました)/g, function (m, a) { return 'に間に合' + (a === 'た' ? 'わなかった' : 'いませんでした'); }], [/([^、。]|、)(?:遅刻し|遅れ)た(?=。|$)/g, '$1遅れました'], [/に乗り遅れて、/g, 'に間に合わなくて、'], [/に乗り遅れ(る|ます)/g, 'に間に合わない'],
      [/(^|[、は])もう(?=[^、。]*(?:なければ|なくては|なきゃ|時間))/g, '$1今'],
      [/^(明日|明後日|来週|来月|来年|今晩|今夜|今日|週末)は、?([^、]*と(?:思う|思います|思っている|思っています))/, '私は$1に$2'], [/^また(?:後|あと)で(?:ね)?$/, 'また会いましょう'],
      [/((?:[0-9０-９]+|[一二三四五六七八九十]+)(?:分|時間|日|週間|か月|年)|一日)(?:おき|置き|ごと|毎)に/g, function (m, a) { return everyJa(a) || m; }],
      [/を好き(?=(?:だ|です|で|か|な|$))/g, 'を好む'], [/を好む(?:だ|です)(?=$|。)/g, 'を好む'], [/を好むで(?=は|す)/g, 'を好きで'],
      [/([^、。]+)([てで])(?:ごめん(?:なさい|ね)?|すみません(?:でした)?|申し訳(?:ない|ありません|ございません)(?:です|でした)?)$/, function (m, a, b) { return a + (b === 'て' ? 'た' : 'だ') + 'ので、申し訳ないです'; }],
      [/(先生|教師|医者|看護師|歌手|俳優|運転手|弁護士|警官|店員|農家|記者|作家|画家|大工|秘書|通訳|社長)をして(いる|います|いた|いました)(?=$|[。、])/g, function (m, a, b) { return a + { 'いる': 'だ', 'います': 'です', 'いた': 'だった', 'いました': 'でした' }[b]; }],
      [/([いなのるた])(?:所|ところ)(?=[をがにへ])(?!が(?:ある|あり))/g, '$1場所'],
      [/^(?:(?:もう一杯|もっと)、?)?([^、はがを]+)(?:を|は)(?:もう一杯)?(?:いかが|どう)ですか$/, function (m, a) { return new RegExp('^お?(?:' + DRINK_JA + '|ケーキ|お菓子|果物|食べ物|飲み物)$').test(a) ? 'あなたは' + (/もう一杯|もっと/.test(m) ? 'もっと' : '') + a + 'が欲しいですか' : m; }],
      [/([るうくすつぬぶむぐ])のに(?=[^、。]*(?:かか[っるりら]))/g, '$1ために'],
      [/には(?=[^、。]*すぎ[るたてま])/g, 'にとって'],
      [/(が|は|も|に|て)怒(?:った|りました)(?=$|。)/g, '$1〔怒〕'],
      // 濡れた・破れた・太った（変わった）、がっかりした・感動した（過去の気持ち）: 今のことではなく過去（docs/proposals/061）
      [/(^|が|は|も|に|で|て|とても|すっかり|少し|ひどく)(濡れ|ぬれ|破れ|太っ|乾い|酔っ|酔っ払っ|妊娠し|婚約し|破産し|独立し|絶滅し|錆び|さび)(?:て(?:しまっ|い?っ|き))?(?:た|ました)(?:のだ|んだ|のです|んです)?(?:よ|ね|な)?(?=$|。)/g, function (m, a, b) { var k = { ぬれ: '濡', さび: '錆', 酔っ払っ: '酔', 妊娠し: '妊娠', 婚約し: '婚約', 破産し: '破産', 独立し: '独立', 絶滅し: '絶滅' }[b] || b.charAt(0); return a + '〔' + k + '〕'; }],
      [/(^|が|は|も|に|で|て|、|とても|本当に|ひどく|少し|大変|たいへん|すごく|非常に|大いに|かなり)((?:がっかり|落胆|感動|興奮|満足|退屈|緊張|うんざり)し|落ち込ん)(?:た|だ|ました)(?:のだ|んだ|のです|んです)?(よ|ね|な)?(?=$|。)/g, function (m, a, b) { return a + b + (/ん$/.test(b) ? 'でいた' : 'ていた'); }], [/([^、。]+[てで])(疲れ|驚い|びっくりし)(?:た|ました)(?=$|。)/g, '$1$2ていた'],
      [/(怒って|疲れて|酔って|驚いて|困って|慌てて|緊張して|興奮して)、?(?=[^いしは、。][^、。]*[をにで])(?!い)/g, '$1いて、'],
      [/(?:親切に|優しく)してくれ(た|ました)(?=$|。|よ|ね)/g, '親切だった'], [/(?:親切に|優しく)してくれ(?:る|ます)(?=$|。|よ|ね)/g, '親切だ'], [/(^|、)そばに(?=座|立|い[るた])/g, '$1近くに'],
      [/(?:たばこ|タバコ|煙草)も(お?酒)もやらない/g, 'たばこを吸わないし、$1を飲まない'],
      [/([一-鿿])でいる(こと|の)(?=[はがをも])/g, function (m, a, k) { return a === '人' ? m : a + 'である' + k; }], [/とは(思わ|思え|思って(?!い))/g, 'と$1'], [/(^|[はでのがに、])市(?=[でのにはをが])/g, '$1都市'],
      [/いつもより/g, '普通の時間より'], [/会社を(?:首|クビ)になっ(?=た|て|ち)/g, '解雇され'], [/(^|[^も])((?:ギター|電話|勉強|仕事|宿題|料理|掃除|運動|返事|連絡|食事|挨拶|結婚|運転))もし(?=な|ま)/g, '$1$2をし'],
      [/^((?:[^、。はが]+は)?)([^、。はが]+)が([^、。はが]+[うくすつぬぶむぐる])のを手伝/g, '$1$3ために$2を手伝'],
      // 使役 + 授受（docs/proposals/046）: 父は私に車を使わせてくれた → 父は私に車を使わせた
      [/^([^、。はが]+)は([^、。はが]+)より([^、。はが]+)が(多い|多かった)(?=$|です|よ|ね)/, function (m, a, b, c, d) { return a + 'は' + b + 'より多くの' + c + 'を持ってい' + (d === '多い' ? 'る' : 'た'); }],
      [/^([^、。はが]+)[はが]([^。はが]+[るうくすつぬぶむぐ])ように(言|頼|命じ)(われ|まれ|られ)(た|ました)$/, function (m, a, b, v, w) { return '誰かは' + a + 'に' + b + 'ように' + { 言: '言った', 頼: '頼んだ', 命じ: '命じた' }[v]; }],
      [/(^|[はがに、])後で(?=[一-鿿])/g, '$1もっと遅く'], [/夕日/g, '夕焼け'], [/([うくすつぬぶむぐる])のに慣れ/g, '$1ことに慣れ'],
      [/車に(?:はね|轢か|ひか)(?=られ|れ)/g, '車に打た'], [/打たられ/g, '打たれ'], [/ほめ(?=る|た|て|ら|な|ま)/g, '褒め'],
      // 雨に降られた → 雨が降った、祖父母 → 祖父と祖母、修理中だ → 修理されている、会議中だ → 会議をしている
      [/(雨|雪)に降られ/g, '$1が降ら〔被〕'], [/降ら〔被〕(た|て|ました|まして)/g, function (m, a) { return { 'た': '降った', 'て': '降って', 'ました': '降りました', 'まして': '降って' }[a]; }],
      // 夏は終わった・クリスマスは楽しい: 時の語が主語
      [/(夏休み|冬休み|春休み|夏|冬|春|秋|朝|昼|夜|週末|クリスマス|誕生日|休日|休み)(?:は|って)(?=(?:もう|すぐに?|とても|いつも|とうとう)?、?(?:終わ|始ま|楽し|長|短|来る|来た|来ま|過ぎ|近))/g, '$1が'],
      [/([っいしきえけせてねべめれ見来寝出])たらしい(?=です|よ|ね|$|。)/g, '$1たようだ'], [/んだらしい(?=です|よ|ね|$|。)/g, 'んだようだ'], [/ようだです/g, 'ようです'],
      [/([うくすつぬぶむぐるただ])し、/g, function (m, a, at, all) { return /[はがをにで、]$/.test(all.slice(0, at)) ? m : a + '、そして'; }],
      [/(^|[^一-鿿])([一-鿿][ぁ-ん]{0,2})し、/g, function (m, z, a) { return own(jaMap, a + 'す') && jaMap[a + 'す'].k === 'V' ? z + a + 'して、' : m; }],
      [/(^|[、はが])思った(?:の)?より(?:も)?、?/g, '$1〔思〕より'],
      [/([うくすつぬぶむぐる])時間(?=[がは](?:あまり|全然|もう)?(?:な[いか]|あ[るりっ]|欲し|ほし|足り))/g, '$1ための時間'], [/ための時間が(ない|ある|ありません|あります|なかった|あった|ほしい|欲しい)/g, function (m, a) { return 'ために時間が' + a; }], [/ための時間/g, 'ために時間'],
      [/^何か手伝(?:える|う)ことは?(?:ありますか|ある|ありませんか)$/, '手伝いましょうか'],
      [/(は)?よく(?!分か|わか|知|見え|聞こえ|でき|出来|似)(?=[^、。はがをよ]{1,8}[でへに](?!き))/g, function (m, a) { return a ? 'は、しばしば' : 'しばしば'; }],
      [/一言も(?:話さ|言わ|しゃべら|喋ら)/g, '何も言わ'], [/に怒られ/g, 'に叱られ'],
      [/元気が(ない|なかった|ありません|なさそう)/g, function (m, a) { return { 'ない': '元気ではない', 'なかった': '元気ではなかった', 'ありません': '元気ではありません', 'なさそう': '元気ではないよう' }[a]; }],
      [/忘れ物をし(?=た|な|て|ま)/g, '物を忘れ'], [/忘れ物をする/g, '物を忘れる'],
      [/([0-9０-９〇一二三四五六七八九十百])キロ(?!メートル|グラム)/g, function (m, a, at, all) { return a + (/体重|重さ|太|痩|やせ|米|肉|荷物/.test(all) ? 'キログラム' : 'キロメートル'); }],
      [/知り合(?=[っうわ])/g, '会'],
     
      [/([てで])いたことがあ(?=る|り)/g, function (m, a) { return (a === 'て' ? 'た' : 'だ') + 'ことがあ'; }],
      [/(ご飯|ごはん)(?=の(?:前|後|あと|時|とき)|中)/g, '食事'],
      // 日本の食べ物の中で何が一番好きですか → 何が日本の食べ物の中で一番…
      [/祖父母/g, '祖父と祖母'], [/(^|[、のはがをと])(自由|困難|貧乏|無駄)(?=[はがを](?!な[いか]))/g, '$1〔$2〕'],
      [/([一-鿿ァ-ヶ])の(無駄)(?=だ|です|$)/g, '$1の〔$2〕'],
      [/あった(?=(?:ほう|方)が)/g, 'ある'],
      // もう遅い（時刻）→ late
      [/もう(?:こんなに)?遅い(?=から|ので|です|よ|ね|し|$)/g, 'もう〔晩〕'],
      // 毎朝六時に → 毎朝、六時に
      [/(毎朝|毎晩|毎日|毎週|今朝|今晩|今夜|昨夜|朝|夜|夕方|昼|昨日|明日|今日)の?(?=[一二三四五六七八九十]+時)/g, function (m, a) { return a + '〔・〕'; }], [/〔・〕([一二三四五六七八九十]+)時/g, function (m, a) { return kansujiValue(a) + '時'; }],
      [/^うちの(?=[一-鿿ァ-ヶ])/, '私たちの'],
      [/を?何と読/g, 'どう読'], [/(餌|えさ|エサ|水)をや(った|って|り|る(?![気]))/g, function (m, a, b) { return a + 'をあげ' + { 'った': 'た', 'って': 'て', 'り': '', 'る': 'る' }[b]; }],
      [/の鍵を(?:閉め|かけ|掛け)忘れ/g, 'を施錠するのを忘れ'],
      [/の鍵を(?:閉め|かけ|掛け)(る|た|て|な|ま|よ)/g, function (m, a) { return 'を施錠' + (a === 'る' ? 'する' : 'し' + a); }],
      // 会議に間に合わなかった → 遅れた
      [/に間に合わな(い|かった|くて)/g, function (m, a, at, all) { if (/(?:電車|バス|列車|飛行機|汽車|便|終電|終バス)$/.test(all.slice(0, at))) return m; return 'に〔遅〕' + { 'い': 'れる', 'かった': 'れた', 'くて': 'れて' }[a]; }], [/に間に合いません(でした)?/g, function (m, a, at, all) { return /(?:電車|バス|列車|飛行機|汽車|便|終電|終バス)$/.test(all.slice(0, at)) ? m : 'に遅れ' + (a ? 'ました' : 'ます'); }], [/〔遅〕/g, '遅'],
      // 私の言うこと → 私が言うこと
      [/(私|僕|俺|彼|彼女|君|あなた|父|母|先生|トム)の([一-鿿]{1,2}[ぁ-ん]{0,2}[たるうくすつむぶぐぬ])(?=こと|もの|[一-鿿ァ-ヶ])/g, function (m, a, b) { return jaMap[b] && jaMap[b].k === 'V' ? a + 'が' + b : m; }],
      [/^(.+?)(?:が|は|も)(修理|工事|建設|製作|制作|改装|検査|翻訳|印刷)中(だった|でした|だ|です)?$/, function (m, a, b, c) { return '誰かが' + a + 'を' + b + 'してい' + (/た$/.test(c || '') ? 'た' : 'る'); }],
      [/(会議|食事|仕事|授業|試験|勉強|電話|運転|料理|掃除|旅行|入院|練習|考え事|休憩|散歩|作業|工事)中(だった|でした)$/, function (m, a) { return (/^(授業|会議|試験|考え事|仕事|電話)$/.test(a) ? a + 'を' : a) + 'していた'; }],
      [/(会議|食事|仕事|授業|試験|勉強|電話|運転|料理|掃除|旅行|入院|練習|考え事|休憩|散歩|作業|工事)中(?:だ|です)?$/, function (m, a) { return (/^(授業|会議|試験|考え事|仕事|電話)$/.test(a) ? a + 'を' : a) + 'している'; }],
      // お金がなくて → お金がないので
      [/(が|も)なくて(?!は|も|い)、?/g, '$1ないので、'],
      // 何もない → 無 がある（noka alo）
      [/(?:に|の中)(?:に)?は?何も(な)(い|かった|いです|かったです|りません)(?=$|。)/g, function (m, a, b) { return (m.indexOf('の中') === 0 ? 'の中に' : 'に') + '〔無〕が' + (/かった/.test(b) ? 'あった' : 'ある'); }],
      [/に(?:は)?何もあり(ません|ませんでした)(?=$|。)/g, function (m, a) { return 'に〔無〕が' + (a === 'ません' ? 'ある' : 'あった'); }],
      // 〜で一番速いのは誰ですか → 〜で誰が一番速いですか、一番足が速い → 一番速く走る
      [/足が速い/g, '速く走る'], [/足の速い/g, '速く走る'], [/足が遅い/g, 'ゆっくり走る'],
      [/^(.+で)?、?((?:一番|最も)[^、。のはがを]+(?:い|な|る|う|く|す|つ|ぬ|ぶ|む))の?は、?([^、。はがを]+?)(だ|です|ですか|だった|でした)?(か)?$/, function (m, a, b, c, d, e) {
        if (!/のは/.test(m) || /^(?:いつ|どこ|なぜ|何故)/.test(c)) return m;
        if (/な$/.test(b)) b = b.slice(0, -1) + (/か/.test(d || e || '') ? 'です' : 'だ');
        return c + 'が' + (a || '') + b + (/か$/.test(m) ? 'か' : '');
      }],
      [/([ァ-ヶー一-鿿]*[ァ-ヶー一-丬丮-鿿])で(?=(?:一番|最も)[^、。はがを]{1,8}[いなの][一-鿿ァ-ヶ])/g, '$1の中で'],
      // 駅まで歩いて十分です → 10分
      [/(歩いて|車で|電車で|バスで|自転車で|徒歩で|まで|から|飛行機で)(?:約)?([一二三四五六七八九]?十[一二三四五六七八九]?|[一二三四五六七八九])分(?=です|だ|かか|ほど|くらい|ぐらい|$)/g, '$1〔$2分〕'],
      [/〔([一二三四五六七八九十]+)分〕/g, function (m, a) { var K = ' 一二三四五六七八九', p = a.split('十'); return (p.length > 1 ? (p[0] ? K.indexOf(p[0]) : 1) * 10 + (p[1] ? K.indexOf(p[1]) : 0) : K.indexOf(a)) + '分'; }],
      [/道に迷(?=[っいうわ])/g, '道を〔迷〕'], [/〔迷〕(った|って|っている|っていた|っています|う|いました|います|わない|わなかった|いません)/g, function (m, a) { return { 'った': '失った', 'って': '失って', 'っている': '失った', 'っていた': '失っていた', 'っています': '失った', 'う': '失う', 'いました': '失いました', 'います': '失います', 'わない': '失わない', 'わなかった': '失わなかった', 'いません': '失いません' }[a]; }],
      [/^お?会計(?:を)?(?:お願い(?:します|できますか|いたします)|してください)$/, '請求書をください'], [/^お?勘定(?:を)?お願いします$/, '請求書をください'],
      [/([0-9０-９]+|[二三四五六七八九十]+)人(兄弟|姉妹|きょうだい)の末っ子/g, '$1人の兄弟の中で一番若い'], [/末っ子(?=$|だ|です|で)/g, '一番若い子供'],
      [/([0-9０-９]+|[二三四五六七八九十]+)人(兄弟|姉妹|きょうだい)の(?:長男|長女|一番上)/g, '$1人の兄弟の中で一番年上'],
      [/^(.+か)(?:は|を)?(誰も)(知らない|知りません|知らなかった|分からない|分かりません|わからない)$/, '$2$1$3'],
      [/何か(?=(?:質問|問題|予定|意見|考え|用|いい|良い)[がは])/g, 'いくつかの'],
      [/お(?:腹|なか)(?:が|は)(?:もう)?(?:いっぱい|一杯)(?=$|だ|です|で|に)/g, '満員'],
      [/もう(?:少し|ちょっと)(?=(?:だけ)?(?:待|休|寝|考え))/g, '少しもっと'],
      [/電気(を|が|は)(?=つけ|点け|つい|消)/g, '明かり$1'],
      // 音楽が好きな人 → 音楽を好む人、私が好きな歌 → 私が好む歌
      [/(私|僕|俺|君|あなた|彼女|彼|私たち|みんな|子供|母|父|トム|メアリー)が(好き|嫌い)な(?=[一-鿿ァ-ヶ])/g, function (m, a, b) { return a + 'が' + (b === '好き' ? '好む' : '嫌う'); }],
      [/([一-鿿ァ-ヶー]+)が(好き|嫌い)な(?=[一-鿿ァ-ヶ])/g, function (m, a, b) { return a + 'を' + (b === '好き' ? '好む' : '嫌う'); }],
      [/嫌いなの/g, '嫌いです'], [/好きなの(?=か?$)/g, '好きです'], [/汚れた(?=[一-鿿])/g, '汚い'], [/を取り出(?=[すしさせそ])/g, 'を〔出〕'], [/〔出〕す/g, '取る'], [/〔出〕し(?=[たてち])/g, '取っ'], [/〔出〕し/g, '取り'], [/〔出〕([させ])/g, function (m, a) { return a === 'さ' ? '取ら' : '取れ'; }], [/〔出〕そ/g, '取ろ'],
      [/もう(?:少し|ちょっと)(?=[^、。]*(?:く|に|と|り)[^、。]*[一-鿿])(?!で|の|だけ|も)/g, '少しもっと'],
      [/一日中/g, '〔終日〕'], [/(た|だ)(後|あと)、/g, '$1$2に、'], [/真っ直ぐ|真っすぐ/g, 'まっすぐ'], [/まっすぐ(?=[一-鿿])/g, 'まっすぐに'],
      // 十分かかる → 10分間かかる、どのくらいかかりますか → どのくらいの時間がかかりますか
      [/(^|[はがにでて、])十分(?=(?:も|は|ほど|くらい|ぐらい)?(?:かか|遅れ|前|後))/g, '$110分'],
      [/どの(?:くらい|ぐらい)(?:の時間)?(?:が)?(?=かか[りる])/g, '〔長時〕を'],
      [/まで(?:行くのに)?、?(?=(?:〔長時〕を|(?:[0-9０-９]+|[一二三四五六七八九十]+|何)(?:分|時間|日)(?:間)?(?:くらい|ぐらい|ほど)?)かか[りる])/g, 'に行くために'],
      [/〔長時〕をかか(?:ります|る)(?=$|か|の)/g, '〔長時〕を取る'], [/(分|時間|日)(?:間)?(くらい|ぐらい|ほど)?かか(?:ります|る)(?=$|か$)/g, function (m, a) { return a + (a === '時間' ? '' : '間') + 'かかる'; }],
      // リンゴ、バナナ、オレンジを → と でつなぐ（3つ以上並ぶとき）
      [/([一-鿿ァ-ヶー々ぁ-ん]{1,8}?、(?:[一-鿿ァ-ヶー々ぁ-ん]{1,8}?、)+)(?:そして)?([一-鿿ァ-ヶー々]+)(?=[をがはにでも])/g, function (m, a, b) {
        var ws = a.split('、').filter(Boolean), head = '', i0 = ws[0].replace(/^.*[はがにで](?=[一-鿿ァ-ヶー])/, function (x) { head = x; return ''; });
        ws[0] = i0;
        return ws.every(isNounJa) && isNounJa(b) ? head + ws.concat([b]).join('と') : m;
      }]
    ];
    var JA_REWRITE33 = [
      [/^(?:(.*[はで])、?)?([^、はがをと]+?)と([^、はがをと]+?)(?:と|とでは|では|の|の中で|のうち|だと|、)、?(?:どちら|どっち|どちらの方|どっちの方)(?:の方|のほう)?(?=[がを])/, function (m, pre, a, b) { return (pre || '') + '〔択〕' + a + '〔と〕' + b + '〔終〕'; }],
      [/([一二三四五六七八九十0-9月火水木金土日]+(?:曜日?|日|月|年)|朝|夜|昼|夏|冬|春|秋)以外は、?(?=.)/, '$1を除いて'],
      [/^([^、はがを]+)以外(?:は|の)?、?(?:みんな|みな|皆|全員)(?:が|は)?(?=.)/, '$1以外のみんなが'],
      [/^((?:[^、はが]*の)?[^、はがのをに]+(?:さん|くん|君)?)以外(?=[はがにもを])/, function (m, a) { var h = jaMap[a.replace(/(?:さん|くん|君)$/, '')]; var hum = /(?:さん|くん|君)$/.test(a) || !h && nameAt(a, 0) && nameAt(a, 0).len === a.length || h && (h.k === 'PRON' || h.k === 'N' && isAnimate([item(h.e.w)])); return a + '以外の' + (hum ? '全ての人' : '全てのもの'); }],
      [/([るたいうくすつぬぶむぐ])(?:代わりに|かわりに|代りに)/g, '$1ことの代わりに'], [/の(?:かわりに|代りに)/g, 'の代わりに'], [/と(?=(?:何|なん)?の?関係(?:が|は))/g, 'との'], [/^(大丈夫)、(?=.)/, '$1だから、'], [/静かにしろ|静かにせよ/g, '静かにしなさい'], [/([右左])(?=[にへを](?!あ[るり])|から)/g, '$1の側'], [/混んで(?=[るいま])/g, '混雑して'], [/混んで(?=[^るいま])/g, '混雑して'], [/に(?:そって|沿って)/g, 'に沿って'],
      [/昨夜|昨晩|ゆうべ/g, '昨日の夜'], [/全然(?=.*(?:ない|なかった|ません))/g, 'まったく'], [/海外(?:へ|に)(?=行|旅|出|留|送|住)/g, '海外へ'],
      [/(食事|朝食|昼食|夕食|会議|授業|試験|仕事|旅行|戦争|結婚|出発|冬|夏|春|秋|朝|昼|夜|[0-9一二三四五六七八九十][時日月年])の前に/g, '$1〔前時〕'], [/の前に(?=.{0,12}(?:あ[るりっ]|い[るたま]|立|止|座|置|並|集|待|住|見え))/g, 'の前で'], [/〔前時〕/g, 'の前に'],
      [/^黙(?:って(?:ください|くれ|ろ|ろよ)?|りなさい|れ)$/, function (m) { return /くださ/.test(m) ? '静かにしてください' : '静かにしなさい'; }], [/黙っていた/g, '静かだった'], [/黙っている/g, '静かだ'], [/黙った/g, '静かになった'], [/黙る/g, '静かになる'],
      [/^(.+?)(?:を|、)?(?:([0-9一二三四五六七八九十]+(?:つ|個|杯|枚|本|冊|人前))(?:、)?)?ください$/, function (m, a, n) { var hon = /[おご]([^はがをにの]+)$/.exec(m.replace(/(?:下さい|ください)$/, '')); return /[てでとおご]$/.test(a) || hon && !(jaMap[hon[1]] && jaMap[hon[1]].k === 'N' && !jaMap[hon[1]].e.gerundV) ? m : a + (n ? 'を' + n : 'を') + '私に渡してください'; }],
      [/(雨|雪|雹|みぞれ)(が|は|も)降り(?=始|はじ|続|つづ|出|そう)/g, '$1$2落ち'], [/(雨|雪|風)(が|は)(?:止んだ|やんだ|止みました|やみました)/g, '$1$2止まった'],
      // 食べすぎて眠れない → 食べすぎたので眠れない
      [/([ぁ-ん一-鿿])(?:すぎ|過ぎ)て、?(?=.)(?!い(?:る|ます|た|ました|て)(?:よ|ね|から|ので)?$)/g, function (m, a) { return a + 'すぎるので、'; }], [/([^、はがを]*)(疲れ|つかれ)(?:すぎ|過ぎ)(る|た|て)/g, function (m, a, v, e) { return a + 'あまりに疲れ' + (e === 'る' ? 'ている' : 'た'); }],
      [/嘘を?つくな(よ|！|。|$)/, '嘘を言うな$1'], [/嘘をつかないで/g, '嘘を言わないで'],
      // 会えて嬉しい → 会ったので嬉しい
      [/^(.*?)(?:お会い|お目にかか)(?:でき|れ)て(?=、?(?:とても|本当に)?(?:嬉し|うれし|光栄|よかった))/, '$1会って'], [/^(.*?)([ぁ-ん一-鿿]+[てで])、?((?:とても|本当に|すごく)?(?:嬉し|うれし|悲し|幸せ|残念|光栄))/, function (m, pre, v, adj) {
        for (var k = 0; k < v.length - 1; k++) { var w = v.slice(k).replace(/て$/, 'た').replace(/で$/, 'だ'), h = jaMap[w] && jaMap[w].k === 'V' ? w : null; if (h) return pre + v.slice(0, k) + h.replace(/えた$/, function (x) { return own(jaMap, h.replace(/えた$/, 'った')) && jaMap[h.replace(/えた$/, 'った')].e === jaMap[h].e ? 'った' : x; }) + 'ので、' + adj; }
        return m; }],
      // 食べれば食べるほど太る → もっと食べれば、もっと太る
      [/([一-鿿ァ-ヶー]+)すればするほど、?/g, 'もっと$1すれば、もっと'], [/([一-鿿]+)([ぁ-ん]*?)ば、?\1([ぁ-ん]+)ほど、?/g, 'もっと$1$2ば、もっと'],
      [/の(?:隣|となり|横)(に|で)(?!話|聞)/g, 'のそば$1'], [/([0-9]+時(?:[0-9]+分|半)?)(?:ごろ|頃|くらい|ぐらい)/g, '〔約〕$1'],
      [/若いうちに/g, '若い時に'], [/ないうちに/g, 'ない前に'], [/([るい])うちに/g, '$1間に']
    ];
    function causBen(b) {
      if (/(?:終わら|喜ば|知ら|合わ|済ま|見|任|乗|載|着|寄|伏|浴び|間に合わ|似合わ)せて(?:くれ|くださ|下さ|もら|いただ|あげ)/.test(b)) return b;
      var m = /^((?:[^、。はが]+[はが]、?)?)(.*?[わかがさたなばまら]せ)て(くれる|くれます|くれた|くれました|くれない|くれません|くれなかった|もらった|もらいました|いただいた|いただきました|もらえますか|もらえる|もらえない|いただけますか|くれますか|くれませんか|もらえませんか|いただけませんか|くれ|ください|あげる|あげた|あげます|あげました)(よ|ね|か)?$/.exec(b);
      if (!m) return b;
      for (var vk = Math.max(0, m[2].length - 6); vk < m[2].length - 1; vk++) { var vt = jaMap[m[2].slice(vk) + 'る']; if (vt && /^[一-鿿]/.test(m[2].slice(vk)) && vt.k === 'V' && vt.e && !(vt.tags && vt.tags.caus)) return b; }   // 終わらせる・知らせる は1つの動詞
      var who = m[1].replace(/[はが]、?$/, ''), rest = m[2], end = m[3], ni = /^(.*?)([^、。にをはが]{1,8})(に|から)(?=[^に]*$|[^に]*を)/.exec(rest), T = { る: 'る', た: 'た', ない: 'ない', なかった: 'なかった' };
      var person = null, before = '';
      var pm = /^(.*?)(私|僕|俺|彼女|彼|君|あなた|父|母|兄|弟|姉|妹|先生|友達|子供|子供たち|息子|娘|部下|社長|上司|トム|両親|[^にをはが、]{1,4}さん)(に|から)(.*)$/.exec(rest);
      if (pm) { person = pm[2]; before = pm[1]; }
      if (!pm && /(?:私|僕|俺|彼|彼女|妹|弟|兄|姉|父|母|子供|息子|娘|犬|猫|友達|みんな)(?:たち|達|ら)?を/.test(rest)) pm = [];   // 私たちを行かせてください
      if (/ますか|ませんか|^くれ$|^ください$/.test(end) || m[4] === 'か') return who ? b : (pm ? '' : '私に') + rest + 'てください';
      var tns = /なかった$/.test(end) ? 'なかった' : /(ない|ません)$/.test(end) ? 'ない' : /た$/.test(end) ? 'た' : 'る';
      if (/^もら|^いただ/.test(end)) return pm && person ? person + 'は' + before + (who || '私') + 'に' + pm[4] + tns : who ? b : '誰かは私に' + rest + tns;
      if (/^くれ/.test(end)) return (m[1] || '') + (pm ? '' : '私に') + rest + tns;
      return (m[1] || '') + rest + tns;
    }
    function normalizeSpeech(x) {
      var tail = (/[。！？!?]*$/.exec(x) || [''])[0];
      var b = x.slice(0, x.length - tail.length).replace(/[〜～…っー]+$/, function (m, at) { return /[ァ-ヶ]$/.test(x.slice(0, at)) ? m : ''; });
      b = b.replace(/下さ(?=い|り|る)/g, 'くださ').replace(/出来(?=る|な|た|ま|て|ず)/g, 'でき').replace(/無(?=い|か|く|さ)/g, 'な').replace(/(て|で)欲し/g, '$1ほし').replace(/事(?=が|は|に|を|も|の|で|だ)/g, function (m, at, all) { return /[るいたなうくすつむぶぬ]$/.test(all.slice(0, at)) ? 'こと' : m; });
      b = b.replace(/だれ(?!る|た|て)/g, '誰').replace(/(何|誰|どこ|どれ|いつ|いくら)でしょう(?:か)?$/, '$1ですか');
      // どうして泣いているの。: 疑問詞があって「の」で終わる文は、質問
      if (/^。?$/.test(tail) && /(?:^|[はがもに、])(?:どうして|なぜ|何故|なんで|何|誰|どこ|いつ|どう)[^、]*[たるいうくすつむぶぬぐ]の$/.test(b)) tail = '？';
      b = rewriteTalk(b, /[？?]/.test(tail) || question);
      b = b.replace(/「([^「」]*?)。?」/g, '$1');   // 彼は「行かない」と言った（docs/proposals/037）
      JA_REWRITE62.forEach(function (r) { b = b.replace(r[0], r[1]); });
      JA_REWRITE61.forEach(function (r) { b = b.replace(r[0], r[1]); });
      JA_REWRITE60.forEach(function (r) { b = b.replace(r[0], r[1]); });
      JA_REWRITE58.forEach(function (r) { b = b.replace(r[0], r[1]); });
      JA_REWRITE49.forEach(function (r) { b = b.replace(r[0], r[1]); });
      JA_REWRITE48.forEach(function (r) { b = b.replace(r[0], r[1]); });
      JA_REWRITE47.forEach(function (r) { b = b.replace(r[0], r[1]); });
      JA_REWRITE34.concat(BOUND_RW, JA_REWRITE33).forEach(function (r) { b = b.replace(r[0], r[1]); });
      b = rewriteBetter(rewriteWhTemo(rewriteTari(rewriteTari2(rewriteNakunaru(b)))));
      JA_REWRITE.forEach(function (r) { b = b.replace(r[0], r[1]); });
      // 幸せって何 → 幸せは何（言う・思う の前と、動詞の て形はそのまま）
      b = b.replace(/([一-鿿ぁ-んァ-ヶー])(?:って)(?=[、何誰ど]|いい[一-鿿ァ-ヶ]|いつ|いくら|なん|なに|本当|全|[一-鿿]+[がはをに])(?![い][うっわ])/g, function (m, a, at, all) {
        var pre = all.slice(0, at + 1);
        for (var k = 1; k <= 3 && k <= pre.length; k++) { var h = jaMap[pre.slice(-k) + 'って']; if (h && (h.k === 'V' || h.k === 'SUBC')) return m; }
        return /[るうくすつむぶぬぐただいしもてで]$/.test(a) || /^って(?:言|思|聞|頼|書|叫|答|尋|教)/.test(all.slice(at + 1)) ? m : a + 'は';
      });
      // 〜てる → 〜ている、〜ちゃった → 〜た、〜って言う → 〜と言う
      b = b.replace(/([っいしきえけせてねべめれぎじちびみり見来着寝出似]て|んで)(?=(?:る|た|ない|ます|ました|ません|なかった)(?!ら|め|り)(?:$|[^一-鿿ァ-ヶ]|時|人|の|[一-鿿ァ-ヶ]))/g, function (m, g1, at, all) {
        var r = all.slice(at + m.length);
        for (var k = 1; k <= 3 && at - k >= -1; k++) if (jaMap[all.slice(Math.max(0, at - k), at) + m + 'る']) return m;   // 育てる・捨てる
        if (/^る[一-鿿ァ-ヶ]/.test(r) && !/(?:って|んで|いて|して)$/.test(m)) return m;
        return /^た(?=[んのよねがらかでだっ]|$|時)|^(る|ない|ます|ました|ません|なかった)/.test(r) ? m + 'い' : m;
      });
      b = b.replace(/ちゃったら/g, 'たら').replace(/じゃったら/g, 'だら');
      b = b.replace(/ちゃった|ちゃいました/g, 'てしまった').replace(/じゃった|じゃいました/g, 'でしまった').replace(/([っいしきえけせべめれ見来])ちゃう/g, '$1てしまう').replace(/([んい])じゃう/g, '$1でしまう');
      b = b.replace(/(なくて|[^く]て|で)(?=(?:いい|よい|良い)(?:です)?(?:か|よ|ね|わ|の|$))/g, '$1も').replace(/ても大丈夫(?:だ|です)?/g, 'てもいい');
      b = b.replace(/って(?=言|いう|いっ|いい|思|おも|聞|き[いく])/g, function (m, at, all) { return /[一-鿿]$/.test(all.slice(0, at)) && !/[だたるいうくすむ]$/.test(all.slice(0, at)) ? m : 'と'; });
      b = b.replace(/([ァ-ヶー]|こと|もの|の|さん)って(?=[^いくきたもはかる])/g, '$1は');
      b = b.replace(/てはだめ(?:だ|です)?$|てはダメ(?:だ|です)?$|ちゃだめ(?:だ|です)?$|ちゃダメ(?:だ|です)?$|ちゃいけない$/, 'てはいけない').replace(/じゃ(?:だめ|ダメ)(?:だ|です)?$/, 'ではいけない');
      // 〜し（並べる言い方）→ そして
      b = b.replace(/([いただる]|です|ます)し、/g, '$1、そして').replace(/(かった|です|ます|ない|った)し(?=[一-鿿ァ-ヶ])/g, '$1、そして');
      b = b.replace(/([ただ])ら(?:いい|良い)(?:です)?(?:な|なあ|ね|のに|けど|のにな|のになあ)$/, '$1〔願〕望む');
      b = b.replace(/([一-鿿ァ-ヶー々か])な(のに|ので|のだから)(?=.)/g, '$1である$2');   // 雨なのに・静かなので
      // 文の終わりの 〜のに（残念な気持ち）は訳さない（docs/proposals/030 Q1）
      b = b.replace(/([たいるうくすつむぶぬぐ])のに(?:な|なあ|ね)?$/, '$1').replace(/([^ぁ-ん])なのに(?:な|なあ|ね)?$/, '$1だ');
      // 運転ができる → 運転できる、廃止すべき → 廃止するべき（docs/proposals/032）
      b = b.replace(/([一-鿿々ァ-ヶー]{2,})(?:が|は)でき(?=る|な|た|ま|て|れ)/g, function (m, k) {
        for (var a = 0; k.length - a >= 2; a++) if (jaMap[k.slice(a) + 'する']) return k + 'でき';
        return m;
      }).replace(/([一-鿿々ァ-ヶー])すべき/g, function (m, a) { return own(jaMap, a + 'す') && jaMap[a + 'す'].k === 'V' ? m : a + 'するべき'; });
      // 〜べきか → 〜べきであるか、泳ぎ方を知っている → どう泳ぐか知っている（docs/proposals/031）
      b = b.replace(/べき(?:なの|だろう|でしょう)?か(?=[^らも])/g, 'べきであるか').replace(/のか(?=(?:どうか)?(?:を|は)?(?:知|分|わか|覚|忘|聞|尋|教))/g, 'か');
      b = b.replace(/(?:([^、はがをにで]+)の)?([一-鿿]+)([いきしちにびみりぎえけせてねべめれげ]?)方(?:を|が|は)(?=知|教|分か|わか|忘|覚|習|学|説明)/g, function (m, obj, k, st, at, all) {
        var v = howVerb(k, st);
        return v ? (obj ? obj + 'を' : '') + 'どう' + v + '〔方〕か' : m;
      });
      // 文末
      var question = /[？?]/.test(tail), before;
      do {
        before = b;
        if (/(?:よう|ましょう|こう|そう|とう|のう|ぼう|もう|ろう|ごう|おう)よ$/.test(b)) b = b.slice(0, -1);
        else if (/ください(?:よ|ね)+$/.test(b)) b = b.replace(/(?:よ|ね)+$/, '');
        else if (/(?:なさい|しろ|[えけせてねべめれげ])よ$/.test(b) && jaMap[b.slice(0, -1).slice(-2)]) b = b.slice(0, -1);
        else { var fm = FINAL_RE.exec(b); if (fm && fm.index + fm[0].length === b.length && !endsWithWord(b, fm[0].length - fm[1].length)) b = b.slice(0, fm.index + fm[1].length); }
        if (/(?:だ|た|い|です|ます|[くに]なる)な$/.test(b)) b = b.slice(0, -1);
      } while (b !== before);
      // 20冊もの本 → 20冊の本、よくあったものだ → よくあった（「は」と「もの」の間に「が」があれば、物を指す もの）
      b = b.replace(/([0-9０-９一二三四五六七八九十百千万][^ぁ-ん、。]{0,2})もの(?=[^だで、。])/g, '$1の').replace(/([たるいくうすつぶむぬぐ])もの(だ|です|だった|でした)?$/, function (m, a, c, at, all) { return /[はも][^はも]*が[^はも]*$/.test(all.slice(0, at)) || !/は/.test(all.slice(0, at)) ? m : a; });
      b = b.replace(/つもり(?:よ|さ|なの|なん|か)?$/, /[？?]/.test(tail) ? 'つもりですか' : 'つもりだ').replace(/つもりなのか$/, 'つもりですか');
      // 〜といいな・〜といいけど → 〜と望む
      b = b.replace(/([るいうくすつむぶぬぐ])と(?:いい|良い)(?:ん|の)?(?:だ|です)?(?:けど|けれど|が|な|なあ|のに)$/, '$1〔と〕望む');
      // 〜かな・〜かしら → 〜か、〜の？ → 〜か、〜んですか・〜のですか → 〜か、〜なの → 〜だ
      b = b.replace(/(?:の)?(?:かな|かなあ|かしら)$|の(?:だろうか|でしょうか)$/, function () { question = true; return 'か'; });
      b = b.replace(/([たるいうくぐすつぬぶむ]|[んい]だ)(?:のですか|んですか|のか|のだろうか|んだろうか)$/, '$1か').replace(/なのですか$|なんですか$|なのか$/, function (m, at, all) { return /[一-鿿ァ-ヶーかこれ]$/.test(all.slice(0, at)) && !/これは$|それは$/.test(all.slice(0, at)) ? 'ですか' : m; });
      if (/[？?]/.test(tail)) b = b.replace(/(?:でしょう?|だろう?)$/, 'か');
      if (!/^いつも|か(?=[はを分わ知思覚])/.test(b) && /^(?:なんで|何で|なぜ|どうして|誰が|いつ|どこ[でにへ])[^、。]*[るたいうくすつむぶぬぐなだ]んだ(?:よ|い)?$/.test(b)) { question = true; b = b.replace(/んだ(?:よ|い)?$/, 'か').replace(/なか$/, 'か'); }
      if (question || /[？?]/.test(tail)) b = b.replace(/([たるいうくぐすつぬぶむ]|[んい]だ)の$/, '$1か').replace(/([^はがもをにで])なの$/, '$1ですか');
      else b = b.replace(/([たるいうくぐすつぬぶむ]|[んい]だ)の$/, function (m, a, at, all) { if (/(?:何(?![もか])|誰(?![もか])|どこ(?![もか])|いつ(?![もか])|どうして|なぜ|どう[やし]|どれ|どの|いくら|いくつ)/.test(all)) { question = true; return a + 'か'; } return a; }).replace(/([^はがもをにで])なの$/, '$1だ');
      b = b.replace(/([^はがもをにで])(?:なんだ|なのだ|なんです|なのです)$/, '$1だ');
      b = b.replace(/([たるいく]|[んい]だ)(?:んだよ|んだ|のだ|のである|んです|のです)$/, '$1').replace(/([すうつむぶぬぐ])(?:のだ|のである|んです|のです)$/, '$1');
      b = b.replace(/([たるいうくぐすつぬぶむ]|[んい]だ)(?:のだろう|んだろう|のでしょう|んでしょう)$/, '$1だろう');
      return b + tail;
    }
    function translateJa(text) {
      var notes = [];
      nameNotes = [];
      text = text.replace(/(^|[。！？!?]\s*)失礼ですが、?(?=[^。])/g, '$1すみません。').replace(/((?:^|[。！!？?\s])|[のご])(お?)名前は[？?]/g, '$1$2名前は何ですか？');   // v0.68: 失礼ですが → すみません、お名前は？ → 名前は何ですか
      var parts = [];
      // 文の全体があいさつなら、決まった語列にする（疑問の「？」が付く文は対象外）
      var sentenceList = [];
      (text.match(/[^。！？!?]+[。！？!?]*|[。！？!?]+/g) || [text]).forEach(function (piece) {
        piece = piece.replace(/((?:いい|よい|いけない|いけません|ならない|なりません)(?:です|だ)?)[よね]+(?=[。！!]*$)/, '$1');
        piece = piece.replace(/([てで])もらえる(?:の|かな)?[？?]$/, '$1もらえますか？');
        var rawKey = piece.replace(/[。！!、，,\s〜～]/g, '');
        if (/せて(?:くれ|くださ|下さ|もら|いただ|あげ)/.test(piece)) piece = causBen(piece.replace(/[。！!？?]+$/, '')) + (/[。！!]+$/.exec(piece) || ['。'])[0];
        var frJa = factJa(piece) || fragmentJa(piece);
        if (frJa) { sentenceList.push({ items: frJa.items, question: frJa.question, answer: frJa.answer }); return; }
        if (/^(?:はじめまして|初めまして)$/.test(rawKey)) piece = '会えて嬉しいです。';
        if (!JA_GREETING[rawKey] && !/^(?:おはよう|おやすみ|ありがとう|すみません|こんばんは|お?元気(?:です|[？?]|か|$))/.test(piece)) piece = normalizeSpeech(piece.trim());
        var key = piece.replace(/[。！!、，,\s]/g, '');
        var keyQ = key.replace(/[？?]/g, '');
        if (GREETING_Q[rawKey.replace(/[？?]/g, '')]) keyQ = rawKey.replace(/[？?]/g, '');
        if (GREETING_Q[keyQ]) sentenceList.push({ greeting: GREETING_Q[keyQ], question: true });
        else if (key === 'いただきます') sentenceList.push({ raw: key });   // 提案005 Q3・010: 食事のあいさつは訳さない
        else if (JA_GREETING[key] && !/[？?]/.test(piece)) sentenceList.push({ greeting: JA_GREETING[key], imp: JA_GREETING_IMP[key] });
        else splitJa(piece).forEach(function (sg) { sentenceList.push(sg); });
      });
      sentenceList.forEach(function (s) {
        if (s.items) { parts.push([{ fragment: s.items, notes: notes, answer: s.answer, question: s.question }]); return; }
        if (s.raw) { parts.push([{ fragment: [unknown(s.raw)], notes: notes }]); return; }
        if (s.greeting) { parts.push([{ fragment: s.greeting.map(function (w) { return item(w); }), notes: notes, imperative: !!s.imp, question: !!s.question }]); return; }
        var toks = s.tokens.slice();
        var q = s.q;
        // 文頭の「はい」「いいえ」: jesu / no を先頭に置く（コンマで区切る）
        var answer = null;
        if (toks.length && toks[0].k === 'YESNO') {
          answer = toks.shift().w;
          while (toks.length && toks[0].k === 'COMMA') toks.shift();
          if (!toks.length) { parts.push([{ fragment: [item(answer)], notes: notes }]); return; }
        }
        if (toks.length && toks[toks.length - 1].k === 'KA') { q = true; toks.pop(); }
        toks = bareNumber(quotedModal(toks));
        // 呼びかけ（トム、来て）と、は の抜けた主題（このお茶、苦い）（docs/proposals/032）
        var call = null, cl = toks.length;
        var isCallee = function (ts) { if (ts.some(function (x) { return x.k !== 'P' && !x.e; })) return false; var h = ts[ts.length - 1]; return ts.length <= 3 && (h.k === 'N' || h.k === 'PRON') && h.e && (isAnimate([item(h.e.w)]) || /^(person|name)$/.test(h.e.name || '')) && ts.every(function (x) { return isNpStart(x) || (x.k === 'P' && x.p === 'の') || (x.k === 'ADJ' && x.attr); }); };
        if (cl > 2 && toks[cl - 2].k === 'COMMA' && isCallee([toks[cl - 1]]) && isPredLike(toks[cl - 3]) || cl > 3 && toks[cl - 2].k === 'COMMA' && toks[cl - 3].k === 'REQ' && isCallee([toks[cl - 1]])) { call = [toks[cl - 1]]; toks = toks.slice(0, cl - 2); }
        var cm = toks.findIndex(function (t) { return t.k === 'COMMA'; });
        if (!call && cm > 0 && cm < 5 && toks.length > cm + 1 && toks.slice(0, cm).every(function (x) { return isNpStart(x) || (x.k === 'P' && x.p === 'の') || (x.k === 'ADJ' && x.tags && !Object.keys(x.tags).length); }) && /^(N|PRON|UNK)$/.test(toks[cm - 1].k)) {
          var rs = toks.slice(cm + 1), rl = rs[rs.length - 1], hx = toks[cm - 1], rt = rl.tags || {};
          var hasS = rs.some(function (t) { return t.k === 'P' && (t.p === 'は' || t.p === 'が'); });
          if ((isPredLike(rl) || rl.k === 'REQ' || rl.k === 'WH' || rl.k === 'PROHIB') && !rs.some(function (t) { return t.k === 'COMMA'; }) && !(hx.k === 'N' && timeNounKind([item(hx.e.w)])) && !(rs.length > 1 && rs[1].k === 'P' && rs[1].p === 'と')) {
            if (isCallee(toks.slice(0, cm)) && hx.e.w !== 'mi' && hx.e.w !== 'misu' && (hasS || q || rt.imp || rt.hort || rt.req || rt.te || rl.k === 'REQ' || rl.k === 'PROHIB' || rs.some(function (t) { return t.k === 'PRON' && t.e.w === 'tu'; }))) { call = toks.slice(0, cm).filter(function (x) { return x.k !== 'P'; }); toks = rs; }
            else if (!hasS) toks = toks.slice(0, cm).concat([{ k: 'P', p: rl.k === 'V' && TRANS_W[rl.e.w] && !rt.pass && (hx.s === 'それ' || !(hx.k === 'PRON' && !/^(iliu|teliu)$/.test(hx.e.w)) && !(hx.e && isAnimate([item(hx.e.w)]))) && !rs.some(function (t) { return t.k === 'P' && t.p === 'を'; }) ? 'を' : 'は' }], rs);
          }
        }
        // 文末の「食べないで」は、禁止の頼み（docs/proposals/030）
        var endT = toks[toks.length - 1];
        if (endT && endT.k === 'CHG' && endT.tags && endT.tags.without) toks[toks.length - 1] = { k: 'CHG', e: endT.e, tags: { imp: true, neg: true }, s: endT.s };
        if (endT && endT.k === 'V' && endT.tags && endT.tags.without) toks[toks.length - 1] = { k: 'V', e: endT.e, tags: { imp: true, neg: true }, s: endT.s };
        // 許可・禁止・不要（docs/proposals/004・006）
        //   食べてもいい → kani、食べてはいけない → masi no、食べなくてもいい → no nijo + 動名詞（docs/proposals/059）。主語がなければ、疑問は mi、平叙は tu を補う
        //   食べてくれませんか → tu kani …
        var defaultSubj = null, politeReq = false;
        var n = toks.length;
        // 文末の「だ・です」を除いた末尾
        var m = n;
        if (m && toks[m - 1].k === 'COP') m--;
        var okTok = m >= 3 && toks[m - 1].k === 'ADJ' && toks[m - 1].e && toks[m - 1].e.w === 'kute' && !(toks[m - 1].tags && (toks[m - 1].tags.neg || toks[m - 1].tags.past));
        var moTok = okTok && toks[m - 2].k === 'P' && toks[m - 2].p === 'も';
        var teTok = moTok && toks[m - 3].k === 'V' && toks[m - 3].tags && toks[m - 3].tags.te && !toks[m - 3].tags.past;
        var prohib = n >= 3 && toks[n - 1].k === 'PROHIB' && toks[n - 2].k === 'P' && toks[n - 2].p === 'は' &&
          toks[n - 3].k === 'V' && toks[n - 3].tags && toks[n - 3].tags.te && !toks[n - 3].tags.neg;
        if (teTok) {
          var permTags = { modal: 'kani' };
          if (toks[m - 3].tags.neg) permTags = { aux: 'nijo', neg: true };
          toks = toks.slice(0, m - 3).concat([{ k: 'V', e: toks[m - 3].e, tags: permTags }]);
          defaultSubj = q ? 'mi' : 'tu';
        } else if (prohib) {
          toks = toks.slice(0, n - 3).concat([{ k: 'V', e: toks[n - 3].e, tags: { modal: 'masi', neg: true } }]);
          defaultSubj = 'tu';
        } else if (q) {
          if (n >= 1 && toks[n - 1].k === 'V' && toks[n - 1].tags && toks[n - 1].tags.req) {
            politeReq = !!toks[n - 1].tags.pol;
            toks = toks.slice(0, n - 1).concat([{ k: 'V', e: toks[n - 1].e, tags: { modal: 'kani' } }]);
            defaultSubj = 'tu';
          } else if (n >= 2 && toks[n - 1].k === 'REQ' && verbLike(toks[n - 2]) && toks[n - 2].tags && toks[n - 2].tags.te) {
            politeReq = !!toks[n - 1].pol;
            toks = toks.slice(0, n - 2).concat([Object.assign({}, toks[n - 2], { tags: { modal: 'kani' } })]);
            defaultSubj = 'tu';
          }
        }
        var seg = segmentJa(prepareJa(toks));
        var scope51 = quoteScope(seg.segs, q);
        var irs = seg.segs.map(function (c, idx, arr) {
          var ir = parseJaClause(c.tokens, q && idx === arr.length - 1, notes);
          if (c.extra && c.extra.length && ir.pps) ir.pps = ir.pps.concat(c.extra);
          ir.conn = c.conn;
          ir.sub = c.sub;
          ir.te = c.te;
          if (seg.hyp) ir.hyp = true;
          return ir;
        });
        irs = shareModality(irs); tariShare = false;
        // 対比の「は」: 私は犬が好きだが、猫は好きではない → mi laiko tuka, patu mi no laiko kata（目的語の は）
        irs.forEach(function (ir, idx) {
          if (idx > 0 && ir.contrastObject && ir.verb === 'pio' && irs[idx - 1].subject && ir.complement && ir.complement.length === 1) {
            ir.verb = 'laiko';
            ir.object = ir.subject;
            ir.subject = irs[idx - 1].subject;
            ir.complement = null;
          }
        });
        // 時制は節ごとに付ける（文法書 §10.3.1）: 飲んで寝た → pasu liko, e pasu neo（docs/proposals/036）
        for (var tz = irs.length - 2; tz >= 0; tz--) if (irs[tz].te && !irs[tz].tense && !irs[tz].imperative && irs[tz + 1].tense === 'past' && irs[tz + 1].conn === 'e') irs[tz].tense = 'past';
        // 主語のない節は、前の節の主語を引き継ぐ
        irs.forEach(function (ir) {
          // その話は信じられない: できないことの は は、目的語（docs/proposals/037）
          if (!ir.subjGa && ir.subject && !ir.object && !ir.passRead && TRANS_W[ir.verb] && ir.neg && ir.advs.some(function (a) { return a.w === 'kani'; }) && !isAnimate(ir.subject) && !timeNounKind(ir.subject) && ir.subject[ir.subject.length - 1].w !== 'somena' && !(ir.subject.length === 2 && BODY_JA[ir.subject[1].w]) && ir.subject.every(function (x) { return x.w && !PRONOUN_W[x.w]; })) { ir.object = ir.subject; ir.subject = null; }
        });
        irs.forEach(function (ir, idx) {
          // この料理は辛すぎて食べられない → 料理は目的語（docs/proposals/037）
          if (scope51) return;
          var pv = irs[idx - 1], canNot = ir.advs.some(function (a) { return a.w === 'kani'; });
          if (idx > 0 && !ir.subject && pv.verb === 'pio' && pv.subject && pv.subject.length === 2 && isAnimate([pv.subject[0]]) && (BODY_JA[pv.subject[1].w] || /^(muta|nonuta|pota|pisa|mula)$/.test(pv.subject[1].w))) { ir.subject = [pv.subject[0]]; return; }
          if (idx > 0 && ir.verb && (TRANS_W[ir.verb] || TOPIC_OBJ[ir.verb]) && !ir.object && (ir.neg && canNot || /^(puo|ito|liko|loto|juso|kio)$/.test(ir.verb)) && pv.verb === 'pio' && pv.complement && pv.subject && !pv.subjGa && !isAnimate(pv.subject) && !timeNounKind(pv.subject)) { ir.object = pv.subject; if (!ir.subject) return; }
          // 隣の人がうるさくて眠れない: できない人は、うるさい人ではない
          if (idx > 0 && !ir.subject && ir.neg && canNot && pv.subjGa && pv.verb === 'pio' && pv.complement) return;
          if (idx > 0 && !ir.subject && pv.benefitTo) { if (pv.benefitTo.length) ir.subject = pv.benefitTo; return; }   // 母に手伝ってもらって、終わらせた: 終わらせたのは母ではない
          if (idx > 0 && !ir.subject && pv.itSubj && ir.verb !== 'pio') return;   // 昨日は暑くて、眠れなかった
          // 私は先生に褒められて嬉しかった: うれしいのは、褒めた人ではない
          if (idx > 0 && !ir.subject && pv.passRead && !ir.passRead) { if (pv.object && isAnimate(pv.object)) ir.subject = pv.object; return; }
          // 空が暗いので本を読む・この部屋は寒いから窓を閉める: 人のすることの主語に、物は引き継がない（docs/proposals/038）
          if (idx > 0 && !ir.subject && pv.verb === 'pio' && pv.complement && pv.subject && pv.subject.length && AGENT_W[ir.verb] && !isAnimate(pv.subject) && isThing(pv.subject)) return;
          // 従属節の「が」の主語（雨が降ったら）は、主節に引き継がない
          if (idx > 0 && !ir.subject && ir.verb && !(ir.imperative && irs[idx - 1].sub) && irs[idx - 1].subject && (ir.hyp || !(irs[idx - 1].sub && irs[idx - 1].subjGa)) && !(irs[idx - 1].subjGa && !ir.hyp && noCarry(irs[idx - 1].subject, ir))) {
            ir.subject = irs[idx - 1].subject;
            notes.push('主語のない節は、前の節の主語を引き継ぎました。');
          }
        });
        // 昨日は疲れた・昨日は喉が渇いた: 過去の時の語があれば 〔過〕、体や気持ちの形容詞には it を補わない（docs/proposals/037）
        irs.forEach(function (ir) {
          if (ir.verb !== 'pio' || !ir.complement || !(FEEL_JA[(ir.complement[ir.complement.length - 1] || {}).w] || STATE_JA[(ir.complement[ir.complement.length - 1] || {}).w] || (ir.complement[ir.complement.length - 1] || {}).w === 'kumute')) return;
          if ((ir.complement[ir.complement.length - 1] || {}).w !== 'kumute') ir.impersonal = false;
          if (!ir.tense && generate(ir).some(function (x) { return x.w === 'jesutea' || x.w === 'sese'; })) ir.tense = 'past';
        });
        // 主語のない「寒くなる」は、天候などの it にあたる li を補う（docs/proposals/015）
        irs.forEach(function (ir, ix) { var feelW = ir.complement && (ir.complement[ir.complement.length - 1] || {}).w; if (ir.impersonal && ir.verb === 'pekomo' && feelW && feelW !== 'wuje' && (FEEL_JA[feelW] || STATE_JA[feelW] || /^(?:sulupe|tisape|apupe|anowe|kisata|inape|lelike)$/.test(feelW))) return; if (ir.impersonal && !ir.subject && !(defaultSubj && ix === irs.length - 1)) ir.subject = [item('li')]; });
        if (irs.length && defaultSubj) {
          var lastIr = irs[irs.length - 1];
          if (!lastIr.subject) { lastIr.subject = [item(defaultSubj)]; irs.forEach(function (x) { if (x.shared && !x.subject) x.subject = [item(defaultSubj)]; }); }
          if (politeReq && !answer && byW.pilisu) answer = 'pilisu';
        }
        if (irs.length) {
          // 文末の「食べて」も依頼（命令）。命令の文は、文末が ! になる
          var finalTok = toks[toks.length - 1];
          if (verbLike(finalTok) && finalTok.tags && finalTok.tags.te) irs[irs.length - 1].imperative = true;
          if (irs.some(function (x) { return x.imperative; })) irs[irs.length - 1].imperative = true;
          // 「〜てください」「〜ないでください」は、文頭に pilisu を置く
          if (!answer && irs.some(function (x) { return x.polite; }) && byW.pilisu) answer = 'pilisu';
        }
        if (scope51 && irs.length === 2) irs.reverse();
        if (answer && irs.length) irs[0].answer = answer;
        if (call && irs.length) irs[0].call = call.map(function (t) { return item(t.e.w); });
        if (irs.length) {
          var lost = missingJa(s.tokens, irs);
          if (lost.length) notes.push(dropNote(dedupe(lost)));
          parts.push(irs);
        }
      });
      if (nameNotes.length) notes.push('表にない名前を、カタカナから Logi の音にしました: ' + dedupe(nameNotes).join('、'));
      return finalize(parts, notes, 'ja');
    }

    // ---------------------------------------------------------------- Logi の生成
    function generate(ir) {
      var out = [];
      if (ir.fragment) return ir.fragment;
      if (ir.subject) out = out.concat(ir.subject);
      // olusi olusi は1つに。もう少しで〜するところだった は noki だけ（docs/proposals/052）
      out = out.concat((ir.advs || []).filter(function (a, k, all) { return !(a.w === 'olusi' && k && all[k - 1].w === 'olusi') && !(a.w === 'suni' && ir.tense === 'past' && all.some(function (b) { return b.w === 'noki'; })); }));
      if (ir.hyp) out.push(item('wutu'));
      else {
        if (ir.tense === 'past') out.push(item('pasu'));
        if (ir.tense === 'future') out.push(item('putu'));
      }
      if (ir.aspect === 'prog') out.push(item('konu'));
      if (ir.aspect === 'perf') out.push(item('pinu'));
      if (ir.neg) out.push(item('no'));
      if (ir.verbItem) out.push(ir.verbItem);
      else if (ir.verb) out.push(item(ir.verb));
      if (ir.complement) out = out.concat(ir.complement);
      if (ir.object) out = out.concat(ir.object);
      (ir.pps || []).forEach(function (pp) { out = out.concat(pp); });
      if (ir.extra) out = out.concat(ir.extra);
      return out;
    }

    var GLOSS_SPECIAL = {
      pasu: '過去 / past', putu: '未来 / future', konu: '進行 / progressive', pinu: '完了 / perfective',
      no: '否定 / not', ka: '疑問 / question', ta: '関係 / relative marker', wutu: '仮定 / subjunctive',
      ni: '0', pa: '1', to: '2', te: '3', ku: '4', pe: '5', so: '6', se: '7', wa: '8', ja: '9',
      pulu: '十 / ten', kupulu: '百 / hundred', mipulu: '千 / thousand'
    };

    var POS_JA = { noun: '名詞', verb: '動詞', adj: '形容詞', adv: '副詞' };
    function glossOf(it) {
      if (it.unknown) return '未登録語 / unknown';
      var pe = byW[it.w];
      if (pe && pe.name) return '名前 / name: ' + pe.jaNote + (pe.en[0] && pe.en[0] !== pe.jaNote ? ' / ' + pe.en[0] : '');
      if (pe && pe.pending) return '仮の語 / provisional: ' + pe.token + '（' + (POS_JA[pe.pos] || pe.pos) + '・品詞は推定。辞書の語ではない）';
      if (it.gerund || (!byW[it.w] && GERUND_E[it.w])) {
        if (!it.gerund) it = { w: it.w, gerund: GERUND_E[it.w] };
        var g = byW[it.gerund];
        return (g ? g.jaNote + ' / ' + (g.en[0] || '') : '') + ' +na（動名詞 / gerund）';
      }
      if (GLOSS_SPECIAL[it.w]) return GLOSS_SPECIAL[it.w];
      var e = byW[it.w];
      if (!e) {
        var d = DERIVED[it.w];
        return d ? d.jaNote + ' / ' + (d.en[0] || '') + ' +i（形容詞から派生した副詞 / derived adverb）' : '';
      }
      var en = e.en.length ? e.en.join(', ') : '';
      return e.jaNote + (en ? ' / ' + en : '');
    }

    function finalize(parts, notes, lang) {
      var allItems = [];
      var sentenceStrings = [];
      var unknownList = [];
      parts.forEach(function (irs) {
        var text = '';
        irs.forEach(function (ir, idx) {
          var items = generate(ir);
          var isLast = idx === irs.length - 1;
          if (ir.answer) { allItems.push(item(ir.answer)); text += ir.answer + ', '; }
          if (ir.call) { allItems = allItems.concat(ir.call); text += ir.call.map(function (x) { return x.w; }).join(' ') + ', '; }
          if (ir.sub) items = [item(ir.sub)].concat(items);
          if (ir.question && isLast) items = items.concat([item('ka')]);
          if (ir.conn) {
            var um = /^\[(.*)\?\]$/.exec(ir.conn);
            if (um) { allItems.push(unknown(um[1])); unknownList.push(um[1]); }
            else allItems.push(item(ir.conn));
          }
          allItems = allItems.concat(items);
          var clause = items.map(function (it) { return it.w; }).join(' ');
          if (idx > 0) text += ', ' + (ir.conn ? ir.conn + ' ' : '');
          else if (ir.conn) text += ir.conn + ' ';
          text += clause;
          items.forEach(function (it) { if (it.unknown) unknownList.push(it.unknown); });
        });
        var last = irs[irs.length - 1];
        sentenceStrings.push(text.trim() + (last.question ? '?' : last.imperative ? '!' : '.'));
      });
      var seen = {};
      var uniqueItems = [];
      allItems.forEach(function (it) {
        var key = it.w;
        if (seen[key] && !inFragment) return;   // 文の一部として組み立て直すとき（inFragment）は、語順どおりに全部返す（docs/proposals/048）
        seen[key] = true;
        var u = { w: it.w, gloss: glossOf(it), unknown: !!it.unknown };
        if (byW[it.w] && byW[it.w].pending) u.pending = true;
        if (it.gerund && byW[it.gerund] && byW[it.gerund].pending) u.pending = true;
        uniqueItems.push(u);
      });
      var uniqueUnknown = unknownList.filter(function (x, i) { return unknownList.indexOf(x) === i; });
      if (uniqueUnknown.length) notes.push('辞書にない語は [語?] のまま残しています: ' + uniqueUnknown.join('、'));
      return { lang: lang, logi: sentenceStrings.join(' '), items: uniqueItems, notes: dedupe(notes), unknown: uniqueUnknown };
    }

    function dedupe(list) { return list.filter(function (x, i) { return list.indexOf(x) === i; }); }

    // ---------------------------------------------------------------- 英語
    var enIndex = {};
    lexicon.forEach(function (e) {
      e.en.forEach(function (g) {
        var key = g.toLowerCase();
        (enIndex[key] = enIndex[key] || []).push(e);
      });
    });

    // intend は plan（pulao）と同じ（docs/proposals/020）
    if (byW.pulao) (enIndex.intend = enIndex.intend || []).push(byW.pulao);

    var PRONOUNS = {
      i: 'mi', me: 'mi', you: 'tu', he: 'li', she: 'li', it: 'li', him: 'li', her: 'li', we: 'misu', us: 'misu',
      they: 'lisu', them: 'lisu', myself: 'selu', yourself: 'selu', himself: 'selu', herself: 'selu',
      itself: 'selu', themselves: 'selu', oneself: 'selu', everybody: 'ewa', someone: 'somena', somebody: 'somena'
    };
    var DEMONSTRATIVES = { this: 'iliu', these: 'iliu', that: 'teliu', those: 'teliu' };
    // 文頭に置く感動詞（返事・あいさつ）
    var EN_INTERJ = { yes: 'jesu', no: 'no', hello: 'kelosu', hi: 'kelosu', goodbye: 'kupaju', bye: 'kupaju', please: 'pilisu' };
    var POSSESSIVES = { my: 'mi', your: 'tu', his: 'li', her: 'li', its: 'li', our: 'misu', their: 'lisu' };
    var DETERMINERS = { a: 1, an: 1, the: 1, this: 1, that: 1, these: 1, those: 1 };
    var WH = { what: 'wata', who: 'kua', whom: 'kua', where: 'wela', when: 'wena', xwhen: 'wena', why: 'waia', how: 'aua' };
    var PREPS = { xon: 'onute', to: 'tote', from: 'pulomute', with: 'witute', in: 'inute', inside: 'inute', on: 'onute',
      about: 'paute', for: 'pote', at: 'atute', by: 'atute' };
    // 辞書の代名詞・前置詞（英語1語の訳）も使えるようにする
    lexicon.forEach(function (e) {
      if (e.pos !== 'pronoun' && e.pos !== 'prep') return;
      var table = e.pos === 'pronoun' ? PRONOUNS : PREPS;
      e.en.forEach(function (g) {
        var key = g.toLowerCase();
        if (/^[a-z]+$/.test(key) && !table[key]) table[key] = e.w;
      });
    });
    var MODALS = { can: 'kani', must: 'masi', may: 'mei', might: 'mei', should: 'sati' };
    var BE = { be: 1, am: 1, is: 1, are: 1, was: 1, were: 1, been: 1, being: 1 };
    var ORDINALS = { first: 1, second: 2, third: 3, fourth: 4, fifth: 5, sixth: 6, seventh: 7, eighth: 8, ninth: 9, tenth: 10, eleventh: 11, twelfth: 12, thirteenth: 13, fourteenth: 14, fifteenth: 15, sixteenth: 16, seventeenth: 17, eighteenth: 18, nineteenth: 19, twentieth: 20, thirtieth: 30, hundredth: 100 };
    for (var onI = 1; onI <= 1000; onI++) ORDINALS['ord__' + onI] = onI;   // 5th・page 20（docs/proposals/044）
    var NUMWORDS = { zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9,
      ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17,
      eighteen: 18, nineteen: 19, twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70,
      eighty: 80, ninety: 90 };
    var IRREGULAR_VERBS = {
      ate: 'eat', eaten: 'eat', went: 'go', gone: 'go', came: 'come', saw: 'see', seen: 'see', took: 'take',
      taken: 'take', gave: 'give', given: 'give', made: 'make', wrote: 'write', written: 'write', ran: 'run',
      drank: 'drink', drunk: 'drink', sang: 'sing', sung: 'sing', swam: 'swim', swum: 'swim', flew: 'fly',
      flown: 'fly', fell: 'fall', fallen: 'fall', slept: 'sleep', sat: 'sit', stood: 'stand', thought: 'think',
      knew: 'know', known: 'know', felt: 'feel', found: 'find', lost: 'lose', sold: 'sell', sent: 'send',
      spent: 'spend', paid: 'pay', met: 'meet', said: 'say', told: 'tell', heard: 'hear', had: 'have',
      began: 'begin', begun: 'begin', taught: 'teach', caught: 'catch', chose: 'choose', chosen: 'choose',
      broke: 'break', broken: 'break', drove: 'drive', driven: 'drive', forgot: 'forget', forgotten: 'forget',
      wore: 'wear', worn: 'wear', won: 'win', left: 'leave', led: 'lead', threw: 'throw', thrown: 'throw',
      shook: 'shake', held: 'hold', understood: 'understand', stood_: 'stand',
      became: 'become', got: 'get', gotten: 'get', grew: 'grow', grown: 'grow', kept: 'keep', bought: 'buy', built: 'build', lent: 'lend', brought: 'bring',
      overslept: 'oversleep', overtook: 'overtake', overtaken: 'overtake'
    };
    IRREGULAR_VERBS.xdid = 'do';
    var IRREGULAR_PAST = { xdid: 1 };
    ['ate', 'went', 'came', 'saw', 'took', 'gave', 'made', 'wrote', 'ran', 'drank', 'sang', 'swam', 'flew', 'fell',
      'slept', 'sat', 'stood', 'thought', 'knew', 'felt', 'found', 'lost', 'sold', 'sent', 'spent', 'paid', 'met',
      'said', 'told', 'heard', 'had', 'began', 'taught', 'caught', 'chose', 'broke', 'drove', 'forgot', 'wore',
      'won', 'left', 'led', 'threw', 'shook', 'held', 'understood', 'became', 'got', 'grew', 'kept', 'bought', 'built', 'lent', 'brought', 'overslept', 'overtook'].forEach(function (w) { IRREGULAR_PAST[w] = 1; });
    // 不規則動詞の続き: 原形 過去形 過去分詞（過去分詞が過去形と同じなら省く）
    ('arise arose arisen,awake awoke awoken,bear bore borne,beat beat beaten,bend bent,bet bet,bind bound,bite bit bitten,bleed bled,blow blew blown,breed bred,' +
      'burn burnt,burst burst,cast cast,cling clung,creep crept,deal dealt,dig dug,do did done,draw drew drawn,dream dreamt,feed fed,fight fought,flee fled,' +
      'forbid forbade forbidden,forgive forgave forgiven,freeze froze frozen,grind ground,hang hung,hide hid hidden,hit hit,hurt hurt,kneel knelt,lay laid,lean leant,' +
      'leap leapt,learn learnt,let let,lie lay lain,light lit,mean meant,mistake mistook mistaken,overcome overcame,put put,quit quit,ride rode ridden,ring rang rung,' +
      'rise rose risen,seek sought,set set,sew sewed sewn,shine shone,shoot shot,show showed shown,shrink shrank shrunk,shut shut,sink sank sunk,slide slid,smell smelt,' +
      'speak spoke spoken,spell spelt,spill spilt,spin spun,split split,spread spread,spring sprang sprung,steal stole stolen,stick stuck,sting stung,strike struck,swear swore sworn,' +
      'sweep swept,swell swelled swollen,swing swung,tear tore torn,wake woke woken,weave wove woven,weep wept,wind wound,withdraw withdrew withdrawn,cut cut,cost cost').split(',').forEach(function (r) {
      var f = r.split(' ');
      if (f[1] !== f[0] && !IRREGULAR_VERBS[f[1]]) { IRREGULAR_VERBS[f[1]] = f[0]; IRREGULAR_PAST[f[1]] = 1; }
      if (f[2] && f[2] !== f[0] && !IRREGULAR_VERBS[f[2]]) IRREGULAR_VERBS[f[2]] = f[0];
    });
    var IRREGULAR_S = { has: 'have', does: 'do' };
    var IRREGULAR_ADJ = { better: 'good', best: 'good', worse: 'bad', worst: 'bad' };
    var IRREGULAR_NOUN = { people: 'person', children: 'child', grandchildren: 'grandchild', men: 'man', women: 'woman', feet: 'foot', teeth: 'tooth', mice: 'mouse', geese: 'goose', oxen: 'ox',
      knives: 'knife', lives: 'life', leaves: 'leaf', wives: 'wife', wolves: 'wolf', shelves: 'shelf', thieves: 'thief', halves: 'half', loaves: 'loaf', selves: 'self', calves: 'calf' };
    // to + 動詞が目的ではなく補語になる動詞（need to eat・ask him to go など）と、目的語がなくても目的を取る移動の動詞
    var TO_COMPLEMENT = { need: 1, have: 1, decide: 1, plan: 1, learn: 1, promise: 1, expect: 1, agree: 1, refuse: 1, manage: 1,
      offer: 1, prepare: 1, continue: 1, forget: 1, remember: 1, seem: 1, ask: 1, tell: 1, allow: 1, help: 1, advise: 1, order: 1,
      force: 1, teach: 1, invite: 1, encourage: 1, enable: 1, persuade: 1, remind: 1, require: 1, ought: 1, use: 1 };
    var MOTION_VERB = { go: 1, come: 1, leave: 1, return: 1, run: 1, walk: 1, travel: 1, hurry: 1, stop: 1 };
    // 受け手が「〜のために」になる動詞（bought me a book = 私のために買った）。give・show・send などは tote のまま
    var BENEFACTIVE_EN = { buy: 1, cook: 1, find: 1, bake: 1, build: 1, fix: 1, order: 1, save: 1, choose: 1, prepare: 1, draw: 1 };
    // have のあとに入れられる副詞と、原形と同じ形の過去分詞（docs/proposals/020）
    var PERFECT_ADV = { not: 1, never: 1, ever: 1, just: 1, already: 1 };
    var PP_BASE = { come: 1, become: 1, run: 1, overcome: 1, 'return': 1 };
    var SAME_PP = { read: 1, put: 1, cut: 1, set: 1, let: 1, hit: 1, hurt: 1, cost: 1, shut: 1, quit: 1, spread: 1 };
    var COME_TO_STATE = { like: 1, love: 1, hate: 1, know: 1, understand: 1, believe: 1, respect: 1, enjoy: 1, appreciate: 1, trust: 1, accept: 1 };
    // make + 目的語 + 名詞 で「〜にした」と読む、役割・身分の名詞（docs/proposals/023）
    var ROLE_W = {};
    ['teacher', 'king', 'queen', 'leader', 'captain', 'president', 'doctor', 'manager', 'chief', 'boss', 'champion', 'hero', 'star',
      'professor', 'member', 'student', 'friend', 'enemy', 'father', 'mother', 'chairman', 'secretary', 'judge', 'priest', 'prince', 'princess'].forEach(function (w) {
      (enIndex[w] || []).forEach(function (e) { if (e.pos === 'noun') ROLE_W[e.w] = 1; });
    });
    var TO_ADJ_EN = { easy: 'ise', difficult: 'tipike', hard: 'tipike' };
    var VERB_WANTS_GERUND = { need: 1, remember: 1, forget: 1, promise: 1, agree: 1, refuse: 1, manage: 1, offer: 1, learn: 1, prepare: 1, hesitate: 1, fail: 1, choose: 1, await: 1, seem: 1, want: 1, like: 1, love: 1, hope: 1, wish: 1, try: 1, start: 1, begin: 1,
      enjoy: 1, stop: 1, finish: 1, keep: 1, avoid: 1, practice: 1, quit: 1, continue: 1, hate: 1, plan: 1, decide: 1, intend: 1 };

    // 英語の表層形 → [{lemma, form}] の候補
    function verbCandidates(tok) {
      var out = [];
      if (IRREGULAR_S[tok]) out.push({ lemma: IRREGULAR_S[tok], form: 's' });
      if (IRREGULAR_VERBS[tok]) out.push({ lemma: IRREGULAR_VERBS[tok], form: IRREGULAR_PAST[tok] ? 'past' : 'pp' });
      out.push({ lemma: tok, form: 'base' });
      if (/ing$/.test(tok) && tok.length > 4) {
        var s = tok.slice(0, -3);
        out.push({ lemma: s, form: 'ing' }, { lemma: s + 'e', form: 'ing' });
        if (/(.)\1$/.test(s)) out.push({ lemma: s.slice(0, -1), form: 'ing' });
      }
      if (/ed$/.test(tok) && tok.length > 3) {
        var d = tok.slice(0, -2);
        out.push({ lemma: d, form: 'past' }, { lemma: d + 'e', form: 'past' }, { lemma: tok.slice(0, -1), form: 'past' });
        if (/(.)\1$/.test(d)) out.push({ lemma: d.slice(0, -1), form: 'past' });
        if (/i$/.test(d)) out.push({ lemma: d.slice(0, -1) + 'y', form: 'past' });
      }
      if (/ies$/.test(tok)) out.push({ lemma: tok.slice(0, -3) + 'y', form: 's' });
      if (/es$/.test(tok)) out.push({ lemma: tok.slice(0, -2), form: 's' });
      if (/s$/.test(tok)) out.push({ lemma: tok.slice(0, -1), form: 's' });
      return out;
    }

    function findVerb(tok) {
      var cands = verbCandidates(tok);
      for (var i = 0; i < cands.length; i++) {
        var es = (enIndex[cands[i].lemma] || []).filter(function (e) { return e.pos === 'verb'; });
        if (es.length) return { e: es[0], form: cands[i].form, lemma: cands[i].lemma };
      }
      return null;
    }
    var NOMINAL_EN = {
      assistance: 'help', explanation: 'explain', arrival: 'arrive', marriage: 'marry', decision: 'decide', discussion: 'discuss', invitation: 'invite',
      suggestion: 'suggest', proposal: 'propose', description: 'describe', departure: 'depart', agreement: 'agree', refusal: 'refuse',
      protection: 'protect', education: 'educate', choice: 'choose', belief: 'believe', behavior: 'behave', permission: 'permit', success: 'succeed',
      failure: 'fail', knowledge: 'know', thought: 'think', death: 'die', birth: 'bear', growth: 'grow', loss: 'lose', payment: 'pay',
      cooperation: 'cooperate', translation: 'translate', complaint: 'complain', apology: 'apologize', preparation: 'prepare', development: 'develop',
      improvement: 'improve', discovery: 'discover', invention: 'invent', comparison: 'compare', criticism: 'criticize', movement: 'move',
      treatment: 'treat', judgment: 'judge', punishment: 'punish', reaction: 'react', expectation: 'expect', introduction: 'introduce',
      production: 'produce', destruction: 'destroy', construction: 'construct', observation: 'observe', participation: 'participate',
      resistance: 'resist', existence: 'exist', appearance: 'appear', disappearance: 'disappear', examination: 'examine', investigation: 'investigate',
      imagination: 'imagine', admission: 'admit', announcement: 'announce', argument: 'argue', attack: 'attack', attempt: 'attempt',
      confession: 'confess', confirmation: 'confirm', connection: 'connect', consideration: 'consider', contribution: 'contribute', creation: 'create',
      definition: 'define', delivery: 'deliver', demonstration: 'demonstrate', discrimination: 'discriminate', distribution: 'distribute',
      donation: 'donate', election: 'elect', encouragement: 'encourage', evaluation: 'evaluate', exploration: 'explore', expression: 'express',
      graduation: 'graduate', installation: 'install', interpretation: 'interpret', management: 'manage', measurement: 'measure',
      navigation: 'navigate', performance: 'perform', recognition: 'recognize', recommendation: 'recommend', reduction: 'reduce',
      registration: 'register', removal: 'remove', repetition: 'repeat', replacement: 'replace', revision: 'revise', selection: 'select',
      separation: 'separate', solution: 'solve', storage: 'store', submission: 'submit', survival: 'survive', temptation: 'tempt',
      understanding: 'understand', warning: 'warn', withdrawal: 'withdraw', divorce: 'divorce', explosion: 'explode', invasion: 'invade',
      persuasion: 'persuade', conclusion: 'conclude', collection: 'collect', competition: 'compete', celebration: 'celebrate',
      communication: 'communicate', concentration: 'concentrate', cancellation: 'cancel', calculation: 'calculate', action: 'act', objection: 'object',
      obedience: 'obey', resignation: 'resign', retirement: 'retire', possession: 'possess', pursuit: 'pursue', robbery: 'rob', theft: 'steal',
      murder: 'murder', signature: 'sign', application: 'apply'
    };
    function findNoun(tok) {
      if (own(NAME_BY_KEY, tok)) return { e: NAME_BY_KEY[tok], plural: false, name: true };
      if (tok === 'means') return null;   // that means … は動詞。手段の means は xmeans（docs/proposals/050）
      if (tok === 'xmeans') tok = 'means';
      if (tok === 'turn' || tok === 'turns') return null;   // 順番の turn は xturn（docs/proposals/063）
      if (tok === 'xturn') tok = 'turn';
      var cands = [{ lemma: tok, plural: false }];
      if (IRREGULAR_NOUN[tok]) cands.unshift({ lemma: IRREGULAR_NOUN[tok], plural: true });
      if (/ies$/.test(tok)) cands.push({ lemma: tok.slice(0, -3) + 'y', plural: true });
      if (/es$/.test(tok)) cands.push({ lemma: tok.slice(0, -2), plural: true });
      if (/s$/.test(tok)) cands.push({ lemma: tok.slice(0, -1), plural: true });
      for (var i = 0; i < cands.length; i++) {
        var es = (enIndex[cands[i].lemma] || []).filter(function (e) { return e.pos === 'noun'; });
        if (es.length) return { e: es[0], plural: cands[i].plural };
      }
      // explanation・arrival: 動詞があれば動名詞（docs/proposals/032）
      for (var k = 0; k < cands.length; k++) {
        var nv = own(NOMINAL_EN, cands[k].lemma) ? (enIndex[NOMINAL_EN[cands[k].lemma]] || []).filter(function (e) { return e.pos === 'verb'; })[0] : null;
        if (nv) { var ge = gerundEntry(nv, null, cands[k].lemma); GERUND_E[ge.w] = nv.w; return { e: ge, plural: cands[k].plural }; }
      }
      return null;
    }
    function findAdj(tok) {
      var base = IRREGULAR_ADJ[tok];
      var cands = [{ lemma: base || tok, deg: base ? (tok === 'better' || tok === 'worse' ? 'comp' : 'sup') : null }];
      if (/est$/.test(tok)) { var s = tok.slice(0, -3); cands.push({ lemma: s, deg: 'sup' }, { lemma: s + 'e', deg: 'sup' }); if (/(.)\1$/.test(s)) cands.push({ lemma: s.slice(0, -1), deg: 'sup' }); if (/i$/.test(s)) cands.push({ lemma: s.slice(0, -1) + 'y', deg: 'sup' }); }
      // bigger → big。father を fat、stranger を strange と読まない
      if (/er$/.test(tok) && !/^(foreigner|stranger)$/.test(tok)) { var c = tok.slice(0, -2); cands.push({ lemma: c, deg: 'comp' }, { lemma: c + 'e', deg: 'comp' }); if (/(.)\1$/.test(c)) cands.push({ lemma: c.slice(0, -1), deg: 'comp' }); if (/i$/.test(c)) cands.push({ lemma: c.slice(0, -1) + 'y', deg: 'comp' }); }
      for (var i = 0; i < cands.length; i++) {
        var es = (enIndex[cands[i].lemma] || []).filter(function (e) { return e.pos === 'adj'; });
        if (es.length) return { e: es[0], deg: cands[i].deg };
      }
      return null;
    }
    // faster・earlier・best（副詞の比較級・最上級）→ { deg, w }
    function compAdv(tok) {
      if (/^(better|best)$/.test(tok || '') && byW.poni) return { deg: tok === 'best' ? 'sup' : 'comp', w: 'poni' };
      if (!/(er|est)$/.test(tok || '') || findAdv(tok) || findNoun(tok) || (findVerb(tok) && findVerb(tok).form === 'base')) return null;
      var deg = /est$/.test(tok) ? 'sup' : 'comp', st = tok.replace(/(er|est)$/, '');
      var c = [st, st + 'e', st.slice(0, -1)].concat(/i$/.test(st) ? [st.slice(0, -1) + 'y'] : []);
      for (var i = 0; i < c.length; i++) { var a = (enIndex[c[i]] || []).filter(function (e) { return e.pos === 'adv'; })[0]; if (a) return { deg: deg, w: a.w }; }
      var j = findAdj(tok);
      return j && j.deg && ADV_OF[j.e.w] ? { deg: j.deg, w: ADV_OF[j.e.w] } : null;
    }
    // too + 形容詞・副詞・much・many は「あまりに」（tui）。文末の too（〜も）は olusi のまま（docs/proposals/018）
    function tooDegree(cur) {
      var n = cur.peek(1);
      return cur.peek() === 'too' && !!byW.tui && !!n && (n === 'much' || n === 'many' || !!findAdj(n) || (!!findAdv(n) && !findNoun(n)));
    }

    function findAdv(tok) {
      if (tok === 'xoiti') return { w: 'oiti', pos: 'adv' };
      if (/^xadv /.test(tok || '')) return { w: tok.slice(5), pos: 'adv' };
      var es = (enIndex[tok] || []).filter(function (e) { return e.pos === 'adv'; });
      if (es.length) return es[0];
      if (tok === 'much' && ADV_OF.mene) return { w: ADV_OF.mene, pos: 'adv' };
      if (tok === 'necessarily' && byW.suli) return { w: 'suli', pos: 'adv' };
      // -ly 副詞（docs/proposals/016）: 形容詞に戻して、派生の副詞（-e → -i）にする。happily → happy → api
      if (/ly$/.test(tok) && tok.length > 4) {
        var bases = [tok.slice(0, -2), tok.slice(0, -1) + 'e'];
        if (/ily$/.test(tok)) bases.push(tok.slice(0, -3) + 'y');
        if (/ally$/.test(tok)) bases.push(tok.slice(0, -4));
        for (var bi = 0; bi < bases.length; bi++) {
          var adjEs = (enIndex[bases[bi]] || []).filter(function (e) { return e.pos === 'adj'; });
          if (adjEs.length && ADV_OF[adjEs[0].w]) return { w: ADV_OF[adjEs[0].w], pos: 'adv' };
        }
      }
      return null;
    }

    var HOUR_EN = 'one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve';
    function hourN(w) { return HOUR_EN.split('|').indexOf(w.toLowerCase()) + 1; }
    var SMALL_EN = 'zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety';
    var BIG_EN = { thousand: 1e3, million: 1e6, billion: 1e9, trillion: 1e12 };
    // $3.5 million・120 million・8.30（時刻）・3.14 をまとめて読む（docs/proposals/050）
    function numbersEn(t) {
      return t
        // She is 20. → 20 years old、The box weighs 5 kg → the weight of the box is、amount to、live on Earth（docs/proposals/050）
        .replace(/\b(a|an|the|no|any|every|other|only|best|same|some|good|useful|important|effective|of|what|which|his|her|my|your|our|their) means\b(?! (?:that|to say|he|she|it|you|they|we|I)\b)/gi, '$1 xmeans').replace(/\bmeans of\b/gi, 'xmeans of').replace(/\b(counts?|counted|counting) up to (?=\w)/gi, '$1 to ')
        // docs/proposals/052: almost all → most、a good many → many、in a day → in one day、if you want me to leave, I will → … I will leave
        .replace(/\b(?:almost|nearly) all (?:of )?(?=(?:the|my|your|his|her|our|their|these|those) )/gi, 'most of ').replace(/\b(?:almost|nearly) all (?!of\b|the\b)(?=[a-z]+s\b)/gi, 'most ')
        .replace(/\bby (\d{1,2}(?::\d\d)?|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve) (a\.?m\.?|p\.?m\.?)(?= |[.,!?]|$)/gi, function (m, n, x) { return 'before ' + n + (/^a/i.test(x) ? ' in the morning' : ' in the afternoon'); })
        .replace(/\b(pick|picks|picked|picking) on (?=(?:me|you|him|her|us|them|my|the|weak|other|small)\b)/gi, function (m, v) { return { pick: 'bully ', picks: 'bullies ', picked: 'bullied ', picking: 'bullying ' }[v.toLowerCase()]; })
        .replace(/\b(What|what) (are|is|was|were) (you|he|she|they) driving at\b/g, function (m, w, b, s1) { return w + ' ' + (/^w/i.test(b) ? 'did' : /^(he|she)$/.test(s1) ? 'does' : 'do') + ' ' + s1 + ' mean'; })
        .replace(/\b(have|has|had|'ve|'s) had it with\b/gi, function (m, h) { return (h[0] === "'" ? ' ' : '') + (/^(has|'s)$/i.test(h) ? 'is' : /^had$/i.test(h) ? 'was' : 'am') + ' tired of'; })
        .replace(/\b(keep|keeps|kept) (a|an|two|three|some|many) (dogs?|cats?|birds?|rabbits?|cows?|horses?|pigs?|chickens?|pets?|hens?)\b/gi, function (m, v, a, n) { return { keep: 'have ', keeps: 'has ', kept: 'had ' }[v.toLowerCase()] + a + ' ' + n; })
        .replace(/\b(mother|father|sister|brother|son|daughter|parent)(s?)[- ]in[- ]law(s?)\b/gi, 'marriage $1$2$3')
        .replace(/\ba (?:good|great) many (?=[a-z])/gi, 'many ').replace(/\bas a matter of fact\b/gi, 'in fact')
        .replace(/(?:\b(?:am|are|is)|'m|'re|'s) (?:all |already )?done with (?=[a-z])/gi, ' have finished ').replace(/\b(he|she|it|[A-Z][a-z]+) have finished\b/g, '$1 has finished')
        .replace(/(?:\b(am|are|is|was|were)|'m|'re|'s) broke(?=\s*(?:[.,!?]|$|and\b|but\b|so\b|now\b))/gi, function (m, b) { return (b ? '' : ' ') + (/^(was|were)$/i.test(b || '') ? 'did' : /^is$/i.test(b || '') || /^'s/.test(m) ? 'does' : 'do') + ' not have money'; })
        .replace(/\bshort cut(s?)\b/gi, 'shortcut$1').replace(/\bkeep the change\b/gi, 'keep the rest of the money')
        .replace(/\bturn (?:down |(?=[^.,?!]+ down\b))((?:the|your|that|my|this) (?:[a-z]+ )?(?:tv|television|radio|music|volume|sound|stereo))(?: down)?\b/gi, 'make $1 quiet')
        .replace(/\b(is|are|was|were) (often |sometimes |usually |always |mainly |widely |also )?used to (travel|make|build|cut|carry|cook|clean|measure|help|describe|express|treat|open|catch|write|produce|show|buy|pay)\b/gi, function (m, b, a, v) { v = v.toLowerCase(); return b + ' ' + (a || '') + 'used for ' + (v === 'cut' ? 'cutting' : v.replace(/e$/, '') + 'ing'); })
        
        .replace(/\b(?:rang|rung) (?=(?:me|you|him|her|us|them)\b)/gi, 'phoned ').replace(/\bring (?=(?:me|you|him|us|them)\b)/gi, 'phone ')
        .replace(/\bpick (me|you|him|her|us|them) up\b/gi, 'go to welcome $1').replace(/\bpicked (me|you|him|her|us|them) up\b/gi, 'went to welcome $1')
        .replace(/\b(am|is|are|was|were) last in (?:the )?(line|queue)\b/gi, '$1 at the end of the line')
        .replace(/\b(with)?in an? (day|week|month|year|minute|hour)(?=\s*(?:[.,!?]|$))/gi, '$1in one $2')
        .replace(/^(if (?:you|he|she|they) wants? (?:me|us|him|her|them) to ([^,]+), (?:I|we|he|she|they) will)([.!]?)$/i, '$1 $2$3')
        .replace(/\b(is|are) (not )?broken(?=\s*(?:[.,!]|$|and\b|but\b|so\b|now\b|again\b))/gi, function (m, b, n) { return n ? (b.toLowerCase() === 'is' ? 'does' : 'do') + ' not malfunction' : b.toLowerCase() === 'is' ? 'malfunctions' : 'malfunction'; })
        .replace(/^(is|are) ([a-z' ]+) broken\?$/i, function (m, b, x) { return (b.toLowerCase() === 'is' ? 'Does ' : 'Do ') + x + ' malfunction?'; })
        // 2 + 3 = 5・Two plus three is five・3 times 4 is 12
        .replace(new RegExp('^\\s*(?:(What|How much) is )?(NUMX) ?(\\+|-|−|×|\\*|÷|/|plus|minus|times|multiplied by|divided by|and) ?(NUMX)(?: ?(?:=|is|are|equals|makes|make) ?(NUMX))?\\s*([.?!]?)$'.replace(/NUMX/g, '[0-9]+(?:\\.[0-9]+)?|(?:twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety)[- ](?:one|two|three|four|five|six|seven|eight|nine)|(?:' + SMALL_EN + ')'), 'i'), function (m, q, a, o, b, x, e) {
          if (!q && x === undefined) return m;
          var c = /^(?:\+|plus|and)$/i.test(o) ? 'add ' + b + ' to ' + a : /^(?:-|−|minus)$/i.test(o) ? 'pull ' + b + ' from the ' + a : /^(?:×|\*|times|multiplied by)$/i.test(o) ? 'multiply ' + a + ' by the ' + b : 'split ' + a + ' by the ' + b;
          return q ? 'What is it when you ' + c + '?' : 'When you ' + c + ', it is ' + x + (e || '.');
        })
        // six-thirty・ten to eight・quarter past nine → 6:30・7:50・9:15、5-0 → 5 to 0、events of 1993 → in 1993
        .replace(new RegExp('\\b(' + HOUR_EN + ')[- ](fifteen|thirty|forty|forty-five|fifty|twenty|ten)(?=[.,!?]|$| (?:in|on|at|to|every|tomorrow|today|tonight|this|am|pm|a\\.m|p\\.m)\\b)', 'gi'), function (m, h, x, at, all) { return /\b(?:at|by|until|till|from|around|about|before|after|is|was|it's|to)\s*$/i.test(all.slice(0, at)) ? hourN(h) + ':' + NUMWORDS[x.toLowerCase()] : m; })
        .replace(new RegExp('(\\b(?:it\'s|it is|it was|at|by|until|till|from|around|about|before|after|only|already|almost|nearly|exactly) (?:only |already |almost |about |nearly |exactly |just )?)(?:a )?(quarter|five|ten|twenty|twenty-five|[1-5]?[0-9])(?: minutes?)? (to|past|before|after) (' + HOUR_EN + '|1[0-2]|[1-9])(?=[.,!?]|$| (?:in|on|now|every|tomorrow|today|tonight|this|when|am|pm)\\b)', 'gi'), function (m, pre, x, r, h) {
          if (/^(?:from|before|after|by) /i.test(pre) && /^(?:to|before|after)$/i.test(r) && !/^quarter$/i.test(x)) return m;
          var q = /^quarter$/i.test(x) ? 15 : /^[0-9]/.test(x) ? +x : x.toLowerCase() === 'twenty-five' ? 25 : NUMWORDS[x.toLowerCase()], H = /^[0-9]/.test(h) ? +h : hourN(h);
          if (/^(?:to|before)$/i.test(r)) { H = H === 1 ? 12 : H - 1; q = 60 - q; }
          return pre + H + ':' + ('0' + q).slice(-2);
        })
        .replace(/(\S+ )?(?<![\w-])([0-9]{1,3})-([0-9]{1,3})(?![\w-])(?=([.,!?]|$| (?:at|in|on)\b)?)/g, function (m, p, a, b, end) { return (p || '') + (p && end !== undefined && !/^(?:by|is|was|of|at|to|from) $/i.test(p) ? 'by ' : '') + a + ' to ' + b; }).replace(/\bof (1[0-9]{3}|20[0-9]{2})(?=[.,!?]|$)/g, 'in $1')
        .replace(/(?:^|(?<=\b(?:that|think|guess|believe|know|knew|thought|said|says|because|when|and|but|if|,) ))((?:I|You|He|She|Tom|Mary|(?:My|His|Her|Our|Your) (?:son|daughter|father|mother|brother|sister|husband|wife|grandfather|grandmother|baby|child))(?:'m|'s|'re| am| is| are| was| were)) ((?:only |about |almost |over |under )?(?:[1-9][0-9]?|(?:twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety)(?:-(?:one|two|three|four|five|six|seven|eight|nine))?|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen))(?=[.!?]*$| (?:when|now|today|and)\b)/i, function (m, a, b) { return a + ' ' + b.replace(/^under /i, 'less than ') + ' years old'; })
        .replace(/^((?:the|this|that|my|his|her|your|our|a) (?:[a-z]+ ){0,2}?[a-z]+|I|he|she|it|you|we|they|[A-Z][a-z]+) (weighs|weigh|weighed) (?=(?:about |over |under |almost |only )?(?:[0-9]|a |an |one|two|three|four|five|six|seven|eight|nine|ten|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred))/i, function (m, a, v) {
          var po = { i: 'My weight', he: 'His weight', she: 'Her weight', it: 'Its weight', you: 'Your weight', we: 'Our weight', they: 'Their weight' }[a.toLowerCase()];
          return (po || 'The weight of ' + (/^[A-Z][a-z]+$/.test(a) ? a : a.charAt(0).toLowerCase() + a.slice(1))) + (v === 'weighed' ? ' was ' : ' is ');
        })
        .replace(/\bHow much (do|does|did) ((?:the |this |that |my |his |her |your )?[a-z]+) weigh\b/i, function (m, d, a) {
          var po = { you: 'your weight', he: 'his weight', she: 'her weight', it: 'its weight', they: 'their weight', i: 'my weight', we: 'our weight' }[a.toLowerCase()];
          return 'What ' + (d.toLowerCase() === 'did' ? 'was ' : 'is ') + (po || 'the weight of ' + a);
        })
        .replace(/\b(amounts|amounted) to (?=(?:about |over |nearly |almost )?(?:[0-9$]|an? |one|two|three|four|five|six|seven|eight|nine|ten|hundred))/gi, function (m, a) { return a.toLowerCase() === 'amounts' ? 'is ' : 'was '; })
        .replace(/\b(live|lives|lived|living) on (?=(?:Earth|the (?:earth|moon|island|farm|coast|mountain|hill|ground|street|beach|\w+ floor)|an island|a farm|this (?:planet|island|street))\b)/gi, '$1 at ').replace(/([0-9]),(?=[0-9]{3}(?![0-9]))/g, '$1')
        .replace(/(?<![\w.])(\$ ?)?([0-9]+(?:\.[0-9]+)?) (thousand|million|billion|trillion)\b/gi, function (m, d, a, u) { return (d || '') + Math.round(parseFloat(a) * BIG_EN[u.toLowerCase()]); })
        .replace(/\b((?:at|until|till|before|after|by|from)(?: about| around)?) (1?[0-9])\.([0-5][0-9])(?=[.,!?]?$|[,!?] | (?:am|pm|a\.m|p\.m|in|on|to|every|tomorrow|today)\b)/gi, '$1 $2:$3')
        .replace(/(?<![\w.,])(\$ ?)?([0-9]+)\.([0-9]+)(?![\w]|\.[0-9])/g, function (m, d, a, b) { return (d || '') + (packDecimal(a, b) || a + '.' + b); })
        .replace(/(\b(?:a|an) )?(?<![\w.])\$ ?([0-9]+)(?![\w,])/gi, function (m, art, a) { return art ? art + a + ' dollar' : a + ' ' + (a === '1' ? 'dollar' : 'dollars'); });
    }
    var NUM_RE = Object.keys(NUMWORDS).filter(function (w) { return /^[a-z]+$/.test(w) && !/^(hundred|thousand|million|billion|zero)$/.test(w); }).sort(function (a, b) { return b.length - a.length; }).join('|');
    function expandContractions(text) {
      return text
        .replace(/\bcan't\b/gi, 'can not').replace(/\bcannot\b/gi, 'can not').replace(/\bwon't\b/gi, 'will not')
        .replace(/\b(\w+)n't\b/gi, '$1 not')
        .replace(/\bI'm\b/gi, 'I am').replace(/\b(\w+)'re\b/gi, '$1 are').replace(/\b(\w+)'ll\b/gi, '$1 will')
        .replace(/\b(\w+)'d better\b/gi, '$1 had better').replace(/\b(i|you|he|she|we|they|it)'d\b/gi, '$1 would')
        .replace(/(\d),(?=\d{3}\b)/g, '$1').replace(/\b(\d{1,2}):00\b/g, "$1 o'clock")
        .replace(/\b(\w+)'ve\b/gi, '$1 have').replace(/\b(he|she|it|that|there)'s\b/gi, '$1 is')
        .replace(/\bdo not\b/gi, 'do not')
        // Tom's car → 持ち主（xposs）。Tom's a student・Tom's coming は is（docs/proposals/029）
        .replace(/\b(standing|stands?|stood) by (?=(?:the|a|an|my|his|her|me|him)\b)/gi, '$1 near ')
        .replace(/\b(find|found) out (?=(?:what|where|who|whose|which|why|how|if|whether|when)\b)/gi, function (m, w) { return /found/i.test(w) ? 'learned ' : 'check '; })
        .replace(/^(\s*)((?:all|the whole) (?:day|night|morning|week|year)(?: long)?),? (?=(?:i|he|she|we|they|it|you)\b)(.+?)(\s*[.!?]*\s*)$/i, '$1$3 $2$4')
        .replace(/\bnothing but\b/gi, 'only').replace(/^(\s*)as far as i know,? /i, '$1I think ')
        .replace(/,? (?:and )?(?:neither|nor) (do|does|did|am|is|was|were|can|could|will|would|have|has) (i|he|she|we|they|you|my \w+|the \w+)(?=[.!?]*\s*$)/i, function (m, x, n) { return ', and ' + n + ' ' + x + ' not' + (/^d/i.test(x) ? ' do it' : '') + ' also'; })
        .replace(/\b(not|n't|never)\b([^,.!?]*?),? either(?=[.!?]*\s*$)/i, '$1$2 also')
        .replace(/\ban? ((?:\w+ )?)pair of\b/gi, '$1')
        .replace(/\b(run|runs|ran|running) (?=(?:an?|the|his|her|their|my|our) (?:\w+ )?(?:restaurant|shop|store|company|business|hotel|cafe|bakery|school|farm)\b)/gi, function (m, w) { return { run: 'manage', runs: 'manages', ran: 'managed', running: 'managing' }[w.toLowerCase()] + ' '; })
        .replace(/\b(come|comes|coming|came|go|start|starts|begin|leave|leaves|arrive|arrives|end|ends|finish|call|meet) in ((?:[\w-]+ ){1,2}(?:minutes?|hours?|days?|weeks?|months?|years?))\b/gi, '$1 $2 later')
        .replace(/\bso (\w+) (today|yesterday|last night|this morning) that (?=(?:i|we|he|she|they|you|it) )/gi, 'so $1 that $2 ').replace(/\b(so \w+ that) (today|yesterday|last night|this morning) (.+?)([.!?]*)$/i, '$1 $3 $2$4')
        .replace(/\b(?:am|is|are|was|were) (you|he|she|they|i|we) used to (?=(?:my|your|his|her|the|this|that|it|our|their|\w+ing)\b)/gi, 'have $1 adapted to ')
        .replace(/\bit (will |has )?clear(s|ed)? up\b/gi, function (m, a, e) { return 'it ' + (a || '') + 'brighten' + (e || ''); })
        .replace(/\bfrom ([a-z]+|[0-9]+) to ([a-z]+|[0-9]+)(?=[.!?]*\s*$)/gi, function (m, x, y) { var ok = function (w) { var v = /^[0-9]+$/.test(w) ? +w : NUMWORDS[w.toLowerCase()]; return v >= 1 && v <= 12; }; return ok(x) && ok(y) ? 'from ' + x + " o'clock until " + y + " o'clock" : m; })
        .replace(/\b(go|goes|going|went|gone) by (train|bus|car|plane|bike|bicycle|taxi|ship|boat|subway)\b/gi, '$1 at $2')
        .replace(/^(\s*)it is (\w+er|better|more \w+|less \w+) to (\w+) (.+?) than (?:to \w+ )?((?:by|at|on|in|with) .+?)([.!?]*\s*)$/i, function (m, sp, adj, v, x, y, e) { var g = conjEn(v.toLowerCase(), 'ing'); return sp + g + ' ' + x + ' is ' + adj + ' than ' + g + ' ' + y.replace(/^by /i, 'at ') + e; })
        .replace(/\bthe meaning of ((?:this|that|the|these|those|your|his|her) \w+)(?=[.!?]*\s*$)/gi, 'what $1 means')
        .replace(/^(\s*)that (sounds|looks|smells|tastes|seems|sounded|looked)\b/i, '$1it $2').replace(/\bsay (?:hello|hi) to\b/gi, 'greet').replace(/^(\s*why .*?)\bso (\w+)([?\s]*)$/i, '$1very $2$3')
        .replace(/\bsock\b/gi, 'socks').replace(/\b(?:another|one more) (cup|glass|piece|bottle|slice) of (\w+)/gi, 'a $1 of $2 again')
        .replace(/\bas long as (you|he|she|they|we|i) (?:like|likes|want|wants)\b/gi, 'while $1 want').replace(/\b(have|has|'ve) ((?:\w+ )*?)since (?=(?:i|he|she|they|we|you|my \w+) (?:was|were|came|moved|got|left|started|began|became|met|graduated|married)\b)/gi, function (m, a, b, at, all) { return /\b(?:it|that)(?: has|'s)?\s*$/i.test(all.slice(0, at)) || /^been (?:\w+ ){1,3}(?:years?|months?|weeks?|days?) $/.test(b) ? m : a + ' ' + b + 'after '; })
        .replace(/^(\s*)((?:i|you|he|she|it|we|they|(?:the|my|your|his|her) \w+)) (?:seems?|appears?) to have (?=\w+(?:ed|en|wn|ne|st|ft|lt|nt|ght|de|id|ut)\b)/i, function (m, sp, n) { return sp + 'it seems ' + n + (/^(i|you|we|they)$/i.test(n) ? ' have ' : ' has '); })
        .replace(new RegExp('\\b((?:twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety)-(?:one|two|three|four|five|six|seven|eight|nine))\\b', 'gi'), function (m) { var p = m.toLowerCase().split('-'); return String(NUMWORDS[p[0]] + NUMWORDS[p[1]]); })
        .replace(/\b(married|died|retired|graduated) at (?:the age of )?([0-9]+|[a-z]+ty)(?=[.!?]*\s*$)/gi, '$1 at $2 years')
        .replace(/\bit is an? (\w+)[- ]minute (walk|drive) (to|from)\b/gi, 'it takes $1 minutes to $2 $3')
        .replace(/\bbe right back\b/gi, 'return soon').replace(/, but could you\b/gi, ', but can you').replace(/^(\s*)(?:just |wait )?(?:a|one) (?:moment|minute|second)(?:, please)?(?=[.!]*\s*$)/i, '$1please wait a little')
        .replace(/\btake your time\b/gi, 'do not hurry').replace(/\bhave no idea\b/gi, 'do not know').replace(/\bchang(e|es|ed|ing) (my|your|his|her|their|our) mind\b/gi, 'chang$1 $2 idea').replace(/\bwhat people (say|think|do)\b/gi, 'what they $1')
        .replace(/\bevery other (day|week|month|year)\b/gi, 'once every two $1s')
        .replace(/\b(meters?|feet|foot|centimeters?|kilometers?|inches|miles?) (tall|high|long|deep|wide)\b/gi, function (m, u, w) { return u + ' in ' + { tall: 'height', high: 'height', long: 'length', deep: 'depth', wide: 'width' }[w.toLowerCase()]; })
        .replace(/\b(wait(?:s|ed|ing)?) for ((?:the |my |your |his |her |our |their )?[a-z]+) to (?=[a-z]+)/gi, function (m, v, x) { var o = { him: 'he', her: 'she', me: 'I', them: 'they', us: 'we' }; return v + ' until ' + (o[x.toLowerCase()] || x) + ' '; })
        .replace(/\b(go|goes|went|gone|come|comes|came|get|gets|got) inside(?=[.!?]*\s*$|,)/gi, function (m, v) { return /^(went|came|got)$/i.test(v) ? 'entered' : /s$/i.test(v) ? 'enters' : 'enter'; })
        .replace(/\b((?:if|whether) .+?) or not(?=[.!?]*\s*$)/gi, '$1').replace(/\bat the latest\b/gi, '').replace(/\bthan (I|he|she|we|they|you) had (thought|expected)\b/gi, 'than $1 $2')
        .replace(/\b(spen(?:d|ds|t)) ((?:the |a |an |all |my |two |three |many |some |\d+ )?(?:whole )?(?:day|night|morning|afternoon|evening|weekend|time|hours?|days?|weeks?|years?))\b,? (?=[a-z]+ing\b)/gi, '$1 $2 by ')
        .replace(/\bprefer(s|red)? ([a-z]+(?: [a-z]+)?) to ([a-z]+)(?=[.!?]*\s*$)/gi, function (m, e, x, y) { return 'like' + ({ s: 's', red: 'd' }[(e || '').toLowerCase()] || '') + ' ' + x + ' more than ' + y; })
        .replace(/\blately\b/gi, 'recently').replace(/\b(safe) (home)\b/gi, '$2 safely').replace(/\bget home safe(?:ly)?\b/gi, 'go home safely').replace(/\bsorry for the late reply\b/gi, 'I am sorry that I answered late')
        .replace(/\b(hasn't|has not|haven't|have not|isn't|is not|aren't) (?:been )?(?:himself|herself|themselves|myself|yourself)(?= (?:today|recently)|[.!?]*\s*$)/gi, 'has not been healthy')
        .replace(/\bbring in the laundry\b/gi, 'put the laundry in the house').replace(/\b(?:it's|it is) (my|your|his|her|our|their) x?turn to\b/gi, function (m, p) { return { my: 'I', your: 'you', his: 'he', her: 'she', our: 'we', their: 'they' }[p.toLowerCase()] + ' should now'; })
        .replace(/\b(don't|do not) leave (the lights?|the tv|the light|the air conditioner) on\b/gi, '$1 forget to turn off $2')
        .replace(/\b(not|n't) as (\w+) as (I|you|he|she|we|they) (expected|thought|hoped|imagined)\b/gi, '$1 more $2 than $3 $4').replace(/n't more\b/gi, ' not more')
        .replace(/\b((?:am|are|is|'m|'re|'s) )so (glad|happy|sorry|proud|excited)(?= (?:you|that|to|for|of|about|I|he|she|we|they)\b)/gi, '$1very $2').replace(/\bso (glad|happy|sorry|sad|proud|excited|tired|hungry|cold|hot|busy)(?=[.!]*\s*$)/gi, 'very $1').replace(/\bmeeting ran long\b/gi, 'meeting was long').replace(/\b(miss(?:ed)?) (lunch|breakfast|dinner|supper)\b/gi, function (m, v, n) { return v.toLowerCase() === 'missed' ? 'could not eat ' + n : 'do not eat ' + n; })
        .replace(/\b(have|has|had|got|want|need|see|show me) anything ([a-z]+er)\b/gi, '$1 something that is $2').replace(/\b(finish|finishes|finished|after|leave|leaves|left) work(?=[.!?,]*\s*$|,)/gi, '$1 my work')
        .replace(/\be-?mail(s?)\b/gi, 'mail$1').replace(/\bstud(y|ies|ied|ying) economics\b/gi, 'stud$1 the economy').replace(/\bin public\b/gi, 'in front of many people').replace(/\bready for the presentation\b/gi, 'ready for the announcement')
        .replace(/\bsav(e|es|ed|ing) (up )?((?:some |my |his |her |our |their |enough |more |a lot of )?money)\b/gi, function (m, e, u, n) { return 'accumulat' + e + ' ' + n; })
        .replace(/\b(make|makes|made|making) (a|an|the|my|our) ([a-z]+ )?(reservation|appointment|booking)\b/gi, function (m, v, d, n, r) { return { make: 'do', makes: 'does', made: 'did', making: 'doing' }[v.toLowerCase()] + ' ' + d + ' ' + (n || '') + r; })
        .replace(/\bwater(s|ed|ing)? ((?:the |my |your |his |her |our )(?:flowers?|plants?|garden|trees?|roses?))\b/gi, function (m, e, o) { return 'giv' + ({ s: 'es', ed: '__', ing: 'ing' }[(e || '').toLowerCase()] || 'e') + ' water to ' + o; }).replace(/\bgiv__/g, 'gave')
        .replace(/\b(I|you|he|she|we|they) had just ([a-z]+)(?=[.!?]*\s*$)/gi, '$1 just now $2').replace(/\bgo get\b/gi, 'get').replace(/^(\s*)(?:the )?(?:check|bill), please/gi, '$1please give me the bill').replace(/\bwrong change\b/gi, 'wrong money')
        .replace(/\b(get|gets|got|getting) along(?: well)?(?: with each other)?(?=[.!?]*\s*$)/gi, function (m, v) { return v.toLowerCase() === 'got' ? 'were friends' : 'are friends'; }).replace(/\bstart(ed|ing|s)? over\b/gi, 'start$1 again').replace(/\b(?:is |'s )none of (my|your|his|her|our|their) business\b/gi, ' is not $1 problem')
        .replace(/\b(is|am|are|was|were) (good at [a-z ]+?),? but (bad at|not good at|poor at) /gi, function (m, b, g, x) { return b + ' ' + g + ' but ' + ({ am: 'I', are: 'they' }[b.toLowerCase()] || 'he') + ' ' + b + ' ' + x + ' '; })
        .replace(/'s (cooking|painting|singing)(?= (?:is|was|tastes|tasted|looks) )/gi, function (m, w) { return "'s " + { cooking: 'food', painting: 'picture', singing: 'song' }[w.toLowerCase()]; })
        .replace(/\b(said|thought|knew|promised|believed|told (?:me|him|her|us|them))( that)? ((?:the |my |his |her )?[a-z]+) would (?!like|rather)/gi, '$1$2 $3 will ').replace(/, could you\b/gi, ', can you')
        .replace(/\b(is|was|am|are|were) (?:a |an |the |one of the )?(fast|good|fastest|best|slow) (runner|swimmer)s?\b/gi, function (m, b, a, n) { var past = /^w/i.test(b), third = /^(is|was)$/i.test(b), v = n.toLowerCase() === 'runner' ? ['run', 'runs', 'ran'] : ['swim', 'swims', 'swam']; return (past ? v[2] : third ? v[1] : v[0]) + ' ' + ({ good: 'well', best: 'the fastest', fastest: 'the fastest', slow: 'slowly' }[a.toLowerCase()] || 'fast'); })
        .replace(/\beat(s|ing)? out(?=[.!?]*\s*$)/gi, 'eat$1 at a restaurant').replace(/\bate out(?=[.!?]*\s*$)/gi, 'ate at a restaurant').replace(/\bP\.?E\.? class/g, 'exercise class').replace(/\b(take|takes|took|taking|taken) (?:the|a) day off/gi, function (m, v) { return v + ' a holiday'; }).replace(/\b(go|goes|went) see (?=a |the |my |your )/gi, '$1 to see ')
        .replace(/\b(hurts?|hurt|aches?|ached) so much that\b/gi, '$1 very much, so').replace(/,? after so long(?=[.!?]*\s*$)/gi, '').replace(/^(\s*)it(?:'s| is) (good|great|nice) to see you again/i, '$1I am glad to see you again')
        .replace(/\bhear(d|s)? back\b(?: from (him|her|them))?/gi, function (m, e, w) { return 'receive' + ({ d: 'd', s: 's' }[e] || '') + ' an answer'; }).replace(/\bmake(s)? it a rule (?:not )?to ([a-z]+)/gi, function (m, s1, v) { return /not to/i.test(m) ? m : 'always ' + v + (s1 || ''); })
        .replace(/\b(go|goes|went|walk|walks|walked) straight (?:along|down) (?=the |this |that )/gi, '$1 straight on ').replace(/\b(is|am|are|was|were) hard of hearing\b/gi, 'can not hear well').replace(/\bwhat to (give|buy|send|tell|show) (him|her|them)\b/gi, 'what to $1 to $2')
        .replace(/\b(we|they|you) all (?=[a-z]+)/gi, function (m, p, at, src) { return /^(the|of|day|night)\b/i.test(src.slice(at + m.length)) ? m : 'all of ' + { we: 'us', they: 'them', you: 'you' }[p.toLowerCase()] + ' '; }).replace(/\b(say|said|says|tell me|told me|explain|explained) why(?=[.!?]*\s*$)/gi, '$1 the reason')
        .replace(/\b(promised|wanted|planned|hoped|tried|decided|asked (?:me|him|her|us|them)|told (?:me|him|her|us|them)) to ([a-z][a-z ]*?), but (I|he|she|we|they|you) (didn't|did not|couldn't|could not)(?=[.!]*\s*$)/gi, '$1 to $2, but $3 $4 $2')
        .replace(/\b(told (?:me|him|her|us|them|(?:my|his|her|our|their|the) [a-z]+)) to ([a-z][a-z ]*?), (so|and) (I|he|she|we|they) did(?=[.!]*\s*$)/gi, '$1 to $2, $3 $4 did $2')
        .replace(/\b(just |only )?([a-z]+ed) and said nothing\b/gi, '$2 and did not say anything')
        .replace(/\b(runs?|running|ran|comes?|coming|came|goes|go|going|went|moves?|moving|moved) on (?=(?:mon|tues|wednes|thurs|fri|satur|sun)days?\b|(?:a |the |that )?(?:(?:rain|snow|sunn|wind|cloud)y )?days?\b|my |his |her )/gi, '$1 xon ')
        .replace(/^(.*?)\b(?:a )?long(?: time)? ago\b,?/i, function (m, h) { return h.trim() ? h + 'formerly' : 'formerly '; })
        .replace(/\b(rain|snow|wind|cloud)y (day|morning|night|afternoon|weather)s?\b/gi, '$2 of $1').replace(/\bwithout any (?=[a-z])/gi, 'without ').replace(/\bwithout help\b/gi, 'without helping')
        .replace(/( ago, (?:he|she|it|they|I|we|you)) looked ([a-z]+)(?=[.!?]*\s*$)/gi, '$1 seemed $2').replace(/\b(looked|looks|look) ([a-z]+) (?=(?:two|three|four|five|six|seven|eight|nine|ten|\d+|a few|a) (?:minutes?|hours?|days?|weeks?|months?|years?) ago)/gi, function (m, v, w) { return ({ looked: 'seemed', looks: 'seems', look: 'seem' })[v.toLowerCase()] + ' ' + w + ' '; })
        .replace(/\bonce upon a time,? (.+?)(?=[.!]*\s*$)/gi, 'formerly $1').replace(/^([^,]+?) once ((?:lived|worked|was|were|had|went|visited|met|saw|knew|thought|wanted|studied|played)\b[^,.]*?)(?=[.!]*\s*$)/i, '$1 formerly $2')
        .replace(/^(\s*)once (?=(?:the |my |your |his |her |our |their )?[a-z]+ [a-z']+)([^,]+), (?!there)/i, '$1after $2, ').replace(/ once ((?:the |my |your |his |her |our |their )?[a-z]+ (?:[a-z]+ed|came|went|got|was|is|gets|comes|goes|arrives?|finish(?:es)?|starts?|had|have|sang|left|ate|began)\b)/gi, ' after $1')
        .replace(/\bby the time (?=(?:the |my |your |his |her |our |their )?[a-z]+ [a-z']+)/gi, 'before ').replace(/\bas long as (?=(?:I|you|he|she|it|we|they|the [a-z]+|my [a-z]+|xnm[a-z0-9]*|[A-Z][a-z]+) [a-z']+)/g, 'while ')
        .replace(/^(\s*)(last|next|this) (sunday|monday|tuesday|wednesday|thursday|friday|saturday|weekend|week|month|year|night|spring|summer|autumn|fall|winter|morning|afternoon|evening),? (?!i?s\b|was\b|will\b)([^,]+?)(?=[.!]*\s*$)/i, '$1$4 $2 $3')
        .replace(/\bat (one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|\d+) (?=every (?:morning|day|night|evening|afternoon)|(?:yesterday|tomorrow|this|last) ?|in the (?:morning|afternoon|evening)|on )/gi, "at $1 o'clock ")
        .replace(/\bhas no (?=[a-z]+ [a-z]+)/gi, 'does not have ').replace(/\bmiss(ed|es)? (my|his|her|our|their|the) (station|stop|exit)\b/gi, function (m, e, p, n) { return 'pass' + (e || '') + ' ' + p + ' ' + n; })
        .replace(/\b((?:i|he|she|we|they|you|my \w+|his \w+|her \w+) (?:am|is|are|was|were|turned)) (one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety)(?=[.,!?]|$| and | when )/gi, '$1 $2 years old')
        .replace(/\b(have|has|had)( never|n't| not| ever)? been abroad\b/gi, '$1$2 gone abroad').replace(/\b(my|his|her|our|their|your) (\w+)'s (wedding|birthday|house|room|car|party|school|office|shop|name|mother|father|brother|sister|book|phone|desk|dog|cat)\b/gi, "$1 $2's $3")
        .replace(/^(\s*)((?:this|that|the|my|his|her|our|their|your) \w+|it|he|she|they|I|we) (is|was|are|am|were) ([a-z]+ (?:in|on|at|during|before|after|by) [a-z ]+?),? but (?!it |he |she |they |i |we |the |my |his |her )([a-z]+ (?:in|on|at|during|before|after|by) [a-z ]+?)(?=[.!]|$)/i, '$1$2 $3 $4, but $2 $3 $5')
        .replace(/^(.*?\b(I|he|she|we|they|you|[A-Z][a-z]+) (?:said|thought|promised)(?: that)? (?:I|he|she|we|they|you|it) (?:would|will) ([a-z][a-z ]*?)), but (I|he|she|we|they|you|it) (didn't|did not)(?=[.!]*\s*$)/i, '$1, but $4 $5 $3')
        .replace(/\bcan (still )?make it(?=[.!?]|$| to)/gi, function (m, a) { return 'can ' + (a || '') + 'arrive in time'; }).replace(/\bon (?:your|my|his|her) (left|right)(?=[.,!?]|$)/gi, 'on the $1').replace(/\ba (?:little|bit) (louder|faster|slower|earlier|later|longer|harder|closer)\b/gi, '$1')
        .replace(/\b(the (?:\w+est|most \w+)(?: \w+)?) of the (two|three|four|five|six|seven|eight|nine|ten)(?=[.,!?]|$)/gi, function (m, a, b) { return a + (/most \w+$/i.test(a) ? ' one' : '') + ' of ' + b + ' people'; }).replace(/\bthe most ([a-z]+) (?=in (?:the|my|our|his|her|this|japan|xnm))/gi, 'the most $1 one ')
        .replace(/\b(is|are|was|were|am) less ([a-z]+) than\b/gi, '$1 not as $2 as').replace(/\ba (?:little|bit) more (?=[a-z]+ than)/gi, 'slightly more ')
        .replace(/\bwhich one (?=(?:you|he|she|i|we|they|is|are|do|does|did|was) )/gi, 'what ').replace(/\bthan (?:it|he|she|they|i|we) (?:was|were|is|are|did|does|do) (yesterday|today|last (?:week|month|year|night|time)|before|ten years ago)\b/gi, 'than $1')
        .replace(/\bany (help|money|time|food|water|trouble|advice|information)\b/gi, '$1').replace(/\b(my|your|his|her|their|our) (stomach|head|back|leg|foot|feet|tooth|throat|arm|knee|neck|shoulder|finger|eyes?|ears?) (?:hurts?|aches?|is hurting|are hurting)\b/gi, '$1 $2 is painful').replace(/\b(my|your|his|her|their|our) (stomach|head|back|leg|foot|feet|tooth|throat|arm|knee|neck|shoulder|finger|eyes?|ears?) (?:hurt|ached)(?=[.,!?]|$)/gi, '$1 $2 was painful')
        .replace(/^(\s*)([^,]+?) (is|are|was|were|am) ((?:very |quite |too |not )?[a-z]+) but ((?:very |quite |too |not |also )?[a-z]+)(?=[.!?]*\s*$)/i, function (m, sp, su, be, a, b) {
          var an = a.split(' ').pop(), bn = b.split(' ').pop();
          if (!findAdj(an.toLowerCase()) || !findAdj(bn.toLowerCase()) || /^(it|there|that)$/i.test(bn)) return m;
          var pr = /^(i|he|she|it|we|you|they)$/i.test(su) ? su : /^xnm/i.test(su) ? su : be === 'are' || be === 'were' ? 'they' : /\b(man|woman|boy|girl|teacher|mother|father|sister|brother|friend|son|daughter)$/i.test(su) ? 'he' : 'it';
          return sp + su + ' ' + be + ' ' + a + ', but ' + pr + ' ' + be + ' ' + b;
        })
        .replace(/^(\s*)only ((?:the |my |your |his |her |our |their |xnm)?[a-z0-9]+(?: people| person| students?| children| men| women)?) (?=(?:is|are|was|were|can|will|has|have|did|does|do|knows?|came|comes?|went|goes|likes?|[a-z]+ed|[a-z]+s|ate|saw|said|knew|made|got|took|won|ran|speaks?)\b)/i, '$1$2 only ')
        .replace(/^(\s*)even ((?:the |my |your |his |her |our |their |a |xnm)?[a-z0-9]+) (?=(?:is|are|was|were|can|will|has|have|did|does|do|knows?|came|comes?|went|[a-z]+ed|[a-z]+s|ate|saw|said|knew|made|got|took|won|ran)\b)/i, '$1$2 also ')
        .replace(/\b(I|you|he|she|it|we|they|xnm\w+) (can|will|could|would|has|have|had|did|does|is|are|was|were )? ?even (?!though|if|when|more|better)(?=[a-z])/gi, function (m, a, b) { return a + (b ? ' ' + b.trim() : '') + ' also '; })
        .replace(/^(\s*(?:please )?)reply(?= (?:by|to|soon|as)\b|[.!]|$)/i, '$1answer').replace(/ in total(?=[?.!]|$)/i, '').replace(/\b(table|room|seat|ticket|reservation)s? for (two|three|four|five|six|seven|eight)(?=[?.!,]|$)/gi, '$1 for $2 people').replace(/\bthe nearest\b/gi, 'the closest')
        .replace(/^(\s*)hardly (?:anyone|anybody) /i, '$1almost nobody ').replace(/^(\s*)(?:nobody|no one) (?:but|except) ((?:my |the )?\w+) /i, '$1$2 only ').replace(/\bnever (\w+) anything but (?=[a-z])/gi, 'only $1 ').replace(/^(\s*)(\w+) (?:himself|herself|myself|yourself|themselves|ourselves) (?=(?:said|did|made|wrote|went|came|knows?|told|is|was)\b)/i, '$1$2 ')
        .replace(/\bthan any other (?=[a-z])/gi, 'than all other ')
        .replace(/^(\s*)which of (these|those|them|you)( [a-z]+)? (is|are|do|does|did|can|will|was) ([^?]*)/i, '$1which $4 $5 among $2')
        .replace(/^(\s*)the first time (?:that )?((?:I|he|she|we|they|you|the \w+|my \w+) [^,]+), /i, '$1when $2 for the first time, ')
        .replace(/^(\s*)the first thing (I|he|she|we|they) did was (?:to )?([^.!?,]+)/i, '$1$2 did $3 first').replace(/^(\s*)first(?:ly)?(?: of all)?,? (?=(?:I|you|he|she|we|they|it|let|open|close|please|wash|cut|put|take|go|turn|mix|read|write|make|add|clean|look|the|my) )([^.!?,]+)/i, '$1$2 first')
        .replace(/\b(colou|favou|neighbou|humou|hono|behaviou|labou|flavou)r(?=s?\b|ite|ful|able|hood|ing\b|ed\b)/gi, function (m, a) { return /ou$/i.test(a) ? a.slice(0, -1) + 'r' : m; }).replace(/\b(cent|theat|lit|met)re(s?)\b/gi, '$1er$2').replace(/\b(travel|cancel)l(ed|ing|er|ers)\b/gi, '$1$2').replace(/\bgrey\b/gi, 'gray').replace(/\b(real|apolog|organ|recogn|critic)is(e|es|ed|ing)\b/gi, '$1iz$2')
        .replace(/\b(?:is|are|am) worth (?=\w+ing\b)/gi, function (m) { return /^is/i.test(m) ? 'has value for ' : 'have value for '; }).replace(/\b(?:was|were) worth (?=\w+ing\b)/gi, 'had value for ')
        .replace(/\b(?:walked|came|got|ran|went|stepped) out of (?=(?:the|a|my|his|her|their|our) (?:room|house|building|office|classroom|car|store|shop|station|hotel|hospital|train|bus)\b)/gi, 'left ').replace(/\b(?:walk|come|get|run|go|step) out of (?=(?:the|a|my|his|her|their|our) (?:room|house|building|office|classroom|car|store|shop|station|hotel|hospital|train|bus)\b)/gi, 'leave ')
        .replace(/\binto (two|three|four|five|six|eight|ten|many|small|several) pieces\b/gi, 'into $1 parts').replace(/\bso (much|many) (\w+) that (?=(?:I|you|he|she|it|we|they|the|my)\b)/gi, function (m, a, b) { return (/^much$/i.test(a) ? 'very much ' : 'very many ') + b + ', so '; })
        .replace(/\b(I|you|he|she|we|they|to|should|must|can|will) (don't |do not |never |often |always |usually |sometimes )?exercise\b(?! (?:your|my|his|her|the|control|power))/gi, '$1 $2do exercise').replace(/\b(What time) should I leave (home|the house|here) to be on time\?/i, 'If I leave $2 at what time, am I not late?')
        .replace(/\b(is|are|am|was|were|be) (always |never |usually |not )?on time\b/gi, function (m, v, a) { a = a || ''; v = v.toLowerCase(); if (a === 'not ') return (v === 'was' || v === 'were' ? 'did not arrive' : v === 'is' ? 'does not arrive' : 'do not arrive') + ' without delaying'; return a + (v === 'is' ? 'arrives' : v === 'was' || v === 'were' ? 'arrived' : 'arrive') + ' without delaying'; }).replace(/\b(arrives?|arrived|came|come|comes|got here|started?|starts|finished|left) on time\b/gi, '$1 without delaying')
        .replace(/\bbusy with work\b/gi, 'busy with the job').replace(/\bturn(ed|s|ing)? down the (tv|television|radio|music|volume|sound) a (?:little|bit)\b/gi, 'turn$1 down the $2').replace(/\bwho that (man|woman|person|boy|girl|guy|lady) (is|was)\b/gi, 'who the $1 $2').replace(/\bpil(ing|ed|es?) up\b/gi, function (m, a) { return { ing: 'accumulating', ed: 'accumulated', es: 'accumulates', e: 'accumulate' }[a.toLowerCase()]; }).replace(/\b(come|comes|came) in first\b/gi, function (m, a) { return { come: 'win', comes: 'wins', came: 'won' }[a.toLowerCase()]; })
        .replace(/^what else (?=\w)/i, 'What other thing ').replace(/^who else (?=\w)/i, 'What other person ').replace(/^where else (did|do|does|can|will|should) ([a-z]+(?: [a-z]+)?) go\??$/i, 'What other place $1 $2 visit?').replace(/^((?:so )?how (?:much|many|often|long)\b.*\S) (?:a|per) (day|week|month|year)\??$/i, '$1 every $2').replace(/^how late (is|are) (.+?) open\b/i, 'Until what time $1 $2 open')
        .replace(/^how come (i|you|he|she|it|we|they) (am|is|are|was|were|can|can't|didn't|don't|doesn't|won't) (.+)$/i, 'Why $2 $1 $3').replace(/^how come (you|we|they|i) /i, 'Why do $1 ').replace(/^why not\?$/i, 'Why?')
        .replace(/^(i|you|he|she|we|they)\b(.*?) whether to (?=[a-z]+)/i, '$1$2 whether $1 should ').replace(/ whether to (?=[a-z]+)/i, ' whether I should ')
        .replace(/\b(was|were|been|is|are) put off\b/gi, '$1 postponed').replace(/\b(have|has|had) ((?:only )?(?:one|two|three|four|five|six|seven|eight|nine|ten|\d+|a few) \w+) left\b/gi, '$1 $2').replace(/([a-z]) so (i|you|he|she|it|we|they) (?:wouldn't|would not) (?=[a-z]+)/gi, '$1 so that $2 do not ').replace(/\bso that (i|you|he|she|it|we|they) (?:won't|wouldn't|will not|would not|don't|didn't|do not|did not) (?=[a-z]+)/gi, 'as $1 do not ').replace(/^(i|you|he|she|it|we|they) ((?!.*\b(?:decid|promis|told|tell|ask|warn|tri|try|chose|agree|want|careful|seem)).*?),? (?:so as |in order )?not to (?=[a-z]+)/i, '$1 $2 as $1 do not ').replace(/\b(finish(?:ed)?|do|did|start(?:ed)?) (the|my|his|her|our|their|this) work\b/gi, '$1 $2 job')
        .replace(/\b(any|some|no|much|little) ([a-z]+) left (?=(?:in|on|at)\b)/gi, '$1 $2 ').replace(/\bcalms me down\b/gi, 'makes me calm').replace(/\bcalm(s|ed)? (him|her|us|them|you) down\b/gi, function (m, a, b) { return ({ s: 'makes ', ed: 'made ' }[a] || 'make ') + b + ' calm'; })
        .replace(/\bnot as (\w+) (today|now|this (?:week|month|year)) as (?:it was )?(yesterday|before|last (?:week|month|year))\b/gi, 'not as $1 as $3 $2').replace(/\bwith (the|my|his|her) (window|door|light|lights|tv|television|radio|curtains?|eyes|mouth) (open|closed|shut|on|off)\b/gi, function (m, d, n, st) { return 'and did not ' + { open: 'close', closed: 'open', shut: 'open', on: 'turn off', off: 'turn on' }[st.toLowerCase()] + ' ' + d + ' ' + n; })
        .replace(/\btake care not to\b/gi, 'be careful not to').replace(/\btake care to (?=[a-z])/gi, 'be sure to ')
        .replace(/\b(around|about) (?=(?:(?:one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)(?: thirty|(?: o'clock))?|\d{1,2}(?: o'clock)?)(?:$| (?:in|on|every|and|to|this|today|tomorrow|tonight|yesterday)\b))/gi, function (m, w, at, all) { return /\b(?:at|from|until|by|is|was|be|are|were|for|cost|costs|have|has|had|after|before)\s*$/i.test(all.slice(0, at)) ? m : all.slice(0, at).trim() ? 'at about ' : 'about '; })
        .replace(/\bthe one who\b/gi, 'the person who').replace(/\b(?:the )?one (?=(?:that|which) (?:is|isn't|was|wasn't|has|looks|can|i|you|he|she|we|they)\b)/gi, 'the thing ').replace(/^(?:then|now|well|okay|ok|so),? (?=let's\b|let us\b)/i, '')
        .replace(/^(sounds|looks|smells|tastes) (?=[a-z]+$)/i, 'It $1 ').replace(/^what (?:are|is) your plans? for /i, 'What do you plan to do on ')
        .replace(/^((?:i|you|we|they|he|she|it|have|has|had|did)\b(?:(?!\bthe day\b|\blong\b|\bnever\b|\bnight\b|\bday\b).)*?) before$/i, '$1 formerly')
        .replace(/\bnever (.*?) before$/i, 'never $1').replace(/^(when|what time) (will|can|are|do|would|could) (you|he|she|they|we|i) (?:going to )?be back\b/i, '$1 $2 $3 return').replace(/^(.+), so do (it|that|this)\b(.*)$/i, 'Because $1, do $2$3')
        .replace(/^(what|who|which [a-z]+|how (?:many|much) [a-z]+|how) (am|are|is) (i|you|he|she|it|we|they) going to (?=(?:order|cook|drink|plan|work|answer|name|call|dress|paint|study|show|visit|name|use|watch|change|help|wear|dance|talk|play|bake|cut|book|ship|cost|spend|need|start|stop|sell)\b)/i, '$1 will $3 ')
        .replace(/^got it\b[.!]?$/i, 'I understand').replace(/\bmuch (?=(?:faster|better|earlier|later|harder|slower|longer|sooner|louder|higher)\b(?! than))(?=[a-z]+$)/gi, '').replace(/\b(i|you|he|she|we|they) did (terribly|badly|poorly)\b/gi, '$1 failed')
        .replace(/\b(is|are|am|was|were|'re|'s|'m) so ([a-z]+)$/i, '$1 very $2').replace(/\beven (?=(?:on|in|at|when) )/gi, 'also ').replace(/^(it(?:'s| is)) (my|your|his|her|our|their) turn (?=(?:next|this) time$|now$|today$)/i, function (m, a, b) { return b + ' turn comes '; }).replace(/\bfor a living\b/gi, 'as a job')
        .replace(/\b((?:that|this|it|anything|everything|either|water|tea|coffee)(?:'s| is| was| would be)) fine\b/gi, '$1 okay').replace(/^(.*\b(?:one|son|daughter|brother|sister|boy|girl|child|kid|baby)) is ([a-z]+) and (.*\b(?:one|son|daughter|brother|sister|boy|girl|child|kid|baby)) is ([a-z]+)$/i, function (m, a, b, c, d) { return NUMWORDS[b.toLowerCase()] !== undefined && NUMWORDS[d.toLowerCase()] !== undefined ? a + ' is ' + b + ' years old and ' + c + ' is ' + d + ' years old' : m; })
        .replace(/\b(i(?:'m| am)|we(?:'re| are)|he(?:'s| is)|she(?:'s| is)) (almost |nearly )?done$/i, function (m, a, b) { var p = a.replace(/'m|'re|'s| am| are| is/i, ''); return p + (/^(he|she)$/i.test(p) ? ' has ' : ' have ') + (b || '') + 'finished'; }).replace(/^what did (you|he|she|they|i|we) just (say|do|see|hear|eat)$/i, 'What did $1 $2 now')
        .replace(/\blooked$/i, 'saw')
        .replace(/^please (open|close|clean|warm|dry|empty|cool) (?=[a-z]+$)/i, 'please $1 the ')
        .replace(/^there (?:are|is) too (many|much) ([a-z]+)$/i, 'too $1 $2 exist').replace(/^there (?:are|is) too (many|much) ([a-z]+)(?=, )/i, 'too $1 $2 exist').replace(/^there (?:were|was) too (many|much) ([a-z]+)/i, 'too $1 $2 existed')
        .replace(/\bi(?:'d| would) (?:love|like) to$/i, 'I want that').replace(/^what time shall\b/i, 'What time should').replace(/\b(will|'ll|can|could|to|please|did|would) text (you|me|him|her|us|them)\b/gi, '$1 send $2 a message').replace(/^text (me|him|her|us|them)\b/i, 'Send $1 a message').replace(/\btexted (you|me|him|her|us|them)\b/gi, 'sent $1 a message')
        .replace(/\bsorry to keep you waiting\b/i, 'Sorry, I made you wait').replace(/\bsorry to have kept you waiting\b/i, 'Sorry, I made you wait').replace(/\b(get|gets|got) (here|there)\b/gi, function (m, a, b) { return { get: 'arrive', gets: 'arrives', got: 'arrived' }[a.toLowerCase()] + ' ' + b; }).replace(/\b(i|we|he|she|they|you) just (arrived|came|finished|woke up|left|ate|heard|started|saw|bought|met)\b/gi, '$1 $2 now').replace(/^([a-z]+) only$/i, 'only $1').replace(/^([a-z]+) only, sorry$/i, 'Sorry, only $1').replace(/\b(have|got) (any|some|no) change$/i, '$1 $2 small money')
        .replace(/^([a-z]+)(?= (?:is|was|isn't|wasn't) )/i, function (m) { var w = m.toLowerCase(); return baseVerb(w) && !findNoun(w) && !findAdj(w) && !PRONOUNS[w] && !DETERMINERS[w] && !WH[w] ? conjEn(w, 'ing') : m; }).replace(/\b(?:at )?(?:around|about) (noon|midnight)\b/gi, function (m, a) { return a.toLowerCase() === 'noon' ? 'at about 12' : m; })
        .replace(/^(?:sure|great|okay|alright), (?=(?:i|we|he|she|they|you|that)\b)/i, 'Of course, ')
        .replace(/\b(is|was|'s|be) too much$/i, '$1 too many')
        .replace(/\b(is|was|came|finished|be) (?:the )?((?:thir|four|fif|six|seven|eigh|nin|ten|eleven|twelf)(?:d|th)|second|third)$/i, function (m, a, b, at, all) { return a + ' the ' + b + (/^(?:i|you|he|she|we|they)\b/i.test(all) ? ' person' : ' thing'); })
        .replace(/\b(page|chapter|room|lesson|platform|gate|bus|line|question|track|seat|exit) number (?=[a-z0-9]+)/gi, '$1 ')
        .replace(/^(how (?:many|much)|which(?: one| [a-z]+)?|what (?:size|color|colour|kind)) would (you|he|she|they) like$/i, '$1 do $2 want').replace(/\ba (?:little |bit |little bit )too (?!much|many)/gi, 'slightly too ').replace(/^(?:what time|until what time|how late|until when) (is|are) (.+?) open(?: until| till)?$/i, '$2 $1 open until what hour')
        .replace(/^how many (do|did|does|can|should|will|would) (i|you|he|she|we|they) ([a-z]+)$/i, 'how many things $1 $2 $3')
        .replace(/^(?:the )?work(?= (?:is|was|has|starts|started|ends|ended|begins|began|will|can|gets|got|went|goes)\b)/i, 'the job').replace(/\b(have|has|had|got|find|found|start|started|finish|finished|after|before|of|this|that|more|some|any|no|the) work(?= (?:to do|today|tomorrow|yesterday|now|yet|at|on|in|is|was|early|late|this|next)\b|$)/gi, '$1 job').replace(/\bhave plenty\b(?! of)/i, 'have many things').replace(/^by the way, /i, '')
        .replace(/^((?:on )?(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday|tomorrow|today|tonight|next week|[a-z]+ (?:morning|afternoon|evening)|cash|either one|that time|any day|any time|anytime)) (is|would be|works) (?:fine|good|okay)(?: for me| with me)?$/i, '$1 is okay')
        .replace(/^it(?:'s| is) (?:very |quite |highly |most )?likely (?:that )?(?=[a-z]+ )(?!to )/i, 'Probably ')
        .replace(/\b(than|(?:as|so) [a-z]+ as) (it|he|she|they|you|i|we) (?:looks?|looked|appears?|seems?|seemed)(?=[.!?]*\s*$)/i, function (m, th, a) { return th + ' ' + { it: 'its', he: 'his', she: 'her', they: 'their', you: 'your', i: 'my', we: 'our' }[a.toLowerCase()] + ' appearance'; })
        .replace(/\b(a|an|any|some|the) (more [a-z]+|[a-z]+er|better|worse) ([a-z]+) than (?=[a-z]+)(?!.* (?:is|are|was|were|will|can) )/i, function (m, a, b, c) { var bw = b.toLowerCase().replace(/^more /, ''); return findAdj(bw) && (/^more/i.test(b) || findAdj(bw).deg === 'comp') && findNoun(c) ? a + ' ' + c + ' that ' + (findNoun(c).plural ? 'are ' : 'is ') + b + ' than ' : m; })
        .replace(/\bneither (\w+(?:s|ed)) ([^,.]*?)\bnor (\w+)/i, function (m, a, x, b) { var va = findVerb(a.toLowerCase()), vb = findVerb(b.toLowerCase()); if (!va || !vb || !/^(s|past)$/.test(va.form)) return m; var d = va.form === 's' ? 'does not ' : 'did not '; return d + va.lemma + ' ' + x + 'and ' + d + vb.lemma; })
        .replace(/(?<=\w )both (\w+) ([^,.]*?)\band (\w+)\b/i, function (m, a, x, b) { var va = findVerb(a.toLowerCase()), vb = findVerb(b.toLowerCase()); return va && vb && /^(s|past)$/.test(va.form) && /^(s|past)$/.test(vb.form) && !(findNoun(a.toLowerCase()) && findNoun(b.toLowerCase()) && !/s$/.test(a)) && !/^(his|hers|this|sides|parents|hands|men|women)$/i.test(a) ? a + ' ' + x + 'and ' + b : m; })
        .replace(/^(?!.*\b(?:right|turn|turned|both)\b)(.*\w) and (then )?left(?=[.!?]*\s*$)/i, '$1 and $2departed')
        .replace(/\b(better|worse|[a-z]+er|(?:more|less) [a-z]+) ((?:at|in) (?!the world)(?:the |his |her |my )?[a-z]+) than ([^,.!?]+)/i, function (m, a, p, y) { var w = a.toLowerCase().replace(/^(more|less) /, ''); return findAdj(w) && (/ /.test(a) || findAdj(w).deg === 'comp') ? a + ' than ' + y + ' ' + p : m; })
        .replace(/\b(i|you|he|she|we|they|\w+)(?:'d| would) rather (\w+)([^,.!?]*?) than (\w+)(?=[ .!?]|$)/i, function (m, x, v, o, u) { var a = findVerb(v.toLowerCase()), b = findVerb(u.toLowerCase()); if (!a || !b || a.form !== 'base' || b.form !== 'base') return m; return x + ' ' + (/^(i|you|we|they)$/i.test(x) ? 'like ' : 'likes ') + conjEn(a.lemma, 'ing') + o + ' more than ' + conjEn(b.lemma, 'ing'); })
        .replace(/\b(stay|stays|stayed|staying) up (late|until|till)\b/gi, function (m, v, l) { return { stay: 'go', stays: 'goes', stayed: 'went', staying: 'going' }[v.toLowerCase()] + ' to bed ' + (l.toLowerCase() === 'late' ? 'late' : 'after'); })
        .replace(/\bto be so (?=[a-z]+[.!?]*\s*$)/i, 'to be very ')
        .replace(/\b(was|were) (\w+ed) and put (?=in|into|on|to)/i, '$1 $2 and sent ')
        .replace(/\b(was|were) (\w+ed)\b([^,.!?]*?) and \1 (?=\w+(?:ed|nt|en)\b)/i, '$1 $2$3 and ')
        .replace(/\bset(s|ting)? the table\b/gi, function (m, e) { return (e === 's' ? 'prepares' : e ? 'preparing' : 'prepare') + ' the table'; })
        .replace(/\bas (many|much)( [a-z]+)? as (you|i|he|she|they|we) (?:like|likes|liked)\b/i, function (m, a, n, p) { return 'as ' + a + (n || '') + ' as ' + p + ' ' + (/^(he|she)$/i.test(p) ? 'wants' : 'want'); })
        .replace(/\b(speaks?|spoke|likes?|liked|eats?|ate|has|have|had|plays?|played|teaches|teach|taught|studies|study|studied|bought|sells?|sold) ([a-z ]+?) as well as (?!(?:i|me|you|him|her|us|them|my \w+)\b)([a-z ]+)(?=[.!?]*\s*$)/i, '$1 $2 and $3')
        .replace(/\b(am|is|are|'m|was|were) not used to (?=[a-z]+ing\b|the |my |his |her |this |it\b)/i, function (m, b) { return (/^wa|^we/.test(b) ? 'had' : b === 'is' ? 'has' : 'have') + ' not adapted to '; })
        .replace(/\bthan usual\b/gi, 'than the usual time')
        .replace(/\b(got|gets|get) fired\b/gi, function (m, v) { return { got: 'was', gets: 'is', get: 'be' }[v.toLowerCase()] + ' dismissed'; }).replace(/\b(was|were|been|be) fired(?! (?:at|up|from a))/gi, '$1 dismissed')
        .replace(/^(I|you|he|she|we|they|[A-Z][a-z]+) (was|were) (told|asked|ordered) to (?=[a-z]+)/i, function (m, s, b, v) { return 'someone ' + v + ' ' + ({ i: 'me', he: 'him', she: 'her', we: 'us', they: 'them' }[s.toLowerCase()] || s) + ' to '; })
        .replace(/\bwho did (it|this|that|these|those)\b(?! \w)/gi, 'who xdid $1')
        .replace(/\b(my|a|his|her|your|our) days? off\b/gi, '$1 holiday')
        .replace(/\b(leave|leaves|left) (the|my|his|her|their|our|your) (lights?|tv|television|heater|air conditioner|radio) on\b/gi, function (m, v, d, n) { return (v === 'left' ? 'did' : v === 'leaves' ? 'does' : 'do') + ' not turn off ' + d + ' ' + n; })
        .replace(/\b(is|was|are|were) so (\w+) (yesterday|today|last night|this morning) that\b/gi, '$1 very $2 $3, so').replace(/\b(won't|will not|didn't|did not|doesn't|does not|don't|do not) let (me|him|her|us|them)(?=[.!?]|$)/gi, '$1 allow $2').replace(/^every time (?=(?:I|you|he|she|we|they)\b)/i, 'Whenever ')
        .replace(/\bmention(s|ed|ing)?\b(?! (?:of|to|in)\b)/gi, 'talk$1 about').replace(/\bdonate(s?)\b/gi, 'give$1').replace(/\bdonated\b/gi, 'gave').replace(/\bannounced that\b/gi, 'said that').replace(/\bannounce(s?)\b/gi, 'tell$1').replace(/\bannounced\b/gi, 'told')
        .replace(/\bskip (breakfast|lunch|dinner|supper|meals)\b/gi, 'do not eat $1').replace(/\bskips (breakfast|lunch|dinner|supper|meals)\b/gi, 'does not eat $1').replace(/\bskipped (breakfast|lunch|dinner|supper|meals)\b/gi, 'did not eat $1')
        .replace(/\breminds (me|us|him|her|them) of\b/gi, 'makes $1 remember').replace(/\breminded (me|us|him|her|them) of\b/gi, 'made $1 remember').replace(/\bremind (me|us|him|her|them) of\b/gi, 'make $1 remember')
        .replace(/\balong (?=(?:the|a|this|that) (?:river|road|street|beach|coast|path|shore|lake)\b)/gi, 'beside ').replace(/\b(soaking|soaked|dripping) wet\b/gi, 'very wet').replace(/\ba fortnight\b/gi, 'two weeks').replace(/\ba decade\b/gi, 'ten years').replace(/\bIt took (me|him|her|us|them|you) a while to\b/gi, 'It took $1 some time to')
        .replace(/\b(feel|feels|felt) like (?=\w+ing\b)/gi, function (m, a) { return a === 'felt' ? 'wanted ' : a === 'feels' ? 'wants ' : 'want '; })
        .replace(/\b(?:tends|tend) to (\w+)/gi, 'often $1').replace(/\btended to (?=\w+)/gi, 'often did ').replace(/\bhappened to (?!(?:me|you|him|her|us|them|it|my|the|your|his|this|that|our|their|its|a|an|these|those|xnm[a-z]*)\b)(?=([a-z]+)\b)/g, function (m, w) { return w === 'be' || (findVerb(w) || {}).form === 'base' ? 'did by chance ' : m; })
        .replace(/\b(?:hardly|scarcely) ever\b/gi, 'almost never').replace(/\b(can|could) (?:hardly|barely|scarcely) (?=[a-z]+)/gi, '$1 not well ').replace(/\b(?:hardly|barely|scarcely) (?=(?!ever|any)[a-z]+(?:s|ed)?\b)/g, 'almost not ')
        .replace(/^(after|before|while|by|without|instead of) (\w+ing)\b([^,]*), (?!and |or )(.+?)([.!?]?)$/i, function (m, p, v, o, main, e) { return main.charAt(0).toUpperCase() + main.slice(1) + ' ' + p.toLowerCase() + ' ' + v + o + e; })
        .replace(/\b(can|could|will|would|must|should|may|might|to)( not)? (?:both|either) (?=[a-z]+\b.* (?:and|or) )/gi, '$1$2 ').replace(/\b(than|as) (?:before|it used to be|they used to be|he used to be|she used to be)(?=[.,!?]|$)/gi, '$1 the past')
        // Three years ago, S → S three years ago
        .replace(/^(\s*)((?:[\w-]+ ){1,4}(?:years?|months?|weeks?|days?|hours?|minutes?) ago),? (.+?)(\s*[.!?]*\s*)$/i, '$1$3 $2$4')
        // two hundred・a thousand and five → 200・1005（docs/proposals/037）
        .replace(/\b(?:(?:tens|hundreds|thousands) of )?(?:dozens|hundreds|thousands|millions|billions) of\b/gi, 'many')
        .replace(new RegExp('\\b(?:an? |(?:(?:' + NUM_RE + ')[ -])+)(?:hundred|thousand|million|billion|trillion)\\b(?:(?: and|,)?(?:[ -](?:' + NUM_RE + '|hundred|thousand|million|billion))+\\b)?', 'gi'), function (m) {
          var tot = 0, cur = 0;
          m.toLowerCase().split(/[ ,-]+/).forEach(function (w) {
            if (w === 'a' || w === 'an') cur = 1;
            else if (w === 'hundred') cur = (cur || 1) * 100;
            else if (BIG_EN[w]) { tot += (cur || 1) * BIG_EN[w]; cur = 0; }
            else if (NUMWORDS[w] !== undefined) cur += NUMWORDS[w];
          });
          return String(tot + cur);
        })
        .replace(/\bput on (?=(?:the|a|my|his|her|your|our) (?:table|desk|shelf|floor|bed|chair|wall|counter|top|ground)\b)/gi, 'put onto ')
        .replace(/\b(let|what|who|where|how|here|when)'s\b/gi, function (m, w) { return /^let$/i.test(w) ? 'let us' : w + ' is'; })
        .replace(/\b(\w+)'s\s+(?=(?:an?|the|not|very|so|too|just|always|in|on|at|been|gone|going|(?!wedding|building|painting|meeting|evening|morning|clothing|feeling|ring|king|wing|string|drawing|writing)[a-z]+ing)\b)/gi, '$1 is ')
        .replace(/\b(\w+)'s\b/gi, '$1 xposs').replace(/\b(\w+s)'(?=\s)/gi, '$1 xposs');
    }

    function Cursor(tokens) { this.t = tokens; this.i = 0; }
    Cursor.prototype.peek = function (o) { return this.t[this.i + (o || 0)]; };
    Cursor.prototype.next = function () { return this.t[this.i++]; };
    Cursor.prototype.more = function () { return this.i < this.t.length; };

    // 前置詞 + 名詞。in front of = atute N pukona、instead of = kasolu N suwuka は、名詞を挟む（docs/proposals/033）
    var PREP_AROUND = {};
    if (byW.utuwa) { PREPS.xoutside = 'atute'; PREP_AROUND.xoutside = 'utuwa'; }
    if (byW.pukona) { PREPS.xfront = 'atute'; PREP_AROUND.xfront = 'pukona'; }
    if (byW.kasolu && byW.suwuka) { PREPS.xinstead = 'kasolu'; PREP_AROUND.xinstead = 'suwuka'; }
    function prepEn(p, items) { return [item(PREPS[p])].concat(items, PREP_AROUND[p] ? [item(PREP_AROUND[p])] : []); }
    // 数の範囲: about ten → luwi、more than ten → moli tanute、at least ten → 数 o moli（docs/proposals/033）
    var EN_BOUND = [['no more than', 'max'], ['not more than', 'max'], ['no less than', 'min'], ['not less than', 'min'], ['no fewer than', 'min'], ['at least', 'min'], ['at most', 'max'], ['up to', 'max'],
      ['more than', 'over'], ['less than', 'under'], ['fewer than', 'under'], ['over', 'over'], ['about', 'about'], ['around', 'about'], ['approximately', 'about'], ['roughly', 'about'], ['nearly', 'almost'], ['almost', 'almost']].map(function (r) { return [r[0].split(' '), 'bnd__' + r[1]]; });
    var ABOUT_VERB = /^(talk|talks|talked|talking|think|thinks|thought|thinking|know|knows|knew|speak|speaks|spoke|speaking|hear|heard|worry|worried|dream|dreamed|dreamt|book|books|story|stories|ask|asked|tell|told|learn|learned|care|complain|complained|anything|something|nothing|what|how|move|moved|walk|walked|look|looked|jump|jumped|fly|flew|fight|fought|quarrel|argue|argued|wrote|write|read|movie|article)$/;
    function isNumAt(t, k) {
      if (t[k] === undefined) return false;
      if (/^[0-9]+$/.test(t[k]) || NUMWORDS[t[k]] !== undefined) return true;
      return /^an?$/.test(t[k]) && /^(second|minute|hour|day|week|month|year|hundred|thousand|million|dozen|mile)$/.test(t[k + 1] || '');
    }
    function rewriteEnBounds(tokens, absorbed) {
      if (!byW.luwi || !byW.lese || !byW.tanute) return tokens;
      var out = [];
      for (var i = 0; i < tokens.length; i++) {
        // ten or more people → pa pulu o moli mana
        if (isNumAt(tokens, i) && tokens[i + 1] === 'or' && /^(more|less|fewer)$/.test(tokens[i + 2] || '')) { absorbed.push('or', tokens[i + 2]); out.push(tokens[i + 2] === 'more' ? 'bnd__min' : 'bnd__max', tokens[i]); i += 2; continue; }
        var hit = null;
        for (var b = 0; b < EN_BOUND.length && !hit; b++) if (EN_BOUND[b][0].every(function (x, k) { return tokens[i + k] === x; }) && isNumAt(tokens, i + EN_BOUND[b][0].length)) hit = EN_BOUND[b];
        if (!hit || /^(about|around|over)$/.test(tokens[i]) && ABOUT_VERB.test(tokens[i - 1] || '')) { out.push(tokens[i]); continue; }
        absorbed.push.apply(absorbed, hit[0]);
        // for about three hours・at about seven: 範囲の語を前置詞の前に出しておき、期間・時刻の語列ができたら入れる
        if (/^(for|at)$/.test(out[out.length - 1] || '')) out.splice(out.length - 1, 0, hit[1]); else out.push(hit[1]);
        i += hit[0].length - 1;
      }
      return out;
    }
    function mergeEnBounds(t) {
      var out = [];
      for (var i = 0; i < t.length; i++) {
        if (/^bnd__/.test(t[i])) {
          var at = /^(for|at|in|by)$/.test(t[i + 1] || '') ? i + 2 : i + 1;
          if (/^(cal|qty)__/.test(t[at] || '')) { if (at > i + 1) out.push(t[i + 1]); out.push(t[at].slice(0, 5) + boundWords(t[i].slice(5), t[at].slice(5).split('_')).join('_')); i = at; continue; }
          if (at > i + 1) { out.push(t[i + 1], t[i]); i++; continue; }
        }
        out.push(t[i]);
      }
      return out;
    }

    function numberFrom(cur) {
      var tok = cur.peek();
      if (tok === undefined) return null;
      if (/^[0-9]+$/.test(tok)) { cur.next(); return parseInt(tok, 10); }
      if (NUMWORDS[tok] !== undefined) {
        var v = NUMWORDS[tok]; cur.next();
        var nx = cur.peek();
        if (v >= 20 && NUMWORDS[nx] !== undefined && NUMWORDS[nx] < 10 && NUMWORDS[nx] > 0) { v += NUMWORDS[nx]; cur.next(); }
        return v;
      }
      return null;
    }

    function startsNP(tok) {
      if (!tok) return false;
      return !!(/^(cal|bnd)__/.test(tok) || /^frac__/.test(tok) || DETERMINERS[tok] || PRONOUNS[tok] || POSSESSIVES[tok] || /^[0-9]+$/.test(tok) || NUMWORDS[tok] !== undefined ||
        WH[tok] === 'wata' || tok === 'many' || tok === 'some' || findNoun(tok) || findAdj(tok) || tok === 'most');
    }

    ['mine:mi', 'yours:tu', 'ours:misu', 'theirs:lisu', 'hers:li'].forEach(function (x) { x = x.split(':'); if (!PRONOUNS[x[0]] && !findNoun(x[0])) PRONOUNS[x[0]] = x[1]; });
    PRONOUNS.xself = 'selu';
    POSSESSIVES.xwhose = 'kua'; PRONOUNS.xwho = 'kua'; PRONOUNS.xwhat = 'wata'; PRONOUNS.xgap = 'ta'; PRONOUNS.xsubj = 'li';
    var NOM_EN = { i: 1, he: 1, she: 1, we: 1, they: 1, you: 1, it: 1 };
    function noRel(items) { var h = byW[items[items.length - 1].w]; return !!(h && h.name); }
    function finiteAt(t, k) {
      var x = t[k], p = t[k - 1];
      if (BE[x] || MODALS[x] || x === 'has' || x === 'does' || x === 'did') return true;
      if (p === 'to' || PREPS[p] || DETERMINERS[p] || POSSESSIVES[p] || MODALS[p] || AUX_START[p] || BE[p]) return false;
      var v = findVerb(x);
      return !!(v && (v.form === 'past' || v.form === 's') && !findNoun(x) && !findAdj(x));
    }
    // 名詞のあとの関係節（who・that・which・where、省略も）。節の終わりは、主語なら次の定動詞の前、それ以外は文の終わり
    function headIsNoun(x) { return !!(x && findNoun(x) && !findVerbOnly(x)); }
    function enTimeWord(x) { return /^(yesterday|today|last|for|on|in|when|before|after)$/.test(x || ''); }
    function relEn(cur, start, inv, free) {
      var t = cur.t, at = cur.i, r = t[at], zero = false, from = at + 1;
      if (!r) return null;
      var marked = r === 'who' || r === 'whom' || r === 'that' || r === 'which' || r === 'where' || r === 'whose';
      if (!marked) {
        var before = start > 0 ? findVerb(t[start - 1]) : null;
        var nameN = findNoun(r);
        if (!free && !((start === 0 || headIsNoun(t[at - 1]) && clauseStartsAt(t, at)) && (POSSESSIVES[r] || DETERMINERS[r])) && !(NOM_EN[r] || (nameN && nameN.noun !== false && nameN.e.name)) || (!free && before && /^(tell|ask|give|show|teach|send|buy|bring|make|call|find|think|say)$/.test(before.lemma))) return null;
        zero = true; from = at;
      }
      if (!t[from]) return null;
      var subjRel = !zero && r !== 'where' && r !== 'whose' && r !== 'whom' && (BE[t[from]] || MODALS[t[from]] || AUX_START[t[from]] || (findVerb(t[from]) && !NOM_EN[t[from]] && !DETERMINERS[t[from]] && !(findNoun(t[from]) && findNoun(t[from]).e.name)));
      var end = t.length, k = from;
      if (!subjRel) { var sc = new Cursor(t.slice(from)); if (!parseNP(sc, { notes: [] }) || !sc.i) return null; k = from + sc.i; }
      if (!t[k] || !(BE[t[k]] || MODALS[t[k]] || AUX_START[t[k]] || findVerb(t[k]) || findAdv(t[k]))) return null;
      while (k < t.length && (BE[t[k]] || MODALS[t[k]] || AUX_START[t[k]] || t[k] === 'not' || (findAdv(t[k]) && !findVerb(t[k])))) k++;
      if (start === 0) {
        end = -1;
        for (var q = Math.max(k, from + 1); q < t.length; q++) if (q > k - (BE[t[k - 1]] ? 1 : 0) && finiteAt(t, q)) { end = q; break; }
        if (end < 0 && inv) end = t.length;
        if (end < 0) return null;
      }
      var body = t.slice(from, end), tmp = [];
      // the book you gave me → you gave to me（docs/proposals/037）
      var dv = !subjRel && r !== 'where' && body[k - from] ? findVerb(body[k - from]) : null;
      if (dv && /^(give|send|show|lend|tell|teach|bring|buy|make)$/.test(dv.lemma) && OBJECT_PRONOUNS[body[k - from + 1]] && (k - from + 2 === body.length || enTimeWord(body[k - from + 2]))) body.splice(k - from + 1, 0, /^(buy|make)$/.test(dv.lemma) ? 'for' : 'to');
      if (subjRel) body = ['xsubj'].concat(body);
      else if (PREPS[body[body.length - 1]] && r !== 'where') body.push('xgap');
      else if (r === 'where') body = body.concat(['at', 'xgap']);
      if (r === 'whose') { var whSub = translateEnTokens(['his'].concat(body), false, tmp, {}); if (!whSub || !whSub.verb || whSub.extra && whSub.extra.length) return null; if (whSub.aspect === 'prog') whSub.aspect = null; cur.i = end; return { items: [item('ta')].concat(generate(whSub)), notes: tmp }; }
      var sub = translateEnTokens(body, false, tmp, {});
      if ((!sub || sub.object && PREPS[body[k - from + 1]]) && !subjRel && body.indexOf('xgap') < 0) {
        tmp = [];
        body.splice(k - from + 1, 0, 'xgap');
        sub = translateEnTokens(body, false, tmp, {});
      }
      if (sub && sub.passive) tmp.push('〔by〕');
      if (sub && sub.aspect === 'prog') sub.aspect = null;
      if (!sub || !sub.verb || (sub.extra && sub.extra.length)) return null;
      if (!subjRel && body.indexOf('xgap') < 0) {
        if (sub.object || sub.complement) return null;
        if (sub.verb === 'koso' && byW.meko) sub.verb = 'meko';
        sub.object = [item('ta')];
      }
      cur.i = end;
      return { items: [item('ta')].concat(generate(sub)), notes: tmp };
    }
    // give Tom a book のように、物の名詞句がもう1つ続く動詞のすぐあとでは、名詞どうしをつながない
    function DITRANS_BEFORE(cur, start) {
      var v = start > 0 ? findVerb(cur.t[start - 1]) : null;
      return !!v && /^(give|show|tell|teach|send|buy|bring|make|lend|write|read|sell|ask|pay|offer|pass|cook|find|get|call)$/.test(v.lemma);
    }
    // 名詞句。返り値 { items, plain } か null
    var GER_AFTER47 = {}; 'stop stopped quit enjoy enjoyed avoid avoided finish finished start started begin began practice hate hated'.split(' ').forEach(function (x) { GER_AFTER47[x] = 1; });
    // 名詞を前から飾る動詞の形（docs/proposals/051）
    // the sleeping baby = pepa ta li neo、a waiting room = wetona luma（動名詞 + 名詞）、the broken window = winuta ta somena pasu puleko ta
    var ING_SELF = splitSet('sleep run cry smile walk stand sit laugh work dance play sing die live shout talk bark swim fly jump drown travel wait win grow scream suffer burn fall rise shine flow melt sink blow remain follow speak');
    var ING_PURPOSE = splitSet('room area pool machine board stick boat pass school test exam lesson class bag method suit wheel company department skill hours hour district license licence shoes shoe pot pan paper ticket match time place trip habit desk table hall ground plan style speed ability contest equipment tool tools gloves lane cost costs staff list season center centre club partner instructor teacher');
    var PP_SELF = { fallen: 'fall', risen: 'rise', grown: 'grow', retired: 'retire', escaped: 'escape', drowned: 'drown', decayed: 'decay', married: 'marry', sunken: 'sink', withered: 'wither', died: 'die' };
    var PP_SKIP = splitSet('beaten mistaken advanced learned skilled united supposed given born used had been done made said got gone called left');
    function splitSet(t) { var o = {}; t.split(' ').forEach(function (x) { o[x] = 1; }); return o; }
    function attrVerb(t, i) {   // t[i] が名詞の前の動詞の形なら { pre } か { post }
      var tok = t[i], v = findVerb(tok);
      if (!v || v.form === 'base' || BE[tok] || AUX_START[tok] || MODALS[tok]) return null;
      var h = i + 1;
      while (t[h] && findAdj(t[h]) && !findNoun(t[h])) h++;
      if (!t[h] || PRONOUNS[t[h]] || DETERMINERS[t[h]] || PREPS[t[h]] || !findNoun(t[h]) || findNoun(t[h]).e.name) return null;
      while (t[h + 1] && !findNoun(t[h]).plural && findNoun(t[h + 1]) && !findVerb(t[h + 1]) && !PREPS[t[h + 1]] && !PRONOUNS[t[h + 1]] && !findAdv(t[h + 1]) && !DETERMINERS[t[h + 1]]) h++;
      var head = findNoun(t[h]), living = isAnimate([item(head.e.w)]);
      if (v.form === 'ing') {
        if (own(ING_PURPOSE, t[h]) && !(living && own(ING_SELF, v.lemma)) && !(v.lemma === 'talk' || v.lemma === 'burn')) return { pre: [item(v.e.w + 'na', { gerund: v.e.w })] };
        if (own(ING_SELF, v.lemma) && (living || /^(burn|fall|rise|shine|flow|melt|sink|blow|remain|follow|fly|talk|live|run|grow)$/.test(v.lemma))) return { post: [item('ta'), item('li'), item(v.e.w)] };
        return null;
      }
      if (own(PP_SKIP, tok) || /s$/.test(tok) && !/^(was|lost)$/.test(tok)) return null;
      if (own(PP_SELF, tok)) return { post: [item('ta'), item('li'), item('pasu'), item(v.e.w)] };
      return { post: [item('ta'), item('somena'), item('pasu'), item(v.e.w), item('ta')] };
    }
    function parseNP(cur, ctx) {
      var start = cur.i, postRel = [];
      var items = [];
      var sawHead = false;
      var plural = false;
      var hasQuant = false;
      var ordinalNum = null;
      var sawDet = false;
      var sawFrac = false;
      var headTokEn = null;
      // 前置詞のあとの ~ing（good at playing tennis）は動名詞（docs/proposals/032）
      if (start > 0 && (PREPS[cur.t[start - 1]] || cur.t[start - 1] === 'than' || GER_AFTER47[cur.t[start - 1]]) && cur.peek()) {
        var pg = findVerb(cur.peek());
        if (pg && pg.form === 'ing' && (!findNoun(cur.peek()) || /^(a|the|my|your|his|her|it|him|them|me|us|this|that|nothing|anything)$/.test(cur.peek(1) || '')) && !findAdj(cur.peek())) {
          cur.next();
          items.push(item(pg.e.w + 'na', { gerund: pg.e.w }));
          if (pg.lemma === 'be' && beAdj(cur, items)) return { items: items };
          if (!causeTail(cur, ctx, pg.lemma, items) && cur.peek() && !PREPS[cur.peek()] && startsNP(cur.peek())) { var pgo = parseNP(cur, ctx); if (pgo) items = items.concat(pgo.items); }
          return { items: items };
        }
      }
      while (cur.more()) {
        var tok = cur.peek();
        // this / that / these / those: 名詞や形容詞が続けば限定詞、続かなければ代名詞（iliu・teliu）
        if (DEMONSTRATIVES[tok] && byW[DEMONSTRATIVES[tok]]) {
          var dn = cur.peek(1);
          var isDet = !!(dn && !BE[dn] && !AUX_START[dn] && (findNoun(dn) || findAdj(dn) || dn === 'one' || dn === 'ones' || NUMWORDS[dn] !== undefined || /^[0-9]+$/.test(dn) || (start > 0 || /^(these|those)$/.test(tok) || /(ing|en|wn|rn)$/.test(dn) || own(PP_SELF, dn)) && attrVerb(cur.t, cur.i + 1)));
          items.push(item(DEMONSTRATIVES[tok]));
          cur.next();
          if (isDet) { sawDet = true; continue; }
          sawHead = true;
          break;
        }
        // 前置詞のあとの here / there（to here → tote ili）
        if ((tok === 'here' || tok === 'there') && cur.i > 0 && PREPS[cur.t[cur.i - 1]] && byW[tok === 'here' ? 'ili' : 'teli']) {
          items.push(item(tok === 'here' ? 'ili' : 'teli'));
          cur.next();
          sawHead = true;
          break;
        }
        // 「how much」を一つの名詞句にまとめた語（aua mene）。translateEnTokens が作る
        if (/^bnd__/.test(tok)) { cur.next(); var bnN = numberFrom(cur); if (bnN === null) { bnN = 1; cur.next(); } items = items.concat(words(boundWords(tok.slice(5), numberToLogi(bnN)))); hasQuant = true; continue; }
        if (/^cal__/.test(tok)) { items = items.concat(words(tok.slice(5).split('_'))); cur.next(); sawHead = true; break; }
        // 分数（docs/proposals/017）: two thirds of the apple → frac__to_semuna_te + 名詞句。続く名詞句の前に置く
        if (/^frac__/.test(tok)) { items = items.concat(words(tok.slice(6).split('_'))); sawFrac = true; cur.next(); continue; }
        // half of the apple・half an hour → alema + 名詞句（名詞が続くときだけ。単独の half は名詞 alema）
        if (tok === 'half' && byW.alema && (cur.peek(1) === 'of' || DETERMINERS[cur.peek(1)] || (cur.peek(1) && findNoun(cur.peek(1)) && !BE[cur.peek(1)] && !AUX_START[cur.peek(1)]))) {
          items.push(item('alema')); cur.next();
          if (cur.peek() === 'of') cur.next();
          continue;
        }
        if (/^xcont/.test(tok) && findNoun(tok.slice(5))) { items.push(item(findNoun(tok.slice(5)).e.w)); cur.next(); hasQuant = true; continue; }
        if (tok === 'howmuch__') { items.push(item('aua'), item('mene')); cur.next(); sawHead = true; break; }
        if (DETERMINERS[tok]) { cur.next(); sawDet = true; continue; }
        if (POSSESSIVES[tok] && !(tok === 'her' && !(cur.peek(1) && !/^(qty|bnd)__/.test(cur.peek(1)) && !PREPS[cur.peek(1)] && !AUX_START[cur.peek(1)] && !DETERMINERS[cur.peek(1)] && !(findAdv(cur.peek(1)) && !findAdj(cur.peek(1)) && !findNoun(cur.peek(1)))))) { items.push(item(POSSESSIVES[tok])); cur.next(); sawDet = true; continue; }
        // this one → iliu、the red one → lete sina（docs/proposals/032）
        if ((tok === 'one' || tok === 'ones') && byW.sina && (items.length || (sawDet && tok === 'ones')) && !hasQuant && !(cur.peek(1) && (findNoun(cur.peek(1)) || findAdj(cur.peek(1)) || cur.peek(1) === 'of') && !BE[cur.peek(1)])) {
          cur.next();
          if (!(items.length === 1 && /^(iliu|teliu)$/.test(items[0].w))) items.push(item('sina'));
          sawHead = true; headTokEn = tok; break;
        }
        var num = numberFrom(cur);
        if (num !== null) {
          // 「20 years old」は copula 側で扱う
          items = items.concat(words(numberToLogi(num)));
          hasQuant = true;
          continue;
        }
        if (PRONOUNS[tok]) { items.push(item(PRONOUNS[tok])); if (/thing$|one$|body$/.test(tok)) headTokEn = tok; cur.next(); sawHead = true; break; }
        // what Tom made（トムが作ったもの）→ sina ta Tomu pasu meko ta（docs/proposals/031）
        if (tok === 'what' && !items.length && byW.sina && cur.peek(1) && startsNP(cur.peek(1))) {
          cur.next();
          var frI = NOM_EN[cur.peek()] || (findNoun(cur.peek()) || { e: {} }).e.name || DETERMINERS[cur.peek()] || POSSESSIVES[cur.peek()] ? relEn(cur, start, ctx.inv, true) : null;
          if (frI) return { items: [item('sina')].concat(wantGap(frI.items)) };
          cur.i--;
        }
        if (tok === 'what' && cur.peek(1) && !BE[cur.peek(1)] && findNoun(cur.peek(1))) { items.push(item('wata')); cur.next(); continue; }
        // more books → moli + 名詞（docs/proposals/032）
        if (tok === 'more' && byW.moli && cur.peek(1) && !findAdj(cur.peek(1)) && findNoun(cur.peek(1)) && !BE[cur.peek(1)]) { items.push(item('moli')); hasQuant = true; cur.next(); continue; }
        if (tok === 'many' || tok === 'some') { items.push(item(tok === 'many' ? 'mene' : 'some')); hasQuant = true; cur.next(); continue; }
        if (tok === 'most' && cur.peek(1) && findAdj(cur.peek(1))) { items.push(item('mosi')); cur.next(); continue; }
        // most people → elumi epule mana（ほとんどすべての）。most of the people も同じ（docs/proposals/024）
        if (tok === 'most' && byW.elumi && byW.epule && cur.peek(1) && (cur.peek(1) === 'of' || DETERMINERS[cur.peek(1)] || POSSESSIVES[cur.peek(1)] || findNoun(cur.peek(1)))) {
          items.push(item('elumi'), item('epule')); hasQuant = true; cur.next();
          if (cur.peek() === 'of') cur.next();
          continue;
        }
        // 順序数（docs/proposals/013）: the third house → 名詞のあとに semuna + 数（usa semuna te）。名詞が続くときだけ
        if (ORDINALS[tok] !== undefined && cur.peek(1) && findNoun(cur.peek(1)) && byW.semuna) {
          ordinalNum = ORDINALS[tok]; cur.next(); continue;
        }
        var adj = findAdj(tok);
        var noun = findNoun(tok);
        var nextTok = cur.peek(1);
        var av51 = !adj && !noun && !postRel.length && (sawDet || hasQuant || items.length || (start > 0 && (PREPS[cur.t[start - 1]] || findVerb(cur.t[start - 1]) && !/^(have|be|get|keep|start|stop|go|come)$/.test(findVerb(cur.t[start - 1]).lemma) && !/ing$/.test(tok)))) ? attrVerb(cur.t, cur.i) : null;
        if (av51) { cur.next(); if (av51.pre) items = items.concat(av51.pre); else postRel = av51.post; continue; }
        if (adj && !(noun && !(nextTok && (findNoun(nextTok) || findAdj(nextTok))) )) {
          if (adj.deg === 'sup') items.push(item('mosi'));
          else if (adj.deg === 'comp' && sawDet && !/^(older|elder|younger)$/.test(tok) && !(items.length && items[items.length - 1].w === 'moli') && byW.moli) items.push(item('moli'));
          items.push(item(adj.e.w));
          if (QUANT_ADJ[adj.e.w]) hasQuant = true;
          cur.next(); continue;
        }
        if (noun) {
          cur.next();
          items.push(item(noun.e.w));
          headTokEn = tok;
          // Tom's car・the school bus: 持ち主や修飾する名詞は、前に置いたまま続ける
          if (cur.peek() === 'xposs') { cur.next(); if (startsNP(cur.peek()) || (cur.more() && !BE[cur.peek()] && !AUX_START[cur.peek()] && !PREPS[cur.peek()])) { sawDet = true; continue; } }
          var nn1 = cur.peek();
          if (nn1 && !noun.plural && !ctx.noCompound && noun.e.w !== 'mana' && !BE[nn1] && !PREPS[nn1] && !AUX_START[nn1] && !findAdv(nn1) && !PRONOUNS[nn1] && !DETERMINERS[nn1] && !WH[nn1] && nn1 !== 'and' && nn1 !== 'or' && nn1 !== 'saw' &&
            findNoun(nn1) && (!findVerb(nn1) || noun.name && !/s$/.test(nn1) || /^(an?|the)$/.test(cur.t[cur.i - 2]) && BE[cur.peek(1)]) && !(noun.name && noun.e.name !== 'country' && noun.e.name !== 'place') && !DITRANS_BEFORE(cur, start)) continue;
          plural = noun.plural;
          sawHead = true;
          if (ordinalNum !== null) items = items.concat([item('semuna')], words(numberToLogi(ordinalNum)));
          // 2 liters of water → to litapa jeta（単位の語のあとの of は訳さない）
          if (UNIT_WORDS[noun.e.w] && cur.peek() === 'of') {
            var save2 = cur.i;
            cur.next();
            var ofNP = parseNP(cur, ctx);
            if (ofNP) items = items.concat(ofNP.items); else cur.i = save2;
          }
          break;
        }
        var adv = findAdv(tok);
        if (adv && (tok === 'very' || tok === 'too') && cur.peek(1) && (findAdj(cur.peek(1)) || tok === 'too' && /^(many|much)$/.test(cur.peek(1)))) { items.push(item(tok === 'too' ? 'tui' : adv.w)); cur.next(); continue; }
        // the smell・his help: 動詞と同じ形の名詞は動名詞（docs/proposals/032）
        var detT = cur.t[cur.i - 1], hv = (sawDet || hasQuant || items.length) && cur.i > start ? findVerb(tok) : null;
        if (hv && (hv.form === 'base' || (hv.form !== 'past' && /s$/.test(tok))) && !NO_NOMINAL[tok] && !AUX_START[tok] && !BE[tok] && !PREPS[tok] && !/^(that|these|those|her|not|to)$/.test(detT) && !(items.length && ctx.inv && !sawDet) &&
          (!cur.peek(1) || BE[cur.peek(1)] || AUX_START[cur.peek(1)] || PREPS[cur.peek(1)] || cur.peek(1) === 'of' || cur.peek(1) === ',' || cur.peek(1) === 'and' || (findVerb(cur.peek(1)) && findVerb(cur.peek(1)).form !== 'base' && !findNoun(cur.peek(1))) || findAdv(cur.peek(1)))) {
          items.push(item(hv.e.w + 'na', { gerund: hv.e.w })); headTokEn = tok; cur.next(); sawHead = true; break;
        }
        if (!sawDet && !AUX_START[tok] && !BE[tok] && !PREPS[tok] && !WH[tok] && /^[a-z]{3,}$/.test(tok) && !CONN_EN[tok] && !findVerb(tok) && !findAdv(tok) && !EN_FUNC[tok] && (items.length || (cur.i === 0 && cur.peek(1) && (BE[cur.peek(1)] || MODALS[cur.peek(1)] || /^(will|has|have|had|does|did)$/.test(cur.peek(1)))))) {
          if (cur.peek(1) && findNoun(cur.peek(1)) && !findVerb(cur.peek(1)) && !PREPS[cur.peek(1)]) { items.push(unknown(tok)); cur.next(); continue; }
          items.push(unknown(tok)); headTokEn = tok; cur.next(); sawHead = true; break;
        }
        if (own(UNK_NOUN, tok) && !items.length && AUX_START[cur.peek(1)]) { items.push(unknown(tok)); headTokEn = tok; cur.next(); sawHead = true; break; }
        // 冠詞のあとの未登録語は名詞として残す（例: a pencil → [pencil?]）
        if (sawDet && !AUX_START[tok] && !BE[tok] && !PREPS[tok] && !findVerb(tok) && !WH[tok]) {
          items.push(unknown(tok)); headTokEn = tok; cur.next(); sawHead = true; break;
        }
        break;
      }
      // something hot → 熱い何か
      if (sawHead && items.length === 1 && /^(something|anything|someone|anyone|everything|nothing|somebody|anybody)$/.test(cur.t[cur.i - 1]) && isAdjEnd(cur.t, cur.i) && !(BE[cur.t[0]] && cur.i === 2) && !(ctx.inv && !ctx.there && cur.i === 1)) items.unshift(item(findAdj(cur.next()).e.w));
      if (sawHead && cur.peek() === 'else' && byW.otese && /^(something|anything|someone|anyone|everything|nothing|somebody|anybody|nobody)$/.test(cur.t[cur.i - 1])) { cur.next(); items.unshift(item('otese')); }
      // the capital of Japan → Sapanu kapitala（持ち主・修飾する名詞は前）。one of my friends → pa mi pulena
      if (cur.peek() === 'of' && (sawHead || hasQuant) && cur.i > start) {
        var saveOf = cur.i;
        cur.next();
        var ofPart = parseNP(cur, ctx);
        if (ofPart) {
          items = items.concat(postRel);
          if (plural && !hasQuant && sawHead) { items.unshift(item('mene')); ctx.notes.push('複数形は mene（多くの）で表しています。'); }
          if (sawHead) items = ofPart.items.concat(items);
          else { items = items.concat(ofPart.items.filter(function (it, k) { return !(k === 0 && it.w === 'mene'); })); }
          return { items: items };
        }
        cur.i = saveOf;
      }
      if (!sawHead && !items.length) { cur.i = start; return null; }
      if (!sawHead && sawFrac) sawHead = true;
      // 名詞のない数（The answer is 5. I bought three.）は、数だけで名詞の代わりにする（docs/proposals/050）
      if (!sawHead && hasQuant && items.length && items.every(function (x) { return NUM_WORD_SET[x.w] || /^(luwi|elumi|moli|lese|tanute|o)$/.test(x.w); }) && NUM_WORD_SET[items[items.length - 1].w] && ordinalNum === null && cur.t[cur.i - 1] !== 'one' && (!cur.peek() || /^(and|or|but|,|because|when|if|today|yesterday|tomorrow|now)$/.test(cur.peek()) || PREPS[cur.peek()] && cur.peek() !== 'of')) sawHead = true;
      if (!sawHead) { cur.i = start; return null; }
      if (plural && !hasQuant) { items.unshift(item('mene')); ctx.notes.push('複数形は mene（多くの）で表しています。'); }
      // 関係節（主語: ta li + 動詞、目的語・場所: 節の中の空いた所に ta。docs/proposals/031）
      // the man standing near the door is … → the man who is standing …（docs/proposals/037）
      var pt = headTokEn && !noRel(items) && !ctx.inv && cur.t[0] !== 'there' ? cur.peek() : null, pv = pt && /ing$/.test(pt) && !findNoun(pt) && !findAdj(pt) && !PREPS[pt] ? findVerb(pt) : null;
      if (pv && pv.form === 'ing') {
        var bfv = start > 0 ? findVerb(cur.t[start - 1]) : null, later = false;
        for (var pq = cur.i + 1; pq < cur.t.length; pq++) if (BE[cur.t[pq]] || finiteAt(cur.t, pq)) later = true;
        if (start === 0 ? later : bfv && !/^(see|hear|watch|find|keep|notice|feel|have|leave|catch|imagine|spend|stop|mind|remember|smell|start|like|love|hate)$/.test(bfv.lemma) && isAnimate(items) && !later) cur.t.splice(cur.i, 0, isAnimate(items) ? 'who' : 'that', 'is');
      }
      var relI = headTokEn && !noRel(items) ? relEn(cur, start, ctx.inv) : null;
      items = items.concat(postRel);
      if (relI) { items = items.concat(wantGap(relI.items)); relI.notes.forEach(function (x) { if (x === '〔by〕') { ctx.notes.passive = true; return; } if (ctx.notes.indexOf(x) < 0) ctx.notes.push(x); }); return { items: items }; }
      var rel = cur.peek();
      if ((rel === 'who' || rel === 'that' || rel === 'which') && cur.peek(1)) {
        var vv = findVerb(cur.peek(1));
        if (vv) {
          cur.next(); cur.next();
          var relItems = [item('ta'), item('li')];
          if (vv.form === 'past') relItems.push(item('pasu'));
          relItems.push(item(vv.e.w));
          items = items.concat(relItems);
        }
      }
      // and / or
      var conj = cur.peek();
      if ((conj === 'and' || conj === 'or') && startsNP(cur.peek(1)) && !findVerbOnly(cur.peek(1), cur.peek(2))) {
        var save = cur.i;
        cur.next();
        var more = parseNP(cur, ctx);
        if (more) { items = items.concat([item(conj === 'and' ? 'e' : 'o')], more.items); }
        else cur.i = save;
      }
      return { items: items };
    }

    var NO_NOMINAL = { be: 1, have: 1, do: 1, go: 1, let: 1, make: 1, get: 1, like: 1, is: 1, am: 1, are: 1 };
    var UNK_NOUN = {};   // which club … の、辞書にない名詞
    var CONN_EN = { and: 1, but: 1, because: 1, 'if': 1, than: 1, that: 1, though: 1, although: 1, when: 1, while: 1, until: 1, since: 1, unless: 1, before: 1, after: 1, 'not': 1 };
    var EN_FUNC = { there: 1, here: 1, all: 1, both: 1, much: 1, any: 1, none: 1, each: 1, either: 1, neither: 1, such: 1, else: 1, please: 1, not: 1, no: 1, never: 1, ever: 1, yes: 1, away: 1, back: 1, off: 1, out: 1, up: 1, down: 1, over: 1, less: 1, least: 1, more: 1, most: 1, own: 1, xposs: 1, few: 1, little: 1, several: 1, which: 1, whose: 1, whatever: 1, wherever: 1, whenever: 1, whoever: 1, once: 1, just: 1, only: 1, even: 1, too: 1, very: 1, yet: 1, let: 1, may: 1, might: 1, shall: 1, ought: 1, used: 1, per: 1, nor: 1, or: 1, as: 1 };
    var OBJECT_PRONOUNS = { me: 1, you: 1, him: 1, her: 1, it: 1, us: 1, them: 1 };
    function findVerbOnly(tok, next) {
      if (!findVerb(tok) || PRONOUNS[tok]) return false;
      if (findAdj(tok) && !findNoun(tok) && findVerb(tok).form === 'base' && next && (DETERMINERS[next] || POSSESSIVES[next])) return true;
      if (!findNoun(tok) && !findAdj(tok)) return true;
      // drink・rest・play など名詞でもある語: 次が限定詞・目的語の代名詞・前置詞なら動詞とみなす
      return !!(next && (DETERMINERS[next] || POSSESSIVES[next] || OBJECT_PRONOUNS[next] || PREPS[next]) && !findAdj(tok));
    }

    // to make him happy・to let him go・to help him study: 動名詞 + 目的語 + 形容詞 / tote 動名詞（docs/proposals/036）
    var HOBBY_EN = { hobby: 1, hobbies: 1, job: 1, dream: 1, goal: 1, pastime: 1, habit: 1, plan: 1 };
    function headNounEn(cur) { for (var i = cur.i - 1; i >= 0; i--) if (BE[cur.t[i]]) return cur.t[i - 1] || ''; return ''; }
    function causeTail(cur, ctx, lemma, items) {
      // want to become famous・began to get dark → pekomona + 形容詞（docs/proposals/062）
      if (/^(become|get|grow|turn)$/.test(lemma) && byW.pekomo) {
        var ck = 0, deg = []; while (/^(very|too|more|so)$/.test(cur.peek(ck) || '')) { deg.push(item({ very: 'peli', so: 'peli', too: 'tui', more: 'moli' }[cur.peek(ck)])); ck++; }
        var ca = cur.peek(ck), cf = ca && !/^(every|each|all|both|some|any|many|most|last|next|other|enough|same|left|right|back|up|down|off|out|well)$/.test(ca) ? findAdj(ca) : null, cn = cur.peek(ck + 1);
        var gi = -1; for (var gk = items.length - 1; gk >= 0; gk--) if (items[gk].gerund) { gi = gk; break; }
        if (cf && gi >= 0 && !(cn && !PREPS[cn] && !BE[cn] && startsNP(cn) && (findNoun(cn) && !/^(every|this|last|next|today|tomorrow)$/.test(cn)))) {
          items[gi] = item('pekomona', { gerund: 'pekomo' });
          if (cf.deg === 'comp' && !deg.length) deg.push(item('moli')); if (cf.deg === 'sup') deg.push(item('mosi'));
          for (; ck >= 0; ck--) cur.next();
          items.push.apply(items, deg.concat([item(cf.e.w)])); return true;
        }
      }
      if (!/^(make|let|keep|help|see|hear|watch)$/.test(lemma) || !cur.more()) return false;
      var save = cur.i, o = OBJ_TO_PRON[cur.peek()], obj;
      if (o) { cur.next(); obj = [item(o)]; } else { var np = parseNP(cur, { notes: [], inv: true }); obj = np ? np.items : null; }
      var at = cur.peek(), v = at ? findVerb(at) : null;
      if (obj && at && /^(make|let|keep)$/.test(lemma) && isAdjEnd(cur.t, cur.i)) { items.push.apply(items, obj.concat([item(findAdj(at).e.w)])); cur.next(); return true; }
      if (obj && v && (v.form === 'base' && !(findNoun(at) && /^(see|hear|watch)$/.test(lemma) && !o) || lemma === 'keep' && v.form === 'ing') && !PREPS[at] && !BE[at] && !AUX_START[at]) {
        cur.next();
        items.push.apply(items, obj.concat(/^(see|hear|watch)$/.test(lemma) ? [item(v.e.w)] : [item('tote'), item(v.e.w + 'na', { gerund: v.e.w })]));
        if (cur.peek() && !PREPS[cur.peek()] && startsNP(cur.peek()) && !findAdv(cur.peek())) { var np2 = parseNP(cur, ctx); if (np2) items.push.apply(items, np2.items); }
        return true;
      }
      cur.i = save; return false;
    }
    // being kind and honest → piona kaie e onese（docs/proposals/045）
    function beAdj(cur, items) {
      var no = 0;
      if (cur.peek() === 'alone' && findAdv('alone')) { cur.next(); items.push(item(findAdv('alone').w)); return 1; }
      if (cur.peek() === 'very' || cur.peek() === 'so' || cur.peek() === 'too') { if (findAdj(cur.peek(1))) items.push(item(cur.next() === 'too' ? 'tui' : 'suti')); }
      while (cur.peek() && findAdj(cur.peek()) && !(cur.peek(1) && findNoun(cur.peek(1)) && !BE[cur.peek(1)] && !findAdv(cur.peek(1)) && !PREPS[cur.peek(1)])) {
        items.push(item(findAdj(cur.next()).e.w)); no++;
        if (/^(and|or)$/.test(cur.peek()) && cur.peek(1) && findAdj(cur.peek(1))) items.push(item(cur.next() === 'or' ? 'o' : 'e')); else break;
      }
      return no;
    }
    // 「Reading books is fun.」: 動名詞（-ing）で始まる主語。あとに be 動詞か助動詞が続くときだけ主語にする
    function parseGerundSubject(cur, ctx) {
      var first = cur.peek();
      var gv = first ? findVerb(first) : null;
      // 名詞でもある語（swimming など）は、あとに前置詞句が続くときだけ動名詞として読む
      if (!gv || gv.form !== 'ing' || (findNoun(first) && !PREPS[cur.peek(1)] && cur.peek(1) !== 'here' && cur.peek(1) !== 'there' && !DETERMINERS[cur.peek(1)] && !POSSESSIVES[cur.peek(1)])) return null;
      var save = cur.i;
      cur.next();
      var items = [item(gv.e.w + 'na', { gerund: gv.e.w })];
      if (gv.lemma === 'be') beAdj(cur, items);
      var caused = causeTail(cur, ctx, gv.lemma, items);
      var next = cur.peek();
      if (!caused && next && startsNP(next) && !BE[next] && !AUX_START[next]) {
        var objNP = parseNP(cur, ctx);
        if (objNP) items = items.concat(objNP.items);
      }
      var hereW = function () { if ((cur.peek() === 'here' || cur.peek() === 'there') && byW.ili && byW.teli) items.push(item(cur.next() === 'here' ? 'ili' : 'teli')); };   // 「Going there is dangerous.」（docs/proposals/037）
      hereW();
      while (cur.more() && PREPS[cur.peek()]) {
        var prep = PREPS[cur.next()];
        var pnp = parseNP(cur, ctx);
        if (!pnp) break;
        items = items.concat([item(prep)], pnp.items);
      }
      hereW();
      if (cur.peek() && (BE[cur.peek()] || AUX_START[cur.peek()] || MODALS[cur.peek()] || /^(takes?|took|gives?|gave|makes?|made|costs?|requires?|helps?|helped|needs?|needed|seems?|seemed|means?|meant|brings?|brought)$/.test(cur.peek()) && cur.peek(1))) return { items: items };
      cur.i = save;
      return null;
    }

    // 変化（docs/proposals/015）: become / get / turn / grow + 形容詞（become は名詞も）→ pekomo + 補語、make + 目的語 + 形容詞 → koso + 目的語 + 補語
    var CHANGE_EN = { become: 'pekomo', get: 'pekomo', turn: 'pekomo', grow: 'pekomo', make: 'koso' };
    function changeVerbOf(tok) {
      var cands = verbCandidates(tok);
      for (var i = 0; i < cands.length; i++) {
        var w = CHANGE_EN[cands[i].lemma];
        if (w && byW[w]) return { lemma: cands[i].lemma, form: cands[i].form, w: w };
      }
      return null;
    }
    // cur は変化の動詞の位置。解析できれば ir に書き込んで true、できなければ cur を戻して false（ir は変えない）
    function parseEnChange(cur, ctx, ir, chg) {
      var save = cur.i;
      cur.next();
      var obj = null;
      if (chg.lemma === 'make') {
        var oTok = cur.peek();
        if (oTok && OBJ_TO_PRON[oTok]) { obj = [item(OBJ_TO_PRON[oTok])]; cur.next(); }
        else { var onp = parseNP(cur, ctx); obj = onp ? onp.items : null; }
        if (!obj) { cur.i = save; return false; }
      }
      var advs = [];
      var comp = [];
      while (cur.more()) {
        var at = cur.peek();
        if (at === 'more') { comp.push(item('moli')); cur.next(); continue; }
        if (at === 'very' || at === 'too') { comp.push(item(at === 'very' ? 'peli' : 'tui')); cur.next(); continue; }
        var av = findAdv(at);
        if (av && !findVerb(at) && !findNoun(at) && !findAdj(at)) { advs.push(item(av.w)); cur.next(); continue; }
        break;
      }
      var adjTok = cur.peek();
      var adj = adjTok && !/^(every|each|all|both|some|any|many|most|last|next|other|enough|same)$/.test(adjTok) ? findAdj(adjTok) : null;
      if (chg.lemma === 'turn' && (adjTok === 'left' || adjTok === 'right')) adj = null;   // 曲がる（turn left）は変化ではない
      var nounAlso = adjTok ? findNoun(adjTok) : null;
      var followedByNoun = !!(cur.peek(1) && startsNP(cur.peek(1)) && !/^(than|every|this|last|next|today|yesterday|tomorrow)$/.test(cur.peek(1)));
      if (adj && chg.lemma === 'make' && (DETERMINERS[cur.peek(1)] || POSSESSIVES[cur.peek(1)]) && !/^(every|this)$/.test(cur.peek(1)) && (findVerb(adjTok) || {}).form === 'base') adj = null;   // made me clean my room（docs/proposals/037）
      if (adj && (!nounAlso || !followedByNoun)) {
        cur.next();
        if (adj.deg === 'comp' && !comp.length) comp.push(item('moli'));
        if (adj.deg === 'sup') comp.push(item('mosi'));
        comp.push(item(adj.e.w));
        if (cur.peek() === 'than') {
          cur.next();
          var ref = parseNP(cur, ctx);
          comp.push(item('tanute'));
          if (ref) comp = comp.concat(ref.items);
        }
      } else if (chg.lemma === 'become' && !comp.length) {
        var npc = parseNP(cur, ctx);
        if (!npc) { cur.i = save; return false; }
        comp = npc.items;
      } else { cur.i = save; return false; }
      ir.verb = chg.w;
      if (chg.lemma === 'make') ir.object = obj.concat(comp); else ir.complement = comp;
      ir.advs = ir.advs.concat(advs);
      while (cur.more()) {
        var t3 = cur.peek();
        if (/^qty__/.test(t3)) { ir.pps.push(words(cur.next().slice(5).split('_'))); continue; }   // became a doctor three years ago
        if (/^(every|this|last|next|today|yesterday|tomorrow)$/.test(t3) && enTimeNP(cur, ir, ctx)) continue;   // docs/proposals/037
        if (PREPS[t3]) {
          cur.next();
          var pn = parseNP(cur, ctx);
          if (pn) ir.pps.push(prepEn(t3, pn.items));
          continue;
        }
        var av2 = findAdv(t3);
        if (av2 && !findNoun(t3) && !findAdj(t3)) { ir.advs.push(item(av2.w)); cur.next(); continue; }
        ir.extra = (ir.extra || []).concat([unknown(cur.next())]);
      }
      return true;
    }

    function translateEnSentence(raw, question, notes, opts) {
      var text = expandContractions(raw).toLowerCase();
      return translateEnTokens(text.match(/[a-z]+|[0-9]+/g) || [], question, notes, opts);
    }

    // 数量の言い方（docs/proposals/024）: a lot of・lots of → many、a lot・lots → much（副詞）、a little + 形容詞・副詞・文末 → little（sumoli）
    function quantityPhrases(tokens) {
      var out = [];
      for (var i = 0; i < tokens.length; i++) {
        var t = tokens[i], n = tokens[i + 1];
        if (t === 'a' && n === 'lot') { if (tokens[i + 2] === 'of') { out.push('many'); i += 2; } else { out.push('much'); i += 1; } continue; }
        if (t === 'lots') { if (n === 'of') { out.push('many'); i += 1; } else out.push('much'); continue; }
        if (t === 'a' && n === 'little' && !(tokens[i + 2] && findNoun(tokens[i + 2]) && !findAdj(tokens[i + 2]))) { out.push('little'); i += 1; continue; }
        out.push(t);
      }
      return out;
    }

    // 回数・期間（docs/proposals/028）: once → pa taima、three times a week → te taima epule wika、for two days → to teia、
    // two years ago → to ila pipolu。前置詞のいらない語列なので、qty__ で始まる 1 語にまとめ、文の最後に置く
    var EN_UNIT = {};
    [['time', 'taima'], ['second', 'sekopa'], ['minute', 'minuta'], ['hour', 'ula'], ['day', 'teia'], ['week', 'wika'], ['month', 'monata'], ['year', 'ila']].forEach(function (u) {
      if (byW[u[1]]) { EN_UNIT[u[0]] = u[1]; EN_UNIT[u[0] + 's'] = u[1]; }
    });
    function countWords(tokens, i) {
      var t = tokens[i];
      if (t === undefined) return null;
      if (/^[0-9]+$/.test(t)) return { w: numberToLogi(parseInt(t, 10)), n: 1 };
      if (NUMWORDS[t] !== undefined) {
        var v = NUMWORDS[t], nx = NUMWORDS[tokens[i + 1]];
        if (v >= 20 && nx > 0 && nx < 10) return { w: numberToLogi(v + nx), n: 2 };
        return { w: numberToLogi(v), n: 1 };
      }
      if ((t === 'a' || t === 'an') && tokens[i + 1] === 'few') return { w: ['piue'], n: 2 };
      if (t === 'a' || t === 'an') return { w: ['pa'], n: 1, art: true };
      if (t === 'several' && byW.sepele) return { w: ['sepele'], n: 1 };
      if (t === 'many') return { w: ['mene'], n: 1 };
      return null;
    }
    function rewriteEnTimes(tokens) {
      if (!byW.taima || !byW.epule) return tokens;
      // How many times did you go?・How many hours … → 文末の aua mene taima。How long did you wait? → aua lote taima
      if (tokens[0] === 'how' && tokens[1] === 'many' && EN_UNIT[tokens[2]] && AUX_START[tokens[3]]) return tokens.slice(3).concat(['qty__aua_mene_' + EN_UNIT[tokens[2]]]);
      if (tokens[0] === 'how' && tokens[1] === 'long' && AUX_START[tokens[2]] && !(BE[tokens[2]] && !tokens.slice(3).some(function (t) { return /ing$/.test(t); })) && byW.lote) return tokens.slice(2).concat(['qty__aua_lote_taima']);
      var out = [];
      for (var i = 0; i < tokens.length; i++) {
        var t = tokens[i], q = null, used = 0;
        // もう一度: once more・once again・one more time・again → aki
        if (t === 'once' && (tokens[i + 1] === 'more' || tokens[i + 1] === 'again')) { out.push('again'); i += 1; continue; }
        if ((t === 'one' || t === 'once') && tokens[i + 1] === 'more' && tokens[i + 2] === 'time') { out.push('again'); i += 2; continue; }
        if (t === 'for' && tokens[i + 1] === 'the' && tokens[i + 2] === 'first' && tokens[i + 3] === 'time' && byW.pusi) { out.push('qty__pusi'); i += 3; continue; }
        if (t === 'half' && tokens[i + 1] === 'past') {
          var hp = countWords(tokens, i + 2);
          if (hp && !hp.art) { out.push('cal__ula_' + hp.w.concat(['alema']).join('_')); i += 1 + hp.n; continue; }
        }
        if (t === 'once' && !(i === 0 && clauseStartsAt(tokens, 1))) { q = ['pa', 'taima']; used = 1; }
        else if (t === 'twice') { q = ['to', 'taima']; used = 1; }
        else {
          var at = t === 'for' ? i + 1 : i;
          var c = countWords(tokens, at);
          var u = c ? EN_UNIT[tokens[at + c.n]] : null;
          if (c && u && u === 'taima' && t !== 'for' && !c.art && /s$/.test(tokens[at + c.n])) { q = c.w.concat(['taima']); used = c.n + 1; }
          else if (c && u && u !== 'taima') {
            var after = tokens[at + c.n + 1];
            if (t !== 'for' && after === 'ago') { q = c.w.concat([u, 'pipolu']); used = c.n + 2; }
            else if (t !== 'for' && after === 'later') { q = c.w.concat([u, 'aputi']); used = c.n + 2; }
            else if (t === 'for' && after !== 'old') { q = c.w.concat([u]); used = 1 + c.n + 1; }
          } else if (t === 'for' && /^(minutes|hours|days|weeks|months|years)$/.test(tokens[i + 1] || '')) { q = ['mene', EN_UNIT[tokens[i + 1]]]; used = 2; }
        }
        if (!q) { out.push(t); continue; }
        // a day・per week・every month → epule + 単位
        var p = tokens[i + used], pu = EN_UNIT[tokens[i + used + 1]];
        if (q[q.length - 1] === 'taima' && (p === 'a' || p === 'an' || p === 'per' || p === 'every' || p === 'each') && pu && pu !== 'taima') { q = q.concat(['epule', pu]); used += 2; }
        out.push('qty__' + q.join('_'));
        i += used - 1;
      }
      return out;
    }
    // 文頭の副詞・時の語・前置詞句（Yesterday I …・In the morning he …・Now I …）を、文の最後に移す
    function unfront(tokens, question) {
      if (tokens.length < 3 || question && (WH[tokens[0]] || AUX_START[tokens[0]])) return tokens;
      var skip = 0;
      var t = tokens[0];
      if (/^qty__/.test(t)) skip = 1;
      else if (PREPS[t] && !PRONOUNS[t]) {
        var ingF = /ing$/.test(tokens[1]) && !findNoun(tokens[1]) ? 1 : 0, c = new Cursor(ingF ? tokens : tokens.slice(1));
        c.i = ingF;
        if (parseNP(c, { notes: [] })) skip = ingF ? c.i : 1 + c.i;
        else if (tokens[2] === ',' && /^[a-z]{3,}$/.test(tokens[1])) skip = 2;
      } else if (findNoun(t) && timeNounKind([item(findNoun(t).e.w)])) skip = 1;
      else if ({ last: 1, next: 1, every: 1, 'this': 1, one: 1 }[t] && (EN_UNIT[tokens[1]] || (findNoun(tokens[1] || '') && timeNounKind([item(findNoun(tokens[1]).e.w)])))) skip = 2;
      else if (findAdv(t) && !findVerb(t) && !findAdj(t) && !NEG_FRONT[t]) skip = 1;
      else if (/ly$/.test(t) && tokens[1] === ',' && !findNoun(t) && !findAdj(t) && !findVerb(t)) skip = 1;
      if (!skip) return tokens;
      var from = tokens[skip] === ',' ? skip + 1 : skip;
      if (!clauseStartsAt(tokens, from)) return tokens;
      return tokens.slice(from).concat(tokens.slice(0, skip));
    }
    var NEG_FRONT = { not: 1, never: 1, only: 1, more: 1, most: 1, very: 1, too: 1 };
    // 文の最後に続く、前置詞句・回数や期間・時の語・副詞を ir に足す。読めない語は [語?] のまま残す
    function enTail(cur, ir, ctx) {
      while (cur.more()) {
        var t = cur.peek();
        if (/^qty__/.test(t)) { ir.pps.push(words(cur.next().slice(5).split('_'))); continue; }
        if (PREPS[t]) {
          var save = cur.i;
          cur.next();
          var np = parseNP(cur, ctx);
          if (np) { ir.pps.push(prepEn(t, np.items)); continue; }
          cur.i = save;
        }
        if (enTimeNP(cur, ir, ctx)) continue;
        // a good place to live・ready to go → pote + 動名詞
        if (t === 'to' && cur.peek(1) && (baseVerb(cur.peek(1)) || cur.peek(1) === 'do') && (ir.complement || ir.verb === 'alo')) {
          cur.next();
          var tvW = cur.next(), tvb = tvW === 'do' ? { e: byW.topo } : findVerb(tvW), tit = [item('pote'), item(tvb.e.w + 'na', { gerund: tvb.e.w })];
          if (cur.peek() && !PREPS[cur.peek()] && startsNP(cur.peek())) { var tnp = parseNP(cur, ctx); if (tnp) tit = tit.concat(tnp.items); }
          ir.pps.push(tit);
          continue;
        }
        var av = findAdv(t);
        if (av) { ir.advs.push(item(av.w)); cur.next(); continue; }
        ir.extra = (ir.extra || []).concat([unknown(cur.next())]);
      }
    }
    // today・last week・every day のような、前置詞のない時の名詞句
    function enTimeNP(cur, ir, ctx) {
      var t = cur.peek();
      var n = findNoun(t || '');
      var k = { last: 1, next: 1, every: 1, 'this': 1 }[t] ? cur.peek(1) : null;
      var kn = k ? findNoun(k) : null;
      var isTime = (n && DAY_NOUN[n.e.w]) || (k && (EN_UNIT[k] && EN_UNIT[k] !== 'taima' || (kn && (timeNounKind([item(kn.e.w)]) || WEEKDAYS[kn.e.w]))));
      if (!isTime) return false;
      var np = parseNP(cur, ctx);
      if (!np) return false;
      ir.pps.push(np.items);
      return true;
    }

    // 受け身（docs/proposals/030。文法書 §7: 受動態は使わない）: be + 過去分詞 を能動文に組み替える。by の語を主語に、なければ someone（somena）
    var NO_PASSIVE = { been: 1, gone: 1, finished: 1, interested: 1, surprised: 1, excited: 1, pleased: 1, satisfied: 1, disappointed: 1, tired: 1, bored: 1, confused: 1, embarrassed: 1, scared: 1, frightened: 1, shocked: 1, annoyed: 1, ashamed: 1, worried: 1, come: 1, going: 1, supposed: 1, called: 1, named: 1, used: 1, arrived: 1, become: 1, had: 1, let: 1, got: 1, said: 1, thought: 1 };
    var OBJ_FORM = { xsubj: 'xgap', i: 'me', he: 'him', she: 'her', we: 'us', they: 'them' }, SUBJ_FORM = { me: 'i', him: 'he', her: 'she', us: 'we', them: 'they' };
    function ppLemma(t, force) {   // force: by … が続く受け身（was used by him）
      if (!t || BE[t] || /ing$/.test(t) || !force && (NO_PASSIVE[t] || findAdj(t))) return null;
      var v = findVerb(t);
      if (!v || v.e.w === 'pio') return null;
      if (v.form === 'pp' || v.form === 'past' || (v.form === 'base' && (SAME_PP[v.lemma] || { cut: 1, put: 1, hit: 1, hurt: 1, set: 1, shut: 1, cast: 1, beat: 1, born: 1 }[t]))) return v.lemma === 'make' ? 'make__' : v.lemma === 'do' ? 'do__' : v.lemma;
      return null;
    }
    if (byW.meko) enIndex.make__ = [byW.meko];
    if (byW.topo) enIndex.do__ = [byW.topo];
    if (byW.meko) enIndex.xmake = [byW.meko];
    function passiveToActive(tokens, question) {
      var i = 0, wh = [];
      if (question && WH[tokens[0]] && tokens[0] !== 'who') { wh = [tokens[0]]; i = 1; }
      var aux = [], subj = null, k;
      function readSubj(at) { var c = new Cursor(tokens.slice(at)); var np = parseNP(c, { notes: [] }); return np && c.i ? c.i : 0; }
      if (question && AUX_START[tokens[i]]) {
        aux.push(tokens[i]); i++;
        k = readSubj(i);
        if (k) { subj = tokens.slice(i, i + k); i += k; }
        else if (wh[0] === 'what') { subj = []; }
        else return null;
      } else if (wh[0] === 'what' && AUX_START[tokens[i]]) subj = [];
      else { k = readSubj(i); if (!k) return null; subj = tokens.slice(i, i + k); i += k; }
      var mid = [], be = null, being = false;
      if (aux[0] && BE[aux[0]]) { be = aux.pop(); }
      for (; i < tokens.length; i++) {
        var t = tokens[i];
        if (t === 'being' && be) { being = true; continue; }
        if (BE[t]) { be = t; continue; }
        if (!be && (AUX_START[t] || MODALS[t] || t === 'have' || t === 'has' || t === 'had')) { aux.push(t); continue; }
        if (t === 'not' || t === 'never' || (findAdv(t) && !findVerb(t) && !findAdj(t) && !PREPS[t])) { mid.push(t); continue; }
        break;
      }
      if (!be) return null;
      var pp = tokens[i], byA = tokens[i + 1] === 'by' && tokens[i + 2] ? tokens[i + 2] : null;
      var lemma = ppLemma(pp, byA && !/^(the|a)$/.test(byA) && !timeNounKind([item((findNoun(byA) || { e: {} }).e.w)]) && !/ing$|^cal__|^[0-9]/.test(byA) || byA && tokens[i + 3] && findNoun(tokens[i + 3]) && isAnimate([item(findNoun(tokens[i + 3]).e.w)]) || pp === 'used' && tokens[i + 1] !== 'to' || pp === 'called' && !tokens[i + 1]);
      if (!lemma) return null;
      if (tokens[i + 1] === 'to' && tokens[i + 2] && findVerb(tokens[i + 2]) && findVerb(tokens[i + 2]).form === 'base' && !findNoun(tokens[i + 2])) return null;
      var rest = tokens.slice(i + 1), agent = ['someone'];
      var by = rest.indexOf('by');
      if (pp === 'made' && rest[0] === 'of') rest[0] = 'from';
      if (by >= 0) {
        var c2 = new Cursor(rest.slice(by + 1));
        var ag = parseNP(c2, { notes: [] });
        var bare = ag && !{ the: 1, a: 1, an: 1, my: 1, his: 1, her: 1, their: 1, our: 1, your: 1, 'this': 1, that: 1, its: 1 }[rest[by + 1]];
        if (ag && !timeNounKind(ag.items) && !/^([0-9]+|qty__.*|cal__.*)$/.test(rest[by + 1]) && !/ing$/.test(rest[by + 1]) && (!bare || isAnimate(ag.items) || (byW[ag.items[0].w] || {}).name)) {
          agent = rest.slice(by + 1, by + 1 + c2.i).map(function (x, n) { return n === 0 && c2.i === 1 && SUBJ_FORM[x] ? SUBJ_FORM[x] : x; });
          rest = rest.slice(0, by).concat(rest.slice(by + 1 + c2.i));
        }
      }
      if (pp === 'born' || pp === 'married') { agent = subj; subj = []; }
      var obj = subj.length === 1 && OBJ_FORM[subj[0]] ? [OBJ_FORM[subj[0]]] : subj;
      var hasDo = aux.length > 0;
      var auxOut = aux.length ? aux : [be === 'was' || be === 'were' ? 'did' : 'do'];
      if (aux.length && /^(have|has|had)$/.test(aux[aux.length - 1])) lemma = pp;
      var out = question ? wh.concat([auxOut[0]], agent, auxOut.slice(1)) : agent.concat(auxOut);
      return { tokens: out.concat(mid, [lemma], obj, rest), prog: being };
    }
    // I'm going to V → will V（docs/proposals/030）。was going to V は、つもりだった（pulao）
    // going to rain・going to rest は will（冠詞のない名詞の形でも動詞）。going to work などは行き先（docs/proposals/060）
    var PLACE60 = { work: 1, dinner: 1, lunch: 1, supper: 1, breakfast: 1, school: 1, church: 1, town: 1, market: 1, court: 1, bed: 1, sea: 1, war: 1, hospital: 1, prison: 1, jail: 1, college: 1, university: 1, class: 1, practice: 1 };
    function goingTo(tokens) {
      var g = tokens.indexOf('going');
      if (g < 1 || tokens[g + 1] !== 'to' || !tokens[g + 2]) return tokens;
      var v = findVerb(tokens[g + 2]);
      if (tokens[g + 2] !== 'be' && (!v || v.form !== 'base' || PLACE60[tokens[g + 2]] && !(tokens[g + 3] && (startsNP(tokens[g + 3]) || tokens[g + 2] === 'work' && /^(hard|harder|late|together|on|for|as|with|here|there|all|qty.*)$/.test(tokens[g + 3]))))) return tokens;
      var b = -1;
      for (var k = g - 1; k >= 0; k--) if (BE[tokens[k]]) { b = k; break; }
      if (b < 0) return tokens;
      if (tokens[b] === 'was' || tokens[b] === 'were') return tokens;
      return tokens.slice(0, b).concat(['will'], tokens.slice(b + 1, g), tokens.slice(g + 2));
    }

    function findPrep39(w) { return !!PREPS[w]; }
    var PERSON_TO = { need: 'to', want: 'to', like: 'to', expect: 'to', allow: 'to', force: 'to', persuade: 'to', permit: 'to', let: 'bare', help: 'bare', make: 'bare', have: 'have' };
    var QUANT_IMP = { all: 1, both: 1, half: 1, such: 1, quite: 1, like: 1 };
    // 主語の名詞にかかる前置詞句（the book on the desk is …）: 名詞の後ろに置く（docs/proposals/032）
    function attachPP(cur, np, ctx, inv) {
      if (!np) return np;
      var w0 = np.items.length === 1 ? np.items[0].w : null;
      if (w0 && /^(mi|tu|li|misu|lisu|mipu|ili|teli)$/.test(w0)) return np;
      for (var g = 0; g < 3; g++) {
        var p = cur.peek(), save = cur.i;
        if (!p || !PREPS[p] || !cur.peek(1) || !startsNP(cur.peek(1)) || (p === 'to' && findVerb(cur.peek(1)) && !findNoun(cur.peek(1)))) break;
        cur.next();
        var pp = parseNP(cur, ctx), nx = cur.peek(), ok = false;
        if (pp && nx) {
          var k = 0;
          while (cur.peek(k) && findAdv(cur.peek(k)) && !findVerb(cur.peek(k)) && !findAdj(cur.peek(k)) && !findNoun(cur.peek(k)) && !PREPS[cur.peek(k)]) k++;
          var nk = cur.peek(k);
          if (inv) ok = k === 0 && !PREPS[nx] && nx !== ',' && !!(findVerb(nx) || findAdj(nx) || DETERMINERS[nx] || /^(mine|yours|his|hers|ours|theirs)$/.test(nx));
          else ok = !!nk && (!!PREPS[nk] || !!BE[nk] || !!AUX_START[nk] || !!MODALS[nk] || /^(have|has|had|never)$/.test(nk) || (!!findVerb(nk) && findVerb(nk).form !== 'ing'));
        }
        if (!ok) { cur.i = save; break; }
        np = { items: np.items.concat(prepEn(p, pp.items)) };
      }
      return np;
    }
    function translateEnTokens(tokens, question, notes, opts) {
      opts = opts || {};
      if (!tokens.length) return null;
      // Who didn't read the book? → kua pasu no loto pupa ka?
      if (question && /^(whom?|what)$/.test(tokens[0]) && /^(do|does|did)$/.test(tokens[1] || '') && tokens[2] === 'not' && findVerb(tokens[3] || '') && !PRONOUNS[tokens[3]] && !DETERMINERS[tokens[3]] && !POSSESSIVES[tokens[3]] && !(findNoun(tokens[3]) || { e: {} }).e.name) {
        var wnIr = translateEnTokens(['x' + (tokens[0] === 'whom' ? 'who' : tokens[0])].concat(tokens.slice(1)), false, notes, opts);
        if (wnIr && wnIr.verb) { wnIr.question = true; return wnIr; }
      }
      // What did she make you do? → li pasu koso tu tote topona wata ka?（何 は、いちばん奥の動詞の目的語。docs/proposals/061）
      var wmM = question && !opts.whMake && /^what (do|does|did) (\w+|(?:my|your|his|her|our|their|the) \w+) (make|let|have|want|tell|ask|see|help|hear|order|allow|expect) (me|you|him|her|us|them|it|xnm\w+|(?:my|your|his|our|their|the) \w+) (to )?(\w+)((?: (?:for|with|at|in|on|to|yesterday|today|tomorrow|now)\b.*)?)$/.exec(tokens.join(' '));
      if (wmM && baseVerb(wmM[6]) && (!!wmM[5] === /^(?:want|tell|ask|order|allow|expect)$/.test(wmM[3])) && !/^(?:go|come|sleep|die|live|look|wait|listen|be)$/.test(wmM[6])) {
        var wmV = wmM[1] === 'did' ? conjEn(wmM[3], 'past') : wmM[1] === 'does' ? conjEn(wmM[3], 's') : wmM[3];
        var wmI = translateEnTokens((wmM[2] + ' ' + wmV + ' ' + wmM[4] + ' ' + (wmM[5] || '') + wmM[6] + ' this' + wmM[7]).split(' '), false, notes, Object.assign({}, opts, { whMake: true }));
        var wmDone = false;
        if (wmI && wmI.verb) [wmI.object].concat(wmI.pps || []).forEach(function (a) { if (!wmDone && a) for (var k = a.length - 1; k >= 0; k--) if (a[k].w === 'iliu') { a[k] = item('wata'); wmDone = true; break; } });
        if (wmDone) { wmI.question = true; return wmI; }
      }
      // What time did he read the book? → li pasu loto pupa wata ula ka?（目的語を残す。docs/proposals/040）
      if (question && tokens[0] === 'what' && /^(time|day|year|month|week)$/.test(tokens[1] || '') && (AUX_START[tokens[2]] || MODALS[tokens[2]] || /^(do|does|did|is|are|was|were)$/.test(tokens[2])) && (startsNP(tokens[3] || '') || tokens[3] === 'not') && tokens.length > 5) {
        var wtIr = translateEnTokens(['when'].concat(tokens.slice(2)), true, notes, opts), wtW = { time: 'ula', day: 'teia', year: 'ila', month: 'monata', week: 'wika' }[tokens[1]];
        if (wtIr && wtIr.pps) { var wtP = wtIr.pps.findIndex(function (p) { return p[p.length - 1].w === 'wena'; }); if (wtP >= 0) { wtIr.pps[wtP] = [item('wata'), item(wtW)]; return wtIr; } }
      }
      // Which book does he want to read? → … lotona wata pupa ka?
      var woN = question && !opts.inNp ? whPhraseLen(tokens, 0) : 1;
      if (woN > 1 && tokens[1] !== 'time' && (tokens[0] !== 'how' || /^(many|much)$/.test(tokens[1])) && /^(do|does|did|is|are|was|were)$/.test(tokens[woN]) && (startsNP(tokens[woN + 1] || '') || tokens[woN + 1] === 'not') && (/^(want|like|need|try|plan|going|have|hope|decide)$/.test(tokens[tokens.length - 3]) && tokens[tokens.length - 2] === 'to' && findVerb(tokens[tokens.length - 1]) || tokens[woN + 2] === 'not' || tokens[woN + 1] === 'not')) {
        var woIr = translateEnTokens(['what'].concat(tokens.slice(woN)), true, notes, Object.assign({}, opts, { inNp: true }));
        var woK = woIr && woIr.object ? woIr.object.findIndex(function (x) { return x.w === 'wata'; }) : -1;
        var woQ = woK >= 0 ? parseNP(new Cursor(tokens.slice(tokens[0] === 'how' ? 2 : 1, woN)), { notes: [] }) : null;
        if (woQ) { woIr.object = woIr.object.slice(0, woK).concat(tokens[0] === 'how' ? [item('aua'), item('mene')] : [item(tokens[0] === 'xwhosewh' ? 'kua' : 'wata')], woQ.items.filter(function (x) { return x.w !== 'mene'; }), woIr.object.slice(woK + 1)); return woIr; }
      }
      // What do you think he read? → tu omo li pasu loto wata ka?（docs/proposals/040）
      if (question && WH[tokens[0]] || question && /^(which|xwhosewh)$/.test(tokens[0])) {
        var tq = tokens.findIndex(function (t, k) { return k > 0 && /^(do|does|did)$/.test(t) && /^(you|he|she|they|we|i)$/.test(tokens[k + 1] || '') && /^(think|say|believe|guess|suppose)$/.test(tokens[k + 2] || '') && tokens[k + 3]; });
        var tqR = tq > 0 ? tokens.slice(tq + 3) : [];
        if (tqR[0] === 'that') tqR = tqR.slice(1);
        if (tq > 0 && tq < 7 && (clauseStartsAt(tqR, 0) || BE[tqR[0]] || MODALS[tqR[0]] || AUX_START[tqR[0]] || findVerb(tqR[0] || '') && !PREPS[tqR[0]])) {
          thinkQ = true;
          var tqV = tokens[tq + 2], tqIr = translateEnTokens([tokens[tq + 1], tokens[tq] === 'did' ? conjEn(tqV, 'past') : tokens[tq] === 'does' ? conjEn(tqV, 's') : tqV].concat(tokens.slice(0, tq), tqR), false, notes, opts);
          var tqOk = !thinkQ; thinkQ = false;
          if (tqOk && tqIr && tqIr.object && tqIr.object.length && tqIr.object[tqIr.object.length - 1].w === 'ka') { tqIr.object.pop(); tqIr.question = true; return tqIr; }
        }
      }
      // I want to know why she is angry → wonuto mona …（docs/proposals/038）
      var wk = opts.wantKnow ? -1 : tokens.findIndex(function (t, k) { return /^(want|need|try|trie)(s|d|ed)?$/.test(t) && tokens[k + 1] === 'to' && /^(know|ask|see|learn|decide|check|discover|understand|remember|explain|imagine|guess|discuss)$/.test(tokens[k + 2] || '') && (WH[tokens[k + 3]] || /^(whether|if|xwhen|which|xwhosewh)$/.test(tokens[k + 3] || '')) && tokens[k + 4]; });
      if (wk > 0 && !question) {
        var wkV = tokens[wk + 2], wkT = tokens[wk], wkSub = /s$/.test(wkT) ? conjEn(wkV, 's') : /^(wanted|needed|tried)$/.test(wkT) ? conjEn(wkV, 'past') : wkV;
        var wkIr = translateEnTokens(tokens.slice(0, wk).concat([wkSub, tokens[wk + 3] === 'if' ? 'whether' : tokens[wk + 3]], tokens.slice(wk + 4)), question, notes, Object.assign({}, opts, { wantKnow: true }));
        if (wkIr && wkIr.verb && wkIr.object && wkIr.object.length && wkIr.object[wkIr.object.length - 1].w === 'ka') {
          wkIr.object = [item(wkIr.verb + 'na', { gerund: wkIr.verb })].concat(wkIr.object); wkIr.verb = /^want/.test(wkT) ? 'wonuto' : /^need/.test(wkT) ? 'nijo' : 'tolo';
          return wkIr;
        }
      }
      tokens = goingTo(unfront(mergeEnBounds(rewriteEnTimes(quantityPhrases(tokens))), question));
      // get married → marry（malo）
      var gm = tokens.findIndex(function (t, k) { return /^(get|gets|got|getting)$/.test(t) && tokens[k + 1] === 'married'; });
      if (gm >= 0) tokens = tokens.slice(0, gm).concat([{ get: 'marry', gets: 'marries', got: 'married', getting: 'marrying' }[tokens[gm]]], tokens.slice(gm + 2 + (tokens[gm + 2] === 'to' ? 1 : 0)));
      // be worried about → worry about（wuwo）
      var wd = tokens.indexOf('worried');
      if (wd > 0 && byW.wuwo) { var wb = tokens.findIndex(function (t) { return BE[t]; }); if (wb >= 0 && wb < wd) tokens = tokens.map(function (t, k) { return k === wd ? 'worry' : k === wb ? (t === 'was' || t === 'were' ? 'did' : AUX_START[tokens[wb - 1]] || MODALS[tokens[wb - 1]] ? '' : 'do') : t; }).filter(Boolean); }
      // It rains・It is snowing → rain falls（lena pao・sunoa pao）（docs/proposals/030）
      var itAt = tokens[0] === 'it' ? 0 : question && tokens[1] === 'it' ? 1 : question && tokens[2] === 'it' ? 2 : -1;
      if (itAt >= 0) {
        var rAt = itAt + 1;
        while (tokens[rAt] && (BE[tokens[rAt]] || AUX_START[tokens[rAt]] || MODALS[tokens[rAt]] || /^(not|have|has|had|never|to|going|start|starts|started|begin|began|stopped|stop)$/.test(tokens[rAt]) || (findAdv(tokens[rAt]) && !/^(rain|snow)/.test(tokens[rAt])))) rAt++;
        var rm = /^(rain|snow)(s|ed|ing)?$/.exec(tokens[rAt] || '');
        if (rm && enIndex.fall) {
          tokens = tokens.slice();
          tokens[itAt] = rm[1];
          tokens[rAt] = { s: 'falls', ed: 'fell', ing: 'falling' }[rm[2]] || 'fall';
          tokens = goingTo(tokens);   // It is going to rain（docs/proposals/060）
        }
      }
      if (!opts.passiveDone && byW.somena) {
        var act = passiveToActive(tokens, question);
        if (act) {
          var irV = translateEnTokens(act.tokens, question, notes, Object.assign({}, opts, { passiveDone: true }));
          if (irV && act.prog) irV.aspect = 'prog';
          if (irV) irV.passive = true;
          return irV;
        }
      }
      // neither A nor B → both A and B + no、either A or B → A o B（docs/proposals/028）
      var nei = tokens.indexOf('neither'), nor = tokens.indexOf('nor');
      if (nei >= 0 && nor > nei) {
        var irB = translateEnTokens(tokens.map(function (t, k) { return k === nei ? 'both' : k === nor ? 'and' : t; }), question, notes, opts);
        if (irB) irB.neg = true;
        return irB;
      }
      if (tokens.indexOf('either') >= 0 && tokens.indexOf('or') > tokens.indexOf('either')) tokens = tokens.filter(function (t) { return t !== 'either'; });
      // 疑問の anyone・anything は、誰か（somena）・何か（sema）（docs/proposals/028）
      if (question) tokens = tokens.map(function (t) { return t === 'anyone' || t === 'anybody' ? 'someone' : t === 'anything' && byW.sema ? 'something' : t; });
      // somewhere・疑問の anywhere → some place
      var sw = tokens.findIndex(function (t) { return t === 'somewhere' || (t === 'anywhere' && question && tokens.indexOf('not') < 0); });
      if (sw > 0 && byW.pupaka) {
        var goS = tokens.slice(0, sw).some(function (t) { var gs = findVerb(t); return gs && MOTION_VERB[gs.lemma]; });
        tokens = tokens.slice(0, sw).concat(PREPS[tokens[sw - 1]] ? [] : [goS ? 'to' : 'at'], ['some', 'place'], tokens.slice(sw + 1));
      }
      // どこにも・どこでも（docs/proposals/027）: nowhere → every place + 否定、anywhere・everywhere → every place。疑問の anywhere（どこかに）は対象外
      var pi = tokens.findIndex(function (t) { return t === 'nowhere' || t === 'everywhere' || (t === 'anywhere' && (!question || tokens.indexOf('not') >= 0)); });
      if (pi > 0 && byW.pupaka) {
        var goes = tokens.slice(0, pi).some(function (t) { var gv = findVerb(t); return gv && MOTION_VERB[gv.lemma]; });
        var hasPrep = !!PREPS[tokens[pi - 1]] || tokens[pi - 1] === 'to';
        var irE = translateEnTokens(tokens.slice(0, pi).concat(hasPrep ? [] : [goes ? 'to' : 'at'], ['every', 'place'], tokens.slice(pi + 1)), question, notes, opts);
        if (irE && tokens[pi] === 'nowhere') irE.neg = true;
        return irE;
      }
      // not only N（but がない）・do not V only N → no onuli（〜だけを〜するわけではない）。only が not より前なら、これまでどおり
      var notAt = tokens.indexOf('not');
      var onlyAt = notAt < 0 ? -1 : tokens.indexOf('only', notAt);
      if (onlyAt > 0 && notAt > 0 && !question && byW.onuli) {
        var irO = translateEnTokens(tokens.filter(function (t, k) { return k !== notAt && k !== onlyAt; }), question, notes, opts);
        if (irO) irO.advs = [item('no'), item('onuli')].concat(irO.advs);
        return irO;
      }
      // There must be a mistake.・There will be a party.・There has been an accident.: 助動詞・完了の there も「ある・いる」（docs/proposals/061）
      var thM = /^(?:must|may|might|can|could|should|will|would|shall|cannot|has|have|had)$/, tq = question && thM.test(tokens[0]) && tokens[1] === 'there';
      if (tq || tokens[0] === 'there' && thM.test(tokens[1])) {
        var th = tq ? ['there', tokens[0]].concat(tokens.slice(2)) : tokens.slice(), tb = 2;
        while (tb < 5 && th[tb] && th[tb] !== 'be' && th[tb] !== 'been' && (th[tb] === 'not' || th[tb] === 'have' || findAdv(th[tb]))) tb++;
        if (/^be(?:en)?$/.test(th[tb]) && th.length > tb + 1) {
          var irB = translateEnTokens(['there', 'is'].concat(th.slice(tb + 1)), question, notes, opts);
          var irM = irB && translateEnTokens(['it'].concat(th.slice(1, tb), [th[tb] === 'be' ? 'go' : 'gone']), false, [], {});
          if (!irM || irB.verb !== 'alo') return null;
          Object.keys(irM).forEach(function (k) { if (!/^(?:subject|verb|object|pps|complement|notes|question|advs|neg)$/.test(k)) irB[k] = irM[k]; });
          irB.advs = (irM.advs || []).concat(irB.advs || []); irB.neg = irB.neg || irM.neg;
          return irB;
        }
      }
      // There is / are N（… ある・いる）: N alo。There is no N は否定
      var thereAt = tokens[0] === 'there' && BE[tokens[1]] ? 0 : (question && BE[tokens[0]] && tokens[1] === 'there' ? 1 : -1);
      if (thereAt >= 0 && tokens.length > 2 && byW.alo) {
        var beT = tokens[1 - thereAt];
        var thereTok = tokens.slice(2);
        var thereNeg = thereTok[0] === 'no' || thereTok[0] === 'not';
        if (thereNeg) thereTok = thereTok.slice(1);
        if (thereTok[0] === 'any') thereTok = thereTok.slice(1);
        if (thereTok.length && !findNoun(thereTok[0]) && !findAdj(thereTok[0]) && !startsNP(thereTok[0])) thereTok = ['the'].concat(thereTok);
        // There is always / still / only NP（docs/proposals/037）
        var thereAdv = thereTok[0] === 'the' && !startsNP(thereTok[1] || '') ? 1 : 0, tAdv = null;
        if (/^(always|still|often|usually|sometimes|only|already|also|probably|certainly|actually|now|once)$/.test(thereTok[thereAdv] || '') && findAdv(thereTok[thereAdv]) && startsNP(thereTok[thereAdv + 1] || '')) { tAdv = findAdv(thereTok[thereAdv]); thereTok = thereTok.slice(thereAdv + 1); }
        var thereCur = new Cursor(thereTok);
        var thereNP = parseNP(thereCur, { notes: notes, inv: true, there: true });
        var thereRest = thereTok.slice(thereCur.i);
        var irT = null;
        if (thereNP && !thereRest.length) irT = { subject: thereNP.items, advs: [], tense: null, aspect: null, neg: false, question: question, object: null, pps: [], notes: notes, verb: 'alo' };
        else if (thereNP && (thereRest[0] === 'to' && baseVerb(thereRest[1]) || (findAdv(thereRest[0]) || findAdj(thereRest[0]) || /ing$/.test(thereRest[0])) && !findNoun(thereRest[0]))) {
          irT = { subject: thereNP.items, advs: [], tense: null, aspect: null, neg: false, question: question, object: null, pps: [], notes: notes, verb: 'alo' };
          // There was a boy standing there → 立っている男の子
          if (/ing$/.test(thereRest[0]) && findVerb(thereRest[0])) {
            irT = translateEnTokens(['it', beT].concat(thereRest), question, notes, opts);
            if (!irT) return null;
          } else enTail(new Cursor(thereRest), irT, { notes: notes });
        }
        else if (thereNP && PREPS[thereRest[0]]) irT = translateEnTokens(['it', beT].concat(thereRest), false, notes, opts);
        if (irT) {
          if (tAdv) irT.advs = [item(tAdv.w)].concat(irT.advs || []);
          irT.subject = thereNP.items;
          irT.question = question;
          irT.neg = thereNeg;
          if (beT === 'was' || beT === 'were') irT.tense = 'past';
        }
        return irT;
      }
      // 否定の範囲（docs/proposals/025）: Not all / Not everyone → no + 数量語（部分否定）。Nobody / No one / Nothing が主語 → anyone / anything + no（全否定）
      var PARTIAL_EN = { many: 1, much: 1, all: 1, every: 1, everyone: 1, everybody: 1, everything: 1, both: 1 };
      if (tokens[0] === 'not' && PARTIAL_EN[tokens[1]] && !opts.partialDone) {
        var irP = translateEnTokens(tokens.slice(1), question, notes, Object.assign({}, opts, { partialDone: true }));
        if (irP && irP.subject) irP.subject = [item('no')].concat(irP.subject);
        return irP;
      }
      var NEG_SUBJ = { nobody: 'anyone', nothing: 'anything' };
      var negRest = NEG_SUBJ[tokens[0]] ? [NEG_SUBJ[tokens[0]]].concat(tokens.slice(1)) :
        (tokens[0] === 'no' && (tokens[1] === 'one' || tokens[1] === 'body') ? ['anyone'].concat(tokens.slice(2)) : null);
      if (negRest && !question && !opts.partialDone) {
        var irN = translateEnTokens(negRest, question, notes, Object.assign({}, opts, { partialDone: true }));
        if (irN) irN.neg = true;
        return irN;
      }
      var ir = { subject: null, advs: [], tense: null, aspect: null, neg: false, question: question,
        object: null, pps: [], notes: notes };
      var ctx = { notes: notes };

      var whWord = null;
      // what time → wata ula（何時）、how often → aua opi、how long → aua mene taima（どのくらいの時間）（docs/proposals/028）
      if (question && tokens[0] === 'what' && tokens[1] === 'time' && tokens.length > 2) tokens = ['what', 'hour'].concat(tokens.slice(2));
      var whMod = false;
      var whPrefix = [item('wata')];
      if (tokens[0] === 'xwhosewh') { whPrefix = [item('kua')]; tokens = ['what'].concat(tokens.slice(1)); }
      if (question && tokens[0] === 'how') {
        // how old are you? → what year do you have（tu oto wata ila ka?）
        if (tokens[1] === 'old' && BE[tokens[2]] && tokens.length > 3) {
          var oldAux = (tokens[2] === 'was' || tokens[2] === 'were') ? 'did' : (tokens[2] === 'is' ? 'does' : 'do');
          tokens = ['what', 'year', oldAux].concat(tokens.slice(3), ['have']);
        // how many apples do you have? → aua mene apa
        } else if ((tokens[1] === 'many' || tokens[1] === 'much') && tokens[2] && AUX_START[tokens[3]] && findNoun(tokens[2]) && tokens.length > 4) {
          tokens = ['what'].concat(tokens.slice(2));
          whPrefix = [item('aua'), item('mene')];
        // How many people came? → aua mene mana pasu komo ka?（数を聞く語が主語。「どうやって来た」ではない。docs/proposals/062）
        } else if (/^(many|much)$/.test(tokens[1]) && tokens[2] && !AUX_START[tokens[2]] && !opts.howSubj && !tokens.slice(2).some(function (t, k) { return AUX_START[t] && tokens[k + 3] && (/^(i|you|he|she|it|we|they)$/.test(tokens[k + 3]) || DETERMINERS[tokens[k + 3]] || POSSESSIVES[tokens[k + 3]] || /^xnm/.test(tokens[k + 3])); })) {
          var hsN = [], irS = translateEnTokens(tokens.slice(1), true, hsN, Object.assign({}, opts, { howSubj: true }));
          if (irS && irS.subject && irS.subject[0] && irS.subject[0].w === 'mene' && irS.verb) { irS.subject = [item('aua')].concat(irS.subject); return irS; }
        // how much is it? → it is (aua mene)
        } else if (tokens[1] === 'much' && BE[tokens[2]] && tokens.length > 3) {
          tokens = tokens.slice(3).concat([tokens[2], 'howmuch__']);
        // How tall is he? → li pio aua wawe ka?、How often do you go? → tu aua opi iko ka?（docs/proposals/028）
        } else if (tokens[1] && AUX_START[tokens[2]] && tokens.length > 3 && (findAdj(tokens[1]) || findAdv(tokens[1]))) {
          var howAdj = BE[tokens[2]] ? findAdj(tokens[1]) : null;
          var howAdv = howAdj ? null : findAdv(tokens[1]);
          if (howAdj || howAdv) {
            var irH = translateEnTokens(tokens.slice(2), true, notes, Object.assign({}, opts, { howPred: !!howAdj }));
            if (!irH) return null;
            if (howAdj) irH.complement = [item('aua'), item(howAdj.e.w)];
            else irH.advs = [item('aua'), item(howAdv.w)].concat(irH.advs);
            return irH;
          }
        }
      }
      if (question && WH[tokens[0]]) {
        whWord = tokens[0];
        tokens = tokens.slice(1);
        if (whWord === 'what' && tokens[0] && !AUX_START[tokens[0]] && !BE[tokens[0]] && (findNoun(tokens[0]) || findAdj(tokens[0]) && tokens[1] && findNoun(tokens[1]) && tokens[2] && (AUX_START[tokens[2]] || BE[tokens[2]] || MODALS[tokens[2]] || findVerb(tokens[2])) || (AUX_START[tokens[1]] && !/^(if|to|about|else)$/.test(tokens[0]) && !findVerb(tokens[0]) && !startsNP(tokens[0]) && !PREPS[tokens[0]]))) {
          if (!findNoun(tokens[0]) && !UNK_NOUN[tokens[0]]) UNK_NOUN[tokens[0]] = 1;
          whMod = true;
          var cur0 = new Cursor(tokens);
          var hasQty = whPrefix.length === 2;
          var np0 = parseNP(cur0, hasQty ? { notes: [] } : ctx);
          if (np0) {
            // how many のあとの名詞は、複数の mene を重ねない
            var npItems = hasQty ? np0.items.filter(function (it) { return it.w !== 'mene'; }) : np0.items;
            whMod = whPrefix.concat(npItems);
            tokens = tokens.slice(cur0.i);
          }
        }
      }
      // Who are you? → tu pio kua ka?（What is this? と同じ並び）
      if (whWord === 'who' && BE[tokens[0]] && tokens.length > 1 && byW.kua) {
        var whoCur = new Cursor(tokens.slice(1)), whoNP = startsNP(tokens[1]) ? parseNP(whoCur, { notes: notes, inv: true }) : null;
        if (whoNP && !whoCur.more()) {
          ir.subject = whoNP.items; ir.verb = 'pio'; ir.complement = [item('kua')];
          if (tokens[0] === 'was' || tokens[0] === 'were') ir.tense = 'past';
          return ir;
        }
      }
      // 倒置を戻す: aux/be + 主語 + 残り → 主語 + aux + 残り
      var wasInverted = false;
      if (question && AUX_START[tokens[0]] && tokens.length > 1) {
        var skip = tokens[1] === 'not' ? 2 : 1;
        var cur1 = new Cursor(tokens.slice(skip));
        var subj = attachPP(cur1, parseNP(cur1, { notes: ctx.notes, inv: true }), ctx, true);
        // Is this safe?: this・that + 形容詞だけのときは、this が主語
        var demS = tokens.slice(skip), demD = /^(very|so|too|really)$/.test(demS[1] || '') ? 2 : 1;
        if (BE[tokens[0]] && /^(this|that|these|those)$/.test(demS[0] || '') && findAdj(demS[demD] || '') && !demS[demD + 1]) {
          cur1 = new Cursor(demS.slice(0, 1)); subj = parseNP(cur1, { notes: ctx.notes });
        }
        if (subj) {
          var restTok = tokens.slice(skip + cur1.i);
          var subjTok = tokens.slice(skip, skip + cur1.i);
          tokens = subjTok.concat(tokens.slice(0, skip), restTok);
          wasInverted = true;
        }
      }

      var cur = new Cursor(tokens);
      var subjNP = null;
      if (whWord === 'who' || (whWord === 'what' && !wasInverted && !whMod)) {
        subjNP = { items: [item(WH[whWord])] };
        whWord = null;
        if (cur.peek() === 'among' && OBJECT_PRONOUNS[cur.peek(1)]) { cur.next(); subjNP.items.push(item('emote')); subjNP.items = subjNP.items.concat(parseNP(cur, ctx).items); }
      } else {
        // Open the door・Answer the question: 形容詞・名詞と同じ形の動詞で始まる命令（docs/proposals/032）
        var v00 = !question && cur.i === 0 && cur.peek(1) && !opts.inheritSubject ? findVerb(cur.peek()) : null;
        var impV = v00 && v00.form === 'base' && !DETERMINERS[cur.peek()] && !QUANT_IMP[cur.peek()] && (DETERMINERS[cur.peek(1)] || POSSESSIVES[cur.peek(1)] || OBJECT_PRONOUNS[cur.peek(1)]);
        // Drink water. / Change trains.: 名詞でもある動詞 + 裸の名詞。ほかに動詞がなければ命令と読む（docs/proposals/044）
        if (!impV && !question && v00 && v00.form === 'base' && !DETERMINERS[cur.peek()] && !QUANT_IMP[cur.peek()] && findNoun(cur.peek()) && cur.peek(1) && (startsNP(cur.peek(1)) || /^(much|hard|well)$/.test(cur.peek(1)) || PREPS[cur.peek(1)] && /^(dance|play|work|walk|talk|travel|swim|run|drive|study|rest|jump|dream|cook|move)$/.test(cur.peek()) || findAdv(cur.peek(1)) && !findNoun(cur.peek(1))) && !/^(cal|bnd|frac|qty|xadv)/.test(cur.peek(1))) {
          var restV = tokens.slice(tokens.indexOf(cur.peek()) + 1);
          impV = !restV.some(function (w) { var v = findVerb(w); return BE[w] || MODALS[w] || AUX_START[w] || w === ',' || v && !findNoun(w) && !findAdj(w); });
        }
        subjNP = impV || (opts.verbFirst && findVerb(cur.peek() || '')) ? null : parseGerundSubject(cur, ctx) || attachPP(cur, parseNP(cur, ctx), ctx, false);
      }
      if (!subjNP && !wasInverted && whMod && whMod.length && cur.peek() && (AUX_START[cur.peek()] || findVerb(cur.peek()))) { subjNP = { items: whMod }; whMod = false; whWord = null; }   // Which book is larger?
      if (!subjNP && !(cur.peek() && (AUX_START[cur.peek()] || findVerb(cur.peek()) || (cur.peek() === 'never' && cur.peek(1))))) {
        return null;
      }
      if (!subjNP && !opts.inheritSubject && !question) notes.push('主語が見つからない文です。');
      ir.subject = subjNP ? subjNP.items : (opts.inheritSubject || null);

      // 助動詞・否定・副詞
      var verbTok = null;
      var beForm = null;
      var perfect = false;
      var progressive = false;
      var modal = null;
      var doMain = false, doSeen = false;
      while (cur.more()) {
        var tk = cur.peek();
        // I do my homework・What did you do?: do が本動詞（topo）。次が not か動詞なら助動詞
        if (tk === 'do' || tk === 'does' || tk === 'did') {
          var dn = cur.peek(1), dv = dn ? findVerb(dn) : null;
          if (wasInverted && !doSeen && !modal && !ir.hyp && ir.tense !== 'future') { doSeen = true; dn = 'not'; }
          if (!dn || (dn !== 'not' && dn !== 'never' && !(dv && dv.form === 'base' && !DETERMINERS[dn] && !POSSESSIVES[dn] && !OBJECT_PRONOUNS[dn]) && (startsNP(dn) || PREPS[dn] || (/^(well|better|so)$/.test(dn) && (!cur.peek(2) || PREPS[cur.peek(2)])) || /^(anything|something|nothing|everything|that|it|tomorrow|today|tonight|yesterday|now|next|then|first|here|there)$/.test(dn)))) { doMain = true; break; }
        }
        if (tk === 'do' || tk === 'does') { cur.next(); continue; }
        if (tk === 'did') { ir.tense = 'past'; cur.next(); continue; }
        // could（docs/proposals/032）: if の文では wutu kani、could be は mei（かもしれない）、ほかは できた（kani pasu）
        if (tk === 'could') {
          cur.next();
          if (opts.hyp) { ir.hyp = true; modal = 'kani'; }
          else if (cur.peek() === 'be' && !question && byW.mei) modal = 'mei';
          else { modal = 'kani'; if (!opts.wish) ir.tense = 'past'; }
          continue;
        }
        if (tk === 'will') { ir.tense = 'future'; cur.next(); continue; }
        if (tk === 'would') { ir.hyp = true; cur.next(); continue; }
        if (MODALS[tk]) { modal = MODALS[tk]; cur.next(); continue; }
        if (tk === 'not') { ir.neg = true; cur.next(); continue; }
        if (tk === 'never') { ir.advs.push(item('nepi')); cur.next(); continue; }
        if (tooDegree(cur)) {
          cur.next();
          ir.advs.push(item('tui'));
          if (cur.peek() === 'much') cur.next();
          continue;
        }
        if ((tk === 'have' || tk === 'has' || tk === 'had') && cur.peek(1)) {
          // have + (not / never / ever / just / already) + 過去分詞。read のように原形と同じ形の過去分詞も読む（docs/proposals/020）
          var hk = 1;
          while (cur.peek(hk) && (PERFECT_ADV[cur.peek(hk)] || (findAdv(cur.peek(hk)) && !findVerb(cur.peek(hk)) && !findNoun(cur.peek(hk)) && !findAdj(cur.peek(hk)) && cur.peek(hk + 1) && findVerb(cur.peek(hk + 1)) && findVerb(cur.peek(hk + 1)).form !== 'base'))) hk++;
          var nv = cur.peek(hk) ? findVerb(cur.peek(hk)) : null;
          var isPP = nv && (nv.form === 'pp' || nv.form === 'past' || (nv.form === 'base' && (SAME_PP[nv.lemma] || PP_BASE[nv.lemma])));
          var afterNot = hk > 1 && !!nv;
          var isBeen = cur.peek(hk) === 'been';
          // should have + 過去分詞は、過去の「〜するべきだった」（sati pasu V。日本語側と同じ）
          if ((isPP || afterNot || isBeen) && cur.peek(-1) === 'should') { ir.tense = 'past'; cur.next(); continue; }
          if (isPP || afterNot || isBeen) { perfect = true; if (tk === 'had') ir.tense = 'past'; cur.next(); continue; }
        }
        // be about to V は「これから〜する」。suni（すぐに）を副詞の位置に置き、be は使わない（docs/proposals/022）
        if (beForm && tk === 'about' && cur.peek(1) === 'to' && cur.peek(2) && findVerb(cur.peek(2)) && findVerb(cur.peek(2)).form === 'base') {
          if (beForm === 'was' || beForm === 'were') ir.tense = 'past';
          beForm = null;
          ir.advs.push(item('suni'));
          cur.next(); cur.next();
          continue;
        }
        // have been to X は「行ったことがある」。been を gone に読み替えて、行く（iko）+ 前置詞句にする（docs/proposals/020）
        if (tk === 'been' && perfect && (cur.peek(1) === 'to' || cur.peek(1) === 'there' || cur.peek(1) === 'here')) { cur.t[cur.i] = 'gone'; break; }
        if (BE[tk]) { beForm = tk; cur.next(); continue; }
        var adv = findAdv(tk);
        if (adv && !findVerb(tk) && !findNoun(tk) && !findAdj(tk)) {
          cur.next();
          // do not always eat → no aloi（いつも〜するわけではない）。not necessarily も同じ（docs/proposals/025）
          if (ir.neg && (adv.w === 'aloi' || adv.w === 'suli')) { ir.advs.push(item('no'), item(adv.w)); ir.neg = false; continue; }
          ir.advs.push(item(adv.w));
          continue;
        }
        break;
      }
      // have just + 過去分詞 は、過去（onuli pasu）と同じ形にする（docs/proposals/020）
      if (perfect && ir.advs.some(function (a) { return a.w === 'onuli'; })) { perfect = false; if (!ir.tense) ir.tense = 'past'; }
      if (modal) ir.advs.unshift(item(modal));
      if (beForm === 'was' || beForm === 'were') ir.tense = 'past';

      // 年齢: I am 20 years old
      var ageB = beForm && /^bnd__/.test(cur.peek() || '') && /^years?$/.test(cur.peek(2) || '') && cur.peek(3) === 'old' ? cur.next().slice(5) : null;
      if (beForm && cur.peek() && (/^[0-9]+$/.test(cur.peek()) || NUMWORDS[cur.peek()] !== undefined)) {
        var save = cur.i;
        var age = numberFrom(cur);
        if (age !== null && (cur.peek() === 'years' || cur.peek() === 'year')) {
          cur.next(); if (cur.peek() === 'old') cur.next();
          ir.verb = 'oto';
          ir.object = words(ageB ? boundWords(ageB, numberToLogi(age)) : numberToLogi(age)).concat([item('ila')]);
          return ir;
        }
        cur.i = save;
      }

      // 変化（docs/proposals/015）
      var chgV = cur.peek() ? changeVerbOf(cur.peek()) : null;
      if (chgV && parseEnChange(cur, ctx, ir, chgV)) {
        if (chgV.form === 'past' && !ir.tense && !perfect) ir.tense = 'past';
        if (beForm && chgV.form === 'ing') ir.aspect = 'prog';
        if (perfect) ir.aspect = 'perf';
        return finishEn(ir, whWord, whMod);
      }

      var unkIng = beForm && ir.subject && /^[a-z]{3,}ing$/.test(cur.peek() || '') && !findVerb(cur.peek()) && !findNoun(cur.peek()) && !findAdj(cur.peek()) && !PREPS[cur.peek()];
      // My hobby is reading books → 補語の動名詞（進行形ではない）
      if (beForm && !whWord && !perfect && ir.subject && cur.peek() && findVerb(cur.peek()) && findVerb(cur.peek()).form === 'ing' && HOBBY_EN[headNounEn(cur)]) cur.t.splice(cur.i, 1, 'to', findVerb(cur.peek()).lemma);
      if (beForm && !unkIng && !(cur.peek() && findVerb(cur.peek()) && findVerb(cur.peek()).form === 'ing' && !findAdj(cur.peek()))) {
        // be + 補語 / 場所
        ir.verb = 'pio';
        var prepTok = cur.peek();
        if (PREPS[prepTok] && cur.peek(1) && !(prepTok === 'to' && baseVerb(cur.peek(1)))) {
          // 場所: alo + 前置詞句
          ir.verb = 'alo';
          cur.next();
          var locNP = parseNP(cur, ctx);
          var pw = PREPS[prepTok];
          if (locNP) ir.pps.push(prepEn(prepTok, locNP.items));
          else if (whWord) { ir.pps.push([item(pw), item(WH[whWord])]); whWord = null; }
          else ir.pps.push([item(pw)]);
          enTail(cur, ir, ctx);
          return finishEn(ir, whWord, whMod);
        }
        if (whWord === 'where' || whWord === 'when') {
          ir.verb = 'alo';
          ir.pps.push([item('atute'), item(WH[whWord])]);
          whWord = null;
          return finishEn(ir, whWord, whMod);
        }
        if (whWord === 'what' && !(cur.peek() && findAdj(cur.peek()) && !cur.peek(2))) {
          ir.complement = [item('wata')];
          whWord = null;
          return finishEn(ir, whWord, whMod);
        }
        // My dream is to go there → 補語の動名詞
        if (cur.peek() === 'to' && cur.peek(1) && baseVerb(cur.peek(1))) {
          cur.next();
          var bgv = findVerb(cur.next());
          ir.complement = [item(bgv.e.w + 'na', { gerund: bgv.e.w })];
          if (causeTail(cur, ctx, bgv.lemma, ir.complement)) { /* させる */ }
          else if (cur.peek() && !PREPS[cur.peek()] && startsNP(cur.peek())) { var bgo = parseNP(cur, ctx); if (bgo) ir.complement = ir.complement.concat(bgo.items); }
          enTail(cur, ir, ctx);
          return finishEn(ir, whWord, whMod);
        }
        // 補語
        var comp = [];
        var save2 = cur.i;
        var degAdv = cur.peek();
        if (degAdv === 'little' && byW.sumoli && cur.peek(1) && findAdj(cur.peek(1))) {
          // a little + 形容詞は、very と同じく副詞の位置（li sumoli pio sulite）
          cur.next();
          ir.advs.push(item('sumoli'));
        } else if (degAdv === 'very' || degAdv === 'too' || degAdv === 'more' || degAdv === 'most') {
          cur.next();
          if (degAdv === 'more') comp.push(item('moli'));
          else if (degAdv === 'most') comp.push(item('mosi'));
          else comp.push(item(degAdv === 'very' ? 'peli' : 'tui'));
        }
        if (cur.peek() === 'the' && cur.peek(1) === 'same' && cur.peek(2) === 'as') {
          cur.next(); cur.next(); cur.next();
          var refSame = parseNP(cur, ctx);
          ir.complement = [item('seme'), item('tote')].concat(refSame ? refSame.items : []);
          return finishEn(ir, whWord, whMod);
        }
        if (cur.peek() === 'as' && cur.peek(1) && findAdj(cur.peek(1))) {
          notes.push('「as ~ as」は未対応です。');
        }
        var adjTok = cur.peek();
        var adj = adjTok ? findAdj(adjTok) : null;
        var nounAlso = adjTok ? findNoun(adjTok) : null;
        var adjFollowedByNoun = !!(cur.peek(1) && startsNP(cur.peek(1)) && !/^(than|every|this|last|next|today|yesterday|tomorrow)$/.test(cur.peek(1)));
        // This is good news・They are important people: 冠詞のない「形容詞+名詞」（docs/proposals/063）
        var bareNP63 = false;
        if (adj && (adjFollowedByNoun || cur.peek(1) === 'and' && cur.peek(2) && findAdj(cur.peek(2)) && !clauseStartsAt(cur.t, cur.i + 2)) && !whWord) {
          var b63 = cur.i + 1;
          while (cur.t[b63] && (findAdj(cur.t[b63]) || own(NAME_BY_KEY, cur.t[b63]) || /^(and|very)$/.test(cur.t[b63]) && cur.t[b63 + 1] && findAdj(cur.t[b63 + 1])) && cur.t[b63 + 1] && (findNoun(cur.t[b63 + 1]) || findAdj(cur.t[b63 + 1]))) b63++;
          var h63 = cur.t[b63];
          bareNP63 = !!(h63 && findNoun(h63) && !findAdj(h63) && !findAdv(h63) && !PRONOUNS[h63] && !DETERMINERS[h63] && !POSSESSIVES[h63] && !PREPS[h63] && !own(NAME_BY_KEY, h63) && !/^(morning|evening|night|afternoon|times?|years?|days?|weeks?|months?|hours?|minutes?|cal__.*|bnd__.*)$/.test(h63) && !clauseStartsAt(cur.t, cur.i + 1));
        }
        if (adj && !bareNP63 && (!nounAlso || !adjFollowedByNoun)) {
          cur.next();
          if (adj.deg === 'comp' && !comp.length) comp.push(item('moli'));
          if (adj.deg === 'sup') comp.push(item('mosi'));
          // easy / difficult / hard to V → ise / tipike + 動名詞（docs/proposals/018）。hard は「難しい」と読む
          var toAdj = TO_ADJ_EN[adjTok] && byW[TO_ADJ_EN[adjTok]] && cur.peek() === 'to' && cur.peek(1) && findVerb(cur.peek(1)) &&
            findVerb(cur.peek(1)).form === 'base' ? TO_ADJ_EN[adjTok] : null;
          if (toAdj) {
            cur.next();
            var tv = findVerb(cur.next());
            comp.push(item(toAdj), item(tv.e.w + 'na', { gerund: tv.e.w }));
            if (causeTail(cur, ctx, tv.lemma, comp)) { /* させる */ }
            else if (cur.peek() && startsNP(cur.peek()) && !PREPS[cur.peek()]) {
              var tobj = parseNP(cur, ctx);
              if (tobj) comp = comp.concat(tobj.items);
            }
          } else comp.push(item(adj.e.w));
          if (cur.peek() === 'than') {
            cur.next();
            var ref = parseNP(cur, ctx);
            comp.push(item('tanute'));
            if (ref) comp = comp.concat(ref.items);
          }
          ir.complement = comp;
          // A and B の形容詞（nice and cool）
          while (/^(and|but|or)$/.test(cur.peek() || '') && isAdjEnd(cur.t, cur.i + (/^(very|so|too)$/.test(cur.peek(1) || '') ? 2 : 1))) {
            comp.push(item({ and: 'e', but: 'patu', or: 'o' }[cur.next()]));
            if (/^(very|so|too)$/.test(cur.peek())) comp.push(item(cur.next() === 'too' ? 'tui' : 'peli'));
            comp.push(item(findAdj(cur.next()).e.w));
          }
          // What are you good at?
          if (whWord && (whWord === 'what' || whWord === 'who') && PREPS[cur.peek()] && !cur.peek(1)) { ir.pps.push([item(PREPS[cur.next()]), item(WH[whWord])]); whWord = null; }
          // 形容詞のあとの前置詞句（the youngest in us・happy in the house）
          enTail(cur, ir, ctx);
          return finishEn(ir, whWord, whMod);
        }
        cur.i = save2;
        // Tom isn't here today.: here がいる場所、today は時
        if (!whWord && !opts.howPred && /^(today|yesterday|tomorrow|tonight)$/.test(cur.peek() || '') && ir.advs.some(function (a) { return /^(ili|teli|upusi|tonesi|apali)$/.test(a.w); })) { ir.verb = 'alo'; enTail(cur, ir, ctx); return finishEn(ir, whWord, whMod); }
        var npc = parseNP(cur, ctx);
        if (npc) {
          ir.complement = comp.concat(npc.items);
          enTail(cur, ir, ctx);
          return finishEn(ir, whWord, whMod);
        }
        if (cur.more()) { ir.complement = [unknown(cur.next())]; enTail(cur, ir, ctx); }
        else if (!whWord && !opts.howPred && ir.advs.some(function (a) { return a.w === 'ili' || a.w === 'teli'; })) ir.verb = 'alo';   // He is here → li ili alo
        return finishEn(ir, whWord, whMod);
      }

      // 一般動詞
      var vtok = cur.peek();
      if (!vtok) return null;
      var verb = findVerb(vtok);
      if (!verb) {
        // 辞書にない動詞: 主語があれば、そこだけ [語?] にして続きを訳す（docs/proposals/032）
        var nounVerb = findNoun(vtok) && !(subjNP && !beForm && NOM_EN[cur.t[0]] && cur.i > 0) && !(!subjNP && (ir.neg || cur.t[0] === 'never'));
        if ((!ir.subject && !(!question && (ir.neg || cur.t[0] === 'never'))) || whWord && !unkIng || beForm && !/ing$/.test(vtok) || !/^[a-z]+( [a-z]+)*$/.test(vtok) || nounVerb || PREPS[vtok] || own(EN_NOT_VERB, vtok)) { ir.verb = null; return null; }
        verb = { e: { w: '?' }, form: /ing$/.test(vtok) ? 'ing' : /ed$|ed up$|ed out$/.test(vtok) ? 'past' : 'base', lemma: vtok };
        ir.verbItem = unknown(vtok);
      }
      cur.next();
      if (beForm && verb.form === 'ing') progressive = true;
      if (progressive) ir.aspect = 'prog';
      if (perfect) ir.aspect = 'perf';
      if (verb.form === 'past' && !ir.tense && !perfect) ir.tense = 'past';
      // He put it here: 原形と同じ形の過去形。三人称単数で -s がなければ過去
      if (verb.form === 'base' && SAME_PP[verb.lemma] && !ir.tense && !perfect && !modal && !doSeen && !ir.neg && !ir.hyp && !question && subjNP && subjNP.items.length === 1 && (subjNP.items[0].w === 'li' || (byW[subjNP.items[0].w] || {}).name)) ir.tense = 'past';
      ir.verb = verb.e.w;
      var lemma = verb.lemma;
      // come to V は「〜するようになる」（pekomo + 動名詞）。plan と同じ to + 動詞の扱いにする（docs/proposals/022）
      // 目的（come to see you）と区別するため、気持ち・理解の動詞（like・love・know など）が続くときだけ
      var comeTo = lemma === 'come' && cur.peek() === 'to' && cur.peek(1) && findVerb(cur.peek(1)) && findVerb(cur.peek(1)).form === 'base' && COME_TO_STATE[findVerb(cur.peek(1)).lemma];
      if (comeTo && byW.pekomo) {
        ir.verb = 'pekomo';
        lemma = 'plan';
      }
      // keep ~ing は「続ける」（konupo）。keep だけなら kipo（保つ・与える）のまま（docs/proposals/018）
      if (lemma === 'keep' && byW.konupo && cur.peek() && findVerb(cur.peek()) && findVerb(cur.peek()).form === 'ing') ir.verb = 'konupo';
      // It depends on what he bought → tepepo onute li pasu puo wata ka（docs/proposals/040）
      if (lemma === 'depend' && /^(on|upon)$/.test(cur.peek()) && cur.peek(1) && (WH[cur.peek(1)] || /^(which|whether|if|xwhosewh)$/.test(cur.peek(1)))) {
        var dpC = cur.t.slice(cur.i + 1), dpQ = translateEnTokens(['i', 'know', dpC[0] === 'when' ? 'xwhen' : dpC[0] === 'if' ? 'whether' : dpC[0]].concat(dpC.slice(1)), false, notes, {});
        if (dpQ && dpQ.object && dpQ.object.length && dpQ.object[dpQ.object.length - 1].w === 'ka') { ir.pps.push([item('onute')].concat(dpQ.object)); cur.i = cur.t.length; return finishEn(ir, whWord, whMod); }
      }
      // 間接疑問（docs/proposals/009）: asked what I ate / know whether he comes → 節 + ka
      var qWord = cur.peek();
      var qRecipient = null;
      if (QUESTION_EN[lemma]) for (var wq = 0; wq < 2; wq++) if (cur.peek(wq) === 'which' && (findNoun(cur.peek(wq + 1) || '') || findVerb(cur.peek(wq + 1) || ''))) { cur.t = cur.t.slice(); cur.t[cur.i + wq] = 'what'; qWord = cur.peek(); }
      if (QUESTION_EN[lemma] && OBJ_NOM[qWord] && cur.peek(1) && (cur.peek(1) === 'whether' || /^(xwhosewh|which)$/.test(cur.peek(1)) || (WH[cur.peek(1)] && cur.peek(1) !== 'when'))) {
        qRecipient = PRONOUNS[OBJ_NOM[qWord]];
        cur.next();
        qWord = cur.peek();
      }
      // how to swim・what to do → aua suwimo ka・sati topo wata ka（主語なしの間接疑問。docs/proposals/031）
      var wtAt = WH[cur.peek()] || cur.peek() === 'which' ? 0 : (OBJ_NOM[cur.peek()] || (findNoun(cur.peek() || '') || {}).e && findNoun(cur.peek()).e.name) && (WH[cur.peek(1)] || cur.peek(1) === 'which') ? 1 : -1;
      if (wtAt >= 0 && (QUESTION_EN[lemma] || /^(teach|show|tell|learn|forget|explain|decide|understand|see|find)$/.test(lemma)) && !(OBJ_NOM[cur.peek()] ? false : clauseStartsAt(cur.t, cur.i + wtAt + 1))) {
        var toAt = cur.t.indexOf('to', cur.i + wtAt + 1);
        var wtW = cur.peek(wtAt), wtN = cur.t.slice(cur.i + wtAt + 1, toAt), wtV = toAt > 0 ? findVerb(cur.t[toAt + 1] || '') : null;
        if (toAt > 0 && wtN.length <= 2 && (/^(be|do)$/.test(cur.t[toAt + 1]) || wtV && wtV.form === 'base')) {
          var wtSub = translateEnTokens([wtW].concat(wtN, wtW === 'how' ? ['do'] : ['should'], ['i'], cur.t[toAt + 1] === 'do' && toAt + 2 >= cur.t.length ? ['do'] : cur.t.slice(toAt + 1)), true, notes, {});
          if (wtSub) {
            wtSub.subject = null;
            ir.object = generate(wtSub).concat([item('ka')]);
            if (qRecipient && !wtAt) ir.pps.push([item('tote'), item(qRecipient)]);
            if (wtAt) ir.pps.push([item('tote')].concat(OBJ_NOM[cur.peek()] ? [item(PRONOUNS[OBJ_NOM[cur.peek()]])] : [item(findNoun(cur.peek()).e.w)]));
            cur.i = cur.t.length;
            return finishEn(ir, whWord, whMod);
          }
        }
      }
      var qLen = (QUESTION_EN[lemma] || thinkQ) && qWord ? whPhraseLen(cur.t, cur.i) : 1;
      if (qLen > 1 || thinkQ && qWord && WH[qWord]) {
        thinkQ = false;
        var qPhrase = cur.t.slice(cur.i, cur.i + qLen), qAfter = cur.t.slice(cur.i + qLen);
        if (qPhrase[0] === 'xwhen') qPhrase = ['when'];
        var q0 = qAfter[0] || '', q1 = qAfter[1] || '', whSubj = BE[q0] || MODALS[q0] || AUX_START[q0] || findVerb(q0) && !findNoun(q0) && !PRONOUNS[q0] || findVerb(q0) && (DETERMINERS[q1] || POSSESSIVES[q1] || PRONOUNS[q1]);
        if (whSubj && qPhrase[0] === 'whom') qPhrase = ['who'];
        var qpSub = translateEnTokens(!whSubj && clauseStartsAt(qAfter, 0) ? whFront(qPhrase, qAfter) : qPhrase.concat(qAfter), true, notes, {});
        if (qpSub) {
          ir.object = generate(qpSub).concat([item('ka')]);
          if (qRecipient) ir.pps.push([item('tote'), item(qRecipient)]);
          cur.i = cur.t.length;
          return finishEn(ir, whWord, whMod);
        }
      }
      if (QUESTION_EN[lemma] && qWord && (qWord === 'whether' || (WH[qWord] && qWord !== 'when' && qWord !== 'which'))) {
        var qRest = cur.t.slice(cur.i + 1);
        var qSub = null;
        if (qWord === 'xwhen') qWord = 'when';
        if (qWord === 'whether') qSub = translateEnTokens(qRest, false, notes, {});
        else if (clauseStartsAt(qRest, 0)) qSub = translateEnTokens(whFront(qWord === 'who' && !(BE[qRest[0]] || AUX_START[qRest[0]] || MODALS[qRest[0]]) ? 'whom' : qWord, qRest), true, notes, {});
        else qSub = translateEnTokens([qWord].concat(qRest), true, notes, {});
        if (qSub) {
          ir.object = generate(qSub).concat([item('ka')]);
          if (qRecipient) ir.pps.push([item('tote'), item(qRecipient)]);
          cur.i = cur.t.length;
          return finishEn(ir, whWord, whMod);
        }
      }
      // 間接命令・依頼（docs/proposals/009）: told me to V → juo mi sati V、asked me to V → tano、ordered me to V → olo
      var cmdVerb = TELL_EN[lemma];
      // told Tom to V・asked my brother to V（人の名前・名詞句。docs/proposals/036）
      var cmdN = cmdVerb && cur.peek() ? OBJ_NOM[cur.peek()] && !(cur.peek() === 'her' && !/^(to|not)$/.test(cur.peek(1) || '')) ? 1 : cur.t.indexOf('to', cur.i) > cur.i ? npLen(cur.t.slice(cur.i, cur.t.indexOf('to', cur.i) - (cur.t[cur.t.indexOf('to', cur.i) - 1] === 'not' ? 1 : 0)), 0) : 0 : 0;
      if (cmdVerb && byW[cmdVerb] && cmdN) {
        var cmdNeg = cur.peek(cmdN) === 'not';
        if (cur.peek(cmdN + (cmdNeg ? 1 : 0)) === 'to' && cur.peek(cmdN + (cmdNeg ? 2 : 1)) && baseVerb(cur.peek(cmdN + (cmdNeg ? 2 : 1)))) {
          var cmdRest = cur.t.slice(cur.i + cmdN + (cmdNeg ? 2 : 1));
          var cmdSub = translateEnTokens((cmdN === 1 && OBJ_NOM[cur.peek()] ? [OBJ_NOM[cur.peek()]] : cur.t.slice(cur.i, cur.i + cmdN)).concat(['should']).concat(cmdNeg ? ['not'] : [], cmdRest), false, notes, {});
          if (cmdSub) {
            ir.verb = cmdVerb;
            ir.object = generate(cmdSub);
            cur.i = cur.t.length;
            return finishEn(ir, whWord, whMod);
          }
        }
      }
      if (/^xhear_/.test(cur.peek() || '')) {
        var hearNP = parseNP(new Cursor(cur.next().slice(6).split('_').map(function (w) { return w; })), { notes: [] }), hearW = cur.t[cur.i - 1].slice(6);
        ir.pps.push([item('tote')].concat(OBJ_NOM[hearW] ? [item(PRONOUNS[OBJ_NOM[hearW]])] : hearNP ? hearNP.items : [unknown(hearW)]));
      }
      if (COMPLEMENT_EN[lemma]) {
        var restTok = cur.t.slice(cur.i);
        var hasThat = restTok[0] === 'that';
        var clauseTok = hasThat ? restTok.slice(1) : restTok;
        if (hasThat && clauseTok.length > 1 && (COMPLEMENT_EN[lemma] === 1 || clauseStartsAt(clauseTok, 0)) || (COMPLEMENT_EN[lemma] === 1 || NOM_EN[clauseTok[0]] && !OBJECT_PRONOUNS[clauseTok[0]]) && clauseStartsAt(clauseTok, 0)) {
          if (lemma === 'wish') clauseTok = clauseTok.filter(function (w) { return w !== 'would'; });
          var subIr = translateEnTokens(clauseTok, false, notes, { hyp: lemma === 'wish' });
          if (subIr && lemma === 'wish') { subIr.hyp = true; if (subIr.tense === 'past') subIr.tense = null; ir.hyp = false; }
          if (subIr) {
            ir.object = generate(subIr);
            cur.i = cur.t.length;
            return finishEn(ir, whWord, whMod);
          }
        }
      }
      // want 人 to V・allow 人 to V・let 人 V → 動詞 + 人 + tote + 動名詞（使役の koso li tote komona と同じ並び。docs/proposals/030）
      var pt = PERSON_TO[lemma];
      if (pt && cur.peek() && startsNP(cur.peek()) && !(lemma === 'like' && !ir.hyp)) {
        var ptSave = cur.i;
        var who = parseNP(cur, { notes: [] });
        var hasTo = cur.peek() === 'to';
        var pv0 = cur.peek(hasTo ? 1 : 0);
        var pv1 = pv0 && who ? (pv0 === 'be' ? { form: 'base' } : findVerb(pv0)) : null;
        if (who && (hasTo && pt !== 'have' || pt === 'bare' || pt === 'have' && !hasTo && isAnimate(who.items) && pv1 && pv1.lemma === pv0 && !findPrep39(pv0)) && pv1 && (pv1.form === 'base' || pv1.lemma === pv0) && (hasTo || !findNoun(pv0) || cur.peek(1) || isAnimate(who.items))) {
          var innerIr = translateEnTokens(['i'].concat(cur.t.slice(cur.i + (hasTo ? 1 : 0))), false, notes, {});
          if (innerIr && innerIr.verb) {
            if (lemma === 'like') { ir.verb = 'wonuto'; ir.hyp = false; }
            if (/^(let|have)$/.test(lemma) && byW.koso) ir.verb = 'koso';
            ir.object = who.items.concat([item('tote')], innerIr.neg ? [item('no')] : [], [item(innerIr.verb + 'na', { gerund: innerIr.verb })], innerIr.object || [], innerIr.complement || [], innerIr.advs, innerIr.extra || []);
            ir.pps = ir.pps.concat(innerIr.pps);
            cur.i = cur.t.length;
            return finishEn(ir, whWord, whMod);
          }
        }
        cur.i = ptSave;
      }
      // seem・look・sound + 形容詞 → simo + 形容詞（docs/proposals/032）
      if (lemma === 'seem' && cur.peek()) {
        var sk = /^(very|so|too|really|quite)$/.test(cur.peek()) ? 1 : cur.peek() === 'more' ? 1 : 0;
        var sAdj = findAdj(cur.peek(sk) || '');
        var sThan = sAdj && cur.peek(sk + 1) === 'than' && cur.peek(sk + 2) && !clauseStartsAt(cur.t, cur.i + sk + 2);
        if (sAdj && (sThan || isAdjEnd(cur.t, cur.i + sk))) {
          ir.complement = [];
          if (cur.peek() === 'more' || sAdj.deg === 'comp') ir.complement.push(item('moli'));
          else if (sk) ir.complement.push(item(cur.peek() === 'too' ? 'tui' : 'peli'));
          ir.complement.push(item(sAdj.e.w));
          cur.i += sk + 1;
          if (sThan) { cur.next(); var sTn = parseNP(cur, { notes: [] }); if (sTn) ir.pps.push([item('tanute')].concat(sTn.items)); }
          enTail(cur, ir, ctx);
          return finishEn(ir, whWord, whMod);
        }
      }
      // see・hear・feel + 目的語 + 動詞 → 内容の節（docs/proposals/031・032）
      if (/^(see|hear|watch|feel|notice)$/.test(lemma) && cur.peek() && startsNP(cur.peek())) {
        var psv = cur.i, pwho = parseNP(cur, { notes: [], inv: true }), pwt = cur.t.slice(psv, cur.i), pnx = cur.peek();
        var pvb = pwho && pnx && !PREPS[pnx] && !findAdv(pnx) ? findVerb(pnx) : null;
        if (pvb && (pvb.form === 'ing' || pvb.form === 'base')) {
          var psub = translateEnTokens((OBJ_NOM[pwt[0]] ? [OBJ_NOM[pwt[0]]] : pwt).concat(pvb.form === 'ing' ? ['is'] : [], cur.t.slice(cur.i)), false, notes, {});
          if (psub && psub.verb) { ir.object = generate(psub); cur.i = cur.t.length; return finishEn(ir, whWord, whMod); }
        }
        cur.i = psv;
      }
      // 目的語・前置詞句・副詞
      var guard = 0;
      while (cur.more() && guard++ < 20) {
        var t2 = cur.peek();
        // 目的 in order to V / so as to V / to V（docs/proposals/007）: pote + 動名詞（目的語・前置詞句つき）
        var purposeSkip = 0;
        if (t2 === 'in' && cur.peek(1) === 'order' && cur.peek(2) === 'to') purposeSkip = 3;
        else if (t2 === 'so' && cur.peek(1) === 'as' && cur.peek(2) === 'to') purposeSkip = 3;
        else if (t2 === 'to' && !VERB_WANTS_GERUND[lemma] && !(TO_COMPLEMENT[lemma] && !(lemma === 'have' && ir.object)) && (ir.object || ir.pps.length > 0 || MOTION_VERB[lemma])) purposeSkip = 1;
        if (purposeSkip && byW.pote) {
          var pv = cur.peek(purposeSkip) ? findVerb(cur.peek(purposeSkip)) : null;
          if (cur.peek(purposeSkip) === 'do' && byW.topo) pv = { e: byW.topo, form: 'base', lemma: 'do' };
          var plain = !!pv && pv.form === 'base' && (purposeSkip === 3 || !findNoun(cur.peek(purposeSkip)) || ir.pps.length > 0 || !!ir.object);
          if (plain) {
            for (var sk = 0; sk < purposeSkip; sk++) cur.next();
            cur.next();
            var pitems = [item('pote'), item(pv.e.w + 'na', { gerund: pv.e.w })];
            if (causeTail(cur, ctx, pv.lemma, pitems)) { ir.pps.push(pitems); continue; }
            if (cur.peek() && startsNP(cur.peek()) && !PREPS[cur.peek()]) {
              var pobj = parseNP(cur, ctx);
              if (pobj) pitems = pitems.concat(pobj.items);
            }
            while (cur.more() && PREPS[cur.peek()]) {
              var pprep = PREPS[cur.next()];
              var ppnp = parseNP(cur, ctx);
              if (!ppnp) break;
              pitems = pitems.concat([item(pprep)], ppnp.items);
            }
            ir.pps.push(pitems);
            continue;
          }
        }
        var ntV = t2 === 'not' && cur.peek(1) === 'to' && VERB_WANTS_GERUND[lemma] && cur.peek(2) && findVerb(cur.peek(2));   // decided not to go（docs/proposals/037）
        if (ntV || t2 === 'to' && VERB_WANTS_GERUND[lemma] && cur.peek(1) && findVerb(cur.peek(1))) {
          cur.next();
          if (ntV) cur.next();
          var gv = findVerb(cur.next());
          ir.object = (ntV ? [item('no')] : []).concat([item(gv.e.w + 'na', { gerund: gv.e.w })]);
          if (gv.lemma === 'be') beAdj(cur, ir.object);
          // tried to stop laughing: 動名詞のあとの動名詞（docs/proposals/047）
          var gi = GER_AFTER47[gv.lemma] && findVerb(cur.peek() || '');
          if (gi && gi.form === 'ing' && !findAdj(cur.peek())) { cur.next(); ir.object.push(item(gi.e.w + 'na', { gerund: gi.e.w })); }
          causeTail(cur, ctx, gv.lemma, ir.object);
          // want to learn how to swim → … lilunona aua suwimo ka
          if ((WH[cur.peek()] || WH[cur.peek(1)] && startsNP(cur.peek())) && cur.t.indexOf('to', cur.i) > 0) {
            var hwIr = translateEnTokens(['i', gv.lemma].concat(cur.t.slice(cur.i)), false, notes, {});
            if (hwIr && hwIr.object) { ir.object = ir.object.concat(hwIr.object); ir.pps = ir.pps.concat(hwIr.pps); cur.i = cur.t.length; return finishEn(ir, whWord, whMod); }
          }
          continue;
        }
        if (PREPS[t2]) {
          cur.next();
          var pnp = parseNP(cur, ctx);
          if (pnp) ir.pps.push(prepEn(t2, pnp.items));
          else if (whWord && (whWord === 'where' || whWord === 'when' || (!cur.more() && !(whMod && whMod.length) && (whWord === 'what' || whWord === 'who' || whWord === 'whom')))) { ir.pps.push([item(PREPS[t2]), item(WH[whWord])]); whWord = null; }
          else if (whMod && whMod.length && !cur.more()) { ir.pps.push([item(PREPS[t2])].concat(whMod)); whMod = false; whWord = null; }
          else if (cur.more() && /^[a-z]{3,}$/.test(cur.peek()) && !own(EN_FUNC, cur.peek()) && !AUX_START[cur.peek()] && !BE[cur.peek()] && !WH[cur.peek()] && !own(CONN_EN, cur.peek()) && !findAdv(cur.peek()) && !(findVerb(cur.peek()) && findVerb(cur.peek()).form === 'ing')) ir.pps.push([item(PREPS[t2]), unknown(cur.next())]);
          continue;
        }
        if (/^qty__/.test(t2)) { ir.pps.push(words(cur.next().slice(5).split('_'))); continue; }
        if (enTimeNP(cur, ir, ctx)) continue;
        var gv2 = findVerb(t2);
        if (gv2 && gv2.form === 'ing' && (VERB_WANTS_GERUND[lemma] || (!findNoun(t2) && !findAdj(t2) && !MOTION_VERB[lemma] && !/^(sit|stand|lie|be|spend)$/.test(lemma))) && !ir.object) {
          cur.next();
          ir.object = [item(gv2.e.w + 'na', { gerund: gv2.e.w })];
          if (gv2.lemma === 'be') beAdj(cur, ir.object);
          causeTail(cur, ctx, gv2.lemma, ir.object);
          continue;
        }
        if (tooDegree(cur)) {
          cur.next();
          ir.advs.push(item('tui'));
          if (cur.peek() === 'much') cur.next();
          continue;
        }
        // all / all of it → epuli（全部）: 動詞のあと、代名詞の目的語の前か文末（docs/proposals/024）
        if (t2 === 'all' && byW.epule && ADV_OF.epule && ((cur.peek(1) === 'of' && PRONOUNS[cur.peek(2)]) || !cur.peek(1))) {
          cur.next();
          if (cur.peek() === 'of') cur.next();
          ir.advs.push(item(ADV_OF.epule));
          continue;
        }
        // He has more books than me → oto moli pupa tanute mi（docs/proposals/032）
        if (t2 === 'than' && byW.tanute && ir.object && ir.object.some(function (x) { return x.w === 'moli' || x.w === 'lese'; }) && cur.peek(1) && startsNP(cur.peek(1))) {
          cur.next();
          var thNP = parseNP(cur, { notes: ctx.notes });
          if (thNP) { ir.pps.push([item('tanute')].concat(thNP.items)); if (/^(do|does|did|has|have|had|is|are|was|were)$/.test(cur.peek() || '') && !cur.peek(1)) cur.next(); continue; }
        }
        if (t2 === 'than' && byW.tanute && cur.peek(1) && (startsNP(cur.peek(1)) || /ing$/.test(cur.peek(1)) && (findVerb(cur.peek(1)) || {}).form === 'ing') && ir.advs.some(function (x) { return x.w === 'moli'; })) {
          cur.next();
          var thV = (findVerb(cur.peek()) || {}).form === 'ing' && parseGerundSubject(cur, { notes: ctx.notes }) || parseNP(cur, { notes: ctx.notes });
          if (thV) {
            var mi0 = ir.advs.findIndex(function (x) { return x.w === 'moli'; }), aft = ir.advs[mi0 + 1];
            ir.advs.splice(mi0, aft && !NON_DEGREE_ADV[aft.w] ? 2 : 1);
            ir.pps.push([item('moli')].concat(aft && !NON_DEGREE_ADV[aft.w] ? [aft] : [], [item('tanute')], thV.items));
            if (/^(do|does|did|has|have|had|is|are|was|were|can|could|will)$/.test(cur.peek() || '') && !cur.peek(1)) cur.next();
            continue;
          }
        }
        // runs faster than me → moli + 副詞 + tanute（docs/proposals/032）
        var cmpAdv = compAdv(t2);
        if (cmpAdv && (!cur.peek(1) || cur.peek(1) === 'than' || PREPS[cur.peek(1)] || findAdv(cur.peek(1)))) {
          cur.next();
          ir.advs.push(item(cmpAdv.deg === 'sup' ? 'mosi' : 'moli'), item(cmpAdv.w));
          continue;
        }
        var moreN = t2 === 'more' && cur.peek(1) && findNoun(cur.peek(1)) && !findAdj(cur.peek(1));
        var adv2 = moreN ? null : findAdv(t2);
        if (adv2 && !findNoun(t2) && (!findAdj(t2) || !cur.peek(1) || !startsNP(cur.peek(1)))) {
          cur.next();
          if (adv2.w === 'mosi' || adv2.w === 'moli' || adv2.w === 'peli') {
            // very / most などは後ろの副詞・形容詞にかかる
            var after = cur.peek();
            if (after && findAdv(after)) { ir.advs.push(item(adv2.w)); continue; }
            ir.advs.push(item(adv2.w));
            continue;
          }
          // do not always eat → no aloi（いつも〜するわけではない）。not necessarily も同じ（docs/proposals/025）
          if (ir.neg && (adv2.w === 'aloi' || adv2.w === 'suli')) { ir.advs.push(item('no'), item(adv2.w)); ir.neg = false; continue; }
          ir.advs.push(item(adv2.w));
          continue;
        }
        if (startsNP(t2) || moreN) {
          var np = parseNP(cur, ctx);
          if (np) {
            if (!ir.object) {
              ir.object = np.items;
              // 授与動詞: V 受け手 物 → V 物 tote 受け手（buy などの恩恵の動詞は pote。docs/proposals/019）
              if (cur.more() && startsNP(cur.peek()) && !(/^(today|yesterday|tomorrow|tonight)$/.test(cur.peek()) || /^(last|this|next|every)$/.test(cur.peek()) && (/^(week|month|year|spring|summer|autumn|fall|winter|weekend|term|semester|time)$/.test(cur.peek(1) || '') || timeNounKind([item((findNoun(cur.peek(1) || '') || { e: {} }).e.w)]))) && np.items.length === 1 && byW[np.items[0].w] && byW[np.items[0].w].pos === 'pronoun') {
                var np2 = parseNP(cur, ctx);
                // make + 目的語 + 名詞: 役割・身分の名詞は「〜にした」（koso + 目的語 + 名詞）、それ以外は「作ってくれた」（meko + 物 + pote + 受け手）（docs/proposals/023）
                if (np2 && lemma === 'make' && byW.meko) {
                  if (np2.items.some(function (it) { return ROLE_W[it.w]; })) ir.object = np.items.concat(np2.items);
                  else { ir.verb = 'meko'; ir.pps.push([item('pote')].concat(np.items)); ir.object = np2.items; }
                } else
                if (np2) { ir.pps.push([item(BENEFACTIVE_EN[lemma] ? 'pote' : 'tote')].concat(np.items)); ir.object = np2.items; }
              }
            } else ir.pps.push(np.items);
            continue;
          }
        }
        // keep the room clean・find him kind: 目的語 + 形容詞
        if (ir.object && !ir.pps.length && /^(keep|find|leave|make|get|paint|think|consider|open|push|drive|set|turn)$/.test(lemma) && isAdjEnd(cur.t, cur.i + (/^(very|so|too|more)$/.test(t2) ? 1 : 0))) {
          if (/^(very|so|too|more)$/.test(t2)) { ir.object = ir.object.concat([item({ too: 'tui', more: 'moli' }[t2] || 'peli')]); cur.next(); }
          ir.object = ir.object.concat([item(findAdj(cur.next()).e.w)]);
          if (/^(get|make|drive|turn)$/.test(lemma)) ir.verb = 'koso';
          continue;
        }
        // 未登録語
        ir.object = (ir.object || []).concat([unknown(cur.next())]);
      }
      // make + 名詞だけ（目的語が1つ）は「作る」（meko）。代名詞が続く make him come などは、これまでどおり koso（docs/proposals/023）
      if (lemma === 'make' && ir.verb === 'koso' && byW.meko && ir.object && ir.pps.every(function (p) { return /^(pote|inute|atute|witute|pulomute|tupite|onute|epule|iliu|pasuta|nete|to)$/.test(p[0] && p[0].w || ''); }) &&
        !(ir.object.length > 1 && ir.object[0] && !/^(iliu|teliu)$/.test(ir.object[0].w) && byW[ir.object[0].w] && byW[ir.object[0].w].pos === 'pronoun' && !/ (?:make|makes|made|making) (?:my|your|his|our|their|her) (?:own )?(?:breakfast|lunch|dinner|supper|tea|coffee|bed|cake|dress|clothes|choice|decision|living|way|plan|plans|reservation|reservations) /.test(' ' + cur.t.join(' ') + ' '))) ir.verb = 'meko';
      if (lemma === 'make' && ir.verb === 'koso' && byW.meko && whWord === 'what' && !whMod && !ir.object && !ir.complement && !ir.pps.length) ir.verb = 'meko';   // What did you make? → meko
      return finishEn(ir, whWord, whMod);
    }

    function finishEn(ir, whWord, whMod) {
      var wh = whWord;
      if (whMod && whMod.length) {
        if (ir.verb && ir.verb !== 'pio') ir.object = whMod;
        else ir.complement = whMod;
      } else if (wh) {
        if (wh === 'why' || wh === 'how') {
          ir.advs.unshift(item(WH[wh]));
        } else if (wh === 'where' || wh === 'when') {
          var motion = ir.verb === 'iko' || ir.verb === 'komo';
          ir.pps.push([item(wh === 'where' && motion ? 'tote' : 'atute'), item(WH[wh])]);
        } else if (wh === 'what' || wh === 'whom') {
          if (ir.verb && ir.verb !== 'pio' && ir.object && ir.object.length === 1 && ir.object[0].gerund) ir.object = ir.object.concat([item(WH[wh])]);
          else if (ir.verb && ir.verb !== 'pio') ir.object = [item(WH[wh])];
          else ir.complement = [item(WH[wh])];
        }
      }
      return ir;
    }

    var EN_NOT_VERB = {};
    'and or but not that than as so to of if the a an all both either neither nor just only even here there then very too up down in out on off away back'.split(' ').forEach(function (w) { EN_NOT_VERB[w] = 1; });
    var AUX_START = { do: 1, does: 1, did: 1, is: 1, are: 1, am: 1, was: 1, were: 1, will: 1, can: 1, could: 1, must: 1,
      may: 1, might: 1, should: 1, have: 1, has: 1, had: 1, would: 1 };

    var QUESTION_EN = { ask: 1, know: 1, wonder: 1, remember: 1, recall: 1, discuss: 1, mind: 1, doubt: 1, hear: 1, imagine: 1, realize: 1, notice: 1, forget: 1, check: 1, tell: 1, explain: 1, show: 1, decide: 1, see: 1, learn: 1, guess: 1, understand: 1, care: 1 };
    var TELL_EN = { tell: 'juo', ask: 'tano', order: 'olo' };
    var OBJ_NOM = { me: 'i', you: 'you', him: 'he', her: 'she', us: 'we', them: 'they' };
    // 間接疑問の節（what he ate）を、直接疑問の語順（what did he eat）に直す
    function whFront(wh, tokens) {
      var cur = new Cursor(tokens);
      var np = parseNP(cur, { notes: [] });
      if (!np) return [].concat(wh, tokens);
      var subjTok = tokens.slice(0, cur.i);
      var nx = cur.peek();
      var rest = tokens.slice(cur.i + 1);
      // how he did it: did が本動詞
      if (/^(do|does|did)$/.test(nx) && rest[0] !== 'not' && !(rest[0] && findVerb(rest[0]) && !PRONOUNS[rest[0]] && (!findNoun(rest[0]) || rest[1]))) return [].concat(wh, nx, subjTok, ['do'], rest);
      if (AUX_START[nx] || MODALS[nx] || BE[nx]) return [].concat(wh, nx, subjTok, rest);
      var v = nx ? findVerb(nx) : null;
      if (!v) return [].concat(wh, tokens);
      // he read・she put: 三人称なのに s が付かない動詞は過去
      var third = /^(he|she|it)$/.test(subjTok[0]) || (/^(the|my|your|his|her|our|their|this|that|a|an)$/.test(subjTok[0]) && !(np.items || []).some(function (x) { return x.w === 'mene'; }) && SAME_PP[v.lemma]);
      return [].concat(wh, v.form === 'past' || (v.form === 'base' && third && (SAME_PP[v.lemma] || v.lemma === 'read')) ? 'did' : (v.form === 's' ? 'does' : 'do'), subjTok, [v.lemma], rest);
    }
    // 疑問詞の句の長さ: how many books・how old・whose book・what kind of book（docs/proposals/040）。1語だけなら 1
    function whPhraseLen(t, i) {
      var w = t[i], a = t[i + 1] || '';
      if (!/^(how|what|which|xwhosewh)$/.test(w) || !a || PRONOUNS[a] || DETERMINERS[a] || BE[a] || MODALS[a] || AUX_START[a]) return 1;
      if (w === 'how' && !/^(many|much)$/.test(a)) return (findAdj(a) || findAdv(a)) && (clauseStartsAt(t, i + 2) || a === 'often') ? 2 : 1;
      if (w !== 'how' && !findNoun(a) && !findAdj(a)) return 1;
      for (var n = /^(many|much)$/.test(a) && t[i + 2] && findNoun(t[i + 2]) && !PRONOUNS[t[i + 2]] && !DETERMINERS[t[i + 2]] && !findNoun(t[i + 2]).e.name ? 3 : 2; n <= 6 && t[i + n]; n++) {
        var x = t[i + n];
        if (x === 'of') continue;
        if (t[i + n - 1] !== 'of' && (clauseStartsAt(t, i + n) || BE[x] || MODALS[x] || AUX_START[x] || findVerb(x) && !findNoun(x) && findVerb(x).form !== 'ing')) return n;
      }
      return 1;
    }
    var thinkQ = false;

    var COMPLEMENT_EN = { seem: 1, appear: 1, think: 1, know: 1, believe: 1, say: 1, hope: 1, guess: 1, notice: 1, wish: 1, suppose: 1, imagine: 1, realize: 1, insist: 2, explain: 2, hear: 2, find: 2, admit: 2, prove: 2, complain: 2, feel: 2, see: 2, understand: 2, learn: 2, decide: 2, promise: 2, discover: 2, report: 2, claim: 2, declare: 2, fear: 2, expect: 2, remember: 2, forget: 2, doubt: 2, pretend: 2, reply: 2, answer: 2, announce: 2, suggest: 2, mean: 2, show: 2, write: 2, warn: 2 };
    // 従属接続語: その節の頭に付く（節の順序は原文のまま）
    var SUB_EN = { if: 'ipu', because: 'pikosu', since: 'pikosu', when: 'wenute', while: 'wailu', before: 'pipolu',
      after: 'aputi', until: 'utilu', unless: 'ulesu', although: 'oluto', though: 'oluto', xasif: 'kasolu' };

    // tokens[i] から主語つきの節（名詞句 + 動詞・助動詞）が始まるか
    // I washed the car and cooked dinner: 前の動詞が過去形なら、and のあとの -ed は形容詞ではなく動詞
    function pastVerbAfter(prev, tok, next) {
      var v = findVerb(tok || '');
      return !!(v && v.form === 'past' && next && !BE[next] && prev.some(function (w, k) { var p = (k || !findAdj(w)) && findVerb(w); return p && p.form === 'past' && !findNoun(w) && !DETERMINERS[prev[k - 1]] && !BE[prev[k - 1]]; }));
    }
    function clauseStartsAt(tokens, i) {
      if ((tokens[i] === 'there' && (BE[tokens[i + 1]] || /^(?:must|may|might|can|could|should|will|would|has|have|had)$/.test(tokens[i + 1] || '') && tokens.slice(i + 2, i + 5).some(function (w) { return w === 'be' || w === 'been'; }))) || /^(nobody|nothing)$/.test(tokens[i] || '') || (tokens[i] === 'no' && tokens[i + 1] === 'one')) return !!tokens[i + 1];
      // reading books is fun: 動名詞 + 目的語 が主語（docs/proposals/061）
      if (/ing$/.test(tokens[i] || '') && findVerb(tokens[i]) && !findNoun(tokens[i]) && !findAdj(tokens[i]) && tokens[i + 1] && startsNP(tokens[i + 1])) {
        var gc = new Cursor(tokens.slice(i + 1)); if (parseNP(gc, { notes: [] }) && /^(is|was|isn't|wasn't)$/.test(gc.peek() || '')) return true;
      }
      var cur = new Cursor(tokens.slice(i));
      var np = parseNP(cur, { notes: [] });
      if (!np) return false;
      var nx = cur.peek();
      if (!nx) return false;
      if (AUX_START[nx] || MODALS[nx] || BE[nx] || nx === 'not') return true;
      var v = findVerb(nx);
      var pronounSubject = cur.i === 1 && !!PRONOUNS[tokens[i]];
      return !!(v && (v.form === 'past' || v.form === 's' || v.form === 'base') && (!findNoun(nx) || pronounSubject || v.form === 'past' && nx === 'saw'));
    }

    // not only A but also B（docs/proposals/027）→ 2つの節（no onuli / patu … olusi）。形が合わなければ null
    function splitNotOnly(tokens) {
      var i = tokens.findIndex(function (t, k) { return t === 'not' && tokens[k + 1] === 'only'; });
      var j = i < 0 ? -1 : tokens.indexOf('but', i);
      if (j < 0 || !byW.onuli || !byW.olusi) return null;
      var pre = tokens.slice(0, i);
      var a = tokens.slice(i + 2, tokens[j - 1] === ',' ? j - 1 : j);
      var b = tokens.slice(j + 1);
      if (b[b.length - 1] === 'too') b = b.slice(0, -1);
      var alsoAt = b.indexOf('also');
      if (alsoAt >= 0) b = b.slice(0, alsoAt).concat(b.slice(alsoAt + 1));
      if (!a.length || !b.length || a.indexOf(',') >= 0) return null;
      if (i === 0) {
        var cur;
        if (AUX_START[a[0]] || BE[a[0]]) {
          // Not only did he sing, but he also danced
          cur = new Cursor(a.slice(1));
          if (!parseNP(cur, { notes: [] })) return null;
          a = a.slice(1, 1 + cur.i).concat([a[0]], a.slice(1 + cur.i));
        } else {
          // Not only he but also she came
          cur = new Cursor(b);
          if (!parseNP(cur, { notes: [] }) || cur.i >= b.length) return null;
          a = a.concat(b.slice(cur.i));
        }
      } else {
        a = pre.concat(a);
        if (!clauseStartsAt(b, 0)) b = pre.concat(b);
      }
      return [{ tokens: a, conn: null, sub: null, adv: ['no', 'onuli'] }, { tokens: b, conn: 'patu', sub: null, adv: ['olusi'] }];
    }

    // 文を節に分け、つなぐ語（patu・sonu・e・o）と従属接続語（ipu・pikosu など）を決める
    var TIME_CONJ_PREP = { before: 'pipolu', after: 'aputi', until: 'utilu', since: 'pulomute', till: 'utilu' };
    Object.keys(TIME_CONJ_PREP).forEach(function (w) { if (!PREPS[w] && byW[TIME_CONJ_PREP[w]]) PREPS[w] = TIME_CONJ_PREP[w]; });
    // can read and write・should not drink and drive・is reading and writing: 助動詞・be・have・to は、and・or のあとの動詞にもかかる（docs/proposals/042）
    var STATIVE_EN = { need: 1, want: 1, like: 1, love: 1, hate: 1, know: 1, think: 1, have: 1, feel: 1, hope: 1, believe: 1, understand: 1, mean: 1 };
    var INTRANS_EN = { die: 1, laugh: 1, cry: 1, fall: 1, go: 1, come: 1, leave: 1, run: 1, sleep: 1, smile: 1, walk: 1, arrive: 1, return: 1, stop: 1, start: 1, begin: 1, decide: 1, sit: 1, stand: 1 };
    function sharedAux(P, rest, conn, question) {
      var v2 = findVerb(rest[0] || ''), form = v2 && v2.form, n = P.length, j, g, k, v1;
      if (!v2 || AUX_START[rest[0]] || BE[rest[0]] || MODALS[rest[0]] || PRONOUNS[rest[0]] || P.some(function (w, q) { return q && /^(who|which|xwho|xwhich|whose|if|when)$/.test(w) || w === 'there' && BE[P[q + 1]]; })) return null;
      var skip = function (q) { while (q < n && (P[q] === 'not' || P[q] === 'both' || P[q] === 'either' || (findAdv(P[q]) && !findVerb(P[q])))) q++; return q; };
      var bareV1 = function (q) { q++; while (q < n && findAdv(P[q]) && !PREPS[P[q]]) q++; return q >= n; };
      var clear = findVerbOnly(rest[0], rest[1]);
      if (form === 'base') {
        for (j = n - 1; j >= 0; j--) {
          g = P[j];
          if (g !== 'to' && !MODALS[g] && !/^(do|does|did|will|would|could|should|might|may|shall)$/.test(g)) continue;
          k = skip(j + 1); v1 = findVerb(P[k] || '');
          if (j === 0 && question && g !== 'to' && P[1]) {
            var sl = npLen(P, 1); k = skip(1 + sl); v1 = findVerb(P[k] || '');
            if (!sl || !v1 || v1.form !== 'base' || (!clear && !bareV1(k))) return null;
            return { kind: 'aux', tokens: P.slice(1, 1 + sl).concat([g], P.slice(1 + sl, k)).concat(rest), v1: v1.e.w, neg: false };
          }
          if (!v1 || v1.form !== 'base' || (BE[P[k]] && g !== 'to') || (!clear && !bareV1(k))) { if (g === 'to') continue; return null; }
          if (g !== 'to' && STATIVE_EN[v2.lemma] && !/^(he|she|it)$/.test(P[0])) return null;
          var neg = P.slice(0, k).indexOf('not') >= 0;
          if (/^(do|does|did)$/.test(g) && !neg) return null;
          if (g === 'to' && P[j - 1] === 'going' && /^(am|is|are)$/.test(P[j - 2] || '')) return { kind: 'aux', tokens: P.slice(0, j - 2).concat(['will'], rest), v1: v1.e.w, neg: false };
          return { kind: g === 'to' ? 'to' : 'aux', tokens: P.slice(0, k).concat(rest), rest: rest, v1: v1.e.w, neg: neg };
        }
        return null;
      }
      if (/ing$/.test(rest[0])) {
        for (j = n - 1; j > 0; j--) {
          v1 = /ing$/.test(P[j]) ? findVerb(P[j]) : null;
          if (!v1 || (!clear && !bareV1(j))) continue;
          for (g = j - 1; g > 0 && (P[g] === 'not' || (findAdv(P[g]) && !BE[P[g]])); g--);
          return { kind: BE[P[g]] ? 'aux' : 'to', tokens: P.slice(0, j).concat(rest), rest: [v2.lemma].concat(rest.slice(1)), v1: v1.e.w, neg: P.slice(0, j).indexOf('not') >= 0 };
        }
        return null;
      }
      for (j = n - 1; j > 0; j--) {
        if (!BE[P[j]] && !/^(have|has|had|been)$/.test(P[j])) continue;
        k = skip(j + 1); v1 = findVerb(P[k] || '');
        if (!v1 || (v1.form === 'base' && !/^(cut|put|hit|shut|set|hurt|read|let)$/.test(P[k])) || /ing$|s$/.test(P[k]) || findAdj(P[k])) return null;
        if (BE[P[j]] || P[j] === 'been') { if (INTRANS_EN[v2.lemma] || startsNP(rest[1] || '') || !/^(?:past|pp)$/.test(form)) return null; }
        else if (/^(went|saw|did|took|gave|came|ate|wrote|drank|sang|swam|began|broke|chose|drove|fell|flew|forgot|got|knew|rode|rose|ran|spoke|stole|threw|wore|woke|was|were|grew|drew|hid|bit|became)$/.test(rest[0])) return null;
        return { kind: 'aux', tokens: P.slice(0, k).concat(rest), v1: v1.e.w, neg: P.slice(0, k).indexOf('not') >= 0 };
      }
      return null;
    }

    function splitEn(tokens, question) {
      if (!question || tokens.indexOf(',') > 0) tokens = unfront(tokens, question);
      // is a good cook and often invites friends: 副詞を節の終わりへ送る（動詞で始まる節にする）
      for (var av = 1; av < tokens.length - 2; av++) if ((tokens[av] === 'and' || tokens[av] === 'or') && /^(often|always|usually|sometimes|never|also|quickly|slowly|quietly|carefully|finally|suddenly|soon|really)$/.test(tokens[av + 1]) && findVerb(tokens[av + 2]) && /^(s|past)$/.test(findVerb(tokens[av + 2]).form) && tokens[av + 1] !== 'never') {
        var ae = av + 3; while (ae < tokens.length && !/^(,|and|or|but|because|when|if|while|so|before|after|until)$/.test(tokens[ae])) ae++;
        tokens = tokens.slice(0, av).concat([tokens[av] === 'and' ? 'andthen__' : 'or'], tokens.slice(av + 2, ae), [tokens[av + 1]], tokens.slice(ae));
      }
      var segs = [];
      var cur = [];
      var conn = null;
      var sub = null;
      var verbFirst = false;
      var shared = null;
      function push() {
        if (cur.length) {
          var sh = shared && sharedAux(shared, cur, conn, question);
          segs.push({ tokens: sh && sh.kind === 'aux' ? sh.tokens : cur, conn: conn, sub: sub, verbFirst: verbFirst && !(sh && sh.kind === 'aux'), share: sh && sh.kind === 'to' ? sh : null });
        }
        cur = []; conn = null; sub = null; verbFirst = false; shared = null;
      }
      for (var i = 0; i < tokens.length; i++) {
        var t = tokens[i];
        var startsClause = clauseStartsAt(tokens, i + 1);
        if (t === ',') {
          var nx = tokens[i + 1];
          // will wash, cook and clean: 助動詞のあとに並ぶ動詞
          if (nx && !startsClause && !sub && tokens.slice(i + 2, i + 8).some(function (w) { return w === 'and' || w === 'or'; }) && (cur.length || segs.length)) {
            var pc = cur.length ? cur : segs[segs.length - 1].share ? segs[segs.length - 1].share.tokens : segs[segs.length - 1].tokens;
            if (sharedAux(pc, [nx, tokens[i + 2]], 'and', question)) { push(); conn = 'e'; verbFirst = true; shared = pc; continue; }
          }
          // I cleaned my room, washed my clothes, and cooked dinner: 動詞が続くコンマは「e」
          if (nx && !startsClause && !sub && cur.length > 1 && (verbFirst || clauseStartsAt(cur, 0)) && findVerb(nx) && !PRONOUNS[nx] && (pastVerbAfter(cur, nx, tokens[i + 2]) || findVerbOnly(nx, tokens[i + 2]) || /(ed|ing)$/.test(nx) && tokens[i + 2] && startsNP(tokens[i + 2])) && tokens.indexOf('and', i) > 0) { push(); conn = 'e'; verbFirst = true; continue; }
          if (nx === 'but' || nx === 'so' || nx === 'and' || nx === 'or' || SUB_EN[nx] || startsClause || sub) push();
          else if (nx && startsNP(nx)) cur.push('and'); // 「A, B and C」の並べ方
          continue;
        }
        if (t === 'andthen__') { push(); conn = 'e'; verbFirst = true; continue; }
        if (t === 'but' || t === 'whereas') { push(); conn = 'patu'; continue; }
        // 対比 on the other hand（docs/proposals/007）。あとのコンマは読み飛ばす
        if (t === 'on' && tokens[i + 1] === 'the' && tokens[i + 2] === 'other' && tokens[i + 3] === 'hand') {
          push(); conn = 'patu'; i += (tokens[i + 4] === ',' ? 4 : 3); continue;
        }
        // 様態 as（docs/proposals/007）: あとに節が続くときだけ
        if (t === 'as' && startsClause && byW.kasolu) { push(); sub = 'kasolu'; continue; }
        if (t === 'so' && startsClause) { push(); conn = 'sonu'; continue; }
        // before・after・until は、あとに節がなく名詞句だけなら前置詞と同じに読む（docs/proposals/028）
        if (SUB_EN[t] && !(question && i === 0 && t === 'when') && !(TIME_CONJ_PREP[t] && !startsClause)) { push(); sub = SUB_EN[t]; continue; }
        // Both he and I came・He and I came: and の前にまだ動詞がなければ、名詞どうしの and
        if ((t === 'and' || t === 'or') && cur.length && !sub && !verbFirst && startsNP(cur[0] === 'both' || cur[0] === 'either' ? cur[1] : cur[0]) && !clauseStartsAt(cur, cur[0] === 'both' || cur[0] === 'either' ? 1 : 0) &&
          !cur.some(function (w) { return AUX_START[w] || BE[w]; }) && !(findVerb(cur[0]) && !findNoun(cur[0]))) { cur.push(t); continue; }
        if ((t === 'and' || t === 'or') && !startsClause && !(cur.length ? sub : 0) && tokens[i + 1]) {
          var lastS = segs[segs.length - 1] || { tokens: [] }, pSeg = cur.length ? cur : lastS.share ? lastS.share.tokens : lastS.tokens; if (cur.length && shared) { var hs = sharedAux(shared, cur, conn, question); if (hs) pSeg = hs.tokens; }
          var shr = sharedAux(pSeg, [tokens[i + 1], tokens[i + 2]].filter(Boolean), t, question);
          if (shr) { push(); conn = t === 'and' || (shr.neg && shr.kind === 'aux') ? 'e' : 'o'; verbFirst = true; shared = pSeg; continue; }
        }
        if ((t === 'and' || t === 'or') && (startsClause || (tokens[i + 1] && (findVerbOnly(tokens[i + 1], tokens[i + 2]) || pastVerbAfter(cur.length ? cur : (segs[segs.length - 1] || { tokens: [] }).tokens, tokens[i + 1], tokens[i + 2]))))) {
          push(); conn = t === 'and' ? 'e' : 'o'; if (!startsClause) verbFirst = true; continue;
        }
        cur.push(t);
      }
      push();
      return segs.map(function (sg) {
        return { tokens: sg.tokens, conn: sg.conn, sub: sg.sub, verbFirst: sg.verbFirst, share: sg.share,
          hyp: sg.sub === 'ipu' && sg.tokens.indexOf('were') >= 0 };
      });
    }

    // 暦と時刻（docs/proposals/008）: 月の名前・o'clock・年を、Logi の語列を持つ 1 語（cal__ で始まる）にまとめる
    var MONTHS = { january: 1, february: 2, march: 3, april: 4, may: 5, june: 6, july: 7, august: 8, september: 9,
      october: 10, november: 11, december: 12 };
    var CAL_PREPS = { in: 1, on: 1, of: 1, since: 1, until: 1, from: 1, during: 1, by: 1, before: 1, after: 1 };
    function calToken(list) { return 'cal__' + list.join('_'); }
    var WEEKDAY_EN = { monday: 1, tuesday: 1, wednesday: 1, thursday: 1, friday: 1, saturday: 1, sunday: 1 };
    function rewriteEnCalendar(tokens) {
      var out = [];
      var isNum = function (t) { return t !== undefined && /^[0-9]+$/.test(t); };
      for (var ti = 0; ti < tokens.length; ti++) {
        var w0 = tokens[ti], w1 = tokens[ti + 1], w2 = tokens[ti + 2];
        var prev = out[out.length - 1];
        if (isNum(w0) && w1 === 'o' && w2 === 'clock') {
          var mm = isNum(tokens[ti + 3]) && tokens[ti + 4] === 'xminute' ? parseInt(tokens[ti + 3], 10) : 0;
          out.push(calToken(['ula'].concat(numberToLogi(parseInt(w0, 10)), mm ? ['minuta'].concat(numberToLogi(mm)) : []))); ti += mm ? 4 : 2; if (/^(a|p)$/.test(tokens[ti + 1]) && tokens[ti + 2] === 'm') ti += 2; continue;
        }
        if (byW.senuka && ORDINALS[w0] && w1 === 'century') { if (out[out.length - 1] === 'the') out.pop(); out.push(calToken(['senuka'].concat(numberToLogi(ORDINALS[w0])))); ti += 1; continue; }
        // 5th bus・page twenty・room 12・bus number five → 名詞 + semuna + 数（docs/proposals/044）
        if (isNum(w0) && /^(st|nd|rd|th)$/.test(w1 || '') && w2 !== 'century' && !MONTHS[w2] && w2 !== 'of' && !MONTHS[prev] && w2 && findNoun(w2) && parseInt(w0, 10) <= 1000) { out.push('ord__' + parseInt(w0, 10)); ti += 1; continue; }
        var lbN = w1 === 'number' && w2 !== undefined ? w2 : w1, lbV = isNum(lbN || '') ? parseInt(lbN, 10) : NUMWORDS[lbN];
        if (/^(page|chapter|room|number|lesson|platform|gate|bus|line|question|track|part|step|unit|floor|car|seat|exit|level|grade|class)$/.test(w0) && lbV >= 1 && lbV <= 1000 && !(tokens[ti + (lbN === w2 && w1 === 'number' ? 3 : 2)] && findNoun(tokens[ti + (w1 === 'number' ? 3 : 2)]))) { if (/^(a|the)$/.test(prev)) out.pop(); if (!POSSESSIVES[prev] && !DETERMINERS[prev]) out.push('the'); out.push('ord__' + lbV, w0); ti += w1 === 'number' ? 2 : 1; continue; }
        // The test is next week.
        if (BE[prev] && /^(next|last)$/.test(w0) && w1 && !w2 && (WEEKDAY_EN[w1] || /^(week|month|year|summer|winter|spring|fall|autumn)$/.test(w1))) { var twN = findNoun(w1); if (twN) { out.push(calToken([w0 === 'next' ? 'nete' : 'sese', twN.e.w])); ti += 1; continue; } }
        // from nine（to five）・since nine → ula ja（docs/proposals/043）
        var hr = isNum(w0) ? parseInt(w0, 10) : NUMWORDS[w0];
        if ((prev === 'from' || prev === 'since') && hr >= 1 && hr <= 12 && (!w1 || /^(to|until|till|every|on|in|and|,)$/.test(w1))) { out.push(calToken(['ula'].concat(numberToLogi(hr)))); if (/^(to|until|till)$/.test(w1 || '') && (NUMWORDS[w2] >= 1 && NUMWORDS[w2] <= 12 || isNum(w2 || '') && parseInt(w2, 10) <= 12)) { out.push('until', calToken(['ula'].concat(numberToLogi(isNum(w2) ? parseInt(w2, 10) : NUMWORDS[w2])))); ti += 2; } continue; }
        if (MONTHS[w0] && (w0 !== 'may' || CAL_PREPS[prev] || (ti === 0 && /^(comes|is|was|has|starts|begins|ends|follows|brings)$/.test(w1 || '')) || (ti === 0 && isNum(w1)))) {
          var list = ['monata'].concat(numberToLogi(MONTHS[w0]));
          var j = ti + 1;
          var yearNum = null;
          if (isNum(tokens[j]) && parseInt(tokens[j], 10) <= 31) {
            list = list.concat(['teia'], numberToLogi(parseInt(tokens[j], 10)));
            j++;
            if (/^(st|nd|rd|th)$/.test(tokens[j] || '')) j++;
            if (tokens[j] === ',' && isNum(tokens[j + 1]) && parseInt(tokens[j + 1], 10) >= 100) j++;
          }
          if (isNum(tokens[j]) && parseInt(tokens[j], 10) >= 100) { yearNum = parseInt(tokens[j], 10); j++; }
          if (yearNum !== null) list = ['ila'].concat(numberToLogi(yearNum), list);
          out.push(calToken(list));
          ti = j - 1;
          continue;
        }
        // the 19th century → senuka pa pulu ja（docs/proposals/032）
        if (byW.senuka && isNum(w0) && /^(st|nd|rd|th)$/.test(w1 || '') && w2 === 'century') {
          if (out[out.length - 1] === 'the') out.pop();
          out.push(calToken(['senuka'].concat(numberToLogi(parseInt(w0, 10))))); ti += 2; continue;
        }
        if (isNum(w0) && parseInt(w0, 10) >= 1000 && parseInt(w0, 10) < 3000 && !(prev === 'by' && w1 && findNoun(w1)) && /^(in|since|until|by|from|before|after)$/.test(prev) && (/^(in|since|until|by)$/.test(prev) || parseInt(w0, 10) < 2200 && !(w1 && findNoun(w1)))) {
          out.push(calToken(['ila'].concat(numberToLogi(parseInt(w0, 10))))); continue;
        }
        out.push(w0);
      }
      return out;
    }

    // 比較の続き（docs/proposals/014）。as ~ as・better than（動詞のあと）・the + 最上級・最上級の of を、Logi の語列にまとめる
    var OBJ_TO_PRON = { me: 'mi', you: 'tu', him: 'li', her: 'li', us: 'misu', them: 'lisu', it: 'li' };
    function rewriteEnComparison(tokens) {
      var out = [];
      for (var ti = 0; ti < tokens.length; ti++) {
        var w0 = tokens[ti], w1 = tokens[ti + 1], w2 = tokens[ti + 2];
        var prev = out[out.length - 1];
        // 倍（docs/proposals/017）: twice as big as NP・three times as big as NP・three times bigger than NP → N taima seme ADJ tote NP
        var multN = null, multLen = 0;
        if (w0 === 'twice') { multN = 2; multLen = 1; }
        else if (w0 === 'half' && w1 === 'as') { multN = 'half'; multLen = 1; }   // half as big as（docs/proposals/040）
        else if ((/^[0-9]+$/.test(w0 || '') || NUMWORDS[w0] !== undefined) && (w1 === 'times' || w1 === 'time')) { multN = /^[0-9]+$/.test(w0) ? parseInt(w0, 10) : NUMWORDS[w0]; multLen = 2; }
        if (multN !== null && byW.taima && byW.seme) {
          var ma = tokens[ti + multLen], mb = tokens[ti + multLen + 1], mc = tokens[ti + multLen + 2];
          var mAdj = null, mAfter = 0;
          if (ma === 'as' && mb && findAdj(mb) && !findAdj(mb).deg && mc === 'as') { mAdj = findAdj(mb); mAfter = multLen + 3; }
          else if (ma && findAdj(ma) && findAdj(ma).deg === 'comp' && mb === 'than') { mAdj = findAdj(ma); mAfter = multLen + 2; }
          else if (ma === 'more' && mb && findAdj(mb) && mc === 'than') { mAdj = findAdj(mb); mAfter = multLen + 3; }
          if (mAdj) {
            var mAdjW = mAdj.e.w;
            if (mAdj.deg === 'comp' && IRREGULAR_ADJ[ma] === undefined) { /* bigger → big の辞書項目 */ }
            var mTarget = tokens[ti + mAfter];
            var mWords = null, mUsed = 0;
            if (mTarget && OBJ_TO_PRON[mTarget]) { mWords = [OBJ_TO_PRON[mTarget]]; mUsed = 1; }
            else if (mTarget) {
              var mCur = new Cursor(tokens.slice(ti + mAfter));
              var mNp = parseNP(mCur, { notes: [] });
              if (mNp) { mWords = mNp.items.map(function (it) { return it.w; }); mUsed = mCur.i; }
            }
            if (mWords) {
              out.push(calToken((multN === 'half' ? ['alema'] : numberToLogi(multN).concat(['taima'])).concat(['seme', mAdjW, 'tote'], mWords)));
              ti += mAfter + mUsed - 1;
              continue;
            }
          }
        }
        // as ADJ as NP → seme ADJ tote NP
        if (w0 === 'as' && w2 === 'as' && w1 && findAdj(w1)) {
          var adjE = findAdj(w1);
          var after = tokens[ti + 3];
          var npWords = null, used = 0;
          if (after && OBJ_TO_PRON[after] && !(after === 'her' && findNoun(tokens[ti + 4] || ''))) { npWords = [OBJ_TO_PRON[after]]; used = 1; }
          else if (after) {
            var cur2 = new Cursor(tokens.slice(ti + 3));
            var np2 = parseNP(cur2, { notes: [] });
            if (np2) { npWords = np2.items.map(function (it) { return it.w; }); used = cur2.i; }
          }
          if (npWords && !adjE.deg) { out.push(calToken(['seme', adjE.e.w, 'tote'].concat(npWords))); ti += 2 + used; continue; }
        }
        // 動詞 + better than NP → moli poni tanute NP
        if (w0 === 'better' && w1 === 'than' && prev && !BE[prev] && !AUX_START[prev] && findVerb(prev) && byW.poni) {
          var after2 = tokens[ti + 2];
          var npWords2 = null, used2 = 0;
          if (after2 && OBJ_TO_PRON[after2]) { npWords2 = [OBJ_TO_PRON[after2]]; used2 = 1; }
          else if (after2) {
            var cur3 = new Cursor(tokens.slice(ti + 2));
            var np3 = parseNP(cur3, { notes: [] });
            if (np3) { npWords2 = np3.items.map(function (it) { return it.w; }); used2 = cur3.i; }
          }
          if (npWords2) { out.push(calToken(['moli', 'poni', 'tanute'].concat(npWords2))); ti += 1 + used2; continue; }
        }
        // the + 最上級（名詞が続かないとき）は the を訳さない
        if (w0 === 'the' && w1 && findAdj(w1) && findAdj(w1).deg === 'sup' && !(w2 && findNoun(w2) && !BE[w2])) continue;
        // 最上級のあとの of → in（範囲）
        if (w0 === 'of' && prev && findAdj(prev) && findAdj(prev).deg === 'sup') { out.push('in'); continue; }
        out.push(w0);
      }
      return out;
    }

    // 分数（docs/proposals/017）: two thirds of → frac__to_semuna_te（of は落とす）。a third・one third・a quarter も
    var FRAC_DEN = { third: 3, fourth: 4, fifth: 5, sixth: 6, seventh: 7, eighth: 8, ninth: 9, tenth: 10, quarter: 4 };
    function rewriteEnFraction(tokens) {
      if (!byW.semuna) return tokens;
      var out = [];
      for (var ti = 0; ti < tokens.length; ti++) {
        var w0 = tokens[ti], w1 = tokens[ti + 1];
        var num = (w0 === 'a' || w0 === 'one') ? 1 : (/^[0-9]+$/.test(w0 || '') ? parseInt(w0, 10) : NUMWORDS[w0]);
        var den = w1 ? (FRAC_DEN[w1] || (/s$/.test(w1) ? FRAC_DEN[w1.slice(0, -1)] : undefined)) : undefined;
        if (num !== undefined && den !== undefined && num >= 1 && (num === 1 || /s$/.test(w1))) {
          out.push('frac__' + numberToLogi(num).concat(['semuna'], numberToLogi(den)).join('_'));
          ti += 1;
          if (tokens[ti + 1] === 'of') ti += 1;
          continue;
        }
        out.push(w0);
      }
      return out;
    }

    // 「だんだん・ますます」の英語（docs/proposals/015）: more and more ADJ・ADJer and ADJer → increasingly ADJ
    function rewriteEnChange(tokens) {
      if (!byW.initi) return tokens;
      var out = [];
      for (var ti = 0; ti < tokens.length; ti++) {
        var w0 = tokens[ti], w1 = tokens[ti + 1], w2 = tokens[ti + 2], w3 = tokens[ti + 3];
        if (w0 === 'more' && w1 === 'and' && w2 === 'more' && w3 && findAdj(w3) && !findAdj(w3).deg) { out.push('increasingly'); ti += 2; continue; }
        var adjE = findAdj(w0 || '');
        if (adjE && adjE.deg === 'comp' && w1 === 'and' && w2 === w0) {
          var base = adjE.e.en[0] ? adjE.e.en[0].toLowerCase() : '';
          if (/^[a-z]+$/.test(base) && findAdj(base) && findAdj(base).e === adjE.e && !findAdj(base).deg) { out.push('increasingly', base); ti += 2; continue; }
        }
        out.push(w0);
      }
      return out;
    }

    // ---- 決まった言い方（docs/proposals/032）: 英語のまま、辞書にあるやさしい言い方に置き換えてから訳す
    // 左 = 右。~ は目的語が入る所、^ は my・his など、-self は再帰代名詞。右の先頭は動詞で、左の動詞の時制・~ing を引き継ぐ。
    // 右の *oko は Logi の語。右が ? のものは、辞書に合う語がないので、文字どおりに訳さず未登録として見せる
    var EN_VERB_IDIOMS = ('look outside=see outside;look up to=respect;look forward to=await happily;look for=search;look at=see;look after=care;look into=examine;look over=check;look out=beware;look ~ up=examine;look back on=remember;look like=seem;look down on=?;' +
      'take a look at=see;have a look at=see;have a look=see;' +
      'get down=descend;get up=*oko;get to know=know;get to sleep=sleep;get to=arrive at;get on=ride;get into=ride;get off=descend;get out of=descend;get out=depart;get back=return;get in touch with=contact;get in=enter;get over=overcome;get away=escape;get rid of=discard;get home=return;get used to=adapt to;get lost=*luso loka;get along with=?;get along=?;get through=?;get in ^ way=?;get together=gather;get better=recover;get well=recover;' +
      'put on=wear;put ~ on=wear;put off=postpone;put ~ off=postpone;put out=extinguish;put ~ out=extinguish;put away=tidy;put ~ away=tidy;put up with=endure;put down=put;put ~ down=put;put up=?;' +
      'take off=undress;take ~ off=undress;take care of=care;take part in=join;take place=happen;take after=resemble;take a walk=walk;take a rest=rest;take a break=rest;take a bath=wash oneself;take a shower=wash oneself;take a trip=travel;take a picture=take a photo;take pictures=take photos;' +
      'take ~ into account=consider;take ~ into consideration=consider;take account of=consider;take advantage of=use;take out=extract;take ~ out=extract;take ~ back=return;take back=return;take up=?;take over=?;take on=?;take in=?;take ~ for granted=?;' +
      'turn off=erase;turn ~ off=erase;turn down the stereo=?;turn down the radio=?;turn down the volume=?;turn down the tv=?;turn down the music=?;turn down=refuse;turn ~ down=refuse;turn up=appear;turn into=become;turn out=?;turn on=*ikajo;turn ~ on=*ikajo;turn over=flip;turn away=?;' +
      'give up=abandon;give ~ up=abandon;give in=surrender;give back=return;give ~ back=return;give ~ a hand=help;give ~ a call=phone;ask for=request;ask ~ for=request;send for=call;give rise to=cause;give way=yield;give off=?;give out=?;give away=give;give ~ a ride=load;give birth to=?;' +
      'go on a trip=travel;go on a journey=travel;go on a=?;go on the=?;go on=continue;go out=depart;go back=return;go up=climb;go down=descend;go away=depart;go to bed=sleep;go to sleep=sleep;go home=return;go over=check;go through=experience;go for a walk=walk;go for a drive=drive;go for a swim=swim;go off=?;go by=?;' +
      'come in=enter;come into=enter;come back=return;come out=appear;come up with=imagine;come across=find;come home=return;come to an end=finish;come down=descend;come over=come;come from=come from;come true=?;come on=?;come up=?;come off=?;come about=happen;come along=come;' +
      'run away=escape;run into=meet;run across=meet;run after=chase;run out of=?;run out=?;run over=?;run on=?;' +
      'find out=discover;find ~ out=discover;figure out=understand;figure ~ out=understand;fill in=write;fill out=write;' +
      'make up ^ mind=decide;make fun of=tease;make sure of=check;make sure=check;make use of=use;make friends with=?;make a decision=decide;make a mistake=*meko misupa;make mistakes=*meko misupa;make progress=develop;make money=earn;make an effort=*sunupo;make efforts=*sunupo;make a promise=promise;make up for=?;make up=?;make out=understand;make do with=?;make sense=?;' +
      'pick up=*piko;pick ~ up=*piko;pick out=choose;pick ~ out=choose;' +
      'call on=visit;call off=cancel;call ~ off=cancel;call up=phone;call ~ up=phone;call back=phone again;call for=demand;' +
      'bring up=*nuluko;bring ~ up=*nuluko;bring about=cause;bring back=return;bring ~ back=return;bring out=?;bring home=?;break down=malfunction;break out=happen;break into=enter;break up with=separate from;break up=separate;break ^ promise=?;break off=?;' +
      'carry out=conduct;carry ~ out=conduct;carry on=continue;catch up with=?;catch up=?;cheer up=encourage;cheer ~ up=encourage;clean up=clean;clean ~ up=clean;clear up=tidy;cut down on=lower;cut down=cut;cut ~ down=cut;cut off=cut;cut in=?;cut out=cut;' +
      'deal with=handle;do ^ best=*sunupo;do without=?;do away with=?;drop in on=visit;drop by=visit;drop in=visit;end up=finish;fall asleep=sleep;fall in love with=love;fall down=fall;fall off=fall from;fall behind=?;fall for=?;' +
      'grow up=grow;hang up=?;hang on=wait;hear from=?;hear of=hear about;hold on=wait;hold out=?;hold up=?;hold back=?;hurry up=hurry;keep on=continue;keep up with=follow;keep away from=avoid;keep ~ from=prevent ~ from;keep in touch with=contact;keep an eye on=see;keep up=continue;keep out=?;keep off=avoid;' +
      'leave for=depart for;lie with=?;lie in=?;lie down=*lalo;leave out=omit;leave ~ alone=?;leave ~ behind=leave;let go of=?;let ~ down=?;let out=?;let on=?;line up=queue;live on=?;' +
      'pay attention to=*puajo;pay attention=*puajo;pay back=return;pay ~ back=return;pass away=die;pass by=?;pass out=?;point out=indicate;point ~ out=indicate;point at=indicate;point to=indicate;' +
      'see off=?;see ~ off=?;set out=depart;set off=depart;set up=establish;set in=?;settle down=?;show up=appear;show off=boast;show ~ around=guide;shut up=?;sit down=sit;sit up=sit;speak ill of=blame;speak up=?;speak out=?;stand up=stand;stand for=?;stand out=?;stand by=wait;stay up=?;stay home=stay at house;stop by=visit;slow down=?;split up=separate;stick to=?;' +
      'talk over=discuss;talk ~ over=discuss;talk ~ into=?;tear down=break;tear up=tear;tell a lie=*juo lija;tell lies=*juo lija;tell the truth=*juo tuluta;tell ~ the truth=*juo tuluta to ~;tell ~ a lie=*juo lija to ~;think over=consider;think ~ over=consider;throw away=discard;throw ~ away=discard;throw up=vomit;try on=*tolo;try ~ on=*tolo;try out=*tolo;' +
      'wake up=*oko;wake ~ up=*wapo;warm up=warm;wash up=wash;watch out for=beware;watch out=beware;wear out=?;wear off=?;work out=solve;work ~ out=solve;worry about=worry;write down=write;write ~ down=write;write back=reply;write off=?;' +
      'have fun=enjoy;have a good time=enjoy;have a great time=enjoy;have a nice time=enjoy;have a seat=sit;have a talk with=talk with;have a talk=talk;have breakfast=eat breakfast;have lunch=eat lunch;have dinner=eat dinner;have supper=eat dinner;have got to=have to;have got=have;' +
      'hit on=find;hit upon=find;hand in=submit;hand ~ in=submit;hand out=distribute;ask a question=ask;ask questions=ask;ask ~ a question=ask;ask ~ out=invite;approve of=admit;dispose of=discard;dream of=dream about;think of=think about;speak of=speak about;complain of=complain about;die of=die from;consist of=?;' +
      'care for=?;change ^ mind=?;lose ^ way=*luso loka;lose weight=slim;lose ^ temper=*pekomo ane;catch a cold=*leso kolata;catch cold=*leso kolata;get a cold=*leso kolata;have a cold=*oto kolata;not mind=not care;never mind=do not care;mind ^ own business=?;learn ~ by heart=remember;belong to=*pelono to;burst into=?;amount to=?;add up=calculate;dress up=?;eat out=?;blow out=extinguish;blow up=explode;laugh at=laugh about;believe in=believe;participate in=participate;succeed in=succeed;listen to=hear;listen=hear').split(';');
    var EN_IDIOM = {};
    (function () {
      EN_VERB_IDIOMS.forEach(function (row) {
        var k = row.split('='), left = k[0].split(' ');
        var right = k[1].split(' ');
        if (right[0].charAt(0) === '*') {   // Logi の語は、英語の動詞と同じ形で扱えるように、x を付けた見出しで引けるようにする
          var w = right[0].slice(1);
          if (!byW[w]) return;
          enIndex['x' + w] = [byW[w]];
          right[0] = 'x' + w;
          right.slice(1).forEach(function (r, i) { if (byW[r] && r !== 'to') { enIndex['x' + r] = [byW[r]]; right[i + 1] = 'x' + r; } });
        }
        if (right[0] !== '?' && left.indexOf('~') >= 0 && right.indexOf('~') < 0) right.push('~');
        (EN_IDIOM[left[0]] = EN_IDIOM[left[0]] || []).push({ rest: left.slice(1), to: right });
      });
      Object.keys(EN_IDIOM).forEach(function (h) { EN_IDIOM[h].sort(function (a, b) { return b.rest.length - a.rest.length; }); });
    })();
    if (byW.mato) enIndex.await = [byW.mato];
    if (byW.omo && !enIndex.wonder) enIndex.wonder = [byW.omo];   // I wonder if … は「〜かなと思う」
    if (byW.kasolu) { PREPS.xlike = 'kasolu'; PREPS.xas = 'kasolu'; }
    if (byW.pikosu) PREPS.xcause = 'pikosu';   // because of the rain → pikosu lena
    if (byW.poleno) enIndex.xpoleno = [byW.poleno];
    // 英語の動詞を、与えられた形にする
    function conjSing(n) {
      var c = [n.replace(/ies$/, 'y'), n.replace(/es$/, ''), n.replace(/s$/, '')].filter(function (x) { return x !== n && findNoun(x) && !findNoun(x).plural; });
      return c[0] || null;
    }
    function cap63(x) { return x.charAt(0).toUpperCase() + x.slice(1); }
    function conjEn(lemma, form) {
      if (form === 'base') return lemma;
      var y = /[^aeiou]y$/.test(lemma), e = /e$/.test(lemma);
      if (form === 's') return lemma === 'have' ? 'has' : lemma === 'do' ? 'does' : y ? lemma.slice(0, -1) + 'ies' : /(s|x|z|ch|sh|o)$/.test(lemma) ? lemma + 'es' : lemma + 's';
      if (form === 'ing') return /^(lie|die|tie|untie)$/.test(lemma) ? lemma.slice(0, -2) + 'ying' : (/[^eo]e$/.test(lemma) ? lemma.slice(0, -1) : lemma) + 'ing';
      var irr = Object.keys(IRREGULAR_VERBS).filter(function (f) { return IRREGULAR_VERBS[f] === lemma && /^[a-z]+$/.test(f) && (form === 'pp' ? !IRREGULAR_PAST[f] : IRREGULAR_PAST[f]); })[0] ||
        (form === 'pp' ? Object.keys(IRREGULAR_VERBS).filter(function (f) { return IRREGULAR_VERBS[f] === lemma; })[0] : null);
      if (irr) return irr;
      if (SAME_PP[lemma]) return lemma;
      return y ? lemma.slice(0, -1) + 'ied' : e ? lemma + 'd' : lemma + 'ed';
    }
    var REFLEXIVE = { myself: 1, yourself: 1, himself: 1, herself: 1, itself: 1, themselves: 1, oneself: 1, ourselves: 1 };
    function idiomAt(tokens, i) {
      var prev = tokens[i - 1];
      if (DETERMINERS[prev] || POSSESSIVES[prev]) return null;
      var cands = verbCandidates(tokens[i]);
      for (var c = 0; c < cands.length; c++) {
        if (!own(EN_IDIOM, cands[c].lemma)) continue;
        var list = EN_IDIOM[cands[c].lemma];
        for (var r = 0; r < list.length; r++) {
          var k = i + 1, np = [], pos = null, ok = true;
          for (var p = 0; p < list[r].rest.length && ok; p++) {
            var x = list[r].rest[p];
            if (x === '^') { ok = !!POSSESSIVES[tokens[k]]; pos = tokens[k]; k++; }
            else if (x === '~') {
              if (!startsNP(tokens[k]) || (PREPS[tokens[k]] && !PRONOUNS[tokens[k]])) { ok = false; break; }
              var nc = new Cursor(tokens.slice(k, k + 6));
              var got = parseNP(nc, { notes: [], inv: true });
              if (!got || !nc.i) { ok = false; break; }
              np = tokens.slice(k, k + nc.i); k += nc.i;
            } else { ok = tokens[k] === x; k++; }
          }
          if (!ok) continue;
          var f0 = cands[c].form === 'base' && SAME_PP[cands[c].lemma] && (/^(he|she|it)$/.test(prev || '') || own(NAME_BY_KEY, prev || '')) ? 'past' : cands[c].form;
          return { end: k, form: f0, to: list[r].to, np: np, pos: pos, src: tokens.slice(i, k) };
        }
      }
      return null;
    }
    // 動詞のあとの up・down・off・out・away が熟語の表にないときは、文字どおり（上へ・下へ）には読まない。移動や置く動詞なら、そのまま副詞
    var LITERAL_UP = { go: 1, come: 1, walk: 1, run: 1, climb: 1, fly: 1, jump: 1, move: 1, look: 1, float: 1, sink: 1, slide: 1, roll: 1, swim: 1, be: 1, carry: 1, throw: 1, pull: 1, push: 1, lift: 1, raise: 1 };
    // the book Tom bought → the book that Tom bought、the book written by Tom → the book that was written by Tom（docs/proposals/039）
    function addThat(t, absorbed) {
      // I hear Tom is late. → I hear that Tom is late（docs/proposals/045）
      for (var hI = 0; hI < t.length - 2; hI++) if (/^(hear|hears|heard|feel|feels|felt|remember|remembers|remembered|notice|noticed|realize|realized|mean|meant)$/.test(t[hI]) && !/^(that|like|if|whether)$/.test(t[hI + 1])) {
        var hJ = hI + 1;
        if (DETERMINERS[t[hJ]] || POSSESSIVES[t[hJ]]) hJ++;
        while (t[hJ + 1] && findAdj(t[hJ]) && findNoun(t[hJ + 1])) hJ++;
        if ((findNoun(t[hJ]) || PRONOUNS[t[hJ]]) && !WH[t[hJ]] && t[hJ + 1] && (/^(is|are|was|were|am|has|had|does|did|will|would|can|could|should|must|may|might)$/.test(t[hJ + 1]) || MODALS[t[hJ + 1]])) { t = t.slice(0, hI + 1).concat('that', t.slice(hI + 1)); absorbed.push('that'); break; }
      }
      t = t.map(function (w, k) {
        // Tell me when he will come・Ask her if she will come: will のある when・if は間接疑問（docs/proposals/040）
        if ((w === 'when' || w === 'if' || w === 'whose') && /^(on|upon)$/.test(t[k - 1] || '') && /^depend/.test(t[k - 2] || '')) { if (w === 'whose') absorbed.push('whose'); return { when: 'xwhen', 'if': 'whether', whose: 'xwhosewh' }[w]; }
        if (w === 'when' && k > 0 && (/^(forget|forgets|forgot|explain|explains|explained|ask|asks|asked)$/.test(t[k - 1]) || /^(remember|recall)$/.test(t[k - 1]) && /^(not|never|cannot)$/.test(t[k - 2] || '')) && clauseStartsAt(t, k + 1)) return 'xwhen';   // docs/proposals/063
        if ((w === 'when' || w === 'if') && k > 0 && t.slice(k + 1, k + 5).some(function (x) { return x === 'will' || x === 'would'; }) && (/^(know|knows|knew|forget|forgot|remember|recall|doubt|wonder|wonders|ask|asked|tell|sure|explain|explains|explained)$/.test(t[k - 1]) || /^(me|him|her|us|them|you)$/.test(t[k - 1]) && /^(tell|told|ask|asked|show|tells|asks)$/.test(t[k - 2] || ''))) return w === 'when' ? 'xwhen' : 'whether';
        if (w !== 'whose' || !t[k + 1] || !t[k + 2]) return w;
        var p = t[k - 1] || '', q = t[k - 2] || '';
        if (k === 0 ? !/^(think|say|believe|guess|suppose)$/.test(t[k + 4] || '') && !/^(think|say|believe|guess|suppose)$/.test(t[k + 5] || '') && !(/^(do|does|did|is|are|was|were)$/.test(t[2] || '') && (t.indexOf('not') > 0 || t.indexOf('going') > 0 && t[t.length - 2] === 'to')) : !(findVerb(p) && !findNoun(p) || p === 'sure' || /^(me|him|us|them|know|ask|asked)$/.test(p) && (p.length > 3 || findVerb(q)))) return w;
        absorbed.push('whose');
        return 'xwhosewh';
      });
      var gi = t.findIndex(function (w, k) { return /^(get|gets|got|getting)$/.test(w) && t[k + 2] === 'by' && findVerb(t[k + 1]) && /^(pp|past)$/.test(findVerb(t[k + 1]).form); });
      if (gi > 0) absorbed.push(t[gi]);
      if (gi > 0) t = t.slice(0, gi).concat(t[gi] === 'got' ? 'was' : t[gi] === 'gets' ? 'is' : t[gi] === 'getting' ? 'being' : 'be', t.slice(gi + 1));
      var wi = t.findIndex(function (w, k) { return /^(want|wants|wanted)$/.test(w) && t[k + 1] === 'to' && t[k + 2] === 'be' && t[k + 4] === 'by' && findVerb(t[k + 3]) && /^(pp|past)$/.test(findVerb(t[k + 3]).form); });
      if (wi > 0 && t.length > wi + 5) {
        absorbed.push('by', 'be');
        // want to be praised by Tom → want Tom to praise 本人
        var sj = t[wi - 1] === 'not' ? t[wi - 3] : t[wi - 1], ob = { i: 'me', we: 'us', you: 'you', they: 'them', he: 'him', she: 'her' }[sj] || 'him';
        t = t.slice(0, wi + 1).concat(t.slice(wi + 5), 'to', findVerb(t[wi + 3]).lemma, ob);
      }
      var out = [];
      for (var i = 0; i < t.length; i++) {
        out.push(t[i]);
        var n = findNoun(t[i]), a = t[i + 1], b = t[i + 2];
        if (!n || n.e.name || !a || !b || i < 1 || PRONOUNS[t[i]] || findVerbOnly(t[i])) continue;
        var det = [1, 2, 3].some(function (k) { return i - k >= 0 && (DETERMINERS[t[i - k]] || POSSESSIVES[t[i - k]]) && t.slice(i - k + 1, i).every(function (w) { return findAdj(w) || findNoun(w); }); });
        if (!det) continue;
        var an = findNoun(a), vb = findVerb(b), va = findVerb(a);
        var front = /^(after|before|during|when|while|if|because|since|at|in|on|by|until)$/.test(t[0]) && i < 4 && t.indexOf(',') < 0;
        if (an && an.e.name && !front && (!isAnimate([item(n.e.w)]) || t[i - 1] === 'the') && (vb && (vb.form === 'past' || vb.form === 's' || vb.form === 'pp') || /^(is|was|has|had|does|did|can|will)$/.test(b))) {
          var later = t.slice(i + 3).some(function (w, k) { return BE[w] || MODALS[w] || (findVerb(w) && /^(past|s)$/.test(findVerb(w).form)); });
          if (isAnimate([item(n.e.w)]) && !later && i + 3 < t.length) continue;
          if (later || t.slice(0, i - 1).some(function (w) { return findVerb(w) || BE[w]; })) out.push('that');
        } else if ((/^(i|you|he|she|we|they)$/.test(a) && (vb && /^(past|s)$/.test(vb.form) || /^(has|have|had|was|were)$/.test(b)) || POSSESSIVES[a] && findNoun(b) && t[i + 3] && (BE[t[i + 3]] || (findVerb(t[i + 3]) || {}).form === 'past')) && t.slice(0, i - 1).some(function (w) { var g = findVerb(w); return g && /^(give|show|send|tell|teach|lend)$/.test(g.lemma); })) out.push('that');
        else if (b === 'by' && va && /^(pp|past)$/.test(va.form) && (TRANS_W[va.w || (va.e && va.e.w)] || !/^(walk|go|come|run|live|die|sit|stand|sleep|stay|pass|drive|swim|stop|play|work|fly)$/.test(va.lemma) && t.slice(i + 3).some(function (w) { return BE[w]; }))) out.push('that', /s$/.test(t[i]) && n.pl ? 'were' : 'was');
      }
      return out;
    }
    function rewriteEnIdiom(tokens, absorbed) {
      var out = [];
      for (var i = 0; i < tokens.length; i++) {
        var m = idiomAt(tokens, i);
        if (m && /^(stop|drop|pass|go|stand)p?(ped|ed)?$/.test(tokens[i]) && tokens[i + 1] === 'by' && (BE[tokens[i - 1]] || BE[tokens[i - 2]])) m = null;   // was stopped by him
        // put the book on the shelf・pull the car off the road: あとに名詞句が続けば、句動詞ではなく前置詞
        if (m && m.np && m.np.length && /^(on|off|in|over|down|up)$/.test(tokens[m.end - 1]) && tokens[m.end] && !PRONOUNS[tokens[m.end]] && (DETERMINERS[tokens[m.end]] || POSSESSIVES[tokens[m.end]] || findNoun(tokens[m.end]) && !findAdv(tokens[m.end]) && !timeNounKind([item(findNoun(tokens[m.end]).e.w)]))) m = null;
        if (m) {
          if (m.to[0] === '?') { out.push(m.src.filter(function (t) { return m.np.indexOf(t) < 0; }).join(' ')); out = out.concat(m.np); }
          else {
            if (m.form === 's' && out[out.length - 1] === 'and' && findVerb(m.to[0])) out.push('he');   // … and takes a walk
            m.to.forEach(function (t, k) {
              if (k === 0) out.push(conjEn(t, m.form));
              else if (t === '~') out = out.concat(m.np);
              else if (t === '^') out.push(m.pos);
              else out.push(t);
            });
          }
          m.src.forEach(function (t) { if (m.np.indexOf(t) < 0) absorbed.push(t); });
          i = m.end - 1;
          continue;
        }
        var t0 = tokens[i], pv = out.length ? findVerb(out[out.length - 1]) : null;
        if ((t0 === 'up' || t0 === 'down') && pv && !LITERAL_UP[pv.lemma] && !(byW[pv.e.w] && findNoun(out[out.length - 1]) && DETERMINERS[out[out.length - 2]])) { out.push(out.pop() + ' ' + t0); continue; }
        out.push(t0);
      }
      return out;
    }

    // 助動詞に近い言い方・to や that の続く形容詞・知覚の動詞など（docs/proposals/032）
    var FEEL_BECAUSE = { glad: 1, happy: 1, sorry: 1, sad: 1, surprised: 1, pleased: 1, disappointed: 1, angry: 1, proud: 1, lucky: 1, excited: 1, relieved: 1, shocked: 1, delighted: 1, embarrassed: 1, ashamed: 1 };
    var LINK_VERB = { seem: 'seem', look: 'seem', sound: 'seem', appear: 'seem' };
    var SENSE_VERB = { feel: 1, smell: 1, taste: 1 };
    var OF_ABOUT = { guilty: 1, innocent: 1, ignorant: 1, conscious: 1, suspicious: 1, critical: 1, confident: 1, afraid: 1, proud: 1, ashamed: 1, tired: 1, sick: 1, jealous: 1, envious: 1, sure: 1, certain: 1, aware: 1, careful: 1, scared: 1, frightened: 1 };
    var SUBJ_OF_OBJ = { me: 'i', him: 'he', us: 'we', them: 'they' };
    // 副詞に置き換える句。3番目が 1 のものは、あとに名詞句が続かないときだけ
    var EN_ADV_PHRASES = [];
    ('in front of=xfront;instead of=xinstead;in place of=xinstead;next to=beside;except for=except;apart from=except;aside from=except;other than=except;sound asleep=asleep;that is why=so;at once=immediately;right away=immediately;right now=now;just now=now;at first=first;at last=finally;in the end=finally;after all=finally;little by little=gradually;over and over again=again;over and over=again;again and again=again;as usual=usually;as well=also|1;' +
      'xinhere=qty__atute_ili;xinthere=qty__atute_teli;xtohere=qty__tote_ili;xtothere=qty__tote_teli;until now=qty__utilu_naua;for a long time=qty__lote_taima;for ages=qty__lote_taima;for a while=xoiti;for some time=xoiti;nearby=near here;close by=near here;around here=near here;in brief=briefly;in short=briefly;in a word=briefly;even now=still;in fact=actually;in a hurry=quickly;in the least=entirely;by chance=accidentally;by accident=accidentally;on purpose=?;a few minutes ago=recently;at that time=then;in those days=then;these days=recently;so far=?;once more=again;one more time=again;of late=recently;before long=soon;in no time=soon;' +
      'very much=much;so much=much;a great deal=much;more or less=?;all of a sudden=suddenly;in particular=especially;in general=usually;as a rule=usually;now and then=sometimes;from time to time=sometimes;once in a while=sometimes;may as well=should;might as well=should;well off=rich;all together=together;as soon as possible=immediately;' +
      'even though=although;even if=although;as soon as=when;as long as=if;in case=if;so that=?;no sooner=?;by the way=?').split(';').forEach(function (row) {
      var one = /\|1$/.test(row), k = row.replace(/\|1$/, '').split('=');
      if (k[1] !== '?') EN_ADV_PHRASES.push([k[0].split(' '), k[1].split(' '), one]);
    });
    function isAdjEnd(tokens, k) {   // tokens[k] が、あとに名詞の続かない形容詞か
      var a = tokens[k] ? findAdj(tokens[k]) : null;
      return !!a && !(tokens[k + 1] && tokens[k + 1] !== 'than' && !PREPS[tokens[k + 1]] && !findAdv(tokens[k + 1]) && startsNP(tokens[k + 1]) && !/^(when|because|if|and|but|or|to|today|yesterday|tomorrow|tonight|now|every|this|last|next)$/.test(tokens[k + 1]));
    }
    function baseVerb(t) { var v = t ? findVerb(t) : null; return !!v && v.form === 'base'; }
    // 残りの文型（docs/proposals/033）
    var BE_PAST = { was: 1, were: 1 };
    // her mother cook dinner → her mother（人の名詞のあとが動詞の原形なら、そこまで）
    function causeeLen(t, at) {
      for (var m = 1; m < 5 && t[at + m]; m++) if (findNoun(t[at + m - 1]) && baseVerb(t[at + m]) && isAnimate([item(findNoun(t[at + m - 1]).e.w)]) && npLen(t.slice(at, at + m), 0) === m) return m;
      return npLen(t, at);
    }
    function npLen(t, at) { var c = new Cursor(t.slice(at)); var np = t[at] !== undefined ? parseNP(c, { notes: [], inv: true }) : null; return np ? c.i : 0; }
    // 日常文の取りこぼし（docs/proposals/034）
    var CONTAINER_EN = { glass: 1, cup: 1, bottle: 1, bowl: 1, box: 1, bag: 1, basket: 1, can: 1, plate: 1 };
    var INFO_LY = /^(luckily|fortunately|unfortunately|suddenly|finally|actually|usually|generally|recently|sometimes|once|today|yesterday|tomorrow|then|later|now)$/;
    var WEAR_EN = 'hats?|caps?|coats?|dress(?:es)?|suits?|shirts?|skirts?|jackets?|sweaters?|uniforms?|glasses|kimonos?|boots|jeans';
    var EN_REWRITE36 = [
      // docs/proposals/037: 日常の言い方
      [/\bit (will be|is going to be|is|was) (rainy|snowy)\b/, function (m, a, w) { var v = w.slice(0, -1); return 'it ' + (a === 'is' ? v + 's' : a === 'was' ? v + 'ed' : 'will ' + v); }], [/\bit (will be|is|was) windy\b/, 'the wind $1 strong'],
      [/\blunch break\b/, 'lunch'], [/\b(make|cook|made|cooked|making|cooking) (this|that|the|these|those) dish(?:es)?\b/, '$1 $2 food'],
      [/\bkept (?:silent|quiet)\b/, 'was quiet'], [/\bkeeps? (?:silent|quiet)\b/, 'be quiet'], [/\bsilent\b/, 'quiet'], [/\bcredit card/, 'card'],
      [/\b(have|has|had) (?:a|the) dream of (?:becoming|being)\b/, function (m, a) { return { have: 'want', has: 'wants', had: 'wanted' }[a] + ' to become'; }],
      [/\b(?:all )?by (?:myself|himself|herself|yourself|ourselves|themselves|yourselves)\b/, 'alone'],
      [/\bit (will be|is going to be|is|was) (?:sunny|fine(?= (?:today|tomorrow|yesterday|outside|this|next|tonight)\b))(?= (?:today|tomorrow|yesterday|outside|this|next|tonight|in|again|and|but)\b|$)/, function (m, a) { return 'it ' + (a === 'is' ? 'brightens' : a === 'was' ? 'brightened' : 'will brighten'); }],
      [/\bit (will clear up|cleared up|clears up)\b/, function (m, a) { return 'it ' + ({ 'will clear up': 'will brighten', 'cleared up': 'brightened' }[a] || 'brightens'); }], [/\bsunny (day|morning|afternoon|weather|room)\b/, 'bright $1'],
      [/\b(live|lives|lived|living|grew up) in the country$/, '$1 in the countryside'],
      [/\b(?:am|is|are) used to (?!be\b|live\b|have\b|go\b)(?=(?:my|your|his|her|the|this|that|it|our|their|\w+ing)\b)/, 'have adapted to '], [/\b(?:get|become) used to\b/, 'adapt to'], [/\b(?:got|became|was|were) used to(?= (?:my|your|his|her|the|this|that|it|our|their|\w+ing)\b)/, 'adapted to'],
      [/\blived to be (\w+)$/, 'lived for $1 years'],
      [/^all (?:that )?(i|you|he|she|we|they) (know|knows|have|has|need|needs|want|wants|said|saw|did)\b/, 'all things $1 $2'], [/(\w) all (?:that )?(i|you|he|she|we|they) (know|knew|have|has|had|need|needs|needed|want|wants|wanted|said|saw|did)\b/, '$1 what $2 $3'],
      [/\b(hours|minutes|cups|glasses|days|meals|dollars|yen)( of \w+)? (?:a|per) (day|week|month|year)\b/, '$1$2 every $3'],
      [/\b(?:turned|became) (twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|[0-9]+)$/, 'is $1 years old now'],
      [/\b(\w+est|most \w+|best|worst) (?:of|in) all$/, '$1'], [/\b(choose|take|pick|eat|do|buy|use|get|order) whichever (?=(?:i|you|he|she|we|they) )/, '$1 what '],
      [/^since when have\b/, 'how long have'], [/^even ((?:an? |the |my |his |her )?\w+) (?=can |could |knows? |will |would |has |is |was )/, '$1 also '],
      [/\ba little (?:longer|more)$/, 'a little'], [/\bwith your mouth full\b/, 'while you eat'],
      [/\b(will|would|can|could|to|must|should|may) be back\b/, '$1 return'], [/\b(is|am|are) back$/, 'returned'], [/\b(?:is|am|are) (already|now) back$/, 'has already returned'], [/\b(?:is|am|are) back (now|already|again|home)$/, 'returned $1'],
      [/^what is the matter with (\w+)$/, 'what happened to $1'], [/^what is the matter$/, 'what happened'], [/\b(is|am|are|was|were) single$/, '$1 not married'],
      [/(\w+ )?\b(?:all|the whole) (day|night|week|month|year|morning|afternoon|evening|summer|winter)(?: long)?\b/, function (m, a, b) { var n = findNoun(b); return n && a && !/^(for|during|in|at|through|spend|spent|spends|take|takes|took|and|or|is|was|be|\w+ing) $/.test(a) ? a + 'qty__ose_' + n.e.w : m.replace(/\ball (\w+)(?: long)?$/, 'the whole $1'); }],
      [/\bnot as (\w+) as (i|we) (?:had )?(?:expected|thought|imagined|hoped)\b/, 'not $1 like $2 thought'],
      [/\bhad (?:a lot of|much|great|so much|lots of) fun\b/, 'enjoyed very much'],
      [/^do you mind if i\b/, 'may i'],
      [/\bfor (\w+) to lift\b/, 'for $1 to raise'],
      [/\bsorry for being (\w+)/, 'sorry because i am $1'],
      [/\bturn(ed)? (down|up) the (music|radio|tv|television|volume|sound|stereo)\b/, function (m, e, d, n) { return (e ? 'made' : 'make') + ' the ' + n + (d === 'down' ? ' quiet' : ' loud'); }],
      [/\bturn(ed)? the (music|radio|tv|television|volume|sound|stereo) (down|up)\b/, function (m, e, n, d) { return (e ? 'made' : 'make') + ' the ' + n + (d === 'down' ? ' quiet' : ' loud'); }],
      [/\b(?:ran|have run|has run) out of (\w+)$/, 'now have no $1'],
      // docs/proposals/037: 動詞や副詞と同じ形の形容詞
      [/\b(is|was|are|were|am|be|feels?|felt|looks?|looked|gets?|got) so (\w+) that (?=\w)/, '$1 very $2 , so '],
      [/\b(who|that|which) (is|are|was|were) hard (?=\w)/, '$1 $2 difficult '],
      [/^(\w{2,}ing(?: [\w ]+)?) (is|was) (very |so |too |really )?hard$/, '$1 $2 $3difficult'],
      [/\b(who|that|which) (is|are|was|were) fast (?=\w)/, '$1 $2 quick '],
      [/^is there anything i can do(?: to help(?: you)?| for you)$/, 'can i help you', true],
      [/\b(i|you|we|they|he|she) (have|has|had) no (?!longer|one\b|other|matter)(\w+)/g, function (m, a, b, c) { return a + ' ' + { have: 'do', has: 'does', had: 'did' }[b] + ' not have ' + c; }],
      [/\b(has|have) (lived|been|seen|met|visited|worked|eaten|tried|done|heard|read|played|gone|used)( .+)? before$/, '$1 $2$3'],
      [/\bthan (i|he|she|we|they|you|people) (thought|expected|imagined|think|expect|need|needed|want|wanted)$/g, 'than what $1 $2'],
      [/\bcall (me|you|him|us|them) back( later| soon| tomorrow| tonight)?\b/g, 'telephone $1$2'], [/\bcall(ed)? (me|you|him|us|them) (?=when|later|tomorrow|tonight|at |if |again|after |from |yesterday|last )/g, 'telephone$1 $2 '],
      [/\bcareful not to (\w+)/g, function (m, a) { return baseVerb(a) ? 'careful and do not ' + a : m; }],
      [/\bpass (me|him|her|us|them) (the|some|a|that|this|my|your)\b/g, 'hand $1 $2'],
      [/\bwhat day (?:of the week )?is (?:it )?(today|tomorrow)$/, 'what day is $1', true],
      [/\b(asks?|asked) ((?:me|you|him|her|us|them|(?:the|my|your|his|her|our|a) \w+|cap__\w+)) (a|some|many|another|the same) (questions?)\b/g, '$1 $3 $4 to $2'],
      [/\b(a|an|some|this|that|any|birthday|christmas|my|your|his|her|their|nice|many|for|of) (presents?)\b(?! moment| time| day)/g, function (m, a, b) { return a + ' ' + (b === 'present' ? 'gift' : 'gifts'); }],
      [/^it (?:looks?|seems?|sounds?) (?:like )?(?:that )?it (?:is going to|will) (rain|snow)$/, function (m, a) { return 'the ' + a + ' seems to fall'; }, false],
      [/\b(?:does|do) not matter\b/g, 'is not important'], [/\bdid not matter\b/g, 'was not important'],
      [/^((?:the|my|your|his|her|our|this|that) \w+) (shook|shakes)\b/, function (m, a, b) { return a + ' ' + (b === 'shook' ? 'swung' : 'swings'); }],
      [/\b(is|are|was|were) (always |very |so |too |really )?messy\b/g, function (m, a, b) { return a + ' ' + (b === 'always ' ? 'always ' : '') + 'not clean'; }],
      // Who did you meet? → 目的語の who
      [/^who ((?:do|does|did) .+)$/, 'whom $1', true], [/^who ((?:can|could|will|would|should|must|have|has|had) (?:i|you|he|she|we|they)\b.+)$/, 'whom $1', true],
      [/^who ((?:am|is|are|was|were) (?:i|you|he|she|we|they|(?:my|your|his|her|our|their) \w+|cap__\w+) \w+ing\b.*)$/, 'whom $1', true], [/^who ((?:is|are|was|were) the \w+ \w+ing (?:to|with|for|at|about))$/, 'whom $1', true],
      // Tell me. → 言う + tote（人は聞き手）
      [/\b(tell|tells|told|telling) (me|you|him|her|us|them)(?=$| ,| about | when | if | again| later| tomorrow| yesterday| soon| now)/g, '$1 to $2'],
      // It is late, so go to bed → Because it is late, go to bed。If …, please V → please V if …
      [/^(.+?) (?:, )?so (?:please )?(\w+)( .*)?$/, function (m, a, b, c) { return baseVerb(b) && !NOM_EN[b] && !AUX_START[b] && b !== 'let' && !clauseStartsAt(m.split(' '), a.split(' ').length + (/ , so /.test(m) ? 2 : 1)) ? 'because ' + a + ' , ' + b + (c || '') : m; }, false],
      [/^((?:if|when|after|before|because) .+?) , please (.+)$/, 'please $2 $1', false],
      // … and can not sleep・… and takes a walk: 主語を補う
      [/^(i|you|he|she|we|they|(?:my|your|his|her|our|their) \w+) (.+?) (?:, )?and ((?:can|could|will|would|must|should|do|does|did|am|is|are|was|were) .+)$/, function (m, a, b, c) { return b.split(' ').some(function (x) { return findVerb(x); }) && !/^(if|when)\b/.test(b) ? a + ' ' + b + ' and ' + a + ' ' + c : m; }, false],
      [/^(he|she|(?:my|your|his|her|our|their) \w+) ((?:\w+ )?\w+s\b.*?) and (\w+s)( .+)?$/, function (m, a, b, c, d) { var v = findVerb(c), first = b.split(' ').filter(function (x) { return !findAdv(x) || findVerb(x); })[0]; return v && v.form === 's' && findVerb(first) && findVerb(first).form === 's' && (d && /^ (?:a|an|the|my|his|her|to|in|on|at|for|with|it|him|them|\w+ly)\b/.test(d) || !findNoun(c) || b === first) ? a + ' ' + b + ' and ' + (/^(he|she)$/.test(a) ? a : 'he') + ' ' + c + (d || '') : m; }, false],
      // missed the train → did not catch、missed the meeting → did not attend
      [/\b(have|has|had) missed (the|my|a|his|her|our|their) (last )?(train|bus|plane|flight)\b/g, '$1 not caught $2 $3$4'], [/\bmissed (the|my|a|his|her|our|their) (last )?(train|bus|plane|flight|ship|ball)\b/g, 'did not catch $1 $2$3'], [/\bmissed (the|my|a|his|her|our|their) (meeting|class|party|lesson|wedding|concert)\b/g, 'did not attend $1 $2'],
      [/\bmiss (the|my|a|his|her|our|their) (last )?(train|bus|plane|flight)\b/g, 'not catch $1 $2$3'],
      [/\bto (sit|live|sleep|stand|write|lean|play) (?:in|on|with)$/, 'to $1'],
      // It is warmer today than yesterday → today is warmer than yesterday
      [/^it (is|was) (\w+er|more \w+) (today|tonight|here|this \w+) than (.+)$/, '$3 $1 $2 than $4'],
      [/\b(stud(?:y|ies|ied|ying)|work(?:s|ed|ing)?|train(?:s|ed|ing)?|practic(?:e|es|ed|ing)|hard|school|college|university|english|here|there|abroad) to (become|be) (?=an? |the |\w+$)/g, '$1 for becoming '],
      [/\b(looks?) (?:good|nice|great|lovely|wonderful) on (you|him|her|me|them)\b/g, function (m, a, b) { return (a === 'looks' ? 'suits ' : 'suit ') + b; }],
      [/\b(can|could) not remember\b/g, '$1 not recall'],
      [/\b(is|are|was|were) parked\b/g, '$1 stopping'],
      [/(\w+ )it (stops|stopped|starts|started|begins|began) (raining|snowing)\b/g, function (m, a, b, c) { return a + 'the ' + (c === 'raining' ? 'rain' : 'snow') + ' ' + b; }],
      [/^((?:the|my|your|his|her|our|this|that) \w+(?: .+)?) (broke|breaks)(?: down)?$/, function (m, a, b) { return a + ' ' + (b === 'broke' ? 'malfunctioned' : 'malfunctions'); }, false],
      [/\b(my|your|his|her|our|their) grandparents\b/g, '$1 grandfather and $1 grandmother'], [/\bgrandparents\b/g, 'grandfather and grandmother'],
      // It has been three years since I came → I came three years ago
      [/^it (?:has|have|is) (?:been )?((?:\w+ )?\w+ (?:minutes?|hours?|days?|weeks?|months?|years?)) since (.+)$/, '$2 $1 ago'],
      // X drinks while reading Y → while X is reading Y の節に
      [/^((?:my|your|his|her|our|their|the|a) \w+|i|you|he|she|we|they|cap__\w+|xnm\w+)( .+?) while ((?!being\b)\w{2,}ing)\b(.*)$/, function (m, a, b, c, d) { return a + b + ' while ' + a + (a === 'i' ? ' am ' : /^(you|we|they)$/.test(a) ? ' are ' : ' is ') + c + d; }],
      [/\b(take|takes|took|taking) ((?:this|the|your|my|some|his|her|these) )?(medicines?|pills?|tablets?)\b/g, function (m, a, b, c) { return { take: 'drink', takes: 'drinks', took: 'drank', taking: 'drinking' }[a] + ' ' + (b || '') + c; }],
      // get my hair cut → cut my hair
      [/\bto (get|have) (my|your|his|her|our|their) (hair|nails) cut\b/g, 'to cut $2 $3'],
      [/\b(get|gets|have) (my|your|his|her|our|their|the) (\w+) (repaired|fixed|cleaned|washed|painted)\b/g, function (m, a, b, c, d) { return { repaired: 'repair', fixed: 'repair', cleaned: 'clean', washed: 'wash', painted: 'paint' }[d] + ' ' + b + ' ' + c; }],
      [/^who (is|are) ((?:that|the|this|those|these) \w+) with (.+)$/, function (m, a, b, c) { return 'who ' + a + ' ' + b + ' who ' + (a === 'is' ? 'has ' : 'have ') + c; }, true],
      [/^(there (?:is|are|was|were) .+?) left( (?:in|on|at) .+)?$/, '$1$2'], [/^((?:is|are|was|were) there .+?) left( (?:in|on|at) .+)?$/, '$1$2'],
      // sounds like X → is similar to X
      [/\b(sounds?|smells?|tastes?|feels?) like (?=(?:a|an|the|my|your|his|her|our|their)\b)(?!\w+ing)/g, function (m, a) { return (/s$/.test(a) ? 'is' : 'are') + ' similar to '; }],
      [/\bfeel like (\w+ing)\b/g, function (m, a) { var v = findVerb(a); return v ? 'want to ' + v.lemma : m; }],
      [/^(?:would|do) you mind (\w+ing)\b/, function (m, a) { var v = findVerb(a); return v ? 'could you ' + v.lemma : m; }, true],
      [new RegExp('\\b(man|woman|boy|girl|lady|person|guy|child|men|women|people|gentleman) in ((?:an?|the|his|her) )?((?:\\w+ )?(?:' + WEAR_EN + '))\\b', 'g'), function (m, a, b, c) { return a + ' who ' + (/^(men|women|people)$/.test(a) ? 'are' : 'is') + ' wearing ' + (b || '') + c; }],
      [/\b(i|we|they|he|she|you|family) (moved|move|moves) (?=last |next |this |here|in cap__|in the |to (?:a|an|the) (?:\w+ )?(?:house|apartment|city|town|country|flat|village)|\w+ (?:years?|months?|weeks?|days?) ago)/g, function (m, a, b) { return a + ' ' + { moved: 'relocated', move: 'relocate', moves: 'relocates' }[b] + ' '; }],
      [/\b(like|likes|hate|hates|love|loves) it when\b/g, '$1 when'], [/\b(can|could) not make it( to .+)?$/, '$1 not come$2'],
      [/\b(get|gets|got|getting) lost\b/g, function (m, a) { return { get: 'lose', gets: 'loses', got: 'lost', getting: 'losing' }[a] + ' the road'; }],
      [/\b(?:am|is|are) lost$/, 'have lost the road'],
      // on the train → in the train（乗って）
      [/(\w+) on (the|a|my) (train|bus|plane|airplane|subway|ship)\b/g, function (m, a, b, c) { return /^(get|gets|got|getting|put|step|hop)$/.test(a) ? m : a + ' in ' + b + ' ' + c; }],
      [/(\w+) ((?:this|last|next|every) (?:weekend))\b/g, function (m, a, b) { return PREPS[a] ? m : a + ' in ' + b; }]
    ];
    function rewriteEn34(t, question, absorbed) {
      var i, n;
      function eat() { for (var a = 0; a < arguments.length; a++) absorbed.push(arguments[a]); }
      t = t.slice();
      // 決まった言い方を、訳せる並びに直す（docs/proposals/036）
      (function () {
        var str = t.join(' '), orig = str;
        EN_REWRITE36.forEach(function (r) { if (r[2] === undefined || r[2] === !!question) str = str.replace(r[0], r[1]); });
        if (str === orig) return;
        var nt = str.split(' ').filter(Boolean);
        t.forEach(function (w) { if (nt.indexOf(w) < 0) eat(w); });
        t = nt;
      })();
      for (i = 0; i < t.length; i++) {
        // make a cake・making cakes → 作る（meko）。make him laugh・make the room clean は させる（koso）
        if (/^(make|making)$/.test(t[i]) && byW.meko && (t[i] === 'making' || t[i - 1] === 'to') && t[i + 1]) {
          if (t[i + 1] === 'her' && t[i + 2] && (isAdjEnd(t, i + 2) || baseVerb(t[i + 2]) && !findNoun(t[i + 2]))) t[i + 1] = 'him';
          n = npLen(t, i + 1);
          var mk = t[i + 1 + n];
          if (n && !OBJ_NOM[t[i + 1]] && !(mk && (isAdjEnd(t, i + 1 + n) || baseVerb(mk) && !PREPS[mk] && !findAdv(mk)))) { eat(t[i]); t[i] = t[i] === 'make' ? 'xmake' : 'xmaking'; }
        }
        // went to play tennis → 目的（名詞にもなる動詞）
        if (t[i] === 'to' && /^(go|goes|went|gone|going|come|comes|came|coming)$/.test(t[i - 1]) && !(t[i - 1] === 'going' && BE[t[i - 2]]) && baseVerb(t[i + 1]) && findNoun(t[i + 1]) && t[i + 2] && !PREPS[t[i + 2]] && !findAdv(t[i + 2]) && !WH[t[i + 2]] && t[i + 2] !== ',' && (startsNP(t[i + 2]) || OBJ_NOM[t[i + 2]] || findNoun(t[i + 2]))) {
          eat('to'); t[i] = 'for'; t[i + 1] = conjEn(findVerb(t[i + 1]).lemma, 'ing');
        }
      }
      // However, … → but …
      if (/^(however|nevertheless|still)$/.test(t[0]) && t[1] === ',' && t[2]) { eat(t[0]); t = ['but'].concat(t.slice(2)); }
      if (/^(moreover|besides|furthermore)$/.test(t[0]) && t[1] === ',' && t[2]) { eat(t[0]); t = t.slice(2); }
      for (i = 0; i < t.length; i++) {
        // and moreover, → and
        if (/^(moreover|besides|furthermore)$/.test(t[i]) && (t[i - 1] === ',' || t[i - 1] === 'and')) { eat(t[i]); t.splice(i, t[i + 1] === ',' ? 2 : 1); i--; continue; }
        // and then drinks → and drinks … then
        if (t[i] === 'and' && t[i + 1] === 'then' && t[i + 2]) { t.splice(i, 2, clauseStartsAt(t, i + 2) || !findVerb(t[i + 2]) ? 'and' : 'andthen__'); eat('then', 'and'); continue; }
        // over there・over here → there・here
        if (t[i] === 'over' && /^(there|here)$/.test(t[i + 1] || '')) { eat('over'); t.splice(i, 1); }
        // thanks to you → because of you
        if (t[i] === 'thanks' && t[i + 1] === 'to' && t[i + 2]) { eat('thanks', 'to'); t.splice(i, 2, 'because', 'of'); }
        // would like to V → want to V、would like N → want N
        if (t[i] === 'would' && t[i + 1] === 'like' && !question) { eat('would', 'like'); t.splice(i, 2, 'want'); }
        // by tomorrow・by five → before（〜までに）
        if (t[i] === 'by' && t[i + 1] && (/^(tomorrow|tonight|noon|midnight|monday|tuesday|wednesday|thursday|friday|saturday|sunday|morning|evening|summer|winter|spring|autumn|fall|dawn|yesterday)$/.test(t[i + 1]) || /^cal__/.test(t[i + 1]) || NUMWORDS[t[i + 1]] !== undefined && (!t[i + 2] || /^(o|clock|in)$/.test(t[i + 2])) || /^(next|this|the|last)$/.test(t[i + 1]) && /^(night|summer|winter|spring|fall|autumn|week|month|year|end|weekend|morning|evening|afternoon|monday|tuesday|wednesday|thursday|friday|saturday|sunday)$/.test(t[i + 2] || ''))) { eat('by'); t[i] = 'before'; }
        // a glass of water → 入れ物は前に置く
        if (containerOf(t[i]) && t[i + 1] === 'of' && t[i + 2] && !DETERMINERS[t[i + 2]] && !POSSESSIVES[t[i + 2]] && findNoun(t[i + 2]) && i > 0 && (/^(a|an)$/.test(t[i - 1]) || NUMWORDS[t[i - 1]] !== undefined || /^[0-9]+$/.test(t[i - 1]))) {
          eat('of', t[i]); if (/^an?$/.test(t[i - 1])) { t[i - 1] = 'one'; eat('a', 'one'); }
          t.splice(i + 1, 1);
          t[i] = 'xcont' + containerOf(t[i]);
        }
        // something to drink → something for drinking（sema pote likona）
        if (/^(something|anything|nothing)$/.test(t[i]) && (t[i + 1] === 'to' || t[i + 2] === 'to' && findAdj(t[i + 1]))) {
          var td = t[i + 1] === 'to' ? i + 1 : i + 2;
          if (baseVerb(t[td + 1]) && !t[td + 2] && TRANS_W[findVerb(t[td + 1]).e.w]) { eat('to'); t[td] = 'for'; t[td + 1] = conjEn(findVerb(t[td + 1]).lemma, 'ing'); }
        }
        // when …, next（次に）
        if (t[i] === 'next' && i > 2 && (i === t.length - 1 || t[i + 1] === ',') && !PREPS[t[i - 1]] && byW.nete) { eat('next'); t[i] = 'qty__nete_taima'; }
        // post office・living room など、2語で1つの名詞
        var p3 = EN_PAIR3[t[i] + ' ' + t[i + 1] + ' ' + t[i + 2]];
        if (p3) { eat(t[i], t[i + 1], t[i + 2]); t.splice(i, 3, p3); }
        if (EN_COMPOUND[t[i] + ' ' + t[i + 1]] && t[i - 1] !== 'happy') { eat(t[i], t[i + 1]); t.splice(i, 2, EN_COMPOUND[t[i] + ' ' + t[i + 1]]); }
        // keep my eyes open → させる（koso）+ 形容詞
        if (/^(keep|keeps|kept|leave|leaves|left)$/.test(t[i]) && (n = npLen(t, i + 1)) && t[i + 1 + n] && isAdjEnd(t, i + 1 + n) && !t[i + 2 + n]) { eat(t[i]); t[i] = conjEn('make', /^(kept|left)$/.test(t[i]) ? 'past' : /s$/.test(t[i]) ? 's' : 'base'); }
        // as soon as possible・as exactly as possible
        if (t[i] === 'as' && t[i + 2] === 'as' && t[i + 3] === 'possible' && (findAdv(t[i + 1]) || findAdj(t[i + 1]))) { eat('as', 'possible'); t.splice(i, 4, 'most', t[i + 1]); if (t[i + 1] === 'soon') { t.splice(i, 2, 'immediately'); if (!findAdv('immediately')) t.splice(i, 1, 'soon'); eat('soon'); } else t.splice(i, 1); }
      }
      for (i = 0; i < t.length - 2; i++) if (t[i] === 'let' && OBJ_NOM[t[i + 1]] && t[i + 2] === 'know') { eat('let', 'know'); t.splice(i, 3, 'tell', t[i + 1]); }
      // Who will Tom see?・Who has your brother met? → 目的語の who
      if (question && t[0] === 'who' && t[1] && (AUX_START[t[1]] || MODALS[t[1]]) && (n = npLen(t, 2)) && t[2 + n]) {
        var wv = findVerb(t[2 + n]), wl = t[t.length - 1];
        if (wv && (BE[t[1]] ? wv.form === 'ing' && (PREPS[wl] || t.length === 3 + n && (TRANS_W[wv.e.w] || TOPIC_OBJ[wv.e.w])) : /^(have|has|had)$/.test(t[1]) ? wv.form !== 'base' || SAME_PP[wv.lemma] || PP_BASE[wv.lemma] : wv.form === 'base')) { eat('who'); t[0] = 'whom'; }
      }
      // want to give her a present → 名詞が先、人は to（文を通して kipo X tote 人）
      for (i = 1; i < t.length - 2; i++) {
        var gdv = findVerb(t[i]);
        if (gdv && DITRANS_EN.test(gdv.lemma) && gdv.form !== 'past' && (t[i - 1] === 'to' || PREPS[t[i - 1]]) && OBJ_NOM[t[i + 1]] && (n = npLen(t, i + 2)) && (t[i + 1] !== 'her' || DETERMINERS[t[i + 2]] || POSSESSIVES[t[i + 2]] || NUMWORDS[t[i + 2]] || t[i + 2] === 'some')) {
          t = t.slice(0, i + 1).concat(t.slice(i + 2, i + 2 + n), ['to', t[i + 1]], t.slice(i + 2 + n)); break;
        }
      }
      // saw her eating → him（her eating を名詞句と読まない）
      for (i = 1; i < t.length - 1; i++) if (t[i] === 'her' && findVerb(t[i - 1]) && /^(see|hear|watch|notice|catch|find)$/.test(findVerb(t[i - 1]).lemma) && findVerb(t[i + 1]) && findVerb(t[i + 1]).form === 'ing') t[i] = 'him';
      // He read books・She put it … : 3人称単数の主語で原形と同じ形なら過去
      if (!question && (n = npLen(t, 0)) && t[n] && SAME_PP[t[n]] && enIndex[t[n]] && !/^let$/.test(t[n]) && t[n + 1] && !/^(on|off|up|down|out|away)$/.test(t[n + 1]) && (/^(he|she|it)$/.test(t[0]) && n === 1 || !NOM_EN[t[0]] && findNoun(t[n - 1]) && !findNoun(t[n - 1]).plural && t.slice(0, n).indexOf('and') < 0 || /\b(yesterday|ago|last (?:night|week|month|year)|then|xpast)\b/.test(t.join(' ')))) {
        var svl = (enIndex[t[n]] || []).filter(function (e) { return e.pos === 'verb'; });
        if (svl.length) { enIndex['x' + t[n]] = svl; eat(t[n]); t[n] = 'x' + t[n] + 'ed'; }
      }
      // I'm not sure if S → I don't know whether S、What is X like → How is X、Would you like N → Do you want N、see a doctor → visit
      for (i = 1; i < t.length - 3; i++) if (BE[t[i]] && t[i + 1] === 'not' && t[i + 2] === 'sure' && /^(if|whether|how|what|where|when|xwhen|who|why|which|xwhosewh)$/.test(t[i + 3])) { eat('sure', t[i]); t.splice(i, 3, /^(was|were)$/.test(t[i]) ? 'did' : 'do', 'not', 'know'); if (t[i + 3] === 'if') t[i + 3] = 'whether'; }
      if (question && t[0] === 'what' && BE[t[1]] && t.indexOf('like') > 2 && (t.indexOf('like') === t.length - 1 || findAdv(t[t.indexOf('like') + 1]) || timeNounKind([item((findNoun(t[t.indexOf('like') + 1]) || { e: {} }).e.w)]))) { t.splice(t.indexOf('like'), 1); t[0] = 'how'; eat('what', 'like'); }
      if (question && t[0] === 'would' && t[1] === 'you' && t[2] === 'like') { eat('would', 'like'); t[0] = 'do'; t[2] = 'want'; }
      for (i = 0; i < t.length - 2; i++) {
        if (/^(see|sees|saw|seen|seeing)$/.test(t[i]) && /^(a|the|my|your)$/.test(t[i + 1]) && /^(doctor|dentist|lawyer)$/.test(t[i + 2])) { eat(t[i]); t[i] = conjEn('visit', { sees: 's', saw: 'past', seen: 'pp', seeing: 'ing' }[t[i]] || 'base'); }
        if (/^(of|in|about)$/.test(t[i]) && t[i + 1] === 'the' && t[i + 2] === 'dark' && !t[i + 3]) { eat('dark'); t[i + 2] = 'darkness'; }
      }
      if (question && t[0] === 'which') for (i = 2; i < t.length; i++) if (t[i] === 'one' && /^(this|that)$/.test(t[i - 1]) && t.indexOf('or') > 0) { t.splice(i, 1); eat('one'); }
      // Let me help you → I will help you（申し出）
      if (!question && t[0] === 'let' && t[1] === 'me' && baseVerb(t[2]) && !/^(know|see|go)$/.test(t[2])) { eat('let', 'me'); t.splice(0, 2, 'i', 'will'); }
      // How much does it cost? → How much is it?
      if (question && t[0] === 'how' && t[1] === 'much' && /^(does|do|did)$/.test(t[2]) && t[t.length - 1] === 'cost' && t.length > 4) { eat('cost', t[2]); t = ['how', 'much', t[2] === 'did' ? 'was' : 'is'].concat(t.slice(3, -1)); }
      for (i = 1; i < t.length; i++) {
        // go to work・at work・after work → 仕事（作品ではなく job）
        if (t[i] === 'work' && byW.soja && (/^(at|from|after|before|off|my|your|his|her|our|their|hard|of)$/.test(t[i - 1]) && !(t[i - 1] === 'her' && t[i + 1]) || t[i - 1] === 'to' && !/^(have|has|had|having|want|wants|wanted|need|needs|needed|try|tries|tried|like|likes|liked|love|loves|loved|start|starts|started|begin|begins|began|used|able|supposed|hate|hates|hated|continue|continued|decide|decided|plan|planned|hope|hoped)$/.test(t[i - 2] || '') && t.slice(0, i - 1).some(function (w) { var g = findVerb(w); return g && /^(go|drive|walk|come|get|commute|ride|run|return|travel|bike|cycle)$/.test(g.lemma); })) && t[i + 1] !== 'of') { eat('work'); t[i] = 'job'; }
        if (t[i] === 'outside' && t[i + 1] && (DETERMINERS[t[i + 1]] || POSSESSIVES[t[i + 1]])) { eat('outside'); t[i] = 'xoutside'; }
        if (t[i] === 'married' && /^(get|gets|got|getting)$/.test(t[i - 1])) eat(t[i - 1]);
        // It's raining outside → at the outside
        if (/^(outside|inside|upstairs|downstairs|indoors|outdoors)$/.test(t[i]) && !PREPS[t[i - 1]] && !DETERMINERS[t[i - 1]] && (!t[i + 1] || !startsNP(t[i + 1])) && findNoun(t[i])) { t.splice(i, 0, t.slice(0, i).some(function (w) { var g = findVerb(w); return g && MOTION_VERB[g.lemma]; }) ? 'to' : 'at'); i++; }
      }
      // How long does it take to V? → … for V-ing（pote + 動名詞）
      if (question && /^(how|what)$/.test(t[0])) for (i = 3; i < t.length - 2; i++) if (t[i] === 'take' && t.indexOf('it') > 0 && t.indexOf('it') < i) {
        var tk2 = OBJ_NOM[t[i + 1]] ? i + 2 : i + 1;
        if (t[tk2] === 'to' && baseVerb(t[tk2 + 1])) { t[tk2] = 'for'; t[tk2 + 1] = conjEn(findVerb(t[tk2 + 1]).lemma, 'ing'); eat('to'); }
        break;
      }
      // …, so let's V → 後ろの節を勧誘の命令に
      if (t[0] === 'so' && t[1] === 'let' && t[2] === 'us') { t = t.slice(1); eat('so'); }
      for (i = 2; i < t.length - 2 && !question; i++) if (t[i] === 'let' && t[i + 1] === 'us' && /^(so|,|and|but)$/.test(t[i - 1])) { t.splice(i, 2, 'we'); eat('let', 'us'); absorbed.hort = true; }
      for (i = 0; i < t.length; i++) {
        var dv = findVerb(t[i]);
        if (dv && DITRANS_EN.test(dv.lemma) && t[i + 1] && !OBJ_NOM[t[i + 1]] && !(i && (DETERMINERS[t[i - 1]] || POSSESSIVES[t[i - 1]]))) {
          var r1 = i + 1; if (DETERMINERS[t[r1]] || POSSESSIVES[t[r1]]) r1++;
          var rn = findNoun(t[r1] || '');
          if (rn && (own(ANIMATE, rn.e.w) || rn.e.name && rn.e.name !== 'country' && rn.e.name !== 'place') && t[r1 + 1]) {
            var c2 = new Cursor(t.slice(r1 + 1)), n2 = !PREPS[t[r1 + 1]] && parseNP(c2, { notes: [] });
            if (n2 && c2.i && !/^(this|next|last|every|tomorrow|today|tonight|yesterday|now|soon|again|here|there|home|back|together|too|qty__|cal__)/.test(t[r1 + 1])) { t = t.slice(0, i + 1).concat(t.slice(r1 + 1, r1 + 1 + c2.i), ['to'], t.slice(i + 1, r1 + 1), t.slice(r1 + 1 + c2.i)); eat('to'); break; }
          }
        }
        // told me (that) S → said S to me（聞き手は文の終わりへ）
        if (dv && dv.lemma === 'tell' && t[i + 1]) {
          var a1 = i + 1; if (!OBJ_NOM[t[a1]] && (DETERMINERS[t[a1]] || POSSESSIVES[t[a1]]) || t[a1] === 'her' && findNoun(t[a1 + 1] || '')) a1++;
          if ((OBJ_NOM[t[a1]] || findNoun(t[a1])) && (t[a1 + 1] === 'that' && clauseStartsAt(t, a1 + 2) || clauseStartsAt(t, a1 + 1)) && !t.slice(a1 + 1).some(function (w) { return w === ',' || w === 'but'; }) && !question) {
            var tail = t.slice(a1 + (t[a1 + 1] === 'that' ? 2 : 1)); eat('that', 'told', 'tell');
            t = t.slice(0, i).concat([conjEn('say', dv.form === 'past' ? 'past' : dv.form === 's' ? 's' : 'base'), 'xhear_' + t.slice(i + 1, a1 + 1).join('_')], tail); break;
          }
        }
      }
      // He is tall, dark, and handsome → tall and dark and handsome、a small, cute dog → a small cute dog
      for (i = 1; i < t.length - 1; i++) if (t[i] === ',' && findAdj(t[i - 1])) {
        var bi = i - 1; while (bi > 0 && (findAdj(t[bi - 1]) || findAdv(t[bi - 1]) || t[bi - 1] === ',' || t[bi - 1] === 'and' || t[bi - 1] === 'very')) bi--;
        var pred = bi > 0 && BE[t[bi - 1]], q = i, okA = false;
        while (t[q] === ',') { var cq = t[q + 1] === 'and' ? 1 : 0; if (!findAdj(t[q + 1 + cq] || '')) { okA = false; break; } okA = true; q += 2 + cq; }
        if (okA && pred && (q >= t.length || PREPS[t[q]] || t[q] === ',')) { eat('and'); if (t[i + 1] === 'and') t.splice(i, 1); else t[i] = 'and'; }
        else if (okA && !pred && bi > 0 && (DETERMINERS[t[bi - 1]] || POSSESSIVES[t[bi - 1]] || findVerb(t[bi - 1])) && findNoun(t[q] || '')) { t.splice(i, t[i + 1] === 'and' ? 2 : 1); eat('and'); i--; }
      }
      // Next, … → … next time
      if (t[0] === 'next' && t[1] === ',' && t[2] && byW.nete) { eat('next'); t = t.slice(2).concat(['qty__nete_taima']); }
      // Who is the man standing there? → the man standing there の部分は関係節
      if (question && t[0] === 'who' && BE[t[1]] && !NOM_EN[t[2]] && (n = npLen(t, 2)) && t[2 + n] && findVerb(t[2 + n]) && findVerb(t[2 + n]).form === 'ing') { t.splice(2 + n, 0, 'who', 'is'); eat('is', 'who'); }
      // A, B, and C → A and B and C（節の並びでないとき）
      if (t.indexOf(',') > 0) {
        for (i = 1; i < t.length - 2; i++) {
          if (t[i] !== ',') continue;
          var j = i, cuts = [], ok = false, st = listStart(t, i);
          if (st === -1) continue;
          while (t[j] === ',') {
            var con = t[j + 1] === 'and' || t[j + 1] === 'or' ? 1 : 0, len = npLen1(t, j + 1 + con, st === -2);
            if (!len) { cuts = []; break; }
            cuts.push([j, con]); j = j + 1 + con + len;
            if (con) { ok = cuts.length > 1 || true; break; }
            if ((t[j] === 'and' || t[j] === 'or') && npLen1(t, j + 1, st === -2) && !(findVerbOnly(t[j + 1], t[j + 2]))) { ok = true; break; }
          }
          if (!ok || !cuts.length || (cuts.length === 1 && cuts[0][1])) continue;
          var word = 'and';
          for (var z = i; z < t.length; z++) if (t[z] === 'or' || t[z] === 'and') { word = t[z]; break; }
          for (var c = cuts.length - 1; c >= 0; c--) { if (cuts[c][1]) t.splice(cuts[c][0], 1); else t[cuts[c][0]] = word; }
          eat('and', 'or');
        }
      }
      return t;
    }
    // 辞書の見出しが2語の名詞（post office など）を、1語にまとめて引く
    var EN_COMPOUND = {};
    lexicon.forEach(function (e) {
      if (e.pos !== 'noun') return;
      e.en.forEach(function (x) {
        if (!/^[a-z]+ [a-z]+$/i.test(x)) return;
        var k = 'xn' + e.w; enIndex[k] = [e];
        EN_COMPOUND[x.toLowerCase()] = k; EN_COMPOUND[x.toLowerCase() + 's'] = k + 's';
      });
    });
    // 2語・1語の英語を、Logi の語の並びに（PAIRS。docs/proposals/035）
    enIndex.xnthis = [{ w: 'iliu', pos: 'noun', ja: [], en: [] }]; enIndex.xnthat = [{ w: 'teliu', pos: 'noun', ja: [], en: [] }];
    var EN_PAIR3 = {};
    PAIRS.forEach(function (p, i) {
      if (!p[2]) return;
      var k = 'xp' + String.fromCharCode(97 + Math.floor(i / 26), 97 + i % 26);
      enIndex[k] = [{ w: p[0], pos: 'noun', ja: [], en: [], pair: true }];
      p[2].split('|').forEach(function (x) {
        var ws = x.split(' ');
        if (ws.length === 1) { if (!findNoun(x)) { enIndex[x] = enIndex[k]; } }
        else if (ws.length === 2) { EN_COMPOUND[x] = k; EN_COMPOUND[x + 's'] = k + 's'; if (/y$/.test(x)) EN_COMPOUND[x.replace(/y$/, 'ies')] = k + 's'; }
        else { EN_PAIR3[x] = k; EN_PAIR3[x + 's'] = k + 's'; }
      });
    });
    function containerOf(w) {
      var c = CONTAINER_EN[w] ? w : CONTAINER_EN[w.replace(/s$/, '')] ? w.replace(/s$/, '') : CONTAINER_EN[w.replace(/es$/, '')] ? w.replace(/es$/, '') : null;
      return c && findNoun(c) ? c : null;
    }
    // 2つの目的語（give Tom a book・give my mother flowers）→ give a book to Tom
    var DITRANS_EN = /^(give|show|teach|send|buy|bring|lend|pay|offer|pass|sell|hand)$/;
    // 名詞句1つ分の長さ（and でつながず、あとに節が続かないもの）
    function npLen1(t, at, subj) {
      var end = at; while (end < t.length && t[end] !== ',' && t[end] !== 'and' && t[end] !== 'or') end++;
      if (end === at) return 0;
      var part = t.slice(at, end), c = new Cursor(part), np = parseNP(c, { notes: [] });
      if (!np || !c.i) return 0;
      // 最後の要素のあとは、前置詞・副詞などが続いてよい。節（I went home）なら 0
      if (c.i < part.length && (t[end] === ',' || t[end] === 'and' || t[end] === 'or')) return 0;
      if (!subj && c.i < part.length && (AUX_START[part[c.i]] || BE[part[c.i]] || MODALS[part[c.i]] || (findVerb(part[c.i]) && !PREPS[part[c.i]] && NOM_EN[part[0]]))) return 0;
      return c.i;
    }
    // t[i]（,）の直前に名詞句があり、それが文頭の副詞句や呼びかけでなければ、その始まり
    function listStart(t, i) {
      var b0 = t.lastIndexOf(',', i - 1) + 1;   // 前の文頭の句（In summer, …）は飛ばす
      if (/^(and|but|so|when|if|because|while)$/.test(t[b0] || '')) b0++;
      for (var k = b0; k < i; k++) {
        var c = new Cursor(t.slice(k, i)), np = parseNP(c, { notes: [] });
        if (np && c.i === i - k) {
          if (k === b0) { var j = i; while (t[j] === ',') { var con = t[j + 1] === 'and' ? 1 : 0, l = npLen1(t, j + 1 + con, true); if (!l) return -1; j += 1 + con + l; if (con) break; } return BE[t[j]] || AUX_START[t[j]] || findVerb(t[j] || '') || t[j] === 'and' ? -2 : -1; }
          if (PREPS[t[b0]] && k === b0 + 1) return -1;
          return k;
        }
      }
      return -1;
    }
    function rewriteEn33(t, question, absorbed) {
      var eat = function () { for (var k = 0; k < arguments.length; k++) absorbed.push(arguments[k]); };
      var i, n;
      // Coffee, please → 〜をください
      var L = t.length;
      if (L > 1 && t[L - 1] === 'please' && t[0] !== 'please') {
        var ph = t[L - 2] === ',' ? L - 2 : L - 1;
        if (!baseVerb(t[0]) && t[0] !== 'do' && !PREPS[t[0]] && !AUX_START[t[0]] && npLen(t.slice(0, ph), 0) === ph) return ['please', 'give', 'me'].concat(t.slice(0, ph));
        if (t[0] === 'to' && npLen(t.slice(0, ph), 1) === ph - 1) return ['please', 'go'].concat(t.slice(0, ph));
      }
      // Nice to meet you → 会えてうれしい
      if (/^(nice|glad|pleased|good|great|happy)$/.test(t[0]) && t[1] === 'to' && /^(meet|see|hear|be)$/.test(t[2] || '')) { eat(t[0]); return ['i', 'am', 'glad'].concat(t.slice(1)); }
      // According to X, S・S according to X → X が言う
      i = t.indexOf('according');
      if (i >= 0 && t[i + 1] === 'to' && (n = npLen(t, i + 2))) {
        var src = t.slice(i + 2, i + 2 + n), body = i === 0 ? t.slice(t[2 + n] === ',' ? 3 + n : 2 + n) : i + 2 + n === L ? t.slice(0, t[i - 1] === ',' ? i - 1 : i) : null;
        if (body && body.length > 1 && clauseStartsAt(body, 0)) { eat('according', 'to'); return src.concat([src.length === 1 && /^(i|you|we|they)$/.test(src[0]) ? 'say' : 'says', 'that'], body); }
      }
      // It is said that … → people say that、They say that はそのまま
      if (!question && t[0] === 'it' && BE[t[1]] && /^(said|believed|thought|known|reported)$/.test(t[2] || '') && findVerb(t[2]) && !PREPS[t[3]] && t.length > 4) { eat('it', t[2]); return ['they', BE_PAST[t[1]] ? conjEn(findVerb(t[2]).lemma, 'past') : findVerb(t[2]).lemma, 'that'].concat(t.slice(t[3] === 'that' ? 4 : 3)); }
      // It's no use V-ing・no good V-ing → V-ing is useless
      if (!question && t[0] === 'it' && BE[t[1]] && t[2] === 'no' && /^(use|good)$/.test(t[3] || '') && findVerb(t[4] || '') && findVerb(t[4]).form === 'ing' && enIndex.useless) { eat('it', 'no', 'use', 'good'); return t.slice(4).concat([t[1], 'useless']); }
      // There is no telling・no knowing → nobody knows
      if (!question && t[0] === 'there' && BE[t[1]] && t[2] === 'no' && /^(telling|knowing|saying)$/.test(t[3] || '') && t[4]) { eat('there', 'telling', 'knowing', 'saying'); return ['nobody', 'knows'].concat(t.slice(4)); }
      // Neither of them came → both of them did not come、None of them → all … not
      if (/^(neither|none)$/.test(t[0]) && t[1] === 'of' && (n = npLen(t, 2)) && t[2 + n]) {
        var hd = t[0] === 'neither' ? 'both' : 'all', vb = t[2 + n], fv = findVerb(vb), s0 = [hd, 'of'].concat(t.slice(2, 2 + n)), rest = t.slice(3 + n);
        eat(t[0]);
        if (BE[vb] || MODALS[vb] || /^(have|has|had|will|would|could|did|does|do)$/.test(vb) && rest[0]) return s0.concat([{ is: 'are', was: 'were', has: 'have', does: 'do' }[vb] || vb, 'not'], rest);
        if (fv) return s0.concat([fv.form === 'past' || fv.form === 'pp' ? 'did' : 'do', 'not', fv.lemma], rest);
      }
      for (i = 0; i < t.length; i++) {
        // everyone but Tom → except
        if (t[i] === 'but' && /^(everyone|everybody|everything|nobody|nothing|anyone|anybody|all)$/.test(t[i - 1] || '') && t[i + 1] && !(t[i - 1] === 'nothing' && findVerb(t[i + 1])) && (n = npLen(t, i + 1)) && !(clauseStartsAt(t, i + 1)) && !BE[t[i - 2]]) { t = t.slice(); t[i] = 'except'; eat('but'); }
        // accuse him of stealing → for（理由の pote）
        if (/^(accuse|accuses|accused|accusing|suspect|suspects|suspected)$/.test(t[i]) && (n = t.indexOf('of', i + 2) - i - 1) > 0 && npLen(t.slice(0, i + 1 + n), i + 1) === n && t[i + 2 + n]) { eat('of'); t = t.slice(); t[i + 1 + n] = 'for'; continue; }
        // the right to V（権利）と、右側（turn right・on the right）
        if (t[i] === 'right' && (t[i + 1] === 'to' || t[i + 1] === 'of') && i > 0 && (POSSESSIVES[t[i - 1]] || /^(the|a|no|any|every|equal)$/.test(t[i - 1])) && t[i + 2]) { eat('right'); t = t.slice(); t[i] = 'rights'; continue; }
        if (t[i] === 'right' && !(POSSESSIVES[t[i - 1]] || t[i - 1] === ',') && (BE[t[i - 1]] || /^(quite|absolutely|always|not|probably|perfectly)$/.test(t[i - 1] || '')) && (!t[i + 1] || /^(,|and|but|about|that|when|if)$/.test(t[i + 1])) || t[i] === 'right' && t[i + 1] && !/^(hand|hands|side|arm|leg|foot|eye|ear|turn|wing|lane|shoulder|knee|angle|here|there|now|away|after|before|in|on|at|to|of|by|and|,)$/.test(t[i + 1]) && /^(the|a|my|your|his|only)$/.test(t[i - 1] || '') && findNoun(t[i + 1])) { eat('right'); t = t.slice(); t[i] = 'correct'; continue; }
        if (/^(right|left)$/.test(t[i]) && /^(turn|turns|turned|turning|look|looked|go|went|move|moved)$/.test(t[i - 1] || '') && (!t[i + 1] || /^(at|and|when|if|,|on)$/.test(t[i + 1]))) { t = t.slice(0, i).concat(['to', 'the', t[i], 'side'], t.slice(i + 1)); i += 3; continue; }
        if (/^(right|left)$/.test(t[i]) && t[i - 1] === 'the' && /^(on|to|from)$/.test(t[i - 2] || '') && (!t[i + 1] || !(findNoun(t[i + 1]) || findAdj(t[i + 1]) || t[i + 1] === 'to'))) { t = t.slice(0, i + 1).concat(['side'], t.slice(i + 1)); i++; continue; }
        if (question && t[i] === 'right' && t[i - 1] === ',' && i === t.length - 1) { eat('right'); t = t.slice(0, i - 1); break; }
        // I'm all right → okay
        if (t[i] === 'all' && t[i + 1] === 'right' && i > 0) { var qa = BE[t[i - 1]] || question && BE[t[0]] || /^(is|feel|feels|look|looks|seem|seems)$/.test(t[i - 1]); if (qa) { eat('all', 'right'); t = t.slice(0, i).concat(['okay'], t.slice(i + 2)); continue; } }
        // go all right・come out all right → well
        if (t[i] === 'all' && t[i + 1] === 'right' && i > 1 && !BE[t[i - 1]] && !t[i + 2]) { eat('all', 'right'); t = t.slice(0, i).concat(['well']); break; }
        // is likely to V → will probably V
        if (BE[t[i]] && /^(likely|bound|supposed|scheduled)$/.test(t[i + 1] || '') && t[i + 2] === 'to' && t[i + 3]) { eat(t[i + 1]); return t.slice(0, i).concat(t[i + 1] === 'likely' || t[i + 1] === 'bound' ? ['will', t[i + 1] === 'likely' ? 'probably' : 'surely'] : ['should'], t.slice(i + 3)); }
        // He was made to go → someone made him go
        if (BE[t[i]] && t[i + 1] === 'made' && t[i + 2] === 'to' && baseVerb(t[i + 3]) && i > 0 && npLen(t, 0) === i) { var ms = t.slice(0, i); return ['someone', 'made'].concat(ms.length === 1 && OBJ_FORM[ms[0]] ? [OBJ_FORM[ms[0]]] : ms, t.slice(i + 3)); }
        // I had my hair cut → someone cut my hair for me
        if (/^(have|has|had|get|gets|got)$/.test(t[i]) && i > 0 && !question && (n = npLen(t, i + 1)) && (POSSESSIVES[t[i + 1]] || t[i + 1] === 'the') && npLen(t, 0) === i && ppLemma(t[i + 1 + n]) && !/^(to|and|,)$/.test(t[i + 1 + n])) {
          var hs = t.slice(0, i), hl = ppLemma(t[i + 1 + n]);
          return ['someone'].concat(/^(had|got)$/.test(t[i]) ? ['did', hl] : [conjEn(hl, 's')],t.slice(i + 1, i + 1 + n), ['for'], hs.length === 1 && OBJ_FORM[hs[0]] ? [OBJ_FORM[hs[0]]] : hs, t.slice(i + 2 + n));
        }
      }
      // 譲歩（〜ても）: whatever・whoever・wherever・no matter how … → oluto + 節
      for (i = 0; i < t.length; i++) {
        var nm = t[i] === 'no' && t[i + 1] === 'matter' ? 2 : 0, ww = t[i + nm];
        var wk = nm ? ww : { whatever: 'what', whoever: 'who', wherever: 'where', whenever: 'when', however: 'how' }[ww];
        if (!wk || !/^(what|who|where|when|how|which)$/.test(wk) || (!nm && t[i + 1] === ',')) continue;
        var end = t.indexOf(',', i), head = i === 0 || t[i - 1] === ',', cl = t.slice(i + nm + 1, end < 0 ? t.length : end), after = end < 0 ? [] : t.slice(end);
        if (!nm && (i > 0 && t[i - 1] !== ',' && /^(what|who)$/.test(wk) || head && i === 0 && end < 0 && /^(what|who)$/.test(wk))) { t = t.slice(); t.splice(i, 1, wk === 'who' ? 'anyone' : 'anything', wk === 'who' ? 'who' : 'that'); eat(ww); break; }
        if (i === 0 && end < 0) break;
        var cc = null;
        if (wk === 'who' || wk === 'what' && !clauseStartsAt(cl, 0)) cc = ['although', wk === 'who' ? 'anyone' : 'anything'].concat(cl);
        else if (wk === 'when') cc = clauseStartsAt(cl, 0) ? ['when'].concat(cl.slice(0, npLen(cl, 0)), ['always'], cl.slice(npLen(cl, 0))) : null;
        else if (wk === 'where') cc = ['although'].concat(cl, cl.some(function (x) { return /^(go|goes|went|come|travel|move)$/.test(x); }) ? ['to'] : ['in'], ['every', 'place']);
        else if (wk === 'how' && cl.length > 2) cc = ['although'].concat(cl.slice(1), /^(much|hard)$/.test(cl[0]) ? ['very', cl[0]] : ['very', cl[0]]);
        else if (wk === 'what' || wk === 'which') { var wn = findNoun(cl[0] || '') && clauseStartsAt(cl, 1) ? 1 : 0; cc = ['although'].concat(cl.slice(wn), wn ? ['every', cl[0]] : ['anything']); }
        if (!cc) break;
        eat('no', 'matter', ww); cc.forEach(function (x) { absorbed.push(x); });
        t = t.slice(0, i).concat(cc, after);
        break;
      }
      // The more you eat, the more you want → もっと食べれば、もっと欲しくなる
      if (t[0] === 'the' && (i = t.indexOf(',')) > 2 && t[i + 1] === 'the') {
        var half = function (x) {
          var a = findAdj(x[0] || ''), k = x[0] === 'more' && x[1] && findAdj(x[1]) && !clauseStartsAt(x, 1) ? 2 : x[0] === 'more' && findNoun(x[1] || '') && clauseStartsAt(x, 2) ? 2 : x[0] === 'more' || x[0] === 'less' || x[0] === 'better' || a && a.deg === 'comp' ? 1 : 0;
          return k && clauseStartsAt(x, k) ? x.slice(k).concat(x.slice(0, k)) : null;
        };
        var h1 = half(t.slice(1, i)), h2 = half(t.slice(i + 2));
        if (h1 && h2) { eat('the'); t = ['if'].concat(h1, [','], h2); }
      }
      for (i = 0; i < t.length; i++) {
        // as if S → kasolu + 節
        if (t[i] === 'as' && /^(if|though)$/.test(t[i + 1] || '') && clauseStartsAt(t, i + 2)) { t = t.slice(0, i).concat(['xasif'], t.slice(i + 2)); eat('as', 'if', 'though'); }
        // my own house
        if (t[i] === 'own' && POSSESSIVES[t[i - 1]] && t[i + 1]) { t = t.slice(0, i).concat(t.slice(i + 1)); eat('own'); }
        // was allowed to go → can go
        if (BE[t[i]] && /^(allowed|permitted)$/.test(t[i + 1] || '') && t[i + 2] === 'to' && t[i + 3] && !question) { eat(t[i + 1], 'to'); t = t.slice(0, i).concat([BE_PAST[t[i]] ? 'could' : 'can'], t.slice(i + 3)); }
        if (BE[t[i]] && t[i + 1] === 'not' && /^(allowed|permitted)$/.test(t[i + 2] || '') && t[i + 3] === 'to' && !question) { eat(t[i + 2], 'to'); t = t.slice(0, i).concat([BE_PAST[t[i]] ? 'could' : 'can', 'not'], t.slice(i + 4)); }
        // is asleep → is sleeping、fell asleep → started sleeping
        if (t[i] === 'asleep' && (BE[t[i - 1]] || BE[t[i - 2]] && findAdv(t[i - 1] || ''))) { t = t.slice(); t[i] = 'sleeping'; eat('asleep'); }
        if (t[i] === 'asleep' && /^(fall|falls|fell|falling)$/.test(t[i - 1] || '')) { t = t.slice(); t[i - 1] = conjEn('start', t[i - 1] === 'fell' ? 'past' : t[i - 1] === 'falls' ? 's' : t[i - 1] === 'falling' ? 'ing' : 'base'); t[i] = 'sleeping'; eat('asleep', 'fell', 'fall'); }
        if (i > 0 && t[i + 1] === 'her' && /^(let|lets|makes?|made|helps?|helped|sees?|saw|hears?|heard|watch|watches|watched)$/.test(t[i]) && baseVerb(t[i + 2] || '') && (!findNoun(t[i + 2]) || t[i + 3] === 'and' && baseVerb(t[i + 4] || '') && !findNoun(t[i + 4])  || t[i + 3] === 'and' && baseVerb(t[i + 4] || '') && DETERMINERS[t[i + 5]])) { t = t.slice(); t[i + 1] = 'him'; eat('her'); }
        if (i > 1 && !question && t[i] === 'let' && findNoun(t[i - 1]) && !findNoun(t[i - 1]).plural && DETERMINERS[t[0]] && !t.slice(0, i).some(function (x) { return MODALS[x] || x === 'not' || x === 'to'; })) { t = t.slice(); t[i] = 'made'; eat('let'); }
        // He let the children play and eat → … and let the children eat（docs/proposals/045）
        if (i > 0 && !question && /^(let|lets|makes?|made|help|helps|helped|see|sees|saw|hear|hears|heard|watch|watches|watched|had)$/.test(t[i]) && !(t[i - 1] === 'to') && (n = OBJECT_PRONOUNS[t[i + 1]] && !(t[i + 1] === 'her' && findNoun(t[i + 2] || '') && !baseVerb(t[i + 2])) ? 1 : causeeLen(t, i + 1)) && baseVerb(t[i + 1 + n] || '') && !t.slice(i + 1, i + 1 + n).some(function (x) { return x === 'and'; })) {
          var shA = t.indexOf('and', i + 2 + n), shO = t.slice(i, i + 1 + n);
          if (shA > 0 && t[shA - 1] !== ',' && (baseVerb(t[shA + 1] || '') || /^(set|put|cut|shut)$/.test(t[shA + 1] || '') && DETERMINERS[t[shA + 2]]) && !(shA > i + 2 + n && findNoun(t[shA + 1]) && (!t[shA + 2] || BE[t[shA + 2]])) && t.slice(i + 2 + n, shA).every(function (x) { return !BE[x] && !MODALS[x] && !NOM_EN[x] || x === 'it' || x === 'you'; }) && !(findNoun(t[shA - 1]) && findNoun(t[shA + 1]) && t[shA + 2] && !startsNP(t[shA + 2]) && !PREPS[t[shA + 2]] && !findAdv(t[shA + 2]))) { if (shO[0] === 'let' && !MODALS[t[i - 1]] && t[i - 1] !== 'not' && t[i - 1] !== 'will') shO[0] = 'made'; t = t.slice(0, shA + 1).concat(shO, t.slice(shA + 1)); eat('made', 'let'); }
        }
        // wanted to be loved and respected → wanted someone to love him（docs/proposals/045）
        if (i > 0 && !question && /^(want|wants|wanted)$/.test(t[i]) && t[i + 1] === 'to' && t[i + 2] === 'be' && findVerb(t[i + 3] || '') && /^(pp|past)$/.test(findVerb(t[i + 3]).form) && !findAdj(t[i + 3]) && t[i + 4] !== 'by') {
          var wbO = { i: 'me', we: 'us', you: 'you', they: 'them', she: 'her', he: 'him' }[t[i - 1]] || (/s$/.test(t[i - 1]) ? 'them' : 'him'), wbR = t.slice(i + 4), wbA = [];
          if (wbR[0] === 'and' && findVerb(wbR[1] || '') && /^(pp|past)$/.test(findVerb(wbR[1]).form) && !wbR[2]) { wbA = ['and', t[i], 'someone', 'to', findVerb(wbR[1]).lemma, wbO]; wbR = []; }
          t = t.slice(0, i + 1).concat(['someone', 'to', findVerb(t[i + 3]).lemma, wbO], wbR, wbA); eat('be');
        }
        // had me wash the car → made me wash the car
        if (/^(have|has|had)$/.test(t[i]) && i > 0 && OBJECT_PRONOUNS[t[i + 1]] && t[i + 1] !== 'her' && baseVerb(t[i + 2] || '') && !question) { t = t.slice(); t[i] = t[i] === 'had' ? 'made' : t[i] === 'has' ? 'makes' : 'make'; eat('had', 'have', 'has'); }
        // pretended to be sick → pretended that oneself is sick
        if (/^pretend(s|ed|ing)?$/.test(t[i]) && t[i + 1] === 'to' && t[i + 2] && (t[i + 2] === 'be' || baseVerb(t[i + 2]))) { t = t.slice(0, i + 1).concat(['that', 'xself', t[i + 2] === 'be' ? 'is' : conjEn(t[i + 2], 's')], t.slice(i + 3)); eat('to', 'be'); }
        // prefer tea to coffee → like tea more than coffee
        if (/^prefer(s|red)?$/.test(t[i]) && (n = npLen(t, i + 1)) && t[i + 1 + n] === 'to' && npLen(t, i + 2 + n)) { t = t.slice(0, i).concat([conjEn('like', { s: 's', red: 'past' }[t[i].slice(6)] || 'base')], t.slice(i + 1, i + 1 + n), ['more', 'than'], t.slice(i + 2 + n)); eat('prefer', 'prefers', 'preferred', 'to'); }
      }
      // One is never too old → a person
      if (t[0] === 'one' && (BE[t[1]] || MODALS[t[1]])) { t = ['a', 'person'].concat(t.slice(1)); eat('one'); }
      // Which is larger, A or B? → which A or B is larger
      i = t.indexOf('or');
      if (question && /^(which|who|what)$/.test(t[0]) && i > 3) {
        var cm = t.lastIndexOf(',', i);
        if (cm > 1 && npLen(t, cm + 1) && npLen(t, i + 1) === t.length - i - 1) {
          var opt = t.slice(cm + 1).filter(function (x) { return x !== 'the' && x !== 'a' && x !== 'an'; }).map(function (x) { return x === 'this' ? 'xnthis' : x === 'that' ? 'xnthat' : x; });
          eat(t[0], 'which', 'this', 'that');
          return ['what'].concat(opt, t.slice(1, cm).filter(function (x) { return x !== 'better' || !/^(like|prefer)$/.test(t[cm - 2]) || (eat('better'), false); }).filter(function (x) { return x !== 'one'; }));
        }
      }
      // Is your wife Japanese?・Is this Tom's bag?: 主語と、名前で始まる述語の切れ目（docs/proposals/061）
      if (question && BE[t[0]] && t.length > 3 - (/^th(?:is|at|ese|ose)$/.test(t[1]) ? 1 : 0) && (!/^xnm/.test(t[1]) || t[2] === 'xposs')) {
        var nb = t.findIndex(function (x, k) { return k > (t[2] === 'xposs' ? 3 : 1) && /^xnm/.test(x); });
        if (nb > 1 && t.slice(1, nb).every(function (x) { return !PREPS[x] && !AUX_START[x] && !BE[x] && x !== ',' && x !== 'and' && x !== 'or' && x !== 'not' && x !== 'named' && x !== 'called'; }) && (/^(this|that|these|those)$/.test(t[1]) ? nb === 2 && !(findAdj(t[t.length - 1]) && !findNoun(t[t.length - 1])) : nb > 2 && (/^(person|people|language)$/.test(t[nb + 1]) || t[nb - 1] === 'name' && nb === t.length - 1)) && !DETERMINERS[t[nb - 1]] || nb === 2 && /^(this|that|these|those)$/.test(t[1]) && !(findAdj(t[t.length - 1]) && !findNoun(t[t.length - 1]))) t = t.slice(0, nb).concat(['a'], t.slice(nb));
      }
      if (question && BE[t[0]] && t[t.length - 1] === 'asleep') { t = t.slice(0, -1).concat(['sleeping']); eat('asleep'); }
      // Has he come yet? → already
      if (question && AUX_START[t[0]] && t[t.length - 1] === 'yet') { eat('yet'); t = t.slice(0, -1).concat(['already']); }
      return t;
    }
    function rewriteEnPhrases(tokens, question, absorbed) {
      var t = tokens.slice(), i;
      function sub(at, len, put, eat) { t.splice.apply(t, [at, len].concat(put)); (eat || []).forEach(function (w) { absorbed.push(w); }); }
      // 決まった副詞句
      for (i = 0; i < t.length; i++) {
        for (var ap = 0; ap < EN_ADV_PHRASES.length; ap++) {
          var pw = EN_ADV_PHRASES[ap][0];
          if (pw[0] === t[i] && pw.every(function (x, k) { return t[i + k] === x; }) && !(EN_ADV_PHRASES[ap][2] && t[i + pw.length] && startsNP(t[i + pw.length]))) { sub(i, pw.length, EN_ADV_PHRASES[ap][1], pw); break; }
        }
      }
      t = rewriteEn33(rewriteEn34(t, question, absorbed), question, absorbed);
      // 付加疑問（…, isn't he?）は ka だけにする
      if (question) {
        var tl = t.length, tn = NOM_EN[t[tl - 1]] || t[tl - 1] === 'there' ? (t[tl - 2] === 'not' ? 3 : 2) : 0;
        if (tn && t[tl - tn - 1] === ',' && AUX_START[t[tl - tn]]) { absorbed.push('is', 'not', t[tl - 1], t[tl - tn]); t.splice(tl - tn - 1, tn + 1); if (AUX_START[t[0]]) return t; }
      }
      if (!question && /^(here)$/.test(t[0]) && BE[t[1]] && t[2]) { var hb = t[1]; var hc = new Cursor(t.slice(2)); if (parseNP(hc, { notes: [], inv: true }) && !NOM_EN[t[2]]) t = t.slice(2, 2 + hc.i).concat([hb, 'here'], t.slice(2 + hc.i)); }
      if (question && t[0] === 'where' && BE[t[1]] && t[t.length - 1] === 'from' && t.length > 3) { t = ['where', t[1] === 'was' || t[1] === 'were' ? 'did' : t[1] === 'is' ? 'does' : 'do'].concat(t.slice(2, -1), ['come', 'from']); absorbed.push(tokens[1]); }
      // To help him is good → helping him is good（docs/proposals/032）
      if (!question && t[0] === 'to' && baseVerb(t[1]) && t.indexOf(',') < 0 && t.slice(2).some(function (x) { return BE[x] || /^(makes?|made|takes?|took|requires?|gives?|gave)$/.test(x); })) t = [conjEn(findVerb(t[1]).lemma, 'ing')].concat(t.slice(2));
      // What is the weather like? → how is the weather
      if (question && t[0] === 'what' && BE[t[1]] && t.indexOf('like') > 2) { var lkI = t.indexOf('like'); if (t.length - 1 === lkI || PREPS[t[lkI + 1]] || findAdv(t[lkI + 1])) { t[0] = 'how'; t.splice(lkI, 1); absorbed.push('what', 'like'); } }
      for (i = 0; i < t.length; i++) {
        // three years older than me → older than me + 年数
        if (/^qty__.*_ila$/.test(t[i]) && /^(older|younger)$/.test(t[i + 1] || '')) { var yq = t.splice(i, 1)[0]; t.push(yq); break; }
        if ((/^[0-9]+$/.test(t[i]) || NUMWORDS[t[i]] !== undefined) && /^years?$/.test(t[i + 1] || '') && /^(older|younger)$/.test(t[i + 2] || '')) { var yn = numberFrom(new Cursor([t[i]])); t.splice(i, 2); t.push('qty__' + numberToLogi(yn).concat(['ila']).join('_')); absorbed.push('years', 'year'); break; }
        // much larger → ずっと（suti）
        if (byW.suti && /^(much|far|even)$/.test(t[i]) && (t[i + 1] === 'more' || findAdj(t[i + 1] || '') && findAdj(t[i + 1]).deg === 'comp') && BE[t[i - 1]]) { t[i] = 'xadv suti'; absorbed.push('much', 'far', 'even'); }
        else if (byW.suti && i > 0 && /^(much|far|even)$/.test(t[i]) && findAdj(t[i + 1] || '') && findAdj(t[i + 1]).deg === 'comp' && findVerb(t[i - 1])) { absorbed.push(t[i], 'lot'); t[i] = 'xadv suti'; }
      }
      // There used to be → there was … formerly
      if (t[0] === 'there' && t[1] === 'used' && t[2] === 'to' && t[3] === 'be') { t = ['there', 'was'].concat(t.slice(4), ['formerly']); absorbed.push('used', 'to', 'be'); }
      // Never have I seen → I have never seen
      if (!question && (t[0] === 'never' || t[0] === 'seldom' || t[0] === 'rarely') && AUX_START[t[1]] && NOM_EN[t[2]]) { t = [t[2], t[1], t[0]].concat(t.slice(3)); if (/^(do|does|did)$/.test(t[1]) && findVerb(t[3] || '')) t = [t[0], t[2], conjEn(findVerb(t[3]).lemma, t[1] === 'did' ? 'past' : t[1] === 'does' ? 's' : 'base')].concat(t.slice(4)); }
      // May your dream come true → hope S
      if (!question && t[0] === 'may' && t.length > 2 && !NOM_EN[t[1]] || !question && t[0] === 'may' && t[1] === 'you') { var myC = new Cursor(t.slice(1)), myN = parseNP(myC, { notes: [], inv: true }); if (myN && t[1 + myC.i] && (baseVerb(t[1 + myC.i]) || t[1 + myC.i] === 'be' || /^x[a-z]/.test(t[1 + myC.i]))) { t = ['i', 'hope'].concat(t.slice(1)); absorbed.push('may'); } }
      // anything but X → まったく X でない、nothing but X → X だけ
      for (i = 1; i < t.length; i++) if (BE[t[i - 1]] && /^(anything|nothing)$/.test(t[i]) && t[i + 1] === 'but' && t[i + 2]) { if (t[i] === 'anything') sub(i, 2, ['not', 'at', 'all'].slice(0, 1), ['anything', 'but']); else sub(i - 1, 3, ['only', t[i - 1]], ['nothing', 'but']); }
      // Whose book is this? → iliu pio kua pupa ka
      if (question && t[0] === 'whose' && BE[t[1]] && t[2]) { t = t.slice(2).concat([t[1], 'xwho']); absorbed.push('whose'); }
      if (question && t[0] === 'whose' && t[1] && byW.kua) {
        var whB = t.findIndex(function (x, k) { return k > 0 && AUX_START[x]; });
        if (whB < 0 && t.some(function (x, k) { return k > 1 && findVerb(x) && /^(past|s)$/.test(findVerb(x).form); })) { absorbed.push('whose'); t[0] = 'xwhose'; }
        // Whose book did you read? → 目的語（疑問の what N と同じ並び）
        if (whB > 0 && t[whB + 1] && ((AUX_START[t[whB]] || MODALS[t[whB]]) && !BE[t[whB]] && npLen(t, whB + 1) && t[whB + 1 + npLen(t, whB + 1)] && findVerb(t[whB + 1 + npLen(t, whB + 1)]) || BE[t[whB]] && /ing$/.test(t[t.length - 1]) && findVerb(t[t.length - 1]) && t.length > whB + 2)) { absorbed.push('whose'); t = ['xwhosewh'].concat(t.slice(1)); }
        else if (whB > 0) { absorbed.push('whose'); t[0] = 'xwhose'; if (BE[t[whB]] && t[whB + 1] && !(findAdj(t[whB + 1]) && !t[whB + 2])) t = t.slice(whB + 1).concat([t[whB]], t.slice(0, whB)); }
      }
      // Which of you → who among you
      if (question && t[0] === 'which' && t[1] === 'of' && OBJECT_PRONOUNS[t[2]] && t[3] && !AUX_START[t[3]]) sub(0, 3, ['who', 'among', t[2]], ['which', 'of']);
      // as a teacher（〜として）→ kasolu
      for (i = 0; i < t.length; i++) if (t[i] === 'as' && /^(an?|the|my|your|his|her|our|their)$/.test(t[i + 1] || '') && findNoun(t[i + 2] || '') && !clauseStartsAt(t, i + 1) && !/^(same|such|so|as|well|soon|long|far|much|many)$/.test(t[i - 1] || '') && !(findAdj(t[i - 1] || '') && t[i - 2] === 'as')) sub(i, 1, ['xlike'], ['as']);
      // the old・the rich → old people
      for (i = 0; i < t.length; i++) if (t[i] === 'the' && /^(old|rich|poor|young|sick|blind|dead|elderly|weak|strong|wise)$/.test(t[i + 1] || '') && findAdj(t[i + 1]) && (!t[i + 2] || /^(are|were|have|and|in|of|,)$/.test(t[i + 2]) || MODALS[t[i + 2]])) sub(i, 2, [t[i + 1], 'people'], []);
      // does nothing but V → only V
      for (i = 1; i < t.length; i++) if (/^(do|does|did)$/.test(t[i - 1]) && t[i] === 'nothing' && t[i + 1] === 'but' && findVerb(t[i + 2] || '')) { var nbv = findVerb(t[i + 2]); sub(i - 1, 4, ['only', conjEn(nbv.lemma, t[i - 1] === 'did' ? 'past' : t[i - 1] === 'does' ? 's' : 'base')], ['nothing', 'but', 'do', 'does', 'did']); }
      // Any child can … → every（肯定の any）
      if (!question && t[0] === 'any' && t[1] && findNoun(t[1]) && t.indexOf('not') < 0) sub(0, 1, ['every'], ['any']);
      if (!question && t[0] === 'all' && /^(is|was)$/.test(t[1] || '')) sub(0, 1, ['everything'], ['all']);
      // How about tea? → How is tea?
      if (question && /^(how|what)$/.test(t[0]) && t[1] === 'about' && t[2]) {
        var hv = findVerb(t[2]);
        if (hv && hv.form === 'ing') sub(0, 3, ['should', 'we', hv.lemma], ['how', 'what', 'about']);
        else sub(0, 2, ['how', 'is'], ['how', 'what', 'about']);
      }
      if (question && t[0] === 'which' && t[1]) { if (AUX_START[t[1]] || BE[t[1]] || findNoun(t[1])) sub(0, 1, ['what'], ['which']); }
      // It is important to study → studying is important
      if (!question && t[0] === 'it' && BE[t[1]] && t[2]) {
        var ad = t[2] === 'very' || t[2] === 'not' ? 3 : 2;
        if (t[ad] && findAdj(t[ad]) && !TO_ADJ_EN[t[ad]] && t[ad + 1] === 'to' && baseVerb(t[ad + 2]) && t.slice(ad + 3).every(function (x) { return !BE[x] && !AUX_START[x] && !SUB_EN[x] && x !== ',' && x !== 'and' && x !== 'but'; })) {
          t = [conjEn(t[ad + 2], 'ing')].concat(t.slice(ad + 3), t.slice(1, ad + 1)); absorbed.push('it');
        }
      }
      for (i = 0; i < t.length; i++) {
        var a = t[i], b = t[i + 1], c = t[i + 2], d = t[i + 3], pr = t[i - 1];
        // used to V（昔は〜した）
        if (a === 'used' && b === 'to' && (baseVerb(c) || c === 'be') && !BE[pr] && !/^(get|got|getting)$/.test(pr || '')) { sub(i, 3, ['formerly', c === 'be' ? 'was' : conjEn(findVerb(c).lemma, 'past')], ['used']); continue; }
        if (a === 'ought' && (b === 'to' || (b === 'not' && c === 'to'))) { sub(i, b === 'to' ? 2 : 3, b === 'to' ? ['should'] : ['should', 'not'], ['ought']); continue; }
        if (a === 'help' && t.slice(0, i).indexOf('not') >= 0 && b && findVerb(b) && findVerb(b).form === 'ing') { sub(i, 1, ['stop'], ['help']); continue; }
        if (a === 'because' && b === 'of') { sub(i, 2, ['xcause'], ['because']); continue; }
        if (a === 'others' && !(DETERMINERS[pr])) { sub(i, 1, ['other', 'people'], ['others']); continue; }
        // than I am・than he does → than I
        if (a === 'than' && b) { var tc = new Cursor(t.slice(i + 1)); if (parseNP(tc, { notes: [] }) && (BE[t[i + 1 + tc.i]] || /^(do|does|did|can)$/.test(t[i + 1 + tc.i] || '')) && (!t[i + 2 + tc.i] || /^qty__/.test(t[i + 2 + tc.i]) && !t[i + 3 + tc.i])) { absorbed.push(t.splice(i + 1 + tc.i, 1)[0]); } }
        // like a dog（すでに動詞があるとき）→ kasolu
        if (a === 'like' && i > 1 && b && startsNP(b) && !clauseStartsAt(t, i + 1) && (!NOM_EN[pr] || /^(?:tastes?|tasted|sounds?|sounded)$/.test(pr)) && !findAdv(pr) && !/^(to|not|would|will|can|do|does|did|should|may|might|must|and|or|also|,)$/.test(pr) && t.slice(0, i).some(function (x, k) { return k > 0 && (BE[x] || /^(?:tastes?|tasted)$/.test(x) || (findVerb(x) && !findNoun(x))); })) { sub(i, 1, ['xlike'], ['like']); continue; }
        // like tennis best → most like
        if ((a === 'best' || a === 'better') && (!b || PREPS[b]) && t.slice(0, i).some(function (x) { return /^(like|likes|liked|love|loves|loved)$/.test(x); })) { sub(i, 1, [a === 'best' ? 'most' : 'more'], [a]); continue; }
        // be to V → should V
        if (/^(am|is|are)$/.test(a) && (a !== 'is' || NOM_EN[pr] || own(NAME_BY_KEY, pr)) && b === 'to' && baseVerb(c) && i > 0 && !question) { sub(i, 2, ['should'], [a]); continue; }
        if (a === 'had' && b === 'better') { sub(i, 2, ['should'], ['had', 'better']); continue; }
        if (a === 'would' && (b === 'like' || b === 'love') && c === 'to') { sub(i, 2, ['want'], ['would', 'like', 'love']); continue; }
        // have to V → must V（had to → 過去）。don't have to は、あとの規則で「しなくてよい」に直す
        if ((a === 'have' || a === 'has' || a === 'had') && b === 'to' && c && pr !== 'not' && (baseVerb(c) || c === 'be' || c === 'do')) {
          sub(i, 3, ['must', a === 'had' ? (c === 'be' ? 'was' : conjEn(c === 'do' ? 'do' : findVerb(c).lemma, 'past')) : c], ['have', 'has', 'had']); continue;
        }
        // be able to V → can V
        if ((a === 'able' || a === 'unable') && b === 'to' && c) {
          if (question && BE[t[0]]) { sub(i, 2, [], ['able', 'unable']); sub(0, 1, ['can'], [t[0]]); continue; }
          var bi = BE[pr] ? i - 1 : BE[t[i - 2]] && pr === 'not' ? i - 2 : -1;
          if (bi >= 0) {
            var was = t[bi] === 'was' || t[bi] === 'were', cv = findVerb(c), neg = a === 'unable' || pr === 'not';
            sub(bi, i + 3 - bi, ['can'].concat(neg ? ['not'] : [], [was && cv && !(bi === 0) ? conjEn(cv.lemma, 'past') : c]), ['able', 'unable']);
            i = bi; continue;
          }
        }
        if ((a === 'each' && b === 'other') || (a === 'one' && b === 'another')) {
          var wi = pr === 'with' || pr === 'to' ? i - 1 : i;
          sub(wi, i + 2 - wi, ['mutually'], ['each', 'other', 'one', 'another', 'with']); i = wi; continue;
        }
        if (a === 'of' && b === 'course') { sub(i, 2, ['of course'], ['course']); continue; }
        if (a === 'at' && b === 'all' && !(c && startsNP(c) && !findAdv(c))) { sub(i, 2, ['entirely'], ['at', 'all']); continue; }
        // no longer・not … any more → もう（いまは）〜ない
        if (a === 'no' && b === 'longer') { sub(i, 2, ['now', 'not'], ['no', 'longer']); continue; }
        if ((a === 'any' && (b === 'more' || b === 'longer') && !(c && findNoun(c))) || a === 'anymore') { if (t.slice(0, i).indexOf('not') >= 0) { sub(i, a === 'any' ? 2 : 1, ['now'], ['any', 'more', 'longer', 'anymore']); continue; } }
        // any + 名詞: 疑問・否定では訳さない
        if (a === 'any' && b && t.slice(0, i).some(function (x) { return x === 'if' || x === 'without' || x === 'hardly'; }) && (findNoun(b) || findAdj(b))) { sub(i, 1, [], ['any']); i--; continue; }
        if (a === 'any' && b && !question && !t.slice(0, i).some(function (x) { return x === 'not' || x === 'never'; }) && findNoun(b)) { var anP = findNoun(b).plural ? conjSing(b) : null; sub(i, anP ? 2 : 1, anP ? ['every', anP] : ['every'], ['any']); continue; }
        // do so・say so・think so → do that
        if (a === 'so' && /^(do|does|did|doing|say|says|said|think|thinks|thought|hope|hoped|told|tell|believe)$/.test(pr || '') && (!b || PREPS[b] || b === ',' || b === 'and' || b === 'but' || b === 'too' || b === 'again') && !clauseStartsAt(t, i + 1)) { sub(i, 1, ['that'], ['so']); continue; }
        // all too soon・all over the world
        if (a === 'all' && (b === 'too' && c || (b === 'over' || b === 'around') && c && startsNP(c))) { sub(i, 1, [], ['all']); i--; continue; }
        // be supposed to V → should V
        if (BE[a] && (b === 'supposed' || b === 'not' && c === 'supposed') && t[i + (b === 'not' ? 3 : 2)] === 'to' && !question) { sub(i, b === 'not' ? 4 : 3, b === 'not' ? ['should', 'not'] : ['should'], ['supposed', a]); continue; }
        // go mad・go bad → get mad
        if (/^(go|goes|went|gone|going)$/.test(a) && /^(mad|crazy|bad|wrong|blind|deaf|sour|bankrupt|insane)$/.test(b || '') && (!c || PREPS[c] || c === ',' || c === 'when' || c === 'xcause' || c === 'because')) { sub(i, 1, [{ go: 'become', goes: 'becomes', went: 'became', gone: 'become', going: 'becoming' }[a]].concat(b === 'mad' ? ['crazy'] : []), [a]); if (b === 'mad') { t.splice(i + 2, 1); absorbed.push('mad'); } continue; }
        if (a === 'pretty' && byW.lateli && b && (findAdj(b) || findAdv(b)) && (!findNoun(b) || BE[pr]) && !DETERMINERS[pr]) { sub(i, 1, ['xadv lateli'], ['pretty']); continue; }
        if (a === 'else') absorbed.push('else');
        // right through・right in front → right は訳さない
        if (a === 'right' && b && PREPS[b] && c && startsNP(c) && pr && !DETERMINERS[pr] && !BE[pr]) { sub(i, 1, [], ['right']); i--; continue; }
        if (a === 'any' && b && (question || t.slice(0, i).some(function (x) { return x === 'not' || x === 'never'; })) && (findNoun(b) || findAdj(b))) { sub(i, 1, [], ['any']); i--; continue; }
        if (a === 'a' && b === 'certain' && c && findNoun(c)) { sub(i, 2, ['some'], ['certain']); continue; }
        if (a === 'such' && (b === 'a' || b === 'an')) { sub(i, 2, ['such'], []); continue; }
        if (a === 'a' && b === 'bit') { sub(i, 2, ['little'], ['bit']); continue; }
        // 時刻: at six → 6時
        if ((a === 'at' || a === 'until' || a === 'till' || (/^(by|before|after|around|about)$/.test(a) && !c)) && b !== undefined && (/^[0-9]+$/.test(b) || NUMWORDS[b] !== undefined) && !(c && (/^[0-9]+$/.test(c) || NUMWORDS[c] !== undefined || findNoun(c) || findAdj(c) || c === 'o' || c === 'percent')) && !(c === 'of')) {
          var hr = /^[0-9]+$/.test(b) ? parseInt(b, 10) : NUMWORDS[b];
          if (hr <= 24) { sub(i + 1, 1, [calToken(['ula'].concat(numberToLogi(hr)))], [b]); continue; }
        }
        if (NUMWORDS[a] !== undefined && b === 'o' && c === 'clock') { sub(i, 3, [calToken(['ula'].concat(numberToLogi(NUMWORDS[a])))], [a]); continue; }
        // home: 前置詞・限定詞がなければ「家へ」
        if (a === 'home' && findNoun('house')) {
          if (pr && (PREPS[pr] || DETERMINERS[pr] || POSSESSIVES[pr] || findAdj(pr) || pr === 'xposs')) sub(i, 1, ['house'], ['home']);
          else if (pr) { sub(i, 1, [BE[pr] || BE[t[i - 2]] || /^(stay|stays|stayed)$/.test(pr) ? 'at' : 'to', 'house'], ['home']); i++; }
          continue;
        }
        // lie: 場所や姿勢が続けば「横たわる」、そうでなければ「嘘をつく」。lay + 名詞は「置く」（卵なら「産む」）
        if (/^(lie|lies|lied|lying)$/.test(a) && !DETERMINERS[pr] && !POSSESSIVES[pr] && !(pr && findAdj(pr)) && enIndex.xjuo && findNoun('lies') && (a === 'lied' || !b || b === 'to' || b === 'about' || b === ',')) {
          sub(i, 1, [{ lie: 'xjuo', lies: 'xjuos', lied: 'xjuoed', lying: 'xjuoing' }[a], 'xlija'], [a]); i++; continue;
        }
        if (a === 'lay' && b && !PREPS[b] && !findAdv(b) && startsNP(b)) { sub(i, 1, [/^eggs?$/.test(b) || /^eggs?$/.test(c || '') ? 'xpoleno' : 'put'], ['lay']); continue; }
        if (a === 'stand' && b && !PREPS[b] && !findAdv(b) && startsNP(b) && t.slice(0, i).some(function (x) { return x === 'can' || x === 'could'; })) { sub(i, 1, ['endure'], ['stand']); continue; }
        // too young to go・old enough to drink の to は pote + 動名詞
        if (a === 'help' && b === 'but' && baseVerb(c) && t.slice(0, i).indexOf('not') >= 0) { sub(i + 1, 2, [conjEn(findVerb(c).lemma, 'ing')], ['but']); continue; }
        if (b === 'help' && /^(need|needs|needed|want|wants|wanted|get|got|ask|asks|asked|for|seek|seeks|seeking)$/.test(a) && (!c || (PREPS[c] && c !== 'to') || c === ',') && (a !== 'for' || i > 0)) { sub(i + 1, 1, ['assistance'], ['help']); }
        if (a === 'to' && b && baseVerb(b) && pr) {
          var from = t.slice(0, i), tooAt = from.lastIndexOf('too'), en = from.lastIndexOf('enough');
          if ((tooAt >= 0 && (tooAt === i - 2 || (tooAt === i - 3 && t[i - 1] !== 'much'))) || (en >= 0 && en === i - 1 && pr === 'enough')) { sub(i, 2, ['for', conjEn(findVerb(b).lemma, 'ing')], []); i++; continue; }
        }
        // 形容詞 + of
        if (a === 'of' && own(OF_ABOUT, pr || '') && b) { sub(i, 1, ['about'], ['of']); continue; }
        if (a === 'of' && pr === 'full') { sub(i, 1, ['with'], ['of']); continue; }
        if (BE[a] && b === 'fond' && c === 'of') { sub(i, 3, [a === 'was' || a === 'were' ? 'liked' : 'like'], [a, 'fond']); continue; }
        // I'm sure (that) S → 確かに S、I'm afraid (that) S → I think S、glad・sorry + to V・that S → 理由の節
        if (BE[a] && pr && b && c && !question) {
          var ck = c === 'that' ? i + 3 : i + 2, cl = clauseStartsAt(t, ck);
          if ((b === 'sure' || b === 'certain') && cl && pr === 'i') { sub(i - 1, ck - i + 1, ['certainly'], ['i', b]); i--; continue; }
          if (b === 'afraid' && cl) { sub(i, ck - i, [a === 'was' || a === 'were' ? 'thought' : 'think'], [b]); continue; }
          if (b === 'aware' && cl) { sub(i, ck - i, [a === 'was' || a === 'were' ? 'knew' : 'know'], [b]); continue; }
        }
        if (own(FEEL_BECAUSE, a) && findAdj(a) && b && !question) {
          var bk = t.slice(0, i).map(function (x) { return !!BE[x]; }).lastIndexOf(true);
          var sj = bk > 0 ? t.slice(0, bk) : null;
          for (var q = sj ? sj.length - 1 : -1; q >= 0; q--) if (SUB_EN[sj[q]] || /^(and|but|so|that|,)$/.test(sj[q])) { sj = sj.slice(q + 1); break; }
          if (sj && sj.length) {
            if (b === 'to' && baseVerb(c) && !/^(will|would|can|must|should|may)$/.test(t[bk - 1] || '')) { sub(i + 1, 1, ['because'].concat(sj), []); i += 1 + sj.length; continue; }
            if (b === 'that' && clauseStartsAt(t, i + 2)) { sub(i + 1, 1, ['because'], []); i++; continue; }
            if (b !== 'that' && (NOM_EN[b] || own(NAME_BY_KEY, b) || DETERMINERS[b] || POSSESSIVES[b]) && clauseStartsAt(t, i + 1)) { sub(i + 1, 0, ['because'], []); i++; continue; }
          }
        }
        // so tired that he slept → とても疲れていた、だから
        if (a === 'so' && b && (findAdj(b) || findAdv(b)) && c === 'that' && clauseStartsAt(t, i + 3)) { sub(i, 3, ['very', b, ',', 'so'], ['that']); i += 3; continue; }
        // It seems (that) he is sick → he seems sick
        if (a === 'it' && /^(seems|seemed)$/.test(b || '') && clauseStartsAt(t, c === 'that' ? i + 3 : i + 2)) {
          var s0 = c === 'that' ? i + 3 : i + 2, sc = new Cursor(t.slice(s0));
          if (parseNP(sc, { notes: [] }) && sc.i) {
            var v0 = t[s0 + sc.i], fv = v0 ? findVerb(v0) : null, su = t.slice(s0, s0 + sc.i);
            if (BE[v0] && isAdjEnd(t, s0 + sc.i + 1) && (/^(is|are|am)$/.test(v0) || b === 'seemed')) { sub(i, s0 + sc.i + 1 - i, su.concat([b]), ['it', 'that']); continue; }
            if (!BE[v0] && !AUX_START[v0] && fv && (fv.form === 's' || fv.form === 'base' || (fv.form === 'past' && b === 'seemed'))) { sub(i, s0 + sc.i + 1 - i, su.concat([b, 'to', fv.lemma]), ['it', 'that']); i += su.length; continue; }
          }
        }
        // 見える・聞こえる（look happy・sound good）→ seem + 形容詞、seem to be happy → seem happy
        var lv = findVerb(a) || (/^look(s|ed|ing)?$/.test(a) ? { lemma: 'look', form: /ed$/.test(a) ? 'past' : verbCandidates(a)[0].form } : null);
        if (!lv && /^(look|sound)(s|ed|ing)?$/.test(a)) lv = { lemma: a.replace(/(s|ed|ing)$/, ''), form: verbCandidates(a).slice(-1)[0].form };
        if (lv && i > 0 && !DETERMINERS[pr] && !POSSESSIVES[pr]) {
          var lk = own(LINK_VERB, lv.lemma) ? LINK_VERB[lv.lemma] : null;
          var tobe = b === 'to' && c === 'be' ? 2 : 0;
          var dg = /^(very|so|too|really|quite|more|most|little)$/.test(t[i + 1 + tobe] || '') ? 1 : 0;
          if (lk && isAdjEnd(t, i + 1 + tobe + dg)) {
            sub(i, 1 + tobe, [conjEn(lk, lv.form === 'pp' ? 'past' : lv.form)], [a]);
            continue;
          }
          if (own(SENSE_VERB, lv.lemma) && !tobe && isAdjEnd(t, i + 1 + dg)) {
            var sa = findAdj(t[i + 1 + dg]);
            if (!sa.deg && ADV_OF[sa.e.w]) { t[i + 1 + dg] = 'xadv ' + ADV_OF[sa.e.w]; absorbed.push(t[i + 1 + dg], b, c); }
          }
        }
        // 知覚: I heard him sing・I saw a dog running → 節（docs/proposals/031 の内容の節と同じ形）は translateEnTokens で読む
      }
      // not A but B（be のあと）
      var bt = t.indexOf('but'), nt = t.indexOf('not');
      if (bt > 0 && nt > 0 && nt < bt && BE[t[nt - 1]] && t[bt + 1] && !clauseStartsAt(t, bt + 1) && !question && t.slice(nt + 1, bt).indexOf('only') < 0 && !t.slice(bt + 1).some(function (x) { return BE[x] || AUX_START[x]; }) && nt - 1 <= 3) {
        t = t.slice(0, bt + 1).concat(t.slice(0, nt), t.slice(bt + 1));
      }
      // I have no money → I do not have money。There is no one → There is not anyone
      if (t.indexOf('not') < 0 && t.indexOf('never') < 0) {
        for (i = 1; i < t.length; i++) {
          var nv = { nobody: 'anyone', nothing: 'anything' }[t[i]], two = t[i] === 'no' && (t[i + 1] === 'one' || t[i + 1] === 'body');
          if (t[0] === 'there' && BE[t[1]] && i === 2 && (nv || two)) { t.splice(2, two ? 2 : 1, 'no', nv || 'anyone'); absorbed.push('one', 'body', 'nobody', 'nothing'); break; }
          if (t[0] === 'there' || !(nv || two || (t[i] === 'no' && t[i + 1] && (findNoun(t[i + 1]) || findAdj(t[i + 1]))))) continue;
          if (t[i] === 'nothing' && t[0] !== 'there') break;   // I ate nothing → ito noka（docs/proposals/025）
          var vk = i - 1;
          if (PREPS[t[vk]]) vk--;
          if (vk > 0 && findVerb(t[vk]) && !BE[t[vk]] && !DETERMINERS[t[vk - 1]] && !t.slice(0, vk).some(function (x) { return SUB_EN[x] || /^(and|but|or|that|so|,)$/.test(x); })) {
            t.splice(i, two ? 2 : 1, nv || (two ? 'anyone' : 'the'));
            t.splice(vk, 0, 'not'); absorbed.push('no', 'one', 'body', 'nobody', 'nothing');
          }
          break;
        }
      }
      return t;
    }

    // 訳に出てこない語を探す（英語）。意味が文法の形（時制・冠詞・語順）に吸収される語は除く
    var EN_ABSORBED = {};
    ('xminute past a an the do does did am is are was were be been being to of that it there have has had will shall would ll s o clock ' +
      'th st nd rd so as than let us thank you old years year percent one ones').split(' ').forEach(function (w) { EN_ABSORBED[w] = 1; });
    var EN_ALSO = {   // 規則で別の語に替わる語
      whose: ['kua', 'li'], less: ['no', 'lese'],
      not: ['no', 'nepi'], no: ['no'], never: ['nepi'], nobody: ['awa'], nothing: ['aja'], nowhere: ['pupaka'], anyone: ['somena'], anybody: ['somena', 'awa'], anything: ['sema'], somewhere: ['pupaka'], neither: ['pope'], nor: ['e'], either: ['o', 'olusi'], everywhere: ['pupaka'], anywhere: ['pupaka'],
      need: ['kani', 'masi'], may: ['kani', 'masi'], could: ['kani', 'mei'], can: ['kani'], should: ['sati'], must: ['masi'], might: ['mei'],
      twice: ['taima'], times: ['taima'], time: ['taima', 'ula', 'pusi', 'aki'], once: ['taima', 'aki'], ago: ['pipolu'], later: ['aputi'], 'for': ['pusi', 'sekopa', 'minuta', 'ula', 'teia', 'wika', 'monata', 'ila'], much: ['meni', 'mene', 'tui'], many: ['mene'], lot: ['mene', 'meni'], lots: ['mene', 'meni'], how: ['aua', 'wata'],
      better: ['poni'], more: ['moli', 'initi', 'aki'], most: ['mosi', 'elumi'], but: ['patu'], and: ['e', 'initi'], who: ['ta'], which: ['ta', 'wata'], kept: ['konupo'], keeps: ['konupo'], or: ['o'], also: ['olusi'], 'in': ['pote'], too: ['tui', 'olusi'],
      whether: ['ka'], 'if': ['ka', 'ipu'], about: ['suni'], half: ['alema'], hard: ['tipike'], when: ['wenute', 'wena'], since: ['pikosu'], hand: ['patu'], other: ['patu'], on: ['patu'],
      together: ['tuki'], any: ['alo'], all: ['epuli', 'epule'], every: ['epule'], keep: ['konupo'], come: ['pekomo'], came: ['pekomo'], just: ['onuli'], only: ['onuli'], been: ['iko'],
      order: ['pote'], like: ['laiko'], while: ['wailu'], whereas: ['patu'], this: ['iliu'], these: ['iliu'], those: ['teliu'], please: ['pilisu']
    };
    function missingEn(tokens, irs) {
      var seen = {};
      irs.forEach(function (ir) {
        generate(ir).concat(ir.conn ? [item(ir.conn)] : [], ir.sub ? [item(ir.sub)] : [], ir.answer ? [item(ir.answer)] : [], ir.question ? [item('ka')] : []).forEach(function (it) {
          seen[it.w] = 1;
          if (it.gerund) seen[it.gerund] = 1;
          if (it.unknown) seen['?' + it.unknown] = 1;
        });
      });
      return tokens.filter(function (t) {
        if (t === 'xmeans') t = 'means';
        if (t === 'xturn') t = 'turn';
        if (own(NAME_BY_KEY, t)) return !seen[NAME_BY_KEY[t].w];
        if (t === 'xposs' || own(EN_ABSORBED, t) || !/^[a-z]+$/.test(t) || seen['?' + t]) return false;
        if (t === 'by' && irs.some(function (x) { return x.passive || (x.notes && x.notes.passive); })) return false;
        if ((t === 'where' || t === 'whom' || t === 'which' || (t === 'what' && seen.sina)) && seen.ta) return false;
        if (t === 'going' && seen.putu) return false;
        if (own(EN_ALSO, t) && EN_ALSO[t].some(function (w) { return seen[w]; })) return false;
        if (NUMWORDS[t] !== undefined || ORDINALS[t] || MONTHS[t] || FRAC_DEN[t] || FRAC_DEN[t.replace(/s$/, '')]) return false;
        var direct = [PRONOUNS[t], POSSESSIVES[t], DEMONSTRATIVES[t], PREPS[t], WH[t], MODALS[t], SUB_EN[t], EN_INTERJ[t]];
        var adv = findAdv(t);
        if (adv) direct.push(adv.w);
        var nomN = findNoun(t);
        if (nomN && nomN.e.gerundV) direct.push(nomN.e.w, nomN.e.gerundV);
        verbCandidates(t).concat([{ lemma: t }, { lemma: IRREGULAR_NOUN[t] }, { lemma: IRREGULAR_ADJ[t] }, { lemma: t.replace(/ies$/, 'y') },
          { lemma: t.replace(/(e?r|e?st)$/, '') }, { lemma: t.replace(/(r|st)$/, '') }, { lemma: t.replace(/i(er|est)$/, 'y') }, { lemma: t.replace(/(.)\1(er|est)$/, '$1') }]).forEach(function (c) {
          if (CHANGE_EN[c.lemma]) direct.push(CHANGE_EN[c.lemma], 'meko');
          if (TELL_EN[c.lemma]) direct.push(TELL_EN[c.lemma]);
          if (c.lemma && own(enIndex, c.lemma)) enIndex[c.lemma].forEach(function (e) { direct.push(e.w, ADV_OF[e.w]); });
        });
        return !direct.some(function (w) { return w && seen[w]; });
      });
    }

    // 動詞のない短い返事（In the kitchen. / Tomorrow. / My brother. / Great!）は、仮の文に入れて訳し、その部分だけを取り出す（docs/proposals/043）
    var EN_SHORT = { what: ['wata'], who: ['kua'], whom: ['kua'], where: ['wela'], when: ['wena'], why: ['waia'], how: ['aua'], which: ['wata'], 'how much': ['aua', 'mene'], 'how many': ['aua', 'mene'],
      'what for': ['waia'], 'how come': ['waia'], 'why not': ['waia', 'no'], really: ['pio', 'tulue'], 'me too': ['mi', 'olusi'], 'me neither': ['mi', 'olusi', 'no'], 'not yet': ['jeti', 'no'], maybe: ['puloki'], perhaps: ['puloki'], sure: ['opupi'], 'here you are': ['pilisu'], look: ['sio'],
      'what else': ['wata', 'otese', 'sina'], 'who else': ['wata', 'otese', 'mana'], 'where to': ['tote', 'wela'], 'since when': ['pulomute', 'wena'], 'until when': ['utilu', 'wena'], 'with whom': ['witute', 'kua'], 'who with': ['witute', 'kua'], 'not bad': ['no', 'pio', 'male'], exactly: ['teliu', 'pio', 'kolete'], 'not really': ['no', 'leai'], 'not at all': ['apesi', 'no'], 'how far': ['pio', 'aua', 'jale'], 'how long': ['aua', 'lote', 'taima'], 'how often': ['aua', 'opi'], 'which one': ['wata', 'sina'], whose: ['kua', 'sina'], 'what time': ['wata', 'ula'], 'when and where': ['wena', 'e', 'wela'], 'how old': ['wata', 'ila'], 'how so': ['aua'], nobody: ['awa', 'no'], 'no one': ['awa', 'no'] };
    var inFragment = false;
    function carried(tr, frag, list) {
      for (var i = 0; i < list.length; i++) {
        inFragment = true;
        var res; try { res = tr(list[i][0].replace('{}', frag)); } finally { inFragment = false; }
        if (!res || !res.items.length || res.notes.some(function (n) { return /辞書にない|入れられ|未対応|解析|見つから/.test(n); })) continue;
        var drop = list[i][1].split(' '), its = res.items.slice();
        if (!drop.every(function (w) { var at = its.findIndex(function (x) { return x.w === w; }); if (at < 0 || at > 3) return false; its.splice(at, 1); return true; })) continue;
        if (its.length) return its;
      }
      return null;
    }
    function fragmentEn(body) {
      if (inFragment) return null;
      var yes = null, r = fragmentBody(body);
      if (r) r.answer = yes;
      return r;
      function fragmentBody(body) {
        // Tom has the most books → Tomu mosi oto pupa
        var mm = /^(.+) (has|have|had|got|reads?|ate|eats?|made|makes?|won|sold|bought) the most ([a-z]+)((?: (?:in|of|at) .+)?)$/i.exec(body);
        if (mm && findNoun(mm[3].toLowerCase()) && !findAdj(mm[3].toLowerCase())) {
          inFragment = true;
          var mr; try { mr = translateEn(mm[1] + ' ' + mm[2] + ' ' + mm[3].replace(/s$/, '') + mm[4] + (/^who$/i.test(mm[1]) ? '?' : '.')); } finally { inFragment = false; }
          var mv = findVerb(mm[2].toLowerCase()), mx = mr && mv ? mr.items.findIndex(function (x) { return x.w === mv.e.w; }) : -1;
          if (mx > 0 && !mr.notes.some(function (n) { return /辞書にない|入れられ|未対応|解析|見つから/.test(n); })) return { items: mr.items.slice(0, mx).concat([item('mosi')], mr.items.slice(mx)) };
        }
        // twice as many books as I do → oto to taima seme mene pupa tote mi（docs/proposals/046）
        var am = /^(.+?) (?:(twice|half|[a-z0-9]+ times) )?as (many|much) ([a-z ]+?) as ([^,]+?)(?: (?:do|does|did|have|has|had))?$/i.exec(body);
        if (am) {
          var amX = { i: 'me', he: 'him', she: 'her', we: 'us', they: 'them' }[am[5].toLowerCase()] || am[5];
          inFragment = true;
          var ar; try { ar = translateEn(am[1] + ' more ' + am[4] + ' than ' + amX + '.'); } finally { inFragment = false; }
          var a1 = ar ? ar.items.findIndex(function (x) { return x.w === 'moli'; }) : -1, a2 = ar ? ar.items.findIndex(function (x) { return x.w === 'tanute'; }) : -1;
          if (a1 > 0 && a2 > a1 && !ar.notes.some(function (n) { return /辞書にない|入れられ|未対応|解析|見つから/.test(n); })) {
            var tm = am[2] ? am[2].toLowerCase() : '', tn = tm === 'twice' ? 2 : tm === 'half' ? null : /^[0-9]/.test(tm) ? parseInt(tm, 10) : NUMWORDS[tm.split(' ')[0]];
            if (!tm || tn) return { items: ar.items.slice(0, a1).concat(tm ? words(numberToLogi(tn)).concat([item('taima')]) : [], [item('seme'), item('mene')], ar.items.slice(a1 + 1, a2), [item('tote')], ar.items.slice(a2 + 1)) };
          }
          return null;
        }
        var hm = /^how much ((?:more )?[a-z]+) (is|are|was|were) (.+)$/i.exec(body);
        if (hm) {
          inFragment = true;
          var hr; try { hr = translateEn(hm[3].replace(/ than .*$/i, '') + ' ' + hm[2] + ' ' + hm[1] + (/ than .*$/i.exec(hm[3]) || [''])[0] + '.'); } finally { inFragment = false; }
          var hx = hr && hr.items.findIndex(function (x) { return x.w === 'moli'; });
          if (hr && hx > 0 && !hr.notes.some(function (n) { return /辞書にない|入れられ|未対応|解析|見つから/.test(n); })) return { items: hr.items.slice(0, hx).concat([item('aua')], hr.items.slice(hx)) };
          return null;
        }
      var t = body.toLowerCase().replace(/[^a-z0-9' ,-]/g, ' ').replace(/\s+/g, ' ').trim(), head = [], polite = false, m;
      if ((m = /^(yes|no|yeah|yep|nope)\b,? ?(.*)$/.exec(t)) && m[2]) { yes = /^y/.test(m[1]) ? 'jesu' : 'no'; t = m[2]; }
      if ((m = /^(maybe|probably|perhaps|certainly|definitely),? (.+)$/.exec(t))) { var mv = findAdv(m[1]) ; if (mv || m[1] !== 'certainly') head.push(item(mv ? mv.w : 'puloki')); t = m[2]; }
      if ((m = /^(.*?),? ?please$/.exec(t))) { polite = true; t = m[1]; }
      if (polite) head.push(item('pilisu'));
      if (!t) return polite ? { items: head } : null;
      t = t.replace(/^(something|anything|nothing) ([a-z]+)$/, function (m, a, b) { return findAdj(b) && a !== 'anything' ? (a === 'nothing' ? 'nothing ' + b : a + ' ' + b) : m; });
      if ((m = /^(?:of course )?(i|you|he|she|it|we|they) (can|could|will|would|should|must|might|may)$/.exec(t))) {
        var svP = { i: 'mi', we: 'misu', you: 'tu', they: 'lisu' }[m[1]] || 'li', axP = { can: ['kani'], could: ['kani', 'pasu'], will: ['putu'], would: ['wutu'], should: ['sati'], must: ['masi'], might: ['mei'], may: ['kani'] }[m[2]];
        return { items: head.concat(/^of course/.test(t) ? [item('opupi')] : [], [item(svP)], axP.map(function (w) { return item(w); }), [item('topo')]) };
      }
      var tw = t.split(' ');
      if (tw.length > 6 || /,/.test(t) || /^(once|everything|i|we|he|she|they|you) ./.test(t) && !own(EN_SHORT, t) && !/ (not|n't)$|n't$/.test(t)) return null;
      if (tw.some(function (w, i) { return i > 0 && i < tw.length - 1 && /s$/.test(w) && !/ss$/.test(w) && findNoun(w) && !PREPS[tw[i + 1]] && !/^(and|or|ago|later|old|too|each|only|away|long|before|after|every|a)$/.test(tw[i + 1]); })) return null;
      // 動詞かもしれない語が入っていれば、短い返事とは見ない（The president desires peace.）
      if (tw.some(function (w, i) { var v = findVerb(w) || /s$/.test(w) && baseVerb(w.replace(/s$/, '')); return v && (i > 0 && /s$/.test(w) && i < tw.length - 1 || i === 0 && tw.length > 1 && !findAdj(w) && !PREPS[w] && !findAdv(w) && !own(EN_SHORT, t)); })) return null;
      if (own(EN_SHORT, t) && EN_SHORT[t].every(function (w) { return byW[w]; })) return { items: head.concat(EN_SHORT[t].map(function (w) { return item(w); })), exclaim: true };
      if ((m = /^(i|you|he|she|it|we|they) (do|does|did|am|is|are|was|were|can|could|will|would|should|have|has|had) ?(?:not|n't)$/.exec(t.replace(/n't\b/, ' not').replace(/\bca not/, 'can not').replace(/\bwo not/, 'will not')))) {
        var sv = { i: 'mi', we: 'misu', you: 'tu', they: 'lisu' }[m[1]] || 'li';
        var aux = { 'did': ['pasu', 'no', 'topo'], am: ['no', 'pio'], is: ['no', 'pio'], are: ['no', 'pio'], was: ['pasu', 'no', 'pio'], were: ['pasu', 'no', 'pio'], can: ['kani', 'no', 'topo'], could: ['kani', 'pasu', 'no', 'topo'], will: ['putu', 'no', 'topo'], would: ['wutu', 'no', 'topo'], should: ['sati', 'no', 'topo'], have: ['pinu', 'no', 'topo'], has: ['pinu', 'no', 'topo'], had: ['pinu', 'no', 'topo'] }[m[2]] || ['no', 'topo'];
        return { items: head.concat([item(sv)], aux.map(function (w) { return item(w); })) };
      }
      var its;
      var w0 = t.split(' ')[0];
      if (/^(to|into|from|by|through|across|toward|towards)$/.test(w0)) its = carried(translateEn, t, [['He goes {}.', 'li iko'], ['He sleeps {}.', 'li neo']]);
      else if (PREPS[w0] || /^(in|at|on|with|without|for|after|before|until|since|under|near|every|last|next|this|tomorrow|today|yesterday|tonight|now)$/.test(w0) || / (ago|later)$/.test(t) || findAdv(t) || /^(a little|very much|a lot)$/.test(t)) its = carried(translateEn, t, [['He sleeps {}.', 'li neo'], ['He sees {}.', 'li sio']]);
      if (!its && (findAdj(w0) || (t = t.replace(/^(so|really|pretty|quite) /, 'very '), /^(very|too|not)$/.test(t.split(' ')[0]))) && (!findNoun(t.split(' ').pop()) || t.split(' ').length <= 2 && findAdj(t.split(' ').pop()) && (/^very |^too |^not /.test(t) || !/ /.test(t) && !/^(orange|future|square|light|present)$/.test(t)))) { its = carried(translateEn, t, [['It is {}.', 'li']]); if (its) return { items: head.concat(its), exclaim: true }; }
      if (!its && /^(one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|twenty|\d+)$/.test(t)) its = carried(translateEn, t, [['He has {} dogs.', 'li oto tuka']]);
      if (!its) its = carried(translateEn, t, [['He sees {}.', 'li sio'], ['It is {}.', 'li']]);
      return its ? { items: head.concat(its) } : null;
      }
    }
    // 彼が来たのは本当だ → li pio tulue ta li pasu komo ta（動名詞では過去と否定が落ちるので、節のまま後ろに置く。docs/proposals/045）
    function factJa(piece) {
      if (inFragment) return null;
      // 車を使わせてくれてありがとう → mi tanako tu pote kosona mi tote …（docs/proposals/046）
      var tk = /^([^、。]*[わかがさたなばまら]せて)(?:くれて|くださって|いただいて)、?(?:本当に|どうも)?ありがとう(?:ございま(?:す|した))?[。！!]*$/.exec(piece.trim());
      if (tk) {
        inFragment = true;
        var tr; try { tr = translateJa(causBen(tk[1] + 'くれる') + '。'); } finally { inFragment = false; }
        var tkA = tr ? tr.items.findIndex(function (x) { return x.w === 'koso'; }) : -1;
        if (tkA >= 0 && tkA < 2 && !tr.notes.length) return { items: words('mi tanako tu pote'.split(' ')).concat(tr.items.slice(0, tkA), [item('kosona', { gerund: 'koso' })], tr.items.slice(tkA + 1)) };
      }
      // 私と同じくらい（私ほど）本を持っている → seme mene pupa tote mi（docs/proposals/046）
      var em = /^([^、。はが]+)は([^、。はが]+?)(と同じ(?:くらい|ぐらい)|ほど)(?:多くの|たくさんの?)?([^、。をはが]+)を([一-鿿][^、。をはがに]{1,9}[るたんいうくすつぬぶむぐ])([。！!]*)$/.exec(piece.trim());
      if (em) {
        inFragment = true;
        var er; try { er = translateJa(em[1] + 'は' + em[2] + 'より多くの' + em[4] + 'を' + em[5] + '。'); } finally { inFragment = false; }
        var e1 = er ? er.items.findIndex(function (x) { return x.w === 'moli'; }) : -1, e2 = er ? er.items.findIndex(function (x) { return x.w === 'tanute'; }) : -1;
        if (e1 > 0 && e2 > e1 && !er.notes.some(function (n) { return /辞書にない|入れられ|未対応|解析|見つから/.test(n); })) return { items: er.items.slice(0, e1).concat([item('seme'), item('mene')], er.items.slice(e1 + 1, e2), [item('tote')], er.items.slice(e2 + 1)) };
      }
      // 彼は「早く来て手伝ってほしい」と言った: かぎの中（ほしい・なさい・ください で終わる中身も）の て は、中で並べる（docs/proposals/045）
      piece = piece.replace(/^([^「」。]{2,40})と(彼女|彼|私|母|父|先生|トム)は(言った|言いました|答えた|叫んだ)(?=[。！!]*$)/, '$2は「$1」と$3');
      var qm = /^([^、。「」]{1,10})は、?「([^「」]*[てで][^「」]+?)。?」と(言った|言いました|言っている|言う|答えた|叫んだ)([。！!]*)$/.exec(piece.trim()) || /^([^、。「」]{1,10})は、?([^「」。]*[てで][^「」。]*(?:てほしい|なさい|てください))と(言った|言いました|言っている|言う)([。！!]*)$/.exec(piece.trim());
      // 子供たちが遊んで笑っているのを見た → sio + 節（docs/proposals/045）
      var sm = /^((?:[^、。はが]+は、?)?)([^、。は]+が[^。は]*[てで][^。は]*(?:[るうくすつぬぶむぐ]))のを(見た|見ました|聞いた|聞きました)([。！!]*)$/.exec(piece.trim());
      if (sm) qm = [0, sm[1].replace(/は、?$/, ''), sm[2], sm[3]];
      if (qm) {
        inFragment = true;
        var qa, qb; try { qa = translateJa((qm[1] ? qm[1] + 'は' : '') + qm[3] + '。'); qb = translateJa(qm[2] + '。'); } finally { inFragment = false; }
        var qBad = function (x) { return !x || !x.items.length || x.notes.some(function (n) { return /辞書にない|入れられ|未対応|解析|見つから/.test(n); }); };
        if (!qBad(qa) && !qBad(qb)) return { items: qa.items.concat(qb.items) };
      }
      // お電話ありがとうございました・ご結婚おめでとうございます → mi tanako tu pote tela. / mi selepo tu pote malona.（docs/proposals/055）
      var th55 = /^(?:(いつも|本当に|どうも)、?){1,2}ありがとう(?:ございま(?:す|した))?[。！!]*$/.exec(piece.trim());
      if (th55) return { items: words(({ 'いつも': 'mi aloi tanako tu', '本当に': 'mi leai tanako tu', 'どうも': 'mi tanako tu' })[th55[1]].split(' ')) };
      var tk55 = /^(?:お|ご)?([^、。はがに]*[^、。はがをにてで])を?、?(?:本当に|どうも)?(ありがとう|おめでとう)(?:ございま(?:す|した))?[。！!]*$/.exec(piece.trim());
      if (tk55 && !/^(?:誕生日|お?誕生日|新年|どうも|本当に|明けまして|あけまして|いつも)$/.test(tk55[1])) { var g55 = carried(translateJa, tk55[1], [['彼は{}を見る。', 'li sio']]); if (g55 && !isAnimate(g55)) return { items: words((tk55[2] === 'ありがとう' ? 'mi tanako tu pote' : 'mi selepo tu pote').split(' ')).concat(g55), question: false }; }
      // 彼は嘘をついたのではない → li no pio tulue ta li pasu juo lija ta（docs/proposals/063）
      var nd = byW.tulue && /^([^。！!？?]{2,40}(?:[いるたう]))(?:の|ん)(?:では|じゃ)(?:ない|なかった|ありません|ありませんでした)(?:よ|ね|んだ|んです)?([。！!]*)$/.exec(piece.trim()), nd2 = byW.tulue && /^([^、。]+が(?:ない|なかった))(?:の|ん)(?:では|じゃ)なく(?:て)?、?([^、。]+が(?:ない|なかった|ありません))(?:んだ|のだ|んです|のです)?([。！!]*)$/.exec(piece.trim());
      if (nd || nd2) {
        inFragment = true;
        var ndA, ndB; try { ndA = translateJa((nd || nd2)[1] + '。'); ndB = nd2 ? translateJa(nd2[2] + '。') : null; } finally { inFragment = false; }
        if (ndA && ndA.items.length && !ndA.notes.some(function (n) { return /入れられ|解析|見つから/.test(n); }) && (!nd2 || ndB && ndB.items.length)) return { items: words('li no pio tulue ta'.split(' ')).concat(ndA.items, [item('ta')], nd2 ? [item('patu')].concat(ndB.items) : []) };
      }
      if (/^(?:親切に|優しく)して(?:くれて|くださって|いただいて)、?(?:本当に|どうも)?ありがとう(?:ございま(?:す|した))?[。！!]*$/.test(piece.trim())) return { items: words('mi tanako tu pote piona kaie'.split(' ')) };
      var m = /^([^。！!？?]{2,40}(?:[ただ]|ない)|[^。！!？?]{1,30}が[^。、]{1,20}(?:である|な|い))(?:という)?(?:の|こと)は((?:とても|本当に|少し|実に)?(?:本当|残念|確か|明らか|不思議|奇妙|事実|嘘|幸運|当然|意外|変))((?:だ|です|だった|でした|ではない|じゃない|ではありません)?)(か)?([。！!？?]*)$/.exec(piece.trim());
      // 彼が来るのは本当だ・結婚しているのは本当？（docs/proposals/063）
      m = m || /^([^。！!？?]{0,30}が[^。、]{1,20}?[るうくすつぬぶむぐ]|[^、。はがを]{2,10}ている)(?:という)?(?:の|こと)は((?:とても|本当に|確かに)?(?:本当|事実|嘘))((?:だ|です|だった|でした|ではない|じゃない|ではありません)?)(か)?([。！!？?]*)$/.exec(piece.trim());
      if (!m) return null;
      // 彼が言ったことは本当だ: 目的語のない他動詞は「言った内容」と読む
      if (/(言った|話した|書いた|聞いた|見た|読んだ|した|やった|思った|考えた|教えた|決めた|知った|学んだ|信じた|言わない|話さない|書かない|言う|話す|書く|思う|考える|教える|(?:言っ|話し|書い|聞い|見|読ん|し|やっ|思っ|考え|知っ|信じ)て(?:い)?る)$/.test(m[1]) && !/[をと]/.test(m[1]) && !/(遅刻|離婚|到着|出発|帰国|入院|退院|結婚|卒業|成功|失敗|合格|引退)(?:した|している|してる|する)$/.test(m[1])) return null;
      inFragment = true;
      var a, b; try { a = translateJa('それは' + m[2] + (m[3] || 'だ')); b = translateJa(m[1].replace(/(?:である|な)$/, 'だ') + '。'); } finally { inFragment = false; }
      var bad = function (x) { return !x || !x.items.length || x.notes.some(function (n) { return /辞書にない|入れられ|未対応|解析|見つから/.test(n); }); };
      if (bad(a) || bad(b)) return null;
      return { items: a.items.concat([item('ta')], b.items, [item('ta')]), question: !!m[4] || /[？?]/.test(m[5]) };
    }
    // 助詞で終わる短い返事（台所で。／七時に。／私も。）
    function fragmentJa(piece) {
      if (inFragment) return null;
      var lead = /^(はい|うん|ええ|いいえ|ううん|いや)、?(.+)$/.exec(piece.trim());
      if (lead) {
        var gk = lead[2].replace(/[。！!、，,\s]/g, '');
        var g = JA_GREETING[gk] ? { items: JA_GREETING[gk].map(function (w) { return item(w); }) } : fragmentJa(lead[2]);
        if (g) g.answer = /^(はい|うん|ええ)$/.test(lead[1]) ? 'jesu' : 'no';
        return g;
      }
      var mb = /^(たぶん|多分|きっと|もちろん)、?((?:約|だいたい)?[0-9０-９一二三四五六七八九十]+[^、。]*|[^、。]{1,8}(?:に|で|へ|から|まで|と|も)|今日|明日|昨日|来週|来月|来年|あさって|日曜日|[月火水木金土]曜日|彼|彼女|彼ら|私)([。！!？?]*)$/.exec(piece.trim());
      if (mb) {
        var fb = fragmentJa(mb[2] + mb[3]);
        if (!fb && !/[たるいうくすだ]$/.test(mb[2])) { var fr = carried(translateJa, mb[2], [['彼は{}を見る。', 'li sio']]); fb = fr && { items: fr, question: /[？?]/.test(mb[3]) }; }
        if (fb) { fb.items = [item({ 'きっと': 'seluti', 'もちろん': 'opupi' }[mb[1]] || 'puloki')].concat(fb.items); return fb; }
        return null;
      }
      var m = /^([^。！!？?、]{1,14}?)((?:の(?:上|中|下|そば|近く|前|後ろ|隣|横))?(?:に|で|から)|へ|まで|と|も)([。！!？?]*)$/.exec(piece.trim().replace(/(から|まで|へ)(?:です|だ)(?:よ|ね)?(?=[。！!？?]*$)/, '$1'));
      if (!m) return null;
      var ts = tokenizeJa(m[1]);
      if (!ts.length || ts.some(function (t) { return !/^(N|PRON|NUM|NUMC|CAL|WH|ADJ|P|DET|DEM|UNK)$/.test(t.k) || t.p === 'は' || t.p === 'が' || t.p === 'を' || t.k === 'UNK'; }) || !/^(N|PRON|NUMC|NUM|CAL|WH)$/.test(ts[ts.length - 1].k) || /^(何|誰|何か|誰か|いつ|どこ|どれ|今|前|後|本当|絶対|一緒|急|すぐ|特)(?:[でにも])$/.test(m[1] + m[2]) && !/^(どこで|どこに|誰に)$/.test(m[1] + m[2])) return null;
      var timed = ts.some(function (t) { return t.k === 'CAL' || t.e && timeNounKind([item(t.e.w)]); }) || /いつ/.test(m[1]);
      var its = m[2] === 'も' ? carried(translateJa, m[1], [['彼は{}を見る。', 'li sio']]) : carried(translateJa, m[1] + m[2], timed || /^の/.test(m[2]) ? [['彼は{}寝る。', 'li neo'], ['彼は{}行く。', 'li iko']] : [['彼は{}行く。', 'li iko'], ['彼は{}寝る。', 'li neo']]);
      if (!its) return null;
      return { items: m[2] === 'も' ? its.concat([item('olusi')]) : its, question: /[？?]/.test(m[3]) };
    }

    // 英語の文の、形のきまった言い方（docs/proposals/047）。文字のまま、辞書と文型にある言い方へ書きかえる
    function gerOf(w) { if (w === 'be') return 'being'; var v = findVerb(w); return v ? conjEn(v.lemma, 'ing') : null; }
    function pastOf(w) { var v = findVerb(w); return v ? conjEn(v.lemma, 'past') : null; }
    function baseOf(w) { var v = findVerb(w); return v ? v.lemma : null; }
    var HOUR_PM = function (h) { return +h === 12 || +h < 6 ? 'in the afternoon' : +h < 9 ? 'in the evening' : 'at night'; };
    // 訳の正しさの点検 第1回で見つかった、意味の変わる誤り（docs/proposals/048）
    var CALL_NOT48 = /^(tomorrow|later|back|again|up|now|today|tonight|soon|anytime|when|if|at|on|in|for|to|before|after|as|collect|first|from|about|and|or|every|this|next|last|right|early|there|here|home|a (?:taxi|cab|doctor|ambulance|meeting|plumber|few|lot)|an ambulance|the (?:police|doctor)|yesterday|monday|tuesday|wednesday|thursday|friday|saturday|sunday|once|twice|so|because|by|out|over|sometime|please|immediately|over there)\b/i;
    // 訳を読んで見つけた、注意の出ない誤り（docs/proposals/060）
    var DET60 = '(?:the|a|an|my|your|his|her|our|their|its|this|that|these|those|some|any|every|all|no|two|three|four|five|\\d+)';
    function ppOf60(w) { var v = findVerb(w.toLowerCase()); return !!v && (v.form === 'pp' || v.form === 'past') && !/^(be|have)$/.test(v.lemma) || /^(gone|been|done|had)$/i.test(w); }
    function ingOf60(l) { var c = [l + 'ing', l.replace(/e$/, '') + 'ing', l + l.slice(-1) + 'ing', l.replace(/ie$/, 'y') + 'ing']; for (var i = 0; i < c.length; i++) { var f = findVerb(c[i]); if (f && f.lemma === l) return c[i]; } return l + 'ing'; }
    // 分詞で始まる文（Seeing me, he ran away.）は、命令ではない。主語を補って When / While / Because / After の節にする（docs/proposals/062）
    var PART_SKIP62 = /^(?:generally|judging|speaking|talking|considering|according|including|during|regarding|concerning|assuming|depending|following|supposing|providing|barring|owing|excluding|morning|evening|nothing|something|anything|everything|thing|darling|sterling|wedding|building|meeting|spring|king|ring|string|wing|ceiling|sibling|pudding|missing|willing)$/i;
    function partClause62(m, not, ing, rest, subj, main) {
      if (PART_SKIP62.test(ing)) return m;
      var low = ing.toLowerCase(), f = low === 'being' ? { lemma: 'be', form: 'ing' } : low === 'having' ? { lemma: 'have', form: 'ing' } : findVerb(low);
      if (!f || !f.lemma || !/ing$/.test(low) || f.lemma === low) return m;
      var mw = main.split(/\s+/), past = false, seen = false;
      for (var i = 0; i < Math.min(mw.length, 4) && !seen; i++) {
        var w = mw[i].toLowerCase().replace(/[^a-z']/g, '');
        if (/^(?:was|were|did|had|could|didn't|wasn't|weren't|couldn't|hadn't)$/.test(w)) { past = seen = true; break; }
        if (/^(?:is|are|am|will|can|may|must|should|do|does|has|have|won't|can't|don't|doesn't)$/.test(w)) { seen = true; break; }
        var v = findVerb(w); if (v && v.form) { seen = true; past = v.form === 'past' || v.form === 'pp' || /ed$/.test(w); }
      }
      if (!seen) return m;
      var S = /^(?:I|you|he|she|it|we|they)$/i.test(subj) ? subj : subj, pl = /^(?:you|we|they)$/i.test(subj), I = /^I$/.test(subj), hv = past ? 'had' : pl || I ? 'have' : 'has', be = past ? (pl ? 'were' : 'was') : I ? 'am' : pl ? 'are' : 'is';
      var main2 = subj + ' ' + main;
      if (low === 'having') { var h = /^ (?:(never|just|already) )?([a-z]+)\b/i.exec(rest), pv = h && findVerb(h[2].toLowerCase()); if (pv && (pv.form === 'pp' || pv.form === 'past' || /^(?:read|put|cut|set|shut|hit|let|hurt|cost|come|become|run)$/i.test(h[2]) || /ed$/.test(h[2]))) return (not || /never/.test(h[0]) ? 'Because ' : 'After ') + S + (not ? ' ' + hv + ' not' : ' ' + hv) + rest + ', ' + main2; return 'Because ' + S + (not ? (past ? ' did not have' : pl || I ? ' do not have' : ' does not have') : ' ' + hv) + rest + ', ' + main2; }
      if (low === 'being') rest = rest.replace(/^ well$/, ' healthy');
      if (low === 'being') return 'Because ' + S + ' ' + be + (not ? ' not' : '') + rest + ', ' + main2;
      if (not) return 'Because ' + S + (past ? ' did not ' : pl || I ? ' do not ' : ' does not ') + f.lemma + rest + ', ' + main2;
      if (/^(?:know|think|want|believe|need|feel|like|wish|hope|live|fear|expect|lack|realize)$/.test(f.lemma)) return 'Because ' + S + ' ' + (past ? pastOf(low) || f.lemma : pl || I ? f.lemma : conjEn(f.lemma, '3s') || f.lemma + 's') + rest + ', ' + main2;
      if (/^(?:walk|listen|drive|read|wait|sit|play|work|run|watch|look|travel|stand|eat|cook|talk|swim|study|sleep|lie|climb|ride|wander|stay|search)$/.test(f.lemma)) return 'While ' + S + ' ' + be + ' ' + low + rest + ', ' + main2;
      return 'When ' + S + ' ' + (past ? pastOf(low) || f.lemma : pl || I ? f.lemma : conjEn(f.lemma, '3s') || f.lemma + 's') + rest + ', ' + main2;
    }
    // put は過去と現在が同じ形: 前に he・she・人名があれば過去とみる（docs/proposals/063）
    function PUT_PAST63(all, at) { var b = all.slice(0, at).trim(); return b !== '' && !/\b(?:to|will|'ll|can|could|would|should|must|may|might|please|and|not|don't|didn't|doesn't|let's|let|I|you|we|they)$/i.test(b); }
    var EN_TEXT60 = [
      [/^(Not )?([A-Z]?[a-z]+ing)\b([^,;:!?]*), ((?:I|you|he|she|it|we|they|[A-Z][a-z]+|(?:the|a|an|my|your|his|her|our|their) (?:[a-z]+ )?[a-z]+)) ((?:[a-z']+)(?:\b[^,;:?!]*)(?:,[^?!]*)?[.]?)$/, partClause62],
      [/\b(am|is|are|was|were|be|been|got) elected\b/g, '$1 chosen'], 
      // 読んで見つけた形（docs/proposals/062）
      [/^(?:Now that I|Come to) think of it, /i, 'Actually, '], [/\b(come|comes|coming|came|be|go|going) right back\b/gi, '$1 back soon'], [/\b(is|are|was|were|am) after (me|you|him|her|us|them)(?=[.!?]|$)/g, function (m, a, b) { return a + ' chasing ' + b; }],
      [/\bstep(s|ped|ping)? off (?=(?:the|a) (?:train|bus|plane|boat|ship)\b)/gi, function (m, a) { return ({ s: 'gets', ped: 'got', ping: 'getting' })[a] ? ({ s: 'gets', ped: 'got', ping: 'getting' })[a] + ' off ' : 'get off '; }],
      [/^([A-Z][a-z]*|(?:The|My|His|Her|Our|Their) \w+) (was|were|is|are|am) too (surprised|shocked|excited|happy|sad|angry|scared|afraid|embarrassed|ashamed|proud|upset|frightened|astonished|amazed|glad|nervous|disappointed) to (\w+)\b([^,?!]*)$/, function (m, a, b, c, d, e) { var f = findVerb(d); if (!f || f.lemma !== d) return m; var s = /^(?:He|She|We|They|You|It)$/.test(a) ? a.toLowerCase() : /^(?:The|My|His|Her|Our|Their) /.test(a) ? a.charAt(0).toLowerCase() + a.slice(1) : a; return a + ' ' + b + ' so ' + c + ' that ' + s + (/^w/.test(b) ? ' could not ' : ' cannot ') + d + e; }],
      [/\b(go|goes|going|went|gone|travel|travels|traveled|travelled|traveling|travelling|move|moved|moving) abroad\b/gi, '$1 to a foreign country'], [/\bbeen abroad\b/gi, 'been to a foreign country'], [/\b(study|studies|studied|studying|live|lives|lived|living|work|works|worked|working|be|is|are|was|were) abroad\b/gi, '$1 in a foreign country'],
[/\b[Rr]ainy season\b/g, 'monsoon'], [/^((?:I|He|She|We|They|[A-Z]\w+) (?:\w+ed|sat|went|came|stood|lay|got|took|made|bought|stayed|left|ate|drank)\b[^.?!]*? and )read(?= )/, '$1did read'], [/^((?:I|He|She|We|They|[A-Z]\w+) (?!helped|asked|wanted|tried|seemed|used|needed)(?:\w+ed|sat|went|came|stood|got|took|bought|wrote|cut|folded)\b(?![^.?!]* to )[^.?!]*? and )(put|cut|shut|hit|set)(?= )/, '$1did $2'], [/^Just (?=(\w+)(?: (?:the|a|an|it|me|him|her|them|us|this|that|my|your|to|with|at|for|here|there|down|up|in|out|home|now|quietly|once|and)\b|[.!]?$))/, function (m, a, at, all) { var f = findVerb(a); return f && f.lemma === a && /[.!]?$/.test(all) && !/,/.test(all) ? '' : m; }],
      [/\bbreath(?:ed|es|e) (?:his|her|their|my) last\b/gi, function (m) { return /ed/i.test(m) ? 'died' : /es/i.test(m) ? 'dies' : 'die'; }], [/\b(wind|storm|noise|sound|rain|applause|music|voices?) (?:died|dies) (?:away|down|out)\b/gi, '$1 stopped'],
      [/\b(get|gets|got|getting) a (?:big |real )?kick (?:from|out of)\b/gi, function (m, a) { return ({ get: 'enjoy', gets: 'enjoys', got: 'enjoyed', getting: 'enjoying' })[a.toLowerCase()]; }],
      [/\b(tell|tells|told|telling) (me|us|him|her|them|you) more\b(?! than)/gi, function (m, a, b) { return ({ tell: 'say', tells: 'says', told: 'said', telling: 'saying' })[a.toLowerCase()] + ' more to ' + b; }], [/^(L|l)et me know(?=[.!]?$)/, 'Tell me'], [/, (?:please )?let me know(?=[.!]?$)/, ', tell me'],
      [/\b(no|many|some|few|several|most|two|three|five|ten) (Japanese|Chinese)(?= (?:in|at|on|who|are|were|have|had|can|do|don't|live|lived|like|eat|speak|think|came|come|work|love)\b|[.?!]|$)/gi, '$1 $2 people'],
      // I want to live here: ここ は「住む」の場所。「ここで望む」にしない
      [/\b(want|wants|wanted|wanting|like|decide|decides|decided|hope|hopes|hoped|plan|plans|planned|intend|intends|intended|need|needs|needed|promise|promised|refuse|refused|expect|expected|love|hate|allowed|afraid|happy|glad|ready|agree|agreed|choose|chose)( (?:me|you|him|her|us|them|[A-Z][a-z]+))? to ([a-z]+)( [^,.?!;]*?)? (here|there)(?=[.?!]|$)/gi, function (m, a, o, v, r, h, at, all) { if (/^It(?: is|'s| was) $/i.test(all.slice(0, at)) || /\b(?:to|and|that|if|who|is|are|be|what|what's|how|why|where|when|which)\b/i.test(r || '') || v === 'be') return m; return a + (o || '') + ' to ' + v + (r || '') + (/^(?:go|come|get|move|return|travel|walk|run|drive|fly|bring|take|send|ride)$/.test(v) ? ' xto' : ' xin') + h.toLowerCase(); }],
      [/\bthe day before yesterday\b/gi, 'two days ago'], [/\bthe day after tomorrow\b/gi, 'after two days'], [/\b(leave|leaves|left|leaving) home\b/gi, '$1 the house'], [/\bhit(?:ting|s)? the road\b/gi, 'leave'], [/\bmake a (right|left)(?:-hand)? turn\b/gi, 'turn $1'],
      [/\b(get|gets|got|getting) (me|him|her|them|us|you|it|[A-Z][a-z]+|(?:my|your|his|her|our|their|the) (?:[a-z]+))( not)? to ([a-z]+)\b/g, function (m, a, o, n, v) { var f = findVerb(v); return f && f.lemma === v && !n && !/^(?:go|school|work|bed|church|town|sleep)$/.test(v) ? ({ get: 'make', gets: 'makes', got: 'made', getting: 'making' })[a] + ' ' + o + ' ' + v : m; }],
      [/\b(?:ball-?point|fountain) pen(s?)\b/gi, 'pen$1'],
      // v0.68（docs/proposals/063）
      [/\b([Ww]here|[Ww]hat|[Ww]hen|[Hh]ow|[Ww]hich \w+|[Ww]hat time) shall (I|we)\b/g, '$1 should $2'], [/^Just (?=(?:look|listen|try|wait|sit|do|be|go|come|take|give|tell|ask|think|read|write|call|leave|let|stay|imagine|follow) )/, function () { return ''; }], [/^(look|listen|try|wait|sit|do|be|go|come|take|give|tell|ask|think|read|write|call|leave|let|stay|imagine|follow)\b/, function (m) { return m.charAt(0).toUpperCase() + m.slice(1); }],
      [/\b([Tt]he|[Aa]|[Tt]his|[Tt]hat|[Tt]wo|[Tt]hree|[Ee]mpty|[Mm]y|[Yy]our) can(s?)(?= (?:is|was|are|were|of|opener|on|in|and|has|had)\b|[.?!]|$)/g, '$1 tin$2'], [/\b(open|opened|buy|bought|kicked|empty|throw away|threw away) (a|an|the|this|that) can\b/g, '$1 $2 tin'],
      [/\b(am|is|are|was|were) inside(?=[.!?]|$)/g, '$1 in the house'], [/\b([Ii]s|[Ww]as|[Aa]re|[Ww]ere) (it|this|he|she|they|you) that (?=(?:hard|difficult|easy|good|bad|big|small|important|old|young|expensive|cheap|far|busy|tired|hungry|cold|hot|late|early|simple|serious|stupid|sick|rich|poor|tall)\b)/g, '$1 $2 so '],
      [/\b(calls?|called|calling) (him|her|me|them|us|you|\w+) (?:bad )?names\b/g, function (m, v, o) { return ({ call: 'insult', calls: 'insults', called: 'insulted', calling: 'insulting' })[v] + ' ' + o; }],
      [/\b(books?|reports?|lectures?|articles?|essays?|speech|papers?|information|opinions?|advice|views?|talk) on (?!the (?:desk|table|shelf|floor|bed|chair|wall|left|right|sofa|counter|bench|ground)|(?:my|your|his|her) (?:desk|table|shelf|bed|chair|left|right|lap|knee)|Mon|Tue|Wed|Thu|Fri|Sat|Sun|foot|time|top|sale|loan|it\b|them\b|me\b|us\b|him\b|you\b)/g, '$1 about '],
      [/\b(want|like|love|need|going|able) to (text|ski|skate)(?=[ ,.?!]|$)/g, function (m, a, v) { return a + ' to ' + ({ text: 'send a message', ski: 'do skiing', skate: 'do skating' })[v]; }], [/\b(can|can't|cannot|could|couldn't|don't|doesn't|will|won't) (ski|skate)(?=[ ,.?!]|$)/g, function (m, a, v) { return a + ' do ' + ({ ski: 'skiing', skate: 'skating' })[v]; }],
      [/^Wake up ([A-Z]\w+|him|her|me|them|the \w+)(?=[.!]|$)/, 'Wake $1 up'], [/\b(take|took|takes) (you|him|her|me|them|it) for (a|an) (?!swim|walk|ride|drive|meal|drink|trip|run|while|moment|visit|holiday|spin|long)/g, function (m, v, o, a) { return ({ take: 'think', took: 'thought', takes: 'thinks' })[v] + ' that ' + ({ you: 'you are', him: 'he is', her: 'she is', me: 'I am', them: 'they are', it: 'it is' })[o] + ' ' + a + ' '; }],
      [/\bmake the (train|bus|flight|plane)\b/g, 'catch the $1'], [/\b(am|is|are|was|were) familiar with (\w+(?: \w+){0,2})(?=[.?!]|$)/g, function (m, b, x) { return ({ am: 'know', is: 'knows', are: 'know', was: 'knew', were: 'knew' })[b] + ' ' + x + ' well'; }],
      [/^(You|I|He|She|We|They), too, /, '$1 also '], [/\b(makes?|made|will make|would make) a (good|great|fine|nice|excellent|wonderful) (wife|husband|mother|father|teacher|doctor|nurse|leader|lawyer|pianist|singer|team|couple|captain|partner)\b/g, function (m, v, a, n) { return ({ make: 'become', makes: 'becomes', made: 'became', 'will make': 'will become', 'would make': 'would become' })[v] + ' a ' + a + ' ' + n; }],
      [/\b(it|this|that|them|(?:the|a|an|this|that|these|those) \w+) (himself|herself|myself|yourself|themselves|ourselves|yourselves)(?=[.!?]|$)/g, function (m, a, b, at, all) { return /\b(?:to|for|from|of|with|by|gave|give|bought|asked|told|between) $/.test(all.slice(0, at)) ? m : a + ' by ' + b; }], [/\b([Ww]ait|[Ss]tay|[Rr]est) a while\b/g, '$1 for a while'], [/\b(took|takes|take) a while\b/g, '$1 a long time'],
      [/\b(know|knew|knows|believe|believed|think|thought|consider|considered|found|find) (him|her|them|me|you|it) to be /g, function (m, v, o) { var ps = /^(?:knew|believed|thought|considered|found)$/.test(v); return v + ' that ' + ({ him: 'he ', her: 'she ', them: 'they ', me: 'I ', you: 'you ', it: 'it ' })[o] + (/them|you/.test(o) ? (ps ? 'were ' : 'are ') : o === 'me' ? (ps ? 'was ' : 'am ') : ps ? 'was ' : 'is '); }],
      [/\b(tired|ill|sick|weak|exhausted) from (?=(?:a|the|my|his|her|all|too|over|lack|work|hard|long)\b)/g, '$1 because of '],
      [/\b(turn(?:ed|s)?|c[oa]me|look(?:ed|s)?|step(?:ped)?)((?: \w+){0,3}) this way(?=[.!?]|$)/gi, '$1$2 here'], [/\bnever fails? to\b/g, 'always'], [/\b(you|we|they|You|We|They) (are|were) all (?=\w+(?:[.!?]|$))(?!right|alone|ready|day|over|set)/g, function (m, a, b) { return (/^[A-Z]/.test(a) ? 'All' : 'all') + ' of ' + ({ you: 'you', we: 'us', they: 'them' })[a.toLowerCase()] + ' ' + b + ' '; }], [/\b(deeply|greatly|very|so|really) (touched|moved) by /g, '$1 impressed by '], [/\b(tell|show|teach) me the way to ((?:the |a |your |his )?\w+(?: station| office| museum| park)?)(?=[.?!,]|$)/g, '$1 the way to $2 to me'], [/^(Where|How|When|What) could (I|we) (?!have)/, '$1 can $2 '],
      [/^(I|You|He|She|We|They) (?:am|are|is|was|were|got) lost(?= in \w|[.!?]|$)(?! in)/, '$1 lost the road'], [/^(?:Are|Were) (you|we|they) lost\?/, 'Did $1 lose the road?'], [/\bcame to (?=in (?:about |a |[0-9]|few))/g, 'recovered '], [/\b(have|has|had) a feeling (?:that )?(?=\w+)(?!of\b|in\b|for\b)/g, function (m, h) { return ({ have: 'think', has: 'thinks', had: 'thought' })[h] + ' that '; }],
      [/\b(is|are|am|was|were)(n't| not)? back from\b/g, function (m, b, n) { return n ? (/^w/.test(b) ? 'had' : b === 'is' ? 'has' : 'have') + ' not returned from' : (b === 'is' ? 'has' : /^w/.test(b) ? 'had' : 'have') + ' returned from'; }], [/\b(will|would|can|could|must|should|'ll) (definitely|soon|certainly|surely|probably) be back\b/g, '$1 $2 return'],
      [/\b(a|an|the|this|that|another|some) ((?:\w+ ){0,2})(book|novel|picture|painting|poem|song|symphony|play|work|film|movie|sonata|story|opera|statue)( written| painted| composed)? by ([A-Z][a-z]+(?: [A-Z][a-z]+)?)(?=[.!?,]|$)/g, "$5's $2$3"], [/\b(sick) of (?=(?:it|this|that|him|her|them|you|my|your|his|the|all|being|hearing|listening|\w+ing)\b)/g, 'tired of '],
      [/^(.*)$/, function (m) { return /\b(?:stone|rock|ice|bread|bed|ground|steel|iron|diamond|wood|surface|chair|metal|shell|egg|soil|candy|pillow)s?\b/i.test(m) ? m : m.replace(/\b(is|was|be|are|were|been|it's|It's|seems?|looks?|sounds?)( very| so| really| too| pretty| quite| not)? hard(?= for\b| to\b| on\b|[.!?,]|$)/g, '$1$2 difficult'); }],
      [/\b(is|was) the last (?:person|man|woman|one|thing) to (\w+)/g, '$1 not a person who will $2'], [/\btoo much for (me|you|him|her|us|them)\b/g, 'too difficult for $1'], [/\b(tired|weary) from (\w+ing)\b/g, '$1 because of $2'],
      [/\b(am|is|are|was|were)(?: not|n't) familiar with (\w+(?: \w+){0,2})(?=[.?!]|$)/g, function (m, b, x) { return ({ am: 'do', is: 'does', are: 'do', was: 'did', were: 'did' })[b] + ' not know ' + x + ' well'; }], [/\b(am|is|are|was|were|be|feel|feels|felt)( very| quite| so| all| not)? well(?=[.!?,]|$)(?! enough)/g, '$1$2 healthy'],
      // 点検 第4回の型（docs/proposals/063）
      [/^(?:Goodness|Heaven|God|Lord) knows ((?:what|where|who|why|when|how)\b)/i, 'Nobody knows $1'],
      [/\b(who|what|where|why|how|when) (?:on earth|in the world|the hell|the heck)\b/gi, '$1'],
      [/\bone after (?:another|the other)\b|\bone by one\b/gi, 'in turn'],
      [/,? (?:unknown|unbeknownst) to (me|him|her|them|us)\b/gi, function (m, o) { return ', but ' + { me: 'I', him: 'he', her: 'she', them: 'they', us: 'we' }[o.toLowerCase()] + ' did not know it'; }],
      [/\b(likes?|liked|wants?|wanted) (?:my|his|her|your|their) (coffee|tea|soup|steak|milk|bath) (hot|cold|strong|weak|black|sweet)(?=[.,!?]|$)/gi, '$1 $3 $2'],
      [/^(If [^,]*?\ban? (\w+), .+?) one\.$/i, '$1 a $2.'],
      [/\b(say|said|says|saying) goodbye\b/gi, '$1 farewell'],
      [/ (a lot|much|very much) (last \w+|today|yesterday|tonight|this \w+|these days|recently|lately)(?=[.!?]?$)/gi, ' $2 $1'],
      [/^What day of the month is it(?: today)?\?/i, 'What day is it today?'],
      [/^That (he|she|they|it|we|you) (.+?) is (certain|true|clear|a fact|obvious|strange|important)\./i, function (m, s, r, a) { return 'It is ' + a + ' that ' + s + ' ' + r + '.'; }],
      [/\bis of (great |much |little )?(use|value|importance|help|interest)\b/gi, function (m, q, n) { var a = { use: 'useful', value: 'valuable', importance: 'important', help: 'helpful', interest: 'interesting' }[n.toLowerCase()]; return /little/i.test(q || '') ? 'is not ' + a : 'is ' + (q ? 'very ' : '') + a; }],
      [/\bis of no (use|value|importance|help|interest)\b/gi, function (m, n) { return 'is not ' + { use: 'useful', value: 'valuable', importance: 'important', help: 'helpful', interest: 'interesting' }[n.toLowerCase()]; }],
      [/\b(?:is not|isn't|was not|wasn't) worth (?=\w+ing\b)/gi, function (m) { return /^w/i.test(m) ? 'did not have value for ' : 'does not have value for '; }],
      [/\badds? up to\b/gi, 'becomes'],
      [/\b(this|that|it) was before\b/gi, '$1 happened before'],
      [/\bof itself\b/gi, 'by itself'],
      [/\b(seen|see|saw) much of\b/gi, 'often $1'],
      [/\b(speaks?|spoke|eats?|ate|drinks?|drank|has|have|had|makes?|made|knows?|knew) almost no (?=\w)/gi, 'hardly $1 '], [/\balmost no (?!one|body)(?=\w)/gi, 'very little '],
      [/^What(?:'s| is) (?:the date today|today's date|the date)\?/i, 'What day is it today?'],
      [/\blooks well\b/gi, 'looks healthy'],
      [/\blook well\b/gi, 'look healthy'],
      [/\benough for now\b/gi, 'enough now'],
      [/^I(?:'m| am) afraid so\./i, 'I think so.'],
      [/^I(?:'m| am) afraid not\./i, 'I do not think so.'],
      [/^It(?:'s| is) (wrong|bad|a sin|not good|not right) to lie\b/i, 'It is $1 to tell lies'],
      [/\b(the (?:door|gate|window)) was left open\b/gi, '$1 was still open'],
      [/\b(are|is|were|was) (?:closely |deeply )?related to\b/gi, function (m, b) { return { are: 'have', is: 'has', were: 'had', was: 'had' }[b.toLowerCase()] + ' a relationship with'; }],
      [/\b(are|were) (?:closely |deeply )related\b/gi, function (m, b) { return /were/i.test(b) ? 'had a deep relationship' : 'have a deep relationship'; }],
      [/\bA decision needs to be made\b/i, 'We need to decide'],
      [/\b(get|got) (much|enough|some|a lot of|more|any|no) sleep\b/gi, function (m, g, q) { var v = /got/i.test(g) ? 'slept' : 'sleep'; return q === 'no' ? 'did not sleep' : v + ' ' + (q === 'some' || q === 'any' ? 'a little' : q === 'more' ? 'more' : q === 'enough' ? 'enough' : 'a lot'); }],
      [/\b(is|was|are|were) based on\b/gi, function (m, b) { return b + ' made from'; }],
      [/\bget(?:ting)? dressed\b/gi, 'put on clothes'],
      [/\bgot dressed\b/gi, 'put on clothes'],
      [/\bfast asleep\b/gi, 'sleeping well'],
      [/\b(should|must|need to|needs to|want to|wants to|had better|'d better|have to|has to|going to|will|'ll) (?:get|have) (my|your|his|her) hair cut\b/gi, '$1 cut $2 hair'],
      [/\b(likes?|liked|loves?|hates?|know|knows) how (he|she|they|you|I|we) (talks?|walks?|sings?|cooks?|looks?|dress(?:es)?|smiles?|laughs?)(?=[.,!?]|$)/gi, '$1 the way $2 $3'],
      [/\b(is|are|am|was|were) (just |only )?joking\b/gi, '$1 $2telling a joke'],
      [/^(Is|Are|Was|Were) (\w+) (?:just |only )?joking\?/i, '$1 $2 telling a joke?'],
      [/\bnothing (?:further|more) to\b/gi, 'nothing to'],
      [/^(Nobody|No one) (.+?) anymore\./i, 'Now $1 $2.'],
      [/\btake a (?:little |short |quick )(?:break|rest)\b/gi, 'rest a little'],
      [/\b(sit|sat|stood|stand|lay) (?:there |here )?with (his|her|my|their) eyes (closed|shut)\b/gi, '$1 there and closed $2 eyes'],
      [/^Tell me about it\./i, 'Please tell me about it.'],
      [/\btake it easy for a while\b/gi, 'rest for a while'],
      [/\btake it easy\b(?=[^.!])/gi, 'rest'],
      [/\btook it for granted that\b/gi, 'thought it was natural that'],
      [/\btake it for granted that\b/gi, 'think it is natural that'],
      [/\bis far from (true|perfect|good|easy|happy)\b/gi, 'is not $1 at all'],
      [/\bwas far from (true|perfect|good|easy|happy)\b/gi, 'was not $1 at all'],
      [/\blives? on (?:her|his|my|their) own\b/gi, 'live alone'],
      [/\bWorld War (II|Two|2)\b/g, 'the second world war'],
      [/\bWorld War (I|One|1)\b/g, 'the first world war'],
      [/\b(asked|wondered|knew|explained|told|decided|forgot|remembered|[Dd](?:idn't|id not|id) (?:\w+ )?(?:know|ask|tell|say|explain|remember|decide|forget|mention|understand))((?: me| him| her| us| them| you| \w+)?) (if|whether|when|where|what|who|how|why)((?: \w+){0,4}?) would\b(?! (?:like|rather)\b)/g, '$1$2 $3$4 will'],
      [/^(Why|How|Where|When|Who|What) ((?:I|you|he|she|it|we|they|the \w+|my \w+|his \w+|her \w+|[A-Z][a-z]+) (?!is\b|was\b|are\b|were\b)[^,?]+?) (is|was) (?:still )?(?:a (?:complete |total )?mystery|unknown|not (?:known|clear|certain)|unclear|uncertain)([.!]?)$/, function (m, w, c, b, p) { return 'Nobody ' + (b === 'was' ? 'knew' : 'knows') + ' ' + w.toLowerCase() + ' ' + c + p; }],
      [/^There(?:'s| is) (?:no place|nowhere) like home\b/, 'The home is the best place'], [/^No other (\w+) (?:in (.+?) )?is (?:as|so) (\w+) as ([^.?!]+)/, function (m, n, pl, a, x) { var cp = findAdj(a); return cp ? cap63(x) + ' is the most ' + a + ' ' + n + (pl ? ' in ' + pl : '') : m; }],
      [/\b(say|says|said|tell|tells|told)( me| him| her| us| them| you)? (when|where|why|how) (?=(?:I|you|he|she|it|we|they|the \w+|my \w+|his \w+|her \w+) (?!to\b))/g, function (m, v, o, w) { return /^(?:tell|told)/.test(v) ? m : ({ say: 'explain', says: 'explains', said: 'explained' })[v] + (o || '') + ' ' + w + ' '; }],
      [/^(Nobody|No one|None of (?:us|them|you)) (?:had|has|have) to (?=[a-z])/, function (m, a) { return a + (/had/.test(m) ? ' needed to ' : ' needs to '); }],
      [/\b((?:[Dd]o|[Dd]oes|[Dd]id)(?:n't| not) )?(want|wants|wanted|hope|hopes|hoped) to ([a-z]+(?: (?!to\b)[\w']+){0,5}?) and (?!to\b)(be)\b(?! (?:is|are|was|were|will|to)\b)/g, function (m, n, w, a, v) { var f = findVerb(v); return f && f.form === 'base' && !NOM_EN[v] && !(findNoun(v) && !/^(?:be|see|have|make|get|go|help|talk|play|work|live|start|try|stop|travel|sleep|rest|watch|look|visit)$/.test(v)) && findVerb(a.split(' ')[0]) ? (n || '') + w + ' to ' + a + ' and ' + (n ? n.toLowerCase() : '') + w + ' to ' + v : m; }],
      [/\b(run|runs|ran|running) for (president|mayor|governor|senator|chairman|prime minister|class president|office)\b/g, function (m, v, n) { return ({ run: 'try', runs: 'tries', ran: 'tried', running: 'trying' })[v] + ' to become ' + (n === 'office' ? 'a politician' : n); }],
      [/\b(bring|brings|brought|bringing) up ((?:a|an|the|that|this|another|some)(?: \w+)?) (point|idea|reason|fact)\b/g, function (m, v, a, n) { return ({ bring: 'say', brings: 'says', brought: 'said', bringing: 'saying' })[v] + ' ' + a + ' ' + n; }], [/\b(bring|brings|brought|bringing) up ((?:a|an|the|that|this|another)(?: \w+)?) (topic|subject|question|issue|matter|problem)\b/g, function (m, v, a, n) { return ({ bring: 'talk', brings: 'talks', brought: 'talked', bringing: 'talking' })[v] + ' about ' + a + ' ' + n; }],
      [/\bbehind the times\b/g, 'old'], [/\bboard meeting(s?)\b/g, 'meeting$1 of the directors'], [/\bone of (?:the|this|our|my|your|their) (city|town|country|world|village|school|company)'s ((?:most \w+|\w+est|best|worst)) (\w+)/g, 'one of the $2 $3 in the $1'],
      [/\b(any day(?! now)|(?<!\b(?:have|has|had|got|get|spend|waste|there is|isn't|not) )any time)(?=[.?!]|$| you| this| if| after| before)/g, 'anytime'], [/^It(?:'s| is) up to (him|her|them|us|me|[A-Z][a-z]+)([.!]?)$/, function (m, a, p) { return ({ him: 'He', her: 'She', them: 'They', us: 'We', me: 'I' }[a] || a) + ' must decide' + p; }],
      [/^How (was|were|is|are) (the|your|his|her|their|our|my) (\w+) (?:at|in|on) (the|your|his|her|their|our|my) (\w+)\?/, 'How $1 $2 $3 of $4 $5?'], [/\b(opened|closed|stopped|started|moved|broke|shut|fell|happened|works|moves|opens|closes|stops|turned on|turned off) by (?:itself|themselves)\b/g, '$1 alone'],
      [/\b(a|an|the) (\d+)(?: ?%| percent) (\w+)\b/g, function (m, a, n, w) { return findNoun(w) ? a + ' ' + w + ' of ' + n + ' percent' : m; }],
      [/\b(?:is|are) to be held\b/g, 'will happen'], [/\b(was|were) to be held\b/g, 'would happen'], [/\b(was|were|is|are|be|been|being) held (?=(?:on|at|in|every|last|this|next|yesterday|today|tomorrow|there|here|once|twice)\b)/g, function (m, b) { return ({ was: 'happened ', were: 'happened ', is: 'happens ', are: 'happen ', be: 'happen ', been: 'happened ', being: 'happening ' })[b]; }],
      [/\b(is|are|was|were|be|been|it's|that's|have|has|had|got|bought|made|a) (?:a )?pretty (big|small|good|bad|large|long|short|old|new|cold|hot|warm|easy|hard|difficult|expensive|cheap|fast|slow|high|low|strong|nice|interesting|boring|strange|important|heavy) (?=[a-z])/gi, function (m, b, a) { return b === 'a' ? 'quite a ' + a + ' ' : b + (/ a pretty/i.test(m) ? ' quite a ' : ' quite ') + a + ' '; }],
      [/\bgreat (pains?|danger|loss|difficulty|difficulties|sorrow|damage|troubles?|suffering|shock|disappointment|sadness|anxiety|fear|pity|disaster|need|distance|deal of pain|storm|fire|war|earthquake|force|speed|number)\b/g, 'big $1'],
      [/\b(am|is|are|was|were|'m|'s|'re) (?:a|an) (?:(?:big|great|huge) )?fan of\b/g, function (m, b) { return /was|were/.test(b) ? 'liked ' : /is|'s/.test(b) ? (b.charAt(0) === "'" ? ' ' : '') + 'likes ' : (b.charAt(0) === "'" ? ' ' : '') + 'like '; }], [/\blong[- ]term (?=\w)/g, 'long '], [/\bcover (the|all the|my|your|our|his|her|their) (costs?|expenses?|bills?)\b/g, 'pay $1 $2'],
      [/^(?:Would|Will|Does|Is) ((?:next |this )?(?:Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday|tomorrow|morning|afternoon|tonight|noon|\w+ o'clock)(?: \w+)?) (?:work|be (?:okay|OK|all right|good|convenient)|okay|convenient) (?:for|with) (you|him|her|them|everyone)\?/, 'Is $1 good for $2?'],
      [/\b(come|comes|came|coming) down with (a|an|the) (cold|fever|flu|illness|disease)\b/g, function (m, v, a, n) { return ({ come: 'catch', comes: 'catches', came: 'caught', coming: 'catching' })[v] + ' ' + a + ' ' + n; }], [/^Thank you for holding([.!]?)$/, 'Thank you for waiting$1'], [/\b(will|(?:is|was) going to|might|may|should|to) clear up(?=[.!,]|$| (?:soon|tomorrow|later|by|in|this|tonight))/g, function (m, a) { return a + ' be sunny'; }],
      [/\b([Tt])he other day\b/g, function (m, t) { return t === 'T' ? 'Recently' : 'recently'; }], [/\bone of the (\w+s) of (?=[A-Z][a-z]+\b)/g, 'one of the $1 from '], [/^In tears,? (?=(?:he|she|I|they|we|the)\b)/, 'Crying, '], [/\bsounds like (?=(?:a|an|the)\b)/g, 'seems like '], [/\bsounded like (?=(?:a|an|the)\b)/g, 'seemed like '],
      [/\b(have|has|had) (nothing|something|anything) to do with\b/g, function (m, h, n) { return n === 'nothing' ? ({ have: 'have', has: 'has', had: 'had' })[h] + ' no relationship with' : h + ' ' + (n === 'anything' ? 'a' : 'a') + ' relationship with'; }],
      [/^It(?:'s| is) (?:(?:high|about) )?time (I|you|he|she|we|they|[A-Z][a-z]+) (\w+)\b(?! to\b)/, function (m, s, v) { if (/^(?:went|left)$/.test(v)) return 'It is time ' + s + ' ' + ({ went: 'go', left: 'leave' })[v] + (/^(?:he|she|[A-Z][a-z]+)$/.test(s) ? (v === 'went' ? 'es' : 's') : ''); var f = findVerb(v); return f && f.form === 'past' && f.lemma ? 'It is time ' + s + ' ' + (/^(?:he|she|[A-Z][a-z]+)$/.test(s) ? conjEn(f.lemma, '3s') || f.lemma + 's' : f.lemma) : m; }],
      [/^(?:Oh, |Oh |Hey, )?(Hello|Hi|Hey|Good morning|Good evening|Good afternoon|Goodbye|Good night) (?=(?:Mr|Mrs|Ms|Miss|Dr)\b)/, '$1, '], [/^Oh, (?=(?:hi|hello)\b)(\w)/, function (m, c) { return c.toUpperCase(); }],
      [/\bkind and (good|gentle|honest|friendly|polite|beautiful|wise|helpful|generous) (?=\w)/g, '$1 and kind '], [/^No news is good news/, 'It is good news that there is no news'], [/^There(?:'s| is) no (\w+) like (?!this|that)(\w+)/, function (m, a, b) { return findNoun(a) ? 'No other ' + a + ' is as good as ' + b : m; }],
      [/^((?:I|You|He|She|We|They|[A-Z][a-z]+|(?:My|The|His|Her) \w+) [^,]{4,}), (?!(?:includ|accord|depend|consider|regard|dur|someth|anyth|noth|everyth|morn|even|be|k|r|br|spr|str)ing\b)([a-z]+ing) ([^,]+)$/, function (m, a, v, r) { return findVerb(v) && !/\b(?:if|when|because|that|who|which|as|while)\b/.test(a) ? a + ' while ' + v + ' ' + r : m; }],
      [/\b([Mm]y|[Yy]our|[Hh]is|[Hh]er|[Oo]ur|[Tt]heir|[Ww]hose|\w+'s) (next |first |last )?turn\b(?! (?:to the (?:left|right)|left|right|around|off|on)\b)/g, '$1 $2xturn'], [/\b(take|takes|took|taking|taken) turns ([a-z]+ing)((?: [\w']+){0,5})(?=[.!?,]|$)/g, function (m, a, b, o) { var f = findVerb(b); return f && f.form === 'ing' ? ({ take: '', takes: '', took: '', taking: '', taken: '' })[a] + (a === 'took' && pastOf(f.lemma) ? pastOf(f.lemma) : f.lemma) + o + ' in xturn' : m; }], [/\b(take|takes|took|taking) turns\b/g, '$1 xturn'], [/\b(in|by) turns?\b(?! of)/g, '$1 xturn'],
      [/\b(play|plays|played|playing) (?:a |some |mean |dirty )*(?:tricks?|jokes?) on\b/g, function (m, v) { return ({ play: 'trick', plays: 'tricks', played: 'tricked', playing: 'tricking' })[v]; }],
      [/^Is (\w+)ing((?: \w+){0,4}) (a|an) (\w+)(\??)$/, function (m, v, o, a, n, q) { if (/^(?:th|someth|anyth|noth|everyth|k|br|r|spr|morn|even|dur)$/.test(v)) return m; var b = findVerb(v + 'ing'); return b ? 'Is it ' + a + ' ' + n + ' to ' + b.lemma + o + q : m; }],
      [/^This (tastes|smells|sounds|feels) /, 'This thing $1 '], [/^That (tastes|smells|feels) /, 'That thing $1 '],
      [/\b(sat|stood|lay|sit|sits|stands|stand)((?: (?:there|here|still|down|alone|up|quietly|silently))?(?: (?:on|in|at|by|under|near) (?:the|a|his|her|my|their) \w+)?) (reading|looking|watching|listening|waiting|talking|eating|drinking|smoking|thinking|writing|crying|singing|playing|sewing|knitting|chatting)\b(?! (?:room|area|list))/g, function (m, v, r, g) { return v + r + ' and ' + (/^(?:sat|stood|lay)$/.test(v) ? 'was ' : /s$/.test(v) ? 'is ' : 'are ') + g; }],
      [/\b(?:Are|Is) (you|he|she|they) (?:hurt|injured)(?=[?]|$)/g, function (m, a) { return (/he/.test(a) && a !== 'they' ? 'Does ' : 'Do ') + a + ' have an injury'; }], [/^(\w+) (?:was|were|got) (?:hurt|injured) (?=(?:in|on|at|during) )/, '$1 got an injury '], [/\bon business\b/gi, 'for business'], [/^Learning (?=(?!is|was)\w+)/, 'Studying '],
      [/^((?:May|Can|Could|Should|Shall|Will|Do|Did) (?:I|we|you|they|he|she) )call (you|me|him|her|it|them|us) ([A-Z]\w+)(?=[?]|$)/, '$1call $2 xas $3'], [/\bWhat a (?:fine|nice|beautiful|wonderful|lovely|great) view\b/, 'What wonderful scenery'], [/^((?:Mr|Mrs|Ms|Miss|Dr)[.]? [A-Z]\w+|He|She|They|I|We|Somebody|Someone) rang(?= (?:at|yesterday|last|this|just)\b|[.]|$)/, '$1 phoned'], [/\bmarried couple\b/gi, 'couple'],
      [/^((?:I|He|She|They|We|You) (?!do|was|were|will|am|is|are)\w+(?: \w+){0,3}) on purpose(?=[.!?]|$)/, function (m, a) { var w = a.split(' '); return /(?:not|n't|never)\b/.test(a) ? m : w[0] + ' intentionally ' + w.slice(1).join(' '); }],
      [/\b((?:will|'ll|must|should|can|have to|has to|need to|be|finish|finished|done|ready|back|here|home)\b[^,.?]*) by (\d+|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|noon|midnight)(?= o'clock|[.!?]|$)/gi, '$1 before $2'], [/^How soon (?=(?:will|does|do|can|did|is|are) )/i, 'When '],
      [/\b(pay|paid|pays|paying) (?:a )?visits? to (?=\w)/gi, function (m, a) { return ({ pay: 'visit ', paid: 'visited ', pays: 'visits ', paying: 'visiting ' })[a.toLowerCase()]; }], [/\b(pay|paid|pays|paying) (me|you|him|her|us|them) a visit\b/gi, function (m, a, b) { return ({ pay: 'visit ', paid: 'visited ', pays: 'visits ', paying: 'visiting ' })[a.toLowerCase()] + b; }], [/\bWhat kinds of\b/g, 'What kind of'], [/\bwhat kinds of\b/g, 'what kind of'],
      [/^((?:My |Your |His |Her |Our |The )?\w+) (can't|cannot|can not|couldn't) (\w+)((?: (?:the|a|my) \w+| (?!as )\w+)?) as well as ([^,.?!]+?)(?: (?:does|do|can|did|could))?(?=[.!?]|$)/, function (m, a, b, c, d, e) { return e.charAt(0).toUpperCase() + e.slice(1) + (b === "couldn't" ? ' could ' : ' can ') + c + d + ' better than ' + (a === 'I' ? 'me' : a.toLowerCase() === a || /^(My|Your|His|Her|Our|The|He|She|We|You|They) ?/.test(a) ? a.charAt(0).toLowerCase() + a.slice(1) : a); }],
      [/\b(put|puts|take|took|bring|brought) ((?:the|a|my|your|his|her|this|that|it|them|these|those)(?: \w+)?) back(?: (?:in|into|on|onto|to|in to))? (?=(?:the|my|your|his|her|its|their)\b)/gi, function (m, a, b, at, all) { return ({ put: PUT_PAST63(all, at) ? 'returned' : 'return', puts: 'returns', take: 'return', took: 'returned', bring: 'return', brought: 'returned' })[a.toLowerCase()] + ' ' + b + ' to '; }], [/\b(put|puts|take|took|bring|brought) (it|them|that|this|the \w+) back(?=[.!?]|$)/gi, function (m, a, b, at, all) { return ({ put: PUT_PAST63(all, at) ? 'returned' : 'return', puts: 'returns', take: 'return', took: 'returned', bring: 'return', brought: 'returned' })[a.toLowerCase()] + ' ' + b; }],
      [/\b(make|makes|made) it to (?=(?:the|my|your|his|her|our|work|school)\b)/gi, function (m, a) { return ({ make: 'reach ', makes: 'reaches ', made: 'reached ' })[a.toLowerCase()]; }], [/^Ill news\b/, 'Bad news'], [/\bup to (?:my|your|his|her|our|their) (?:neck|necks|ears|eyes|eyeballs) in (work|homework)\b/gi, 'very busy with $1'], [/\b(gave|spent|lost|took|used) ((?:me|him|her|us|them) )?what (little )?money (?=\w+ had)/gi, '$1 $2all the money that '],
      [/\b(had|have|has|having) (?:a lot of|lots of|much|great) fun (?=(?:today|yesterday|tonight|last|this)\b)/gi, '$1 a good time '], [/^Shouldn't (I|you|we|he|she|they) /, 'Should $1 '],
      [/^Some (\w+) (\w+) ((?:in|on|at|by) [^,]+), (?:and )?others ((?:in|on|at|by) )/, 'Some $1 $2 $3, and other $1 $2 $4'],
      [/^How (?:have|'ve) you been(?: getting on| getting along| doing| keeping)?(?: recently| lately| these days)?(?=[?]|$)/, 'How are you'],
      [/\b(walk|walks|walked|ran|run|drove|drive|swam|swim|weigh|weighs|weighed|wait|waited|cost|costs|took|takes|sleep|slept) about (?=(?:an?|one|two|three|four|five|six|seven|eight|nine|ten|twenty|half|\d+) )/gi, '$1 approximately '],
      [/\b(an?) (\w+) and an? (\w+) (\w+)(?=[.!?]|$)/g, function (m, a, x, y, n) { return findAdj(x) && findAdj(y) && !findNoun(x) && findNoun(n) ? a + ' ' + x + ' ' + n + ' and a ' + y + ' ' + n : findAdj(x) && findAdj(y) && /^(?:black|white|red|blue|green|yellow|brown|big|small)$/.test(x) && findNoun(n) ? a + ' ' + x + ' ' + n + ' and a ' + y + ' ' + n : m; }],
      [/\b(let|make|makes|made) (me|you|him|her|us|them) (drink|dance|sleep|rest|work|talk|walk|play)(?=[.!?]|$)/gi, '$1 $2 to $3'],
      [/^(\w+) is when (?=(?:I|we|you|they|he|she|people) (?![^.]*ing\b))/, '$1 is the time that '], [/^(?:Please )?help yoursel(?:f|ves) to (\w[^,.!]*)(?:, please)?/i, 'Please take $1'], [/^(?:Please )?help yourself(?=[.!]|$)/i, 'Please take it'],
      [/\bwrites? an? (\w+) hand\b/gi, 'has $1 handwriting'], [/\b(fun|interesting|exciting|boring|funny) to watch\b/gi, '$1 to see'],
      [/^In (\w+(?: \w+)?),? it (rains|snows|rained|snowed)( a lot| heavily| often)?(?=[.!?]|$)/, 'It $2$3 in $1'], [/\bwear (?=(?:for|a) (?:years|a long|long|ten|many|long time))/gi, 'last '],
      [/\b(die|dies|died|dying) (?:of|from) (?!\w+ to )/gi, '$1 because of '],
      [/^Even (on|in|at|during) ((?:the |my |his |her |a )?\w+(?: \w+)?),? (I|you|he|she|we|they|it|[A-Z][a-z]+) ([^,?!]*?)([.!]?)$/, function (m, p, n, a, r, e) { return (/^[a-z]/.test(a) ? a.charAt(0).toUpperCase() + a.slice(1) : a) + ' ' + r + ' even ' + p + ' ' + n + e; }],
      // カンマのない If の文: 主語と助動詞が2回目に出るところで分ける
      [/^((?:If|When|Unless|Because|After|Before) (?!(?:you |I |we |they |he |she )?(?:think|know|say|ask|see|wonder|believe|hope|find|told|said|knew|thought|heard)\b)(?:[^,?!.]+? ){2,}?)(?=(?:I|you|he|she|we|they|it)(?:'d|'ll|(?: would| will| could| might| won't| wouldn't| can't| couldn't))\b[^,]*$)/, function (m, a) { return / (?:that|who|which|what|and|so|if|when|where|how|why|because|than|as) $/i.test(a) ? m : a.trim() + ', '; }],
      [/\bcongratulat(e|es|ed|ing) (me|you|him|her|us|them|[A-Z]\w+) on\b/gi, 'congratulat$1 $2 for'], [/\bvery little (?=(?:interest|money|time|water|food|hope|knowledge|experience|chance|rain|snow|help|doubt|work)\b)/gi, 'little '],
      [/\bdepriv(e|es|ed) (.+?) of (.+?)(?=[.,!?]|$)/gi, function (m, a, o, x) { return ({ e: 'take ', es: 'takes ', ed: 'took ' })[a.toLowerCase()] + x + ' from ' + o; }],
      [/\b(tell|tells|told) ([A-Z][a-z]+)(?=[.?!,]|$)/g, function (m, a, b) { return ({ tell: 'say to ', tells: 'says to ', told: 'said to ' })[a] + b; }], [/^Tell ([A-Z][a-z]+)(?=[.!]|$)/, 'Say to $1'],
      [/\b(put|puts|putting|gain|gains|gained|gaining)( on)?( some| a little| a lot of)? weight\b/gi, function (m, a, o) { a = a.toLowerCase(); if (/^p/.test(a) !== !!o) return m; return ({ put: 'become', puts: 'becomes', putting: 'becoming', gain: 'become', gains: 'becomes', gained: 'became', gaining: 'becoming' })[a] + ' fat'; }],
      [/^(?:So far|(?:Up )?[Uu]ntil now|Up to now|To date),? (?=(?:i|you|he|she|it|we|they|everything|nothing|the|my|our|no|there|this|that|[A-Z])\b[^,]*[.]?$)(.*?)([.]?)$/i, '$1 until now$2'], [/\b(have|has) (read|seen|done|made|had|met|visited|written|finished|heard|won|sold)\b([^.?!,]*) so far(?=[.?!]|$)/gi, '$1 already $2$3'],
      [/\b(am|is|are|was|were|be|'m|'re|'s) in (?:such )?a (?:great |terrible |big )?hurry\b/gi, '$1 hurrying'], [/\bin a hurry\b/gi, 'quickly'],
      [/^On the whole,? /, 'Generally, '], [/\b(?:scores|dozens|hundreds|loads|lots) of times\b/gi, 'many times'], [/\bon account of\b/gi, 'because of'], [/\bmeet (the|a|my|our|this|that|your|his|her|their) deadline/gi, 'keep $1 deadline'],
      [/^(.+?) (?:isn't|is not) my cup of tea(?=[.!]|$)/i, function (m, a) { return 'I do not like ' + (/^(?:it|this|that)$/i.test(a) || !/^(?:The|A|An|This|That|These|Those|His|Her|My|Your) /.test(a) ? a : a.charAt(0).toLowerCase() + a.slice(1)); }],
      [/\b(tak(?:e|es|ing|en)|took) (?=(?:the |a |some )?poison\b)/gi, function (m, a) { return ({ take: 'drink ', takes: 'drinks ', taking: 'drinking ', taken: 'drunk ', took: 'drank ' })[a.toLowerCase()]; }],
      [/\b(keep|keeps|kept|keeping|break|breaks|broke|broken) (my|your|his|her|our|their) words?\b/gi, '$1 $2 promise'], [/\bkeys? to (?=(?:my|your|his|her|our|their|the|this|that) (?:room|house|car|door|office|box|apartment|desk|safe|gate|hotel|drawer|garage)\b)/gi, function (m) { return m.replace(/ to $/i, ' of '); }],
      [/\b(like|want|wants|love) to try (th(?:ese|is|at|ose|e|em)|it|my|your|his|her|a|an)((?: \w+)?) on\b(?! (?:the|my|your|a|this|monday|sunday))/gi, '$1 to try $2$3'], [/\b(try|tries|tried|trying) (th(?:ese|is|at|ose|e|em)|it|my|your|his|her)( (?!on\b)[a-z]+)? on\b(?! the\b)/gi, '$1 wearing $2$3'],
      [/\b(am|is|are|was|were|'s|'re|'m) all but (?=\w)/gi, '$1 almost '], [/\bto try (th(?:ese|is|at|ose|e|em)|it|my|your|his|her)( (?!on\b)[a-z]+)? on\b(?! the\b)/gi, 'to wear $1$2'], [/\bgo so far\b(?! as)/gi, 'go very far'],
      [/\b(all|everyone|everybody|nobody|no one|everything|anyone|anybody) but (?=you\b|me\b|him\b|her\b|us\b|them\b|one\b|two\b|the\b|[A-Z])/gi, function (m, a) { return (/^all$/i.test(a) ? (a === 'All' ? 'Everyone' : 'everyone') : a) + ' except '; }], [/^(Everyone except [^,.]*?) are\b/, '$1 is'],
      [/\b(don't|do not|doesn't|does not|didn't|did not)\b([^.?!,]*) too well\b/gi, '$1$2 very well'], [/\bright (?=(?:sleeve|sock|shoe|glove|pocket|cheek|knee|ankle|elbow|wrist|thumb|lung|wing)s?\b)/gi, 'right-hand '],
      [/\bwould often (?=\w+)/gi, 'often used to '], [/\bbig (?=(?:brother|sister)s?\b)/gi, 'older '], [/\blittle (?=(?:brother|sister)s?\b)/gi, 'younger '], [/\b((?:shiver|trembl|shak|shook|blue|numb|stiff|dead)\w*) with (?:the )?cold(?=[.!?]|$)/gi, '$1 because of coldness'], [/\b((?:shiver|trembl|shak|shook)\w*) with (?=(?:fear|fright|anger|rage|excitement)(?=[.!?]|$))/gi, '$1 because of '],
      // 第39弾の語の使い方（docs/proposals/062）
      [/\b(am|is|are|was|were|'m|'re|be|been|became|become) (?:firmly |quite |absolutely )?convinced\b/gi, '$1 sure'], [/\bcurrently\b/gi, 'now'],
      [/\b(lacks|lacked|lack) (?!of\b)(?=(?:the |any |some )?\w+)/gi, function (m, a, at, all) { return /\b(?:the|a|an|my|your|his|her|our|their|for|of|to|no|any|this|from|by) $/i.test(all.slice(0, at)) ? m : ({ lacks: 'does not have ', lacked: 'did not have ', lack: 'do not have ' })[a.toLowerCase()]; }],
      [/\b(am|is|are|was|were|be|been|'m|'re) faced with\b/gi, function (m, a) { return ({ am: 'face', "'m": ' face', is: 'faces', are: 'face', "'re": ' face', was: 'faced', were: 'faced', be: 'face', been: 'faced' })[a.toLowerCase()]; }],
      [/^(How many|How much|Which|What|Who)((?: (?!of\b)[a-z]+)?) (is|are|was|were) ([a-z]+)\b(?! to\b)( by (?:me|you|him|her|us|them|everyone|everybody|[A-Z]\w+|(?:the|a|an|my|your|his|her|our|their|this|that) \w+)(?=\?))?([^?,]*)\?$/, function (m, w, n, b, v, by, rest) {
        var f = ppOf60(v) && findVerb(v); if (!f || f.form === 'base' || findAdj(v) && !/^(?:loved|broken|closed|opened)$/.test(v) || /^(?:born|made|called|named|supposed|used|going|gone|come|married|lost|based|located|told|given|shown|taught|offered|asked)$/.test(v) || /^(?:How|Which)/.test(w) && !n || w === 'Who' && n || / by\b/.test(rest)) return m;
        var o = { me: 'I', him: 'he', her: 'she', us: 'we', them: 'they' }, s = by ? by.slice(4) : 'someone'; s = o[s] || s;
        return w + n + ' ' + (/^w/.test(b) ? 'did' : /^(?:I|you|we|they)$/.test(s) ? 'do' : 'does') + ' ' + s + ' ' + f.lemma + rest + '?';
      }],
      [/\belected\b/g, 'chose'], [/\bchose (me|you|him|her|us|them|[A-Z]\w+|(?:the|a|my|our|their) \w+) (?=(?:president|chairman|captain|mayor|leader|chairperson|king|queen|prime minister)\b)/g, 'chose $1 as '], [/\ba (?:bar|cake) of soap\b/gi, 'soap'],
      [/\b(water|milk|money|food|time|coffee|tea|bread|rice|sugar|wine|beer|people|students|seats|tickets|nothing|something|anything|much|many|some|any) (is|are|was|were) left(?= in\b| on\b| at\b| for\b|[.?!]|$)/gi, function (m, a, b) { return a + ' ' + ({ is: 'remains', are: 'remain', was: 'remained', were: 'remained' })[b.toLowerCase()]; }],
      [/\b(have|has|had|having|'ve|'s)((?: not|n't| already| just| never| ever)*)( had)? (my|your|his|her|our|their) (breakfast|lunch|dinner|supper)\b/gi, function (m, h, n, hd, p, x) { return hd || !/^(?:have|has|had|having)$/i.test(h) || n ? h + (n || '') + ' eaten ' + p + ' ' + x : ({ have: 'eat', has: 'eats', had: 'ate', having: 'eating' })[h.toLowerCase()] + ' ' + p + ' ' + x; }],
      [/\bby post\b/gi, 'by mail'], [/\bby (hand|credit card)(?=[.?!,]|$)/gi, 'with $1'], [/(\b(?:is|are|was|were|am)|'s|'re|'m) (?:very |highly |really )?motivated\b(?! by)/gi, function (m, a) { return ({ is: 'has', are: 'have', am: 'have', was: 'had', were: 'had', "'s": ' has', "'re": ' have', "'m": ' have' })[a.toLowerCase()] + ' motivation'; }],
      // he'd stolen = he had stolen、he's never told = he has never told
      [/\b(I|you|he|she|it|we|they|who|there|[A-Z]\w+)'d (never |already |just |always |not |ever |only |once )?(\w+)\b/gi, function (m, s, a, v) { return ppOf60(v) && !/^(?:better|rather|like|love|prefer|come|become|run|put|cut|hit|let|set|shut|read|cost|hurt)$/i.test(v) ? s + ' had ' + (a || '') + v : m; }],
      [/\b(he|she|it|[A-Z]\w+)'s (never |already |just |recently |finally )(\w+)\b(?! by\b)(?=( (?:the|an?|my|your|his|her|our|their)\b)?)/gi, function (m, s, a, v, o) { return ppOf60(v) && !/^(?:come|become|run|put|cut|hit|let|set|shut|read|hurt|married|tired|broken|closed|called|located|made|supposed|worried|interested|surprised|excited|pleased|bored|scared|used)$/i.test(o && /^(?:broken|closed|called|made|used)$/i.test(v) ? '' : v) ? s + ' has ' + a + v : m; }],
      [new RegExp("\\b(he|she|it|[A-Z]\\w+)'s (\\w+) (?=" + DET60 + "\\b)", 'gi'), function (m, s, v) { var f = findVerb(v.toLowerCase()); return ppOf60(v) && f && f.form !== 'base' && !/^(?:given|told|shown|offered|taught|paid|asked|called|made|considered|come|become|married|supposed|allowed|scared|used|named|worried|said|believed|known|thought|reported|expected|hoped|feared|decided)$/i.test(v) ? s + ' has ' + v + ' ' : m; }],
      [/\b(he|she|it|[A-Z]\w+)'s gone\b/gi, '$1 has gone'],
      // She sang as she walked・As he was tired
      [/\b[Aa]s ((?:I|he|she|we|they|you|it|[A-Z]\w+|(?:the|my|his|her|our|their) \w+)) (\w+)( \w+)?(?=([^.?!]*))/g, function (m, s, v, n, r, at, all) {
        var f = findVerb(v.toLowerCase()), l = f && f.lemma, C = m.charAt(0) === 'A', nx = (n || '').trim(), lead = at === 0 || /, ?$/.test(all.slice(0, at));
        if (/\b(?:as|such|same|so) (?:\w+ ){0,3}$/i.test(all.slice(0, at)) || /^(?:if|though|soon|long|far|much|many|well|usual)$/i.test(s)) return m;
        if (BE[v.toLowerCase()]) {
          if (/ing$/.test(nx) && findVerb(nx) && findVerb(nx).form === 'ing') return (C ? 'While ' : 'while ') + m.slice(3);
          return lead && nx && (findAdj(nx) || /^(?:very|so|too|not|a|an|only|still|sick|late)$/.test(nx)) && !/^(?:it|you)$/i.test(s) ? (C ? 'Because ' : 'because ') + m.slice(3) : m;
        }
        if (!l || !/^(?:walk|run|sing|speak|grow|get|go|work|listen|wait|watch|drive|drink|eat|cook|dance|enter|arrive|leave|come|open|close|approach|pass|sit|stand|fall|reach|step|turn|start|begin|cross|climb|play|travel)$/.test(l)) return m;
        return (/^(?:enter|arrive|leave|come|open|close|reach|start|begin|step|turn)$/.test(l) ? (C ? 'When ' : 'when ') : (C ? 'While ' : 'while ')) + m.slice(3);
      }],
      // X stands for Y・What does X stand for?
      [/^What (do|does|did) (.+?) stand for\?/i, 'What $1 $2 express?'], [/\b(?<!not |n't |won't )(stands|stood) for (?=["“A-Z]|the |a |an |peace|love|hope)/g, function (m, v) { return v === 'stood' ? 'expressed ' : 'expresses '; }],
      // for the past two weeks = for two weeks
      [/\bfor (?:the )?(?:past|last) (?=(?:\d+|two|three|four|five|six|seven|eight|nine|ten|several|few) (?:second|minute|hour|day|night|week|month|year)s\b)/gi, 'for '],
      [/ for a (very|too) long time(?=[.!?]|$)/gi, ' a $1 long time'],
      // 頭のひとこと: Plus, / To be honest, / Now that S,（docs/proposals/061）
      [/^Plus, (?=\w)/, 'Also, '], [/^In addition, (?=\w)/i, 'Also, '], [/^(?:To be (?:quite |perfectly |completely )?(?:honest|frank)(?: with you)?|To tell (?:you )?the truth|Honestly speaking|Frankly speaking), (?=\w)/i, 'Honestly, '], [/^Strictly speaking, (?=\w)/i, 'Strictly, '], [/^(?:Generally speaking|In general|As a rule), (?=\w)/i, 'Generally, '],
      [/^Now(?: that)? (?=(?:I|you|we|he|she|it|they|the \w+|[A-Z]\w+)(?: |')[^,]+, )(?=that |[^,]*, (?:I|you|we|he|she|it|they|let|what|why|please|there|\w+ing)\b)/, function (m) { return /that/.test(m) ? 'Because ' : m; }],
      [/^No sooner had (.+?) (\w+)(.*?) than (.+)$/i, function (m, s1, v, r, b) { var f = findVerb(v.toLowerCase()); return f ? 'As soon as ' + s1 + ' ' + v + r + ', ' + b : m; }],
      [/^(Yes|No), (?:sir|ma'am|madam)(?=[.!]|,)/i, '$1'], [/^(?:Alright|All right|Okay|OK|Right), (?=\w)/, ''],
      [/^In the first place, (?=\w)/i, 'First, '], [/^In the second place, (?=\w)/i, 'Second, '], [/^In reality, (?=\w)/i, 'Actually, '], [/^Just then,? (?=\w)/i, 'At that time, '], [/^So far,? so good\b/i, 'Everything is good now'],
      [/^Far from (\w+ing)\b([^,]*), (I|you|we|they|he|she|it) (\w+)/i, function (m, v, r, s1, w) { var f = findVerb(v.toLowerCase()), g = findVerb(w.toLowerCase()); return f ? s1.charAt(0).toUpperCase() + s1.slice(1) + (g && g.form === 'past' ? ' did' : /^(he|she|it)$/i.test(s1) ? ' does' : ' do') + ' not ' + f.lemma + r + '. ' + s1.charAt(0).toUpperCase() + s1.slice(1) + ' ' + w : m; }],
      // 会話の短い言い方（docs/proposals/061）
      [/^(?:Okay|OK|Well|Oh|Right|Alright|Yeah|Hmm|Um|Uh), so,? (?=\w)/i, 'So, '], [/^So,? (?=(?:what|where|when|who|why|how|which|is|are|did|do|does|can|could|will|would|have|has|should|let's|please)\b[^?]* )(?!(?:is|are|did|do|does|can|could|will|would|have|has|should) (?:I|you|he|she|it|we|they|(?:my|your|his|her|the|our|their) \w+|[A-Z]\w+)[.!]*$)/i, ''],
      [/^Oh yeah, (?=\w)/i, 'Yes, '], [/^Oh,? (?:really|no|dear|my god|my|well|okay|ok|right|I see), (?=\w)/i, ''], [/^(?:Ladies and gentlemen|Hey guys|Guys|Hi guys|Hey everyone|Everybody|Folks), (?=\w)/i, 'Everyone, '], [/^(?:My |Dear )(?=[A-Z]\w+, )/, ''], [/^(?:Sir|Ma'am|Madam), (?=\w)/i, ''], [/, (?:sir|ma'am|madam)(?=[,.?!])/gi, ''],
      [/^If so, (?=\w)/i, 'In that case, '], [/^If possible, (?=\w)/i, 'If it is possible, '], [/^If (?:you|we) can, (?=[a-z])(?!I |you |we |he |she |they |it )/i, 'If it is possible, '], [/^Until then, (?=\w)/i, 'Until that time, '], [/^(?:As for me|For me|As far as I'm concerned|Me), (?=I\b)/i, ''], [/^Hopefully, (?=\w)/i, 'I hope '], [/^Apparently, (?=\w)/i, 'It seems that '],
      [/^(Wait|Hold on|Listen|Look|Come on|Stop)(?: a (?:minute|moment|second))?, (?=(?:what|where|when|who|why|how|which|is|are|did|do|does|can|could|will|would|have|has|should|I|you|he|she|it|we|they|that|this|there)\b)/i, function (m, a) { return /^(wait|hold|stop)/i.test(a) ? 'Wait. ' : ''; }], [/, nice to meet you\b/i, '. Nice to meet you'], [/^Sounds (good|great|nice|fun|interesting|perfect|fine), (?=\w)/i, 'That sounds $1. '], [/([.,]) see you (tomorrow|later|soon|then|there|tonight|again|next \w+|on \w+)(?=[.!]|$)/i, '. See you $2'],
      [/^(.+), I (?:really |truly |do )?appreciate (?:it|that)(?=[.!]|$)/i, '$1. I am very thankful for that'], [/\bis this seat (?:taken|occupied)\b/gi, 'is someone using this seat'], [/^How come\?/i, 'Why?'], [/^Same here(?=[.!]|$)/i, 'Me too'], [/^No idea(?=[.!]|$)/i, 'I have no idea'], [/\bI(?:'m| am) afraid not(?=[.!]|$)/i, "I don't think so"], [/\bI (?:guess|suppose|believe|think) so(?=[.!,]|$)/i, 'I think that'], [/\bI hope not(?=[.!]|$)/i, 'I hope that is not true'], [/^Is that so\?/i, 'Is that true?'], [/^(?:Please )?calm down(?=[.!,]|$)/i, 'Be calm'], [/^How(?:'s| is) (?:it|everything) going\?/i, 'How are you?'], [/^Shut up(?=[.!,]|$)/i, 'Be quiet'],
      // I am so tired today.・It was that expensive.・such a hot day: 後ろに that のない程度の so = very
      [/^(?!.*\bso (?:that|as)\b)(.*?\b(?:am|is|are|was|were|be|been|feel|feels|felt|look|looks|looked|get|gets|got|seem|seems|seemed|'m|'s|'re|isn't|aren't|wasn't|weren't|not|a?re you|is it|is he|is she|was it|was he|was she|were you|are they|are we)) so (\w+)\b(?! (?:that|as|a|an|much|many|I|you|he|she|we|they|it)\b)(?!.* that (?:I|you|he|she|we|they|it|the|no)\b)/i, function (m, a, w) { return findAdj(w.toLowerCase()) && !/^(?:much|many|far|long|few|little)$/i.test(w) ? a + ' very ' + w : m; }],
      [/^(.*?\b(?!is|was|are|were|am|be|been|do|does|did|not|and|if|or|think|hope|say|said|told)\w+(?: (?:me|him|her|it|us|them|here|there|home))?) so (\w+)(?=[.!?]*$)/i, function (m, a, w) { return findAdv(w.toLowerCase()) && !/^(?:much|many|far|long|few|little|then|now|too|soon)$/i.test(w) && !/^.{0,1}$/.test(a) ? a + ' very ' + w : m; }],
      [/(?<=\b(?!how |why |what |when |where |who |and |but )\w+ ?)\b(is|was|'s|isn't|wasn't|not|are|were|all) that (\w+)(?=[.!?,]|$| (?:today|here|now|yesterday)\b)/gi, function (m, a, w) { return findAdj(w.toLowerCase()) && !findNoun(w.toLowerCase()) && !/^(?:one|much|many|same)$/i.test(w) ? a.replace(/^all$/i, '') + ' very ' + w : m; }],
      [/\bsuch (an?) (\w+) (\w+)(?=[.!?,]|$| (?:today|here|before|again|in|on|at|of)\b)/gi, function (m, a, b, c) { return findAdj(b.toLowerCase()) && findNoun(c.toLowerCase()) ? 'a very ' + b + ' ' + c : m; }],
      // The work is finished.・The milk is gone.・before dark・do without
      [/\b((?:The|My|Your|His|Her|Our|Their|This|That|the|my|your|his|her|our|their|this|that) (?:\w+ )?\w+|It|it|Dinner|Lunch|School|Work|Class) (is|are|was|were|'s) (?:all |already |almost |nearly )?(?:finished|done)(?=[.!?,]|$| (?:now|already|today|yet)\b)/g, function (m, a, b) { return a + (/^(are|were)$/.test(b) ? ' have' : ' has') + (/already/.test(m) ? ' already' : '') + ' ended'; }],
      [/\b(Winter|Spring|Summer|Autumn|Fall|The (?:winter|spring|summer|autumn|rain|storm|party|war|holidays?|pain)) (?:is|are) (?:gone|over)\b/gi, '$1 has ended'], [/\b(I|you|he|she|we|they|He|She|We|They|You|Tom|Mary|[A-Z][a-z]+|(?:my|your|his|her|our|their|My|Your|His|Her|Our|Their) (?:wife|husband|son|daughter|brother|sister|father|mother|friend|friends|boss))(?: is|'s| are|'re| am|'m| was| were) (already )?gone(?=[.!?,]|$| (?:now|already|today)\b)/g, function (m, a, b) { return a + (/^(he|she|tom|mary)$/i.test(a) || /^[A-Z][a-z]+$/.test(a) && !/^(We|They|You)$/.test(a) || / /.test(a) && !/friends$/.test(a) ? ' has ' : ' have ') + (b || '') + 'left'; }],
      [/\b((?:The|My|Your|His|Her|Our|Their|All the|the|my|your|his|her|our|their) (?:\w+ )?\w+)(?: is| are) (?:all )?gone(?=[.!?,]|$| (?:now|already)\b)/g, function (m, a) { return a + (/[^s]s$/.test(a) || /^all/i.test(a) ? ' have' : ' has') + ' disappeared'; }],
      [/\b(before) dark\b/gi, '$1 the night'], [/\bafter dark\b/gi, 'at night'], [/\b(cannot|can't|can not|couldn't) do without\b/gi, function (m, a) { return /^could/i.test(a) ? 'needed' : 'need'; }], [/\b(can|could) do without\b/gi, function (m, a) { return /^could/i.test(a) ? 'did not need' : 'do not need'; }], [/\bdo without\b/gi, 'live without'],
      [/\b(by|on|in|at|to|with|from|for) ((?:the |a |an |my |his |her )?\w+) (or|and) \1 (?=\w)/gi, '$1 $2 $3 '],
      [/\b(bring|brings|brought|take|takes|took|come|came|coming|sing|sang|play|tag)( (?:me|him|her|us|them|it|(?:your|my|his|her|a|the|our|their|some) \w+))? along(?=[.!?,]|$)/gi, '$1$2'], [/\b(shout|shouts|shouted|cry|cried|scream|screamed) out(?=[.!?]|$| (?:in|at|for|to)\b)/gi, '$1'],
      [/\b(train|bus|plane|flight|ship|baby|boat) (?:is|was) due(?: to arrive)? (?=at|on|in|tomorrow|tonight|today|soon|next)/gi, '$1 will arrive '], [/\b(?:due date|deadline)\b/gi, 'deadline'], [/\b((?:the|my|your|his|her|our|this|The|My|Your|His|Her|Our|This) \w+) (is|are|was|were) due (?:on |by |in )?(tomorrow|today|next \w+|\w+day)\b/g, function (m, a, b, c) { return 'The deadline of ' + a.replace(/^[TMYHO]/, function (x) { return x.toLowerCase(); }) + ' ' + (/^w/.test(b) ? 'was' : 'is') + ' ' + c; }],
      [/\b(am|is|are|was|were|be|'m|'s|'re|stay|stayed|keep|kept|lie|lay|lying) (still |wide |not |fully )?awake\b/gi, function (m, a, b) { return { "'m": ' am', "'s": ' is', "'re": ' are', stay: 'do', stayed: 'did', keep: 'do', kept: 'did', lie: 'do', lay: 'did', lying: 'was' }[a.toLowerCase()] ? ({ "'m": ' am', "'s": ' is', "'re": ' are' }[a.toLowerCase()] ? { "'m": ' am', "'s": ' is', "'re": ' are' }[a.toLowerCase()] + (/not/i.test(b || '') ? ' sleeping' : ' not sleeping') : { stay: 'do not sleep', stayed: 'did not sleep', keep: 'do not sleep', kept: 'did not sleep', lie: 'do not sleep', lay: 'did not sleep', lying: 'not sleeping' }[a.toLowerCase()]) : a + (/not/i.test(b || '') ? ' sleeping' : ' not sleeping'); }], [/^(Are|Is|Was|Were) (you|he|she|they|Tom|Mary|the \w+) (?:still )?awake\?/i, function (m, a, b) { return { are: 'Do', is: 'Does', was: 'Did', were: 'Did' }[a.toLowerCase()] + ' ' + b + ' not sleep now?'; }],
      [/\b(lights?|fire|candles?|lamps?) (?:went|go|goes|has gone|have gone) out\b/gi, function (m, a) { return a + (/went/i.test(m) ? ' disappeared' : /gone/i.test(m) ? ' disappeared' : ' disappears'); }], [/\b(talk|talks|talking|talked|speak|speaks|speaking|spoke|shout|shouted|laugh|laughed|sing|sang) (so |too |very )?loud(?=[.!?,]|$)/gi, '$1 $2loudly'], [/\b(sun|moon) (sets|set|setting)\b/gi, function (m, a, b) { return a + { sets: ' sinks', set: ' sank', setting: ' sinking' }[b.toLowerCase()]; }], [/\btable is set\b/gi, 'table is ready'],
      [/^(?:And|But) (?=(?:what|how|where|why|who|when) )/i, ''],
      [/\b(there) (seems?|appears?) to be (no )?/gi, 'it seems that there is $3'], [/\b(there) (seemed|appeared) to be /gi, 'it seemed that there was '], [/\bthere (?:is|are) (?:going|likely|sure|bound) to be\b/gi, 'there will be'], [/\bthere (?:was|were) going to be\b/gi, 'there would be'], [/\bthere(?:'s| is| are)(?: probably)? (?:bound|certain) to be\b/gi, 'there will be'], [/\b(there (?:is|was) (?:not )?)(?:anywhere|nowhere) else to /gi, function (m, a) { return a.replace(/not $/i, '') + 'no other place to '; }], [/\batop\b/gi, 'on top of'],
      [/^Here comes (?:the |our |my )?(\w+)/i, 'The $1 is coming'], [/^(?:Hey|Hi) (?=(?:open|wait|look|come|stop|you|what|where|listen|don't)\b)/i, ''], [/^Thus,? (?=\w)/, 'So '],
      // He stopped to smoke（吸うために止まった）は、stopped smoking（吸うのをやめた）と逆
      [/\b(stop|stops|stopped|stopping) to (?=(\w+)\b)/gi, function (m, a, b) { return findVerb(b.toLowerCase()) ? a + ' in order to ' : m; }],
      [/^(.*?)\b(I|you|he|she|we|they|it|[A-Z][a-z]+) (ends?|ended) up (\w+ing)\b/, function (m, h, a, b, v) { var l = findVerb(v.toLowerCase()); return !l ? m : h + 'in the end ' + a + ' ' + (b === 'ended' ? conjEn(l.lemma, 'past') : b === 'ends' ? conjEn(l.lemma, 's') : l.lemma); }],
      [/^How do you like ([^?]+)\?/i, 'What do you think about $1?'], [/^Either (?:one )?(?:will do|is fine|is okay|is ok)\b/i, 'Both are good'], [/^Little is known about ([^.]+)/i, 'People do not know much about $1'], [/^Nothing is known about ([^.]+)/i, 'Nobody knows about $1'], [/\bthe only one (?=who|that)/gi, 'the only person '], [/^Not a single (?=\w)/i, 'No '], [/\bnot a single\b/gi, 'no'], [/^If only (I|we|he|she|they|you) /i, 'I wish $1 '], [/^What(?:'s| is) it like (\w+ing\b[^?]*)\?/i, 'How is $1?'],
      [/\b(am|is|are|was|were) (?:all )?(?:done|finished|through) with (?=(?:the|my|your|his|her|our|their|this|that|work|school|dinner|lunch|breakfast|homework)\b)/gi, function (m, b) { return /^w/i.test(b) ? 'had finished ' : /^is$/i.test(b) ? 'has finished ' : 'have finished '; }], [/^(?:Are|Is) (you|they|we|he|she|[A-Z][a-z]+) (?:all )?(?:done|finished|through) with (?=\w)/, 'Did $1 finish '],
      [/\b(put|puts|putting) an end to\b/gi, function (m, a) { return { put: 'end', puts: 'ends', putting: 'ending' }[a.toLowerCase()]; }], [/\bmail(ed|s|ing)? (?=(?:the|this|that|these|a|an|my|your|his|her|it)\b)/gi, function (m, a) { return { ed: 'sent ', s: 'sends ', ing: 'sending ' }[a] || 'send '; }],
      [/\bto try (?:on (?!to\b)((?:the|this|that|these|those|a|an|my|your|his|her|some)(?: \w+)? \w+)|(it|this|that|these|those|them) on)(?=[.!?,]|$)/gi, function (m, b, c) { return 'to wear ' + (b || c); }],
      [/\ba (?:large |great |good )?number of (?=\w+)/gi, function (m) { return /^A/.test(m) ? 'Many ' : 'many '; }], [/\bin any case\b/gi, 'anyway'], [/\b(try|tries|tried|trying) (?:on (?!to\b)((?:the|this|that|these|those|a|an|my|your|his|her|some)(?: \w+)? \w+)|(it|this|that|these|those|them) on)(?=[.!?,]|$)/gi, function (m, a, b, c) { return a + ' to wear ' + (b || c); }],
      [/\b(was|were) going to go\b/gi, function (m, b) { return b + ' planning to go'; }],
      [/\bway (?=too\b)/gi, ''], [/\bway (?=(?:better|worse|more|less|bigger|smaller|faster|easier|cheaper|older|younger|\w+er than)\b)/gi, 'much '],
      [/\b(make|makes|made|making) ((?:my|your|his|her|our|their|the|a) (?:son|daughter|wife|husband|mother|father|brother|sister|baby|children|child|friend|friends|kids|dog|cat|family|teacher)) ((?:a|an|some|two|three|new) (?:\w+ )?\w+)(?=[.!?,]|$)/gi, function (m, a, p, o) { var w = o.split(' ').pop().toLowerCase(); return findNoun(w) && !/^(?:happy|sad|angry|cry|laugh|bit|little|lot)$/.test(w) ? a + ' ' + o + ' for ' + p : m; }],
      [/\b(run|runs|ran) against (?=(?:my|your|his|her|our|their|the)\b)/gi, function (m, a) { return (a === 'ran' ? 'was' : a === 'runs' ? 'is' : 'are') + ' against '; }], [/\b(watch|watching|watched) for (?=(?:the|a|an) (?:signal|chance|opportunity|bus|train|taxi|right)\b)/gi, function (m, a) { return a.replace(/watch/i, 'wait') + ' for '; }],
      [/\b(make|makes|made|making) for (?=(?:the|a) (?:\w+ )?(?:door|exit|restaurant|station|house|gate|bus|car|beach|shore|window|stairs|hotel|town|city|hills|sea|coast|bar|kitchen|forest|woods)\b)/gi, function (m, a) { return { make: 'go', makes: 'goes', made: 'went', making: 'going' }[a.toLowerCase()] + ' to '; }],
      [/^All (I|you|we|he|she|they) can do (?:now )?is (?:to )?(?=\w)/i, '$1 can only '], [/^All (I|you|we|he|she|they) (?:have|need|had|needed) to do is (?:to )?(?=\w)/i, function (m, a) { return a + (/^(?:he|she)$/i.test(a) ? ' only needs to ' : ' only need to '); }],
      [/\b(run|runs|ran|running) across (?=(?:the|a|this|that) (?:\w+ )?(?:road|street|river|field|room|lawn|yard|garden|bridge|playground|park|park|floor)\b)/gi, function (m, a) { return { run: 'cross', runs: 'crosses', ran: 'crossed', running: 'crossing' }[a.toLowerCase()] + ' '; }],
      // This book is mine. → iliu pupa pio mi sina（「この本は私だ」と区別する。docs/proposals/061）
      [/\b(That|This|The) (\w+)'s (?=(?:mine|yours|his|hers|ours|theirs)\b)/gi, '$1 $2 is '], [/\bWhose (is|are|was|were) ([^?]+)\?/i, function (m, b, o) { return 'Whose one ' + b + ' ' + o + '?'; }], [/(?<!\bof )\b(mine|yours|ours|theirs|hers)\b(?! (?:truly|sincerely|faithfully|ever))/gi, function (m, a) { var w = { mine: 'my', yours: 'your', ours: 'our', theirs: 'their', hers: 'her' }[a.toLowerCase()]; return (/^[A-Z]/.test(m) ? w.charAt(0).toUpperCase() + w.slice(1) : w) + ' one'; }],
      [/\b(is|are|was|were|than|not|like|be) (his)(?=[.?!,]|$)/gi, '$1 $2 one'], [/^His (?=(?:is|are|was|were)\b)/, 'His one '], [/\b(is|are|was|were|than|not|like|be) ((?:(?:my|your|his|her|our|their|the) )?(?:\w+ )?\w+'s)(?=[.?!,]|$)/g, '$1 $2 one'], [/\b(Is|Are|Was|Were) (this|that|these|those|it) ((?:(?:my|your|his|her|our|their|the) )?\w+'s|his)(?=\?)/g, '$1 $2 $3 one'], [/^([A-Z]\w+'s) (?=(?:is|are|was|were)\b)/, '$1 one '],
      // take off（飛び立つ／脱ぐ）・little（ほとんどない）・keep O waiting・left A for B
      [/\b((?:plane|airplane|aircraft|jet|flight|helicopter|rocket|bird)s?|We|They) (took|takes|take|taking) off\b/g, function (m, a, b) { return a + ' ' + { took: 'departed', takes: 'departs', take: 'depart', taking: 'departing' }[b]; }], [/\b(will|to|is going to) take off (?=(?:at|from|in|on time|soon|late)\b|[.?!]|$)/gi, '$1 depart '],
      [/\b(there (?:is|was)|have|has|had) little (?!(?:boy|girl|child|kid|brother|sister|house|dog|cat|bird|one|town|room|box|to|chance)s?\b)(?=\w+)/gi, '$1 few '], [/(?<!\bto have |\bfor |\bto )\b(keep|keeps|kept|keeping) (me|you|him|her|us|them|[A-Z]\w+) waiting\b/g, function (m, a, b) { return { keep: 'make', keeps: 'makes', kept: 'made', keeping: 'making' }[a] + ' ' + b + ' wait'; }], [/\b(leaves|leave|left) ([A-Z]\w+) for (?=[A-Z]\w+)/g, function (m, a, b) { return { leave: 'depart', leaves: 'departs', left: 'departed' }[a] + ' from ' + b + ' to '; }],
      [/\b(let|lets) ((?:the|my|your|his|her|our) \w+|me|him|her|them|us|it) (in|out)\b/gi, function (m, a, b, c) { return a + ' ' + b + (c === 'in' ? ' come in' : ' go out'); }], [/\bgot ((?:my|your|his|her|our|their) \w+) (?=(?:cut|repaired|fixed|stolen|painted|washed|cleaned|checked|broken)\b)/gi, 'had $1 '],
      [/\b(I|you|he|she|we|they|[A-Z]\w+) had ((my|your|his|her|our|their) \w+) (stolen|broken|damaged|destroyed)\b/g, function (m, a, b, c, d) { return (/^[A-Z]\w/.test(a) ? a + "'s" : c) + ' ' + b.split(' ')[1] + ' was ' + d; }], [/^What's up\?/i, 'What is happening?'], [/^Where have (you|they|we) been\b/i, 'Where did $1 stay'], [/^Where has (he|she|it) been\b/i, 'Where did $1 stay'],
      [/^(Please )?leave (me|him|her|us|them|it|[A-Z]\w+|(?:the|my|your|his|her) \w+) alone\b/i, '$1do not disturb $2'], [/\bLet me be alone\b/, 'Do not disturb me'], [/(\bnot |n't |\bnever |\bstop |\bto |^)bother(ing)? (?=(?:me|you|him|her|us|them)\b)/gi, function (m, p, a) { return p + 'disturb' + (a || '') + ' '; }],
      [/\bsaying (?=(?:that|this|it|so|such|those|anything|something|nothing|sorry|yes|no)\b)/gi, 'telling '], [/\bby all(?=[.!?]|$)/gi, 'by everyone'], [/\b(I|you|he|she|we|they) (do|does|did) (that|this|it) on (?:my|your|his|her|our|their) own\b/gi, '$1 $2 $3 alone'], [/\bon (?:my|your|his|her|our|their) own(?=[.?!,]|$)/gi, 'alone'],
      [/\b(they|we|you|[A-Z]\w+ and [A-Z]\w+) (are|were) (always |often |still |never )?together(?=[.?!,]|$)/g, function (m, a, b, c) { return a + ' ' + (c || '') + (b === 'were' ? 'stayed' : 'stay') + ' together'; }],
      // Which cap is yours?・make good use of
      [/^Which (\w+) (is|are|was|were) (yours|his|hers|mine|ours|theirs|[A-Z]\w+'s|(?:your|his|her|my|our|their)(?= one))(?: one)?\?/i, function (m, n, b, o) { return 'Which is ' + ({ yours: 'your', his: 'his', hers: 'her', mine: 'my', ours: 'our', theirs: 'their' }[o.toLowerCase()] || o) + ' ' + n + '?'; }],
      [/\b(make|makes|made|making) (good|better|full|the best) use of ((?:the |this |that |his |her |their |your |my |our |its )?(?:\w+ )?\w+)(?=[.!?,]|$)/gi, function (m, a, q, o) { return { make: 'use', makes: 'uses', made: 'used', making: 'using' }[a.toLowerCase()] + ' ' + o + ' ' + (/better/i.test(q) ? 'better' : 'well'); }],
      // a few（いくつか）は、few（ほとんどない piue）と分ける
      [/\b(\w+) her a few (more )?(\w+)/gi, function (m, a, q, b) { return a + ' several ' + (q || '') + b + ' to her'; }], [/(?<!\b(?:quite|only|very|just|not) )\ba few\b(?= (?!of\b)\w)/gi, function (m) { return /^A/.test(m) ? 'Several' : 'several'; }], [/\bonly a few\b/gi, function (m) { return /^O/.test(m) ? 'Few' : 'few'; }],
      // 点検 第3回の §5 の型: quite a few（多い）・clear up・spoil・hold a moment・the rest・fortune・Any questions?
      [/\b(?:quite a few|not a few|a good many|quite a number of|a good few)\b/gi, function (m) { return /^[A-Z]/.test(m) ? 'Many' : 'many'; }], [/\b(?:quite a bit of|quite a lot of|not a little)\b/gi, function (m) { return /^[A-Z]/.test(m) ? 'Much' : 'much'; }], [/\bThere (was|were) many\b/gi, 'There $1 many'],
      [/\b((?:the )?(?:sky|weather|it)) (?:has |have )?(?:cleared|clears|clear|clearing) up\b/gi, function (m, a) { return a + (/cleared/i.test(m) ? ' brightened' : / clears/i.test(m) ? ' brightens' : ' brighten'); }], [/\bit (will|would|may|might|should)( soon)? (?:clear|brighten) up\b/gi, 'the sky $1$2 brighten'], [/\bit( has)? brightened\b/gi, 'the sky brightened'],
      [/\b((?:the |this |that )?(?:milk|food|meat|fish|fruit|egg|eggs|soup|cake)) (spoils|spoiled|spoilt|will spoil|has spoiled|has gone bad|went bad|goes bad|has gone off)\b/gi, function (m, a, b) { return a + ' ' + (/will/.test(b) ? 'will rot' : /^(?:spoils|goes)/.test(b) ? 'rots' : 'rotted'); }],
      [/\b(hold|hang) on (?=a |for a |just)/gi, 'wait '], [/\bhold (a|one) (moment|minute|second|sec)\b/gi, 'wait $1 $2'], [/\bhold the line\b/gi, 'wait'], [/^(please,? )?(?:hold|hang) on([,.!]|$)/i, '$1wait$2'],
      [/\b(the) rest of (?:the|his|her|my|your|our|their) (day|night|week|month|year|evening|morning|afternoon|time)\b/gi, 'the remaining time'], [/\bthe rest of (my|his|her|your|our|their) (life|lives)\b/gi, '$1 remaining $2'], [/\bthe rest of (the|my|his|her|your|our|their) (\w+)\b/gi, '$1 remaining $2'], [/\b(eat|ate|eaten|finish|finished|keep|kept|take|took|leave|left|do|did|know|knows|sell|sold) the rest(?=[.!?,]|$| (?:later|tomorrow|for|of (?:it|them)))(?: of (?:it|them))?/gi, '$1 the remaining things'],
      [/\b(make|makes|made|making) (?:a|his|her|their|my) (?:big |large |huge )?fortune\b/gi, function (m, v) { return { make: 'earn', makes: 'earns', made: 'earned', making: 'earning' }[v.toLowerCase()] + ' a lot of money'; }], [/\b(cost|costs|cost me|cost us|cost him|cost her) (?:me |him |her |us )?a fortune\b/gi, function (m, v) { return (/s$/.test(v) && !/us$/.test(v) ? 'is' : 'was') + ' very expensive'; }],
      [/^Any (other |more )?(questions|ideas|problems|comments|news|plans|suggestions|volunteers|brothers or sisters)\?/i, 'Do you have any $1$2?'], [/\bwhat(?:'s| is| was) (?:the matter|wrong) with (?!you\b|him\b|her\b|them\b|me\b|us\b)/gi, 'what happened to '],
      [/\b(order|ordered|orders|ordering) ((?:a|an|some|two|three|four|five|another|the) (?:\w+ )?(?:beers?|pizzas?|coffees?|teas?|cakes?|sandwich(?:es)?|hamburgers?|drinks?|wine|steaks?|salads?|books?|tickets?|juices?|soup|food|meals?|dinner|lunch|glass(?:es)? of \w+|cups? of \w+|bottles? of \w+))\b/gi, function (m, a, b) { return { order: 'make an order for', ordered: 'made an order for', orders: 'makes an order for', ordering: 'making an order for' }[a.toLowerCase()] + ' ' + b; }], [/\b(two|three|four|five|six) (coffees|teas|beers)\b/gi, function (m, a, b) { return a + ' ' + (/beers/i.test(b) ? 'glasses' : 'cups') + ' of ' + b.slice(0, -1).toLowerCase(); }],
      [/^(I|we|he|she|they)(?:'m| am|'re| are| is|'s) (?:so |very |already )?full(?=[.!]|$)/i, function (m, a) { return a + (/^(he|she)$/i.test(a) ? ' has eaten enough' : ' have eaten enough'); }], [/\bto my (\w+), ((?:Mr|Mrs|Ms|Miss|Dr)\.? [A-Z]\w+)/g, 'to my $1 $2'],
      // of・and・out・as で1語だけ残っていた形
      [/\b(speak|speaks|spoke|think|thinks|thought|talk|talks|talked) (?:very |so )?(?:highly|well) of\b/gi, function (m, v) { return /^(spoke|thought|talked)$/i.test(v) ? 'praised' : /s$/i.test(v) ? 'praises' : 'praise'; }], [/\b(make|makes|made|making) (?:little|light) of\b/gi, function (m, v) { return { make: 'ignore', makes: 'ignores', made: 'ignored', making: 'ignoring' }[v.toLowerCase()]; }], [/\b(get|gets|got|getting) the better of\b/gi, function (m, v) { return { get: 'defeat', gets: 'defeats', got: 'defeated', getting: 'defeating' }[v.toLowerCase()]; }],
      [/\bseen (?:very )?little of\b/gi, 'hardly seen'], [/\bexpects? too much of\b/gi, function (m) { return m.replace(/of$/, 'from'); }], [/\b(provide|provides|provided|save|saved) (?:up )?for a rainy day\b/gi, function (m, v) { return /d$/.test(v) ? 'saved money for the future' : 'save money for the future'; }], [/\b(go|goes|went|gone) out of sight\b/gi, function (m, v) { return /^go(es)?$/i.test(v) ? 'disappear' : 'disappeared'; }], [/\bahead of time\b/gi, 'early'], [/^Beware of\b/i, 'Be careful of'], [/\bbeware of\b/gi, 'be careful of'], [/\bwhat (?:will|would) become of\b/gi, 'what will happen to'], [/\bwhat became of\b/gi, 'what happened to'], [/\bout of (here|there)\b(?=[.!?,]|$)/gi, function (m, a, at, src) { return /\b(came|come|comes|went|go|goes|walked|ran) $/i.test(src.slice(0, at)) ? 'from ' + a : m; }], [/\bthe (\w+er) of the two\b/gi, 'the $1 one'],
      [/\b(an?) (\w+) and (?:an? )?(\w+) (\w+)\b/gi, function (m, d, a, b, n) { return findAdj(a.toLowerCase()) && findAdj(b.toLowerCase()) && findNoun(n.toLowerCase()) && !findAdj(n.toLowerCase()) ? d + ' ' + a + ' ' + b + ' ' + n : m; }],
      [/\bfor (hour|day|week|month|year)s and \1s\b/gi, 'for many $1s'], [/\b(?:on and on|over and over|again and again|time and again|over and over again)\b/gi, 'many times'], [/\bon and off\b|\boff and on\b/gi, 'sometimes'], [/\bhere and there\b/gi, 'everywhere'], [/\bboth (this|that) one and (this|that) one\b/gi, 'both $1 and $2'],
      [/\b(pull|pulled|pulls|help|helped|helps|stretch|stretched|burst|try|tried|hold|held|wear|wore) (me|him|her|us|them|(?:the|his|her|my|your|their|a) (?:\w+ )?\w+) out(?=[.!?,]|$| (?:with|on|in|at|for|of)\b)/gi, '$1 $2'], [/\b(pulled|pull|pulls|helped|help|helps|stretched|stretch|try|tried) out (?=(?:the|his|her|my|your|their|a|in|with|at) )/gi, '$1 '], [/\bburst out(?=[.!?]|$)/gi, 'came out suddenly'], [/\btired out\b/gi, 'very tired'],
      [/\b(can't|cannot|couldn't|could not|can|could) make (him|her|it|them|you|this|that) out\b/gi, '$1 understand $2'], [/\b(let|lets) (the|a|my|his|her) secret out\b/gi, function (m, a, b) { return 'told ' + b + ' secret'; }], [/\b(must|may|might) be out(?=[.!?,]|$)/gi, '$1 be not at home'], [/\b(sleep|slept|play|played|sit|sat) out(?=[.!?]|$)/gi, '$1 outside'],
      [/\b((?:The|A|That|This) (?:\w+ )?(?:man|woman|boy|girl|person|child|baby|dog|cat|bird|lady|gentleman|student|teacher)) (\w+ing) ((?:[\w']+ ){0,5}?)(is|was|looks|seems|has|had|will|can) (?=\w)/g, function (m, a, v, o, b) { return findVerb(v.toLowerCase()) && !/\b(?:and|who|that|which|is|was)\b/.test(o) ? a + ' who is ' + v + ' ' + o + b + ' ' : m; }],
      [/\b(?:am|is|are|'m|'s|'re) (?:not )?aware (?:of|that)\b/gi, function (m) { return { "'m": '', "'s": '', "'re": '' }[m.split(' ')[0].toLowerCase()] === undefined ? (/not/.test(m) ? (/^is/i.test(m) ? 'does not know' : 'do not know') : /^is/i.test(m) ? 'knows' : 'know') : (/not/.test(m) ? (/^'s/.test(m) ? ' does not know' : ' do not know') : /^'s/.test(m) ? ' knows' : ' know'); }], [/\b(?:was|were) (not )?aware (?:of|that)\b/gi, function (m, n) { return n ? 'did not know' : 'knew'; }], [/\b(?:became|become|becomes) aware (?:of|that)\b/gi, function (m) { return /became/i.test(m) ? 'noticed' : 'notice'; }],
      [/\b(am|is|are|was|were|'m|'s|'re) determined to\b/gi, function (m, a) { return ({ am: 'have', is: 'has', are: 'have', was: 'had', were: 'had', "'m": ' have', "'s": ' has', "'re": ' have' })[a.toLowerCase()] + ' decided to'; }], [/^(Are|Is) (you|he|she|they) determined to\b/i, function (m, a, b) { return (/^a/i.test(a) ? 'Have ' : 'Has ') + b + ' decided to'; }],
      [/\b(fell|fall|falls|fallen) (?:suddenly )?(sick|ill)\b/gi, function (m, a, b) { return { fell: 'became', fall: 'become', falls: 'becomes', fallen: 'become' }[a.toLowerCase()] + ' ' + b; }], [/\b(remains|remained|stayed|stays) (sick|ill|silent|quiet|calm|open)\b/gi, function (m, a, b) { return (/ed$/i.test(a) ? 'was still ' : 'is still ') + b; }],
      [/\b(?:all year round|all the year round|the year round|all (?:the )?year long)\b/gi, 'all year'], [/\b(go|come) (see|get|buy|help|visit|check|ask|find|meet|eat|play|wash|look)(?= )(?! to\b)/gi, function (m, a, b, at, src) { return /(?:^|to |can |will |'ll |should |must |let's |please |and )$/i.test(src.slice(0, at)) ? a + ' to ' + b : m; }],
      [/\b(is|was|are|were|dressed|dress) in (black|white|red|blue|green|yellow)(?=[.!?,]|$)/gi, function (m, a, c) { return (/^(was|were)$/i.test(a) ? 'wore' : /^are$/i.test(a) ? 'wear' : /^is$/i.test(a) ? 'wears' : a) + ' ' + c + ' clothes'; }], [/\b(man|woman|girl|boy|lady|people) in (black|white|red|blue|green|yellow)\b(?! \w+s\b)/gi, function (m, a, c) { return a + ' who ' + (a === 'people' ? 'wear' : 'wears') + ' ' + c + ' clothes'; }],
      [/\b(tell|told|tells) (me|you|him|her|us|them) so\b/gi, '$1 $2 that'], [/\b(look|looks|looked|looking) (sadly|angrily|coldly|carefully|closely|hard|quickly|happily|kindly|quietly|suspiciously) at (me|him|her|us|them|it|(?:the|my|his|her|a|your) \w+)/gi, '$1 at $3 $2'], [/\b(?:don't|do not) (?:look|work|run) the other way\b/gi, 'do not ignore it'], [/\balong (an?) (\w+) (\w+)\b/gi, 'along the $2 $3'],
      // So do I. / Neither did he.
      [/^(So|Neither|Nor) (?:do|does|did|am|is|are|was|were|can|could|will|would|have|has|should) ((?:my|your|his|her|our|their|the) \w+|[A-Za-z]\w*)(?=[.!]*$)/i, function (m, a, n) { var o = { i: 'Me', he: 'Him', she: 'Her', we: 'Us', they: 'Them' }[n.toLowerCase()] || n.charAt(0).toUpperCase() + n.slice(1); return o + (/^so/i.test(a) ? ' too' : ' neither'); }],
      [/\bme neither(?=[.!]|$)/i, 'Me neither'],
      // I waited (too) long・I've been here (too) long: long が副詞
      [/\b(wait|stay|talk|speak|sleep|live|sit|stand|walk|study|work|watch|run)(s|ed|ing)?( here| there| outside)? (too |very |so )?long(?=[.!?]|$| (?:for|enough|to|because|before|today|yesterday|last)\b)(?! enough)/gi, function (m, v, e, h, d) { return v + (e || '') + (h || '') + (d ? ' a ' : ' for a ') + (d || '').replace(/^so /i, 'very ') + 'long time'; }],
      [/\b(spoke|slept|sat|stood|ran|spoken|studied)( here| there| outside)? (too |very |so )?long(?=[.!?]|$)/gi, function (m, v, h, d) { return v + (h || '') + (d ? ' a ' : ' for a ') + (d || '').replace(/^so /i, 'very ') + 'long time'; }],
      [/\b(take|takes|took|taken) (too |very |so )?long(?=[.!?]|$)/gi, function (m, v, d) { return v + ' a ' + (d || '').replace(/^so /i, 'very ') + 'long time'; }],
      [/\b(I|you|we|they|he|she|it|[A-Z]\w+)((?:'ve|'s| have| has)) been (here|there) (?:for a )?(too |very |so )?long(?: time)?(?=[.!?]|$)/gi, function (m, s, h, w, d) { return s + h + ' been at ' + (/^here/i.test(w) ? 'this' : 'that') + ' place for a ' + (d || '').replace(/^so /i, 'very ') + 'long time'; }],
      [/^Have (you|they|we) been (here|there) (?:for a )?(too |very )?long(?: time)?(?=[?])/i, function (m, s, w, d) { return 'Are ' + s + ' at ' + (/^h/i.test(w) ? 'this' : 'that') + ' place for a ' + (d || '') + 'long time'; }],
      // I've been here since Saturday・for two hours
      [/\b(I|you|we|they|he|she|it|[A-Z]\w+)((?:'ve|'s| have| has)) been (here|there) for (?:the (?:past|last) )?(?=\w+ (?:second|minute|hour|day|night|week|month|year)s?\b)/gi, function (m, s, h, w) { return s + h + ' been at ' + (/here/i.test(w) && !/^t/i.test(w) ? 'this' : 'that') + ' place for '; }],
      [/\b(I|you|we|they)(?:'ve| have) been (here|there) (?=since|for (?!the (?:past|last))|all|too|long)/gi, '$1 am $2 '], [/\b(he|she|it|[A-Z]\w+)(?:'s| has) been (here|there) (?=since|for (?!the (?:past|last))|all|too|long)/gi, '$1 is $2 '], [/\bI am (here|there) (?=since)/g, 'I am $1 '], [/\b(we|you|they) am (?=here|there)/gi, '$1 are '],
      // It is necessary for you to go there
      [/\b(for (?:me|you|him|her|us|them) to (go|come|move|travel|return|walk|run|drive|get)(?: \w+)?) there(?=[.?!]| by| at| in| on|$)/gi, '$1 to that place'], [/\b(for (?:me|you|him|her|us|them) to (?!go|come|move|travel|return|get)\w+(?: \w+)?) there(?=[.?!]|$)/gi, '$1 at that place'],
      // for me to play golf: 名詞にもなる動詞
      [new RegExp('\\b(for (?:me|you|him|her|us|them|[A-Z]\\w+)) to (\\w+)(?= ' + DET60 + '\\b| (?:golf|tennis|baseball|soccer|football|basketball|chess|cards|volleyball)\\b|[.?!]|$)', 'g'), function (m, a, v) { var g = findVerb(v) && findNoun(v) && findVerb(v).form === 'base' ? gerOf(v) : null; return g ? a + ' for ' + g : m; }],
      // go swimming → 泳ぎに行く
      [/\b(go|goes|went|going|gone) (swimming|fishing|shopping|skiing|skating|hiking|camping|hunting|dancing|running|jogging|surfing|climbing|sailing|cycling|walking|sightseeing|drinking|riding|bowling)\b/gi, function (m, g, v) { return findVerb(v) || findNoun(v) ? g + ' for ' + v : m; }],
      // 電話の call
      [/\b(call|calls|called|calling) (?=the (?:police|doctor|hospital|office|station|hotel|fire)|an ambulance|(?:me|you|him|her|us|them)(?:[.?!]|$| every (?:day|night|morning|evening|week|month|year|hour)| (?:last|this) (?:night|week|month|morning|afternoon|evening)| once| twice| on )|(?:my|your|his|her|our|their) (?:mother|father|wife|husband|office|parents|house|boss|lawyer|doctor|friend|sister|brother)(?:[.?!]|$))/gi, function (m, v) { return { call: 'phone', calls: 'phones', called: 'phoned', calling: 'phoning' }[v.toLowerCase()] + ' '; }],
      [/\b(I|[Hh]e|[Ss]he|[Ww]e|[Tt]hey|[Yy]ou|[Ww]ho|[Ss]omeone|[Ss]omebody|[Aa]nyone|(?!What|Is|Was|Are|Were|The|That|This)[A-Z]\w+)((?: (?:already|just|never|have|has|will|did|didn't|can|should|must))*) (call|called)(?=[.?!]|$| (?:yesterday|today|last (?:night|week|month)|this (?:morning|afternoon|evening|week)|again|while|when|from|at \d)\b)/g, function (m, s, a, v) { return s + (a || '') + (/^called$/i.test(v) ? ' phoned' : ' phone'); }], [/\b(am|is|are|was|were|'m|'s|'re) calling (?=from|about|to|because)/gi, '$1 phoning '],
      [/^How(?:'re| are) you (?:doing|getting on|getting along)(?= today|[.?!]|,|$)/i, 'How are you'],
      // My wallet is missing = ない
      [/^(.+?) (is|are|was|were) missing((?: here| from .+)?)(?=[.!?]*$)/i, function (m, a, b, c) { return /^(?:is|are|was|were|what|who|which|something|nothing|anything|i|you|he|she|we|they)\b/i.test(a) ? m : a + (/^w/i.test(b) ? ' did not exist' : /^are$/i.test(b) ? ' do not exist' : ' does not exist') + c.replace(/^ from/, ' in'); }],
      [/\bcarr(y|ies|ied|ying) on (?:with (?=(?:your|the|my|his|her|our|their|this|that|it)\b)|(?=\w+ing\b))/gi, function (m, a) { return ({ y: 'continue', ies: 'continues', ied: 'continued', ying: 'continuing' })[a.toLowerCase()] + ' '; }], [/^Carry on(?=[.!]*$)/i, 'Continue'],
      [/\b(hang|hangs|hung|hanging|cling|clings|clung|clinging|hold|holds|held|holding) on(?:to| to) (?=\w)/gi, function (m, v) { return (/^(hung|clung|held)$/i.test(v) ? 'held' : /s$/i.test(v) ? 'holds' : /ing$/i.test(v) ? 'holding' : 'hold') + ' '; }], [/\bcling(s)? to (?=\w)/gi, 'hold$1 '], [/\bclung to (?=\w)/gi, 'held '],
      // far from a scholar・not a bit tired = 全く〜ない
      [/\b(am|is|are|was|were|'m|'s|'re) far from (?:being )?((?:an? )?(?:\w+ )?\w+)(?=[.!]*$)/gi, function (m, b, x) { var w = x.split(' ').pop().toLowerCase(), n = findNoun(w); return /^(?:the|my|his|her|our|their|your|this|that|here|there|home|[A-Z])/.test(x) || !(findAdj(w) || /^an? /.test(x) && n && (isAnimate([item(n.e.w)]) || /(?:er|or|ist|ian|scholar|genius|fool|expert|hero|saint|success|failure)$/.test(w)) && !/^(?:river|corner|center|tower|border|water)$/.test(w)) ? m : b + ' not ' + x + ' at all'; }],
      [/\b(not|n't) (?:a bit|in the least|the least bit) (\w+)/gi, function (m, a, x) { return findAdj(x) ? a + ' ' + x + ' at all' : m; }],
      [/\b(come|comes|came|arrive|arrived|arrives|get there|got there|be there|make it) (?:in|on) time(?=[.?!,]| for|$)/gi, function (m, v) { return (/^got/i.test(v) ? 'arrived' : /^(get|be|make)/i.test(v) ? 'arrive' : v) + ' on time'; }], [/\b(come|comes|came) on time/gi, function (m, v) { return { come: 'arrive', comes: 'arrives', came: 'arrived' }[v.toLowerCase()] + ' on time'; }],
      [/\b(do not|don't|does not|doesn't|did not|didn't|never) care (?:much |at all |a lot |too much )?for (?=\w)/gi, function (m, a) { return a + ' ' + 'like '; }],
      [/\b(make|makes|made|making) (an? |some )?jokes?\b(?! of)/gi, function (m, v, a) { return { make: 'tell', makes: 'tells', made: 'told', making: 'telling' }[v.toLowerCase()] + ' ' + (a || '') + (/s$/.test(m) ? 'jokes' : 'joke'); }],
      [/^(Will|Would) ((?:this|that|these|those|the|my) ?\w*(?: \w+)?) do\?/i, 'Is $2 enough?'], [/^((?:This|That|It|Either|Any)(?: \w+){0,2})(?:'ll| will) do(?=[.!]*$)/i, '$1 is enough'],
      [/\b(sit|sits|sat|sitting) (?:for )?((?:the|an?|his|her|my|your) (?:\w+ )?(?:exam|exams|examination|test))\b/gi, function (m, v, o) { return { sit: 'take', sits: 'takes', sat: 'took', sitting: 'taking' }[v.toLowerCase()] + ' ' + o; }],
      [/\b(send|sends|sent|hand|hands|handed|turn|turns|turned) in ((?:the|an?|his|her|my|your|our|their|this) (?:\w+ )?(?:reports?|applications?|papers?|homework|forms?|assignments?|resignation|essays?|documents?))\b/gi, function (m, v, o) { return (/^(sent|handed|turned)$/i.test(v) ? 'submitted' : /s$/i.test(v) ? 'submits' : 'submit') + ' ' + o; }],
      // Why is this book loved by young people? → Why do young people love this book?
      [/^(Why|When|Where|How) (is|are|was|were) ((?:the|this|that|these|those|my|your|his|her|our|their) (?:\w+ )?\w+|he|she|it|they|you|I|we|[A-Z]\w+) (\w+) by ((?:(?:the|an?|my|your|his|her|our|their|so|many|young|old|most|some) )*(?!car|train|bus|\d|noon|then|now|hand|mistake|accident)\w+)\?$/i, function (m, w, b, o, v, a) {
        var f = findVerb(v); if (!f || !ppOf60(v)) return m;
        var ob = { he: 'him', she: 'her', they: 'them', i: 'me', we: 'us' }[o.toLowerCase()] || o, pl = /\b(?:people|children|men|women|police)$|[^s]s$/i.test(a);
        return w + ' ' + (/^w/i.test(b) ? 'did' : pl ? 'do' : 'does') + ' ' + a.replace(/^them$/, 'they').replace(/^him$/, 'he') + ' ' + f.lemma + ' ' + ob + '?';
      }],
      // 注意の出ない誤り（続き）
      // The fireman put the fire out: 主語が単数の名詞なら過去（he・Tom と同じ）
      [/^((?:The|My|Your|His|Her|Our|Their|A|An|This|That) (?:\w+ )?)(?!(?:soon|then|quickly|finally|suddenly|also|slowly|carefully|just) )(\w+)( (?:soon|then|quickly|finally|suddenly|also|slowly|carefully|just))? put (on|out|off|away) (?=\w)/, function (m, a, n, d, p) { var f = findNoun(n); return f && !/s$|^(?:people|children|men|women|police|will|did|can|not|to)$/i.test(n) ? a + n + (d || '') + { on: ' wore ', out: ' extinguished ', off: ' postponed ', away: ' tidied ' }[p] : m; }],
      [/^((?:The|My|Your|His|Her|Our|Their|A|An|This|That) (?:\w+ )?)(?!(?:soon|then|quickly|finally|suddenly|also|slowly|carefully|just) )(\w+)( (?:soon|then|quickly|finally|suddenly|also|slowly|carefully|just))? put ((?:the|a|an|my|his|her|its|their) \w+) (on|out|off|away)(?=[.!,]|$| (?:and|before|after|when|because|yesterday|last|with)\b)/, function (m, a, n, d, o, p) { var f = findNoun(n); return f && !/s$|^(?:people|children|men|women|police|will|did|can|not|to)$/i.test(n) && !/ on$/.test(m + ' ') ? a + n + (d || '') + { on: ' wore ', out: ' extinguished ', off: ' postponed ', away: ' tidied ' }[p] + o : m; }],
      [/\bpretty soon\b/gi, 'very soon'], [/(?:'m|'s|'re| am| is| are) going to work (?=hard|harder|late|together|on |for |as |with |here|there|tomorrow|all )/gi, ' will work '], [/\b(is|was|'s) going on (?=in|at|here|there|now|right|\?)/gi, '$1 happening '], [/\b(What(?:'s| is| was)) going on(?=[?!.]*$)/i, '$1 happening'],
      [/\bever been in (?=[A-Z])/g, 'ever been to '], [/^How (\w+ly|fast|hard|well|early|late) ((?:[A-Z]\w+|the \w+|(?:my|your|his|her) \w+) (?!is\b|are\b|was\b|were\b|do\b|does\b|did\b|can\b|will\b)\w+)!$/i, function (m, a, s) { return s.charAt(0).toUpperCase() + s.slice(1) + ' very ' + a + '!'; }],
      [/\b(have|has) (seen|heard|read|known|eaten) nothing of (?=\w)/gi, '$1 not $2 '],
      [/\b(could|can)(?: not|n't|not) help (?:but (\w+)|(\w+ing))\b/gi, function (m, c, v, g) { var f = findVerb((v || g).toLowerCase()); return f && !/^(?:it|you|me|him|her|them|us)$/i.test(v || '') ? c + ' not stop ' + (g || ingOf60(f.lemma)) : m; }],
      [/^It(?:'s| is) up to you to (?=\w)/i, 'You should '], [/\bjust (can't|cannot|can not|couldn't|don't|didn't)\b/gi, '$1'], [/^Won't you (?=come|have|join|sit|help|take|go|stay)/i, 'Will you '],
      [/^What (did|do|does|are|is) (\w+) (go|come|coming|going|do that|say that|do it)( (?:here|there))? for\?/i, function (m, a, s, v, w) { return 'Why ' + a + ' ' + s + ' ' + v + (w || '') + '?'; }], [/^What(?:'s| is) (?:up|wrong|the matter) with (that|this|the) (\w+)\?/i, function (m, d, n) { var f = findNoun(n); return f && !isAnimate([item(f.e.w)]) ? 'What happened to ' + d + ' ' + n + '?' : m; }],
      [/\b(I(?:'d| would) (?:like|love)|I(?:'ll| will| want| hope)|we(?:'ll| will)|you(?:'ll| will)|he(?:'ll| will)|she(?:'ll| will)|they(?:'ll| will))\b([^.?!]*?)(?<!\b(?:in|for|within|after|only|just|about|than)) one day(?=[.!]*$)/i, '$1$2 someday'],
      [/\btell ((?:the |a |my |his |her |your )?\w+(?: \w+)?) from (?=[a-z])/gi, function (m, a, at, all) { return /\b(?:can|can't|cannot|could|couldn't|never|to|you|not)\s*(?:not |never )?$/i.test(all.slice(0, at)) ? 'distinguish ' + a + ' from ' : m; }],
      [/\b(do|did) next(?=[.?!]*$)/gi, '$1 after that'], [/\b(have|has|had) a (?:slight |high )?temperature\b/gi, '$1 a fever'],
      [/^What do you say to (?=\w+ing\b)/i, 'How about '], [/\b(?:make|makes|made|making) (?:my|your|his|her|its|our|their) way (toward|towards|to|through|into) /gi, function (m, p) { return (/^made/i.test(m) ? 'went' : /^makes/i.test(m) ? 'goes' : /^making/i.test(m) ? 'going' : 'go') + ' ' + p.replace(/^towards$/, 'toward') + ' '; }],
      [/\b(have|having|had) (?:a word|words|a talk|a chat) with\b/gi, function (m, v) { return { have: 'talk', having: 'talking', had: 'talked' }[v.toLowerCase()] + ' with'; }], [/\b(is|are|was|were|it's|he's|she's) good for nothing\b/gi, '$1 useless'], [/\b(is|are|was|were|it's|be) (?:of )?no (?:good|use)(?=[.!]*$)/gi, '$1 useless'],
      [/^God (?:only )?knows (?=what|where|when|who|how|why|which|if)/i, 'Nobody knows '], [/\bas long as (?=(?:you|we|I|he|she|they|it) (?!live|lived|like|want|wish|can|could|please|need|stay|stayed)\w+)/gi, 'if '],
      [/^(?:Would|Will|Is) it be (?:OK|okay|all right|alright) if I (\w+) /i, function (m, v) { var f = findVerb(v.toLowerCase()); return f ? 'Can I ' + f.lemma + ' ' : m; }], [/^Is it (?:OK|okay|all right|alright) if I (\w+)\b/i, function (m, v) { var f = findVerb(v.toLowerCase()); return f ? 'Can I ' + f.lemma : m; }],
      [/\b(go|goes|went|walk|walked|drive|drove|run|ran|come|came|travel|traveled) as far as (?=[A-Z]|the )/g, '$1 to '], [/\b(for (?:me|you|him|her|us|them) to (?:go|come|move|travel|return|walk|run|drive|get)) there (immediately|now|at once|today|tomorrow|alone|again|right away)\b/gi, '$1 to that place $2'],
      [/\bput down (?=(?:your|my|his|her|the) (?:name|address|number|phone))/gi, 'write '], [/\b(I|we) should (think|say|imagine) (?=(?:he|she|it|they|that|you|we|I|the|so)\b)/g, '$1 $2 '],
      [/\b(?:do|does) the trick\b/gi, 'be enough'], [/\bshould be enough\b/gi, 'is enough'], [/\blet ((?!me\b|us\b)(?:him|her|them|you|[A-Z]\w+|(?:my|your|his|her|the) \w+)) know(?=[ .!?]|$)(?! that)/g, 'tell $1'],
      [/^How long (have|has) (\w+(?: \w+)?) been (here|there)\?/i, function (m, h, a, w) { return 'How long ' + h + ' ' + a + ' been at ' + (/^t/i.test(w) ? 'that' : 'this') + ' place?'; }],
      [/^There(?:'s| is) (?:little|not much|no) (?:hope|chance) (?:of|that) (\w+?)(?:'s)? (\w+ing)\b/i, function (m, a, v) { var f = findVerb(v.toLowerCase()); return f ? ({ my: 'I', his: 'He', her: 'She', our: 'We', their: 'They', your: 'You' }[a.toLowerCase()] || a) + (/no/i.test(m.slice(0, 14)) ? ' will not ' : ' will probably not ') + f.lemma : m; }],
      [/^Tend to (?=your|the|my)/i, 'Take care of '], [/^That(?:'s| is) about it(?=[.!]*$)/i, 'That is almost all'], [/^So (you(?:'re| are) not)\b/i, 'So, $1']
    ];
    var EN_TEXT48 = [
      [/^There(?: is|'s) no need (?:for you )?to (?=\w)/i, 'You do not need to '], [/^There was no need (?:for you )?to (?=\w)/i, 'You did not need to '],
      // call me Tom・named him Bill・consider him a friend → … as …
      [/\b(call|Call|Consider|calls|called|name|named|names|consider|considers|considered|think|thought|elect|elected|appointed) (me|him|her|us|them|it|myself|himself|herself|(?:my|his|her|our|their|your|the|this) (?:\w+)) (?=((?:an? |the |(?:my|his|our|their|your) )?[A-Za-z]+(?: [a-z]+)?)[.!?,]?$)/, function (m, v, o, r) {
        if (CALL_NOT48.test(r) || /^(?:the|my|his|your|our|their) (?:next|other|same|last|first|following|way|own way|day|night|morning)\b/.test(r)) return m;
        if (o === 'her' && !/^([A-Z]|an? |the |my |his |our |their |your )/.test(r)) return m;   // called her mother
        var last = r.split(' ').pop(), nameLike = /^[A-Z]/.test(r), art = /^(an?|the|my|his|our|their|your) /i.test(r);
        if (!(nameLike || art && findNoun(last.toLowerCase()) || (/^elected$/.test(v) || /^call/.test(v) && /^(me|him|us|them|myself|himself|herself)$/.test(o)) && /^[a-z]+$/.test(r) && findNoun(r) && !findAdv(r) && !findAdj(r))) return m;
        return ({ name: 'call', names: 'calls', named: 'called' }[v] || v) + ' ' + o + ' xas ';
      }],
      [/^(.+?) (is|are|was|were) (?:called|named) (?=((?:an? |the )?["“]?[A-Z]\w+)["”]?[.!?]?$)/, function (m, s, b) { var o = { I: 'me', He: 'him', She: 'her', We: 'us', They: 'them' }[s] || s.replace(/^(The|His|Her|My|This|That|Our|Their|Your|It)\b/, function (x) { return x.toLowerCase(); }); return 'Someone ' + (/^w/.test(b) ? 'called' : 'calls') + ' ' + o + ' xas '; }],
      [/\b(call|calls|called|see|saw|meet|met|visit|visited|tell|told) (me|him|her|us|them|you) (?=(?:Mon|Tues|Wednes|Thurs|Fri|Satur|Sun)day\b)/g, function (m, v, o) { return ({ call: 'phone', calls: 'phones', called: 'phoned' }[v] || v) + ' ' + o + ' on '; }],
      [/^What (do|does|did) (you|they|we|he|she|people|[A-Z]\w+) call ([^?]+?)( in \w+)?\?$/, function (m, a, b, c, d) { return a.charAt(0).toUpperCase() + a.slice(1) + ' ' + b + ' call ' + c + ' xas xwhat' + (d || '') + '?'; }],
      [/^What(?:'s| is| are| was) ([^?]+?) called( in \w+)?\?$/, function (m, c, d) { return 'Does someone call ' + c + ' xas xwhat' + (d || '') + '?'; }],
      // leave: 置いていく・任せる
      [/\b(leave|leaves|left|leaving) (it|this|that|everything|the rest|the matter|(?:the|my|your|his|her) (?:work|job|decision|cooking|matter)) (?:up )?to (?=(?:me|him|her|us|them|you|[A-Z]))/g, function (m, v, o) { return { leave: 'entrust', leaves: 'entrusts', left: 'entrusted', leaving: 'entrusting' }[v] + ' ' + o + ' to '; }],
      [/\bLeave (it|this|that|everything|the rest) (?:up )?to (?=(?:me|him|her|us|them|you)\b)/g, 'Entrust $1 to '],
      [/\b(leave|leaves|left|leaving) ((?:my|your|his|her|our|their|the|an?|some) (?:\w+ )?\w+) (behind|at|on|in|under|there|here)\b(?! (?:monday|tuesday|wednesday|thursday|friday|saturday|sunday|\d|noon|night|$|[.!?,]|once|time|peace|the (?:morning|afternoon|evening|end)|january|february|march|april|may|june|july|august|september|october|november|december|(?:\w+ )?o'clock))/gi, function (m, v, o, p) {
        var n = findNoun(o.toLowerCase().split(' ').pop()), w = v.toLowerCase();
        if (!n || n.e.pos !== 'noun' || /^(house|home|office|room|town|city|country|school|hospital|hotel|station|party|company|building|wife|husband|family|table|meeting|place|lights?|lamps?|tv|television|radio|heater|gas|engine|water)$/i.test(o.split(' ').pop())) return m;
        return (/^L/.test(v) ? 'P' : 'p') + { leave: 'ut', leaves: 'uts', left: 'laced', leaving: 'utting' }[w] + ' ' + o + (p === 'behind' ? ' there' : ' ' + p);
      }],
      [/\b(plan|plans|planned|planning) on (\w+ing)\b/gi, function (m, a, b) { var v = baseOf(b); return v ? a + ' to ' + v : m; }],
      // You won't have to wait = 待つ必要はない（docs/proposals/059）
      [/\b(won't|will not|wouldn't|would not|may not|might not) have to\b/gi, '$1 need to'],
      // 訳の正しさの点検 第2回の誤り（docs/proposals/058）
      [/^No (?:problem|trouble)(?: at all| whatsoever)?, (?=\w)/i, 'No problem. '], [/^No trouble(?: at all| whatsoever)?(?=[.!]*$)/i, 'No problem'],
      [/^(Has|Have|Had) ((?:(?:the|your|his|her|my|our|their|this|that) (?:\w+ )?)?\w+) got (?=(?:an?|any|some|the|my|your|his|her|many|much|enough|no|children|people|money|time|work|\w+[^s]s)\b)/i, function (m, h, s) { return (/^had/i.test(h) ? 'Did ' : /^has/i.test(h) ? 'Does ' : 'Do ') + s + ' have '; }],
      [/\b(something|anything|nothing) (?:is|was|'s) the matter(?: with (me|him|her|us|them|you|[A-Z]\w+|(?:my|your|his|her|the|this) \w+))?(?=[ .?!,]|$)/gi, function (m, a, o) { return a + ' happened' + (o ? ' to ' + o : ''); }],
      [/^(Is|Was) (anything|something) the matter(?: with (me|him|her|us|them|you|[A-Z]\w+|(?:my|your|his|her|the|this) \w+))?(?=\?)/i, function (m, b, a, o) { return 'Did ' + a + ' happen' + (o ? ' to ' + o : ''); }],
      [/^There(?:'s| is) (nothing|something) the matter(?: with (me|him|her|us|them|you|[A-Z]\w+|(?:my|your|his|her|the|this) \w+))?(?=[.!]*$)/i, function (m, a, o) { return a.charAt(0).toUpperCase() + a.slice(1) + ' happened' + (o ? ' to ' + o : ''); }],
      [/^What(?:'s| is) the matter(?: with (\w+))?, (\w+)\?/i, function (m, o, n) { return 'What happened' + (o ? ' to ' + o : '') + ', ' + n + '?'; }],
      [/\ba matter of (?=time|fact|life)/gi, 'a problem of '], [/\b(another|different|other) matter\b/gi, '$1 problem'], [/\b(the|this|that|an? (?:very )?(?:\w+)|these|those|his|her|my|your|our|their|private|personal|serious|important|such) (?<!\b(?:is|was|[Ww]hat's|'s) the )matter(s?)(?= |[.?!,]|$)(?! of fact)/gi, '$1 problem$2'], [/\bmatters (?=of|to discuss)/gi, 'problems '],
      [/\b(is|am|are|was|were|be|been|being|'s|'m|'re) engaged in\b/gi, function (m, b) { return { is: 'works on', "'s": ' works on', was: 'worked on', were: 'worked on', be: 'work on', been: 'worked on', being: 'working on' }[b.toLowerCase()] || (b.charAt(0) === "'" ? ' work on' : 'work on'); }],
      [/\b(order|orders|ordered|ordering) (me|you|him|her|us|them) (an? (?!to\b)\w+(?: \w+)?)(?=[.!?]|$)/gi, function (m, v, o, x) { return ({ order: 'make', orders: 'makes', ordered: 'made', ordering: 'making' })[v.toLowerCase()] + ' an order for ' + x + ' for ' + o; }],
      [/\banother (?:matter|problem)\b(?=[.!]*$)/i, 'a different problem'],
      [/\b(found|find) (me|him|her|them|us|[A-Z]\w+) (crying|sleeping|waiting|reading|working|lying|sitting|standing|playing|running|walking|dancing|singing|smoking|eating|talking)\b/g, function (m, v, o, g) { var S = { me: 'I', him: 'he', her: 'she', them: 'they', us: 'we' }[o] || o; return v + ' that ' + S + ' ' + (v === 'found' ? (/^(them|us)$/.test(o) ? 'were' : 'was') : o === 'me' ? 'am' : /^(them|us)$/.test(o) ? 'are' : 'is') + ' ' + g; }],
      // order: 料理や品物の注文。人に命じるのは olo のまま
      [/\b(order|orders|ordered|ordering) (?=(?:(?:an?|the|some|two|three|four|five|six|another|more|my|our|his|her|this|that|new) )*(?:\w+ )?(?:soup|pizza|coffee|tea|food|book|books|beer|wine|steak|salad|dessert|sandwich|sandwiches|hamburger|hamburgers|meal|dinner|lunch|breakfast|cake|drink|drinks|taxi|pasta|spaghetti|fish|meat|chicken|rice|juice|water|milk|dress|suit|shirt|shoes|clothes|computer|car|desk|chair|sofa|flowers|dish|ice|toast|eggs?|noodles|sushi|ticket|tickets|copy|copies|goods|supplies|parts|gift|present|one|it|them)(?= |[.?!,]|$)(?! to\b))/gi, function (m, v, at, all) { return /\b(?:in|the|an?|this|that|my|your|his|her|our|of|out|your)\s$/i.test(all.slice(0, at)) ? m : ({ order: 'make', orders: 'makes', ordered: 'made', ordering: 'making' })[v.toLowerCase()] + ' an order for '; }],
      // I found the book difficult = 難しいと分かった
      [/\b(find|finds|found) ((?:the|this|that|these|those|his|her|my|your|our|their) \w+|him|her|them|it|me|us|you|[A-Z]\w+) (very |quite |so |too |rather |really |extremely |a little )?(\w+)(?=[.!?]|$| but | and | at first)/g, function (m, v, o, d, a) { if (!findAdj(a.toLowerCase()) || findAdv(a.toLowerCase()) && !/^(easy|hard|difficult)$/.test(a) || findNoun(a.toLowerCase()) && !/^(difficult|easy|empty|cold|safe)$/.test(a) && !d) return m; var pl = /^(these|those)|(?:[^s]s)$/.test(o) || /^(them|us|you)$/.test(o), S = { him: 'he', her: 'she', them: 'they', me: 'I', us: 'we' }[o] || o, past = v === 'found'; return v + ' that ' + S + ' ' + (o === 'me' ? (past ? 'was' : 'am') : past ? (pl ? 'were' : 'was') : pl ? 'are' : 'is') + ' ' + (d || '') + a; }],
      [/\b(find|finds|found) it (very |quite |so |too |rather |really |extremely |a little )?(difficult|easy|hard|impossible|interesting|strange|necessary|useful|fun|dangerous) to\b/g, function (m, v, d, a) { return v + ' that it ' + (v === 'found' ? 'was ' : 'is ') + (d || '') + a + ' to'; }],
      // the board（役員会）・plain（質素な・明らかな）
      [/\b[Tt]he board (?:of (?:directors|trustees|education) )?(?=(?:has |have |will |would |did not |didn't )?(?:approve|approved|decide|decided|vote|voted|agree|agreed|reject|rejected|meet|met|discuss|discussed|accept|accepted|refuse|refused|appoint|appointed|elect|elected|consider|considered)\b)/g, function (m, at) { return (at === 0 ? 'The' : 'the') + ' committee '; }], [/\bboard of (?:directors|trustees|education)\b/gi, 'committee'], [/\bon the board(?= of|[.?!,]|$)/gi, function (m, at, all) { return /\b(?:is|was|am|are|were|be|been|sit|sits|sat|serve|serves|served)\s$/i.test(all.slice(0, at)) && !/\b(?:name|word|words|answer|picture|notice|it)\b/i.test(all.slice(0, at)) ? 'on the committee' : m; }],
      [/\b[Ii]t (is|was) plain (?=that)/g, 'It $1 clear '], [/\bplain (?=(?:food|clothes|dress|meal|meals|house|room|life|style|design|english|language|words|face|girl|woman|man|water|paper|answer|speech|living|people|furniture|cake|bread|yogurt|rice|color|colour)\b)/gi, 'simple '], [/\b(is|are|was|were|looks|looked) (very |rather |quite )?plain(?=[.?!,]|$| and| but)/gi, '$1 $2simple'],
      // No problem at all・No way
      [/^No problem(?: at all| whatsoever)?(?=[.!]*$)/i, 'No problem'], [/^No way(?=[.!]*$)/i, 'Absolutely not'],
      // Have you got a pen?
      [/^Have (you|they|we|I) got (?!to\b)(?=(?:an?|any|some|the|my|your|enough|time|money|\w+s)\b)/i, 'Do $1 have '], [/^Has (he|she|it|\w+) got (?!to\b)(?=(?:an?|any|some|the|my|your|enough|time|money|\w+s)\b)/i, 'Does $1 have '],
      // a couple of days
      [/\ba couple of (?=(?:more )?\w+s\b|people|children)/gi, 'several '], [/\ba couple (?=(?:days|weeks|months|years|hours|minutes|times|things)\b)/gi, 'several '],
      // Why don't you 〜（すすめ）
      [/^Why don't (we) (?=\w)/i, 'Let us '], [/^Why don't you (?=(?:just |all |both )?(?:come|go|join|stay|sit|take|try|ask|call|get|tell|give|let|rest|wait|stop|start|look|turn|buy|leave|talk|write|bring|put|use|relax|lie|open|be|drop|see|say|show|help|check|visit|invite|meet|change|find|wear|make|move|send|apply|consult)\b)([^?]+)\?$/i, 'You should $1.'],
      // none of・any of
      [/^(.*\b(?:I|you|we|they|he|she)) (know|knows|knew|like|likes|liked|want|wants|wanted|have seen|saw|read|bought|met) none of /i, function (m, s, v) { return s + ' ' + ({ know: "don't know", knows: "doesn't know", knew: "didn't know", like: "don't like", likes: "doesn't like", liked: "didn't like", want: "don't want", wants: "doesn't want", wanted: "didn't want", saw: "didn't see", bought: "didn't buy", met: "didn't meet", read: "didn't read" }[v] || "didn't " + v) + ' '; }],
      [/(n't \w+) any of (?=them|us|these|those|the|my|his|her)/gi, '$1 ']
    ];
    var EN_TEXT47 = [
      [/\b(\d{1,2}(?::\d\d)?) ?([ap])\.? ?m\b\.?(?= (?:every|this|in the) (?:morning|afternoon|evening)|\s+(?:tomorrow|yesterday|on|to|and|every|in|for|from|sharp|today)\b|[,?!]|\s*$|$)/gi, function (m, t, ap, at, all) {
        var rest = all.slice(at + m.length), dot = /\.$/.test(m) && !rest.trim() ? '.' : '';
        return t + (/^ (?:every|this|in the) (?:morning|afternoon|evening)/.test(rest) ? '' : ' ' + (/a/i.test(ap) ? 'in the morning' : HOUR_PM(t.split(':')[0]))) + dot;
      }],
      [/^["“](.+?)[,.]?["”] (said|says|asked|answered|replied|cried|shouted) ((?:the |my |his |her )?\w+)\.?$/i, function (m, a, v, who) { return /[?!]$/.test(a) ? m : who + ' ' + v + ', ' + a + '.'; }],
      [/\bso far away\b/gi, 'far away'], [/((?:don't|do not) [^.?!]*?)\bso (?=\w+[.!]?$)/i, '$1very '], [/\b(feel|feels|felt|get|gets|got|makes?|made) ((?:me|him|her|us|them|you) )?so (?=\w+(?:[.!?,]|$))/gi, '$1 $2very '],
      [/\bthat much(?=[.?!]|$)/gi, 'very much'], [/\bnot that (?=(?:far|early|late|big|good|bad|difficult|easy|expensive|hard|old|long)\b)/gi, 'not very '], [/n't that (?=(?:far|early|late|big|good|bad|difficult|easy|expensive|hard|old|long)\b)/gi, "n't very "], [/\b(this|that) (early|far|late)(?=[.?!]|$)/gi, 'so $2'],
      [/\b(any|no) (more|longer) (?=[a-z]+(?:[.?!]| than| of|$))/gi, function (m, a, b) { return a.toLowerCase() === 'any' && b.toLowerCase() === 'more' ? 'more ' : m; }], [/\bany (?:more|longer)(?=[.?!,]|$)/gi, 'anymore'],
      // もう〜ない の there is と、もう を聞く疑問文（docs/proposals/058）
      [/^There (is|are|was|were) no longer (?:any )?(.+?)([.!]*)$/i, function (m, b, x, e) { return 'There ' + b + " not any " + x.replace(/^an? /, '') + ' anymore' + (e || '.'); }], [/^There('s| is| are| was| were) no (.+?) anymore([.!]*)$/i, function (m, b, x, e) { return 'There ' + (b === "'s" ? 'is' : b.trim()) + ' not any ' + x + ' anymore' + (e || '.'); }],
      [/^(Do|Does|Did) ((?:(?:the|your|his|her|my|our|their|this|that) )?[A-Za-z]+) (?!not )(.+?) anymore\?/i, '$1 $2 still $3?'],
      [/\b(try|tries|tried|trying) not to (\w+)/gi, function (m, a, v) { var g = gerOf(v); return g ? { 'try': 'avoid', tries: 'avoids', tried: 'avoided', trying: 'avoiding' }[a.toLowerCase()] + ' ' + g : m; }], [/\b(warn|warned|advised?|begged) (me|you|him|her|us|them|\w+) not to\b/gi, 'told $2 not to'], [/\btold told\b/gi, 'told'],
      [/\b(has|have|had)(?:n't| not) (?=(?:any|enough|the|a|an|much|many|time|money)\b)/gi, function (m, h) { return { has: "doesn't have ", have: "don't have ", had: "didn't have " }[h.toLowerCase()]; }],
      [/\b(what|which|where|who) to (do|say|buy|choose|go|eat|read|wear|believe|call|ask|see) (next|now|then|there|today|tonight)\b(?! \w)/gi, '$1 to $2'], [/\bat a loss (?:about )?(?=what|how|where)/gi, "not sure "], [/\b(have|has|had) no idea (?=what|where|when|how|why|who|if|whether)/gi, function (m, h) { return { have: "don't know ", has: "doesn't know ", had: "didn't know " }[h.toLowerCase()]; }],
      [/^((?:\w+ )?\w+(?: to)?(?: \w+)?) what little\b/i, function (m, a) { return /\b(?:me|him|her|us|them|you)$/i.test(a) ? m : a + ' the little'; }], [/^come what may,?/i, 'Whatever happens,'], [/\banytime you like\b/gi, 'anytime'], [/\b(the|any|every|some) (?!day|way|time|moment|minute|more|harder|sooner|later|better|longer)(\w+) you (\w+)(?=[.?!,]|$| (?:yesterday|today|me|is|was|are|were|last)\b)/gi, function (m, d, n, v) { var f = findVerb(v); return f && f.form !== 'ing' && !BE[v] && !AUX_START[v] && !MODALS[v] && (n === 'one' || findNoun(n)) ? d + ' ' + (n === 'one' ? 'thing' : n) + ' that you ' + v : m; }], [/^(please,? )([a-z]+) (?!the |a |an |my |your |his |her |our |their |this |that |it\b|them\b|me\b|him\b|us\b)(?=[a-z]+(?: [a-z]+)?[.!]?$)/i, function (m, p, w) { w = w.toLowerCase(); var v = findVerb(w); return v && v.form === 'base' && findAdj(w) && w !== 'be' ? p + w + ' the ' : m; }], [/\bborders on\b/gi, 'is next to'], [/^are you for or against (.+)$/i, 'do you agree with $1'], [/\bfor or against\b/gi, 'for'], [/\b(drove|drives|drive) (me|him|her|us|them) to (?=([a-z]+))/gi, function (m, d, o, v) { var f = findVerb(v.toLowerCase()); return f && f.form === 'base' && !findNoun(v.toLowerCase()) || /^attempt$/i.test(v) ? { drove: 'made', drives: 'makes', drive: 'make' }[d.toLowerCase()] + ' ' + o + ' ' : m; }], [/\ba (?:new |fresh )?coat of paint\b/gi, 'paint'], [/\bthe one (?=(?:I|you|he|she|we|they|that|which)\b)/gi, 'the thing '],
      [/^would you mind if I (\w+)(.*)\?$/i, function (m, v, r) { var b = baseOf(v); return b ? 'Can I ' + b + r + '?' : m; }], [/\b(slip(?:ped|s)?) (my|his|her|your|our|their) mind\b/gi, function (m, a, p, at, all) { return m; }], [/\b(?:It|That)(?:'s| has| must've| must have)? (?:completely )?slipped my mind\b/gi, 'I forgot it'], [/\b(keep|bear|kept) (.+?) in mind\b/gi, function (m, a, b) { return (a === 'kept' ? 'remembered ' : 'remember ') + b; }], [/\b(cross|crosses|crossed) (my|his|her|your) mind\b/gi, function (m, a, p) { return (/ed$/.test(a) ? 'came' : 'comes') + ' to ' + { my: 'me', his: 'him', her: 'her', your: 'you' }[p.toLowerCase()]; }], [/\b(came?|comes) to (my|his|her|your) mind\b/gi, function (m, a, p) { return a + ' to ' + { my: 'me', his: 'him', her: 'her', your: 'you' }[p.toLowerCase()]; }],
      [/\b(borrow|buy|bought|need|have|want|wanted|got|get|see|seen|found|find|take|took|choose|chose|make|made|sell|try|owe) (you |me |him |her )?one(?=[.?!,]|$| for| at| in| from| many| on| to| too| as| yesterday| tomorrow| today)/gi, '$1 $2it'],
      [/\bfor good(?=[.?!,]|$)/gi, 'forever'], [/\b(do|does|did|will do|should do) (you|me|him|her|us|them|anyone) (?:any |a lot of |much |some )?good\b/gi, function (m, v, o) { return v.replace(/\bdoes$/i, 'helps').replace(/\bdid$/i, 'helped').replace(/\bdo$/i, 'help') + ' ' + o; }],
      [/\b(suspect|suspected|found|discovered|noticed|realized|feared|admitted|assumed|supposed|heard|learned|maintain|claimed|claim|denied|deny) (?=(?:the |my |his |her |our |their )?[a-z]+ (?:is|was|are|were|had|has|did|would|will|could)\b)(?!that\b|what|who|why|how|where|if|whether|when)/gi, '$1 that '],
      [/\ball about (?=it|them|you|him|her|this|that|us)/gi, 'about '], [/\ball alone\b/gi, 'alone'], [/(?<!at )\ball (?=last (?:week|month|year|night)\b)/gi, ''], [/\ball at once\b/gi, 'suddenly'], [/\bin all(?=[.?!,]|$)/gi, 'in total'], [/\ball through\b/gi, 'through'], [/\ball over the globe\b/gi, 'all over the world'],
      [/\b(glad|happy|pleased|able|ready|willing) to(?=[.!]|$)/gi, '$1'],
      [/\b(look|looks|looked|looking) up at\b/gi, '$1 at'], [/\b(look|looks|looked|looking) (?:down at|out of|out at|around|through) (?=the|my|his|her|a\b|me|him|them|us|you|our|their)/gi, '$1 at '], [/\b(look|looks|looked|looking) up (?=(?:the|a|this|that|his|her|my|every|new|it)\b)/gi, function (m, a) { return a + ' for '; }], [/\blook(ed)? (him|her|me|them) in the (?:face|eye|eyes)\b/gi, function (m, e, o) { return 'look' + (e || '') + ' at ' + { him: 'his', her: 'her', me: 'my', them: 'their' }[o] + ' face'; }],
      [/\bnamed (their|my|our|his|her|the) (\w+) (?=[A-Z])/g, 'called $1 $2 '], [/\b(a|the) (man|boy|girl|guy|woman|dog|cat|town|village|person) (?:named|called) ([A-Z]\w+)/g, '$1 $2 $3'],
      [/\ba lot to do\b/gi, 'a lot of work'], [/\b(nothing|something|anything) to do(?=[.?!]|$)/gi, '$1 to do'], [/\b(teach|taught|show|showed) (me|you|him|her|us|them) to\b/gi, '$1 $2 how to'], [/\bcare to\b/gi, 'want to'], [/\bmake sure (?:that )?you (\w+)/gi, function (m, v) { return baseOf(v) ? 'be sure to ' + v : m; }],
      [/\b(am|is|are|was|were) due to (\w+)/gi, function (m, b, v) { return findVerb(v) && !DETERMINERS[v] && !POSSESSIVES[v] ? (/^w/i.test(b) ? 'was going to ' : 'will ') + v : b + ' because of ' + v; }], [/\bdue to\b/gi, 'because of'],
      [/\b(I|he|she|you|we|they|[A-Z]\w+) (?:was|were) the (first|last) (?:one |person |man |woman |boy |girl )?to (\w+)([^.?!]*)/g, function (m, s, o, v, r) { var p = pastOf(v); return p ? s + ' ' + p + r + ' ' + (o === 'first' ? 'first' : 'last') : m; }],
      [/\b(change|changes|changed|changing) for the (better|worse)\b/gi, function (m, a, b) { return { change: 'become', changes: 'becomes', changed: 'became', changing: 'becoming' }[a.toLowerCase()] + ' ' + b; }], [/\bfrom the (inside|outside)\b/gi, 'from $1'],
      [/\bwithin (?=(?:a|an|one|two|three|four|five|six|seven|eight|nine|ten|\d+|the next|a few) ?[a-z]* ?(?:minutes?|hours?|days?|weeks?|months?|years?))/gi, 'in '], [/\bwithin\b/gi, 'inside'],
      [/\b(expect|expected|expects) to (?=\w+)/gi, function (m, v) { return { expect: 'plan', expected: 'planned', expects: 'plans' }[v.toLowerCase()] + ' to '; }], [/\b(?:am|is|are|'m|'s|'re) dying (?:to|for)\b/gi, function (m) { return m; }], [/\b(I'm|I am) dying to\b/gi, 'I really want to'], [/\b(he's|she's|he is|she is) dying to\b/gi, function (m, a) { return a.slice(0, a.search(/['i ]/)) + ' really wants to'; }],
      [/\b(having said|have said|has said|say|said) so\b/gi, '$1 that'], [/\b(regret|regrets|regretted|deny|denies|denied|remember|remembers|remembered|admitted|for|after|of) having (?:been )?(\w+)/gi, function (m, a, v) { var f = findVerb(v), g = f && /^(pp|past)$/.test(f.form) && !/been/.test(m) ? conjEn(f.lemma, 'ing') : null; return g ? a + ' ' + g : m; }],
      [/\bvery best\b/gi, 'best'], [/\b(?:day by day|day after day)\b/gi, 'gradually'], [/\b(am|is|are|was|were|'m|'re|'s) (?:almost |already )?finished with\b/gi, function (m, a) { return /^'/.test(a) ? m : /^w/i.test(a) ? 'finished' : a.toLowerCase() === 'is' ? 'has finished' : 'have finished'; }], [/\b(I|you|we|they)(?:'m|'re| are| am) finished(?=[.!?]|$)/gi, '$1 have finished'], [/^are you (almost |already )?finished(?: with)?/i, 'Have you $1finished'], [/\b(it|he|she|that)'s (?=(?:almost |already |all )?over(?:[.?!]|$)|stuck|accustomed|finished)/gi, '$1 is '], [/\b(I'm|you're|we're|they're) (?=stuck|accustomed|finished)/gi, function (m, a) { return { i: 'I am ', y: a.slice(0, 3) + ' are ', w: 'we are ', t: 'they are ' }[a.charAt(0).toLowerCase()]; }], [/^(is|are) (.+?) (?:already )?over\?/i, function (m, a, b) { return (/^is/i.test(a) ? 'Has ' : 'Have ') + b + ' ended?'; }], [/\b(is|are|will be) (almost |already |all )?over(?=[.?!,]|$| now| for)/gi, function (m, a, b) { return (/^will/i.test(a) ? 'will ' + (b && !/all/i.test(b) ? b : '') + 'end' : (a.toLowerCase() === 'is' ? 'has ' : 'have ') + (b && !/all/i.test(b) ? b : '') + 'ended'); }], [/\b(was|were) (all )?over(?=[.?!,]|$| when)/gi, 'ended'], [/\b(when|after|until|before|if|because) (the \w+|it|school|winter|summer) has ended/gi, '$1 $2 ends'],
      [/\b(?<!\b(?:a|an|the|loud|my|his|her|their) )(call|calls|called|calling|ask|asks|asked|asking|cry|cried|shout|shouted) (?:out )?(?:(me|him|her|us|them|you|[A-Z]\w+) )?for (?:some |more )?help\b/g, function (m, v, o) { return (/^ask/.test(v) ? v : /ed$/.test(v) ? 'asked' : /ing$/.test(v) ? 'asking' : /s$/.test(v) ? 'asks' : 'ask') + ' ' + (o || 'someone') + ' to help'; }],
      [/(\bnot|n't) so (far|long|much|often)(?=[.?!,]|$)/gi, '$1 very $2'], [/,? (?:so far|until now|up to now)(?=[.?!,]|$)/gi, ' until now'], [/\bmakes? no sense(?: to (?=\w))?/gi, function (m) { return 'has no meaning' + (/to $/.test(m) ? ' for ' : ''); }],
      [/\b(lives?|lived|swims?|swam|runs?|ran|talks?|talked|speaks?|spoke|acts?|acted|works?|worked|sings?|sang|dances?|danced|eats?|ate|behaves?|behaved|cries|cried|loves?|loved|drinks?|drank|sleeps?|slept|fights?|fought) (\w+ )?like (?=(?:a|an|the|my|his|her|your|our|their)\b)/gi, '$1 $2xas '],
      [/\banybody\b/gi, 'anyone'], [/\btowards?\b/gi, 'to'], [/\bbelow (?=(?:the|this|that|my|his|her|our|a)\b)/gi, 'under '], [/\b(don't|doesn't|didn't|do not|does not|did not) (?:much )?care for\b/gi, '$1 like'], [/\bwould you care for (?=(?:some|a|an|another|any)\b)/gi, 'would you like '], [/\bcares? for (?=(?:my|his|her|your|our|their|the|this|him|them|me|us)\b)/gi, 'take care of '],
      [/\b(?:a|an) ((?:good|helpful|small|big|useful|nice) )?piece of (?=[a-z])/gi, '$1some '], [/\b(\w+) pieces? of (?=[a-z])/gi, '$1 '], [/ (?:in|into|to) (?:(?:very )?(?:fine|small|little|tiny) )?pieces\b/gi, ''], [/^(.+?) (?:look|looks|looked) as (?:if|though) /i, function (m, a) { return /ed as/.test(m) ? 'It seemed that ' : 'It seems that '; }],
      [/\b(am|is|are|was|were|'m|'re|'s) (?:sadly |quite |completely )?mistaken\b/gi, '$1 wrong'], [/\btake (?:good )?care not to\b/gi, 'be careful not to'], [/\btake care (?=when|that|with|in|to)/gi, 'be careful '],
      [/\b(?<!the |at |my |his |this |very )last(s|ed)? (?:for )?(?=(?:\d+|two|three|four|five|six|seven|ten|twenty|nearly|almost|about|only|over|more than|a|an|all|several|many|long|until) ?)(?!(?:a|an|all) (?:week|month|year|night))/gi, function (m, e, at, all) { return /(?:the|at|my|his|her|this|our|your|very|come) $/i.test(all.slice(0, at)) ? m : 'continue' + (e === 'ed' ? 'd' : e || '') + ' for '; }], [/\b(did not|didn't|will not|won't|will|would|cannot|can't) last\b/gi, '$1 continue'], [/\blast (saw|met|visited|spoke)\b/gi, '$1'], [/\b(saw|met) (you|him|her|them|me|it) last(?=[.?!]|$)/gi, '$1 $2'],
      [/\b(as|than) (he|she|I|we|they|it|you) used to(?=[.?!,]|$)/g, '$1 $2 used to be'], [/\bas (?!long|much|many|far|well)(\w+) as (?:he|she|I|we|they|you|it) (?:can|could)(?: be)?(?=[.?!,]|$)/g, 'as $1 as possible'], [/\b(?<!\w (?:things|them|it|\w+s) )(as|than) (I|he|she|we|they) (?:am|is|are|was|were|do|does|did|have|has|had)(?=[.?!,]|$)/g, function (m, a, b) { return a + ' ' + { I: 'me', he: 'him', she: 'her', we: 'us', they: 'them' }[b]; }], [/\b(as|than) you (?:are|were|do|did|can|could|have|had)(?=[.?!,]|$)/g, '$1 you'],
      [/^(.+?) (?:was|were) used to (\w+)/i, function (m, a, v) { var f = findVerb(v); return f && f.form === 'base' && !BE[a] && !/^(I|he|she|we|they|you|it)$/i.test(a) ? 'Someone used ' + a.charAt(0).toLowerCase() + a.slice(1) + ' to ' + v : m; }], [/\badvise(d)? (me|him|her|us|them|you) to\b/gi, function (m, d, o) { return (d ? 'told ' : 'tell ') + o + ' to'; }], [/^how about we (\w+)(.*)\?$/i, "Let's $1$2."],
      [/\bdo(?:ing)? (me|him|her|us|them|you) a (?:big )?favou?r\b/gi, 'help $1'], [/\bdid (me|him|her|us|them|you) a (?:big )?favou?r\b/gi, 'helped $1'], [/\bask (?:you a favou?r|a favou?r of you)\b/gi, 'ask you to help me'], [/\bhow (\w+) (it|he|she|you|they|this|that|the \w+) (is|are|was|were)( [^?]*)?!/i, function (m, a, sj, b, r) { return r && findAdj(a.toLowerCase()) ? sj + ' ' + b + ' very ' + a + (r || '') + '!' : m; }],
      [/\b(\w+) made in (?=[A-Z])/g, function (m, a) { return findNoun(a.toLowerCase()) && !BE[a] ? a + ' from ' : m; }], [/\b(concerned) (about|for|over)\b/gi, 'worried about'], [/\b(is|was|are|were) concerned with\b/gi, '$1 about'], [/\b(time|money) to spare\b/gi, 'extra $1'], [/\bspare (?=key|time|money|room|tire|blanket)/gi, 'extra '], [/\b(hear|heard) (my|his|her|your|our) name called\b/gi, '$1 someone call $2 name'], [/\bbefore use\b/gi, 'before using it'],
      [/\bas (?:much|many) as (?:you|he|she|they|I|we) (?:want|like|wanted|liked|please)\b/gi, 'freely'], [/\b(house|place|room|town|city|country|building|village) in which (?=(?:he|she|I|we|they|you|the|my|his|her)\b)/gi, '$1 where '], [/\b(house|place|room) in which to (\w+)/gi, '$1 to $2 in'],
      [/\bfor free\b/gi, 'without money'], [/\b(come|comes|came) running (?=to|with|into|out|toward|back)/gi, function (m, a) { return { come: 'run ', comes: 'runs ', came: 'ran ' }[a.toLowerCase()]; }], [/\b(told|tell) (me|him|her|us|them|you) never to\b/gi, '$1 $2 not to'], [/\bgood-looking\b/gi, 'attractive'], [/\bwithout looking back\b/gi, 'without looking'],
      [/\b(?:was|were) (?:kind|nice|good) enough to (\w+)/gi, function (m, v) { var p = pastOf(v); return p ? 'kindly ' + p : m; }], [/\bhuman beings?\b/gi, 'human'], [/\bhard to come by\b/gi, 'hard to find'], [/ by far(?=[.?!]|$)/gi, ''], [/\bnear by\b/gi, 'nearby'], [/\b(come|comes|came|coming) true\b/gi, function (m, a) { return { come: 'become', comes: 'becomes', came: 'became', coming: 'becoming' }[a.toLowerCase()] + ' true'; }],
      [/\b(are|were) both (\w+)(?=[.?!]|$)/gi, '$1 $2'], [/^(?:there is |there's )?no doubt(?: about it)?(?: that)? (?=\w)/i, 'Certainly, '], [/\bmake haste\b/gi, 'hurry'], [/\bjust as (\w+) as\b/gi, 'as $1 as'], [/^there(?:'s| is) no doubt(?: whatever| at all)? about (it|that)\.?$/i, 'That is certain.'], [/\b(is|are|was|were) in pieces\b/gi, '$1 broken'], [/\bthroughout (?:the )?(year|winter|summer|night|day|spring|fall|autumn|war|week)\b/gi, 'all $1'], [/\bthroughout\b/gi, 'everywhere in'], [/\bconsists? of\b/gi, 'has'], [/\b(?:am|is|are) (?:well )?acquainted with\b/gi, 'know'], [/\b(?:was|were) acquainted with\b/gi, 'knew'], [/\bburst into tears\b|\bburst out crying\b/gi, 'suddenly cried'], [/\bburst into laughter\b|\bburst out laughing\b/gi, 'suddenly laughed'],
      [/\bheard from\b/gi, 'got a letter from'], [/\bhear from\b/gi, 'get a letter from'], [/\bpost (?=(?:this|the|a|my|your|these) (?:letter|card|postcard|package)s?\b)/gi, 'send '], [/\b(caught|catch|catches) up with\b/gi, function (m, a) { return { caught: 'overtook', 'catch': 'overtake', catches: 'overtakes' }[a.toLowerCase()]; }], [/\bdo(es)? away with\b/gi, 'remove'], [/\bdid away with\b/gi, 'removed'], [/\bworn out\b/gi, 'very tired'], [/\beat out\b/gi, 'eat at a restaurant'], [/\bate out\b/gi, 'ate at a restaurant'],
      [/\b(is|are|was|were) located (?=in|on|at|near|by)/gi, '$1 '], [/\b(force|forced|forces) (me|him|her|us|them|you|[A-Z]\w+) to (?=\w)/g, function (m, a, o) { return { force: 'make', forced: 'made', forces: 'makes' }[a] + ' ' + o + ' '; }], [/\bget along (?:well )?with\b/gi, 'be friends with'], [/\bgets along (?:well )?with\b/gi, 'is friends with'], [/\bbe allergic to\b/gi, 'have an allergy to'], [/\b(?:am|are|'m|'re) allergic to\b/gi, ' have an allergy to'], [/\bis allergic to\b/gi, 'has an allergy to'],
      [/\b(\w+ly) and (\w+ly)\b/g, '$1 $2'], [/\bmore and more (?=\w+s\b)/gi, 'more '], [/\baround and around\b/gi, 'around'], [/\babout the same\b/gi, 'almost the same'], [/\bwait and see\b/gi, 'wait'], [/\bby and by\b/gi, 'soon'], [/\bto the point(?=[.?!]|$)/gi, 'clear'], [/\ba (\w+) and a (\w+) (?=\w+)/gi, function (m, x, y) { return findAdj(x) && !findNoun(x) && findAdj(y) ? 'a ' + x + ' and ' + y + ' ' : m; }],
      [/\b(burned|died|dies|dying|sent|send|cleaned|clean|sold) out (?!of|in|to|for)(?=\w|[.?!]|$)/gi, '$1 '], [/\b(burned|died|die|sold|cried) out(?=[.?!]|$)/gi, '$1'], [/\bcried out\b/gi, 'shouted'], [/\b(call|called|calls) out to\b/gi, '$1'], [/\bwiped out\b/gi, 'destroyed'], [/\bcheck out(?=[.?!]|$)/gi, 'leave the hotel'], [/\b(is|are|was|were|'s|'re) out(?= now| today| at the moment|[.?!]|$)/gi, function (m, a) { return a + ' not at home'; }], [/\b(is|are|was|were) out for a walk\b/gi, '$1 taking a walk'],
      [/\bthe same (\w+) as (?=\w)/gi, 'the same $1 to '], [/\bthe same (\w+) to (I|he|she|we|they)(?: (?:do|does|did|have|has|had|am|is|are))?(?=[.?!,]|$)/g, function (m, a, b) { return 'the same ' + a + ' to ' + { I: 'me', he: 'him', she: 'her', we: 'us', they: 'them' }[b]; }], [/\bsuch (an? )?(\w+) as (this|that)\b/gi, 'such $1$2'], [/\bas many (\w+) as (I|he|she|we|they|you)(?: (?:do|does|did|have|has|had))?(?=[.?!,]|$)/g, 'as many $1 as $2'],
      [/\b(regard|regards|regarded|know|knew|known|treat|treated|treats|see|saw|disguised|recognized|consider|considered|accepted|chose|elected|use|used|think of|thought of) (me|him|her|us|them|you|it|himself|herself|[A-Z]\w+|(?:the|this|that|his|her|my) \w+) as (?!if|though|soon|well|long|I |he |she |we |they |you |it )/g, '$1 $2 xas '], [/\b(known|regarded|used|treated) as (?!if|though|soon|well|long)/gi, '$1 xas '],
      [/\b(?:it|It) seems to me that (?=\w)/g, 'I think that '], [/\bas (?!well)(\w+) as ((?:(?:my|her|his|the|your|our|their) \w+)|[A-Z]\w+) (?:is|was|are|were|does|did|do)(?=[.?!]|$)/g, 'as $1 as $2'], [/\b(than) ((?:(?:my|her|his|the|your|our|their) \w+)|[A-Z]\w+) (?:is|was|are|were|does|did|do)(?=[.?!]|$)/g, '$1 $2'], [/^all (?:that )?(you|he|she|they|I) (talks?|thinks?|cares?)(?: about)? (?:about )?is\b/i, function (m, a, v) { return a + ' only ' + v + ' about'; }],
      [/\b(read|reads|change|changed|changes) (my|your|his|her|their) mind\b/gi, function (m, a, b) { return (/^r/i.test(a) ? a + ' ' : a + ' ') + b + ' thought'; }], [/\bon (my|your|his|her|their) mind\b/gi, 'in $1 thought'], [/\b(in|of) (my|your|his|her|their) mind\b/gi, '$1 $2 thought'], [/\bpeace of (?:my |your |his |her )?mind\b/gi, 'peace'],
      [/\b(?:am|is|are|'m|'re|'s) (?:mad|crazy) (?:on|about) (?!me\b)/gi, function (m) { return (/^(is|'s)/i.test(m) ? ' loves ' : ' love '); }], [/  +/g, ' '], [/\bwith ease\b/gi, 'easily'], [/\bill at ease\b/gi, 'uncomfortable'], [/\bat ease\b/gi, 'comfortable'], [/\bwith (?:great )?care\b/gi, 'carefully'], [/\bin haste\b/gi, 'quickly'],
      [/\b(?:am|is|are|'m|'s|'re|get|gets) stuck\b/gi, "cannot move"], [/\b(?:was|were|got) stuck\b/gi, "could not move"], [/\b(be|get|got|am|is|are|was|were|become|became) accustomed to\b/gi, '$1 used to'],
      [/\b(ask|asked|know|knows|knew|tell|told|say|said|explain|explained|understand|see) (me |him |her |us |them |you )?(?:the reason )?why(?=[.?!,]|$)/gi, '$1 $2the reason'],
      [/\b(is|was|are|were|be|been|'s) (?:a lot of|great|much|such|lots of) fun\b/gi, '$1 very enjoyable'], [/\bfor fun\b/gi, 'to enjoy'], [/\b(is|was|are|were) no fun\b/gi, '$1 not enjoyable'], [/^are you for or against (.+)$/i, 'do you agree with $1'], [/\bfor or against\b/gi, 'for'], [/\b(?:rain or shine|now and again)\b/gi, function (m) { return /^now/i.test(m) ? 'sometimes' : 'always'; }],
      [/\bsorry to (?:trouble|bother|disturb) you\b/gi, 'sorry for the trouble'], [/\b(suits?|suited) (you|me|him|her)\b/gi, function (m, a, o) { return (/ed$/.test(a) ? 'looked' : /s$/i.test(a) && a.length > 4 ? 'looks' : 'look') + ' good on ' + o; }], [/^am I boring you\?/i, 'Are you bored?']
    ];
    function enText47(text) {
      return text.split(/(?<=[.?!]["”]?) +(?=["“A-Z])/).map(function (x) { EN_TEXT60.concat(EN_TEXT48, EN_TEXT47).forEach(function (r) { x = x.replace(r[0], r[1]); }); return x; }).join(' ');
    }
    // 頭のひとこと + カンマで文が丸ごと訳せないとき、カンマの後ろだけでも訳す（docs/proposals/061）
    var HEAD_SKIP = /^(?:h+m+|u+m+|u+h+|e+r+m?|gosh|gee|ooh|oops|phew|whew|man|dude|boy|look|listen|look here|well then|now then|right|all right|alright|okay then|ok then|right then|so then|you know|you see|i mean|anyway|whatever|cool|there there|come on|come now|say)$/i;
    var HEAD_NOTE = '」は訳していません（カンマの後ろだけを訳しました）。';
    function unparsed(r) { return !r.logi || r.notes.some(function (n) { return /未対応の文型/.test(n); }); }
    function headFallback(sent) {
      var m = /^(["“]?)(.+?), +(.+)$/.exec(sent.trim());
      if (!m) return null;
      var head = m[2].trim(), rest = m[3].trim(), end = (/[.!?]+["”]?$/.exec(rest) || ['.'])[0], bare = rest.replace(/[.!?]+["”]?$/, ''), hw = head.toLowerCase().split(/\s+/);
      var Rest = rest.charAt(0).toUpperCase() + rest.slice(1), r;
      var good = function (x) { var q = translateEn1(x); return unparsed(q) ? null : q; };
      var full = function (q) { return q && !q.unknown.length && !q.notes.some(function (n) { return /入れられ|訳していません/.test(n); }); };
      if (HEAD_SKIP.test(head)) return good(Rest) && { text: Rest };
      if (/^(?:yeah|yep|yup|yea|aye)$/i.test(head)) return good('Yes, ' + rest) ? { text: 'Yes, ' + rest } : good(Rest) && { text: 'Yes. ' + Rest };
      if (/^(?:nope|nah|no no|no way)$/i.test(head)) return good('No, ' + rest) ? { text: 'No, ' + rest } : good(Rest) && { text: 'No. ' + Rest };
      // 呼びかけの Hi Tom / Hey Mary
      if (/^(?:hi|hey|hello)(?: there)?(?: [A-Z][\w.]*)*$/i.test(head)) { r = /^(\w+)(?: there)? ?(.*)$/i.exec(head); var hi = /^hey/i.test(r[1]) ? '' : 'Hello. ', nm = r[2] ? r[2] + ', ' + rest : ''; return nm && good(nm) ? { text: hi + nm } : good(Rest) && { text: hi + Rest, drop: nm && r[2] }; }
      if (hw.length > 6) return null;
      // 前置詞句・時の語を後ろへ: In the park, children play. / Tomorrow morning, I will call you.
      if (!/^(?:wh|how\b)/i.test(bare) && full(r = good(bare + ' ' + head.charAt(0).toLowerCase() + head.slice(1) + end)) && (PREPS[hw[0]] && !/^far from\b/i.test(head) || findAdv(hw[0]) && !findAdj(hw[0]) || /^(?:this|that|last|next|every|each|one|the|all|some|early|late|tomorrow|yesterday|today|tonight|now)$/.test(hw[0]) && timeNounKind([item((findNoun(hw[hw.length - 1]) || { e: { w: '' } }).e.w)]))) return { text: bare + ' ' + head.charAt(0).toLowerCase() + head.slice(1) + end };
      // Great, let's go. → Great. Let's go.
      if (hw.length <= 3 && (findAdj(hw[hw.length - 1]) && !/^(?:the|a|an|my|your)$/.test(hw[0]) || /^(?:not yet|not now|not really|of course not|yes sir|no sir|no problem|never mind|don't worry|thank you|thanks|sorry|please|welcome|congratulations)\b/i.test(head)) && full(good(head + '.')) && good(Rest)) return { text: head + '. ' + Rest };
      // Tom, Mary and I …（並び）は、頭だけを落とさない
      if (/^[^,]*,? (?:and|or) /.test(rest) && (findNoun(hw[hw.length - 1]) || /^[A-Z]/.test(m[2]) && !findAdv(hw[0]) && hw.length < 3) && !/^(?:I|you|he|she|it|we|they|let's|please|can|do|did|is|are|what|where|who|why|when|how)\b/i.test(rest)) return null;
      return good(Rest) && { text: Rest, drop: head };
    }
    function translateEn(text) {
      // This is my wife, Mary.・my brother, Ken, …: 人を言いかえた名前。呼びかけではない（docs/proposals/061）
      text = text.replace(/\b(my|his|her|our|their) ((?:\w+ )?(?:friend|wife|husband|son|daughter|brother|sister|boss|teacher|father|mother|uncle|aunt|cousin|neighbor|neighbour|colleague|assistant|secretary|student|dog|cat|boyfriend|girlfriend|classmate|roommate|partner|doctor|nephew|niece)), ((?:(?:Mr|Mrs|Ms|Miss|Dr)\.? )?[A-Z][a-z]+)(,(?= )|(?=[.!]*$))/g, function (m, a, b, n) { return /\?\s*$/.test(text) ? m : a + ' ' + b + ' ' + n; });
      text = text.replace(/^(Excuse me|Yes|No|Thank you|Good morning|Good evening|Good afternoon|Good night|Sorry), (?:sir|ma'am|madam)(?=[,.?!])/i, '$1').replace(/^(Excuse me), (\w)/i, function (m, a, b) { return a + '. ' + b.toUpperCase(); });
      var r = translateEn1(text);
      if (!/,/.test(text) || !unparsed(r)) return r;
      var drops = [], hit = false;
      var out = (text.replace(/\s+/g, ' ').match(/(?:\b(?:Mr|Mrs|Ms|Dr|Mt|St)\.|[^.!?])+[.!?]*["”]?/g) || []).map(function (s) {
        if (!/,/.test(s) || !unparsed(translateEn1(s))) return s;
        var f = headFallback(enText47(s)) || headFallback(s);
        if (!f) return s;
        hit = true;
        if (f.drop) drops.push(f.drop);
        return f.text;
      }).join(' ');
      if (!hit) return r;
      r = translateEn1(out);
      drops.forEach(function (d) { r.notes.push('「' + d + HEAD_NOTE); });
      return r;
    }
    function translateEn1(text) {
      text = enText47(text);
      text = text.replace(/, so shall we ([^?]*)\?/i, ", so let's $1.");
      var notes = [];
      var made = [];
      text = text.replace(/\b(\d{1,2}):00\b/g, "$1 o'clock").replace(/\b(\d{1,2}):(\d{2})\b/g, "$1 o'clock $2 xminute");
      text = text.replace(/\bMt\.?\s+(?=[A-Z])/g, '');
      text = markNames(text, made);
      if (made.length) notes.push('表にない名前を、つづりから Logi の音にしました: ' + dedupe(made).join('、'));
      var parts = [];
      var sentences = text.replace(/\s+/g, ' ').match(/[^.!?]+[.!?]?/g) || [];
      sentences.forEach(function (s) {
        var trimmed = s.trim().replace(/^["“”\s]+|["“”\s]+$/g, '');
        if (!/[A-Za-z0-9]/.test(trimmed)) return;
        var question = /\?$/.test(trimmed);
        var body = trimmed.replace(/[.!?]+$/, '');
        if (!inFragment && (!question || /^who /i.test(body)) && (/ as (?:many|much) [a-z ]+ as /i.test(body) || / (?:has|have|had|got|reads?|ate|eats?|made|makes?|won|sold|bought) the most [a-z]+(?: (?:in|of|at) .+)?$/i.test(body))) {
          var amR = fragmentEn(body);
          if (amR) { parts.push([{ fragment: amR.items, notes: notes, question: question }]); return; }
        }
        var absorbed = [];
        var tokens = rewriteEnChange(rewriteEnFraction(rewriteEnComparison(rewriteEnCalendar(rewriteEnBounds(expandContractions(body).replace(/%/g, ' percent').toLowerCase().match(/[a-z]+|[0-9]+|,/g) || [], absorbed)))));
        tokens = rewriteEnPhrases(rewriteEnIdiom(addThat(tokens, absorbed), absorbed), question, absorbed);
        if (tokens.length === 1 && tokens[0] === 'of course' && findAdv('of course')) { parts.push([{ fragment: [item(findAdv('of course').w)], notes: notes }]); return; }
        var calleeEn = function (w) { if (/^(sir|madam|guys|kids|everyone|everybody)$/.test(w)) return /^every/.test(w) ? 'ewa' : null; var cn = findNoun(w); return cn && !cn.plural && (/^(person|family|sound)$/.test(cn.e.name) || /^(mom|mother|dad|father|doctor|son|darling|honey|boy|officer|professor|mama|papa|daddy|mommy)$/.test(w) && isAnimate([item(cn.e.w)])) ? cn.e.w : null; };
        // 日常のあいさつ（docs/proposals/005）: Good morning / Good night / Sorry / Excuse me / Thanks
        var greetKey = tokens.join(' ');
        var greet = !question && EN_GREETING[greetKey];
        var ynG = !question && /^(yes|no) ,? ?(.+)$/.exec(greetKey);
        if (ynG && EN_GREETING[ynG[2]]) { parts.push([{ fragment: EN_GREETING[ynG[2]].map(function (w) { return item(w); }), notes: notes, answer: ynG[1] === 'yes' ? 'jesu' : 'no' }]); return; }
        // Good morning, Tom. / Everyone, good evening.（docs/proposals/061）
        var cg = !question && tokens.length > 2 && (tokens.indexOf(',') === 1 ? [tokens[0], tokens.slice(2)] : tokens.indexOf(',') === tokens.length - 2 ? [tokens[tokens.length - 1], tokens.slice(0, -2)] : null);
        if (cg && EN_GREETING[cg[1].join(' ')] && calleeEn(cg[0])) { parts.push([{ fragment: EN_GREETING[cg[1].join(' ')].map(function (w) { return item(w); }), notes: notes, imperative: !!EN_GREETING_IMP[cg[1].join(' ')], call: [item(calleeEn(cg[0]))] }]); return; }
        if (greet) { parts.push([{ fragment: greet.map(function (w) { return item(w); }), notes: notes, imperative: !!EN_GREETING_IMP[greetKey] }]); return; }
        if (GREETING_Q[greetKey]) { parts.push([{ fragment: GREETING_Q[greetKey].map(function (w) { return item(w); }), notes: notes, question: true }]); return; }
        // 感動詞は訳さない。呼びかけ（Tom, come here. / I'm busy, Tom.）は文頭に置く（docs/proposals/032）
        while (tokens.length > 2 && /^(hey|oh|ah|well|wow|gee|say|ok|okay|so|now)$/.test(tokens[0]) && tokens[1] === ',') { absorbed.push(tokens[0]); tokens = tokens.slice(2); }
        if (tokens.length > 3 && tokens[0] === 'well' && tokens[1] === 'then' && tokens[2] === ',') absorbed.push('well', 'then'), tokens = tokens.slice(3);
        var callEn = null;
        var tL = tokens.length;
        if (tL > 3 && tokens[1] === ',' && calleeEn(tokens[0]) && tokens.indexOf(',', 2) < 0 && !(tokens[3] === 'and' || tokens[2] === 'and')) { callEn = calleeEn(tokens[0]); absorbed.push(tokens[0], callEn.toLowerCase()); if (own(NAME_BY_KEY, tokens[0])) absorbed.push.apply(absorbed, NAME_BY_KEY[tokens[0]].en.map(function (x) { return x.toLowerCase(); })); tokens = tokens.slice(2); }
        else if ((tL > 3 || tL === 3 && findVerb(tokens[0])) && tokens[tL - 2] === ',' && calleeEn(tokens[tL - 1]) && tokens.indexOf(',') === tL - 2) { callEn = calleeEn(tokens[tL - 1]); absorbed.push(tokens[tL - 1], callEn.toLowerCase()); if (own(NAME_BY_KEY, tokens[tL - 1])) absorbed.push.apply(absorbed, NAME_BY_KEY[tokens[tL - 1]].en.map(function (x) { return x.toLowerCase(); })); tokens = tokens.slice(0, tL - 2); }
        // they all came → all of them came
        if (/^(they|we|you)$/.test(tokens[0]) && /^(all|both)$/.test(tokens[1]) && tokens.length > 2) tokens = [tokens[1], 'of', { they: 'them', we: 'us', you: 'you' }[tokens[0]]].concat(tokens.slice(2));
        // Sorry, I'm late → moke, …（docs/proposals/032）
        var sorryW = null;
        if (tokens[0] === 'sorry' && tokens.length > 2 && byW.moke) {
          var sk0 = 1;
          while (tokens[sk0] === ',' || tokens[sk0] === 'but') sk0++;
          if (sk0 > 1 && clauseStartsAt(tokens, sk0)) { sorryW = 'moke'; if (tokens[1] === 'but' || tokens[2] === 'but') absorbed.push('but'); absorbed.push('sorry'); tokens = tokens.slice(sk0); }
        }
        // 感嘆文: How kind you are! / What a beautiful flower (it is)! → peli + 形容詞（docs/proposals/032）
        var exclaim = null;
        if (/!$/.test(trimmed) && (tokens[0] === 'how' || tokens[0] === 'what') && tokens.length > 1 && !AUX_START[tokens[1]]) {
          var xt = tokens.slice(1), xm;
          if (tokens[0] === 'how' && (findAdj(xt[0]) || findAdv(xt[0]))) {
            if (xt[1] === 'of' && xt.length === 3) { var xs = { you: 'you', him: 'he', her: 'she', them: 'they' }[xt[2]] || xt[2]; exclaim = [xs, xs === 'he' || xs === 'she' ? 'is' : 'are', 'very', xt[0]]; }
            else if (xt.length > 2 && BE[xt[xt.length - 1]]) exclaim = xt.slice(1).concat(['very', xt[0]]);
            else if (xt.length > 2 && clauseStartsAt(xt, 1)) exclaim = xt.slice(1).concat(['very', xt[0]]);
          } else if (tokens[0] === 'what') {
            var xa = xt[0] === 'a' || xt[0] === 'an' ? 1 : 0, xc = new Cursor(xt), xn = parseNP(xc, { notes: [], inv: true });
            var xh = findAdj(xt[xa]) ? xt.slice(0, xa).concat(['very'], xt.slice(xa, xc.i)) : xt.slice(0, xc.i);
            if (xn && !xc.more()) xm = xh;
            else if (xn && BE[xt[xt.length - 1]] && clauseStartsAt(xt, xc.i)) exclaim = xt.slice(xc.i).concat(xh);
            else if (xn && clauseStartsAt(xt, xc.i)) exclaim = xt.slice(xc.i).concat(xh);
            if (xm) { var xf = parseNP(new Cursor(xm), { notes: notes }); if (xf) { parts.push([{ fragment: xf.items, notes: notes, imperative: true }]); return; } }
          }
          if (exclaim) { absorbed.push(tokens[0]); tokens = exclaim; }
        }
        // 文頭の Yes / No / Hello / Goodbye / Please: jesu / no / kelosu / kupaju / pilisu を先頭に置く
        var answer = null;
        var lead = EN_INTERJ[tokens[0]];
        if (lead && (tokens.length === 1 || tokens[1] === ',' || tokens[0] === 'please')) {
          answer = lead;
          tokens = tokens.slice(tokens[1] === ',' ? 2 : 1);
        } else if (tokens.length > 2 && tokens[tokens.length - 1] === 'please' && tokens[tokens.length - 2] === ',') {
          answer = EN_INTERJ.please;   // 文末の ", please" も文頭に置く
          tokens = tokens.slice(0, -2);
        }
        if (answer && !tokens.length) { parts.push([{ fragment: [item(answer)], notes: notes }]); return; }
        // 間接疑問の if は「かどうか」（条件の if ではない）: ask/know/wonder/remember/forget のあとの if → whether
        tokens = tokens.map(function (w, ti) {
          return w === 'if' && ti > 0 && /^(asks?|asked|knows?|knew|wonders?|wondered|remembers?|remembered|forgets?|forgot|checks?|checked|see)$/.test(tokens[ti - 1]) || w === 'if' && ti > 1 && /^(me|him|her|us|them)$/.test(tokens[ti - 1]) && /^(tell|tells|told|ask|asks|asked)$/.test(tokens[ti - 2]) ? 'whether'
            : w === 'when' && ti > 0 && tokens[ti + 1] && (/^(knows?|wonders?|wondered|decide|decided|check)$/.test(tokens[ti - 1]) && !(ti > 2 && tokens[ti - 3] === 'let') || tokens[ti - 1] === 'sure' && tokens[ti - 2] === 'not') ? 'xwhen' : w;
        });
        // 平叙文の許可・禁止・不要（docs/proposals/006）: You may → can、You may not → must not、do not have to / need not → do not need to（no nijo。docs/proposals/059）
        if (!question) {
          var enOut = [];
          for (var ti = 0; ti < tokens.length; ti++) {
            var w0 = tokens[ti], w1 = tokens[ti + 1], w2 = tokens[ti + 2], w3 = tokens[ti + 3];
            if (w0 === 'you' && w1 === 'may' && w2 === 'not') { enOut.push('you', 'must', 'not'); ti += 2; }
            else if (w0 === 'you' && w1 === 'may') { enOut.push('you', 'can'); ti += 1; }
            else if ((w0 === 'do' || w0 === 'does') && w1 === 'not' && w2 === 'have' && w3 === 'to') { enOut.push(w0, 'not', 'need', 'to'); ti += 3; }
            // did not have to → no nijo（kani pasu no は「できなかった」と同じ形になる。docs/proposals/049）
            else if (w0 === 'did' && w1 === 'not' && w2 === 'have' && w3 === 'to') { enOut.push('did', 'not', 'need', 'to'); ti += 3; }
            else if (w0 === 'need' && w1 === 'not' && w2 === 'have' && w3 && findVerb(w3) && (/^(pp|past)$/.test(findVerb(w3).form) || /^(come|become|run|put|cut|hit|hurt|let|read|set|shut)$/.test(w3))) { enOut.push('did', 'not', 'need', 'to', findVerb(w3).lemma); ti += 3; }   // needn't have taken = 取る必要はなかった
            else if (w0 === 'need' && w1 === 'not' && w2 !== 'to') { enOut.push('do', 'not', 'need', 'to'); ti += 1; }
            else enOut.push(w0);
          }
          tokens = enOut;
        }
        // 疑問での許可・依頼・申し出（docs/proposals/004）: May I / Could I / Could you / Shall I
        if (question) {
          var t0 = tokens[0], t1 = tokens[1];
          if (t0 === 'may' && (t1 === 'i' || t1 === 'we')) tokens = ['can'].concat(tokens.slice(1));
          else if (t0 === 'could' && (t1 === 'i' || t1 === 'you' || t1 === 'we')) tokens = ['can'].concat(tokens.slice(1));
          else if (t0 === 'would' && t1 === 'you' && tokens[2] === 'please') tokens = ['can'].concat(tokens.slice(1));
          else if (t0 === 'shall' && (t1 === 'i' || t1 === 'we')) tokens = ['should'].concat(tokens.slice(1));
          // Can you please … / Could you please … は、文頭に pilisu
          if (tokens[0] === 'can' && tokens[1] === 'you' && tokens[2] === 'please') {
            tokens = tokens.slice(0, 2).concat(tokens.slice(3));
            if (!answer) answer = EN_INTERJ.please;
          }
        }
        // 勧誘 Let's … / Let us … は、we を主語にした命令の形。Thank you は I thank you（命令ではない）
        var hort = false;
        var notesBefore = notes.length;
        if (tokens[0] === 'let' && (tokens[1] === 'us' || tokens[1] === 's')) { hort = true; tokens = ['we'].concat(tokens.slice(2)); }
        else if (tokens[0] === 'thank' && tokens[1] === 'you') tokens = ['i'].concat(tokens);
        if (absorbed.hort) hort = true;
        var impTail = false;
        // It is true that he came. → li pio tulue ta li pasu komo ta（It is a pity that … と同じ形。docs/proposals/045）
        var itT = tokens[0] === 'it' && BE[tokens[1]] || question && BE[tokens[0]] && tokens[1] === 'it' ? tokens.indexOf('that') : -1;
        if (itT < 0 && (tokens[0] === 'it' && BE[tokens[1]] || question && BE[tokens[0]] && tokens[1] === 'it')) for (var itK = 3; itK <= 4 && itT < 0; itK++) if (findAdj(tokens[itK - 1] || '') && PRONOUNS[tokens[itK]] && clauseStartsAt(tokens, itK)) itT = -itK;
        var itP = Math.abs(itT);
        if (itT !== -1 && itP >= 3 && itP <= 6 && findAdj(tokens[itP - 1]) && !tokens.slice(0, itP).some(function (w) { return /^(so|too|such|just|only)$/.test(w); }) && clauseStartsAt(tokens, itT > 0 ? itP + 1 : itP) && tokens.indexOf(',') < 0) {
          var itN = notes.length, itL = translateEnTokens(tokens.slice(0, itP), question, notes, {}), itR = itL && itL.complement && translateEnTokens(tokens.slice(itT > 0 ? itP + 1 : itP), false, notes, {});
          if (itR && itR.verb && itR.subject) {
            itL.complement = itL.complement.concat([item('ta')], generate(itR), [item('ta')]);
            if (answer) itL.answer = answer;
            var itLost = missingEn(expandContractions(body).toLowerCase().match(/[a-z]+/g) || [], [itL]).filter(function (t) { return absorbed.indexOf(t) < 0 && t !== 'that'; });
            if (itLost.length) notes.push(dropNote(dedupe(itLost)));
            parts.push([itL]);
            return;
          }
          notes.length = itN;
        }
        var segs = (!question && splitNotOnly(tokens)) || splitEn(tokens, question);
        var multi = segs.length > 1;
        var qSeen = false;
        // I think it would rain: would は think の中の節のもの（docs/proposals/060）
        segs.forEach(function (sg) { var w = sg.tokens.indexOf('would'), v = sg.tokens.findIndex(function (x) { return /^(think|thinks|believe|believes|guess|suppose|doubt|doubts|imagine)$/.test(x); }); if (v > 0 && w > v) sg.innerWould = true; });
        var hyp = segs.some(function (sg) { return sg.hyp || (sg.tokens.indexOf('would') >= 0 && !sg.innerWould && !/^(wish|wishes|wished)$/.test(sg.tokens[1] || '')) || (sg.tokens.indexOf('could') >= 0 && segs.some(function (x) { return x.sub === 'ipu'; })); });
        var irs = [];
        var prevSubject = null;
        var failed = false;
        segs.forEach(function (sg, idx) {
          // 動詞の省略: we will go but he will not → he will not go
          var st = sg.tokens, sl = st.length;
          if (idx > 0 && sl > 1 && sl < 5 && (AUX_START[st[sl - 1]] || MODALS[st[sl - 1]] || (st[sl - 1] === 'not' && (AUX_START[st[sl - 2]] || MODALS[st[sl - 2]]))) && !BE[st[sl - 1]] && !BE[st[sl - 2]] && !st.slice(1, sl).some(function (w) { return findVerb(w) && !AUX_START[w] && !MODALS[w]; })) {
            var pt = segs[idx - 1].tokens;
            for (var pv = 1; pv < pt.length; pv++) { var fv = (!AUX_START[pt[pv]] || /^(have|has|had)$/.test(pt[pv]) && pt[pv + 1] && (startsNP(pt[pv + 1]) || findNoun(pt[pv + 1]) && !findVerb(pt[pv + 1]))) && !BE[pt[pv]] && !MODALS[pt[pv]] && !DETERMINERS[pt[pv - 1]] && !POSSESSIVES[pt[pv - 1]] ? findVerb(pt[pv]) : null; if (fv) { sg.tokens = st.concat([fv.lemma], pt.slice(pv + 1)); break; } }
          }
          // If it rains, will you stay? / Will you stay if it rains? は、主節だけを疑問文として読む（docs/proposals/033）
          var qSeg = question && multi && !sg.sub && (AUX_START[st[0]] || BE[st[0]] || MODALS[st[0]] || WH[st[0]]);
          if (qSeg) qSeen = true;
          // If you are tired, go to bed: 従属節のあとの、主語のない原形は命令
          // want to eat and sleep: 動名詞を e で並べて、前の節の終わりに置く。have to・going to は、前の節の形をくり返す（docs/proposals/042）
          if (sg.share && irs.length) {
            var pIr = irs[irs.length - 1], hasG = generate(pIr).some(function (x) { return x.gerund === sg.share.v1; });
            if (hasG) {
              var tIr = translateEnTokens(['i'].concat(sg.share.rest), false, notes, {});
              if (tIr && tIr.verb && !tIr.neg) {
                var tV = item(tIr.verb + 'na', { gerund: tIr.verb }); delete tIr.subject; tIr.verb = null; tIr.verbItem = tV; tIr.tense = null; tIr.aspect = null;
                pIr.extra = (pIr.extra || []).concat([item(sg.conn || 'e')], generate(tIr)); if (question && idx === segs.length - 1) pIr.question = true; return;
              }
            }
            sg.tokens = sg.share.tokens; sg.verbFirst = false;
          }
          var impSeg = idx > 0 && !question && !hort && !sg.sub && !sg.conn && segs[idx - 1].sub && (baseVerb(sg.tokens[0]) && !startsNP(sg.tokens[0]) || sg.tokens[0] === 'do' || baseVerb(sg.tokens[0]) && !DETERMINERS[sg.tokens[0]] && sg.tokens[1] && (DETERMINERS[sg.tokens[1]] || POSSESSIVES[sg.tokens[1]] || OBJECT_PRONOUNS[sg.tokens[1]]) /* If it rains, phone me（docs/proposals/060） */ || (baseVerb(sg.tokens[0]) && !clauseStartsAt(sg.tokens, 0) && !findNoun(sg.tokens[0]) || sg.tokens[0] === 'never'));
          if (impSeg) impTail = true;
          var ir = translateEnTokens(sg.tokens, question && !multi || !!qSeg, notes, { inheritSubject: impSeg ? null : prevSubject, verbFirst: sg.verbFirst, hyp: hyp && !sg.sub, wish: tokens.indexOf('wish') >= 0 });
          if (!ir) { failed = true; return; }
          ir.conn = sg.conn;
          ir.sub = sg.sub;
          if (sg.adv) ir.advs = sg.adv.map(function (w) { return item(w); }).concat(ir.advs);
          if (sg.conn === 'e' && tokens.indexOf('or') > 0) absorbed.push('or');   // can't read or write → no …, e … no …
          // Do you think he would come?: would のない節（think）には付けない（docs/proposals/060）
          if (hyp && (sg.hyp || sg.verbFirst || sg.sub || sg.tokens.indexOf('would') >= 0 || segs.some(function (x) { return x.sub === 'ipu'; }) || !segs.some(function (x) { return x.tokens.indexOf('would') >= 0; }))) ir.hyp = true;
          else if (hyp && !sg.sub && ir.hyp && sg.tokens.indexOf('would') < 0) ir.hyp = false;
          if (multi && question) ir.question = idx === segs.length - 1;
          if (ir.subject) prevSubject = ir.passive && ir.object && ir.object.length ? ir.object : ir.subject;   // He was scolded and cried: 泣いたのは叱られた人
          irs.push(ir);
        });
        if (multi && question && !qSeen) notes.push('接続語を含む疑問文は、語順を倒置せずにそのまま訳しています。');
        if (failed || !irs.length) {
          var frag = fragmentEn(body);
          if (frag) { notes.length = notesBefore; parts.push([{ fragment: frag.items, notes: notes, answer: frag.answer, question: question, imperative: /!$/.test(trimmed) && frag.exclaim }]); return; }
          notes.push('「' + trimmed + '」は未対応の文型のため訳せませんでした。');
          return;
        }
        // 主語のない動詞文は命令（docs/proposals/003）。文末は ! にする
        var NO_SUBJECT = '主語が見つからない文です。';
        if (hort || impTail || (!question && irs[0].verb && !irs[0].subject)) {
          irs[irs.length - 1].imperative = true;
          for (var ni = notes.length - 1; ni >= notesBefore; ni--) if (notes[ni] === NO_SUBJECT) notes.splice(ni, 1);
        }
        if (answer || sorryW) irs[0].answer = answer || sorryW;
        if (exclaim) irs[irs.length - 1].imperative = true;
        if (callEn) irs[0].call = [item(callEn)];
        var lost = missingEn(expandContractions(body).toLowerCase().match(/[a-z]+/g) || [], irs).filter(function (t) { return absorbed.indexOf(t) < 0; });
        if (lost.length) notes.push(dropNote(dedupe(lost)));
        parts.push(irs);
      });
      for (var nn = 0; nn < notes.length; nn++) notes[nn] = unmarkNames(notes[nn]);
      var res = finalize(parts, notes, 'en');
      res.logi = unmarkNames(res.logi);
      res.notes = res.notes.map(unmarkNames);
      res.unknown = res.unknown.map(unmarkNames);
      return res;
    }

    function detectLanguage(text) {
      if (/[぀-ヿ㐀-鿿]/.test(text)) return 'ja';
      if (/[A-Za-z]/.test(text)) return 'en';
      return 'ja';
    }

    // ---------------------------------------------------------------- 仮の語（web/pending.js）
    function own(obj, k) { return Object.prototype.hasOwnProperty.call(obj, k); }
    // 翻訳機がすでに扱える英語の語（辞書の語・語形変化・機能語）。これらには仮の語をつけない
    var EN_HANDLED = {};
    ('will would could shall let lets please than very too much many some most more less never ever just already not ' +
      'because although though while until unless whereas whether since ago also only even still yet again each every all both ' +
      'either neither any anyone anything nothing nobody none other another such own same order percent half enough rather ' +
      'earlier quite really almost perhaps maybe instead yes okay thanks thank sorry excuse hello goodbye bye morning night').split(' ').forEach(function (w) { EN_HANDLED[w] = 1; });
    function knownToTranslator(t) {
      if (own(enIndex, t) || own(EN_HANDLED, t)) return true;
      var tables = [PRONOUNS, PREPS, DETERMINERS, POSSESSIVES, MODALS, BE, WH, NUMWORDS, ORDINALS, DEMONSTRATIVES, EN_INTERJ,
        AUX_START, IRREGULAR_VERBS, IRREGULAR_ADJ, IRREGULAR_NOUN];
      for (var i = 0; i < tables.length; i++) if (own(tables[i], t)) return true;
      return !!(findVerb(t) || findNoun(t) || findAdj(t) || findAdv(t));
    }

    // 入力の中の、仮の語をつける候補（小文字）。文の途中で大文字で始まる語は、人名・地名とみなして候補にしない
    function pendingCandidates(text) {
      var src = expandContractions(text);
      var re = /[A-Za-z]+/g;
      var m;
      var order = [];
      var plain = {};
      var named = {};
      var prev = '';
      var verbHint = {};
      while ((m = re.exec(src))) {
        var tok = m[0];
        var low = tok.toLowerCase();
        var hinted = own(VERB_BEFORE, prev) || /(ed|ing)$/.test(low);
        prev = low;
        if (low.length < 3) continue;
        if (hinted) verbHint[low] = 1;
        var before = src.slice(0, m.index).replace(/[\s"'(\[]+$/, '');
        var initial = !before || /[.!?:;]$/.test(before);
        if (!own(plain, low) && !own(named, low)) order.push(low);
        if (/^[A-Z]/.test(tok) && !initial) named[low] = 1;
        else plain[low] = 1;
      }
      var list = order.filter(function (w) { return own(plain, w) && !knownToTranslator(w); });
      list.verbHint = verbHint;
      return list;
    }
    // この語のあとの未登録語は、まず動詞として試す（to snorkel・can snorkel・they snorkel）
    var VERB_BEFORE = {};
    'to can will must should may might would could shall do does did not never i you we they he she'.split(' ').forEach(function (w) { VERB_BEFORE[w] = 1; });

    // 仮の語をつける。cands の語ごとに仮の語を作り（pending.js。品詞を決めないときは pending_words.py と同じ推定）、
    // 辞書に一時的に足して訳す。訳し終えたら、足した語は取り除く
    function pendingItem(token, pos) {
      if (!pos) return [token, options.pending.defaultPos(token), 0, '', true];
      var lemma = token;
      if (pos === 'verb') {
        if (/ed$/.test(token) && token.length > 4) lemma = token.slice(0, -2);
        else if (/ing$/.test(token) && token.length > 5) lemma = token.slice(0, -3);
        else if (/[^s]s$/.test(token) && token.length > 3) lemma = token.slice(0, -1);
      }
      return [lemma, pos, 0, '', false];
    }

    function translateWithEntries(text, cands, posOf) {
      var items = cands.map(function (w) { return pendingItem(w, posOf[w]); });
      var rows = options.pending.proposeAll(items);
      var injected = [];
      rows.forEach(function (row, i) {
        if (!row.coined || own(byW, row.form)) return;
        var entry = { w: row.form, pos: row.pos, ja: [], jaNote: '仮の語（' + cands[i] + '）', en: [row.lemma], pending: row, token: cands[i] };
        byW[row.form] = entry;
        if (!own(enIndex, row.lemma)) enIndex[row.lemma] = [];
        enIndex[row.lemma].push(entry);
        injected.push(entry);
      });
      var r;
      try {
        r = translateEn(text);
      } finally {
        injected.forEach(function (entry) {
          delete byW[entry.w];
          var list = enIndex[entry.pending.lemma];
          list.splice(list.indexOf(entry), 1);
          if (!list.length) delete enIndex[entry.pending.lemma];
        });
      }
      return { r: r, injected: injected };
    }

    function translateEnWithPending(text) {
      var cands = pendingCandidates(text);
      if (!cands.length) return translateEn(text);
      // 1回目: -ed・-ing の語と、to・助動詞・主語の代名詞のあとの語を動詞に。2回目: すべて推定どおり（名詞など）。
      // 3回目から: 1語ずつ動詞・形容詞に変えて試す。最初に訳せたものを使う
      var hinted = {};
      cands.forEach(function (w) { if (own(cands.verbHint, w)) hinted[w] = 'verb'; });
      var tries = Object.keys(hinted).length ? [hinted, {}] : [{}];
      cands.forEach(function (w) {
        ['verb', 'adj'].forEach(function (pos) {
          if (hinted[w] === pos) return;
          var t = {};
          t[w] = pos;
          tries.push(t);
        });
      });
      var res = null;
      for (var ti = 0; ti < tries.length; ti++) {
        res = translateWithEntries(text, cands, tries[ti]);
        if (res.r.logi) break;
      }
      var r = res.r;
      var used = res.injected.filter(function (entry) {
        return r.items.some(function (it) { return it.pending && (it.w === entry.w || it.w === entry.w + 'na'); });
      });
      if (!used.length) return r;
      used.forEach(function (entry) {
        r.logi = r.logi.replace(new RegExp('(^|[^a-z])(' + entry.w + '(?:na)?)(?![a-z])', 'g'), '$1$2' + PENDING_MARK);
      });
      r.pending = used.map(function (entry) {
        var p = entry.pending;
        return { word: entry.token, lemma: p.lemma, pos: p.pos, form: p.form, status: p.status, note: p.note };
      });
      r.notes.push('辞書にない英語に、仮の語をつけました（正式な語ではありません。品詞は推定）: ' +
        r.pending.map(function (p) { return p.word + ' → ' + p.form + '（' + (POS_JA[p.pos] || p.pos) + '）'; }).join('、'));
      r.pending.forEach(function (p) {
        var same = /（同形: ([^）]*)）/.exec(p.status);
        if (same) r.notes.push('仮の語 ' + p.form + ' は、' + p.lemma + ' と ' + same[1] + ' で同じ形です。');
      });
      return r;
    }

    // 〜といいね（願い）と、人の名前のビル・ジム（建物・体育館ではない）
    // 〜というわけではない・ないとは限らない・ないわけにはいかない: 二重の否定は、落とすと逆の意味になる（docs/proposals/048）
    var WAKE48 = [
      [/(ない|なかった)(?:と言う|という|って)?(?:わけ|訳)(?:では|じゃ|でも)(?:ない|ありません)(?:です)?/g, '$1のは本当ではない'], [/ない(?:わけ|訳|はず)が(?:ない|ありません)/g, 'ないのは本当ではない'], [/ないとは限(?:らない|りません)/g, 'ないのは確かではない'], [/ない(?:わけ|訳)に(?:は|も)(?:いかない|行かない|いきません|行きません)/g, 'なければならない'],
      [/((?:誰もが|みんな|皆|すべて|全て|全部|いつも|必ず|必ずしも)[^、。]*?)(?:だ|な)?(?:と言う|という|って)(?:わけ|訳)(?:では|じゃ|でも)(?:ない|ありません)/g, '$1とは限らない'], [/(^|[、。])そう(?:いう)?(?:わけ|訳)(?:では|じゃ|でも)(?:ない|ありません)/g, '$1そうではない'],
      [/(好き|嫌い|きれい|[一-鿿ァ-ヶー]|[一-鿿ぁ-ん]か)(?:だ|な|である)?(?:と言う|という|って|な)(?:わけ|訳)(?:では|じゃ|でも)(?:ない|ありません)/g, function (m, a, at, all) { return /誰も|みんな|皆|すべて|全て|全部|いつも|必ず/.test(all.slice(0, at)) ? m : a + 'ではない'; }], [/(?:と言う|という|って)(?:わけ|訳)(?:では|じゃ|でも)(?:ない|ありません)/g, 'わけではない'], [/([うくすつぬぶむぐるただ])(?:わけ|訳)が(?:ない|ありません)/g, '$1はずがない']
    ];
    // 英語の言いかえの表（docs/proposals/063）
    var SYN_EN63 = {};
    ('restroom:toilet,restrooms:toilets,jail:prison,stuff:things,veterinarian:animal doctor,vet:animal doctor,' +
      'employer:boss,assignment:homework,assignments:homework,backyard:garden,ferry:ship,statesman:politician,' +
      'workman:worker,workmen:workers,doghouse:dog house,route:way,outcome:result,passage:way,volumes:books,' +
      'delight:joy,minors:children,troops:soldiers,villagers:people of the village,gratitude:thanks,' +
      'belongings:things,gown:dress,site:place,trifle:small thing,trifles:small things,leftovers:food,' +
      'servants:workers,servant:worker,source:cause,villa:house,snowfall:snow,rudeness:bad manners,' +
      'nonsense:foolish thing,security:safety,estate:land,diligence:hard work,beverage:drink,beverages:drinks,' +
      'schoolboy:student,blunder:mistake,quarrel:fight,quarrels:fights,garment:clothes,garments:clothes,' +
      'astonished:surprised,amazed:surprised,dumbfounded:very surprised,delighted:very happy,displeased:angry,' +
      'furious:very angry,annoyed:angry,completed:finished,filthy:dirty,vacant:empty,overcast:cloudy,drowsy:sleepy,' +
      'insane:crazy,conceited:proud,arrogant:proud,arrogance:pride,chubby:fat,vital:important,crucial:important,' +
      'brilliant:excellent,outstanding:excellent,marvelous:wonderful,superb:wonderful,satisfactory:good,hasty:quick,' +
      'rapid:fast,swiftly:fast,worthwhile:useful,trivial:small,nutritious:good for health,unfriendly:unkind,' +
      'humble:modest,previous:last,wounded:hurt,inquired:asked,inquire:ask,concealed:hid,conceal:hide,fled:ran away,' +
      'mended:fixed,mend:fix,captured:caught,devoured:ate,attempted:tried,possesses:has,possess:have,sprang:jumped,' +
      'soared:rose,gazed:looked,transported:carried,dumped:threw away,lessened:decreased,diminished:decreased,' +
      'corrected:fixed,acknowledged:admitted,notified:told,passed by:passed,' +
      'burned down:burned,burnt down:burned,hung up:stopped the call,hang up:stop the call,ran over:hit,' +
      'made friends with:became friends with,make friends with:become friends with,settled down:became quiet,' +
      'broke off:stopped,tidied up:cleaned,sometime:some day,afterwards:later,overnight:in one night,' +
      'frequently:often,occasionally:sometimes,utterly:completely,awfully:very,exceedingly:very,' +
      'was run over by:was hit by,were run over by:were hit by,be run over by:be hit by,').split(',').forEach(function (x) { x = x.split(':'); if (x[1] && !own(enIndex, x[0])) SYN_EN63[x[0]] = x[1]; });
    var SYN_ENRE63 = new RegExp('\\b(' + Object.keys(SYN_EN63).sort(function (a, b) { return b.length - a.length; }).join('|') + ')\\b', 'gi');
    function synEn63(t) { return t.replace(SYN_ENRE63, function (m) { var v = SYN_EN63[m.toLowerCase()]; return !v ? m : /^[A-Z]/.test(m) ? cap63(v) : v; }).replace(/\b([Aa])n? (?=(?:excellent|animal|important|empty|angry|unkind)\b)/g, '$1n ').replace(/\b([Aa])n (?=(?:toilet|prison|small|way|joy|soldier|terrible|quick|very|worker|boss)\b)/g, '$1 '); }
    // 言いかえの表（docs/proposals/063）: 辞書にない言い方を、辞書にある言い方で読む。辞書にある語になったら、その語が先
    var SYN_JA63 = {}, SURU_JA63 = {};
    ('新車:新しい車,外国語:外国の言葉,アイデア:考え,アイディア:考え,悪口:悪い言葉,ペット:動物,外国:他の国,幾つ:いくつ,幾ら:いくら,ネコ:猫,イヌ:犬,クマ:熊,サル:猿,ハト:鳩,' +
      'オオカミ:狼,ロバ:驢馬,ヒゲ:髭,ウシ:牛,ウマ:馬,ブタ:豚,カメ:亀,ミツバチ:蜂,疑問:疑い,容易な:簡単な,容易:簡単,容易に:簡単に,し方:方法,ハンサムな:美しい,ハンサム:美しい,' +
      'イケメン:美しい男の人,フットボール:サッカー,海外旅行:外国への旅行,免許証:免許,内緒:秘密,大金:たくさんのお金,ガン:癌,大雪:強い雪,大雨:強い雨,自ら:自分で,真夜中:夜中,' +
      '昼休憩:昼休み,ビン:瓶,びん:瓶,きょう:今日,あす:明日,けさ:今朝,夕べ:昨夜,本名:本当の名前,寺院:寺,過失:間違い,先日:最近,脚:足,万一:もし,ジョーク:冗談,' +
      '重大な:重要な,上等な:良い,上等:良い,スリ:泥棒,妙な:変な,左側:左の側,右側:右の側,アルバイト:仕事,バイト:仕事,恐い:怖い,記憶力:記憶,思想:考え,メッセージ:伝言,' +
      '大家族:大きな家族,担任:先生,多数:多く,入試:入学試験,奴:人,獣医:動物の医者,どなた:誰,答案:答え,解答:答え,大都市:大きな都市,大都会:大きな都市,戸口:ドア,短編:短い物語,蝶々:蝶,' +
      '体験:経験,アルコール:酒,紙飛行機:紙の飛行機,ガレージ:車庫,成人:大人,真意:本当の意味,周囲:周り,小道:小さい道,級友:クラスの友達,クラスメート:クラスの友達,クラスメイト:クラスの友達,' +
      '身体:体,同意見:同じ意見,中心部:中心,旧友:古い友達,悪友:悪い友達,悪天候:悪い天気,晴天:良い天気,書物:本,生年月日:誕生日,祖国:自分の国,母国:自分の国,自国:自分の国,食品:食べ物,' +
      '食糧:食べ物,契約書:契約,未成年:子供,ラブレター:愛の手紙,自宅:家,日々:毎日,天然資源:自然の資源,マネージャー:支配人,老婦人:年取った女の人,老婆:年取った女の人,老夫婦:年取った夫婦,' +
      '仕事場:職場,母国語:母語,作業:仕事,食卓:テーブル,国家:国,便り:手紙,休息:休み,文書:書類,美女:美しい女の人,難問:難しい問題,終電:最後の電車,終バス:最後のバス,食器:皿,物音:音,' +
      '犬小屋:犬の家,ライト:明かり,友:友達,最良の:最も良い,最悪の:最も悪い,来客:客,半数:半分,明朝:明日の朝,明晩:明日の夜,運賃:料金,淋しい:寂しい,テキスト:教科書,ツアー:旅行,' +
      '国々:国,裏庭:庭,リッチな:金持ちの,新人:新しい人,新入生:新しい生徒,ルームメイト:同じ部屋の友達,眼:目,物事:物,マーケット:市場,ヒーロー:英雄,月給:給料,善人:良い人,' +
      '悪人:悪い人,名案:良い考え,パレード:行進,ほっぺ:頬,手足:手と足,余暇:自由な時間,悪習:悪い習慣,知能:知性,音楽会:コンサート,' +
      '演奏会:コンサート,火災:火事,大成功:大きな成功,赤色:赤,和食:日本の食べ物,中華料理:中国の料理,独りぼっち:一人,独り:一人,家内:妻,亭主:夫,女房:妻,村人:村の人,トラブル:問題,' +
      '手本:例,教員:教師,慣習:習慣,敬意:尊敬,人気者:人気のある人,国際語:国際的な言葉,翌日:次の日,翌朝:次の朝,翌年:次の年,翌週:次の週,激痛:ひどい痛み,全世界:全ての世界,' +
      '両国:二つの国,大量の:たくさんの,多量の:たくさんの,多額の:たくさんの,多大な:たくさんの,無数の:たくさんの,大勢の:たくさんの,災難:災害,語学:言葉,大半:ほとんど,' +
      '深夜:夜中,通知:知らせ,演劇:劇,ドラマ:劇,恐らく:たぶん,サラリーマン:会社員,無礼な:失礼な,大気:空気,通路:道,兄貴:兄,姉貴:姉,理髪店:床屋,片目:一つの目,片手:一つの手,' +
      '片足:一つの足,中古車:古い車,新居:新しい家,新型:新しい,新製品:新しい製品,強風:強い風,悪夢:悪い夢,全財産:全ての財産,事柄:こと,居場所:場所,集会:会議,ミーティング:会議,' +
      '討論会:会議,高熱:高い熱,そうじ:掃除,安物:安い物,マンション:アパート,正反対:反対,酔っ払い:酔った人,重労働:きつい仕事,漫画本:漫画,祝日:休日,部屋代:家賃,大木:大きな木,' +
      '長所:良い点,短所:悪い点,苦難:苦しみ,歌声:歌,飲料水:水,広大な:とても広い,愛読書:好きな本,著者:作者,急用:急ぎの用事,言動:行動,甥っ子:甥,姪っ子:姪,小犬:小さい犬,小鳥:小さい鳥,' +
      '野鳥:野生の鳥,Tシャツ:シャツ,Ｔシャツ:シャツ,お茶碗:茶碗,お宅:家,看護士:看護師,駅員:駅の人,買い物客:客,見物人:見る人,男子:男の子,女子:女の子,淑女:女の人,夫人:妻,' +
      '大抵:たいてい,常に:いつも,ふだん:いつも,随時:いつでも,直ちに:すぐに,即座に:すぐに,徐々に:ゆっくり,次第に:ゆっくり,突如:突然,不意に:突然,極めて:とても,相当:とても,' +
      'ずいぶん:とても,随分:とても,めちゃくちゃ:とても,めっちゃ:とても,近々:まもなく,しょっちゅう:いつも,始終:いつも,四六時中:いつも,一年中:いつも,只今:今,永久に:永遠に,' +
      '海外:他の国,宛名:住所,アドレス:住所,貧困:貧しいこと,偉人:偉い人,' +
      '重病:ひどい病気,品質:質,長女:最初の娘,長男:最初の息子,末っ子:最後の子供,警備員:見張り,ついさっき:最近,さきほど:最近,先ほど:最近,').split(',').forEach(function (x) { x = x.split(':'); if (x[1] && !own(jaMap, x[0])) SYN_JA63[x[0]] = x[1]; });
    // N する → 別の動詞句（帰国した → 国に帰った）
    ('帰国:国に帰る,就職:仕事を得る,外食:外で食べる,徹夜:一晩中起きている,浪費:無駄にする,横断:渡る,長生き:長く生きる,任命:選ぶ,釈放:自由にする,通学:学校に行く,通勤:仕事に行く,' +
      '出勤:仕事に行く,出社:会社に行く,登校:学校に行く,退社:会社を出る,負傷:怪我をする,死亡:死ぬ,他界:死ぬ,目撃:見る,見学:見る,辞任:辞める,退学:学校を辞める,中退:学校を辞める,' +
      '出産:子供を産む,返却:返す,停車:止まる,発車:出発する,全焼:全部燃える,検討:考える,閉店:閉まる,開店:開く,建設:建てる,建築:建てる,祝福:祝う,戦死:戦争で死ぬ,演奏:弾く,困惑:困る,' +
      '生産:作る,作成:作る,制作:作る,製作:作る,修繕:直す,修正:直す,逃亡:逃げる,逃走:逃げる,脱走:逃げる,救助:助ける,救出:助ける,援護:助ける,起床:起きる,就寝:寝る,謝罪:謝る,' +
      '拒絶:断る,辞退:断る,中断:止める,上京:東京に行く,降参:諦める,断念:諦める,郵送:送る,発送:送る,依頼:頼む,爆笑:大声で笑う,激怒:とても怒る,追加:加える,熟考:よく考える,' +
      '移住:引っ越す,悪化:悪くなる,前進:進む,入手:手に入れる,独学:自分で勉強する,再会:また会う,再開:また始める,完了:終える,失神:気を失う,点検:調べる,承諾:受け入れる,了解:分かる,' +
      '餓死:飢えて死ぬ,凍死:寒さで死ぬ,溺死:溺れて死ぬ,順応:慣れる,服従:従う,同居:一緒に住む,同伴:一緒に行く,同行:一緒に行く,同席:一緒に座る,指摘:言う,通報:知らせる,通知:知らせる,' +
      '宿泊:泊まる,購買:買う,売却:売る,活用:使う,飼育:飼う,仰天:とても驚く,感嘆:感心する,対話:話す,談話:話す,所持:持つ,消去:消す,記入:書く,執筆:書く,記述:書く,朗読:読む,' +
      '落下:落ちる,転落:落ちる,接近:近づく,洗顔:顔を洗う,洗車:車を洗う,入浴:風呂に入る,着席:座る,起立:立つ,忘却:忘れる,想起:思い出す,飲酒:酒を飲む,禁酒:酒をやめる,禁煙:煙草をやめる,' +
      '試着:着てみる,着用:着る,着陸:降りる,下車:降りる,降車:降りる,搭乗:乗る,紛失:なくす,口論:喧嘩する,').split(',').forEach(function (x) { x = x.split(':'); if (x[1] && !own(jaMap, x[0]) && !own(jaMap, x[0] + 'する')) SURU_JA63[x[0]] = x[1]; });
    var GODAN63 = { 'う': 'わいえおっ', 'く': 'かきけこい', 'ぐ': 'がぎげごい', 'す': 'さしせそし', 'つ': 'たちてとっ', 'ぬ': 'なにねのん', 'ぶ': 'ばびべぼん', 'む': 'まみめもん', 'る': 'らりれろっ' };
    // 動詞句の終わりを、する の形に合わせて活用させる（国に帰る + した → 国に帰った）
    function conj63(v, f) {
      var kuru = /(来|くる)る?$/.test(v), suru = /する$/.test(v), last = v.slice(-1), b = v.slice(0, -1);
      if (suru) return v.slice(0, -2) + f;
      var ichi = last === 'る' && (/[いきしちにびみりえけせてねべめれげじぎ]$/.test(b) || /[寝得見着出]$/.test(b));
      var g = GODAN63[last]; if (!g) return null;
      var A = ichi ? b : b + g[0], I = ichi ? b : b + g[1], E = ichi ? b + 'れ' : b + g[2], O = ichi ? b + 'よ' : b + g[3], T = ichi ? b : v.slice(-2) === '行く' ? b + 'っ' : b + g[4], vo = !ichi && /[ぐぬぶむ]/.test(last);
      if (/^し[たて]/.test(f)) return T + (vo ? { 'た': 'だ', 'て': 'で' }[f[1]] : f[1]) + f.slice(2);
      if (/^しよう/.test(f)) return O + 'う' + f.slice(3);
      if (/^しな(?=[いかけく])/.test(f)) return A + f.slice(1);
      if (/^しろ/.test(f)) return (ichi ? b + 'ろ' : E) + f.slice(2);
      if (/^すれ/.test(f)) return E + f.slice(2);
      if (/^せず/.test(f)) return A + f.slice(1);
      if (/^する/.test(f)) return v + f.slice(2);
      return I + f.slice(1);   // します・したい・しなさい・しに・し、
    }
    var synRe63 = function (o, tail) {
      var ks = Object.keys(o).sort(function (a, b) { return b.length - a.length; });
      var ka = ks.filter(function (k) { return !/^[ぁ-ん]+$/.test(k); }).join('|'), hi = ks.filter(function (k) { return /^[ぁ-ん]+$/.test(k); }).join('|');
      return new RegExp('(?:(?<![一-鿿々ァ-ヶー])|(?<=毎日|毎朝|毎晩|今日|昨日|明日|今朝|昨夜|今夜|今年|去年|昨年|来年|先月|今月|来月|先週|今週|来週|最近|突然|全員|一緒|[0-9０-９一二三四五六七八九十](?:年|月|日|時|分|人|歳)))(?:(' + ka + ')(?:(?<=[ないにのう])|(?![一-鿿々ァ-ヶー])))' + tail + (hi ? '|(?<=^|[、。「])(' + hi + ')(?=[はもがをに、のも])' : ''), 'g');
    };
    var SYN_RE63 = synRe63(SYN_JA63, ''), SURU_RE63 = synRe63(SURU_JA63, '(をする|をした|をして|した(?=い|く|が)|しな(?=[いかけく])|しなさい|しよう|しろ|した|して|しま(?=[すしせ])|しに|し(?=[、始続終そ])|すれば|する|せず|(?=[がはをも]))');
    function syn63(t) {
      if (!/[ぁ-んァ-ヶ一-鿿]/.test(t)) return t;
      return t.replace(SURU_RE63, function (m, k, f) {
        f = f.replace(/^を/, '');
        if (!f) return SURU_JA63[k] + 'こと';
        if (f === 'した' && /^[いくが]/.test(arguments[arguments.length - 1].slice(arguments[arguments.length - 2] + m.length))) { var x = conj63(SURU_JA63[k], 'しま'); return x ? x.slice(0, -1) + 'た' : m; }
        return conj63(SURU_JA63[k], f) || m;
      }).replace(SYN_RE63, function (m, k, h) { return SYN_JA63[k || h]; });
    }
    function pre48(t) {
      WAKE48.forEach(function (r) { t = t.replace(r[0], r[1]); });
      // 〜だと思う？: 聞かれているのは相手の考え
      var th = /^([^。]*[るうくすつぬぶむぐいただん])と(?:思う|思います|思いますか|思うか|思う\?)[？?]$/.exec(t);
      if (th && !/あなた|君|きみ|(?:彼|彼女|彼ら|みんな|誰)[はが]/.test(th[1].slice(0, 6)) && !/たい$|どう$|、|ても|でも|^これって|^それって/.test(th[1])) t = 'あなたは' + th[1].replace(/^(私|僕|俺)(?:って|は)、?/, '$1が') + 'と思いますか？';
      return t.replace(/(?:ワン|わん)ちゃん/g, '犬').replace(/(?:ネコ|猫|ニャン|にゃん)ちゃん/g, '猫').replace(/([^て]る|[うくすつぬぶむぐ])といい(?:です)?ね(?=[。！!]*$)/, '$1といいな')
        .replace(/(^|[、。はがとも]|昨日|今日)(ビル|ジム)(?=(?:は|が|も)[^。]*(?:先生|学生|医者|さん|君|友|若い|背が高|来|帰|言|行(?:く|っ|き)|好|嫌|怒|笑|泣|食べ|飲|思|話|読|買|結婚|釣り|遊|知ら|知っ|待っ|父|母|兄|弟|姉|妹|学ん|勉強|寝|起き|走|泳|歌|酔|病気|疲れ|いらいら|おかし)|の(?:父|母|兄|弟|姉|妹|おじ|叔父|叔母|妻|奥|友|家族|息子|娘|両親)|に(?:会|あ[いうっ]|電話|聞|話し|手紙|言|頼|教え|好か)|と(?:呼|話|結婚|一緒に|友|彼)|を(?:呼|見失|待|好|愛|起こ)|、(?=[^。]*(?:なさい|ください|くれ|てよ|か[。？]?$))|(?:さん|君|くん)に似)/g, function (m, a, b, i, all) { return /(?:高い|古い|新しい|この|その|あの|大きな|大きい|スポーツ)$/.test(all.slice(0, i + a.length)) || /^(?:ビル|ジム)(?:さん|君|くん)/.test(all.slice(i + a.length)) ? m : a + b + 'さん'; });
    }
    // 慣用句: 字のとおりに訳すと意味が変わる言い方は、意味を言いかえて訳し、注意に書く（docs/proposals/048）
    function godan48(d, s) {   // 動詞の言いかえ。d = [辞書形, た, て, ます, ない]
      var i = /^(?:った|いた|した|んだ|た)$/.test(s) ? 1 : /^(?:って|いて|して|んで|て)$/.test(s) ? 2 : /ま(す|した|せん)$/.test(s) ? 3 : /ない$|なかった$/.test(s) ? 4 : 0;
      return i === 3 ? d[3] + /ま(?:す|した|せん)$/.exec(s)[0] : i === 4 ? d[4] + /(?:ない|なかった)$/.exec(s)[0] : d[i];
    }
    var OKORU48 = ['怒る', '怒った', '怒って', '怒り', '怒ら'], WASURE48 = ['忘れる', '忘れた', '忘れて', '忘れ', '忘れ'], TETSUDAU48 = ['手伝う', '手伝った', '手伝って', '手伝い', '手伝わ'],
      USHINAU48 = ['仕事を失う', '仕事を失った', '仕事を失って', '仕事を失い', '仕事を失わ'], GAKKARI48 = ['がっかりする', 'がっかりした', 'がっかりして', 'がっかりし', 'がっかりし'];
    var IDIOM_JA48 = [
      [/頭に来(る|た|て|ます|ました)/g, function (m, a) { return godan48(OKORU48, a); }],
      [/顔が広い/g, '多くの人を知っている'], [/口が(?:堅|固)い/g, '秘密を守る'], [/口が軽い/g, '秘密を守らない'], [/口が悪い/g, '悪い言葉を話す'],
      [/手を貸(した|して|します|しました|す|さない)(?!金)/g, function (m, a) { return a === 'す' ? '手伝う' : a === 'さない' ? '手伝わない' : godan48(TETSUDAU48, a); }],
      [/(?:に|には)目がない/g, 'が大好きだ'], [/骨の?が?折れる(?=仕事|作業|$|。|です|の)/g, 'とても大変だ'], [/頭が切れる/g, 'とても賢い'],
      [/猫の手も借りたい(?:ほど|くらい|ぐらい)?(?:に)?(?:忙しい)?/g, 'とても忙しい'], [/目が回る(?:ほど|くらい|ぐらい)忙しい/g, 'とても忙しい'],
      [/気が短い/g, 'すぐに怒る'], [/朝飯前/g, 'とても簡単'], [/(?:(?:会社|仕事)を)?(?:首|クビ)にな(る|った|って|ります|りました)/g, function (m, a) { return godan48(USHINAU48, a); }],
      [/([てで])、?(?:私は|僕は|親として)?鼻が高い/g, function (m, a) { return a + '、私は誇りに思う'; }], [/耳が早い/g, 'うわさをすぐに聞く'],
      [/上の空だった|上の空でした/g, '注意していなかった'], [/上の空(?:だ|です)/g, '注意していない'],
      [/^(?:今、?)?ちょっと(?:よろしい|いい)ですか(?=[。？?]*$)/, '少し話してもいいですか'], [/の(?:後|あと)をつけ(た|て|る|ました|ます)(?!て)/g, function (m, a) { return 'を' + godan48(['追う', '追った', '追って', '追い', '追わ'], a); }],
      [/^(彼|彼女|私|僕|父|母|祖父|祖母|トム)は([^、。はが]+)に先立たれ(?:た|ました)/, '$1の$2は死んだ'], [/肩を落と(す|した|して|しました)/g, function (m, a) { return a === 'す' ? 'がっかりする' : godan48(GAKKARI48, a); }],
      [/手を抜く(?=な)/g, '怠ける'], [/([^、。はが]+)とは?気が合(?:う|います)/g, '$1と仲がいい'], [/面の皮が厚い/g, '恥を知らない'],
      [/水に流(す|した|して|そう|しました|しましょう)/g, function (m, a) { return a === 'そう' ? '忘れよう' : a === 'しましょう' ? '忘れましょう' : a === 'す' ? '忘れる' : godan48(WASURE48, a); }],
      [/油を売る(?=な)/g, '怠ける'], [/猫をかぶっている/g, '良い人のふりをしている'], [/音を上げる(?=な)/g, '諦める']
    ];
    var IDIOM_EN48 = [
      [/\bWhat (am|is|are|was|were) (I|you|he|she|it|we|they|[A-Z]\w+) up to\b/g, 'What $1 $2 doing'], [/\bIt(?:'s| is) up to you\b(?! to)/gi, 'You must decide'], [/\b(is|was|be|'s) a piece of cake\b/gi, '$1 very easy'], [/^Break a leg(?=[.!]*$)/i, 'Good luck'],
      [/\b(feel|feels|felt|feeling)( \w+)? under the weather\b/gi, '$1 ill'], [/\bunder the weather\b/gi, 'a little ill'], [/\ban arm and a leg\b/gi, 'a lot of money'], [/\bcall it a day\b/gi, 'stop working today'],
      [/\bhit the books\b/gi, 'study hard'], [/^(.*?) once in a blue moon\b/i, function (m, a) { return a.replace(/^(\w+) /, '$1 rarely '); }], [/ cats and dogs\b/gi, function (m, i, s) { return /\brain(?:s|ed|ing)?$/i.test(s.slice(0, i)) ? ' hard' : m; }],
      [/^Beats me(?=[.!]*$)/i, 'I do not know'], [/\blet the cat out of the bag\b/gi, 'told the secret'], [/\b(?:on cloud nine|over the moon)\b/gi, 'very happy'],
      [/\b(keep|keeps|kept|keeping) an eye on\b/gi, function (m, a) { return { keep: 'watch', keeps: 'watches', kept: 'watched', keeping: 'watching' }[a.toLowerCase()]; }], [/ (?:right )?out of the blue\b/gi, ' suddenly'], [/\bin hot water\b/gi, 'in trouble'],
      [/^Hold your horses(?=[.!]*$)/i, 'Please wait'], [/\b(am|is|are|was|were|'m|'s|'re) off the clock\b/gi, '$1 not working'], [/^(?:It|That) works (?:for|with) me(?=[.!]*$)/i, 'That is fine'],
      [/\b(get|gets|got) cold feet\b/gi, function (m, a) { return { get: 'become', gets: 'becomes', got: 'became' }[a.toLowerCase()] + ' afraid'; }],
      [/^Take it easy(?=[.!]*$)/i, 'Relax'], [/\b(I'm|I am|You are|You're|We are|We're|They are|They're) broke(?=[.!,]|$)/g, function (m, a) { return a.replace(/'m| am|'re| are/, '') + ' have no money'; }], [/\b(He|She)(?:'s| is) broke(?=[.!,]|$)/g, '$1 has no money'],
      [/\bkicked the bucket\b/gi, 'died'], [/\bmake yourself at home\b/gi, 'relax'], [/\b(I'm|I am) all ears\b/g, 'I am listening'], [/^You can say that again(?=[.!]*$)/i, 'I agree with you'], [/\ba big shot\b/gi, 'an important person'],
      [/\b(do|does|did) (me|you|him|her|us|them) a good turn\b/gi, function (m, a, b) { return { 'do': 'help', does: 'helps', did: 'helped' }[a.toLowerCase()] + ' ' + b; }], [/\bget (?:this|the) show on the road\b/gi, 'start'],
      [/^Keep it up(?=[.!]*$)/i, 'Continue it'], [/^(?:Knock it off|Cut it out)(?=[.!]*$)/i, 'Stop it'], [/\bfed up with\b/gi, 'tired of'], [/\bstood (me|him|her|us|them) up\b/gi, 'did not come to meet $1'], [/^(?:It|That) rings a bell(?=[.!]*$)/i, 'I think I know it']
    ];
    // 訳すと字のとおりになってしまう慣用句（言いかえが場面で変わるもの）: 訳は変えず、注意だけ出す
    var IDIOM_WARN48 = [/足を洗(?:う|った|って)/, /耳が痛い/, /歯が立た(?:ない|なかった)/, /棚に上げ/, /息が合/, /手が離せ(?:ない|ません)/, /気が長い/, /頭[がの]痛い問題/, /\bpull(?:ing|ed)? (?:my|your|his|her) leg\b/i, /\bround[- ]trip\b/i, /\b(?:wait|waits|waited|waiting) on\b/i, /\bspeak of the devil\b/i, /\bgive me a break\b/i, /\blet (?:me|him|her|us|them) down\b/i];
    function idiom48(text, notes) {
      (/[ぁ-ん一-鿿]/.test(text) ? IDIOM_JA48 : IDIOM_EN48).forEach(function (r) {
        var out = text.replace(r[0], r[1]);
        if (out === text) return;
        var hit = (text.match(r[0]) || [''])[0].trim().replace(/[。.!?？]+$/, '');
        notes.push('慣用句「' + hit + '」は、字のとおりではなく、意味をくんで訳しました。');
        text = out;
      });
      IDIOM_WARN48.forEach(function (r) { var m = r.exec(text); if (m) notes.push('「' + m[0] + '」は慣用句かもしれません。字のとおりに訳しています。'); });
      return text;
    }
    // 落とさず知らせる: 元の文の否定や数が、訳のどこにも無ければ注意を出す（docs/proposals/048）
    var NEG_OUT48 = /(?:^|\s)(?:no|nepi|noka|wipate|laleti|onuli|ulesu|tuwoto|ajio|masi|sutopo|usule)(?=[\s.,!?]|$)/;
    var NUM_JA48 = /([0-9]+|[二三四五六七八九])(?:人|冊|個|本|枚|匹|頭|時間|日|年|分|回|週間|つ|歳|才|台|月|杯|番|倍|階|時)/g, KANJI_N48 = { 二: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9 };
    var NUM_EN48 = /\b(two|three|four|five|six|seven|eight|nine|ten|twelve|twenty|thirty|[0-9]+)\b(?![:,.'-]\w)/gi, EN_N48 = { two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, twelve: 12, twenty: 20, thirty: 30 };
    function lostCheck48(text, r, l) {
      if (!r || !r.logi || r.notes.some(function (n) { return /入れられ|未対応|解析|辞書にない/.test(n); })) return;
      // 前置詞で終わる訳は、相手の語が落ちている（docs/proposals/057）
      if (/(?:^| )(?:tote|atute|inute|onute|paute|pote|pulomute|witute|tanute)(?: ka)?[.!?]/.test(r.logi)) r.notes.push('訳が前置詞で終わっています。相手の語が落ちているかもしれません。');
      var out = ' ' + r.logi.replace(/[.,!?]/g, ' ').replace(/\s+/g, ' ') + ' ', t, m;
      if (l === 'en') {
        t = text.replace(/n't (?:he|she|it|you|they|we|i|there)\?|nothing but|not (?:less|more|fewer) than|not only|no (?:sooner|longer|use|doubt|one but|matter|fewer|less|more|problem|trouble(?= at all)|wonder)|why (?:don't|doesn't)|\b(?:quarter|half|five|ten|twenty|twenty-five|[0-9]+)(?: minutes?)? (?:to|past|before|after) \w+|\b\w+[- ](?:fifteen|thirty|forty|fifty|twenty)\b/gi, '');
        t = t.replace(/^oh,? no\b/i, '').replace(/\bnever fail(?:s|ed)? to\b/i, '').replace(/^[^,]*(?:can't|cannot|can not|couldn't) [^,]* as well as .*$/i, '').replace(/\b(?:cannot|can't|can not|couldn't) (?:do|live) without\b/gi, 'need');
        if (!/^(?:should|can|could|would|won|do|did|does|is|are|was|were|have|has)n?'t (?:i|you|we|he|she|they|it|there|this|that)\b[^,]*\?$/i.test(t.trim()) && /n't\b|\b(?:not|no|never|nobody|nothing|none|nowhere|neither|nor|cannot)\b/i.test(t) && !NEG_OUT48.test(r.logi)) r.notes.push('元の文の否定が、訳に出ていないかもしれません。');
      } else {
        t = text.replace(/[０-９]/g, function (c) { return String.fromCharCode(c.charCodeAt(0) - 0xFEE0); });
        var j = t.replace(/つない|(?:みん|みんな)な?いつ|んないつ|(?:では|じゃ)ないか|ないうち|なくなっ?|亡くな|なくす|なくし|途切れ|なければ|ないと(?=。|$|な|ね|ダメ|だめ|いけ)|なくては|なくちゃ|なきゃ|かもしれ(?:ない|ません)|かも知れ(?:ない|ません)|ません(?:でした)?か|(?:くれ|もらえ|いただけ|下さら|くださら)な(?:い|かった)(?:の|です)?か?[？?。]|(?:じゃ|では)な(?:い|かった)(?:の|ん)?(?:です|でしょう|だろう)?(?:か[？?。]?|[？?])|じゃないの|に(?:違|ちが)いない|しょうがない|仕方(?:が)?ない|つまらな|くだらな|少な|危な|汚|もったいな|とんでもな|すまな|すみません|申し訳|ない(?:か|の)?[？?]|んじゃない|まもなく|間もなく|違いな|より[^。]*ない|何[^。]*ない[？?]|(?:もらえ|いただけ|くれ)ないか|(?:かま|構)わない|差し支えない|問題(?:が|は)?ない/g, '');
        if (/(?:ない|ません|なかった|ずに|なく(?:て|、))/.test(j) && !NEG_OUT48.test(r.logi)) r.notes.push('元の文の否定が、訳に出ていないかもしれません。');
      }
      var re = l === 'en' ? NUM_EN48 : NUM_JA48; re.lastIndex = 0;
      if (l !== 'en') t = t.replace(/二人とも|2人とも|[0-9二三四五六七八九]、[0-9二三四五六七八九]/g, '');
      while ((m = re.exec(t))) {
        var n = l === 'en' ? EN_N48[m[1].toLowerCase()] || +m[1] : KANJI_N48[m[1]] || +m[1];
        if (n > 1 && n < 100 && !(l === 'en' && /^ (?:hundred|thousand|million|billion|or|to) /.test(t.slice(m.index + m[1].length) + ' ')) && !(l !== 'en' && /[0-9〇一二三四五六七八九十百千万,.]/.test(t.charAt(m.index - 1))) && !(l === 'en' && /[.,:$]/.test(t.charAt(m.index - 1))) && out.indexOf(' ' + numberToLogi(n).join(' ') + ' ') < 0) { r.notes.push('元の文の数（' + m[1] + '）が、訳に出ていないかもしれません。'); break; }
      }
    }
    // Boiled eggs are good.・These fried potatoes are hot.: 文頭の過去分詞を、命令や過去の動詞と読まない（docs/proposals/054）。
    // the を補うだけで、Logi に冠詞はないので意味は変わらない
    function barePP54(text) {
      return text.replace(/^([A-Za-z]+(?:ed|en|wn|rn|ught|oilt)|Lost|Cut) ((?:[a-z]+ )?[a-z]+) (?=(is|are|was|were|has|have|had|can|will|may|must|should|do|does|did|[a-z]+ed|lay|make|makes|cost|costs|taste|tastes)\b)/, function (m, p1, n) {
        var w = p1.toLowerCase(), h = n.split(' ').pop(), v = findVerb(w), hn = findNoun(h);
        if (!v || v.form === 'base' || !hn || own(PP_SKIP, w) || findAdj(w) || findNoun(w) || PREPS[n.split(' ')[0]] || DETERMINERS[n.split(' ')[0]] || PRONOUNS[h]) return m;
        return 'The ' + w + ' ' + n + ' ';
      });
    }
    // 2本のペン・車2台とバイク1台・コーヒー2つと紅茶1つください: 数を名詞の前に出す（docs/proposals/057）
    function counted57(text) {
      var N = '([0-9０-９一二三四五六七八九十]+)', C = '(本|冊|台|匹|人|個|つ|枚|杯|頭|羽|足|着|皿|箱|袋|切れ)', W = '([^、。はがをにでともの0-9０-９一二三四五六七八九十]{1,8})';
      var m = new RegExp('^' + W + N + C + '(?:と|、)' + W + N + C + '(?:(を)?(ください|下さい|お願いします)|(?:です|だ)?)[。！!]*$').exec(text);
      if (m) text = m[2] + m[3] + 'の' + m[1] + 'と' + m[5] + m[6] + 'の' + m[4] + (m[8] ? 'をください' : '') + '。';
      return text.replace(new RegExp('(^|[^0-9０-９一二三四五六七八九十第])' + N + '本の(?=[^、。はがをにでとも])', 'g'), '$1$2個の');
    }
    // 犬2匹とみかん1個ください: 並びをひとまとまりで渡してもらう（「犬と一緒に」とは読まない）
    function countedGive57(text) {
      var m = /^([0-9０-９一二三四五六七八九十]+[^、。はがをにでとも]+と[0-9０-９一二三四五六七八九十]+[^、。はがをにでとも]+)をください。$/.exec(text), l = m && translateJa(m[1]), o = l && translateJa('これをください。');
      if (!l || l.unknown.length || !/ e /.test(l.logi) || !/ iliu /.test(o.logi)) return translateJa(text);
      var at = o.items.findIndex(function (x) { return x.w === 'iliu'; });
      return joined56(o, o.items.slice(0, at).concat(l.items, o.items.slice(at + 1)), o.logi.replace(' iliu ', ' ' + l.logi.replace(/[.!]$/, '') + ' '), l.notes);
    }
    function joined56(o, items, logi, inner) {
      return { lang: 'ja', logi: logi, items: items, notes: o.notes.concat(inner).filter(function (x, i, a) { return a.indexOf(x) === i; }), unknown: [] };
    }
    // 彼が書いた本は私が書いた本より面白い: 比べる両方が関係節の名詞（docs/proposals/056）。
    // 相手を「この本」に置いて訳し、あとで私の書いた本に差しかえる
    function relCompare56(text) {
      var m = /^([^、。はが]+が[^、。は]*[たるうくすつぬぶむぐ][^、。はが]*[^、。はがたるうくすつぬぶむぐを])は、?([^、。はが]+が[^、。は]*[たるうくすつぬぶむぐ][^、。はが]*[^、。はがたるうくすつぬぶむぐを])(より|ほど|と同じくらい|と同じぐらい)([^、。]*?)。?$/.exec(text);
      if (!m) return null;
      var np = carried(translateJa, m[2], [['彼は{}を見る。', 'li sio']]), o = translateJa(m[1] + 'はこの本' + m[3] + m[4] + '。');
      if (!np || o.unknown.length || !/ iliu pupa\.$/.test(o.logi) || o.notes.some(function (n) { return /入れられ|未対応|解析|見つから/.test(n); })) return null;
      return joined56(o, o.items.slice(0, -2).concat(np), o.logi.replace(/ iliu pupa\.$/, ' ' + np.map(function (x) { return x.w; }).join(' ') + '.'), []);
    }
    // 母が料理して掃除するのを手伝った: 手伝うことを1つずつ言う（docs/proposals/056）
    function helpTwo56(text) {
      var m = /^((?:[^、。はが]+は、?)?)([^、。はが]+が)([^、。はが]*?)([^、。はがをにでと]+[てで])、?([^、。はが]+[るうくすつぬぶむぐ])のを手伝(った|う|いました|います)。?$/.exec(text), l = m && lemmaOf(m[4]);
      if (!l) return null;
      var a = translateJa(m[1] + m[2] + m[3] + l + 'のを手伝' + m[6] + '。'), b = translateJa(m[1] + m[2] + m[5] + 'のを手伝' + m[6] + '。');
      if (a.unknown.length || b.unknown.length || a.notes.concat(b.notes).some(function (n) { return /入れられ|未対応|解析|見つから/.test(n); })) return null;
      return joined56(a, a.items.concat([item('e')], b.items), a.logi.replace(/\.$/, '') + ', e ' + b.logi, b.notes);
    }
    // 彼が歌いながら踊るのを見た → 彼が歌って踊るのを見た（docs/proposals/056）
    function seenWhile56(text) {
      return text.replace(/([^、。はがをにでと]+)ながら、?(?=[^、。はが]+[るうくすつぬぶむぐ]のを(?:見|聞))/, function (m, st) {
        var u = { 'い': 'う', 'き': 'く', 'ぎ': 'ぐ', 'し': 'す', 'ち': 'つ', 'に': 'ぬ', 'び': 'ぶ', 'み': 'む', 'り': 'る' }[st.slice(-1)];
        var l = [st + 'る', st.replace(/し$/, 'する'), u && st.slice(0, -1) + u].filter(function (x) { return x && jaMap[x] && jaMap[x].k === 'V'; })[0], te = l && verbFormOf(l, 'te');
        return te || m;
      });
    }
    // 数学が得意です・テニス、お上手ですね: 主語がなくても、上手なのは人（docs/proposals/060）
    // 母はこのコートを着て出かけるのが好きだ: 〜て も、好きなことの中（kiona … e tepatona）
    function clean60(r) { return r && r.logi && !(r.unknown || []).length && !r.notes.some(function (n) { return /入れられ|未対応|解析|見つから/.test(n); }) ? r : null; }
    function skillOrTe60(text) {
      var m = /^([^、。はがを]{1,10})(?:が|、)(?:とても|すごく)?お?(得意|上手|苦手|下手)(です|だ|なんだ|なんです)?(か)?(?:よ|ね)?([。？?！!]*)$/.exec(text);
      if (m && (isN60(m[1]) || m[1] === '何') && !(isN60(m[1]) && isAnimate(headItemsOf(jaMap[m[1]])))) {
        var r = clean60(translateJa('彼は' + m[1] + 'が' + m[2] + 'です' + (m[4] || /[？?]/.test(m[5]) ? 'か' : '') + '。'));
        if (r && r.items[0].w === 'li' && /^li /.test(r.logi)) return joined56(r, r.items.slice(1), r.logi.slice(3), []);
      }
      m = /^([^、。はが]+)は([^。はが]*[てで])、?([^、。はがをてで]*[うくすつぬぶむぐる])の(?:が|は)(大)?(好き|嫌い)(だ|です|だった|でした)?(?:よ|ね)?[。！!]*$/.exec(text);
      if (!m || /(?:つい|とっ|して)て$|について$|にとって$|として$/.test(m[2])) return null;
      var d = dictOf60(m[2]); if (!d) return null;
      var a = clean60(translateJa(m[1] + 'は' + d + 'のが' + (m[4] || '') + m[5] + (m[6] || 'だ') + '。')), b = clean60(translateJa(m[1] + 'は' + m[3] + 'のが' + (m[4] || '') + m[5] + (m[6] || 'だ') + '。'));
      if (!a || !b) return null;
      var n = 0; while (n < a.items.length && n < b.items.length && a.items[n].w === b.items[n].w && !/gerund/.test(a.items[n].gloss)) n++;
      if (!n || !/gerund/.test((a.items[n] || {}).gloss) || !/gerund/.test((b.items[n] || {}).gloss)) return null;
      var tail = b.items.slice(n);
      return joined56(a, a.items.concat([item('e')], tail), a.logi.replace(/\.$/, '') + ' e ' + b.logi.split(' ').slice(-tail.length).join(' '), b.notes);
    }
    // 金持ちでなくてもいい・高くなくてもいい = 〜である必要はない（docs/proposals/059）。「〜だ」の文として訳し、pio を no nijo piona に替える
    function notNeedBe59(text) {
      var m = /^([^、。]*?)(?:(でなくて|じゃなくて|くなくて)(?:も)?(?:いい|よい|良い|(?:構|かま)わない|(?:構|かま)いません|大丈夫)|(である|い)必要[はが](?:ない|ありません))(?:です|だ)?(?:よ|ね)?([。！!]*)$/.exec(text);
      if (!m || !m[1] || /[なた]$/.test(m[1]) && m[3] === 'い') return null;
      var r = translateJa(m[1] + (/^く|^い$/.test(m[2] || m[3]) ? 'い' : 'だ') + '。'), at = r.items.findIndex(function (x) { return x.w === 'pio'; }), z = /^(.*?)\bpio (.+)\.$/.exec(r.logi);
      if (at < 0 || !z || r.unknown.length || /\b(?:pasu|konu|pinu|putu|no|ta|pio)\b|[.,!?]/.test(z[1] + ' ' + z[2]) || r.notes.some(function (n) { return /入れられ|未対応|解析|見つから/.test(n); })) return null;
      return joined56(r, r.items.slice(0, at).concat([item('no'), item('nijo'), item('piona', { gerund: 'pio' })], r.items.slice(at + 1)), z[1] + 'no nijo piona ' + z[2] + '.', []);
    }
    // We need help, not advice.・助言ではなく助けが必要だ: 否定の節 + patu + 肯定の節（文法書 §7 の A ではなく B、docs/proposals/061）
    function negated61(r) {
      var ws = r.logi.replace(/[.!]$/, '').split(' '), at = r.items.findIndex(function (x) { return x.w === 'pio' || byW[x.w] && byW[x.w].pos === 'verb' && !/gerund/.test(x.gloss); });
      if (at < 0 || ws.length !== r.items.length || /[,?]/.test(r.logi) || r.items.some(function (x) { return /^(?:no|ta|patu|e|o)$/.test(x.w); })) return null;
      return { items: r.items.slice(0, at).concat([item('no')], r.items.slice(at)), logi: ws.slice(0, at).concat(['no'], ws.slice(at)).join(' ') };
    }
    function notBut61(text, l) {
      var a, b, m, but = false;
      if (l === 'en') {
        m = /^([^,.?!]+?),? (?:and |but )not ((?:(?!\b(?:I|he|she|we|they|you|it|is|are|was|were|do|does|did|because|if|when|only|yet|really|even|to be|at all|always|very|so|too|to \w+|\w+ing)\b)[^,.?!])+)[.!]*$/i.exec(text);
        if (m && !/^[^,.?!]+ and not/i.test(text)) but = true; else if (m && !/^(?:a|an|the|my|his|her|your)\b/i.test(m[2])) m = null;
        m = m || /^([^,.?!]+), not ((?:(?!\b(?:I|he|she|we|they|you|it|is|are|was|were|do|does|did|because|if|when|only|yet|really|even|to be|at all)\b)[^,.?!])+)[.!]*$/i.exec(text);
        if (!m) return null;
        var w = m[1].split(' '), y = m[2], k = -1, np = function (t) { if (/^[A-Z][a-z]+$/.test(t) || /^\w+$/.test(t) && (findNoun(t.toLowerCase()) || findVerb(t.toLowerCase()) && /^(?:needs?|want|wants|wanted|needed)$/i.test(w[w.length - 2]))) return true; var c = new Cursor(t.toLowerCase().split(' ')); try { return parseNP(c, { notes: [] }) && !c.more(); } catch (e) { return false; } };
        var pp = PREPS[y.split(' ')[0].toLowerCase()] ? y.split(' ')[0].toLowerCase() : null;
        for (var i = w.length - 1; i >= 2 && k < 0; i--) if (pp && w[i].toLowerCase() === pp) k = i;
        if (!pp) for (i = w.length - 1; i >= 2; i--) if ((BE[w[i - 1].toLowerCase()] || /^needs?$/i.test(w[i - 1]) || findVerb(w[i - 1].toLowerCase()) || PREPS[w[i - 1].toLowerCase()]) && (np(w.slice(i).join(' ')) || w.length - i === 1 && findAdj(w[i]))) { k = i; if (!PREPS[w[i - 1].toLowerCase()]) break; }
        var tw = /^(?:today|yesterday|tomorrow|now|tonight|this \w+|next \w+|last \w+)$/i, tail = new RegExp('^(.+) (today|yesterday|tomorrow|now|tonight|(?:this|next|last) \\w+)$', 'i').exec(m[1]);
        if (tw.test(y)) k = tail ? tail[1].split(' ').length : w.length;
        else if (k < 0 && pp) k = w.length;
        if (k < 0) return null;
        // Tom said that, not me.: 相手は主語
        var sj = { me: 'I', him: 'he', her: 'she', us: 'we', them: 'they' }[y.toLowerCase()];
        if (sj && /^(?:that|this|it|so)$/i.test(w.slice(k).join(' ')) && /^[A-Z]\w*$/.test(w[0])) { w = [sj.charAt(0).toUpperCase() + sj.slice(1)].concat(w.slice(1)); y = w.slice(k).join(' '); }
        a = clean60(translateEn(m[1] + '.')); b = clean60(translateEn(w.slice(0, k).join(' ') + ' ' + y + '.'));
      } else {
        m = /^((?:[^、。]*?は、?)?)([^、。はがを]+?)(?:では|じゃ)なく(?:て)?、?([^、。はがを]+?)(が|を|に|で|へ|から|まで)([^、。]+)[。！!]*$/.exec(text);
        if (!m || /(?:だけ|ばかり|のみ|そう|よう|わけ|こと|もの|の)$/.test(m[2]) || /(?:ない|ません|なかった)(?:よ|ね|です)?$/.test(m[5])) return null;
        var B = m[2].slice(-m[4].length) === m[4] ? m[2].slice(0, -m[4].length) : m[2];
        a = clean60(translateJa(m[1] + m[3] + m[4] + m[5] + '。')); b = clean60(translateJa(m[1] + B + m[4] + m[5] + '。'));
      }
      if (!a || !b || a.logi === b.logi || /[,?!]/.test(a.logi)) return null;
      var n = negated61(b);
      if (!n) return null;
      return but ? joined56(a, a.items.concat([item('patu')], n.items), a.logi.replace(/\.$/, '') + ', patu ' + n.logi + '.', b.notes) : joined56(a, n.items.concat([item('patu')], a.items), n.logi + ', patu ' + a.logi, b.notes);
    }
    // Whether he comes or not is important.・It doesn't matter whether he comes.: 節 + ka を主語に置く（文法書 §9、docs/proposals/058）
    function whether58(text) {
      var B = "(is|was|isn't|wasn't|does|doesn't|did|didn't|will|won't|makes|made|depends|depended)", m = new RegExp('^Whether (?:or not )?(.+?)( or not)? ' + B + ' ([^,]+?)[.!]*$', 'i').exec(text), c, p;
      if (m && !m[2]) m = new RegExp('^Whether (?:or not )?(.+) ' + B + ' ((?:not |very |so |really |quite )*(?:matter|important|unimportant|unclear|clear|certain|uncertain|unknown|known|true|a problem|a question|another question|no difference)[^,]*?)[.!]*$', 'i').exec(text), m && (m = [m[0], m[1], '', m[2], m[3]]);
      if (m) { c = m[1]; p = m[3] + ' ' + m[4]; }
      else {
        m = /^It ((?:is|was|isn't|wasn't|doesn't|does not|didn't|did not|makes|made)(?: [\w']+){1,4}?)(?: to (?:me|us|him|her|them|you))? (?:if|whether)(?: or not)? (.+?)(?: or not)?[.!]*$/i.exec(text);
        if (!m || / if /.test(text) && !/matter|difference/.test(m[1])) return null;
        c = m[2]; p = m[1];
      }
      p = p.replace(/^(doesn't|does not|didn't|did not)(?: really)? matter(?: at all| much)?$/i, function (x, a) { return /^did/i.test(a) ? 'was not important' : 'is not important'; }).replace(/^does matter$/, 'is important').replace(/^(makes|made) no difference$/, function (x, a) { return a === 'made' ? 'was not important' : 'is not important'; });
      var a = translateEn(c.charAt(0).toUpperCase() + c.slice(1) + '.'), b = translateEn('It ' + p + '.');
      if (a.unknown.length || b.unknown.length || !/^li .+\.$/.test(b.logi) || /[.,!?] /.test(a.logi) || !/\.$/.test(a.logi) || a.notes.concat(b.notes).some(function (n) { return /入れられ|未対応|解析|見つから/.test(n); })) return null;
      return { lang: 'en', logi: a.logi.slice(0, -1) + ' ka ' + b.logi.slice(3), items: a.items.concat([item('ka')], b.items.slice(1)), notes: a.notes.concat(b.notes), unknown: [] };
    }
    // みんなありがとう・皆さん、おめでとう: 人は、お礼の理由ではなく、呼びかけの相手（docs/proposals/055）
    function callThanks55(text) {
      var m = /^([^、。はがをにてで]{1,10})(、?)(?:本当に|どうも)?(ありがとう|おめでとう)(ございます|ございました)?([。！!]*)$/.exec(text);
      if (!m || JA_GREETING[m[1] + m[3]]) return text;
      if (/^(?:みんな|皆|みなさん|皆さん|皆様)$/.test(m[1]) || /(?:さん|君|くん|ちゃん|先生|様)$/.test(m[1])) return m[1] + '。' + m[3] + (m[4] || '') + '。';
      var r = translateJa(m[1]);
      return !r.unknown.length && isAnimate(r.items) ? m[1] + '。' + m[3] + (m[4] || '') + '。' : text;
    }
    // トムはメアリーが来ると思ったと言った: 内側の文と外側の文を別に読み、つなぐ（docs/proposals/054）。
    // 外側に主語があれば、思った人は同じ人（li・lisu・mi）。なければ、省かれた主語は補わない
    function nestedQuote54(text) {
      var m = /^(?:([^、。はが]{1,12})は、?)?([^。？！?!]+)と(思う|思った|思っている|思っていた|信じている|信じていた|考えている|考えていた|聞いた)と(言う|言った|言っている|言っていた|言います|言いました|聞いた|答えた)。?$/.exec(text);
      if (!m || /(?:思|言|聞|信じ|考え)[^、。]*と$/.test(m[2])) return null;
      var who = m[1] ? (/^(私|僕|俺)$/.test(m[1]) ? '私は' : /(たち|達|ら|みんな|両親|人々)$/.test(m[1]) ? '彼らは' : '彼は') : '';
      var outer = translateJa((m[1] ? m[1] + 'は' : '') + '彼が寝ると' + m[4] + '。'), inner = translateJa(who + m[2] + 'と' + m[3] + '。');
      var tail = / li neo\.$/;
      if (!tail.test(outer.logi) || outer.unknown.length || !/^(?:(?:li|mi|lisu) )?(?:pasu |konu )*(?:omo|pipo|oo|kanao) [^!?]+\.$/.test(inner.logi)) return null;
      var o = outer.items.slice(), n = o.length;
      while (n && o[n - 1].w !== 'li') n--;
      return { lang: 'ja', logi: outer.logi.replace(tail, ' ') + inner.logi, items: o.slice(0, n - 1).concat(inner.items), notes: outer.notes.concat(inner.notes).filter(function (x, i, a) { return a.indexOf(x) === i; }), unknown: inner.unknown };
    }

    function translate(text, lang) {
      text = String(text || '').trim();
      if (!/[ぁ-んァ-ヶ一-鿿]/.test(text)) text = synEn63(text).replace(/\b(go|goes|went|gone) by(?=[.,!?]|$| (?:so|very|quickly|fast|since|without|before|and|in a|like)\b)/g, function (m, g) { return { go: 'pass', goes: 'passes', went: 'passed', gone: 'passed' }[g]; }).replace(/\b(go|goes|went|going|gone) on a ((?:\w+ )?(?:trip|vacation|picnic|journey|tour|date|drive|hike|cruise|walk))\b/g, function (m, g, n) { return ({ go: 'take', goes: 'takes', went: 'took', going: 'taking', gone: 'taken' })[g] + ' a ' + n; });
      text = syn63(text).replace(/(仕事|勤務|食事|授業|滞在|休暇|旅行|留守|会議|試験|戦争|休憩|運転)中(?=[に、は])/g, '$1の間').replace(/の間、/g, 'の間に、').replace(/の間は(?=[^、。]*[。]?)/g, 'の間に');
      // 点検 第4回の §5 の1・23: 名前、こんにちは → こんにちは、名前。心配しないで、〜 → 心配しないで。〜（docs/proposals/063）
      text = text.replace(/([0-9０-９一二三四五六七八九十]+)番(?=(?:ホーム|線|ゲート|出口|教室|窓口|テーブル|バス|の?部屋))/g, '$1番の').replace(/番のの/g, '番の').replace(/何番(?=(?:です|だ|の|[？?。]|$))/g, '何の番号').replace(/番号の(?=ですか)/g, '番号').replace(/(^|[。、])(?:次|今度|こんど)は([^、。はがを]{1,8})の番(?=(?:だ|です|よ|[。！!]|$))/g, '$1次の番は$2');
      text = text.replace(/(^|[.!?]\s+)(?:Oh,? |Ah,? |Hey,? )?(Hello|hello|Hi|hi|Hey|Good morning|Good evening|Good afternoon|Good night|Goodbye|Bye) (?=(?:(?:Mr|Mrs|Ms|Miss|Dr)\.? )?[A-Z][a-z]+(?:[.!,]|$))/g, function (m, p, g) { return p + cap63(g) + ', '; });
      text = text.replace(/(^|[。！？!?]\s*)([^、。！？!?はがを\s]{1,10}(?:さん|くん|君|ちゃん|先生|様|さま|みんな|皆さん)|[ァ-ヶー]{2,8}|皆さん|みんな)、(こんにちは|こんばんは|おはよう(?:ございます)?|はじめまして|さようなら|さよなら|おやすみ(?:なさい)?)(?=[。！!]|$)/g, '$1$3、$2')
        .replace(/(^|[。！？!?]\s*)心配しないで、/g, '$1心配しないで。').replace(/の([一-鿿][^、。のはがをに]{0,3}|しめ|あけ|つかい|つくり)かた(?=[をがはも])/g, 'の$1方').replace(/のしめ方/g, 'の閉め方').replace(/のあけ方/g, 'の開け方').replace(/のつかい方/g, 'の使い方').replace(/のつくり方/g, 'の作り方');
      var idNotes = [], src48 = text = idiom48(pre48(text), idNotes);
      // すみません、トイレはどこですか・Good morning, how are you?: あいさつのあとは、別の文として読む（docs/proposals/035）
      text = text.replace(/(?:(?:子供|子ども|こども)(?:の|だった)|小さい|幼い)(?:とき|時|ころ|頃)から/g, '子供の時間から').replace(/いつまでも/g, 'ずっと').replace(/([うくすつぬぶむぐる])には(?=(?:[一-鿿]+[ぁ-ん]?|[ぁ-ん]{1,4})すぎ)/g, '$1ために').replace(/(?:みんな|皆|全員|誰も)が([^、。]{1,12})[をが]好きなわけ/g, 'みんなが$1を好むわけ')
        .replace(/^(これ|それ|あれ|こちら)[がは]([^、。はが]{1,12})で、(?=(?:これ|それ|あれ|こちら)[がは])/, '$1は$2です。').replace(/([るうくすつぬぶむぐたいだ])って(?:本当|ほんと)(?:なの|ですか|か)?([？?])/g, '$1のは本当ですか$2').replace(/(^|[、。])それは助か(る|ります)/g, '$1それは役に立つ').replace(/段ボール箱?/g, '箱').replace(/(^|[、。は])うち(?=[にでへ](?:た|あ|い|来|帰|遊|泊|も))/g, '$1家').replace(/もらいに(?=行|来)/g, '受け取りに').replace(/の(近く|そば|隣|前|後ろ|上|下|中|横)(?=[。]?$)/, 'の$1で')
        .replace(/^(春|夏|秋|冬|朝|夜|梅雨|[月火水木金土日]曜日)は([^、。はが]+)(から|ので)(大?嫌い|大?好き)(だ|です)/, '$2$3$1が$4$5').replace(/将来(?:は)?、/g, '将来に').replace(/([はも])将来(?=[一-鿿ァ-ヶ])(?!性|像|的)/g, '$1将来に')
        .replace(/(^|[、。]|[はがも])(?:いりません|いらない(?:です)?|要りません|必要ない(?:です)?|必要(?:が|は)?ありません|必要(?:が|は)ない(?:です)?)(?=[。！!よ]|$)/g, '$1必要ではない').replace(/(^|[、。]|[はがも])(?:い|要)ります(?=か)/g, '$1必要です').replace(/(ほう|方)が([^、。はがを]{1,8}?)のため(?=(?:です|だ)(?:よ|[。！!]|$))/g, '$1が$2に良い〔良〕').replace(/〔良〕だ?/g, '').replace(/のため(?=(?:です|だ)(?:よ|[。！!]|$))/g, 'のための物').replace(/両替はどこで/g, 'どこでお金を交換').replace(/両替(?:を)?(?=[しで])/g, 'お金を交換').replace(/([一-鿿ァ-ヶー]{2,})用(?=です|だ|[。]|$)/g, function (m, a) { return /(使|利|費|信|作|専|採|雇|引|応|適|活|実|日常|無|愛|通|急|御|器)$/.test(a) ? m : a + 'のための物'; }).replace(/(テレビ|エアコン|パソコン|ラジオ|暖房|冷房)がつか(ない|なかった|ません)/g, '$1が動か$2')
        .replace(/([0-9０-９一二三四五六七八九十百]+)番(?=(?:の[^、。]|だ|です|に|を|が|は|と|$|[。？?！!]))/g, function (m, a) { return a === '一' ? m : a + '番目'; }).replace(/([0-9０-９一二三四五六七八九十百]+)ページ(?=(?:を(?:開|見|読んで|出)|に|の))/g, '$1番目のページ').replace(/一番目(?=だ|です|の(?!見)|に)/g, '最初').replace(/([^、。はが]+)を([0-9０-９一二三四五六七八九十百]+)ページ(?=読|書|コピ|印刷|進)/g, '$1の$2ページを').replace(/何て(?=読)/g, 'どう').replace(/もちろん、(?=[^。]*[？?])/g, 'もちろん。').replace(/([てで])て(?:も)?(?=いい(?:$|[よです。？?]))/g, '$1も').replace(/正解(?=だ|です|[。！!]|$)/g, '正しい').replace(/(掃除)?当番/g, function (m, a) { return a ? '掃除の〔番〕' : '〔番〕'; }).replace(/班/g, 'グループ').replace(/(^|[。、はも])(?:お)?先に(?=(?:帰|行|食べ|寝|始め|出|入|着|来|やっ))/g, '$1〔先〕')
        .replace(/^((?!.*(?:何|誰|どこ|いつ|どう|なぜ|は|が))[^？?]*)(行か|食べ|飲ま|見|やら|遊ば|し|会わ|泳が|出かけ|休ま|寄ら|乗ら|買わ|頼ま|始め)ない(?:か)?([？?])$/, function (m, a, b, c) { return a + ({ 行か: '行き', 飲ま: '飲み', やら: 'やり', 遊ば: '遊び', 会わ: '会い', 泳が: '泳ぎ', 休ま: '休み', 寄ら: '寄り', 乗ら: '乗り', 買わ: '買い', 頼ま: '頼み' }[b] || b) + 'ませんか。'; })
        .replace(/新しくできた(?=[一-鿿ァ-ヶ])/g, '新しい').replace(/([るうくすつぬぶむぐたいだ])かも(?:ね|よ|な)?(?=[。！!]|$)/g, '$1かもしれない').replace(/(来|着い|帰っ|起き|始め|終わっ|食べ|出)たところ(?=[。！!]|$)/g, '$1たところだ').replace(/だけでいい(?=です|よ|[。]|$)/g, 'だけが欲しい').replace(/改札口?/g, '門')
        .replace(/([^、。]*[らかわがさたなばまいきぎしじちにびみりえけげせてねべめれこ])ない(?:と|とね)(?=[。！!]?$)/g, function (m, a) { return /(帰ら|行か|し|やら|起き|寝|急が|食べ|出|買わ|勉強し|戻ら|払わ|書か|読ま|連絡し|電話し)$/.test(a) ? a + 'なければならない' : m; })
        .replace(/どちらから(?=いらっしゃ|お?来|来ま|お越し)/g, 'どこから').replace(/から(?:いらっしゃい|お越しになり)ま(した|す)/g, 'から来ま$1').replace(/(なん|何)て(?=言|いっ)/g, '何と').replace(/何でも(?=いい|良い|大丈夫|OK|かまわ)/g, '〔何でも〕は').replace(/お?腹(?=いっぱい)/g, 'お腹が').replace(/(^|[。、は])撮(?=ら|り|っ|る)/g, '$1写真を撮').replace(/まだまだ(?=です|だ|$|[。よ])/g, 'まだ').replace(/お大事に(?:してください|どうぞ|なさってください)?/g, '早く良くなってください')
        .replace(/^([^、。]+)、(ありがとう(?:ございます|ございました)?|ごめん(?:なさい|ね)?|すみません(?:でした)?)([。！!]?)$/, function (m, a, b, c) { return /[てでら]$/.test(a) ? m : a + '。' + b + c; }).replace(/^(?:ほんと|本当)(?:だ|に)、(?=.)/, '本当だ。').replace(/もうすぐ/g, 'すぐに').replace(/あと少しで/g, 'すぐに')
        .replace(/(ここ|そこ|日本|[ァ-ヶー]{2,})は(?:これが)?初めて(ですか|です|だ|なの|なんです)?(?=[。？?！よ]|$)/g, function (m, a, b) { return '初めて' + a + 'に来' + (b === 'ですか' || b === 'なの' ? 'ましたか' : 'ました'); }).replace(/^([^はが、]{1,6})の番(?=だ|です|が|は|に|[？?。]|$)/g, '$1の〔番〕')
        .replace(/(^|[、。]|もう|[^のに、。]は|いつでも)(準備|用意|支度|したく)(?:が|は)?(?:もう)?(?:でき|出来|整)(?:た|ました|て(?:い)?(?:る|ます))(か)?(?=よ|[。？?！!]|$)/g, '$1〔用意済〕だ$3').replace(/(資料|書類|夕食|夕飯|朝食|昼食|[朝昼晩]?(?:ご飯|御飯|ごはん)|食事|料理|お茶|風呂)(?:の(?:準備|用意|支度))?(が|は)(?:もう)?(?:でき|出来)(?:た|ました|て(?:い)?(?:る|ます))(か)?(?=よ|[。？?！!]|$)/g, '$1$2〔用意済〕だ$3')
        .replace(/^([^。]*?)([^。、]*(?:[ただ]|[一-鿿ぁ-ん][るうくすつぬぶむぐ]))だけ(?:だ|です)?(?:よ)?([。！!]?)$/, '$1〔限〕$2$3').replace(/は([^、。はが]+から[^、。はが]+)まで(?:だ|です)(?:よ)?(?=[。]|$)/g, 'は$1まで続く').replace(/は([^、。はが]*(?:時半?|[月日]|曜日))から(?:だ|です)?(?:よ|ね)?(か)?([？?。]?)$/g, function (m, a, b, c) { return b || /[？?]/.test(c) ? 'は' + a + 'に始まりますか' + c : m; })
        .replace(/上の子(?!供)/g, '年上の子供').replace(/下の子(?!供)/g, '年下の子供').replace(/([0-9０-９一二三四五六七八九十]+歳)で、/g, '$1です。').replace(/効かない/g, '役に立たない').replace(/が効(く|いた|きます|きました)/g, function (m, a) { return 'が役に立' + { 'く': 'つ', 'いた': 'った', 'きます': 'ちます', 'きました': 'ちました' }[a]; })
        .replace(/^(分かった|わかった|分かりました|わかりました|了解(?:です|しました)?|オッケー)(?![^、。！!])[、。！!]*(?=.|$)/i, '分かった。').replace(/^(また(?:明日|来週)ね?|じゃあね|またね|いいなあ?|いいね)、(?=.)/, function (m, a) { return (/^いい/.test(a) ? 'いいね' : a) + '。'; })
        .replace(/あと([0-9０-９一二三四五六七八九十]+)分で/g, function (m, a) { return (a === '十' ? '10' : a) + '分で'; }).replace(/([^0-9０-９一二三四五六七八九十]|^)十分で(?=(?:着|終|でき|出来|行|来|戻|帰|作|食べ))/g, '$110分で').replace(/([分間日年月])で終わ(?=[るりっ])/g, '$1以内に終わ').replace(/(時半?)で終わ(?=[るりっ])/g, '$1に終わ').replace(/全然(?=大丈夫|平気|いい(?:$|[よです。])|問題な)/g, '')
        .replace(/((?:今日|明日|今夜|今晩|週末|来週|[月火水木金土日]曜日?|午前|午後|朝|昼|夜|夕方)(?:なら|は|も))空いて(?:い)?(?:る|ます)/g, '$1暇だ').replace(/((?:今日|明日|今夜|今晩|週末|来週|[月火水木金土日]曜日?|午前|午後|朝|昼|夜|夕方))なら(?=暇|大丈夫|いい|忙し)/g, '$1は').replace(/^(今日|明日|今夜|今晩|週末|来週|[月火水木金土日]曜日?|午前|午後|朝|昼|夜|夕方)、?(?=(?:暇|忙しい|休み|空いてる|大丈夫)[？?]$)/, '$1は').replace(/だいぶ|大分(?!県|市)/g, 'とても')
        .replace(/(^|[。、はが])もう(寝る|寝ます|帰る|帰ります|行く|行きます|行かなきゃ|行かないと|行かなければ|出る|出ます)/g, '$1今$2').replace(/([^、。はがを]{0,6}[^、。はがをのて])でいい(?=(?:です)?よ?[。！!]?$)/g, function (m, a) { return /(ここ|そこ|ま|後|あと|まま|人|こと|の)$/.test(a) ? m : a + 'は大丈夫'; })
        .replace(/((?:[しさたるかなま]い|(?<![匂違願戦占思想笑祝誓疑争扱問使洗習買会歌])[一-鿿]い|くない))の(?=[はが](?:苦手|得意|嫌い|大嫌い))/g, '$1物')
        .replace(/([0-9０-９一二三四五六七八九十何]+時(?:半|[0-9０-９一二三四五六七八九十]+分)?|[0-9０-９一二三四五六七八九十]+[月日]|昼|正午)(?:ごろ|ころ|頃)(?:に(?!なる))?(?=[^のはかでまへ]|$)/g, '約$1に').replace(/([時分月日])(?:ごろ|頃)(?=まで|から)/g, '$1').replace(/約(.+?)に([。？?！!]|$)/, '約$1$2').replace(/([0-9０-９一二三四五六七八九十何]+時(?:半|[0-9０-９一二三四五六七八九十]+分)?)(?:以降|(?:すぎ|過ぎ)(?!た|て|る))(?=に|は|な)/g, '$1のあと').replace(/([0-9０-９一二三四五六七八九十何]+時(?:半|[0-9０-９一二三四五六七八九十]+分)?)(?:以前|前)(?=に|は)/g, '$1の前').replace(/駅前(?=の|で|は)/g, '駅の前')
        .replace(/((?:[しさたるかなま]い|(?<![匂違願戦占思想笑祝誓疑争扱問使洗習買会歌])[一-鿿]い|くない))の(?=が(?:いい|良い|よい|欲し|ほし|あ[りる])|を(?:くだ|下さ|見せ|買|選|取|着|貸|くれ|もら|探|頼))/g, '$1物').replace(/((?:安|高|大き|小さ|新し|古|甘|辛|赤|青|白|黒|軽|重|長|短|かわい)い)の(?=が(?:大?好き|嫌い))/g, '$1物')
        .replace(/っけ(?=[？?。]|$)/g, 'か').replace(/([るうくすつぬぶむぐ])予定(?=[？?]|$)/g, '$1つもり').replace(/後にし(?=て|ろ|な)/g, 'あとでし').replace(/(のあと|の前|まで|から)なら(?=いい|良い|大丈夫)/g, '$1は').replace(/は(?=しばしば|たびたび)/g, 'は、').replace(/わざわざ(?=[^。]*[てで][^。]*ありがとう)/g, '').replace(/([てで])(?:いただいて|くださって|くれて)、?(?:本当に|どうも)?ありがとう(?:ございます|ございました)?/g, '$1くれてありがとう').replace(/^why (?:don't|do not) we (?!know|have|like|want|need|understand|see any)(.+?)\?$/i, "let's $1.").replace(/申し訳(?:あり|ござい)ません/g, 'すみません').replace(/(見に|食べに|飲みに|買いに|遊びに|泳ぎに|一緒に)行かない[？?]/g, '$1行きませんか。').replace(/(一緒に[^。？?]*)(食べ|飲ま|見|帰ら|歌わ|遊ば|やら)ない[？?]/g, function (m, a, v) { return a + ({ 飲ま: '飲み', 帰ら: '帰り', 歌わ: '歌い', 遊ば: '遊び', やら: 'やり' }[v] || v) + 'ませんか。'; }).replace(/(^|[。！？!?]\s*)(すみません|すいません|ごめん(?:なさい|ね)?|おはよう(?:ございます)?|こんばんは|おやすみ(?:なさい)?|ありがとう(?:ございま(?:す|した))?|もしもし|おめでとう(?:ございます)?|久しぶり(?:です|だ)?ね?|いらっしゃいませ|お疲れ様(?:です|でした)?)(?:が|けど)?、\s*(?=.)/g, '$1$2。')
        .replace(/(^|[.!?]\s+)(good (?:morning|afternoon|evening|night)|excuse me|thanks|thank you|congratulations|welcome back)(?: but)?,\s+(?=[A-Za-z]+[ ']+[A-Za-z])/gi, '$1$2. ');
      if (!text) return { lang: lang || 'ja', logi: '', items: [], notes: [], unknown: [] };
      var l = (!lang || lang === 'auto') ? detectLanguage(text) : lang;
      if (l === 'en') text = numbersEn(barePP54(text));
      var res48 = l === 'en' ? (options.pending ? translateEnWithPending(text) : whether58(text) || notBut61(text, 'en') || translateEn(text)) : skillOrTe60(text) || notBut61(text, 'ja') || notNeedBe59(text) || nestedQuote54(text) || relCompare56(text) || helpTwo56(text) || countedGive57(counted57(seenWhile56(callThanks55(text))));
      lostCheck48(src48, res48, l);
      if (res48 && idNotes.length) res48.notes = idNotes.concat(res48.notes);
      if (res48 && /888[0-9]{13}|xmeans/.test(res48.logi + res48.notes.join() + res48.unknown.join())) {   // 包んだ小数が残っていたら、もとの形に戻す
        res48.logi = unpackDecimal(res48.logi); res48.notes = res48.notes.map(unpackDecimal); res48.unknown = res48.unknown.map(unpackDecimal);
      }
      return res48;
    }

    return { translate: translate, detectLanguage: detectLanguage, numberToLogi: numberToLogi, kanaToLogi: kanaToLogi };
  }

  return { createTranslator: createTranslator, numberToLogi: numberToLogi, PENDING_MARK: PENDING_MARK };
});
