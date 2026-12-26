// 辞書の語と、よく使う文型を機械で掛け合わせて訳し、語や印（pasu・no・ka など）が落ちた文を数える。
// 使い方: node tools/grid_check.js [words-en|words-ja|verbs-en|verbs-ja|patterns-en|patterns-ja|adj-en|adj-ja] [表示する件数]
//   引数なしなら8つ全部を数だけ出す。型ごとに、落ちた文の例を件数ぶん出せる。
// 数えているのは「あるはずの語が訳に出ない文」「注意の出た文」で、意味の正しさではない。
// 活用を機械で作るので、存在しない形（太る → 太た など）も少し混ざる。
'use strict';
const fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..', 'web');
const tr = require(path.join(ROOT, 'translator.js')).createTranslator(require(path.join(ROOT, 'lexicon.js')));
const ents = fs.readFileSync(path.join(ROOT, 'lexicon.js'), 'utf8').split('\n').filter(l => l.startsWith('{"w"')).map(l => JSON.parse(l.replace(/,\s*$/, '')));
const words = s => (s || '').split(/[ .,!?]+/);
const has = (t, need) => need.split(' ').every(k => !k || k.split('|').some(z => t.includes(z)));
const BAD = /辞書にない|入れられ|未対応|解析|見つから/;
function run(name, list, show) {   // list: [型, 文, 必要な語, 語の Logi]
  const miss = {}; let n = 0, b = 0;
  list.forEach(([k, s, need, w]) => {
    const r = tr.translate(s), t = words(r.logi); n++;
    if (w.split(' ').every(p => t.includes(p) || t.includes(p + 'na')) && has(t, need) && !(name.indexOf('words') < 0 && r.notes.some(z => BAD.test(z)))) return;
    b++; (miss[k] = miss[k] || []).push(s + ' → ' + (r.logi || '').trim() + (r.notes.length ? '  ※' + r.notes.join(' / ') : ''));
  });
  console.log(name + ': ' + n + '文のうち ' + b + '文で語が落ちた');
  if (show) Object.keys(miss).forEach(k => { console.log('  [' + k + '] ' + miss[k].length); miss[k].slice(0, show).forEach(x => console.log('    ' + x)); });
}

const v3 = v => /(s|x|z|ch|sh|o)$/.test(v) ? v + 'es' : /[^aeiou]y$/.test(v) ? v.slice(0, -1) + 'ies' : v + 's';
const F={
 en:{noun:e=>[`The ${e} is good.`,`I saw the ${e}.`,`My ${e} fell.`],verb:e=>[`He will ${e} it.`,`My sister ${v3(e)} the box.`,`I ${e} every day.`],adj:e=>[`It is ${e}.`,`I have a ${e} box.`],adv:e=>[`He spoke ${e}.`]},
 ja:{noun:e=>[`${e}が好きだ。`,`${e}を見た。`,`その${e}は良い。`],verb:e=>[`彼は${e}。`,`私はそれを${e}つもりだ。`],adj:e=>[`それは${e}。`],adv:e=>[`彼は${e}話した。`]}};
function wordList(lang) {
  const l = [];
  ents.forEach(x => { const f = F[lang][x.pos]; if (f) (x[lang] || []).forEach(w => { if (lang === 'en' && / /.test(w) && x.pos !== 'noun') return; f(w).forEach(s => l.push([x.pos, s, '', x.w])); }); });
  return l;
}
// 日本語の動詞の活用
const G={'う':['わ','い','っ','え','お','て','た'],'く':['か','き','い','け','こ','て','た'],'ぐ':['が','ぎ','い','げ','ご','で','だ'],'す':['さ','し','し','せ','そ','て','た'],'つ':['た','ち','っ','て','と','て','た'],'ぬ':['な','に','ん','ね','の','で','だ'],'ぶ':['ば','び','ん','べ','ぼ','で','だ'],'む':['ま','み','ん','め','も','で','だ'],'る':['ら','り','っ','れ','ろ','て','た']};
function conj(v){const c=[];
 if(/する$/.test(v)){const s=v.slice(0,-2);return[{a:s+'し',i:s+'し',te:s+'して',ta:s+'した',ba:s+'すれば',d:v,vo:s+'しよう',imp:s+'しろ'}]}
 if(/来る$/.test(v))return[];
 const l=v.slice(-1),s=v.slice(0,-1);
 if(l==='る'&&/[いきしちにびみりぎじえけせてねべめれげぜで一-鿿]$/.test(s))c.push({a:s,i:s,te:s+'て',ta:s+'た',ba:s+'れば',d:v,vo:s+'よう'});
 if(G[l]){const g=G[l];if(!/行く$/.test(v))c.push({a:s+g[0],i:s+g[1],te:s+g[2]+g[5],ta:s+g[2]+g[6],ba:s+g[3]+'ば',d:v,vo:s+g[4]+'う'})
  if(l==='す'){const x=c[c.length-1];x.te=s+'して';x.ta=s+'した'}}
 return c}
const VJ = [['彼は@ta。','pasu'],['彼は@aない。','no'],['彼は@aなかった。','pasu no'],['彼は@iたい。','wonuto'],['彼は@teいる。',''],['彼は@taことがある。','pinu'],['@teください。','pilisu'],['@iましょう。','misu'],['彼は@aなければならない。','masi'],['彼は@iながら歌う。','wailu'],['彼が@baうれしい。','ipu'],['彼は@i始めた。','sutato'],['彼は@dことができる。','kani'],['彼は@teから寝た。','aputi'],['彼は@d前に寝た。','pipolu'],['@d人を見た。','ta'],['@ta方がいい。','sati'],['彼は@iすぎた。','tui'],['@aないでください。','no'],['彼は@dだろう。',''],['彼は@teしまった。','pinu'],['彼は@iました。','pasu'],['彼は@iません。','no'],['彼は@dかもしれない。','mei'],['彼が@d時、私は寝る。','wenute'],['彼は@dと言った。','juo'],['彼は@dために来た。','pote'],['彼は@ta後で寝た。','aputi'],['彼は@teも寝ない。','']];
function verbsJa() {
  const l = [];
  ents.forEach(x => {
    const w = x.pos === 'verb' && x.ja && x.ja[0];
    if (!w || !/[うくぐすつぬぶむる]$/.test(w)) return;
    const cs = conj(w); if (!cs.length) return;
    VJ.forEach(([p, mk]) => {   // 五段・一段のどちらかで通ればよい
      const ss = cs.map(c => p.replace(/@(ta|te|ba|vo|a|i|d)/, (m, k) => c[k]));
      const ok = ss.find(s => { const r = tr.translate(s), t = words(r.logi); return (t.includes(x.w) || t.includes(x.w + 'na')) && has(t, mk) && !r.notes.some(z => BAD.test(z)); });
      l.push([p, ok || ss[0], mk, x.w]);
    });
  });
  return l;
}
// 英語の動詞の活用
const s3=v=>/(s|x|z|ch|sh|o)$/.test(v)?v+'es':/[^aeiou]y$/.test(v)?v.slice(0,-1)+'ies':v+'s';
const dbl=v=>/^[^aeiou]*[aeiou][^aeiouwxy]$/.test(v)?v+v.slice(-1):v;
const ing=v=>/ie$/.test(v)?v.slice(0,-2)+'ying':/[^eoy]e$/.test(v)?v.slice(0,-1)+'ing':dbl(v)+'ing';
const ed=v=>/e$/.test(v)?v+'d':/[^aeiou]y$/.test(v)?v.slice(0,-1)+'ied':dbl(v)+'ed';
const irr=new Set('be have do go get make take come see know give find think tell become leave feel bring begin keep hold write stand hear let mean set meet run pay sit speak lie lead read grow lose fall send build understand draw break spend cut rise drive buy wear choose throw eat drink sing swim sleep win teach catch fight hide hit hurt lay ride ring sell shake shine shoot shut sink steal stick strike swear sweep tear wake weave weep wind bite blow bend bind bleed breed burst cling creep deal dig feed flee fling fly forbid forget forgive freeze grind hang kneel lend light put quit seek slide spin split spread spring sting swing withdraw overcome overtake undergo beat bear bet cost say show dream burn learn spill spit undo rewrite retell outdo misunderstand mistake arise awake cast broadcast forecast upset overhear oversleep foresee slay sew sow saw mow swell tread wet thrust upload shed'.split(' '));
const VE = [['He @s it.',''],['My father @s the box.',''],['She @d the box.','pasu',1],['He did not @ it.','no'],['Does he @ it?','ka'],['Did you @ it?','pasu ka'],['He is @g the box.','konu'],['I want to @ it.','wonuto'],['Do not @ it!','no'],['You must @ it.','masi'],['I have @d it.','pinu',1],['The man who @d it is here.','ta pasu',1],['He started @g.','sutato'],['Let us @ it.','misu'],['If you @ it, I will go.','ipu'],['Why do you @ it?','waia'],['The box was @d by him.','pasu',1],['He came to @ it.','pote'],['She likes @g.',''],['I am going to @ it.','putu'],['He @d it because he was tired.','pasu pikosu',1],['He might @ it.','mei'],['Who @d the box?','kua pasu',1],['Please @ it.','pilisu']];
function verbsEn() {
  const l = [];
  ents.forEach(x => {
    const v = x.pos === 'verb' && (x.en || []).filter(e => /^[a-z]+$/.test(e))[0];
    if (!v || v === 'be') return;
    VE.forEach(([p, mk, past]) => { if (!(past && irr.has(v))) l.push([p, p.replace(/@(s|d|g)?/, (m, k) => k === 's' ? s3(v) : k === 'd' ? ed(v) : k === 'g' ? ing(v) : v), mk, x.w]); });
  });
  return l;
}
// 英語の文型
const PE = (() => {
  const V={see:['see','saw','seen','seeing','the movie','sio'],eat:['eat','ate','eaten','eating','an apple','ito'],go:['go','went','gone','going','to school','iko'],buy:['buy','bought','bought','buying','a car','puo'],play:['play','played','played','playing','tennis','puleo'],work:['work','worked','worked','working','in Tokyo','woko'],help:['help','helped','helped','helping','me','elupo'],read:['read','read','read','reading','books','loto'],sleep:['sleep','slept','slept','sleeping','here','neo'],write:['write','wrote','written','writing','a letter','kako']};
const S=[['you',0],['he',1],['Tom',1],['your brother',1],['they',0],['the students',0],['I',0],['his mother',1]];
  const l = [], ck = (k, s, e) => l.push([k, s, e.slice(0).filter(x => x !== W0).join(' '), W1]); let W0 = '', W1 = '';
  const c=s=>s[0].toUpperCase()+s.slice(1);
for(const v in V){const [b0,pa,pp,ing,o,w]=V[v];const W=w+'|'+w+'na'; W0=W; W1=w;
 for(const [s,sg] of S){const d=s==='I'||!sg?'do':'does',be=s==='I'?'am':sg?'is':'are',bp=s==='I'||sg?'was':'were',h=sg?'has':'have',S1=c(s);
  for(const wh of ['When','Why','How','Where','How often']){ck(wh+' do',`${wh} ${d} ${s} ${b0} ${o}?`,['ka',W]);ck(wh+' did',`${wh} did ${s} ${b0} ${o}?`,['ka','pasu',W]);ck(wh+' will',`${wh} will ${s} ${b0} ${o}?`,['ka','putu',W]);ck(wh+' ing',`${wh} ${be} ${s} ${ing} ${o}?`,['ka','konu',W]);ck(wh+' can',`${wh} can ${s} ${b0} ${o}?`,['ka','kani',W]);}
  if(!['go','work','sleep'].includes(v))for(const wh of ['What','Who','Which book','How many books','Whose book','What kind of book']){if(wh==='Who'&&!['see','help'].includes(v))continue;ck(wh+' do',`${wh} ${d} ${s} ${b0}?`,['ka',W]);ck(wh+' did',`${wh} did ${s} ${b0}?`,['ka','pasu',W]);ck(wh+' ing',`${wh} ${be} ${s} ${ing}?`,['ka','konu',W]);ck(wh+' will',`${wh} will ${s} ${b0}?`,['ka','putu',W]);ck(wh+' have',`${wh} ${h} ${s} ${pp}?`,['ka','pinu',W]);}
  ck('YN do',`${c(d)} ${s} ${b0} ${o}?`,['ka',W]);ck('YN did',`Did ${s} ${b0} ${o}?`,['ka','pasu',W]);ck('YN ing',`${c(be)} ${s} ${ing} ${o}?`,['ka','konu',W]);ck('YN have',`${c(h)} ${s} ever ${pp} ${o}?`,['ka','pinu',W]);ck('neg',`${S1} ${d} not ${b0} ${o}.`,['no',W]);ck("n't",`${S1} ${d}n't ${b0} ${o}.`,['no',W]);ck('was ing',`${S1} ${bp} ${ing} ${o} when I came.`,['pasu','konu',W,'wenute']);ck('have been',`${S1} ${h} been ${ing} ${o}.`,[W]);
  ck('to',`${S1} ${s==='I'||!sg?'want':'wants'} to ${b0} ${o}.`,['wonuto',W]);ck('used',`${S1} used to ${b0} ${o}.`,['pasu',W]);ck('because',`${S1} ${pa} ${o} because I asked.`,['pasu','pikosu',W]);ck('if',`If ${s} ${sg?b0+(b0==='go'?'es':'s'):b0} ${o}, I will be happy.`,['ipu',W]);ck('after',`${S1} ${pa} ${o} after lunch.`,['pasu',W]);ck('should',`${S1} should not ${b0} ${o}.`,['sati','no',W]);ck('tooenough',`${S1} ${be} too tired to ${b0} ${o}.`,['tui',W]);ck('tag',`${S1} ${pa} ${o}, didn't ${s==='I'?'I':s==='you'?'you':s==='he'||s==='Tom'||s==='your brother'?'he':s==='his mother'?'she':'they'}?`,['ka','pasu',W]);ck('think',`I think ${s} ${pa} ${o}.`,['omo','pasu',W]);ck('rel',`The man who ${pa} ${o} is my father.`,['ta','pasu',W]);ck('ask',`I asked ${s==='he'?'him':s==='they'?'them':s==='I'?'her':s} to ${b0} ${o}.`,[W]);ck('see ing',`I saw ${s==='he'?'him':s==='they'?'them':s==='I'?'her':s} ${ing} ${o}.`,['sio',W]);ck('not yet',`${S1} ${h} not ${pp} ${o} yet.`,['jeti','no',W]);ck('before',`Before ${s} ${pa} ${o}, I left.`,['pipolu',W]);ck('either',`${S1} ${be} not ${ing} ${o} now.`,['no','konu',W]);ck('wish',`I hope ${s} will ${b0} ${o}.`,[W])}}
  return l;
})();
// 日本語の文型
const PJ = (() => {
  const V=[['見る','見た','見て','見','見','映画を','sio'],['食べる','食べた','食べて','食べ','食べ','りんごを','ito'],['行く','行った','行って','行か','行き','学校へ','iko'],['買う','買った','買って','買わ','買い','車を','puo'],['飲む','飲んだ','飲んで','飲ま','飲み','水を','liko'],['読む','読んだ','読んで','読ま','読み','本を','loto'],['働く','働いた','働いて','働か','働き','銀行で','woko'],['勉強する','勉強した','勉強して','勉強し','勉強し','英語を','sutuko'],['待つ','待った','待って','待た','待ち','友達を','mato'],['会う','会った','会って','会わ','会い','先生に','mito'],['話す','話した','話して','話さ','話し','母と','toko'],['書く','書いた','書いて','書か','書き','手紙を','kako']];
const S=['私は','彼は','トムは','兄は','彼らは','田中さんは',''];
const P=[['いつ','{d}のですか','ka',1],['どうして','{ta}の？','pasu ka waia',1],['なぜ','{te}いるのですか','ka konu waia',1],['どこで','{ta}んですか','pasu ka wela',1],['誰と','{i}ましたか','pasu ka kua',1],['毎日','{d}','epule'],['昨日','{ta}んだ','pasu jesutea'],['もう','{ta}？','oleti pasu ka'],['まだ','{te}いない','jeti no'],['','{i}たくない','no wonuto'],['','{i}たかった','pasu wonuto'],['','{a}なくてもいい',''],['','{te}はいけない','no'],['','{te}くれた','pasu'],['','{te}もらった','pasu'],['','{te}あげる',''],['','{te}ほしい','wonuto'],['','{d}ところだ',''],['','{ta}ばかりだ',''],['','{i}そうだ','simo'],['','{d}ようだ','simo'],['','{d}らしい','simo'],['','{ta}らしい','simo pasu'],['','{d}はずだ',''],['','{d}はずがない','no'],['','{d}べきだ','sati'],['','{a}ないように言った','no juo'],['','{d}ように言った','juo'],['','{d}つもりだった','pasu pulao'],['','{ta}り、寝たりした','neo pasu'],['','{te}みたい','wonuto'],['','{te}みた','pasu'],['','{i}ながら笑った','lapo'],['','{a}ずに寝た','neo pasu'],['','{d}のが好きだ','laiko|suke'],['','{d}ことにした','pasu'],['','{d}ことになった','pasu'],['','{d}しかない',''],['','{d}なら私も行く','ipu iko'],['','{ta}ら教えて',''],['','{te}から寝る','aputi neo'],['','{d}前に電話した','pipolu pono'],['','{ta}あとで寝た','aputi neo'],['','{d}間、待っていた','mato'],['','{ta}のに、疲れていない','oluto tilete|tilete'],['','{d}し、寝る','neo'],['','{d}けど、寝る','patu neo'],['','{ta}から眠い','pikosu'],['','{d}と思う','omo'],['','{ta}と言った','juo pasu'],['','{d}かどうか知らない','no mo'],['','{te}いるところだ','konu'],['','{i}すぎた','tui pasu'],['','{i}方を教えて',''],['','{i}やすい','ise'],['','{i}にくい','tipike'],['','{te}しまった','pinu'],['','{te}おいた','pasu'],['','{d}な','no'],['','{i}なさい',''],['','{i}ましょうか','ka'],['','{a}ないと困る','no'],['','{te}ばかりいる',''],['','{ta}ことがない','no pinu'],['','{ta}ことがある','pinu'],['','{ta}ほうがいい','sati'],['','{a}ないほうがいい','sati no']];
  const l = [];
  for (const [d, ta, te, a, i, o, w] of V) for (const s of S) for (const [pre, p, ex] of P) {
    let x = p.replace('{d}', d).replace('{ta}', ta).replace('{te}', te).replace('{a}', a).replace('{i}', i);
    x = x.replace('勉強しず', '勉強せず');
    l.push([pre + p, s + pre + o + x + (/？$/.test(x) ? '' : '。'), ex, w]);
  }
  return l;
})();
// 形容詞の全部 × よく使う文型
const AI=[['この部屋は{s}い。','pio'],['この部屋は{s}くない。','no pio'],['この部屋は{s}かった。','pasu'],['この部屋は{s}くなかった。','pasu no'],['この部屋は{s}すぎる。','tui'],['この部屋は{s}くなった。','pekomo pasu'],['この部屋はとても{s}い。','peli'],['この部屋はあまり{s}くない。','no'],['この部屋はあの部屋より{s}い。','moli tanute'],['これが一番{s}い部屋だ。','mosi'],['{s}い部屋を見た。','pasu sio'],['この部屋は{s}いですか。','ka'],['この部屋は{s}そうだ。','simo'],['この部屋は{s}いと思う。','omo'],['部屋が{s}ければ買う。','ipu'],['この部屋は{s}いけど好きだ。','patu'],['この部屋は{s}くて、きれいだ。','e'],['この部屋は{s}いから好きだ。','pikosu'],['もっと{s}い部屋が欲しい。','moli wonuto'],['{s}いのは誰ですか。','kua'],['この部屋は{s}いかもしれない。','mei'],['この部屋を{s}くしてください。','koso|pilisu'],['この部屋はあの部屋ほど{s}くない。','no']];
const AN=[['この部屋は{s}だ。','pio'],['この部屋は{s}ではない。','no pio'],['この部屋は{s}だった。','pasu'],['この部屋は{s}じゃなかった。','pasu no'],['この部屋は{s}すぎる。','tui'],['この部屋は{s}になった。','pekomo pasu'],['この部屋はとても{s}だ。','peli'],['この部屋はあの部屋より{s}だ。','moli tanute'],['これが一番{s}な部屋だ。','mosi'],['{s}な部屋を見た。','pasu sio'],['この部屋は{s}ですか。','ka'],['この部屋は{s}そうだ。','simo'],['この部屋は{s}だと思う。','omo'],['部屋が{s}なら買う。','ipu'],['この部屋は{s}だけど好きだ。','patu'],['この部屋は{s}で、大きい。','e'],['この部屋は{s}だから好きだ。','pikosu'],['もっと{s}な部屋が欲しい。','moli wonuto'],['この部屋は{s}かもしれない。','mei'],['この部屋を{s}にしてください。','koso|pilisu']];
const AE=[['The room is @.','pio'],['The room is not @.','no'],['The room was @.','pasu'],['The room is too @.','tui'],['The room became @.','pekomo pasu'],['The room is very @.','peli'],['The room is @ and big.','e lase'],['I saw a @ room.','pasu sio'],['Is the room @?','ka'],['The room looks @.','simo'],['I think the room is @.','omo'],['If the room is @, I will buy it.','ipu putu'],['How @ is the room?','aua ka'],['It is @ to go there.',''],['This room is more @ than that one.','moli tanute'],['This is the most @ room.','mosi'],['The room is not as @ as mine.','no'],['He made the room @.','koso|meko'],['I like @ rooms.','laiko'],['The room that is @ is mine.','ta'],['The room was so @ that I left.','sonu'],['The room may be @.','mei'],['What a @ room!',''],['The room is @, but I like it.','patu'],['The room is getting @.','pekomo']];
function adjList(lang) {
  const l = [];
  ents.forEach(x => {
    if (x.pos !== 'adj') return;
    const j = (x.ja || [])[0] || '', e = (x.en || [])[0];
    if (lang === 'ja' && /い$/.test(j) && !/(きれい|嫌い)$/.test(j)) AI.forEach(p => l.push([p[0], p[0].replace('{s}い', j).replace('{s}', j.slice(0, -1)), p[1], x.w]));
    else if (lang === 'ja' && /な$/.test(j)) AN.forEach(p => l.push([p[0], p[0].replace('{s}', j.slice(0, -1)), p[1], x.w]));
    if (lang === 'en' && e && /^[a-z]+$/.test(e)) AE.forEach(p => l.push([p[0], p[0].replace('a @', /^[aeiou]/.test(e) ? 'an @' : 'a @').replace('@', e), p[1], x.w]));
  });
  return l;
}
const ALL = { 'words-en': () => wordList('en'), 'words-ja': () => wordList('ja'), 'verbs-en': verbsEn, 'verbs-ja': verbsJa, 'patterns-en': () => PE, 'patterns-ja': () => PJ, 'adj-en': () => adjList('en'), 'adj-ja': () => adjList('ja') };
const pick = process.argv[2];
if (pick && !ALL[pick]) { console.error('使い方: node tools/grid_check.js [' + Object.keys(ALL).join('|') + '] [件数]'); process.exit(1); }
(pick ? [pick] : Object.keys(ALL)).forEach(k => run(k, ALL[k](), pick ? parseInt(process.argv[3] || '3', 10) : 0));
