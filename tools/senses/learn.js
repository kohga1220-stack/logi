#!/usr/bin/env node
// 語の選び分けの表を、対訳の文から作る（docs/proposals/076）
//   node tools/senses/learn.js 対訳.json [--write] [--show 語]
// 対訳.json: [[番号, 日本語, 英語], …]。文のデータはこのリポジトリに入れていない（Tatoeba の対訳を使った。CC BY 2.0 FR）。
// もう片方の言語の文にある語で、その文での意味を決め（inventory.js）、前後の語のうち、意味を見分けられるものを数えて選ぶ。
'use strict';
const fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..', '..'), TR = path.join(ROOT, 'web', 'translator.js');
const INV = require('./inventory.js');
const MIN_N = 3, MIN_P = 0.8, MAX_CHANCE = 0.01;

function goldOf(senses, text) {
  const hit = Object.keys(senses).filter((s) => (Array.isArray(senses[s]) ? senses[s][0] : senses[s]).test(text));
  return hit.length === 1 ? hit[0] : null;
}
// 表を空にした翻訳機で文を訳し、対象の語の手がかりを集める
function collect(pairs, only) {
  const src = fs.readFileSync(TR, 'utf8').replace(/var SENSE_JA = .*;/, 'var SENSE_JA = {};').replace(/var SENSE_EN = .*;/, 'var SENSE_EN = {};');
  const M = { exports: {} };
  new Function('module', 'exports', 'require', src)(M, M.exports, require);
  const T = M.exports.createTranslator(require(path.join(ROOT, 'web', 'lexicon.js')));
  const out = [];
  let cur = null;
  T.senseProbe((lang, w, s, f) => { if (cur) cur.push([lang, w, s, f]); });
  const jaS = {}, free = (r) => new RegExp(r.source.replace(/[\^$]/g, ''));
  Object.keys(INV.ja).forEach((w) => { jaS[w] = free(INV.ja[w].s); });
  // 対象の語があり、意味が決まる文だけを訳す
  const need = (lang, ja, en) => (lang === 'ja' ? Object.keys(jaS).some((w) => jaS[w].test(ja) && goldOf(INV.ja[w].senses, en))
    : (en.toLowerCase().match(/[a-z]+/g) || []).some((t) => { const b = lemma(t); return b && goldOf(INV.en[b].senses, ja); }));
  for (const [id, ja, en] of pairs) {
    for (const lang of ['ja', 'en']) {
      if (!need(lang, ja, en)) continue;
      cur = [];
      try { T.translate(lang === 'ja' ? ja : en, lang); } catch (e) { continue; }
      const last = {};
      for (const [l, w, s, f] of cur) {
        if (l === 'ja') { const it = Object.prototype.hasOwnProperty.call(INV.ja, w) && INV.ja[w]; if (it && it.s.test(s)) last['ja ' + w] = f; }
        else { const b = lemma(w); if (b) last['en ' + b] = f; }
      }
      for (const k in last) { const [l, w] = k.split(' '), g = goldOf(INV[l][w].senses, l === 'ja' ? en : ja); if (g) out.push({ k, g, f: Object.keys(last[k]), id }); }
    }
  }
  return out;
}
const IRR = { took: 'take', taken: 'take', has: 'have', had: 'have', ran: 'run', stood: 'stand', found: 'find', grew: 'grow', grown: 'grow', fell: 'fall', met: 'meet', struck: 'strike', drove: 'drive', driven: 'drive', rang: 'ring', lying: 'lie', lay: 'lie' };
function lemma(w) {
  const c = [w, IRR[w], w.replace(/s$/, ''), w.replace(/es$/, ''), w.replace(/ies$/, 'y'), w.replace(/ed$/, ''), w.replace(/d$/, ''), w.replace(/ing$/, ''), w.replace(/ing$/, 'e'), w.replace(/nning$/, 'n'), w.replace(/tting$/, 't')];
  return c.find((x) => x && Object.prototype.hasOwnProperty.call(INV.en, x)) || null;
}
function tail(n, k, q) { let p = 0, c = Math.pow(1 - q, n); for (let i = 0; i <= n; i++) { if (i >= k) p += c; c = c * (n - i) / (i + 1) * q / (1 - q); } return p; }
// 意味と関係なく偶然かたよる手がかりは使わない: 人名、代名詞、be 動詞・助動詞、前置詞、トム など
const NOISE = new RegExp('^(?:b|a|q|o):(?:' + ['i', 'you', 'he', 'she', 'we', 'they', 'it', 'me', 'him', 'them', 'was', 'were', 'are', 'been', 'being', 'be', 'did', 'does', 'do', 'had', 'has', 'have', 'will', 'would', 'can', 'could', 'should', 'must', 'may', 'might',
  'with', 'for', 'from', 'than', 'and', 'but', 'when', 'what', 'who', 'how', 'why', 'where', 'there', 'here', 'not', 'never', 'always', 'just', 'now', 'then', 'about', 'because', 'while', 'who', 'get', 'got', 'let', 'say', 'tell', 'want', 'like', 'know', 'think'].join('|') + ")$|^b:(?:mi|ta|misu|aloi|li|lisu|pio|pasu|utalu|no|ka|iliu|sina|ewa|konu|wonuto)$|:.*'|xnm|^(?:l|r|l2|r2):(?:[^ ]* )?[A-Z]|トム|メアリー|[A-Za-z]+:\\^$");
const KEEP = { there: 1, "there's": 1 };
function usable(f) { return !NOISE.test(f) || /^b:/.test(f) && KEEP[f.slice(2)]; }
// 1つの語の規則を作る。手がかりを、意味を見分ける強さ（対数尤度比）の順に並べる。どれも当たらない文の意味は D
function learn(rows, def, byCount, keep) {
  const cnt = (rs) => { const c = {}; rs.forEach((r) => { c[r.g] = (c[r.g] || 0) + 1; }); return c; };
  const all = cnt(rows), N = rows.length, top = Object.keys(all).sort((a, b) => all[b] - all[a])[0];
  const D = !keep && top && top !== def && N >= 20 && tail(all[top] + (all[def] || 0), all[top], 0.5) < 0.01 ? top : def;
  let left = rows.slice(), rules = [];
  for (;;) {
    const base = cnt(left), F = {};
    left.forEach((r) => r.f.forEach((f) => { if (usable(f)) (F[f] = F[f] || {})[r.g] = (F[f][r.g] || 0) + 1; }));
    let best = null;
    for (const f in F) {
      const n = Object.values(F[f]).reduce((a, b) => a + b, 0);
      if (n < MIN_N) continue;
      for (const s in F[f]) {
        const m = F[f][s], q = Math.min(0.999, base[s] / left.length);
        if ((m + 1) / (n + 2) < (s === D ? 0.7 : MIN_P) || tail(n, m, q) > MAX_CHANCE) continue;
        const score = byCount ? m - 3 * (n - m) : Math.log((m + 0.2) / (n - m + 0.2)) + (/^(?:b|r2|l2):/.test(f) ? 0 : 0.1);
        if (!best || score > best.score) best = { f, s, n, m, score };
      }
    }
    if (!best) break;
    rules.push([best.f, best.s, best.m, best.n]);
    left = left.filter((r) => r.f.indexOf(best.f) < 0);
  }
  // どの手がかりにも当たらなかった文で、いちばん多い意味（はっきり多いときだけ変える）
  const rest = cnt(left), rt = Object.keys(rest).sort((a, b) => rest[b] - rest[a])[0];
  const E = !keep && rt && rt !== D && left.length >= 10 && tail(rest[rt] + (rest[D] || 0), rest[rt], 0.5) < 0.01 ? rt : D;
  while (rules.length && rules[rules.length - 1][1] === E) rules.pop();
  if (E !== def) rules.push(['*', E, rest[E] || 0, left.length]);
  return rules;
}
function apply(rules, f, def) { for (const r of rules) if (r[0] === '*' || f.indexOf(r[0]) >= 0) return r[1]; return def; }
const defOf = (k) => { const [l, w] = k.split(' '); return l === 'ja' ? w : INV.en[w].now; };
module.exports = { collect, learn, apply, defOf, goldOf, INV };

if (require.main === module) {
  const rows = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
  const inst = rows.length && rows[0].k ? rows : collect(rows);   // collect の結果をそのまま渡してもよい
  const by = {};
  inst.forEach((r) => {
    const [l, w] = r.k.split(' '), fr = (INV.first || {})[r.k] || [];
    if (!Object.prototype.hasOwnProperty.call(INV[l], w) || fr.some((x) => r.f.indexOf(x[0]) >= 0)) return;
    const dr = (INV.drop || {})[r.k];
    if (dr) r.f = r.f.filter((x) => dr.indexOf(x) < 0);
    (by[r.k] = by[r.k] || []).push(r); });
  const ja = {}, en = {};
  let B = 0, A = 0, N = 0;
  Object.keys(by).sort().forEach((k) => {
    const rs = by[k], def = defOf(k), keep = (INV.keep || []).indexOf(k) >= 0;
    let b = 0, a = 0, a2 = 0;
    for (let z = 0; z < 5; z++) {   // 5つに分けて、表を作るのに使わなかった文で確かめる
      const tr = rs.filter((_, i) => i % 5 !== z), ru = learn(tr, def, false, keep), r2 = learn(tr, def, true, keep);
      rs.forEach((r, i) => { if (i % 5 !== z) return; b += r.g === def; a += r.g === apply(ru, r.f, def); a2 += r.g === apply(r2, r.f, def); });
    }
    const byCount = a2 > a;
    if (byCount) a = a2;
    // 置きかえる語が1つも無い規則ばかりなら、表に入れない
    N += rs.length; B += b; A += Math.max(a, b);
    let rules = a > b ? learn(rs, def, byCount, keep) : [];
    const hand = ((INV.first || {})[k] || []).some((r) => r[1]);
    if (k.startsWith('en ') && !rules.some((r) => INV.en[k.slice(3)].senses[r[1]][1])) rules = [];
    console.log(k, rs.length, 'いま', b, '表', a, rules.length ? '規則 ' + rules.length : '（使わない）');
    if (!rules.length && !hand) return;
    const [l, w] = k.split(' ');
    const out = rules.map((r) => [r[0], l === 'ja' ? r[1] : (INV.en[w].senses[r[1]][1] || '').replace('*', 'xs')]);
    ((INV.first || {})[k] || []).filter((r, i, a) => a.findIndex((x) => x[0] === r[0]) === i).reverse().forEach((r) => out.unshift([r[0], !r[1] ? '' : l === 'ja' ? r[1] : (INV.en[w].senses[r[1]][1] || '').replace('*', 'xs')]));
    if (l === 'ja') ja[w] = { s: INV.ja[w].s.source, r: out }; else en[w] = out;
    if (process.argv.includes('--show')) console.log('   ' + rules.map((r) => r[0] + '→' + r[1] + ' ' + r[2] + '/' + r[3]).join('  '));
  });
  console.log('合計', N, 'いま', B, '表', A);
  if (process.argv.includes('--write')) {
    const s = fs.readFileSync(TR, 'utf8');
    fs.writeFileSync(TR, s.replace(/var SENSE_JA = .*;/, () => 'var SENSE_JA = ' + JSON.stringify(ja) + ';').replace(/var SENSE_EN = .*;/, () => 'var SENSE_EN = ' + JSON.stringify(en) + ';'));
  }
}
