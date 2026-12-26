/*
 * Logi の仮の語（辞書にない英語の語に、その場で仮の形をつける）
 *
 * tools/coin_words.py の造語の規則（音訳 → 品詞語尾 → 既存の語と編集距離2以上）と、
 * tools/pending_words.py の「既存の語を先に探す」手順を、そのまま JavaScript に写したもの。
 * 同じ辞書の状態なら、Python 版と同じ形を返す（tests/test_web_pending.py で確かめる）。
 * 通信はしない。辞書は lexicon.js（tools/build_web.py が作る）を読むだけで、何も書き換えない。
 *
 * ここで作った形は、正式な語ではない。辞書に入れるには、従来どおり
 * ANTI の重複の確認（docs/WORKFLOW.md §2）と M1ko の決定を通す。
 *
 * ブラウザでは <script> で読み込むと window.LogiPending ができる。Node では require できる。
 *   var coiner = LogiPending.createPendingCoiner(LOGI_LEXICON);
 *   coiner.propose('walrus');          // { word, pos, form, status, note, lemma, ... }
 *   coiner.propose('hurry', 'verb');   // 品詞を指定する
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.LogiPending = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // ---------------------------------------------------------------- tools/validate.py の check_word
  var V_VOWELS = 'aeiou';
  var V_CONS_OLD = 'ptkmnslrwj';
  var POS_SUFFIX = { noun: 'a', verb: 'o', adj: 'e', adv: 'i', prep: 'te' };

  function isIn(ch, set) { return ch !== '' && set.indexOf(ch) >= 0; }

  function syllabify(word) {
    var syls = [];
    var i = 0;
    var n = word.length;
    while (i < n) {
      var c = word[i];
      if (isIn(c, V_VOWELS)) { syls.push(c); i += 1; }
      else if (isIn(c, V_CONS_OLD)) {
        if (i + 1 < n && isIn(word[i + 1], V_VOWELS)) { syls.push(word.slice(i, i + 2)); i += 2; }
        else return { syls: syls, err: ['cluster_or_coda', i, i + 1 < n ? word.slice(i, i + 2) : c] };
      } else return { syls: syls, err: ['invalid_char', i, c] };
    }
    return { syls: syls, err: null };
  }

  function checkWord(word, pos) {
    var violations = [];
    var base = word.replace(/\d+$/, '');
    for (var k = 0; k < base.length; k++) {
      if (!isIn(base[k], V_VOWELS + V_CONS_OLD)) violations.push('invalid_char:' + base[k]);
    }
    if (violations.length) return violations;
    if (base.indexOf('r') >= 0) violations.push('uses_r');
    var sy = syllabify(base);
    if (sy.err) violations.push(sy.err[0] + '@' + sy.err[1] + ':' + sy.err[2]);
    var suffix = POS_SUFFIX[pos] || '';
    if (suffix) {
      if (base.slice(-suffix.length) !== suffix) violations.push('missing_suffix:expected_' + suffix);
    } else if (base && !isIn(base[base.length - 1], V_VOWELS)) violations.push('non_vowel_ending');
    var stem = suffix && base.slice(-suffix.length) === suffix ? base.slice(0, base.length - suffix.length) : base;
    var stemSyls = stem ? syllabify(stem).syls : [];
    var count = stemSyls.filter(function (s) { return /[aeiou]/.test(s); }).length;
    if (count > 3) violations.push('stem_too_long:' + count + '_syllables');
    return violations;
  }

  // ---------------------------------------------------------------- tools/coin_words.py
  var ENDING = { noun: 'a', verb: 'o', adj: 'e', adv: 'i', pronoun: 'a', prep: 'te' };
  var VOWELS = 'aeiou';
  var CONSONANTS = 'ptkmnslwj';
  var ALPHABET = VOWELS + CONSONANTS;
  var RULES = [
    ['tch', 's'], ['sh', 's'], ['ch', 's'], ['ph', 'p'], ['th', 't'], ['ck', 'k'], ['ng', 'n'],
    ['wh', 'w'], ['kn', 'n'], ['wr', 'l'], ['gh', ''], ['qu', 'ku'], ['x', 'ks'],
    ['tion', 'sun'], ['sion', 'sun'], ['ture', 'tula'],
    ['ee', 'i'], ['ea', 'i'], ['ie', 'i'], ['oo', 'u'], ['ou', 'u'], ['ew', 'u'], ['ue', 'u'],
    ['ai', 'e'], ['ay', 'e'], ['ei', 'e'], ['ey', 'e'], ['oa', 'o'], ['ow', 'o'], ['oe', 'o'],
    ['au', 'o'], ['aw', 'o'], ['oy', 'oi']
  ];
  var LETTER = { b: 'p', f: 'p', v: 'p', d: 't', g: 'k', c: 'k', q: 'k', z: 's', j: 's', r: 'l', h: '', x: 'ks' };

  function sound(english) {
    var s = english.toLowerCase().split(' ').join('');
    if (s.length > 3 && s[s.length - 1] === 'e' && !isIn(s[s.length - 2], VOWELS)) s = s.slice(0, -1);
    s = s.replace(/c([eiy])/g, 's$1');
    RULES.forEach(function (r) { s = s.split(r[0]).join(r[1]); });
    var out = [];
    for (var i = 0; i < s.length; i++) {
      var ch = s[i];
      if (ch === 'y') out.push(i === 0 || (i + 1 < s.length && isIn(s[i + 1], VOWELS)) ? 'j' : 'i');
      else out.push(Object.prototype.hasOwnProperty.call(LETTER, ch) ? LETTER[ch] : ch);
    }
    s = out.join('');
    s = s.replace(/([^aeiou])\1+/g, '$1');
    s = s.split('').filter(function (c) { return isIn(c, ALPHABET); }).join('');
    s = s.replace(/([ptkmnslwj])(?=[ptkmnslwj])/g, '$1u');
    return s;
  }

  function syllables(s) { return s.match(/[ptkmnslwj]?[aeiou]|[ptkmnslwj]$/g) || []; }

  // 編集距離1の語形（置換・削除・挿入）のどれかが taken にあれば true。exclude の語は数えない
  function hasNeighbor(word, taken, exclude) {
    function hit(c) { return c !== word && c !== exclude && taken.has(c); }
    for (var i = 0; i <= word.length; i++) {
      var head = word.slice(0, i);
      if (i < word.length) {
        var rest = word.slice(i + 1);
        if (hit(head + rest)) return true;
        for (var a = 0; a < ALPHABET.length; a++) if (hit(head + ALPHABET[a] + rest)) return true;
      }
      var tail = word.slice(i);
      for (var b = 0; b < ALPHABET.length; b++) if (hit(head + ALPHABET[b] + tail)) return true;
    }
    return false;
  }
  function nearestDistance(word, taken, exclude) { return hasNeighbor(word, taken, exclude) ? 1 : 2; }

  function buildStem(english, pos) {
    var syl = syllables(sound(english));
    var stem;
    if (pos === 'prep') {
      stem = syl.slice(0, 2).join('');
      if (stem && !isIn(stem[stem.length - 1], VOWELS)) stem += 'u';
      return stem;
    }
    var limit = pos === 'pronoun' ? 2 : 3;
    stem = syl.slice(0, limit).join('');
    if (stem && isIn(stem[stem.length - 1], VOWELS)) {
      stem = syllables(stem).length >= 2 ? stem.slice(0, -1) : stem + 'l';
    }
    return stem;
  }

  function poolOf(ch) { return isIn(ch, VOWELS) ? VOWELS : CONSONANTS; }

  // coin_words.variants と同じ順で候補を visit に渡す。visit が true を返したら止める
  function eachVariant(stem, visit) {
    var seen = new Set([stem]);
    if (visit(stem)) return true;
    var p, a, cand;
    for (p = stem.length - 1; p >= 0; p--) {
      var pool = poolOf(stem[p]);
      for (a = 0; a < pool.length; a++) {
        if (pool[a] === stem[p]) continue;
        cand = stem.slice(0, p) + pool[a] + stem.slice(p + 1);
        if (!seen.has(cand)) { seen.add(cand); if (visit(cand)) return true; }
      }
    }
    for (var p1 = stem.length - 1; p1 >= 0; p1--) {
      for (var p2 = p1 - 1; p2 >= 0; p2--) {
        var pool1 = poolOf(stem[p1]);
        var pool2 = poolOf(stem[p2]);
        for (var i1 = 0; i1 < pool1.length; i1++) {
          for (var i2 = 0; i2 < pool2.length; i2++) {
            if (pool1[i1] === stem[p1] || pool2[i2] === stem[p2]) continue;
            var arr = stem.split('');
            arr[p1] = pool1[i1]; arr[p2] = pool2[i2];
            cand = arr.join('');
            if (!seen.has(cand)) { seen.add(cand); if (visit(cand)) return true; }
          }
        }
      }
    }
    return false;
  }

  // coin_words.deeper_variants と同じ順（3か所を変える）
  function eachDeeperVariant(stem, visit) {
    var seen = new Set([stem]);
    var n = stem.length;
    for (var p1 = n - 1; p1 >= 0; p1--) {
      for (var p2 = p1 - 1; p2 >= 0; p2--) {
        for (var p3 = p2 - 1; p3 >= 0; p3--) {
          var q1 = poolOf(stem[p1]), q2 = poolOf(stem[p2]), q3 = poolOf(stem[p3]);
          for (var a1 = 0; a1 < q1.length; a1++) {
            for (var a2 = 0; a2 < q2.length; a2++) {
              for (var a3 = 0; a3 < q3.length; a3++) {
                if (q1[a1] === stem[p1] || q2[a2] === stem[p2] || q3[a3] === stem[p3]) continue;
                var arr = stem.split('');
                arr[p1] = q1[a1]; arr[p2] = q2[a2]; arr[p3] = q3[a3];
                var cand = arr.join('');
                if (!seen.has(cand)) { seen.add(cand); if (visit(cand)) return true; }
              }
            }
          }
        }
      }
    }
    return false;
  }

  var DOUBLE_VOWEL = /([aeiou])\1/;
  var CHECK_POS = { noun: 1, verb: 1, adj: 1, adv: 1, prep: 1 };

  function acceptable(word, pos, state) {
    if (state.taken.has(word) || DOUBLE_VOWEL.test(word)) return false;
    if (checkWord(word, CHECK_POS[pos] ? pos : 'pronoun').length) return false;
    if (pos === 'verb' && state.taken.has(word + 'na')) return false;
    if (word.slice(-2) === 'na' && state.verbs.has(word.slice(0, -2))) return false;
    return true;
  }

  function key(en, pos) { return en + '\u0000' + pos; }

  // -ly 副詞の元の形容詞の語（辞書にある形だけ）。なければ null
  function adjBaseOfLy(lemma, e2w) {
    if (!(lemma.slice(-2) === 'ly' && lemma.length > 4)) return null;
    var stem = lemma.slice(0, -2);
    var cands = [stem];
    if (stem.slice(-1) === 'i') cands.push(stem.slice(0, -1) + 'y');
    cands.push(stem + 'le');
    if (lemma.slice(-4) === 'ally') cands.push(lemma.slice(0, -4));
    for (var i = 0; i < cands.length; i++) {
      if (e2w.has(key(cands[i], 'adj'))) return e2w.get(key(cands[i], 'adj'));
    }
    return null;
  }

  function coin(english, pos, state, baseWord, basePos) {
    var ending = ENDING[pos];
    var word;
    if (baseWord) {
      var baseEnding = Object.prototype.hasOwnProperty.call(ENDING, basePos) ? ENDING[basePos] : baseWord.slice(-1);
      if (baseWord.slice(-baseEnding.length) === baseEnding) {
        word = baseWord.slice(0, baseWord.length - baseEnding.length) + ending;
        if (!DOUBLE_VOWEL.test(word) && acceptable(word, pos, state) && nearestDistance(word, state.taken, baseWord) >= 2) return word;
      }
    }
    var stem = buildStem(english, pos);
    var best = null;
    var found = null;
    eachVariant(stem, function (cand) {
      var w = cand + ending;
      if (!acceptable(w, pos, state)) return false;
      var dist = nearestDistance(w, state.taken);
      if (dist >= 2) { found = w; return true; }
      if (best === null || dist > best[0]) best = [dist, w];
      return false;
    });
    if (found) return found;
    eachDeeperVariant(stem, function (cand) {
      var w = cand + ending;
      if (acceptable(w, pos, state) && nearestDistance(w, state.taken) >= 2) { found = w; return true; }
      return false;
    });
    if (found) return found;
    return best ? best[1] : null;
  }

  // ---------------------------------------------------------------- tools/pending_words.py
  var POS_NAMES = ['noun', 'verb', 'adj', 'adv'];
  var CONTENT_POS = { noun: 1, verb: 1, adj: 1, adv: 1 };
  var STOPWORDS = new Set(('a an the and or but if of to in on at for with from by as is are was were be been am do does did have has had ' +
    'i me my we our you your he she it its they them their this that these those there here not no so than then up down out off over ' +
    'into onto about after before ' +
    'zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen ' +
    'which whose whom whether twenty thirty forty fifty sixty seventy eighty ninety hundred thousand million first second third fourth fifth sixth seventh eighth ninth tenth').split(' '));
  var ADJ_SUFFIXES = ['ful', 'ous', 'less'];

  function endsWithAny(word, list) { return list.some(function (x) { return word.slice(-x.length) === x; }); }

  function defaultPos(word) {
    if (word.slice(-2) === 'ly' && word.length > 4) return 'adv';
    if (endsWithAny(word, ADJ_SUFFIXES) && word.length > 5) return 'adj';
    return 'noun';
  }

  function baseForms(word) {
    var out = [];
    if (word.slice(-3) === 'ies' && word.length > 4) out.push(word.slice(0, -3) + 'y');
    if (word.slice(-2) === 'es' && word.length > 4) out.push(word.slice(0, -2));
    if (word.slice(-1) === 's' && word.slice(-2) !== 'ss' && word.length > 3) out.push(word.slice(0, -1));
    ['ing', 'ed'].forEach(function (end) {
      if (word.slice(-end.length) === end && word.length > end.length + 2) {
        var stem = word.slice(0, -end.length);
        out.push(stem, stem + 'e');
        if (stem.length > 2 && stem[stem.length - 1] === stem[stem.length - 2] && !isIn(stem[stem.length - 1], 'aeiou')) out.push(stem.slice(0, -1));
      }
    });
    if (word.slice(-2) === 'ed' && word.length > 4) out.push(word.slice(0, -1));
    return out;
  }

  function pluralBase(word) {
    if (word.slice(-3) === 'ies' && word.length > 4) return word.slice(0, -3) + 'y';
    if (/(ches|shes|sses|xes|zes)$/.test(word)) return word.slice(0, -2);
    if (word.slice(-1) === 's' && !endsWithAny(word, ['ss', 'us', 'is']) && word.length > 3) return word.slice(0, -1);
    return null;
  }

  /*
   * lexicon: lexicon.js の LOGI_LEXICON（active な語）。lexicon.retired に廃止した語の形があれば、
   * その形も「使用済み」として避ける（coin_words.py は final.csv の全行を避けるため）。
   */
  function createPendingCoiner(lexicon) {
    var all = lexicon.concat(lexicon.retired || []);
    var state = { taken: new Set(), verbs: new Set() };
    var posOf = {};
    var meanings = {};
    all.forEach(function (e) {
      state.taken.add(e.w);
      if (e.pos === 'verb') state.verbs.add(e.w);
      posOf[e.w] = e.pos;
      meanings[e.w] = e.jaNote;
    });
    // 保存した仮の語（lexicon.pending）: 形を避け、同じ英語・品詞には、その形を返す
    var saved = new Map();
    (lexicon.pending || []).forEach(function (e) {
      state.taken.add(e.w);
      if (e.pos === 'verb') state.verbs.add(e.w);
      saved.set(key(e.en, e.pos), e.w);
    });
    // (英語, 品詞) → 語。同じ組は辞書（final.csv）の順で最初の語。pending_words.load_state と同じ
    var e2w = new Map();
    var index = new Map();   // 英語 → [[品詞, 語]]（機能語の品詞も含む）
    lexicon.forEach(function (e) {
      (e.en || []).forEach(function (g) {
        var k = key(g.trim().toLowerCase(), e.pos);
        if (!e2w.has(k)) e2w.set(k, e.w);
      });
    });
    e2w.forEach(function (w, k) {
      var parts = k.split('\u0000');
      if (!parts[1]) return;
      if (!index.has(parts[0])) index.set(parts[0], []);
      index.get(parts[0]).push([parts[1], w]);
    });
    function lookup(en, pos) { return e2w.has(key(en, pos)) ? e2w.get(key(en, pos)) : null; }

    // pending_words.propose の1語ぶん（同形の注意は proposeAll で付ける）
    function proposeOne(word, pos, count, example, estimated) {
      var row = { word: word, pos: pos, form: '-', status: '', note: '', count: count, example: example, lemma: word, coined: false };
      var found = lookup(word, pos);
      if (found) { row.form = found; row.status = '既存'; return row; }
      var known = index.get(word) || [];
      if (known.length && known.every(function (x) { return !CONTENT_POS[x[0]]; })) {
        row.form = known[0][1];
        row.status = '既存（機能語: ' + known.map(function (x) { return x[0] + '=' + x[1]; }).join('、') + '。機能語は M1ko が決めてから Claude が入れる）';
        return row;
      }
      if (estimated && pos === 'adv' && !adjBaseOfLy(word, e2w)) pos = row.pos = 'noun';
      var verbFirst = /(ing|ed)$/.test(word);
      var poses = (verbFirst ? ['verb'] : []).concat([pos]);
      var hit = null;
      var bases = baseForms(word);
      for (var bi = 0; bi < bases.length && !hit; bi++) {
        for (var qi = 0; qi < poses.length; qi++) {
          if (lookup(bases[bi], poses[qi])) { hit = [bases[bi], poses[qi]]; break; }
        }
      }
      if (hit) {
        var vform = lookup(hit[0], hit[1]);
        if (hit[1] === 'verb' && word.slice(-3) === 'ing') { row.form = vform + 'na'; row.status = '既存（' + hit[0] + ' の動名詞 = 動詞 + na）'; }
        else { row.form = vform; row.status = '既存（' + hit[0] + ' の語形変化）'; }
        return row;
      }
      if (estimated && known.length) {
        row.form = known[0][1];
        row.status = '既存（品詞は要確認: ' + known.map(function (x) { return x[0] + '=' + x[1]; }).join('、') + '）';
        return row;
      }
      if (STOPWORDS.has(word)) { row.status = '対象外（機能語・数詞。M1ko が決めてから Claude が入れる。WORKFLOW §2）'; return row; }
      var lemma = word;
      var pb = pluralBase(word);
      if (pb && pos === 'noun') {
        lemma = pb;
        row.note = '複数形。原形 ' + pb + ' で造語';
        var f2 = lookup(pb, pos);
        if (f2) { row.form = f2; row.status = '既存（' + pb + ' の複数形）'; row.note = ''; return row; }
      } else if (/(ing|ed)$/.test(word)) {
        row.note = '語形変化かもしれない（原形を確かめる）';
      }
      row.lemma = lemma;
      // 保存した仮の語は、その形を返す（再計算しない）。品詞を推定したときは、保存した品詞を使う
      var spos = [pos].concat(estimated ? POS_NAMES : []).filter(function (q) { return saved.has(key(lemma, q)); })[0];
      if (spos) { row.pos = spos; row.form = saved.get(key(lemma, spos)); row.status = 'OK'; row.note = '保存済みの仮の語'; row.coined = true; return row; }
      var baseWord = null;
      if (pos === 'adv') {
        baseWord = adjBaseOfLy(lemma, e2w);
        if (baseWord && baseWord.slice(-1) === 'e') {
          var derived = baseWord.slice(0, -1) + 'i';
          if (state.taken.has(derived)) {
            var same = derived + '（' + (posOf[derived] || '?') + ': ' + (meanings[derived] !== undefined ? meanings[derived] : '意味は未取得') + '）';
            row.form = '-';
            row.status = '派生の形 ' + derived + ' が、辞書の語 ' + same + ' と同形。意味が同じか確かめる。違うときは、派生せず、別の形の副詞を新語として足す（docs/grammar.md §3）';
          } else {
            row.form = derived;
            row.status = '派生の副詞（辞書に登録しない。' + baseWord + ' の -e → -i）';
          }
          return row;
        }
      }
      if (baseWord === null) {
        var others = ['adj', 'noun', 'verb', 'adv'];
        for (var oi = 0; oi < others.length; oi++) {
          var other = others[oi];
          if (other !== pos && lookup(lemma, other)) {
            baseWord = lookup(lemma, other);
            row.note = (row.note ? row.note + '；' : '') + '同じ英語の別品詞の既存語 ' + baseWord + '（' + other + '）の語幹を共有';
            break;
          }
        }
      }
      var form = coin(lemma, pos, state, baseWord, posOf[baseWord]);
      if (!form) { row.status = '造語できない'; return row; }
      var problems = checkWord(form, pos);
      row.form = form;
      row.status = problems.length ? '要確認: ' + problems.join('、') : 'OK';
      row.coined = true;
      return row;
    }

    var cache = new Map();
    function cachedOne(word, pos, estimated) {
      var k = word + '\u0000' + pos + '\u0000' + (estimated ? 1 : 0);
      if (!cache.has(k)) cache.set(k, proposeOne(word, pos, 0, '', estimated));
      var r = cache.get(k);
      var copy = {};
      for (var p in r) copy[p] = r[p];
      return copy;
    }

    /*
     * items: [[語, 品詞, 回数, 例文, 品詞は推定か]]。pending_words.propose と同じ行を返す
     * （JavaScript では lemma = 造語に使った英語、coined = 新しく造語したか、を足してある）。
     */
    function proposeAll(items) {
      var out = items.map(function (it) {
        var row = cachedOne(String(it[0]).toLowerCase(), it[1], !!it[4]);
        row.count = it[2] || 0;
        row.example = it[3] || '';
        return row;
      });
      var seen = {};
      out.forEach(function (row) {
        if (row.status === 'OK' || row.status.indexOf('要確認') === 0) (seen[row.form] = seen[row.form] || []).push(row.word);
      });
      out.forEach(function (row) {
        var same = (seen[row.form] || []).filter(function (w) { return w !== row.word; });
        if (same.length && !/^(既存|派生)/.test(row.status)) row.status += '（同形: ' + same.join('、') + '）';
      });
      return out;
    }

    // 1語。pos を省くと、pending_words.py と同じく推定する（-ly → adv、-ful/-ous/-less → adj、ほかは noun）
    function propose(word, pos) {
      word = String(word).trim().toLowerCase();
      var estimated = !pos;
      if (pos && POS_NAMES.indexOf(pos) < 0) throw new Error('品詞は ' + POS_NAMES.join(', ') + ' のどれかにしてください: ' + pos);
      return proposeAll([[word, pos || defaultPos(word), 0, '', estimated]])[0];
    }

    return {
      propose: propose,
      proposeAll: proposeAll,
      coin: function (english, pos) { return coin(english, pos, state, null, null); },
      defaultPos: defaultPos
    };
  }

  return {
    createPendingCoiner: createPendingCoiner,
    sound: sound,
    syllables: syllables,
    buildStem: buildStem,
    checkWord: checkWord,
    defaultPos: defaultPos
  };
});
