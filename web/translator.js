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

  // 数字 → Logi の数詞列（docs/grammar.md §5）。999,999 まで。1万以上は「千」がいくつあるかで数える（docs/proposals/028）
  function numberToLogi(n) {
    if (n === 0) return ['ni'];
    if (n > 999999) return ['[' + n + '?]'];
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
      text = text.replace(/\b(Mr|Mrs|Ms|Dr|Miss|Prof)\.?\s+(?=[A-Z][a-z])/g, '');
      var CAPS_AFTER = /^\s+(is|was|has|had|will|can|could|would|must|should|may|and|does|did|says|said|likes|[a-z]+ed|[a-z]+s)\b/;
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
        if (nextW && !BE[nextW] && !PREPS[nextW] && !AUX_START[nextW] && nextW !== 'and' && nextW !== 'or' && (findNoun(nextW) || findAdj(nextW)) && !findAdv(nextW)) return key;
        var before = src.slice(0, at);
        if (/\b(an?|the|am|are|was|were)\s+$/i.test(before) || (/\b(he|she|who|i|not)\s+(is|am|was)?\s*(not\s+)?$/i.test(before) || /xnm[a-z]+\s+(is|was)\s+$/.test(before)) || /\bis\s+$/.test(before) && !/\b(this|that|it|language)\s+is\s+$/i.test(before)) return key + ' person';
        return key + ' language';
      });
      // in Japan（場所の名前）は、日本語の「日本で」と同じ atute（docs/proposals/029）
      text = text.replace(/\b([Ii])n (xnm[a-z]+)(?! (?:language|people|person)\b)/g, function (m, i0, k) {
        return NAME_BY_KEY[k] && /^(country|place)$/.test(NAME_BY_KEY[k].name) ? (i0 === 'I' ? 'At ' : 'at ') + k : m;
      });
      // 表にない、文の途中の大文字の語（辞書にもない）→ つづりから音を作る
      return text.replace(/\b[A-Z][a-z]+\b/g, function (m, at, src) {
        var low = m.toLowerCase();
        if (m.length < 2 || knownToTranslator(low) || own(MONTHS, low) || own(EN_ABSORBED, low)) return m;
        if (initialAt(src, at) && !(/^(?:(?:[kgsztdnhbpmyrwjf]|sh|ch|ts|ky|ry)?[aiueo]n?){2,}$/i.test(m) && CAPS_AFTER.test(src.slice(at + m.length)))) return m;
        var w = spellToLogi(m);
        var key = nameKey(m);
        if (!NAME_BY_KEY[key]) NAME_BY_KEY[key] = soundName(w, '', m);
        made.push(m + ' → ' + NAME_BY_KEY[key].w);
        return key;
      });
    }
    function unmarkNames(x) {
      return x.replace(/xnm[a-z]+/g, function (k) { return NAME_BY_KEY[k] ? NAME_BY_KEY[k].en[0] : k; });
    }

    var ICHIDAN_KANJI = { '見': 1, '着': 1, '寝': 1 };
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
            ['くる', {}], ['きた', { past: true }], ['きます', {}], ['きました', { past: true }], ['きて', { te: true }], ['来る', {}], ['来た', { past: true }], ['来ます', {}], ['来ました', { past: true }], ['来て', { te: true }],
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
      else if (/する$/.test(ja)) potential = null;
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
        ['べきだ', 'べきです', 'べきである'].forEach(function (x) { forms.push([ja + x, { modal: 'sati' }]); });
        ['べきだった', 'べきでした', 'べきであった'].forEach(function (x) { forms.push([ja + x, { modal: 'sati', past: true }]); });
        ['べきではない', 'べきでない', 'べきじゃない', 'べきではありません'].forEach(function (x) { forms.push([ja + x, { modal: 'sati', neg: true }]); });
        ['べきではなかった', 'べきじゃなかった'].forEach(function (x) { forms.push([ja + x, { modal: 'sati', neg: true, past: true }]); });
        ['必要がある', '必要があります', '必要が有る'].forEach(function (x) { forms.push([ja + x, { modal: 'masi' }]); });
        ['必要があった', '必要がありました'].forEach(function (x) { forms.push([ja + x, { modal: 'masi', past: true }]); });
        ['必要はない', '必要がない', '必要はありません', '必要がありません'].forEach(function (x) { forms.push([ja + x, { modal: 'kani', neg: true }]); });
        ['必要はなかった', '必要がなかった', '必要はありませんでした'].forEach(function (x) { forms.push([ja + x, { modal: 'kani', neg: true, past: true }]); });
        if (stemTa) ['ほうがいい', '方がいい', 'ほうがよい', '方がよい', '方が良い', 'ほうが良い'].forEach(function (x) { forms.push([stemTa + x, { modal: 'sati' }]); });
        var pas = ja === '来る' ? null : /する$/.test(ja) ? ja.slice(0, -2) + 'され' : potential === base + 'られ' ? potential : stemA ? stemA + 'れ' : null;
        if (pas) {
          // 一段の「〜られる」は可能と同じ形。「〜に・〜によって」の人があるときだけ受け身と読む（passMaybe）
          var pt = potential === pas ? { passMaybe: true } : { pass: true };
          [['る', {}], ['ない', { neg: true }], ['た', { past: true }], ['なかった', { neg: true, past: true }], ['ます', {}], ['ました', { past: true }], ['ません', { neg: true }],
            ['ませんでした', { neg: true, past: true }], ['ている', {}], ['ています', {}], ['ていた', { past: true }], ['ていました', { past: true }], ['てきた', { past: true }], ['て', { te: true }], ['ており', { te: true }]].forEach(function (f) {
            var tg = Object.assign({}, f[1], pt);
            if (pt.passMaybe && f[0].charAt(0) !== 'て') tg.modal = 'kani';
            else if (pt.passMaybe) { delete tg.passMaybe; tg.pass = true; }
            forms.unshift([pas + f[0], tg]);
          });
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

    // 変化（docs/proposals/015）: 〜になる・〜くなる（pekomo）と、〜にする・〜くする（koso）。〜てきた は過去、〜ていく は現在として読む（きた・いく は訳さない）
    var CHANGE_FORMS = [['なる', {}], ['ならない', { neg: true }], ['なった', { past: true }], ['ならなかった', { neg: true, past: true }],
      ['なります', {}], ['なりました', { past: true }], ['なりません', { neg: true }], ['なりませんでした', { neg: true, past: true }],
      ['なってきた', { past: true }], ['なってきました', { past: true }], ['なっていく', {}], ['なっていきます', {}],
      ['なっている', { past: true }], ['なっています', { past: true }], ['なっていた', { past: true }], ['なっていました', { past: true }], ['なってしまった', { past: true }], ['なってしまいました', { past: true }]];
    var MAKE_FORMS = [['する', {}], ['しない', { neg: true }], ['した', { past: true }], ['しなかった', { neg: true, past: true }],
      ['します', {}], ['しました', { past: true }], ['しません', { neg: true }], ['しませんでした', { neg: true, past: true }]];
    var CHANGE_KINDS = { CHG: 1, BECOME: 1, CHGMAKE: 1, MAKE: 1 };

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
              if (byW.pekomo) CHANGE_FORMS.forEach(function (f) { addJa(st + 'く' + f[0], { k: 'CHG', e: e, tags: f[1] }); });
              if (byW.koso) MAKE_FORMS.forEach(function (f) { addJa(st + 'く' + f[0], { k: 'CHGMAKE', e: e, tags: f[1] }); });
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
            // 静かになる・静かにする: 副詞の「静かに」より長く一致させるため、な形容詞ごとに登録する
            if (byW.pekomo) CHANGE_FORMS.forEach(function (f) { addJa(s.slice(0, -1) + 'に' + f[0], { k: 'CHG', e: e, tags: f[1] }); });
            if (byW.koso) MAKE_FORMS.forEach(function (f) { addJa(s.slice(0, -1) + 'に' + f[0], { k: 'CHGMAKE', e: e, tags: f[1] }); });
          } else if (/の$/.test(s)) {
            addJa(s, { k: 'ADJ', e: e, tags: {}, attr: true });
          } else {
            addJa(s, { k: 'ANA', e: e });
            // 開いた → 開いている（結果の状態）。形容詞のまま pio + 形容詞（docs/proposals/023）
            if (/た$/.test(s)) {
              var rs = s.slice(0, -1);
              [['ている', {}], ['ています', {}], ['ていた', { past: true }], ['ていました', { past: true }], ['ていない', { neg: true }],
                ['ていません', { neg: true }], ['ていなかった', { neg: true, past: true }]].forEach(function (f) { addJa(rs + f[0], { k: 'ADJ', e: e, tags: f[1] }); });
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
    // 結果の状態の〜ている（錆びている・乾いている）: 動詞の過去形と同じ形の形容詞（錆びた・乾いた）があるときは、進行（konu）にせず、
    // pio + 形容詞にする（docs/proposals/023）
    lexicon.forEach(function (e) {
      if (e.pos !== 'verb' || e.w === 'pio') return;
      e.ja.forEach(function (sj) {
        var vf = verbForms(sj);
        var adjTok = vf.stemTa ? jaMap[vf.stemTa] : null;
        if (!adjTok || adjTok.k !== 'ANA' || !adjTok.e || adjTok.e.pos !== 'adj' || !vf.stemTe) return;
        [['いる', {}], ['います', {}], ['いた', { past: true }], ['いました', { past: true }], ['いない', { neg: true }], ['いません', { neg: true }]].forEach(function (f) {
          jaMap[vf.stemTe + f[0]] = { k: 'ADJ', e: adjTok.e, tags: f[1] };
        });
      });
    });
    // かな書きの、よく使う動詞・名詞（docs/proposals/030）。辞書の見出しは増やさず、表記だけを読む
    [['いう', '言う'], ['わかる', '分かる'], ['つくる', '作る'], ['つかう', '使う'], ['おもう', '思う'], ['みる', '見る'], ['たべる', '食べる'], ['のむ', '飲む'], ['もつ', '持つ'],
      ['まつ', '待つ'], ['かく', '書く'], ['よむ', '読む'], ['はなす', '話す'], ['あう', '会う'], ['しる', '知る'], ['おきる', '起きる'], ['とる', '取る'], ['おしえる', '教える'], ['やめる', '止める'],
      ['みつける', '見つける'], ['おぼえる', '覚える'], ['わすれる', '忘れる'], ['はじめる', '始める'], ['おわる', '終わる'], ['あるく', '歩く'], ['はしる', '走る'], ['ねる', '寝る'], ['みせる', '見せる'],
      ['いく', '行く'], ['くる', '来る'], ['やる', 'する'], ['降る', '落ちる'], ['ふる', '落ちる']].forEach(function (k) {
      var ent = null;
      lexicon.some(function (e) { if (e.pos === 'verb' && e.ja.indexOf(k[1]) >= 0) { ent = e; return true; } return false; });
      if (!ent) return;
      var fs = k[0] === 'くる' ? [['くる', {}], ['きた', { past: true }], ['きて', { te: true }], ['きている', { prog: true }], ['きています', { prog: true }], ['きていない', { prog: true, neg: true }], ['きます', {}], ['きました', { past: true }], ['こない', { neg: true }], ['こなかった', { neg: true, past: true }], ['きてください', { imp: true, polite: true, endOnly: true }]] :
        k[0] === 'いく' ? [['いく', {}], ['いって', { te: true }], ['いきます', {}], ['いきました', { past: true }], ['いかない', { neg: true }], ['いこう', { hort: true, endOnly: true }], ['いきたい', { aux: 'wonuto' }]] : verbForms(k[0]);
      fs.forEach(function (f) { if (f[1].modal !== 'kani' && !f[1].pass && !f[1].passMaybe && !jaMap[f[0]]) addJa(f[0], { k: 'V', e: ent, tags: f[1] }); });
    });
    [['ひと', '人'], ['こども', '子供'], ['ともだち', '友達'], ['みず', '水'], ['おかね', 'お金'], ['いえ', '家'], ['くるま', '車'], ['ほん', '本'], ['しごと', '仕事'], ['いま', '今']].forEach(function (k) {
      if (jaMap[k[1]] && !jaMap[k[0]] && k[0].length > 2) addJa(k[0], jaMap[k[1]]);
    });
    // いる（存在）は ある と同じ alo に対応させる
    verbForms('いる').forEach(function (f) { addJa(f[0], { k: 'V', e: byW.alo, tags: f[1] }); });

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

    // 名詞・な形容詞 + になる／にする（docs/proposals/015）
    if (byW.pekomo) CHANGE_FORMS.forEach(function (f) { addJa('に' + f[0], { k: 'BECOME', tags: f[1] }); });
    if (byW.koso) MAKE_FORMS.forEach(function (f) { addJa('に' + f[0], { k: 'MAKE', tags: f[1] }); });

    // 動詞に続く表現（docs/proposals/018）: 〜たい（wonuto）・〜始める（sutato）・〜終わる（pino）・〜続ける（konupo）は、その語 + 動詞の動名詞。
    // 〜すぎる は副詞 tui。〜やすい（ise）・〜にくい（tipike）は pio + 形容詞 + 動名詞。辞書の語を先に登録したあとに足す（同じ綴りは辞書が優先）
    var AUX_V = [];   // 動詞のあとに付く形: [接尾辞, タグ]（すべての動詞で共通なので、先に作っておく）
    var AUX_ADJ = []; // [接尾辞, 形容詞の語, タグ]
    if (byW.wonuto) iAdjForms('たい').forEach(function (f) { AUX_V.push([f[0], Object.assign({ aux: 'wonuto' }, f[1])]); });
    [['sutato', ['始める', 'はじめる']], ['pino', ['終わる', 'おわる', '終える']], ['konupo', ['続ける', 'つづける']]].forEach(function (a) {
      if (byW[a[0]]) a[1].forEach(function (x) { plainForms(x).forEach(function (f) { AUX_V.push([f[0], Object.assign({ aux: a[0] }, f[1])]); }); });
    });
    if (byW.tui) ['すぎる', '過ぎる'].forEach(function (x) { plainForms(x).forEach(function (f) { AUX_V.push([f[0], Object.assign({ too: true }, f[1])]); }); });
    [['ise', ['やすい']], ['tipike', ['にくい', '難い']]].forEach(function (a) {
      if (byW[a[0]]) a[1].forEach(function (x) { iAdjForms(x).forEach(function (f) { AUX_ADJ.push([f[0], byW[a[0]], f[1]]); }); });
    });
    // 使役の語幹のあとに続く形（させる・させた・させない …）。te・ながら などは対象外
    var CAUS_TAGS = { 'る': {}, 'ます': {}, 'た': { past: true }, 'ました': { past: true }, 'ない': { neg: true }, 'ません': { neg: true },
      'なかった': { neg: true, past: true }, 'ませんでした': { neg: true, past: true } };
    var CAUS_END = /^(ませんでした|なかった|ました|ません|ます|ない|る|た)/;
    // 経験・たばかり・つもり・予定・ことにする（docs/proposals/020）。動詞のあとの決まった言い方を、字面で見て1つの動詞の語にする。
    // 経験は pinu（+ nepi / epepi）、たばかり は onuli + 過去、つもり・予定 は pulao、ことにする は poso（どちらも動詞の動名詞つき）
    var TA_SUFFIX = [[/^こと[がは](ある|あります)/, { exp: true }], [/^こと[がは](ない|ありません)/, { exp: true, expNeg: true }],
      [/^ばかり(だ|です|でした|だった)/, { just: true }], [/^ところ(だ|です|でした|だった)/, { just: true }]];
    // 〜ているところだ（最中）は「ところ」を訳さず、進行（konu）だけ（docs/proposals/022）
    var PROG_SUFFIX = [[/^ところ(?:だ|です)/, { prog: true }], [/^ところ(?:でした|だった)/, { prog: true, past: true }]];
    var PLAIN_SUFFIX = [];
    if (byW.pulao) PLAIN_SUFFIX.push([/^(?:つもり|予定)(?:だ|です)/, { aux: 'pulao' }], [/^(?:つもり|予定)(?:でした|だった)/, { aux: 'pulao', past: true }],
      [/^つもり(?:はない|はありません|ではない|じゃない)/, { aux: 'pulao', neg: true }]);
    // 〜するところだ（これから）は suni、〜ようになる は pekomo + 動名詞、〜ことになる（他の人が決めた）は somena を主語にした poso + 動名詞（docs/proposals/022）
    if (byW.suni) PLAIN_SUFFIX.push([/^ところ(?:だ|です)/, { soon: true }], [/^ところ(?:でした|だった)/, { soon: true, past: true }]);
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
    function onlyTags(tags, keys) {
      var own = Object.keys(tags || {});
      return own.length === keys.length && own.every(function (k) { return keys.indexOf(k) >= 0; });
    }
    // 動詞の語 tok の直後（rest）が、上の言い方なら、{ tok, len } を返す
    function verbSuffix(tok, rest) {
      var rules = onlyTags(tok.tags, ['past']) ? TA_SUFFIX : onlyTags(tok.tags, []) ? PLAIN_SUFFIX : onlyTags(tok.tags, ['prog']) ? PROG_SUFFIX :
        onlyTags(tok.tags, ['modal']) && tok.tags.modal === 'kani' ? ABIL_SUFFIX : null;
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
    lexicon.forEach(function (e) {
      if (e.pos !== 'verb' || e.w === 'pio') return;
      e.ja.forEach(function (s) {
        var stem = verbForms(s).stemI;
        if (!stem || s === 'いる') return;
        AUX_V.forEach(function (f) { addJa(stem + f[0], { k: 'V', e: e, tags: f[1] }); });
        // 使役（食べさせる・書かせる・来させる）: 語幹だけ登録し、あとに続く る・た・ない などは字面で読む（verbSuffix と同じ作り）
        if (byW.koso) {
          var vfc = verbForms(s);
          var cs = /する$/.test(s) ? s.slice(0, -2) + 'させ' : !vfc.stemA ? null : vfc.stemA === vfc.stemI ? vfc.stemA + 'させ' : vfc.stemA + 'せ';
          if (cs) addJa(cs, { k: 'CAUS', e: e });
        }
        AUX_ADJ.forEach(function (f) { addJa(stem + f[0], { k: 'ADJ', e: f[1], tags: f[2], gerundOf: e }); });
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
    var BENEFIT_FORMS = [['あげる', 'give', {}], ['あげた', 'give', { past: true }], ['あげない', 'give', { neg: true }],
      ['あげなかった', 'give', { neg: true, past: true }], ['あげます', 'give', {}], ['あげました', 'give', { past: true }],
      ['あげません', 'give', { neg: true }], ['あげませんでした', 'give', { neg: true, past: true }],
      ['くれる', 'give', {}], ['くれた', 'give', { past: true }], ['くれなかった', 'give', { neg: true, past: true }],
      ['くれました', 'give', { past: true }], ['くれませんでした', 'give', { neg: true, past: true }],
      ['もらう', 'recv', {}], ['もらった', 'recv', { past: true }], ['もらわない', 'recv', { neg: true }],
      ['もらわなかった', 'recv', { neg: true, past: true }], ['もらいます', 'recv', {}], ['もらいました', 'recv', { past: true }],
      ['もらいません', 'recv', { neg: true }], ['もらいませんでした', 'recv', { neg: true, past: true }]];
    if (byW.pote) lexicon.forEach(function (e) {
      if (e.pos !== 'verb' || e.w === 'pio' || e.w === 'kipo' || e.w === 'leso') return;
      e.ja.forEach(function (s) {
        var te = verbForms(s).stemTe;
        if (!te || s === 'いる') return;
        BENEFIT_FORMS.forEach(function (f) { addJa(te + f[0], { k: 'V', e: e, tags: Object.assign({ benefit: f[1] }, f[2]) }); });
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
    if (byW.sina) ['もの', '物'].forEach(function (x) { if (!own(jaMap, x)) addJa(x, { k: 'N', e: byW.sina }); });
    addJa('どんな', { k: 'DONNA' });
    addJa('〔と〕', { k: 'P', p: 'と' });
    addJa('〔願〕', { k: 'P', p: 'と', wish: true });   // 〜たらいいな
    addJa('〔方〕', { k: 'HOWTO' });   // 泳ぎ方（どう泳ぐか）
    ['は', 'が', 'を', 'へ', 'に', 'で', 'と', 'の', 'も', 'から', 'より', 'の中に', 'の上に', 'について', 'のために']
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
    addJa('の中で', { k: 'P', p: 'の中で' });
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
    var DEG_ADV = { peli: 1, ekisi: 1, lateli: 1, sumoli: 1, tui: 1 };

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
      if (c === '年' && noSpan && n >= 100) return { unit: 'ila', kind: 'year' };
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
    var KANSUJI_UNIT = /^(?:人(?![々間生気形類前格])|日(?![本中常課])|年(?![齢中])|か月|ヶ月|カ月|ヵ月|月(?!曜)|時(?!代|期)|分(?!か|析|野|別|類|配)|秒|回|度(?!も)|週|歳|才|個|匹|冊|枚|台|本(?!当|気|物)|頭|羽|杯|番目|倍|円|ドル|つ|メートル|キロ|グラム|リットル|パーセント|センチ)/;
    function kansujiValue(x) {
      var total = 0, section = 0, digit = 0, plain = '';
      for (var i = 0; i < x.length; i++) {
        var c = x.charAt(i);
        if (KANSUJI[c] !== undefined) { digit = KANSUJI[c]; plain += digit; }
        else if (c === '万') { total += (section + digit || 1) * 10000; section = 0; digit = 0; plain = null; }
        else { section += (digit || 1) * { '十': 10, '百': 100, '千': 1000 }[c]; digit = 0; plain = null; }
        if (plain === null) plain = '';
      }
      return /^[〇一二三四五六七八九]+$/.test(x) ? parseInt(x.split('').map(function (c) { return KANSUJI[c]; }).join(''), 10) : total + section + digit;
    }
    function normalizeNumbers(text) {
      // 50,000 → 50000、5万 → 50000、ひとつ・ふたり など
      text = text.replace(/([0-9]),(?=[0-9]{3}(?![0-9]))/g, '$1');
      text = text.replace(/([0-9]+)万([0-9]*)(千)?/g, function (m, a, b, sen) { return String(parseInt(a, 10) * 10000 + (b ? parseInt(b, 10) * (sen ? 1000 : 1) : 0)) + (sen && !b ? sen : ''); });
      text = text.replace(/([0-9]+)千(?=円|ドル|人)/g, function (m, a) { return a + '000'; });
      [['ひとつ', 1], ['ふたつ', 2], ['みっつ', 3], ['よっつ', 4], ['いつつ', 5]].forEach(function (k) { text = text.replace(new RegExp(k[0] + '(?=[をがはもにのだで、。くとお]|$)', 'g'), k[1] + 'つ'); });
      text = text.replace(/ふたり(?=[のでがはをもと])/g, '2人').replace(/ひとり(?=[のがはをも])/g, '1人');
      var out = '';
      for (var i = 0; i < text.length;) {
        var m = /^[〇一二三四五六七八九十百千万]+/.exec(text.slice(i));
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
        // 何人か・いくつか → some（文末の か は疑問）
        var someN = /^(?:何(?:人|個|匹|冊|枚|台|本|羽|杯|つ)|いくつ)か(?=[のはがをいあ来見買持食]|$)/.exec(text.slice(i));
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
            i += m[0].length + 1;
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
          if (cand && cand.k === 'CAUS' && !CAUS_END.test(text.slice(i + len))) cand = null;
          if (cand && cand.k === 'NAI') {
            var beforeNai = tokens[tokens.length - 1];
            if (unk || !beforeNai || !(beforeNai.k === 'ANYPLACE' || (beforeNai.k === 'P' && beforeNai.p !== 'の'))) cand = null;
          }
          if (cand && cand.k === 'PROHIB') {
            var lastTok = tokens[tokens.length - 1];
            if (unk || !lastTok || lastTok.k !== 'P' || lastTok.p !== 'は') cand = null;
          }
          if (cand && cand.k === 'REQ') {
            var nr = text.charAt(i + len);
            if (nr && !/[、，,。．.！？!?\sか]/.test(nr)) cand = null;
          }
          if (cand) { found = { tok: cand, len: len }; break; }
        }
        if (found && found.tok.k === 'CAUS') {
          flush();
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
      return joinKanji(tokens);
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
      function finish(headItems, extra) {
        var items = prefix.concat(mods, headItems);
        prefix = [];
        mods = [];
        var particle = null;
        if (i < n && tokens[i].k === 'P' && tokens[i].p !== 'の') { particle = tokens[i].p; i++; }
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
      function takeClauseChunks() {
        var obj = [];
        var pps = [];
        while (chunks.length) {
          var last = chunks[chunks.length - 1];
          if (last.particle === 'を') obj = last.items.concat(obj);
          else if (last.particle && last.particle !== 'は' && last.particle !== 'が' && last.particle !== 'も' &&
            !last.counter && prepItems(last)) pps = prepItems(last).concat(pps);
          else break;
          chunks.pop();
        }
        return obj.concat(pps);
      }
      var marks = [];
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
          var trans = !!TRANS_W[sub.verb] || sub.verb === 'oto' || ((h.w === 'sina' || h.w === 'wota') && !!SAY_W[sub.verb]), subj = sub.subject, gap = false;
          // 何か食べるもの → sema ta ito ta
          if (h.w === 'sina' && sub.object && sub.object.length === 1 && /^(sema|aja)$/.test(sub.object[0].w)) { headItems[headItems.length - 1] = sub.object[0]; sub.object = null; }
          if (tg.pass || (subj && subj.length === 1 && subj[0].w === 'somena')) { sub.object = [item('ta')].concat(sub.object || []); gap = true; }
          else if (sub.verb === 'alo' && subj && !isAnimate(subj)) { sub.verb = 'oto'; sub.object = subj; sub.subject = [item('li')]; sub.pps = sub.pps || []; gap = true; }
          else if ((place || time) && (subj || sub.object || time || REL_PLACE_V[sub.verb]) && !(trans && !sub.object)) { sub.pps = (sub.pps || []).concat([[item(MOTION_W[sub.verb] && place ? 'tote' : 'atute'), item('ta')]]); gap = true; }
          else if (trans && !sub.object && (subj || !anim)) { sub.object = [item('ta')]; gap = true; }
          else if (subj && anim && PARTNER_W[sub.verb] && !(sub.pps || []).length) { sub.pps = [[item(PARTNER_W[sub.verb]), item('ta')]]; gap = true; }
          else if (!subj) { sub.subject = [item('li')]; gap = true; }
          if (!gap) continue;
          chunks.length = st.nc; advs.length = st.na; prefix = []; mods = [];
          tmp.forEach(function (x) { notes.push(x); });
          return [item('ta')].concat(generate(sub));
        }
        return null;
      }
      while (i < n) {
        var t = tokens[i];
        marks.push({ i: i, nc: chunks.length, na: advs.length, open: prefix.length + mods.length > 0 });
        // 名詞を修飾する形容詞の前の程度の副詞（とても大きい家 → peli lase usa）は、形容詞の直前に置く
        if (t.k === 'ADV' && DEG_ADV[t.e.w] && tokens[i + 1] && tokens[i + 1].k === 'ADJ' && !(tokens[i + 1].tags && (tokens[i + 1].tags.past || tokens[i + 1].tags.neg)) && isNpStart(tokens[i + 2])) { mods.push(item(t.e.w)); i++; continue; }
        if (t.k === 'ADV') { if (t.negFirst || t.partial) advs.push(item('no')); advs.push(item(t.e.w)); i++; continue; }
        if (t.k === 'WH' && (t.e.w === 'waia' || t.e.w === 'aua')) { advs.push(item(t.e.w)); i++; continue; }
        if (t.k === 'NUMC') {
          var qn = words(numWords(t));
          if (tokens[i + 1] && tokens[i + 1].k === 'P' && /^[をがはもにで]$/.test(tokens[i + 1].p) && !mods.length) { i++; finish(qn); continue; }
          var pc = chunks[chunks.length - 1];
          if (tokens[i + 1] && tokens[i + 1].k === 'P' && tokens[i + 1].p === 'の') { mods = mods.concat(qn); i += 2; continue; }
          if (pc && !pc.counter && /^[をがはも]$/.test(pc.particle || '')) { pc.items = qn.concat(pc.items); i++; continue; }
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
          if (afterSpan && afterSpan.k === 'P') { spanC.particle = afterSpan.p; i++; if (/^[にはもで]$/.test(afterSpan.p)) spanC.particle = null; }
          chunks.push(spanC);
          continue;
        }
        if (t.k === 'CAL' || t.k === 'TIME') {
          i++;
          finish(words(t.items), { timeKind: t.k === 'TIME' ? 'rel' : t.kind });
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
            finish([pgerund].concat(takeClauseChunks()), { particle: 'のために', purpose: true });
            continue;
          }
          if (nominal) {
            if (t.tags && (t.tags.aux || t.tags.too)) notes.push('「' + t.e.jaNote + '」に続く〜たい・〜始める・〜すぎる などは、名詞にするときは表せないため、省略しました。');
            if (t.tags && (t.tags.neg || t.tags.past)) notes.push('「' + t.e.jaNote + '」を名詞にするときの否定・過去は表せないため、省略しました。');
            var gerund = item(t.e.w + 'na', { gerund: t.e.w });
            i += nominal;
            var gerRest = takeClauseChunks();
            // 「彼が来ることは」: した人は動名詞の前（li komona）
            var gerWho = chunks[chunks.length - 1];
            var gerNext = tokens[i] && tokens[i].k === 'P' ? tokens[i].p : null;
            if (gerWho && gerWho.particle === 'が' && gerNext && /^[はがも]$/.test(gerNext)) { chunks.pop(); prefix = []; mods = []; finish(gerWho.items.concat([gerund], gerRest)); }
            else finish([gerund].concat(gerRest));
            continue;
          }
          if (isNpStart(tokens[i + 1])) {
            // 関係節の中の「〜を」「〜に」は、動詞のあとに置く（私にリンゴをくれた人 → ta li pasu kipo apa tote mi）
            // 「君が見ているあの絵」: 間に あの・形容詞 があれば、名詞の前に置く
            var preH = [], hj = i + 1;
            while (tokens[hj + 1] && isNpStart(tokens[hj + 1]) && (tokens[hj].k === 'DET' || tokens[hj].k === 'ANA' || (tokens[hj].k === 'ADJ' && !tokens[hj].gerundOf))) { preH.push(item(tokens[hj].e.w)); hj++; }
            var headItems = headItemsOf(tokens[hj]);
            var rc = relClause(i, headItems) || [item('ta'), item('li')].concat(verbItems(t), takeClauseChunks());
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
          if (nxt && nxt.k === 'P' && nxt.p === 'の' && isNpStart(tokens[i + 1])) {
            prefix = prefix.concat(mods, head); mods = []; i++; continue;
          }
          // 名詞 + 名詞（ミステリー小説・テニスクラブ）: 「の」と同じく、前の名詞が後ろの名詞にかかる
          if (isCompoundPart(t) && (t.mod || isCompoundPart(nxt)) && !timeNounKind(head) && !WEEKDAYS[head[0].w]) {
            prefix = prefix.concat(mods, head); mods = []; continue;
          }
          if (nxt && nxt.k === 'P' && nxt.p === 'と' && isNpStart(tokens[i + 1])) {
            prefix = prefix.concat(mods, head, [item('e')]); mods = []; i++; continue;
          }
          if (nxt && nxt.k === 'OR' && isNpStart(tokens[i + 1])) {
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
          if (hc.particle === 'で' && hc.items.length > 1 && t.e && t.e.w === 'mana' && isNumberWord(hc.items[0].w)) { hc.particle = null; hc.span = true; }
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
      if (t.nth) return [item(t.e.w), item('semuna')].concat(words(t.nth));
      if (t.k === 'UNK') return [unknown(t.text)];
      if (t.k === 'NUM' || t.k === 'NUMC') return words(numWords(t));
      if (t.k === 'DONNA') return [item('wata')];
      if (t.k === 'ADJ' || t.k === 'ANA') return [item(t.e.w)];
      return t.negFirst ? [item('no'), item(t.e.w)] : [item(t.e.w)];
    }

    // 〜てもらう のとき、受け手を目的語にする動詞（人を助ける）。ほかの動詞は pote + 受け手
    var QUANT_ADJ = { epule: 1, mene: 1, piue: 1, some: 1, ituse: 1, pope: 1, totale: 1, sukate: 1 };
    var BENEFIT_OBJECT = { elupo: 1 };
    var NON_DEGREE_ADV = { kani: 1, masi: 1, sati: 1, mei: 1, olusi: 1, kuni: 1, no: 1, mosi: 1, moli: 1 };
    var UNIT_WORDS = { metela: 1, kipoma: 1, milima: 1, lulama: 1, kikoka: 1, litapa: 1, pepuka: 1 };
    var PER_UNIT = { wika: 1, teia: 1, ila: 1, monata: 1, ula: 1, minuta: 1 };
    var DAYPARTS = { mola: 1, apuja: 1, ipa: 1, naita: 1 };
    var WEEKDAYS = { moputa: 1, tusuma: 1, wetuna: 1, tupusa: 1, pukipa: 1, satuka: 1, sunuta: 1 };
    // 助詞なしで時を表せる名詞（昨日映画を見た）。昨日・今日・明日・今夜 は前置詞なし、朝・夜・夏 などは inute（朝に = inute mola）
    var DAY_NOUN = { jesutea: 1, tuteia: 1, moloa: 1, tonita: 1 };
    var SPAN_NOUN = { mola: 1, apuja: 1, ipa: 1, naita: 1, supila: 1, sumela: 1, otuna: 1, winapa: 1, wikepa: 1 };
    function timeNounKind(items) {
      var w = items.length ? items[items.length - 1].w : null;
      return SPAN_NOUN[w] ? 'span' : DAY_NOUN[w] ? 'rel' : null;
    }
    // 時を表す語の前置詞（docs/proposals/008）: 時刻 atute、曜日・日付 onute、月・年 inute。毎〜・来〜・先〜は前置詞なし
    var TIME_PREP = { clock: 'atute', date: 'onute', weekday: 'onute', month: 'inute', year: 'inute', span: 'inute', rel: null };
    // 文節の助詞から前置詞句の語列を作る。前置詞にならない助詞は null
    function prepItems(c) {
      var tk = c.timeKind;
      if (!tk && c.particle === 'に') tk = c.items.length === 1 && WEEKDAYS[c.items[0].w] ? 'weekday' : timeNounKind(c.items);
      if (tk && (c.particle === 'に' || !c.particle)) {
        return TIME_PREP[tk] ? [item(TIME_PREP[tk])].concat(c.items) : c.items;
      }
      if (c.particle === 'まで') return [item(tk || c.counter ? 'utilu' : 'tote')].concat(c.items);
      return c.particle && PARTICLE_PREP[c.particle] ? [item(PARTICLE_PREP[c.particle])].concat(c.items) : null;
    }

    var PARTICLE_PREP = {
      'へ': 'tote', 'に': 'tote', 'で': 'atute', 'と': 'witute', 'から': 'pulomute',
      'の中に': 'inute', 'の中で': 'inute', 'の上に': 'onute', 'について': 'paute', 'のために': 'pote'
    };
    Object.assign(PARTICLE_PREP, { 'によって': 'atute', 'のまえに': 'pipolu', 'のあとで': 'aputi', 'のあいだ': 'wailu' });
    Object.keys(DICT_PARTICLE_PREP).forEach(function (s) { if (!PARTICLE_PREP[s]) PARTICLE_PREP[s] = DICT_PARTICLE_PREP[s]; });

    var NOMINAL_PARTICLES = { 'が': 1, 'は': 1, 'を': 1, 'も': 1 };
    var PRED_KINDS = { V: 1, COP: 1, ADJ: 1, ANA: 1, FUT: 1, CHG: 1, BECOME: 1, CHGMAKE: 1, MAKE: 1 };
    function isPredLike(t) { return !!t && !!PRED_KINDS[t.k] && !(t.k === 'ADJ' && t.attr); }
    var COMPLEMENT_VERBS = { omo: 1, juo: 1, pipo: 1, mo: 1, kanao: 1, keso: 1, opo: 1, noto: 1 };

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
      for (var s = 0; s < embedded.length; s++) {
        if (embedded[s].k === 'P' && (embedded[s].p === 'は' || embedded[s].p === 'が')) {
          var later = embedded.slice(s + 1).some(function (t) { return t.k === 'P' && (t.p === 'は' || t.p === 'が'); });
          if (later) { mainSubj = embedded.slice(0, s + 1); embedded = embedded.slice(s + 1); }
          break;
        }
      }
      // 「彼は来ると言った」: 言った人（は）を主節の主語にし、中身の主語は同じ人なので selu（docs/proposals/009 Q3）
      var reflexive = false;
      if (!mainSubj && toks[k + 1].e.w === 'juo') {
        for (var s2 = 0; s2 < embedded.length; s2++) {
          if (embedded[s2].k === 'P' && embedded[s2].p === 'は') { mainSubj = embedded.slice(0, s2 + 1); embedded = embedded.slice(s2 + 1); reflexive = true; }
          if (embedded[s2] && embedded[s2].k === 'P') break;
        }
      }
      // 〜たらいいな（願い）: 「たら」の時制・条件は外す
      var wish = embedded[embedded.length - 1];
      if (toks[k].wish && wish && wish.tags) embedded = embedded.slice(0, -1).concat([Object.assign({}, wish, { tags: Object.assign({}, wish.tags, { past: false }) })]);
      var sub = parseJaClause(embedded, false, notes);
      if (sub.impersonal && !sub.subject) sub.subject = [item('li')];
      if (reflexive && !sub.subject && sub.verb) sub.subject = [item('selu')];
      var main = parseJaClause(tail, question, notes);
      main.object = generate(sub);
      if (mainSubj) {
        var ch = chunkJa(mainSubj, [], notes);
        if (ch.length) main.subject = ch[0].items;
      }
      return main;
    }

    // 「彼が来たことを知っている」「トムが走るのを見た」: 節をそのまま目的語にする（mi mo li pasu komo。docs/proposals/031）
    var SAY_W = { juo: 1, topo: 1, toko: 1, wonuto: 1, pulomiso: 1 };
    function saidThing(toks, i) {
      var v = toks[i];
      if (!v || v.k !== 'V' || !SAY_W[v.e.w] || !toks[i + 1] || toks[i + 1].k !== 'KOTO' || !(v.tags && v.tags.past) || !byW.sina) return false;
      for (var j = i - 1; j >= 0; j--) { if (toks[j].k === 'P' && /^[はも]$/.test(toks[j].p)) break; if (toks[j].k === 'P' && /^[をと]$/.test(toks[j].p)) return false; }
      return !(toks[i + 2] && toks[i + 2].k === 'P' && toks[i + 2].p === 'が' && toks[i + 3] && toks[i + 3].k === 'V' && toks[i + 3].e.w === 'alo');
    }
    var FACT_VERBS = { mo: 1, omo: 1, pipo: 1, poko: 1, upo: 1, noto: 1, oo: 1, sio: 1, weko: 1, iwuto: 1, opo: 1 };
    function splitFact(toks, question, notes) {
      var end = toks.length - 1, k = -1;
      if (!toks[end] || toks[end].k !== 'V' || !FACT_VERBS[toks[end].e.w]) return null;
      for (var j = 1; j < end; j++) {
        if ((toks[j].k === 'KOTO' || (toks[j].k === 'P' && toks[j].p === 'の')) && isPredLike(toks[j - 1]) && toks[j + 1] && toks[j + 1].k === 'P' && /^[をがは]$/.test(toks[j + 1].p)) { k = j; break; }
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
    var QUESTION_VERBS = { asuko: 1, mo: 1, upo: 1, oo: 1, weko: 1, tituso: 1, esupo: 1, liluno: 1, poso: 1, poko: 1, lekalo: 1, kanao: 1 };
    function splitIndirect(toks, question, notes, howTo) {
      var k = -1;
      var kind = null;
      for (var j = 1; j < toks.length - 1; j++) {
        var nx = toks[j + 1];
        if (toks[j].k === 'KA' && nx.k === 'V' && QUESTION_VERBS[nx.e.w] && (nx.e.w !== 'oo' || true)) { k = j; kind = 'question'; break; }
        if (toks[j].k === 'KA' && nx.k === 'P' && (nx.p === 'は' || nx.p === 'を') && toks[j + 2] && toks[j + 2].k === 'V' && QUESTION_VERBS[toks[j + 2].e.w]) { k = j; kind = 'question'; break; }
        if ((toks[j].k === 'YOUNI' || toks[j].k === 'NATO') && nx.k === 'V' && COMMAND_VERBS[nx.e.w] && toks[j - 1].k === 'V') { k = j; kind = 'command'; break; }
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
          if ((embedded[s].p === 'は' && topicIsMain) || laterSubj) { mainSubj = embedded.slice(0, s + 1); embedded = embedded.slice(s + 1); }
          break;
        }
      }
      var recipient = null;
      if (embedded.length > 2 && (embedded[0].k === 'N' || embedded[0].k === 'PRON') && embedded[1].k === 'P' && embedded[1].p === 'に') {
        recipient = embedded[0];
        embedded = embedded.slice(2);
        if (kind === 'command') embedded = [recipient, { k: 'P', p: 'は' }].concat(embedded);
      }
      if (kind === 'question') {
        if (embedded.length && embedded[embedded.length - 1].k === 'P' && embedded[embedded.length - 1].p === 'の') embedded = embedded.slice(0, -1);
      } else {
        var pv = embedded[embedded.length - 1];
        var negated = toks[k].k === 'NATO' || (pv.tags && pv.tags.neg);
        embedded = embedded.slice(0, -1).concat([{ k: 'V', e: pv.e, tags: { modal: 'sati', neg: !!negated } }]);
      }
      var sub = parseJaClause(embedded, false, notes);
      if (sub.impersonal && !sub.subject) sub.subject = [item('li')];
      if (kind === 'question' && !sub.subject && sub.verb && !sub.imperative && !embedded.some(function (t) { return t.k === 'WH' || t.k === 'HOW'; }) && !/ (wata|wela|aua|kua|wenu|waia) /.test(' ' + generate(sub).map(function (x) { return x.w; }).join(' ') + ' ')) notes.push('中身の主語が文にないため、省いています。');
      var main = parseJaClause(tail, question, notes);
      main.object = generate(sub).concat(kind === 'question' ? [item('ka')] : []);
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

    function parseJaClause(tokens, question, notes) {
      var advs = [];
      var tense = null, aspect = null, neg = false;
      var howTo = tokens.some(function (t) { return t.k === 'HOWTO'; });
      var toks = tokens.filter(function (t) { return t.k !== 'COMMA' && t.k !== 'HOWTO'; });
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
        changePred = { make: last.k === 'MAKE' || last.k === 'CHGMAKE', adj: (last.k === 'CHG' || last.k === 'CHGMAKE') ? last.e : null };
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
        if (last.tags.perf) aspect = 'perf';
        if (last.tags.modal) advs.unshift(item(last.tags.modal));
        // 〜すぎる（tui）・〜たい／〜始める／〜終わる／〜続ける（wonuto／sutato／pino／konupo + 動名詞）（docs/proposals/018）
        if (last.tags.too) advs.push(item('tui'));
        if (last.tags.aux) { pred.gerundOf = last.e; pred.e = byW[last.tags.aux]; }
        pred.benefit = last.tags.benefit;
        pred.recv = last.tags.recv;
        // 〜たことがある（pinu。ない は nepi、疑問は epepi）・〜たばかり（onuli + 過去）（docs/proposals/020）
        if (last.tags.exp) {
          aspect = 'perf';
          if (last.tags.expNeg) advs.push(item('nepi'));
          else if (question) advs.push(item('epepi'));
        }
        if (last.tags.just) { advs.push(item('onuli')); tense = 'past'; }
        if (last.tags.soon) advs.push(item('suni'));
        pred.gaObj = last.tags.gaObj;
        pred.wantOther = last.tags.wantOther;
        pred.pass = last.tags.pass;
        pred.passMaybe = last.tags.passMaybe;
        pred.agent = last.tags.agent;
        pred.abil = last.tags.abil;
        pred.caus = last.tags.caus;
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
        var tk = c.timeKind || timeNounKind(c.items);
        if (!tk) return;
        var other = chunks.some(function (d) { return d !== c && /^[はがも]$/.test(d.particle || '') && !timeNounKind(d.items) && !d.timeKind; });
        if (other || (pred && (pred.kind === 'verb' || pred.kind === 'adj')) || changePred) { c.particle = null; c.timeKind = tk; topicTime = !other; }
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
          ((pred.gerundOf && pred.e.w === 'wonuto' && !pred.wantOther) || (last.tags && last.tags.modal === 'kani' && !pred.passMaybe && TRANS_W[pred.e.w]))) pred.gaObj = true;
        if (pred.gaObj && subjectChunk && subjectChunk.particle === 'が' && !withP.some(function (c) { return c.particle === 'を' || c.particle === 'が'; })) {
          ir.object = subjectChunk.items;
          ir.subject = null;
        }
        if (subjectChunk && ir.subject === subjectChunk.items && subjectChunk.particle !== 'が' && TRANS_W[pred.e.w] && !pred.pass && !pred.passMaybe && !pred.gerundOf && !pred.benefit &&
          !subjectChunk.items[subjectChunk.items.length - 1].unknown && !isAnimate(subjectChunk.items) && !withP.some(function (c) { return c.particle === 'を' || c.particle === 'が'; }) &&
          !(last.tags && (last.tags.prog || last.tags.pass))) {
          ir.object = subjectChunk.items;
          ir.subject = null;
        }
        // 受け身 → 能動文（docs/proposals/030。文法書 §7: 受動態は使わない）。した人（に・によって・から）を主語に、なければ somena
        if (pred.pass || pred.passMaybe) {
          var byC = withP.filter(function (c) { return c.particle === 'によって'; })[0] ||
            withP.filter(function (c) { return (c.particle === 'に' || c.particle === 'から') && !c.timeKind && isAnimate(c.items); })[0];
          // 「寺は1900年に建てられた」: 物が主語の、過去の「〜られた」は受け身
          var thing = pred.passMaybe && tense === 'past' && ir.subject && !isAnimate(ir.subject) && !withP.some(function (c) { return c.particle === 'を' || c.particle === 'が'; });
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
          }
        }
        if (pred.imp || pred.hort) ir.imperative = true;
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
        if (pred.benefit === 'give') {
          var giveTo = withP.filter(function (c) { return c.particle === 'に' && !c.timeKind; })[0];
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
        var isExist = pred.e.w === 'alo' || pred.e.w === 'lipo';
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
        // 「私は車がある」「この部屋は窓がある」: ある の主語の は は、持ち主（oto）
        if (pred.e.w === 'alo' && subjectChunk && subjectChunk.particle !== 'が' && !pred.modalless && withP.some(function (c) { return c.particle === 'が'; }) && byW.oto) { pred.e = byW.oto; ir.verb = 'oto'; }
        withP.forEach(function (c) {
          if (c.purpose) purposePps.push([item('pote')].concat(c.items));
          else if (c.particle === 'を' || (c.particle === 'が' && !ir.object)) ir.object = c.items;
          else if (c.timeKind && prepItems(c)) ir.pps.push(prepItems(c));
          else if (c.particle === 'に' && isExist) ir.pps.push([item('atute')].concat(c.items));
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
          if (pred.wantOther) {
            // 君に来てほしい → mi wonuto tu tote komona
            var who = -1;
            ir.pps.forEach(function (pp, k3) { if (who < 0 && pp[0] && pp[0].w === 'tote' && isAnimate(pp.slice(1))) who = k3; });
            var person = who >= 0 ? ir.pps.splice(who, 1)[0].slice(1) : [];
            if (!person.length && ir.subject && subjectChunk && subjectChunk.particle === 'が') { person = ir.subject; ir.subject = null; }
            if (person.length) ir.object = person.concat([item('tote')], inner, ir.object || []);
            else ir.object = inner.concat(ir.object || []);
          } else if (pred.caus) {
            // 使役: koso + させられる人 + tote + 動名詞（+ 目的語）。に の人があればその人、なければ を の人（私は彼を来させる → mi koso li tote komona）
            var toIdx = -1;
            ir.pps.forEach(function (pp, k2) { if (toIdx < 0 && pp[0] && pp[0].w === 'tote') toIdx = k2; });
            var causee, causeRest;
            if (toIdx >= 0) { causee = ir.pps.splice(toIdx, 1)[0].slice(1); causeRest = ir.object || []; }
            else { causee = ir.object || []; causeRest = []; }
            ir.object = causee.concat([item('tote')], inner, causeRest);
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
          return ir;
        }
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
        if (topicTime && !ir.subject) ir.subject = [item('li')];   // 昨日は寒かった → It was cold yesterday
        withP.filter(function (c) { return c !== yori && c !== to && c !== ga && c !== hodo && c !== multC && c !== gerWo; }).forEach(function (c) {
          if (prepItems(c)) ir.pps.push(prepItems(c));
        });
        bare.filter(function (c) { return c.timeKind; }).forEach(function (c) { ir.pps.push(prepItems(c)); });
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
    var TRANS_W = {};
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
        if (t.k === 'SUBC' && t.w === 'utilu' && prev && (prev.k === 'N' || prev.k === 'UNK' || prev.k === 'CAL' || prev.k === 'TIME' || prev.k === 'PRON')) { out.push({ k: 'P', p: 'まで' }); return; }
        if (t.k === 'SUBC' && prev && prev.k === 'P' && prev.p === 'の' && { pipolu: 1, aputi: 1, wailu: 1 }[t.w]) { out[out.length - 1] = { k: 'P', p: { pipolu: 'のまえに', aputi: 'のあとで', wailu: 'のあいだ' }[t.w] }; return; }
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
          if (lastM && lastM.tags && lastM.tags.neg) out.push({ k: 'UNK', text: 'もう' });
          else out.push({ k: 'ADV', e: byW.oleti });
          return;
        }
        // どう思う・どうする → wata omo・wata topo
        if (t.how) {
          var nx = tokens[ti + 1];
          if (nx && nx.k === 'V' && (nx.e.w === 'omo' || nx.e.w === 'topo') && byW.wata) { out.push({ k: 'WH', e: byW.wata }, { k: 'P', p: 'を' }); return; }
        }
        if (t.pl) { out.push(t, { k: 'ADJ', e: byW.mene, tags: {}, attr: true }); return; }
        if (t.k === 'NAI') { out.push({ k: 'V', e: byW.alo, tags: t.past ? { neg: true, past: true } : { neg: true } }); return; }
        // にも・でも・へも など: も は olusi（副詞の位置）
        if (t.k === 'P' && t.p === 'も' && prev && prev.k === 'P' && /^(に|へ|で|と|から|まで)$/.test(prev.p) && byW.olusi) { out.push({ k: 'ADV', e: byW.olusi }); return; }
        out.push(t);
      });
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
    function segmentJa(tokens) {
      var segs = [];
      var cur = [];
      var connBefore = null;
      var ifFlag = false;
      var hyp = false;
      var extra = [];
      function push(sub) {
        if (cur.length) {
          segs.push({ tokens: cur, conn: connBefore, sub: sub || (ifFlag ? 'ipu' : null), extra: extra });
          connBefore = null; ifFlag = false; extra = [];
        }
        cur = [];
      }
      for (var i = 0; i < tokens.length; i++) {
        var t = tokens[i];
        if (t.k === 'COMMA') continue;
        if (t.k === 'HYP') { hyp = true; continue; }
        if (t.k === 'IF') { push(null); ifFlag = true; continue; }
        if (t.k === 'CONJ') {
          // 「先生だから」のように、述語の直後の だから・ですから は理由（pikosu）。文頭や「〜だ、だから」は結果（sonu）。
          var prevTok = cur[cur.length - 1];
          if (t.daka && prevTok && (prevTok.k === 'N' || prevTok.k === 'PRON' || prevTok.k === 'ANA' || prevTok.k === 'UNK')) {
            cur.push({ k: 'COP', tags: {} });
            push('pikosu');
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
          push('ipu'); continue;
        }
        if ((t.k === 'ADJ' || t.k === 'V') && t.tags && t.tags.cond) { cur.push(t); push('ipu'); continue; }
        // 〜くて・〜で（安くて良い・静かで美しい・彼は先生で、…）（docs/proposals/030）
        var adjTe = t.k === 'ADJ' && t.tags && t.tags.te ? { k: 'ADJ', e: t.e, s: t.s, tags: {} } : null;
        var prevC = cur[cur.length - 1];
        var isDe = t.k === 'P' && t.p === 'で' && i < tokens.length - 1;
        var anaDe = isDe && prevC && prevC.k === 'ANA' && !(tokens[i + 1].k === 'P');
        var nounDe = isDe && prevC && (prevC.k === 'N' || prevC.k === 'UNK') && tokens[i + 1].k === 'COMMA' && cur.some(function (c) { return c.k === 'P' && c.p === 'は'; }) &&
          tokens.slice(i + 1).some(function (c) { return c.k === 'P' && c.p === 'は'; });
        if (adjTe || anaDe || nounDe) {
          var nxA = tokens[i + 1];
          if (adjTe && nxA && nxA.k === 'P' && nxA.p === 'も') { cur.push(adjTe); push('oluto'); i += 1; continue; }
          if (!nounDe && nxA && (nxA.k === 'ADJ' || nxA.k === 'ANA') && isNpStart(tokens[i + 2])) {
            if (adjTe) cur.push(Object.assign(adjTe, { attr: true })); else cur[cur.length - 1] = { k: 'ADJ', e: prevC.e, s: prevC.s, tags: {}, attr: true };
            continue;
          }
          if (adjTe && i === tokens.length - 1) { cur.push(adjTe); continue; }
          cur.push(adjTe || { k: 'COP', tags: {} }); push(null); connBefore = 'e'; continue;
        }
        // 〜と（春になると・押すと）→ wenute。引用の と（〜と言う・思う）は、splitComplement が読む
        if (t.k === 'P' && t.p === 'と' && i < tokens.length - 1 && prevC && (prevC.k === 'V' || CHANGE_KINDS[prevC.k] || prevC.k === 'COP' || (prevC.k === 'ADJ' && !prevC.attr)) && !(prevC.tags && prevC.tags.past) &&
          !tokens.slice(i + 1).some(function (c) { return c.k === 'V' && QUOTE_W[c.e.w]; })) { push('wenute'); continue; }
        // 〜ても（雨が降っても）→ oluto（docs/proposals/030）。「〜てもいい」は、ここに来る前に許可として読む。疑問詞がある「どこに行っても」は表せない
        if (t.k === 'V' && t.tags && t.tags.te && !t.tags.without && tokens[i + 1] && tokens[i + 1].k === 'P' && tokens[i + 1].p === 'も' && i + 2 < tokens.length) {
          if (cur.some(function (c) { return c.k === 'WH' || c.k === 'DONNA' || c.k === 'QTY'; })) { cur.push({ k: 'UNK', text: 'ても' }); i += 1; continue; }
          cur.push({ k: 'V', e: t.e, s: t.s, tags: t.tags.neg ? { neg: true } : {} }); push('oluto'); i += 1; continue;
        }
        if (t.k === 'V' && t.tags && t.tags.sub) { cur.push(t); push(t.tags.sub); continue; }
        // 〜ないで・〜ずに → wipate + 動名詞（docs/proposals/030）
        if (t.k === 'V' && t.tags && t.tags.without && i < tokens.length - 1 && byW.wipate) {
          var cut = 0;
          cur.forEach(function (c, ix) { if (c.k === 'P' && c.p === 'は') cut = ix + 1; });
          var sub = parseJaClause(cur.slice(cut).concat([{ k: 'V', e: t.e, tags: {} }]), false, []);
          extra.push([item('wipate'), item(t.e.w + 'na', { gerund: t.e.w })].concat(sub.object || [], [].concat.apply([], sub.pps), sub.advs));
          cur = cur.slice(0, cut);
          continue;
        }
        if (t.k === 'V' && t.tags && t.tags.te && i < tokens.length - 1) { cur.push(t); push(null); connBefore = 'e'; continue; }
        // 「食べるように言った」（間接命令）の ように は、様態（kasolu）ではない。間接命令として splitIndirect が読む（docs/proposals/009）
        if (t.k === 'SUBC' && t.w === 'kasolu' && tokens[i + 1] && tokens[i + 1].k === 'V' && COMMAND_VERBS[tokens[i + 1].e.w]) {
          cur.push({ k: 'YOUNI' }); continue;
        }
        if (t.k === 'SUBC' && isPredLike(cur[cur.length - 1])) { push(t.w); continue; }
        if (t.k === 'SUBC') { cur.push({ k: 'UNK', text: SUBC_TEXT[t.w] || t.w }); continue; }
        if (t.k === 'P' && t.p === 'から' && isPredLike(cur[cur.length - 1])) { push('pikosu'); continue; }
        if (t.k === 'CLC' || (t.k === 'P' && t.p === 'が' && isPredLike(cur[cur.length - 1]))) {
          var w = t.k === 'CLC' ? t.w : 'patu';
          push(null); connBefore = w; continue;
        }
        cur.push(t);
      }
      push(null);
      return { segs: [].concat.apply([], segs.map(expandNotOnly)), hyp: hyp };
    }
    var QUOTE_W = { juo: 1, omo: 1, piliso: 1, tano: 1, oo: 1, asuko: 1, kako: 1, anuso: 1, mo: 1, api: 1, kanao: 1, kipina: 1, taluka: 1, toko: 1 };
    var COMMAND_VERBS = { juo: 1, tano: 1, olo: 1 };   // 言う・頼む・命じる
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
      { ja: ['お願いします', 'お願いいたします'], en: [], w: ['pilisu'] },
      // 日常のあいさつの続き（docs/proposals/011）
      { ja: ['こんばんは'], en: ['good evening'], w: ['kute', 'ipa'] },
      { ja: [], en: ['good afternoon'], w: ['kute', 'apuja'] },
      { ja: [], en: ['good luck'], w: ['kute', 'luna'], imp: true },
      { ja: [], en: ['have a nice day', 'have a good day'], w: ['kute', 'teia'], imp: true },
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
    var SAME_VERB = { alo: 'oto', oo: 'asuko', iko: 'komo', suke: 'laiko', sonu: 'pikosu' };   // 規則で別の語に替わる語
    function missingJa(tokens, irs) {
      var seen = {};
      irs.forEach(function (ir) {
        generate(ir).concat(ir.conn ? [item(ir.conn)] : [], ir.sub ? [item(ir.sub)] : [], ir.answer ? [item(ir.answer)] : []).forEach(function (it) {
          seen[it.w] = 1;
          if (it.gerund) seen[it.gerund] = 1;
          if (it.unknown) seen['?' + it.unknown] = 1;
        });
      });
      var out = [];
      tokens.forEach(function (t, ti) {
        var need = [];
        if (t.k === 'UNK') { if (!seen['?' + t.text]) out.push(t.text); return; }
        if (t.k === 'NUM' && t.n === 1 && seen.epule && seen.taima) return;   // 1日に3回
        if (t.s === '人' && !seen.mana && tokens[ti - 1] && /^NUM/.test(tokens[ti - 1].k)) return;   // 生徒が3人 → te punila
        if (t.k === 'NUM' || t.k === 'NUMC') { if (!numWords(t).every(function (w) { return seen[w]; })) out.push(t.s || String(t.n)); return; }
        if (t.k === 'V' && t.e.w === 'juo' && /^(いう|言う)$/.test(t.s || '') && tokens[ti - 1] && tokens[ti - 1].p === 'と') return;   // 〜という（訳さない）
        if (t.k === 'CAL' || t.k === 'TIME' || t.k === 'SPAN') { if (!t.items.every(function (w) { return seen[w.w || w]; })) out.push(t.s || '日付・時刻'); return; }
        if (!t.s) return;
        if (t.e && t.e.w) need.push(t.e.w);
        if (t.gerundOf) need.push(t.gerundOf.w);
        if ((t.k === 'SUBC' || t.k === 'CONJ') && t.w && !(t.w === 'utilu' && seen.tote) && !(t.s === 'また' && seen.aki)) need.push(t.w);
        if (t.how && seen.wata) return;
        if (t.tags && t.tags.modal && !(t.tags.passMaybe && seen.somena)) need.push(t.tags.modal);
        if (t.k === 'KOTO' || t.k === 'P' || t.k === 'YESNO' || t.w === 'kasolu' || (t.k === 'N' && t.e.w === 'sina' && (seen.sema || seen.aja))) need = [];
        // 〜てもいい（kani）
        if (t.k === 'ADJ' && t.e.w === 'kute' && seen.kani && tokens[ti - 1] && tokens[ti - 1].p === 'も') need = [];
        var lost = need.some(function (w) { return !seen[w] && !(SAME_VERB[w] && seen[SAME_VERB[w]]) && !(t.tags && t.tags.ambig); });
        if (!lost && t.tags && t.tags.neg && !seen.no && !seen.nepi) lost = true;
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
    function normalizeSpeech(x) {
      var tail = (/[。！？!?]*$/.exec(x) || [''])[0];
      var b = x.slice(0, x.length - tail.length).replace(/[〜～…っー]+$/, function (m, at) { return /[ァ-ヶ]$/.test(x.slice(0, at)) ? m : ''; });
      b = b.replace(/下さ(?=い|り|る)/g, 'くださ').replace(/出来(?=る|な|た|ま|て|ず)/g, 'でき').replace(/無(?=い|か|く|さ)/g, 'な').replace(/(て|で)欲し/g, '$1ほし').replace(/事(?=が|は|に|を|も|の|で|だ)/g, function (m, at, all) { return /[るいたなうくすつむぶぬ]$/.test(all.slice(0, at)) ? 'こと' : m; });
      // 〜てる → 〜ている、〜ちゃった → 〜た、〜って言う → 〜と言う
      b = b.replace(/([っいしきえけせてねべめれぎじちびみり見来着寝出似]て|んで)(?=(?:る|た|ない|ます|ました|ません|なかった)(?!ら|め|り)(?:$|[^一-鿿ァ-ヶ]|時|人|の))/g, function (m, g1, at, all) {
        var r = all.slice(at + m.length);
        for (var k = 1; k <= 3 && at - k >= -1; k++) if (jaMap[all.slice(Math.max(0, at - k), at) + m + 'る']) return m;   // 育てる・捨てる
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
        if (/(?:だ|た|い|です|ます)な$/.test(b)) b = b.slice(0, -1);
      } while (b !== before);
      // 20冊もの本 → 20冊の本、よくあったものだ → よくあった（「は」と「もの」の間に「が」があれば、物を指す もの）
      b = b.replace(/([0-9０-９一二三四五六七八九十百千万][^ぁ-ん、。]{0,2})もの(?=[^だで、。])/g, '$1の').replace(/([たるいくうすつぶむぬぐ])もの(だ|です|だった|でした)?$/, function (m, a, c, at, all) { return /[はも][^はも]*が[^はも]*$/.test(all.slice(0, at)) || !/は/.test(all.slice(0, at)) ? m : a; });
      b = b.replace(/つもり(?:よ|さ|なの|なん|か)?$/, /[？?]/.test(tail) ? 'つもりですか' : 'つもりだ').replace(/つもりなのか$/, 'つもりですか');
      // 〜といいな・〜といいけど → 〜と望む
      b = b.replace(/([るいうくすつむぶぬぐ])と(?:いい|良い)(?:ん|の)?(?:だ|です)?(?:けど|けれど|が|な|なあ|のに)$/, '$1〔と〕望む');
      // 〜かな・〜かしら → 〜か、〜の？ → 〜か、〜んですか・〜のですか → 〜か、〜なの → 〜だ
      b = b.replace(/(?:の)?(?:かな|かなあ|かしら)$|の(?:だろうか|でしょうか)$/, function () { question = true; return 'か'; });
      b = b.replace(/([たるいうくぐすつぬぶむ])(?:のですか|んですか|のか|のだろうか|んだろうか)$/, '$1か').replace(/なのですか$|なんですか$|なのか$/, function (m, at, all) { return /[一-鿿ァ-ヶーかこれ]$/.test(all.slice(0, at)) && !/これは$|それは$/.test(all.slice(0, at)) ? 'ですか' : m; });
      if (/[？?]/.test(tail)) b = b.replace(/(?:でしょう?|だろう?)$/, 'か');
      if (question || /[？?]/.test(tail)) b = b.replace(/([たるいうくぐすつぬぶむ])の$/, '$1か').replace(/([^はがもをにで])なの$/, '$1ですか');
      else b = b.replace(/([たるいうくぐすつぬぶむ])の$/, '$1').replace(/([^はがもをにで])なの$/, '$1だ');
      b = b.replace(/([^はがもをにで])(?:なんだ|なのだ|なんです|なのです)$/, '$1だ');
      b = b.replace(/([たるいく])(?:んだよ|んだ|のだ|のである|んです|のです)$/, '$1').replace(/([すうつむぶぬぐ])(?:のだ|のである|んです|のです)$/, '$1');
      b = b.replace(/([たるいうくぐすつぬぶむ])(?:のだろう|んだろう|のでしょう|んでしょう)$/, '$1だろう');
      return b + tail;
    }
    function translateJa(text) {
      var notes = [];
      nameNotes = [];
      var parts = [];
      // 文の全体があいさつなら、決まった語列にする（疑問の「？」が付く文は対象外）
      var sentenceList = [];
      (text.match(/[^。！？!?]+[。！？!?]*|[。！？!?]+/g) || [text]).forEach(function (piece) {
        piece = piece.replace(/((?:いい|よい|いけない|いけません|ならない|なりません)(?:です|だ)?)[よね]+(?=[。！!]*$)/, '$1');
        if (!/^(?:おはよう|おやすみ|ありがとう|すみません|こんばんは|お?元気)/.test(piece)) piece = normalizeSpeech(piece.trim());
        var key = piece.replace(/[。！!、，,\s]/g, '');
        var keyQ = key.replace(/[？?]/g, '');
        if (GREETING_Q[keyQ]) sentenceList.push({ greeting: GREETING_Q[keyQ], question: true });
        else if (key === 'いただきます') sentenceList.push({ raw: key });   // 提案005 Q3・010: 食事のあいさつは訳さない
        else if (JA_GREETING[key] && !/[？?]/.test(piece)) sentenceList.push({ greeting: JA_GREETING[key], imp: JA_GREETING_IMP[key] });
        else splitJa(piece).forEach(function (sg) { sentenceList.push(sg); });
      });
      sentenceList.forEach(function (s) {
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
        // 文末の「食べないで」は、禁止の頼み（docs/proposals/030）
        var endT = toks[toks.length - 1];
        if (endT && endT.k === 'V' && endT.tags && endT.tags.without) toks[toks.length - 1] = { k: 'V', e: endT.e, tags: { imp: true, neg: true }, s: endT.s };
        // 許可・禁止・不要（docs/proposals/004・006）
        //   食べてもいい → kani、食べてはいけない → masi no、食べなくてもいい → kani no。主語がなければ、疑問は mi、平叙は tu を補う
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
          if (toks[m - 3].tags.neg) permTags.neg = true;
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
          } else if (n >= 2 && toks[n - 1].k === 'REQ' && toks[n - 2].k === 'V' && toks[n - 2].tags && toks[n - 2].tags.te) {
            politeReq = !!toks[n - 1].pol;
            toks = toks.slice(0, n - 2).concat([{ k: 'V', e: toks[n - 2].e, tags: { modal: 'kani' } }]);
            defaultSubj = 'tu';
          }
        }
        var seg = segmentJa(prepareJa(toks));
        var irs = seg.segs.map(function (c, idx, arr) {
          var ir = parseJaClause(c.tokens, q && idx === arr.length - 1, notes);
          if (c.extra && c.extra.length && ir.pps) ir.pps = ir.pps.concat(c.extra);
          ir.conn = c.conn;
          ir.sub = c.sub;
          if (seg.hyp) ir.hyp = true;
          return ir;
        });
        // 対比の「は」: 私は犬が好きだが、猫は好きではない → mi laiko tuka, patu mi no laiko kata（目的語の は）
        irs.forEach(function (ir, idx) {
          if (idx > 0 && ir.contrastObject && ir.verb === 'pio' && irs[idx - 1].subject && ir.complement && ir.complement.length === 1) {
            ir.verb = 'laiko';
            ir.object = ir.subject;
            ir.subject = irs[idx - 1].subject;
            ir.complement = null;
          }
        });
        // 主語のない節は、前の節の主語を引き継ぐ
        irs.forEach(function (ir, idx) {
          // 従属節の「が」の主語（雨が降ったら）は、主節に引き継がない
          if (idx > 0 && !ir.subject && ir.verb && irs[idx - 1].subject && (ir.hyp || !(irs[idx - 1].sub && irs[idx - 1].subjGa))) {
            ir.subject = irs[idx - 1].subject;
            notes.push('主語のない節は、前の節の主語を引き継ぎました。');
          }
        });
        // 主語のない「寒くなる」は、天候などの it にあたる li を補う（docs/proposals/015）
        irs.forEach(function (ir) { if (ir.impersonal && !ir.subject) ir.subject = [item('li')]; });
        if (irs.length && defaultSubj) {
          var lastIr = irs[irs.length - 1];
          if (!lastIr.subject) lastIr.subject = [item(defaultSubj)];
          if (politeReq && !answer && byW.pilisu) answer = 'pilisu';
        }
        if (irs.length) {
          // 文末の「食べて」も依頼（命令）。命令の文は、文末が ! になる
          var finalTok = toks[toks.length - 1];
          if (finalTok && finalTok.k === 'V' && finalTok.tags && finalTok.tags.te) irs[irs.length - 1].imperative = true;
          if (irs.some(function (x) { return x.imperative; })) irs[irs.length - 1].imperative = true;
          // 「〜てください」「〜ないでください」は、文頭に pilisu を置く
          if (!answer && irs.some(function (x) { return x.polite; }) && byW.pilisu) answer = 'pilisu';
        }
        if (answer && irs.length) irs[0].answer = answer;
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
      out = out.concat(ir.advs || []);
      if (ir.hyp) out.push(item('wutu'));
      else {
        if (ir.tense === 'past') out.push(item('pasu'));
        if (ir.tense === 'future') out.push(item('putu'));
      }
      if (ir.aspect === 'prog') out.push(item('konu'));
      if (ir.aspect === 'perf') out.push(item('pinu'));
      if (ir.neg) out.push(item('no'));
      if (ir.neg && ir.aspect) ir.notes.push('否定と進行・完了を同時に使う語順は仕様が未確定です（時制・相・no の順にしています）。');
      if (ir.verb) out.push(item(ir.verb));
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
      if (it.gerund) {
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
        if (seen[key]) return;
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
      itself: 'selu', themselves: 'selu', oneself: 'selu', someone: 'somena', somebody: 'somena'
    };
    var DEMONSTRATIVES = { this: 'iliu', these: 'iliu', that: 'teliu', those: 'teliu' };
    // 文頭に置く感動詞（返事・あいさつ）
    var EN_INTERJ = { yes: 'jesu', no: 'no', hello: 'kelosu', hi: 'kelosu', goodbye: 'kupaju', bye: 'kupaju', please: 'pilisu' };
    var POSSESSIVES = { my: 'mi', your: 'tu', his: 'li', her: 'li', its: 'li', our: 'misu', their: 'lisu' };
    var DETERMINERS = { a: 1, an: 1, the: 1, this: 1, that: 1, these: 1, those: 1 };
    var WH = { what: 'wata', who: 'kua', whom: 'kua', where: 'wela', when: 'wena', why: 'waia', how: 'aua' };
    var PREPS = { to: 'tote', from: 'pulomute', with: 'witute', in: 'inute', inside: 'inute', on: 'onute',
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
    var ORDINALS = { first: 1, second: 2, third: 3, fourth: 4, fifth: 5, sixth: 6, seventh: 7, eighth: 8, ninth: 9, tenth: 10 };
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
      became: 'become', got: 'get', gotten: 'get', grew: 'grow', grown: 'grow', kept: 'keep', bought: 'buy', built: 'build', lent: 'lend', brought: 'bring'
    };
    var IRREGULAR_PAST = {};
    ['ate', 'went', 'came', 'saw', 'took', 'gave', 'made', 'wrote', 'ran', 'drank', 'sang', 'swam', 'flew', 'fell',
      'slept', 'sat', 'stood', 'thought', 'knew', 'felt', 'found', 'lost', 'sold', 'sent', 'spent', 'paid', 'met',
      'said', 'told', 'heard', 'had', 'began', 'taught', 'caught', 'chose', 'broke', 'drove', 'forgot', 'wore',
      'won', 'left', 'led', 'threw', 'shook', 'held', 'understood', 'became', 'got', 'grew', 'kept', 'bought', 'built', 'lent', 'brought'].forEach(function (w) { IRREGULAR_PAST[w] = 1; });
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
    var IRREGULAR_NOUN = { people: 'person', children: 'child', men: 'man', women: 'woman', feet: 'foot', teeth: 'tooth', mice: 'mouse', geese: 'goose', oxen: 'ox',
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
    var SAME_PP = { read: 1, put: 1, cut: 1, set: 1, let: 1, hit: 1, hurt: 1, cost: 1, shut: 1, quit: 1, spread: 1 };
    var COME_TO_STATE = { like: 1, love: 1, hate: 1, know: 1, understand: 1, believe: 1, respect: 1, enjoy: 1, appreciate: 1, trust: 1, accept: 1 };
    // make + 目的語 + 名詞 で「〜にした」と読む、役割・身分の名詞（docs/proposals/023）
    var ROLE_W = {};
    ['teacher', 'king', 'queen', 'leader', 'captain', 'president', 'doctor', 'manager', 'chief', 'boss', 'champion', 'hero', 'star',
      'professor', 'member', 'student', 'friend', 'enemy', 'father', 'mother', 'chairman', 'secretary', 'judge', 'priest', 'prince', 'princess'].forEach(function (w) {
      (enIndex[w] || []).forEach(function (e) { if (e.pos === 'noun') ROLE_W[e.w] = 1; });
    });
    var TO_ADJ_EN = { easy: 'ise', difficult: 'tipike', hard: 'tipike' };
    var VERB_WANTS_GERUND = { want: 1, like: 1, love: 1, hope: 1, wish: 1, try: 1, start: 1, begin: 1,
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
    function findNoun(tok) {
      if (own(NAME_BY_KEY, tok)) return { e: NAME_BY_KEY[tok], plural: false, name: true };
      var cands = [{ lemma: tok, plural: false }];
      if (IRREGULAR_NOUN[tok]) cands.unshift({ lemma: IRREGULAR_NOUN[tok], plural: true });
      if (/ies$/.test(tok)) cands.push({ lemma: tok.slice(0, -3) + 'y', plural: true });
      if (/es$/.test(tok)) cands.push({ lemma: tok.slice(0, -2), plural: true });
      if (/s$/.test(tok)) cands.push({ lemma: tok.slice(0, -1), plural: true });
      for (var i = 0; i < cands.length; i++) {
        var es = (enIndex[cands[i].lemma] || []).filter(function (e) { return e.pos === 'noun'; });
        if (es.length) return { e: es[0], plural: cands[i].plural };
      }
      return null;
    }
    function findAdj(tok) {
      var base = IRREGULAR_ADJ[tok];
      var cands = [{ lemma: base || tok, deg: base ? (tok === 'better' || tok === 'worse' ? 'comp' : 'sup') : null }];
      if (/est$/.test(tok)) { var s = tok.slice(0, -3); cands.push({ lemma: s, deg: 'sup' }, { lemma: s + 'e', deg: 'sup' }, { lemma: s.slice(0, -1), deg: 'sup' }); if (/i$/.test(s)) cands.push({ lemma: s.slice(0, -1) + 'y', deg: 'sup' }); }
      if (/er$/.test(tok)) { var c = tok.slice(0, -2); cands.push({ lemma: c, deg: 'comp' }, { lemma: c + 'e', deg: 'comp' }, { lemma: c.slice(0, -1), deg: 'comp' }); if (/i$/.test(c)) cands.push({ lemma: c.slice(0, -1) + 'y', deg: 'comp' }); }
      for (var i = 0; i < cands.length; i++) {
        var es = (enIndex[cands[i].lemma] || []).filter(function (e) { return e.pos === 'adj'; });
        if (es.length) return { e: es[0], deg: cands[i].deg };
      }
      return null;
    }
    // too + 形容詞・副詞・much・many は「あまりに」（tui）。文末の too（〜も）は olusi のまま（docs/proposals/018）
    function tooDegree(cur) {
      var n = cur.peek(1);
      return cur.peek() === 'too' && !!byW.tui && !!n && (n === 'much' || n === 'many' || !!findAdj(n) || (!!findAdv(n) && !findNoun(n)));
    }

    function findAdv(tok) {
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

    function expandContractions(text) {
      return text
        .replace(/\bcan't\b/gi, 'can not').replace(/\bcannot\b/gi, 'can not').replace(/\bwon't\b/gi, 'will not')
        .replace(/\b(\w+)n't\b/gi, '$1 not')
        .replace(/\bI'm\b/gi, 'I am').replace(/\b(\w+)'re\b/gi, '$1 are').replace(/\b(\w+)'ll\b/gi, '$1 will')
        .replace(/\b(\w+)'ve\b/gi, '$1 have').replace(/\b(he|she|it|that|there)'s\b/gi, '$1 is')
        .replace(/\bdo not\b/gi, 'do not')
        // Tom's car → 持ち主（xposs）。Tom's a student・Tom's coming は is（docs/proposals/029）
        .replace(/\b(let|what|who|where|how|here|when)'s\b/gi, function (m, w) { return /^let$/i.test(w) ? 'let us' : w + ' is'; })
        .replace(/\b(\w+)'s\s+(?=(?:an?|the|not|very|so|too|just|always|in|on|at|been|gone|going|[a-z]+ing)\b)/gi, '$1 is ')
        .replace(/\b(\w+)'s\b/gi, '$1 xposs').replace(/\b(\w+s)'(?=\s)/gi, '$1 xposs');
    }

    function Cursor(tokens) { this.t = tokens; this.i = 0; }
    Cursor.prototype.peek = function (o) { return this.t[this.i + (o || 0)]; };
    Cursor.prototype.next = function () { return this.t[this.i++]; };
    Cursor.prototype.more = function () { return this.i < this.t.length; };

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
      return !!(/^cal__/.test(tok) || /^frac__/.test(tok) || DETERMINERS[tok] || PRONOUNS[tok] || POSSESSIVES[tok] || /^[0-9]+$/.test(tok) || NUMWORDS[tok] !== undefined ||
        WH[tok] === 'wata' || tok === 'many' || tok === 'some' || findNoun(tok) || findAdj(tok) || tok === 'most');
    }

    ['mine:mi', 'yours:tu', 'ours:misu', 'theirs:lisu', 'hers:li'].forEach(function (x) { x = x.split(':'); if (!PRONOUNS[x[0]] && !findNoun(x[0])) PRONOUNS[x[0]] = x[1]; });
    PRONOUNS.xgap = 'ta'; PRONOUNS.xsubj = 'li';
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
    function relEn(cur, start, inv, free) {
      var t = cur.t, at = cur.i, r = t[at], zero = false, from = at + 1;
      if (!r) return null;
      var marked = r === 'who' || r === 'whom' || r === 'that' || r === 'which' || r === 'where';
      if (!marked) {
        var before = start > 0 ? findVerb(t[start - 1]) : null;
        var nameN = findNoun(r);
        if (!free && !(NOM_EN[r] || (nameN && nameN.noun !== false && nameN.e.name)) || (!free && before && /^(tell|ask|give|show|teach|send|buy|bring|make|call|find|think|say)$/.test(before.lemma))) return null;
        zero = true; from = at;
      }
      if (!t[from]) return null;
      var subjRel = !zero && r !== 'where' && r !== 'whom' && (BE[t[from]] || MODALS[t[from]] || AUX_START[t[from]] || (findVerb(t[from]) && !NOM_EN[t[from]] && !DETERMINERS[t[from]] && !(findNoun(t[from]) && findNoun(t[from]).e.name)));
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
      if (subjRel) body = ['xsubj'].concat(body);
      else if (PREPS[body[body.length - 1]] && r !== 'where') body.push('xgap');
      else if (r === 'where') body = body.concat(['at', 'xgap']);
      var sub = translateEnTokens(body, false, tmp, {});
      if (!sub && !subjRel && body.indexOf('xgap') < 0) {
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
    function parseNP(cur, ctx) {
      var start = cur.i;
      var items = [];
      var sawHead = false;
      var plural = false;
      var hasQuant = false;
      var ordinalNum = null;
      var sawDet = false;
      var sawFrac = false;
      var headTokEn = null;
      while (cur.more()) {
        var tok = cur.peek();
        // this / that / these / those: 名詞や形容詞が続けば限定詞、続かなければ代名詞（iliu・teliu）
        if (DEMONSTRATIVES[tok] && byW[DEMONSTRATIVES[tok]]) {
          var dn = cur.peek(1);
          var isDet = !!(dn && !BE[dn] && !AUX_START[dn] && (findNoun(dn) || findAdj(dn) || NUMWORDS[dn] !== undefined || /^[0-9]+$/.test(dn)));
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
        if (/^cal__/.test(tok)) { items = items.concat(words(tok.slice(5).split('_'))); cur.next(); sawHead = true; break; }
        // 分数（docs/proposals/017）: two thirds of the apple → frac__to_semuna_te + 名詞句。続く名詞句の前に置く
        if (/^frac__/.test(tok)) { items = items.concat(words(tok.slice(6).split('_'))); sawFrac = true; cur.next(); continue; }
        // half of the apple・half an hour → alema + 名詞句（名詞が続くときだけ。単独の half は名詞 alema）
        if (tok === 'half' && byW.alema && (cur.peek(1) === 'of' || DETERMINERS[cur.peek(1)] || (cur.peek(1) && findNoun(cur.peek(1)) && !BE[cur.peek(1)] && !AUX_START[cur.peek(1)]))) {
          items.push(item('alema')); cur.next();
          if (cur.peek() === 'of') cur.next();
          continue;
        }
        if (tok === 'howmuch__') { items.push(item('aua'), item('mene')); cur.next(); sawHead = true; break; }
        if (DETERMINERS[tok]) { cur.next(); sawDet = true; continue; }
        if (POSSESSIVES[tok] && !(tok === 'her' && !(cur.peek(1) && !PREPS[cur.peek(1)] && !AUX_START[cur.peek(1)] && !DETERMINERS[cur.peek(1)] && !(findAdv(cur.peek(1)) && !findAdj(cur.peek(1)) && !findNoun(cur.peek(1)))))) { items.push(item(POSSESSIVES[tok])); cur.next(); sawDet = true; continue; }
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
          if (frI) return { items: [item('sina')].concat(frI.items) };
          cur.i--;
        }
        if (tok === 'what' && cur.peek(1) && !BE[cur.peek(1)] && findNoun(cur.peek(1))) { items.push(item('wata')); cur.next(); continue; }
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
        if (adj && !(noun && !(nextTok && (findNoun(nextTok) || findAdj(nextTok))) )) {
          if (adj.deg === 'sup') items.push(item('mosi'));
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
          if (nn1 && !noun.plural && !ctx.noCompound && noun.e.w !== 'mana' && !BE[nn1] && !PREPS[nn1] && !AUX_START[nn1] && !findAdv(nn1) && !PRONOUNS[nn1] && !DETERMINERS[nn1] && !WH[nn1] && nn1 !== 'and' && nn1 !== 'or' &&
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
        if (adv && (tok === 'very' || tok === 'too') && cur.peek(1) && findAdj(cur.peek(1))) { items.push(item(adv.w)); cur.next(); continue; }
        // 冠詞のあとの未登録語は名詞として残す（例: a pencil → [pencil?]）
        if (sawDet && !AUX_START[tok] && !BE[tok] && !PREPS[tok] && !findVerb(tok) && !WH[tok]) {
          items.push(unknown(tok)); headTokEn = tok; cur.next(); sawHead = true; break;
        }
        break;
      }
      // the capital of Japan → Sapanu kapitala（持ち主・修飾する名詞は前）。one of my friends → pa mi pulena
      if (cur.peek() === 'of' && (sawHead || hasQuant) && cur.i > start) {
        var saveOf = cur.i;
        cur.next();
        var ofPart = parseNP(cur, ctx);
        if (ofPart) {
          if (plural && !hasQuant && sawHead) { items.unshift(item('mene')); ctx.notes.push('複数形は mene（多くの）で表しています。'); }
          if (sawHead) items = ofPart.items.concat(items);
          else { items = items.concat(ofPart.items.filter(function (it, k) { return !(k === 0 && it.w === 'mene'); })); }
          return { items: items };
        }
        cur.i = saveOf;
      }
      if (!sawHead && !items.length) { cur.i = start; return null; }
      if (!sawHead && sawFrac) sawHead = true;
      if (!sawHead) { cur.i = start; return null; }
      if (plural && !hasQuant) { items.unshift(item('mene')); ctx.notes.push('複数形は mene（多くの）で表しています。'); }
      // 関係節（主語: ta li + 動詞、目的語・場所: 節の中の空いた所に ta。docs/proposals/031）
      var relI = headTokEn && !noRel(items) ? relEn(cur, start, ctx.inv) : null;
      if (relI) { items = items.concat(relI.items); relI.notes.forEach(function (x) { if (x === '〔by〕') { ctx.notes.passive = true; return; } if (ctx.notes.indexOf(x) < 0) ctx.notes.push(x); }); return { items: items }; }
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

    var OBJECT_PRONOUNS = { me: 1, you: 1, him: 1, her: 1, it: 1, us: 1, them: 1 };
    function findVerbOnly(tok, next) {
      if (!findVerb(tok) || PRONOUNS[tok]) return false;
      if (!findNoun(tok) && !findAdj(tok)) return true;
      // drink・rest・play など名詞でもある語: 次が限定詞・目的語の代名詞・前置詞なら動詞とみなす
      return !!(next && (DETERMINERS[next] || POSSESSIVES[next] || OBJECT_PRONOUNS[next] || PREPS[next]) && !findAdj(tok));
    }

    // 「Reading books is fun.」: 動名詞（-ing）で始まる主語。あとに be 動詞か助動詞が続くときだけ主語にする
    function parseGerundSubject(cur, ctx) {
      var first = cur.peek();
      var gv = first ? findVerb(first) : null;
      // 名詞でもある語（swimming など）は、あとに前置詞句が続くときだけ動名詞として読む
      if (!gv || gv.form !== 'ing' || (findNoun(first) && !PREPS[cur.peek(1)])) return null;
      var save = cur.i;
      cur.next();
      var items = [item(gv.e.w + 'na', { gerund: gv.e.w })];
      var next = cur.peek();
      if (next && startsNP(next) && !BE[next] && !AUX_START[next]) {
        var objNP = parseNP(cur, ctx);
        if (objNP) items = items.concat(objNP.items);
      }
      while (cur.more() && PREPS[cur.peek()]) {
        var prep = PREPS[cur.next()];
        var pnp = parseNP(cur, ctx);
        if (!pnp) break;
        items = items.concat([item(prep)], pnp.items);
      }
      if (cur.peek() && (BE[cur.peek()] || AUX_START[cur.peek()])) return { items: items };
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
      var adj = adjTok ? findAdj(adjTok) : null;
      if (chg.lemma === 'turn' && (adjTok === 'left' || adjTok === 'right')) adj = null;   // 曲がる（turn left）は変化ではない
      var nounAlso = adjTok ? findNoun(adjTok) : null;
      var followedByNoun = !!(cur.peek(1) && startsNP(cur.peek(1)) && cur.peek(1) !== 'than');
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
        if (PREPS[t3]) {
          cur.next();
          var pn = parseNP(cur, ctx);
          if (pn) ir.pps.push([item(PREPS[t3])].concat(pn.items));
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
        var c = new Cursor(tokens.slice(1));
        if (parseNP(c, { notes: [] })) skip = 1 + c.i;
      } else if (findNoun(t) && timeNounKind([item(findNoun(t).e.w)])) skip = 1;
      else if ({ last: 1, next: 1, every: 1, 'this': 1, one: 1 }[t] && (EN_UNIT[tokens[1]] || (findNoun(tokens[1] || '') && timeNounKind([item(findNoun(tokens[1]).e.w)])))) skip = 2;
      else if (findAdv(t) && !findVerb(t) && !findAdj(t) && !NEG_FRONT[t]) skip = 1;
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
          if (np) { ir.pps.push([item(PREPS[t])].concat(np.items)); continue; }
          cur.i = save;
        }
        if (enTimeNP(cur, ir, ctx)) continue;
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
    function ppLemma(t) {
      if (!t || NO_PASSIVE[t] || BE[t] || findAdj(t) || /ing$/.test(t)) return null;
      var v = findVerb(t);
      if (!v || v.e.w === 'pio') return null;
      if (v.form === 'pp' || v.form === 'past' || (v.form === 'base' && (SAME_PP[v.lemma] || { cut: 1, put: 1, hit: 1, hurt: 1, set: 1, shut: 1, cast: 1, beat: 1, born: 1 }[t]))) return v.lemma === 'make' ? 'make__' : v.lemma === 'do' ? 'do__' : v.lemma;
      return null;
    }
    if (byW.meko) enIndex.make__ = [byW.meko];
    if (byW.topo) enIndex.do__ = [byW.topo];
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
      var pp = tokens[i], lemma = ppLemma(pp);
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
    function goingTo(tokens) {
      var g = tokens.indexOf('going');
      if (g < 1 || tokens[g + 1] !== 'to' || !tokens[g + 2]) return tokens;
      var v = findVerb(tokens[g + 2]);
      if (tokens[g + 2] !== 'be' && (!v || v.form !== 'base' || (findNoun(tokens[g + 2]) && !tokens[g + 3]))) return tokens;
      var b = -1;
      for (var k = g - 1; k >= 0; k--) if (BE[tokens[k]]) { b = k; break; }
      if (b < 0) return tokens;
      if (tokens[b] === 'was' || tokens[b] === 'were') return tokens;
      return tokens.slice(0, b).concat(['will'], tokens.slice(b + 1, g), tokens.slice(g + 2));
    }

    var PERSON_TO = { want: 'to', like: 'to', expect: 'to', allow: 'to', force: 'to', let: 'bare', help: 'bare', make: 'bare' };
    function translateEnTokens(tokens, question, notes, opts) {
      opts = opts || {};
      if (!tokens.length) return null;
      tokens = goingTo(unfront(rewriteEnTimes(quantityPhrases(tokens)), question));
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
      var sw = tokens.findIndex(function (t) { return t === 'somewhere' || (t === 'anywhere' && question); });
      if (sw > 0 && byW.pupaka) {
        var goS = tokens.slice(0, sw).some(function (t) { var gs = findVerb(t); return gs && MOTION_VERB[gs.lemma]; });
        tokens = tokens.slice(0, sw).concat(PREPS[tokens[sw - 1]] ? [] : [goS ? 'to' : 'at'], ['some', 'place'], tokens.slice(sw + 1));
      }
      // どこにも・どこでも（docs/proposals/027）: nowhere → every place + 否定、anywhere・everywhere → every place。疑問の anywhere（どこかに）は対象外
      var pi = tokens.findIndex(function (t) { return t === 'nowhere' || t === 'everywhere' || (t === 'anywhere' && !question); });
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
      // There is / are N（… ある・いる）: N alo。There is no N は否定
      var thereAt = tokens[0] === 'there' && BE[tokens[1]] ? 0 : (question && BE[tokens[0]] && tokens[1] === 'there' ? 1 : -1);
      if (thereAt >= 0 && tokens.length > 2 && byW.alo) {
        var beT = tokens[1 - thereAt];
        var thereTok = tokens.slice(2);
        var thereNeg = thereTok[0] === 'no' || thereTok[0] === 'not';
        if (thereNeg) thereTok = thereTok.slice(1);
        if (thereTok[0] === 'any') thereTok = thereTok.slice(1);
        var thereCur = new Cursor(thereTok);
        var thereNP = parseNP(thereCur, { notes: notes, inv: true });
        var thereRest = thereTok.slice(thereCur.i);
        var irT = null;
        if (thereNP && !thereRest.length) irT = { subject: thereNP.items, advs: [], tense: null, aspect: null, neg: false, question: question, object: null, pps: [], notes: notes, verb: 'alo' };
        else if (thereNP && PREPS[thereRest[0]]) irT = translateEnTokens(['it', beT].concat(thereRest), false, notes, opts);
        if (irT) {
          irT.subject = thereNP.items;
          irT.question = question;
          irT.neg = thereNeg;
          if (beT === 'was' || beT === 'were') irT.tense = 'past';
        }
        return irT;
      }
      // 否定の範囲（docs/proposals/025）: Not all / Not everyone → no + 数量語（部分否定）。Nobody / No one / Nothing が主語 → anyone / anything + no（全否定）
      var PARTIAL_EN = { all: 1, every: 1, everyone: 1, everybody: 1, everything: 1, both: 1 };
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
      if (question && tokens[0] === 'how') {
        // how old are you? → what year do you have（tu oto wata ila ka?）
        if (tokens[1] === 'old' && BE[tokens[2]] && tokens.length > 3) {
          var oldAux = (tokens[2] === 'was' || tokens[2] === 'were') ? 'did' : (tokens[2] === 'is' ? 'does' : 'do');
          tokens = ['what', 'year', oldAux].concat(tokens.slice(3), ['have']);
        // how many apples do you have? → aua mene apa
        } else if ((tokens[1] === 'many' || tokens[1] === 'much') && tokens[2] && AUX_START[tokens[3]] && findNoun(tokens[2]) && tokens.length > 4) {
          tokens = ['what'].concat(tokens.slice(2));
          whPrefix = [item('aua'), item('mene')];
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
        if (whWord === 'what' && tokens[0] && !AUX_START[tokens[0]] && !BE[tokens[0]] && findNoun(tokens[0])) {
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
        var subj = parseNP(cur1, { notes: ctx.notes, inv: true });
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
      } else {
        subjNP = parseGerundSubject(cur, ctx) || parseNP(cur, ctx);
      }
      if (!subjNP && !(cur.peek() && (AUX_START[cur.peek()] || findVerb(cur.peek())))) {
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
          while (cur.peek(hk) && PERFECT_ADV[cur.peek(hk)]) hk++;
          var nv = cur.peek(hk) ? findVerb(cur.peek(hk)) : null;
          var isPP = nv && (nv.form === 'pp' || nv.form === 'past' || (nv.form === 'base' && SAME_PP[nv.lemma]));
          var afterNot = hk > 1 && !!nv;
          var isBeen = cur.peek(hk) === 'been';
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
      if (beForm && cur.peek() && (/^[0-9]+$/.test(cur.peek()) || NUMWORDS[cur.peek()] !== undefined)) {
        var save = cur.i;
        var age = numberFrom(cur);
        if (age !== null && (cur.peek() === 'years' || cur.peek() === 'year')) {
          cur.next(); if (cur.peek() === 'old') cur.next();
          ir.verb = 'oto';
          ir.object = words(numberToLogi(age)).concat([item('ila')]);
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

      if (beForm && !(cur.peek() && findVerb(cur.peek()) && findVerb(cur.peek()).form === 'ing' && !findAdj(cur.peek()))) {
        // be + 補語 / 場所
        ir.verb = 'pio';
        var prepTok = cur.peek();
        if (PREPS[prepTok] && cur.peek(1)) {
          // 場所: alo + 前置詞句
          ir.verb = 'alo';
          cur.next();
          var locNP = parseNP(cur, ctx);
          var pw = PREPS[prepTok];
          if (locNP) ir.pps.push([item(pw)].concat(locNP.items));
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
        if (whWord === 'what') {
          ir.complement = [item('wata')];
          whWord = null;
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
        var adjFollowedByNoun = !!(cur.peek(1) && startsNP(cur.peek(1)) && cur.peek(1) !== 'than');
        if (adj && (!nounAlso || !adjFollowedByNoun)) {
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
            if (cur.peek() && startsNP(cur.peek()) && !PREPS[cur.peek()]) {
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
          // 形容詞のあとの前置詞句（the youngest in us・happy in the house）
          enTail(cur, ir, ctx);
          return finishEn(ir, whWord, whMod);
        }
        cur.i = save2;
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
        ir.verb = null;
        return null;
      }
      cur.next();
      if (beForm && verb.form === 'ing') progressive = true;
      if (progressive) ir.aspect = 'prog';
      if (perfect) ir.aspect = 'perf';
      if (verb.form === 'past' && !ir.tense && !perfect) ir.tense = 'past';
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
      // 間接疑問（docs/proposals/009）: asked what I ate / know whether he comes → 節 + ka
      var qWord = cur.peek();
      var qRecipient = null;
      if (QUESTION_EN[lemma] && OBJ_NOM[qWord] && cur.peek(1) && (cur.peek(1) === 'whether' || (WH[cur.peek(1)] && cur.peek(1) !== 'when'))) {
        qRecipient = PRONOUNS[OBJ_NOM[qWord]];
        cur.next();
        qWord = cur.peek();
      }
      // how to swim・what to do → aua suwimo ka・sati topo wata ka（主語なしの間接疑問。docs/proposals/031）
      var wtAt = WH[cur.peek()] || cur.peek() === 'which' ? 0 : (OBJ_NOM[cur.peek()] || (findNoun(cur.peek() || '') || {}).e && findNoun(cur.peek()).e.name) && (WH[cur.peek(1)] || cur.peek(1) === 'which') ? 1 : -1;
      if (wtAt >= 0 && (QUESTION_EN[lemma] || /^(teach|show|tell|learn|forget|explain|decide|understand|see|find)$/.test(lemma))) {
        var toAt = cur.t.indexOf('to', cur.i + wtAt + 1);
        var wtW = cur.peek(wtAt), wtN = cur.t.slice(cur.i + wtAt + 1, toAt), wtV = toAt > 0 ? findVerb(cur.t[toAt + 1] || '') : null;
        if (toAt > 0 && wtN.length <= 2 && (/^(be|do)$/.test(cur.t[toAt + 1]) || wtV && wtV.form === 'base')) {
          var wtSub = translateEnTokens([wtW].concat(wtN, wtW === 'how' ? ['do'] : ['should'], ['i'], cur.t[toAt + 1] === 'do' && toAt + 2 >= cur.t.length ? ['do'] : cur.t.slice(toAt + 1)), true, notes, {});
          if (wtSub) {
            wtSub.subject = null;
            ir.object = generate(wtSub).concat([item('ka')]);
            if (wtAt) ir.pps.push([item('tote')].concat(OBJ_NOM[cur.peek()] ? [item(PRONOUNS[OBJ_NOM[cur.peek()]])] : [item(findNoun(cur.peek()).e.w)]));
            cur.i = cur.t.length;
            return finishEn(ir, whWord, whMod);
          }
        }
      }
      if (QUESTION_EN[lemma] && qWord && (qWord === 'whether' || (WH[qWord] && qWord !== 'when' && qWord !== 'which'))) {
        var qRest = cur.t.slice(cur.i + 1);
        var qSub = null;
        if (qWord === 'whether') qSub = translateEnTokens(qRest, false, notes, {});
        else if (clauseStartsAt(qRest, 0)) qSub = translateEnTokens(whFront(qWord, qRest), true, notes, {});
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
      if (cmdVerb && byW[cmdVerb] && OBJ_NOM[cur.peek()]) {
        var cmdNeg = cur.peek(1) === 'not';
        if (cur.peek(cmdNeg ? 2 : 1) === 'to' && cur.peek(cmdNeg ? 3 : 2)) {
          var cmdRest = cur.t.slice(cur.i + (cmdNeg ? 3 : 2));
          var cmdSub = translateEnTokens([OBJ_NOM[cur.peek()], 'should'].concat(cmdNeg ? ['not'] : [], cmdRest), false, notes, {});
          if (cmdSub) {
            ir.verb = cmdVerb;
            ir.object = generate(cmdSub);
            cur.i = cur.t.length;
            return finishEn(ir, whWord, whMod);
          }
        }
      }
      if (COMPLEMENT_EN[lemma]) {
        var restTok = cur.t.slice(cur.i);
        var hasThat = restTok[0] === 'that';
        var clauseTok = hasThat ? restTok.slice(1) : restTok;
        if (hasThat || clauseStartsAt(clauseTok, 0)) {
          var subIr = translateEnTokens(clauseTok, false, notes, {});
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
        if (who && (hasTo || pt === 'bare') && pv1 && (pv1.form === 'base' || pv1.lemma === pv0) && (hasTo || !findNoun(pv0) || cur.peek(1))) {
          var innerIr = translateEnTokens(['i'].concat(cur.t.slice(cur.i + (hasTo ? 1 : 0))), false, notes, {});
          if (innerIr && innerIr.verb) {
            if (lemma === 'like') { ir.verb = 'wonuto'; ir.hyp = false; }
            if (lemma === 'let' && byW.koso) ir.verb = 'koso';
            ir.object = who.items.concat([item('tote')], innerIr.neg ? [item('no')] : [], [item(innerIr.verb + 'na', { gerund: innerIr.verb })], innerIr.object || [], innerIr.complement || [], innerIr.advs, innerIr.extra || []);
            ir.pps = ir.pps.concat(innerIr.pps);
            cur.i = cur.t.length;
            return finishEn(ir, whWord, whMod);
          }
        }
        cur.i = ptSave;
      }
      // 目的語・前置詞句・副詞
      var guard = 0;
      while (cur.more() && guard++ < 20) {
        var t2 = cur.peek();
        // 目的 in order to V / so as to V / to V（docs/proposals/007）: pote + 動名詞（目的語・前置詞句つき）
        var purposeSkip = 0;
        if (t2 === 'in' && cur.peek(1) === 'order' && cur.peek(2) === 'to') purposeSkip = 3;
        else if (t2 === 'so' && cur.peek(1) === 'as' && cur.peek(2) === 'to') purposeSkip = 3;
        else if (t2 === 'to' && !VERB_WANTS_GERUND[lemma] && !TO_COMPLEMENT[lemma] && (ir.object || ir.pps.length > 0 || MOTION_VERB[lemma])) purposeSkip = 1;
        if (purposeSkip && byW.pote) {
          var pv = cur.peek(purposeSkip) ? findVerb(cur.peek(purposeSkip)) : null;
          var plain = !!pv && pv.form === 'base' && (purposeSkip === 3 || !findNoun(cur.peek(purposeSkip)) || ir.pps.length > 0 || !!ir.object);
          if (plain) {
            for (var sk = 0; sk < purposeSkip; sk++) cur.next();
            cur.next();
            var pitems = [item('pote'), item(pv.e.w + 'na', { gerund: pv.e.w })];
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
        if (t2 === 'to' && VERB_WANTS_GERUND[lemma] && cur.peek(1) && findVerb(cur.peek(1))) {
          cur.next();
          var gv = findVerb(cur.next());
          ir.object = [item(gv.e.w + 'na', { gerund: gv.e.w })];
          continue;
        }
        if (PREPS[t2]) {
          cur.next();
          var pnp = parseNP(cur, ctx);
          if (pnp) ir.pps.push([item(PREPS[t2])].concat(pnp.items));
          else if (whWord && (whWord === 'where' || whWord === 'when')) { ir.pps.push([item(PREPS[t2]), item(WH[whWord])]); whWord = null; }
          continue;
        }
        if (/^qty__/.test(t2)) { ir.pps.push(words(cur.next().slice(5).split('_'))); continue; }
        if (enTimeNP(cur, ir, ctx)) continue;
        var gv2 = findVerb(t2);
        if (gv2 && gv2.form === 'ing' && VERB_WANTS_GERUND[lemma] && !ir.object) {
          cur.next();
          ir.object = [item(gv2.e.w + 'na', { gerund: gv2.e.w })];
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
        var adv2 = findAdv(t2);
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
        if (startsNP(t2)) {
          var np = parseNP(cur, ctx);
          if (np) {
            if (!ir.object) {
              ir.object = np.items;
              // 授与動詞: V 受け手 物 → V 物 tote 受け手（buy などの恩恵の動詞は pote。docs/proposals/019）
              if (cur.more() && startsNP(cur.peek()) && np.items.length === 1 && byW[np.items[0].w] && byW[np.items[0].w].pos === 'pronoun') {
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
        // 未登録語
        ir.object = (ir.object || []).concat([unknown(cur.next())]);
      }
      // make + 名詞だけ（目的語が1つ）は「作る」（meko）。代名詞が続く make him come などは、これまでどおり koso（docs/proposals/023）
      if (lemma === 'make' && ir.verb === 'koso' && byW.meko && ir.object && !ir.pps.length &&
        !(ir.object.length > 1 && ir.object[0] && byW[ir.object[0].w] && byW[ir.object[0].w].pos === 'pronoun')) ir.verb = 'meko';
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

    var AUX_START = { do: 1, does: 1, did: 1, is: 1, are: 1, am: 1, was: 1, were: 1, will: 1, can: 1, must: 1,
      may: 1, might: 1, should: 1, have: 1, has: 1, had: 1, would: 1 };

    var QUESTION_EN = { ask: 1, know: 1, wonder: 1, remember: 1, forget: 1 };
    var TELL_EN = { tell: 'juo', ask: 'tano', order: 'olo' };
    var OBJ_NOM = { me: 'i', you: 'you', him: 'he', her: 'she', us: 'we', them: 'they' };
    // 間接疑問の節（what he ate）を、直接疑問の語順（what did he eat）に直す
    function whFront(wh, tokens) {
      var cur = new Cursor(tokens);
      var np = parseNP(cur, { notes: [] });
      if (!np) return [wh].concat(tokens);
      var subjTok = tokens.slice(0, cur.i);
      var nx = cur.peek();
      var rest = tokens.slice(cur.i + 1);
      if (AUX_START[nx] || MODALS[nx] || BE[nx]) return [wh, nx].concat(subjTok, rest);
      var v = nx ? findVerb(nx) : null;
      if (!v) return [wh].concat(tokens);
      return [wh, v.form === 'past' ? 'did' : (v.form === 's' ? 'does' : 'do')].concat(subjTok, [v.lemma], rest);
    }

    var COMPLEMENT_EN = { think: 1, know: 1, believe: 1, say: 1, hope: 1, guess: 1, notice: 1 };
    // 従属接続語: その節の頭に付く（節の順序は原文のまま）
    var SUB_EN = { if: 'ipu', because: 'pikosu', since: 'pikosu', when: 'wenute', while: 'wailu', before: 'pipolu',
      after: 'aputi', until: 'utilu', unless: 'ulesu', although: 'oluto', though: 'oluto' };

    // tokens[i] から主語つきの節（名詞句 + 動詞・助動詞）が始まるか
    function clauseStartsAt(tokens, i) {
      var cur = new Cursor(tokens.slice(i));
      var np = parseNP(cur, { notes: [] });
      if (!np) return false;
      var nx = cur.peek();
      if (!nx) return false;
      if (AUX_START[nx] || MODALS[nx] || BE[nx] || nx === 'not') return true;
      var v = findVerb(nx);
      var pronounSubject = cur.i === 1 && !!PRONOUNS[tokens[i]];
      return !!(v && (v.form === 'past' || v.form === 's' || v.form === 'base') && (!findNoun(nx) || pronounSubject));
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
    function splitEn(tokens, question) {
      if (!question || tokens.indexOf(',') > 0) tokens = unfront(tokens, question);
      var segs = [];
      var cur = [];
      var conn = null;
      var sub = null;
      function push() {
        if (cur.length) segs.push({ tokens: cur, conn: conn, sub: sub });
        cur = []; conn = null; sub = null;
      }
      for (var i = 0; i < tokens.length; i++) {
        var t = tokens[i];
        var startsClause = clauseStartsAt(tokens, i + 1);
        if (t === ',') {
          var nx = tokens[i + 1];
          if (nx === 'but' || nx === 'so' || nx === 'and' || nx === 'or' || SUB_EN[nx] || startsClause || sub) push();
          else if (nx && startsNP(nx)) cur.push('and'); // 「A, B and C」の並べ方
          continue;
        }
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
        if ((t === 'and' || t === 'or') && cur.length && !sub && startsNP(cur[0] === 'both' || cur[0] === 'either' ? cur[1] : cur[0]) && !clauseStartsAt(cur, cur[0] === 'both' || cur[0] === 'either' ? 1 : 0) &&
          !cur.some(function (w) { return AUX_START[w] || BE[w]; }) && !(findVerb(cur[0]) && !findNoun(cur[0]))) { cur.push(t); continue; }
        if ((t === 'and' || t === 'or') && (startsClause || (tokens[i + 1] && findVerbOnly(tokens[i + 1], tokens[i + 2])))) {
          push(); conn = t === 'and' ? 'e' : 'o'; continue;
        }
        cur.push(t);
      }
      push();
      return segs.map(function (sg) {
        return { tokens: sg.tokens, conn: sg.conn, sub: sg.sub,
          hyp: sg.sub === 'ipu' && sg.tokens.indexOf('were') >= 0 };
      });
    }

    // 暦と時刻（docs/proposals/008）: 月の名前・o'clock・年を、Logi の語列を持つ 1 語（cal__ で始まる）にまとめる
    var MONTHS = { january: 1, february: 2, march: 3, april: 4, may: 5, june: 6, july: 7, august: 8, september: 9,
      october: 10, november: 11, december: 12 };
    var CAL_PREPS = { in: 1, on: 1, of: 1, since: 1, until: 1, from: 1, during: 1, by: 1, before: 1, after: 1 };
    function calToken(list) { return 'cal__' + list.join('_'); }
    function rewriteEnCalendar(tokens) {
      var out = [];
      var isNum = function (t) { return t !== undefined && /^[0-9]+$/.test(t); };
      for (var ti = 0; ti < tokens.length; ti++) {
        var w0 = tokens[ti], w1 = tokens[ti + 1], w2 = tokens[ti + 2];
        var prev = out[out.length - 1];
        if (isNum(w0) && w1 === 'o' && w2 === 'clock') {
          out.push(calToken(['ula'].concat(numberToLogi(parseInt(w0, 10))))); ti += 2; continue;
        }
        if (MONTHS[w0] && (w0 !== 'may' || CAL_PREPS[prev] || (ti === 0 && isNum(w1)))) {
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
        if (isNum(w0) && parseInt(w0, 10) >= 1000 && (prev === 'in' || prev === 'since' || prev === 'until' || prev === 'by')) {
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
        else if ((/^[0-9]+$/.test(w0 || '') || NUMWORDS[w0] !== undefined) && (w1 === 'times' || w1 === 'time')) { multN = /^[0-9]+$/.test(w0) ? parseInt(w0, 10) : NUMWORDS[w0]; multLen = 2; }
        if (multN !== null && byW.taima && byW.seme) {
          var ma = tokens[ti + multLen], mb = tokens[ti + multLen + 1], mc = tokens[ti + multLen + 2];
          var mAdj = null, mAfter = 0;
          if (ma === 'as' && mb && findAdj(mb) && !findAdj(mb).deg && mc === 'as') { mAdj = findAdj(mb); mAfter = multLen + 3; }
          else if (ma && findAdj(ma) && findAdj(ma).deg === 'comp' && mb === 'than') { mAdj = findAdj(ma); mAfter = multLen + 2; }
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
              out.push(calToken(numberToLogi(multN).concat(['taima', 'seme', mAdjW, 'tote'], mWords)));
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
          if (after && OBJ_TO_PRON[after]) { npWords = [OBJ_TO_PRON[after]]; used = 1; }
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

    // 訳に出てこない語を探す（英語）。意味が文法の形（時制・冠詞・語順）に吸収される語は除く
    var EN_ABSORBED = {};
    ('a an the do does did am is are was were be been being to of that it there have has had will shall would ll s o clock ' +
      'th st nd rd so as than let us thank you old years year percent one ones').split(' ').forEach(function (w) { EN_ABSORBED[w] = 1; });
    var EN_ALSO = {   // 規則で別の語に替わる語
      not: ['no', 'nepi'], no: ['no'], never: ['nepi'], nobody: ['awa'], nothing: ['aja'], nowhere: ['pupaka'], anyone: ['somena'], anybody: ['somena', 'awa'], anything: ['sema'], somewhere: ['pupaka'], neither: ['pope'], nor: ['e'], either: ['o', 'olusi'], everywhere: ['pupaka'], anywhere: ['pupaka'],
      need: ['kani', 'masi'], may: ['kani', 'masi'], could: ['kani'], can: ['kani'], should: ['sati'], must: ['masi'], might: ['mei'],
      twice: ['taima'], times: ['taima'], time: ['taima', 'ula', 'pusi', 'aki'], once: ['taima', 'aki'], ago: ['pipolu'], later: ['aputi'], 'for': ['pusi', 'sekopa', 'minuta', 'ula', 'teia', 'wika', 'monata', 'ila'], much: ['meni', 'mene', 'tui'], many: ['mene'], lot: ['mene', 'meni'], lots: ['mene', 'meni'], how: ['aua', 'wata'],
      better: ['poni'], more: ['moli', 'initi', 'aki'], most: ['mosi', 'elumi'], but: ['patu'], and: ['e', 'initi'], who: ['ta'], which: ['ta'], kept: ['konupo'], keeps: ['konupo'], or: ['o'], also: ['olusi'], 'in': ['pote'], too: ['tui', 'olusi'],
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
        verbCandidates(t).concat([{ lemma: t }, { lemma: IRREGULAR_NOUN[t] }, { lemma: IRREGULAR_ADJ[t] }, { lemma: t.replace(/ies$/, 'y') },
          { lemma: t.replace(/(e?r|e?st)$/, '') }, { lemma: t.replace(/(r|st)$/, '') }, { lemma: t.replace(/i(er|est)$/, 'y') }, { lemma: t.replace(/(.)\1(er|est)$/, '$1') }]).forEach(function (c) {
          if (CHANGE_EN[c.lemma]) direct.push(CHANGE_EN[c.lemma], 'meko');
          if (TELL_EN[c.lemma]) direct.push(TELL_EN[c.lemma]);
          if (c.lemma && own(enIndex, c.lemma)) enIndex[c.lemma].forEach(function (e) { direct.push(e.w, ADV_OF[e.w]); });
        });
        return !direct.some(function (w) { return w && seen[w]; });
      });
    }

    function translateEn(text) {
      var notes = [];
      var made = [];
      text = markNames(text, made);
      if (made.length) notes.push('表にない名前を、つづりから Logi の音にしました: ' + dedupe(made).join('、'));
      var parts = [];
      var sentences = text.replace(/\s+/g, ' ').match(/[^.!?]+[.!?]?/g) || [];
      sentences.forEach(function (s) {
        var trimmed = s.trim();
        if (!trimmed) return;
        var question = /\?$/.test(trimmed);
        var body = trimmed.replace(/[.!?]+$/, '');
        var tokens = rewriteEnChange(rewriteEnFraction(rewriteEnComparison(rewriteEnCalendar(expandContractions(body).replace(/%/g, ' percent').toLowerCase().match(/[a-z]+|[0-9]+|,/g) || []))));
        // 日常のあいさつ（docs/proposals/005）: Good morning / Good night / Sorry / Excuse me / Thanks
        var greetKey = tokens.join(' ');
        var greet = !question && EN_GREETING[greetKey];
        if (greet) { parts.push([{ fragment: greet.map(function (w) { return item(w); }), notes: notes, imperative: !!EN_GREETING_IMP[greetKey] }]); return; }
        if (GREETING_Q[greetKey]) { parts.push([{ fragment: GREETING_Q[greetKey].map(function (w) { return item(w); }), notes: notes, question: true }]); return; }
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
          return w === 'if' && ti > 0 && /^(asks?|asked|knows?|knew|wonders?|wondered|remembers?|remembered|forgets?|forgot)$/.test(tokens[ti - 1]) ? 'whether' : w;
        });
        // 平叙文の許可・禁止・不要（docs/proposals/006）: You may → can、You may not → must not、do not have to / need not → can not
        if (!question) {
          var enOut = [];
          for (var ti = 0; ti < tokens.length; ti++) {
            var w0 = tokens[ti], w1 = tokens[ti + 1], w2 = tokens[ti + 2], w3 = tokens[ti + 3];
            if (w0 === 'you' && w1 === 'may' && w2 === 'not') { enOut.push('you', 'must', 'not'); ti += 2; }
            else if (w0 === 'you' && w1 === 'may') { enOut.push('you', 'can'); ti += 1; }
            else if ((w0 === 'do' || w0 === 'does') && w1 === 'not' && w2 === 'have' && w3 === 'to') { enOut.push('can', 'not'); ti += 3; }
            else if ((w0 === 'do' || w0 === 'does') && w1 === 'not' && w2 === 'need' && w3 === 'to') { enOut.push('can', 'not'); ti += 3; }
            else if (w0 === 'need' && w1 === 'not') { enOut.push('can', 'not'); ti += 1; }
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
        var segs = (!question && splitNotOnly(tokens)) || splitEn(tokens, question);
        var multi = segs.length > 1;
        if (multi && question) notes.push('接続語を含む疑問文は、語順を倒置せずにそのまま訳しています。');
        var hyp = segs.some(function (sg) { return sg.hyp || sg.tokens.indexOf('would') >= 0; });
        var irs = [];
        var prevSubject = null;
        var failed = false;
        segs.forEach(function (sg, idx) {
          var ir = translateEnTokens(sg.tokens, question && !multi, notes, { inheritSubject: prevSubject });
          if (!ir) { failed = true; return; }
          ir.conn = sg.conn;
          ir.sub = sg.sub;
          if (sg.adv) ir.advs = sg.adv.map(function (w) { return item(w); }).concat(ir.advs);
          if (hyp) ir.hyp = true;
          if (multi && question && idx === segs.length - 1) ir.question = true;
          if (ir.subject) prevSubject = ir.subject;
          irs.push(ir);
        });
        if (failed || !irs.length) {
          notes.push('「' + trimmed + '」は未対応の文型のため訳せませんでした。');
          return;
        }
        // 主語のない動詞文は命令（docs/proposals/003）。文末は ! にする
        var NO_SUBJECT = '主語が見つからない文です。';
        if (hort || (!question && irs[0].verb && !irs[0].subject)) {
          irs[irs.length - 1].imperative = true;
          for (var ni = notes.length - 1; ni >= notesBefore; ni--) if (notes[ni] === NO_SUBJECT) notes.splice(ni, 1);
        }
        if (answer) irs[0].answer = answer;
        var lost = missingEn(expandContractions(body).toLowerCase().match(/[a-z]+/g) || [], irs);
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
      'quite really almost perhaps maybe instead yes okay thanks thank sorry excuse hello goodbye bye morning night').split(' ').forEach(function (w) { EN_HANDLED[w] = 1; });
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

    function translate(text, lang) {
      text = String(text || '').trim();
      if (!text) return { lang: lang || 'ja', logi: '', items: [], notes: [], unknown: [] };
      var l = (!lang || lang === 'auto') ? detectLanguage(text) : lang;
      if (l === 'en') return options.pending ? translateEnWithPending(text) : translateEn(text);
      return translateJa(text);
    }

    return { translate: translate, detectLanguage: detectLanguage, numberToLogi: numberToLogi, kanaToLogi: kanaToLogi };
  }

  return { createTranslator: createTranslator, numberToLogi: numberToLogi, PENDING_MARK: PENDING_MARK };
});
