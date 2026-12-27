// 辞書の語と、よく使う文型を機械で掛け合わせて訳し、語や印（pasu・no・ka など）が落ちた文を数える。
// 使い方: node tools/grid_check.js [words-en|words-ja|verbs-en|verbs-ja|patterns-en|patterns-ja|adj-en|adj-ja|adjunct-en|adjunct-ja|clause-en|clause-ja|rel-en|rel-ja|voice-en|voice-ja|benefit-ja|ask-en|ask-ja|whose-en|whose-ja|wh-en|wh-ja|polite-en|polite-ja|coord-en|coord-ja|question-en|question-ja|time-en|time-ja|short-en|short-ja|imp-en|number-en|number-ja|than-en|than-ja|fact-en|fact-ja|share-en|share-ja|grant-ja|amount-en|amount-ja|daily-en|daily-ja] [表示する件数]
//   引数なしなら72個全部を数だけ出す。型ごとに、落ちた文の例を件数ぶん出せる。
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
  list.forEach(([k, s, need, w, clause]) => {
    const r = tr.translate(s), t = words(r.logi); n++;
    if (clause ? subjectsOk(r.logi, need, w) && !r.notes.some(z => BAD.test(z)) : name.indexOf('adjunct') === 0 && has(t, need) && !r.notes.some(z => BAD.test(z))) return;
    if (clause || name.indexOf('adjunct') === 0) { b++; (miss[k] = miss[k] || []).push(s + ' → ' + (r.logi || '').trim()); return; }
    if (w.split(' ').every(p => !p || t.includes(p) || t.includes(p + 'na')) && has(t, need) && !(name.indexOf('words') < 0 && r.notes.some(z => BAD.test(z)))) return;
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
// 付け足しの語（時・場所・相手など）× 述語の型（docs/proposals/039）
function adjunctJa() {
  const A={ '三年前':'pipolu','去年':'sese','昨日':'jesutea','日曜日に':'sunuta','三時に':'ula','朝':'mola','夏に':'sumela','東京で':'Tokio','この町では':'tona','学校で':'sukula','家で':'usa','友達と':'pulena','一人で':'aloni','十年間':'ila','三日間':'teia','子供のとき':'silupa','毎日':'epule','初めて':'pusi|puse','雨の日に':'lena','部屋の中で':'luma'};
  const P={noun:['先生だ','学生だった','有名人だ'],ana:['静かだ','元気だった','病気だった'],adj:['忙しい','寂しかった','眠かった'],iv:['働く','泣いた','走っている','寝ていた'],tv:['本を読む','パンを食べた','手紙を書いている'],ex:['お金がなかった','時間がある'],chg:['医者になった','元気になった','忙しくなった'],tai:['泳ぎたい','本を読みたかった'],can:['泳げる','英語を話せた'],seem:['忙しそうだ','病気のようだった'],pass:['先生に褒められた','犬に噛まれた'],caus:['弟を泣かせた'],must:['働かなければならない','休んだほうがいい'],exp:['泳いだことがある'],give:['母に花をあげた'],goi:['公園に行った','買い物に行った'],q:['何をしたか'],begin:['勉強し始めた','走り続けた']};
  const l = [];
  for (const a in A) for (const k in P) for (const p of P[k]) for (const f of ['彼は' + a + p + '。', a + '、彼は' + p + '。']) l.push([a + ' × ' + k, f, A[a], 'li|Tomu']);
  return l;
}
function adjunctEn() {
  const A={'three years ago':'pipolu','last year':'ila','yesterday':'jesutea','on Sunday':'sunuta','at three':'ula','in the morning':'mola','in summer':'sumela','in Tokyo':'Tokio','at school':'sukula','at home':'usa','with his friend':'pulena','alone':'aloni','for ten years':'ila','for three days':'teia','when he was a child':'silupa','every day':'epule','for the first time':'pusi|puse|taima','on a rainy day':'teia','in his room':'luma','because of the rain':'lena','again':'aki','too':'olusi','without help':'wipate','before dinner':'tinepa'};
  const P=['is a teacher|noun','was a student|noun','is quiet|adj','was very busy|adj','was sick|adj','works|iv','cried|iv','is running|iv','was sleeping|iv','reads books|tv','ate lunch|tv','is writing a letter|tv','had no money|have','has time|have','became a doctor|chg','got angry|chg','wants to swim|want','wanted to read a book|want','can swim|can','could speak English|can','looked busy|seem','seems tired|seem','was praised by his teacher|pass','was bitten by a dog|pass','made his brother cry|caus','has to work|must','should rest|must','has swum there|perf','gave his mother flowers|give','went to the park|go','went shopping|go','started studying|begin','kept running|begin','thinks it is true|that','said he was tired|that','asked me to come|ask','will come|fut','is going to leave|fut'];
  const l = [];
  for (const a in A) for (const pk of P) { const [p, k] = pk.split('|'); for (const f of ['He ' + p + ' ' + a + '.', a[0].toUpperCase() + a.slice(1) + ', he ' + p + '.']) if (!/^(Too|Again|Alone)/.test(f)) l.push([a + ' × ' + k, f, A[a], '']); }
  return l;
}
// 節のつなぎ × 主語の置き方。前の節はメアリー、後ろの節はトムが主語でなければ数える（docs/proposals/039）
function clauseJa() {
  const V={来る:['来る','来た','来て','来れば','来たら','来ない','komo'],帰る:['帰る','帰った','帰って','帰れば','帰ったら','帰らない','letulo'],笑う:['笑う','笑った','笑って','笑えば','笑ったら','笑わない','lapo'],歌を歌う:['歌を歌う','歌を歌った','歌を歌って','歌を歌えば','歌を歌ったら','歌を歌わない','sino'],本を読む:['本を読む','本を読んだ','本を読んで','本を読めば','本を読んだら','本を読まない','loto'],忙しい:['忙しい','忙しかった','忙しくて','忙しければ','忙しかったら','忙しくない','wuje'],先生だ:['先生である','先生だった','先生で','先生なら','先生だったら','先生ではない','titusa']};
  const C=[['ので',1],['ので',5],['から',1],['のに',1],['とき',1],['ときに',0],['前に',0],['後で',1],['後',1],['まで',0],['間',0],['と',0],['なら',0],['ば',3],['たら',4],['ても',2],['が',1],['けれど',1],['し',0],['て',2],['ため',1],['うちに',0],['たびに',0],['限り',0]];
  const M=[['寝た','neo'],['部屋を掃除した','kuleno'],['嬉しかった','kulate|ape'],['東京へ行った','iko'],['泣いた','kulaio'],['医者になった','pekomo']];
  const l = [];
  for (const [c, i] of C) for (const v in V) for (const [m, w] of M) {
    const cl = V[v][i];
    if (/前に|後|まで|間|うちに|たびに/.test(c) && /忙しい|先生/.test(v)) continue;
    const link = c === 'ても' ? 'も' : (i === 2 || i === 3 || i === 4) ? '' : c, s1 = 'メアリーが' + cl + link;
    for (const f of [s1 + '、トムは' + m + '。', 'トムは' + s1 + '、' + m + '。', 'トムは、' + s1 + '、' + m + '。']) if (!/^(が|けれど|し|て)$/.test(c) || f.startsWith('メアリー')) l.push([c, f, V[v][6], w, true]);
  }
  return l;
}
function clauseEn() {
  const V=[['came','komo'],['went home','letulo|iko'],['was laughing','lapo'],['sang a song','sino'],['was reading a book','loto'],['was busy','wuje'],['was a teacher','titusa'],['got angry','ane'],["didn't eat",'ito'],['had a cold','kolata'],['wanted to swim','suwimona'],['could not drive','tulao']];
  const M=[['slept','neo'],['cleaned the room','kuleno'],['was happy','ape'],['went to Tokyo','iko'],['cried','kulaio'],['became a doctor','toka'],['stayed home','suteo'],['had to work','woko']];
  const C=['because','when','while','after','before','until','if','although','even though','as soon as','since','so','but','and','unless','whenever','once','though','as long as','by the time'];
  const l = [];
  for (const c of C) for (const [v, vw] of V) for (const [m, w] of M) (/^(so|but|and)$/.test(c) ? ['Mary ' + v + ', ' + c + ' Tom ' + m + '.'] : [c[0].toUpperCase() + c.slice(1) + ' Mary ' + v + ', Tom ' + m + '.', 'Tom ' + m + ' ' + c + ' Mary ' + v + '.']).forEach(f => l.push([c, f, vw, w, true]));
  return l;
}
function subjectsOk(logi, vw, w) {
  const h = (x, z) => z.split('|').some(y => words(x).includes(y));
  const cls = logi.replace(/[.!?]/g, '').split(', '), sub = cls.find(x => /Meali/.test(x)), main = cls.find(x => /Tomu/.test(x));
  return !!sub && !!main && sub !== main && h(sub, vw) && h(main, w);
}
// 関係節 × 主節の役割（docs/proposals/039）
function relJa() {
  const RJ=[['トムが買った','本','puo','Tomu'],['トムが昨日買った','本','puo','Tomu'],['トムが読んでいる','本','loto','Tomu'],['トムが読みたい','本','loto|lotona','Tomu'],['トムがくれた','本','eno|kipo','Tomu'],['トムに借りた','本','popo','Tomu'],['机の上にある','本','alo','tesuka'],['トムが書いた','本','kako','Tomu'],['とても古い','本','ole',''],['読んだことがない','本','loto',''],['トムが好きな','本','laiko|suke','Tomu'],['母にもらった','本','leso','mama'],['トムが読まなかった','本','loto','Tomu'],['妹が探していた','本','satuso','sula'],['この店で売っている','本','selo','sopa']];
  const MJ=[['{}は高い。','ekepe'],['{}は面白かった。','inime'],['{}を読んだ。','loto'],['{}を友達にあげた。','kipo'],['{}が好きだ。','suke'],['{}がない。','alo|oto'],['{}を探している。','satuso'],['{}について話した。','toko'],['これは{}だ。','iliu'],['これが{}です。','iliu'],['{}はどこですか。','wela'],['メアリーは{}を読んだ。','Meali'],['メアリーが{}を持っている。','Meali'],['{}を読みたい。','lotona'],['{}を読んでください。','loto'],['{}を読んだので、眠くなった。','pikosu'],['メアリーは{}を読んで、泣いた。','kulaio']];
  const l = [];
  for (const [rc, h, v, s] of RJ) for (const [m, w] of MJ) l.push([rc, m.replace('{}', rc + h), v + (s ? ' ' + s : '') + ' ' + w, 'pupa']);
  return l;
}
function relEn() {
  const RE=[['Tom bought','puo','Tomu'],['that Tom bought yesterday','puo','Tomu'],['Tom is reading','loto','Tomu'],['Tom wants to read','lotona','Tomu'],['Tom gave me','kipo','Tomu'],['I borrowed from Tom','popo','Tomu'],['that is on the desk','alo|onute','tesuka'],['which Tom wrote','kako','Tomu'],['written by Tom','kako','Tomu'],['on the desk','onute','tesuka'],['my sister was looking for','satuso','sula'],['he has never read','loto','li'],['that made Tom famous','koso','Tomu'],['you told me about','juo','tu'],['with a red cover','witute','lete']];
  const ME=[['{} is expensive.','ekepe|ile'],['{} was interesting.','inime'],['I read {}.','loto'],['I gave {} to my friend.','kipo'],['I like {}.','laiko'],["I don't have {}.",'oto'],['I am looking for {}.','satuso'],['We talked about {}.','toko'],['This is {}.','iliu'],['Where is {}?','wela'],['Mary read {}.','Meali'],['Mary has {}.','Meali'],['I want to read {}.','lotona'],['Please read {}.','loto'],['I read {}, so I got sleepy.','sulite'],['Mary read {} and cried.','kulaio'],['Did you read {}?','ka'],['Is this {}?','iliu']];
  const l = [];
  for (const [rc, v, s] of RE) for (const [m, w] of ME) { const x = m.replace('{}', 'the book ' + rc); l.push([rc, x[0].toUpperCase() + x.slice(1), v + (s ? ' ' + s : '') + ' ' + w, 'pupa']); }
  return l;
}
// 受け身・使役 × 助動詞など（docs/proposals/039）
function voiceJa() {
  const V=[['褒め','褒められ','','peleso'],['叱','叱られ','','sukoto'],['呼','呼ばれ','','kolo'],['招待','招待され','','inupo'],['助け','助けられ','','elupo'],['見','見られ','','sio'],['押','押され','','puso'],['笑','笑われ','','lapo'],['噛','噛まれ','','piwo'],['殴','殴られ','','']].filter(x=>x[3]);
  const E1=[['た。','pasu'],['る。',''],['なかった。','pasu no'],['ない。','no'],['たくない。','no wonuto'],['たことがある。','pinu'],['るだろう。','putu'],['るかもしれない。','mei'],['たので、泣いた。','pikosu kulaio'],['て、泣いた。','kulaio'],['たとき、泣いた。','wenute kulaio'],['ましたか。','ka'],['続けた。','konupo'],['そうになった。','suni|mone|simo']].slice(0,13);
  const C=[['行かせ','ikona'],['泣かせ','kulaiona'],['掃除させ','kulenona'],['本を読ませ','lotona pupa'],['野菜を食べさせ','itona weja'],['待たせ','matona'],['働かせ','wokona']];
  const E2=[['た。','pasu'],['る。',''],['なかった。','pasu no'],['たい。','wonuto'],['てください。','pilisu'],['ないでください。','pilisu no'],['たことがある。','pinu'],['るつもりだ。','pulao|putu'],['なければならない。','masi'],['てはいけない。','no'],['たので、謝った。','pikosu apomo'],['られた。','pasu']];
  const l = [];
  for (const [, p,, w] of V) for (const [e, m] of E1) l.push(['受け身 ' + e, 'メアリーはトムに' + p + e, (/たくない|続け/.test(e) ? w + 'na' : w) + ' ' + m + ' Tomu', 'Meali']);
  for (const [p, w] of C) for (const [e, m] of E2) {
    if (e === 'られた。') l.push(['使役 ' + e, 'メアリーはトムに' + p + e, w + ' Tomu koso', 'Meali']);
    else l.push(['使役 ' + e, (/ください/.test(e) ? '' : 'トムは') + 'メアリーに' + p + e, w + ' ' + m + ' ' + (/たい|つもり/.test(e) ? 'kosona' : 'koso'), 'Meali']);
  }
  return l;
}
function voiceEn() {
  const EP=[['praised','peleso'],['scolded','sukoto'],['called','kolo'],['invited','inupo'],['helped','elupo'],['seen','sio'],['pushed','puso'],['bitten','piwo'],['chosen','tuso'],['arrested','']].filter(x=>x[1]);
  const EF=[['Mary was @ by Tom.','pasu'],['Mary is @ by Tom.',''],['Mary was not @ by Tom.','pasu no'],['Mary has been @ by Tom.','pinu'],['Mary will be @ by Tom.','putu'],['Mary might be @ by Tom.','mei'],['Mary was @ by Tom, so she cried.','sonu kulaio'],['Mary cried because she was @ by Tom.','pikosu kulaio'],['Was Mary @ by Tom?','ka pasu'],['When Mary was @ by Tom, she cried.','wenute kulaio'],['Mary wants to be @ by Tom.','wonuto'],['Mary was being @ by Tom.','konu'],['Mary must be @ by Tom.','masi'],['Mary has never been @ by Tom.','nepi'],['Mary got @ by Tom.','pasu']];
  const EC=[['go','ikona'],['cry','kulaiona'],['clean the room','kulenona luma'],['read a book','lotona pupa'],['eat vegetables','itona weja'],['wait','matona'],['work','wokona']];
  const EM=[['Tom made Mary @.','pasu'],["Tom didn't make Mary @.",'pasu no'],['Tom will make Mary @.','putu'],['Tom let Mary @.','pasu'],["Tom won't let Mary @.",'no putu'],['Tom has made Mary @.','pinu'],['Tom can make Mary @.','kani'],['Did Tom make Mary @?','ka'],['Tom made Mary @, so she was tired.','sonu tilete'],['Tom wants to make Mary @.','wonuto'],["Don't make Mary @.",'no'],['Tom had Mary @.','pasu']];
  const l = [];
  for (const [p, w] of EP) for (const [f, m] of EF) l.push(['passive ' + f, f.replace('@', p), (/wants/.test(f) ? w + 'na' : w) + ' ' + m + ' Tomu Meali|li', 'Meali']);
  for (const [p, w] of EC) for (const [f, m] of EM) l.push(['causative ' + f, f.replace('@', p), w + ' ' + m + ' koso|kosona', 'Meali']);
  return l;
}
// 〜てもらう・〜てくれる・〜てあげる × 続き（docs/proposals/039）
function benefitJa() {
  const recv = [['母に手伝って', 'elupo', 'mama'], ['友達に本を貸して', 'lenuto', 'pulena pupa'], ['兄に駅まで送って', 'seno', 'pulata sutea'], ['先生に英語を教えて', 'tituso', 'titusa emula'], ['彼に窓を開けて', 'apelo', 'li winuta']];
  const RT = [['もらう。', ''], ['もらった。', 'pasu'], ['もらわなかった。', 'pasu no'], ['もらって、帰った。', 'e pasu letulo'], ['もらったので、帰った。', 'pikosu letulo'], ['もらったあと、帰った。', 'aputi letulo'], ['もらいたい。', 'wonuto'],
    ['もらったことがある。', 'pinu'], ['もらうつもりだ。', 'pulao'], ['もらえなかった。', 'kani no'], ['もらえば、帰る。', 'ipu letulo'], ['もらったら、帰る。', 'ipu letulo'], ['もらっている。', 'konu'], ['もらおう。', 'pulao'], ['もらわなければならない。', 'masi'], ['もらってもいい。', 'kani']];
  const give = [['母が手伝って', 'elupo', 'mama'], ['友達が本を貸して', 'lenuto', 'pulena pupa'], ['先生が英語を教えて', 'tituso', 'titusa emula'], ['彼が窓を開けて', 'apelo', 'li winuta']];
  const GT = [['くれる。', ''], ['くれた。', 'pasu'], ['くれない。', 'no'], ['くれなかった。', 'pasu no'], ['くれて、帰った。', 'e pasu letulo'], ['くれたので、帰った。', 'pikosu letulo'], ['くれるから、帰る。', 'pikosu letulo'], ['くれたら、帰る。', 'ipu letulo'], ['くれれば、帰る。', 'ipu letulo'],
    ['くれるだろう。', 'putu'], ['くれるかもしれない。', 'mei'], ['くれている。', 'konu'], ['くれたことがある。', 'pinu'], ['くれるなら、帰る。', 'ipu letulo'], ['くれないと、困る。', 'no'], ['くれたあと、帰った。', 'aputi letulo'], ['くれるといい。', 'kute|wiso|wonuto'], ['くれたのに、帰った。', 'oluto letulo']];
  const l = [];
  for (const [a, v, n] of recv) for (const [b, m] of RT) l.push(['もらう ' + b, a + b, (/たい|つもり|おう/.test(b) ? v + 'na' : v) + ' ' + m, n]);
  for (const [a, v, n] of give) for (const [b, m] of GT) l.push(['くれる ' + b, a + b, v + ' ' + m, n]);
  return l;
}
// 疑問文・比べる文（docs/proposals/040）
function askCompare(lang) {
  const out = [];
  const go = (k, f, need) => { if (/^J/.test(k) === (lang === 'ja')) { const w = need.split(' ').filter(Boolean); out.push([k, f, w.slice(1).join(' '), w[0]]); } };
  // 疑問詞 × 述語の形
  const WH=[['誰が','kua'],['いつ','wena'],['どこで','wela'],['なぜ','waia'],['どうして','waia'],['どうやって','aua'],['何を','wata'],['誰と','kua'],['誰に','kua'],['何時に','wata ula'],['どの本を','pupa']];
  const VB={};['読んだ:loto pasu','読んでいる:loto konu','読む:loto','読みたい:lotona wonuto','読める:loto kani','読むべき:loto sati','読むつもり:lotona pulao','読まなかった:loto pasu no','読んだことがある:loto pinu'].forEach(x=>{x=x.split(':');VB[x[0]]=x[1]});
  const EN=[['の？',''],['のですか。','']];
  for(const [w,l] of WH)for(const v in VB){if(/いくつ|どのくらい/.test(w)&&/なかった|こと/.test(v))continue;const s=/が$/.test(w)?'':'彼は';const o=/を$/.test(w)?'':(/いくつ/.test(w)?'本を':'本を');for(const [e] of EN){let vv=v;if(/べき|つもり/.test(v))vv=v+'な';go('J '+w,s+w+(o)+vv+e,l+' '+VB[v]+(o?' pupa':'')+(s?' li':'')+' ka')}}
  const WE=[['Who','kua'],['When','wena'],['Where','wela'],['Why','waia'],['How','aua'],['What','wata'],['Which book','pupa'],['What time','wata ula'],['How often','aua opi'],['How long','aua'],['How many books','pupa'],['Whose book','kua pupa'],['What kind of book','pupa'],['Who with','kua']];
  const VE=[['did he read','loto pasu'],['is he reading','loto konu'],['does he read','loto'],['does he want to read','lotona wonuto'],['can he read','loto kani'],['should he read','loto sati'],['is he going to read','loto putu'],["didn't he read",'loto pasu no'],['has he read','loto pinu'],['will he read','loto putu'],['was he reading','loto pasu konu'],['do you think he read','loto omo'],['did you say he read','loto juo'],['does he have to read','loto masi']];
  for(const [w,l] of WE)for(const [v,m] of VE){const ob=/^(What|Which book|How many books|Whose book|What kind of book)$/.test(w)?'':' the book';let f,ne=l+' '+m+' ka'+(ob?' pupa':'')+' li';if(w==='Who'&&/^did/.test(v)&&v==='did he read')continue;if(w==='Who')f='Who '+({'did he read':'read','is he reading':'is reading','does he read':'reads','does he want to read':'wants to read','can he read':'can read','should he read':'should read','is he going to read':'is going to read',"didn't he read":"didn't read",'has he read':'has read','will he read':'will read','was he reading':'was reading','do you think he read':'do you think read','did you say he read':'did you say read','does he have to read':'has to read'}[v])+' the book?',ne=ne.replace(/ li$/,'');else if(w==='Who with')f='Who '+v+' the book with?';else f=w+' '+v+ob+'?';go('E '+w,f,ne)}
  // 比べる文
  const AJ=[['背が高い','wawe'],['若い','jowe'],['忙しい','wuje'],['有名な','pamuse'],['親切な','kaie']];
  const nd=a=>/な$/.test(a)?a.slice(0,-1)+'だ':a, ndn=a=>/な$/.test(a)?a.slice(0,-1)+'ではない':a.slice(0,-1)+'くない';
  const CP=[['トムはメアリーより{}。','moli tanute Tomu Meali',nd],['トムのほうがメアリーより{}。','moli tanute Tomu Meali',nd],['メアリーよりトムのほうが{}。','moli tanute Tomu Meali',nd],['トムはメアリーと同じくらい{}。','seme Tomu Meali',nd],['トムはメアリーほど{}。','seme no Tomu Meali',ndn],['トムはクラスで一番{}。','mosi Tomu kulasa',nd],['トムは三人の中で一番{}。','mosi Tomu te',nd],['トムはメアリーよりずっと{}。','moli tanute suti Tomu Meali',nd],['トムは誰よりも{}。','moli tanute Tomu',nd],['トムとメアリーでは、どちらが{}ですか。','wata|kua Tomu Meali ka',a=>a.replace(/な$/,'')],['トムは前より{}。','moli tanute Tomu pasa',nd],['トムは私が思ったより{}。','moli tanute Tomu omo',nd],['トムはメアリーより二歳{}。','to',a=>a]];
  for(const [a,w] of AJ)for(const [f,m,g] of CP){if(/二歳/.test(f))continue;go('J比 '+f,f.replace('{}',g(a)),w+' '+m)}
  const AE=[['tall','wawe','taller','tallest'],['young','jowe','younger','youngest'],['busy','wuje','busier','busiest'],['famous','pamuse','more famous','most famous'],['kind','kaie','kinder','kindest']];
  const CE=[['Tom is @r than Mary.','moli tanute Meali'],['Tom is as @ as Mary.','seme Meali'],['Tom is not as @ as Mary.','no seme Meali'],['Tom is the @s in the class.','mosi kulasa'],['Tom is the @s of the three.','mosi te'],['Tom is much @r than Mary.','moli tanute Meali'],['Tom is a little @r than Mary.','moli tanute Meali sumoli'],['Tom is @r than anyone else.','moli tanute'],['Which is @r, Tom or Mary?','moli Meali ka'],['Who is @r, Tom or Mary?','moli Meali ka'],['Tom is @r than before.','moli tanute pasa'],['Tom is @r than I thought.','moli tanute omo'],['Tom is the @s boy I know.','mosi poa mo'],['Tom is @r than my brother.','moli tanute pulata'],['Tom is getting @r.','moli pekomo'],['Is Tom @r than Mary?','moli tanute Meali ka'],['Tom looks @r than Mary.','moli tanute Meali simo'],['Tom is twice as @ as Mary.','seme Meali to'],['Tom is less @ than Mary.','Meali'],['Mary is @r than she was.','moli tanute Meali']];
  for(const a of AE)for(const [f,m] of CE)go('E比 '+f,f.replace('@r',a[2]).replace('@s',a[3]).replace('@',a[0]),a[1]+' '+m+(/^Mary/.test(f)?'':' Tomu'));
  return out;
}
// 目が青い猫・a man whose sister is a singer（docs/proposals/040）
function partOf(lang) {
  const out = [];
  const go = (k, f, need) => { if (/^[ -~]+$/.test(k) === (lang === 'en')) { const w = need.split(' ').filter(Boolean); out.push([k, f, w.slice(1).join(' ') + ' ta', w[0]]); } };
  const P=[['目が青い猫','aia pulue kata'],['髪が長い女の人','upa lote woma'],['屋根が赤い家','luka lete usa'],['庭が広い家','kaloma wite usa'],['値段が高い車','pelika ile kala'],['声が大きい人','pisa lase mana'],['足が長い鳥','lote'],['色がきれいな花','pulaua'],['性格が明るい子','silupa'],['耳が小さい犬','sumole tuka'],['名前が短い町','tona'],['味が濃いスープ','suma'],['窓が大きい部屋','winuta lase luma'],['葉が赤い木','lete tulia'],['妹が歌手の男','sula sinela mata'],['父が医者の友達','pama toka pulena'],['人口が多い町','tona'],['手が冷たい人','kole mana'],['毛が白い犬','tuka'],['ドアが青い店','tola pulue sopa']];
  const M=['{}がいる。','{}は有名だ。','私は{}を見た。','{}が好きだ。','これは{}だ。','私は{}を知っている。','私は昨日、{}を見つけた。','{}について話した。','トムは{}を探している。','{}はどこですか。'];
  const MW=['alo','pamuse','sio','suke','iliu','mo','pasu','toko','satuso Tomu','wela'];
  for(const [p,w] of P)M.forEach((m,k)=>{if(k===0&&/家|車|町|スープ|部屋|木|店|花/.test(p))m=m.replace('いる','ある');go(p,m.replace('{}',p),w+' '+MW[k])});
  const E=[['a dog whose name is Taro','nema tuka'],['the house whose roof is red','luka lete usa'],['the man whose sister is a singer','sula sinela mata'],['a friend whose father is a doctor','pama toka pulena'],['the woman whose hair is long','upa lote woma'],['the girl whose name is Mary','metana nema Meali']];
  const ME=['I saw {}.','This is {}.','{} is famous.','Do you know {}?','Tom is looking for {}.','I talked about {}.','I like {}.'],MEW=['sio','iliu','pamuse','mo ka','satuso Tomu','toko','laiko'];
  for(const [p,w] of E)ME.forEach((m,k)=>{let x=m.replace('{}',p);x=x[0].toUpperCase()+x.slice(1);go(p,x,w+' '+MEW[k])});
  return out;
}
// 間接疑問 × 主節（docs/proposals/040）
function whInside(lang) {
  const out = [];
  const go = (k, f, need) => { if (/^[ -~]+$/.test(f) === (lang === 'en')) { const w = need.split(' ').filter(Boolean); out.push([k, f, w.slice(1).join(' '), w[0]]); } };
  const Q=[['彼が何を買ったか','li puo wata'],['彼がいつ来るか','li komo wena'],['彼がどこに住んでいるか','li lipo wela'],['誰が来るか','kua komo'],['彼女が来るかどうか','li komo'],['彼がなぜ怒ったか','li waia ane'],['彼が何歳か','li ila wata'],['どの本が一番面白いか','wata pupa mosi inime'],['彼が学生かどうか','li sutua'],['駅がどこにあるか','sutea wela alo'],['これがいくらか','iliu'],['どうやって使うか','aua juso'],['それが本当かどうか','li'],['彼がどんな人か','li mana wata'],['何を食べたいか','itona wonuto wata']];
  const M=[['{}知っている。','mo'],['{}知らない。','no mo'],['{}分からない。','no weko'],['{}教えてください。','tituso'],['{}知っていますか。','mo'],['{}聞いた。','asuko pasu'],['私は{}知りたい。','mi wonuto mona'],['{}忘れた。','poko pasu'],['{}まだ分からない。','jeti no weko'],['{}考えている。','kanao'],['トムは{}知っている。','Tomu mo'],['{}覚えていますか。','upo'],['{}調べた。','okuso pasu'],['トムは私に{}聞いた。','Tomu asuko mi'],['{}誰も知らない。','awa no mo'],['{}は秘密だ。','sekala'],['{}彼に聞いてみて。','asuko']];
  for(const [q,w] of Q)for(const [m,x] of M)go(m,m.replace('{}',q),w+' '+x+' ka');
  const E=[['what he bought','li puo wata'],['when he will come','li komo wena'],['where he lives','li lipo wela'],['who is coming','kua komo'],['if she will come','li komo'],['whether he is a student','li sutua'],['why he got angry','li waia ane'],['how old he is','li ila wata'],['which book is the best','wata pupa mosi kute'],['where the station is','sutea wela'],['how many people came','mana aua mene komo'],['how much it is','aua mene'],['how to use it','aua juso'],['what to do','sati wata topo'],['who he met','li kua mito'],['what kind of person he is','li mana wata sola'],['what he wants to eat','li itona wonuto wata'],['how he did it','li aua topo'],['whose bag it is','kua teka'],['how long it takes','aua']];
  const ME=[['I know {}.','mi mo'],["I don't know {}.",'mi no mo'],['Do you know {}?','tu mo'],['Tell me {}.','juo mi'],['He asked me {}.','li asuko'],['I want to know {}.','mona wonuto'],['I forgot {}.','poko'],['Nobody knows {}.','awa no mo'],['Tom wonders {}.','Tomu omo'],['Please show me {}.','mowo'],['I have no idea {}.','no'],["I'm not sure {}.",'no'],['Do you remember {}?','upo'],['Can you tell me {}?','tu kani juo'],['I wonder {}.','mi omo'],['It depends on {}.','']];
  for(const [q,w] of E)for(const [m,x] of ME)go(m,m.replace('{}',q),w+' '+x+' ka');
  return out;
}
// 敬語・だけ・さえ・than + 節（docs/proposals/041）
function politeFocus(lang) {
  const out = [];
  const go = (k, f, need) => { if (/^[ -~]+$/.test(f) === (lang === 'en')) { const w = need.split(' ').filter(Boolean); out.push([k, f, w.slice(1).join(' '), w[0] || "pilisu"]); } };
  // 取り立て × 格
  const F=[['も','olusi'],['だけ','onuli'],['しか','onuli'],['さえ','olusi'],['ばかり','onuli'],['まで','olusi']].slice(0,5);
  const S=[['トムF来た。','Tomu komo'],['トムはパンF食べた。','Tomu pana ito'],['トムはメアリーにF会った。','Tomu Meali mito'],['トムは東京にF行った。','Tomu Tokio iko'],['トムは家でF勉強する。','Tomu usa sutuko'],['トムは日曜日にF働く。','Tomu sunuta woko'],['トムはメアリーとF話す。','Tomu Meali toko'],['トムF英語を話せる。','Tomu emula kani'],['この店F開いている。','sopa'],['トムは水F飲む。','Tomu liko jeta']];
  for(const [f,w] of F)for(const [s,x] of S){let t=s.replace('F',f);if(f==='しか')t=t.replace(/た。$/,'なかった。').replace('会っなかった','会わなかった').replace('行っなかった','行かなかった').replace('食べた','食べなかった').replace('来た','来なかった').replace('勉強する','勉強しない').replace('働く','働かない').replace('話す','話さない').replace('話せる','話せない').replace('開いている','開いていない').replace('飲む','飲まない');if(/ばかり/.test(f)&&/^トムF|店F/.test(s))continue;go(f,t,w+' '+x)}
  // 敬語
  const K=[['いらっしゃる','alo'],['いらっしゃいます','alo'],['召し上がります','ito'],['召し上がりましたか','ito pasu ka'],['ご覧になりました','sio pasu'],['おっしゃいました','juo pasu'],['なさいます','woko'],['お帰りになりました','letulo pasu'],['お待ちになっています','mato'],['ご存じです','mo'],['お読みになりますか','loto ka'],['お使いになりました','juso pasu'],['お決めになりました','poso pasu'],['お話しになります','toko'],['くださいました','kipo pasu']];
  for(const [k,w] of K){go('敬語','先生は'+(/召し/.test(k)?'昼食を':/ご覧/.test(k)?'映画を':/読み/.test(k)?'本を':/使い/.test(k)?'電話を':/なさいます/.test(k)?'仕事を':/くださ/.test(k)?'本を':/決め/.test(k)?'日を':'')+k+'。',w+' titusa')}
  const K2=[['お持ちします','oto'],['ご案内します','kueja'],['お手伝いします','elupo'],['お送りします','seno'],['お電話します','pono'],['お待ちしています','mato'],['いただきます','ito'],['参ります','iko'],['拝見しました','sio'],['伺います','iko'],['存じません','mo no'],['申します','juo'],['お借りします','popolo'],['お伝えします','koneko']];
  for(const [k,w] of K2)go('謙譲','私が'+k+'。',w);
  const RQ=[['お待ちください。','mato'],['お座りください。','sito'],['ご覧ください。','sio'],['お入りください。','enato'],['お名前を教えていただけますか。','nema wata'],['少々お待ちください。','mato'],['こちらにお書きください。','kako'],['ご注意ください。','puajo'],['お気をつけください。',''],['お電話ください。','pono'],['ご連絡ください。',''],['お早めにお申し込みください。',''],['お飲み物は何になさいますか。','wata'],['ご注文はお決まりですか。','oleja'],['何名様ですか。','mana'],['かしこまりました。','weko'],['お会計をお願いします。',''],['こちらでよろしいですか。','ili kute'],['袋はご利用ですか。','juso saja'],['ポイントカードはお持ちですか。','oto']];
  for(const [k,w] of RQ)go('接客 '+k,k,w);
  // than + 節
  const A=[['taller','wawe'],['older','ole'],['more interesting','inime'],['better','kute'],['harder','']];
  const TC=[['than he looks',''],['than I expected',''],['than I thought','omo'],['than it was before',''],['than he used to be','pasa'],['than she is','li'],['than my brother is','pulata'],['than it looks',''],['than you think','omo'],['than I am','mi'],['than ever','']];
  for(const [a,w] of A)for(const [t,x] of TC)go('than '+t,'It is '+a+' '+t+'.',w+' moli tanute '+x);
  const EF=[['Only Tom came.','onuli Tomu komo'],['Even Tom came.','Tomu komo'],['Tom also came.','olusi Tomu komo'],['Tom came, too.','olusi Tomu komo'],['Tom only ate bread.','onuli Tomu ito pana'],['Tom ate only bread.','onuli Tomu ito pana'],['Even a child can do it.','silupa kani topo'],['Tom never eats anything but bread.','Tomu pana'],['Both Tom and Mary came.','pope Tomu Meali'],['Neither Tom nor Mary came.','Tomu Meali'],['Either Tom or Mary will come.','Tomu Meali o putu'],['Not only Tom but also Mary came.','Tomu Meali olusi'],['Tom came alone.','Tomu aloni'],['None of them came.','lisu no'],['Some of them came.','lisu some'],['Most of them came.','lisu'],['All of them came.','lisu'],['Each of them has a book.','lisu pupa'],['One of them came.','lisu pa'],['Many of them came.','lisu mene'],['A few people came.','mana'],['Hardly anyone came.','komo'],['Almost everyone came.','ewa komo'],['Nobody but Tom came.','Tomu komo'],['Everyone except Tom came.','Tomu ewa'],['Tom does not eat meat, either.','Tomu no olusi'],['Tom himself said so.','Tomu juo'],['The other boys came.','otese poa'],['Another boy came.','otese poa']];
  for(const [f,w] of EF)go('E焦点 '+f,f,w);
  return out;
}
// 動詞を並べる形・助動詞や句と動詞（docs/proposals/042）
function coordVerbs(lang) {
  const out = [];
  const go = (k, f, need) => { if (/^[ -~]+$/.test(f) === (lang === 'en')) out.push([k, f, need, '']); };
  // 並べる形 × 述語
  const V=[['読む','読ん','読ま','読み','loto'],['食べる','食べ','食べ','食べ','ito'],['歌う','歌っ','歌わ','歌い','sino'],['泳ぐ','泳い','泳が','泳ぎ','suwimo'],['掃除する','掃除し','掃除し','掃除し','kuleno'],['寝る','寝','寝','寝','neo']];
  const d=v=>/^(読|泳)/.test(v[0])?'だ':'た', te=v=>/^(読|泳)/.test(v[0])?'で':'て';
  const P=[['{A}り{B}りした。',(a,b)=>`トムは${a[1]}${d(a)}り${b[1]}${d(b)}りした。`,'pasu'],['し',(a,b)=>`トムは${a[0]}し、${b[0]}。`,''],['て',(a,b)=>`トムは${a[1]}${te(a)}、${b[1]}${d(b)}。`,'pasu'],['か',(a,b)=>`トムは${a[0]}か${b[0]}。`,'o'],['ないで',(a,b)=>`トムは${a[2]}ないで${b[1]}${d(b)}。`,'pasu no|wipate'],['ずに',(a,b)=>`トムは${/する/.test(a[0])?'掃除せ':a[2]}ずに${b[1]}${d(b)}。`,'no|wipate pasu'],['ながら',(a,b)=>`トムは${a[3]}ながら${b[0]}。`,'wailu'],['てから',(a,b)=>`トムは${a[1]}${te(a)}から${b[0]}。`,'aputi|pipolu'],['前に',(a,b)=>`トムは${a[0]}前に${b[0]}。`,'pipolu'],['た後',(a,b)=>`トムは${a[1]}${d(a)}後、${b[0]}。`,'aputi'],['より',(a,b)=>`${a[0]}より${b[0]}ほうが好きだ。`,'moli tanute'],['代わりに',(a,b)=>`トムは${a[0]}代わりに${b[1]}${d(b)}。`,'pasu'],['のに飽きて',(a,b)=>`トムは${a[0]}のをやめて、${b[1]}${d(b)}。`,'pasu'],['だけでなく',(a,b)=>`トムは${a[0]}だけでなく、${b[0]}。`,'olusi'],['ても',(a,b)=>`トムは${a[1]}${te(a)}も${b[0]}。`,'oluto'],['たいし',(a,b)=>`トムは${a[3]}たいし、${b[3]}たい。`,'wonuto'],['たら',(a,b)=>`トムは${a[1]}${d(a)}ら${b[0]}。`,'ipu|wenute'],['つもりだったが',(a,b)=>`トムは${a[0]}つもりだったが、${b[1]}${d(b)}。`,'pulao patu'],['ことにして',(a,b)=>`トムは${a[0]}ことにした。`,'poso'],['ようにして',(a,b)=>`トムは毎日${a[0]}ようにしている。`,''],['ところ',(a,b)=>`トムは${a[1]}${te(a)}いるところだ。`,'konu'],['始め',(a,b)=>`トムは${a[3]}始めた。`,'sutato'],['終わ',(a,b)=>`トムは${a[3]}終わった。`,'pino'],['やす',(a,b)=>`これは${a[3]}やすい。`,''],['ておく',(a,b)=>`トムは${a[1]}${te(a)}おいた。`,'pasu'],['てみる',(a,b)=>`トムは${a[1]}${te(a)}みた。`,'tolo|pasu'],['てしまう',(a,b)=>`トムは${a[1]}${te(a)}しまった。`,'pinu|pasu'],['ばかり',(a,b)=>`トムは${a[1]}${te(a)}ばかりいる。`,''],['なくなる',(a,b)=>`トムは${a[2]}なくなった。`,'no'],['そうもない',(a,b)=>`トムは${a[3]}そうにない。`,'no'],['はずだ',(a,b)=>`トムは${a[0]}はずだ。`,''],['にちがいない',(a,b)=>`トムは${a[0]}に違いない。`,'masi|sule|suli'],['らしい',(a,b)=>`トムは${a[0]}らしい。`,'simo|juo'],['かもしれない',(a,b)=>`トムは${a[2]}ないかもしれない。`,'mei no'],['ほうがいい',(a,b)=>`トムは${a[1]}${d(a)}ほうがいい。`,'sati'],['ないほうが',(a,b)=>`トムは${a[2]}ないほうがいい。`,'sati no'],['必要',(a,b)=>`トムは${a[0]}必要がない。`,'no'],['わけには',(a,b)=>`トムは${a[0]}わけにはいかない。`,'no'],['ことができ',(a,b)=>`トムは${a[0]}ことができなかった。`,'kani no'],['気がしない',(a,b)=>`トムは${a[0]}気がしない。`,'no'],['のが得意',(a,b)=>`トムは${a[0]}のが得意だ。`,'sukile|kute|poni']];
  for(const [k,f,m] of P){const two=/b\[/.test(f.toString());for(let i=0;i<V.length;i++){const a=V[i],c=V[(i+2)%V.length];const w=a[4]+(two?' '+c[4]:'');const g=w.split(' ').map(x=>x+'|'+x+'na').join(' ');go(k,f(a,c),g+' '+m+(k==='より'||k==='やす'?'':' Tomu'))}}
  const E=[['read','loto','reading','read'],['eat','ito','eating','eaten'],['sing','sino','singing','sung'],['swim','suwimo','swimming','swum'],['sleep','neo','sleeping','slept'],['cook','kuko','cooking','cooked']];
  const PE=[['stop @ing',a=>`Tom stopped ${a[2]}.`,'pasu'],['without',(a,c)=>`Tom left without ${a[2]}.`,'wipate'],['instead of',(a,c)=>`Tom slept instead of ${a[2]}.`,'neo'],['used to',a=>`Tom used to ${a[0]}.`,''],['had better',a=>`Tom had better ${a[0]}.`,'sati'],['would rather',a=>`Tom would rather ${a[0]}.`,''],['is able to',a=>`Tom is able to ${a[0]}.`,'kani'],['is about to',a=>`Tom is about to ${a[0]}.`,'suni|putu'],['feel like',a=>`Tom feels like ${a[2]}.`,'wonuto'],['tends to',a=>`Tom tends to ${a[0]}.`,''],['is good at',a=>`Tom is good at ${a[2]}.`,'kute|sukile'],['is tired of',a=>`Tom is tired of ${a[2]}.`,''],['keeps',a=>`Tom keeps ${a[2]}.`,'konupo'],['finished',a=>`Tom finished ${a[2]}.`,'pino'],['enjoys',a=>`Tom enjoys ${a[2]}.`,''],['is supposed to',a=>`Tom is supposed to ${a[0]}.`,'sati'],['happened to',a=>`Tom happened to ${a[0]}.`,''],['seems to',a=>`Tom seems to ${a[0]}.`,'simo'],['refused to',a=>`Tom refused to ${a[0]}.`,''],['learned to',a=>`Tom learned to ${a[0]}.`,'liluno'],['is too tired to',a=>`Tom is too tired to ${a[0]}.`,'tui tilete'],['is old enough to',a=>`Tom is old enough to ${a[0]}.`,'ole'],["doesn't need to",a=>`Tom doesn't need to ${a[0]}.`,'no'],['must not',a=>`Tom must not ${a[0]}.`,'masi no'],['must have',a=>`Tom must have ${a[3]}.`,''],['might have',a=>`Tom might have ${a[3]}.`,'mei'],['should have',a=>`Tom should have ${a[3]}.`,'sati'],["shouldn't have",a=>`Tom shouldn't have ${a[3]}.`,'sati no'],['could have',a=>`Tom could have ${a[3]}.`,'kani|mei'],['has just',a=>`Tom has just ${a[3]}.`,'onuli|naui'],['has been @ing',a=>`Tom has been ${a[2]} for two hours.`,'to ula'],['not only',(a,c)=>`Tom not only ${a[0]}s but also works.`,'olusi woko'],['both',a=>`Tom can both ${a[0]} and work.`,'woko'],['either',a=>`Tom will either ${a[0]} or work.`,'o woko'],['by',a=>`Tom relaxes by ${a[2]}.`,''],['after',a=>`After ${a[2]}, Tom works.`,'aputi woko'],['before',a=>`Tom works before ${a[2]}.`,'pipolu woko'],['while',a=>`While ${a[2]}, Tom works.`,'wailu woko'],['remember to',a=>`Tom remembered to ${a[0]}.`,'upo'],['no longer',a=>`Tom no longer ${a[0]}s.`,'no'],['barely',a=>`Tom can hardly ${a[0]}.`,'kani'],['let us',a=>`Shall we ${a[0]}?`,'misu ka'],['how about',a=>`How about ${a[2]}?`,'ka'],['why not',a=>`Why don't you ${a[0]}?`,'ka']];
  for(const [k,f,m] of PE)for(const a of E)go('E '+k,f(a),a[1]+'|'+a[1]+'na'+(a[1]==='suwimo'?'|suwama':'')+' '+m+(/Tom/.test(f(a))?' Tomu':''));
  return out;
}
// 疑問: 〔疑問詞の節〕×〔主な動詞〕と、数・量・種類のたずね方
function asking(lang) {
  const out = [];
  const Q = [['what he said','li juo wata|sina'],['where she lives','li lipo wela|atute'],['why he left','li lepo waia'],['how he did it','li topo aua'],['who did it','kua topo'],['who that man is','mata pio kua'],['when the train leaves','tulena lepo wena|wenute'],['how much it costs','aua'],['how many people came','aua mana komo pasu'],['which book he bought','wata pupa puo'],['if he is right','li kolete'],['whether to go','iko'],['what to do','topo wata'],['how old she is','li'],['whose car this is','kala']];
  const M = [["I can't remember {}.",'lekalo no mi'],['I need to know {}.','nijo mona mi'],['She wanted to know {}.','wonuto mona pasu'],['He asked {}.','asuko pasu'],['Did you find out {}?','ka tu'],["I'm not sure {}.",'no mi'],['We discussed {}.','elo misu'],["I have no idea {}.",'no mi'],['Can you tell me {}?','juo|tituso mi ka'],['He explained {}.','esupo'],["I don't care {}.",'no'],['Nobody knows {}.','awa no mo'],['I wonder {}.','mi'],['Guess {}.',''],['She told us {}.','misu juo'],['He forgot {}.','poko']];
  const J = [['何人来ましたか。','aua mana komo ka pasu'],['何人来るか分からない。','aua mana komo no weko ka'],['何冊本を読みましたか。','aua pupa loto ka'],['本を何冊読んだか覚えていない。','aua pupa loto no ka'],['何回行きましたか。','aua taima iko ka'],['何時間寝ましたか。','aua ula neo ka'],['何時間かかるか教えて。','aua ula teko ka'],['何歳ですか。','wata ila ka'],['彼が何歳か知らない。','wata ila li no mo ka'],['猫を何匹飼っていますか。','aua kata ka'],['何階に住んでいますか。','lipo ka'],['いくら払いましたか。','aua pako ka'],['いくらかかるか聞いた。','aua asuko ka'],['どのくらい待ちましたか。','aua mato ka'],['どのくらい遠いか知らない。','aua no mo ka'],['学生は何人いますか。','aua sutua ka'],['子供が何人いるか聞いた。','aua silupa asuko ka'],['一日に何回食べますか。','aua ito ka'],['水を何杯飲んだの？','aua jeta liko ka'],['何日休みましたか。','aua teia lesuno ka'],['何年日本に住んでいますか。','aua ila lipo ka'],['何年前に来ましたか。','aua ila komo ka'],['何時から始まりますか。','wata ula sutato ka'],['何時まで開いていますか。','utilu ula ka'],['何曜日に行きますか。','iko ka teia'],['何色が好きですか。','wata kolola ka'],['何語を話しますか。','wata lanua toko ka'],['何枚写真を撮った？','aua popa ka'],['りんごをいくつ買いましたか。','aua puo ka'],['いくつありますか。','aua ka'],['何人で行きましたか。','aua mana iko ka'],['誰が何を買いましたか。','kua wata puo ka']];
  const E = [['How many books did you read?','aua pupa loto ka'],['How many times did you go?','aua taima iko ka'],['How many hours did you sleep?','aua ula neo ka'],['How long did you wait?','aua mato ka'],['How far is it?','aua ka'],['How much did you pay?','aua pako ka'],['How much money do you have?','aua mopa oto ka'],['How many children does he have?','aua silupa oto ka li'],['How often do you eat out?','aua opi ito ka'],['How old is your sister?','wata ila sula ka'],['How tall is he?','aua li ka'],['How big is the house?','aua usa ka'],['How soon can you come?','kani komo wena ka'],['How many people live here?','aua mana lipo ka'],['How much water do you drink a day?','aua jeta liko ka'],['How many of them came?','aua komo ka'],['How well does she sing?','aua poni sino ka'],['How fast can he run?','aua lano ka kani'],['How heavy is this bag?','aua teka ka'],['How long have you lived here?','aua lipo ka'],['How many days are you going to stay?','aua teia suteo ka putu'],['How late is the store open?','sopa ka'],['How did you come here?','aua komo ka'],['How was the movie?','aua mupa ka'],['How do you like Japan?','ka'],['How come you are late?','waia ka'],['What kind of food do you like?','wata puta laiko ka'],['What size do you want?','wata kisa wonuto ka'],['What else did he say?','wata juo ka'],['Who else came?','wata otese mana komo ka'],['Where else did you go?','iko ka'],['Which one is yours?','ka'],['Whose is this?','ka'],['Which do you prefer, tea or coffee?','tia kupa o ka'],['What are you looking for?','wata satuso ka'],['Who are you talking to?','kua toko ka'],['Where are you from?','ka tu'],['What is it like?','wata ka'],['What does it mean?','wata ka'],['Why not?','waia ka']];
  if (lang === 'en') {
    for (const [q, w] of Q) { for (const [m, x] of M) out.push([m, m.replace('{}', q), w + ' ' + x, '']); out.push(['know', 'I know ' + q + '.', w + ' mo', '']); }
    for (const [t, w] of E) out.push(['数・量・種類', t, w, '']);
  } else for (const [t, w] of J) out.push(['数・量・種類', t, w, '']);
  return out;
}
// 時の語 ×（から・まで・までに・前・あと）、疑問詞 × 助詞
function timeWords(lang) {
  const out = [];
  if (lang === 'en') {
    for (const [w, l] of [['morning','mola'],['noon','nona|nuna|teia'],['tomorrow','moloa'],['yesterday','jesutea'],['next week','wika'],['last month','monata'],['Monday','moputa'],['March','monata|'],['nine','ja'],['nine o\'clock','ja'],['2020',''],['the weekend','wika|'],['summer','sumela'],['midnight',''],['last night','naita'],['this morning','mola']]) for (const [p, m] of [['I work from {}.','woko pulomute'],['I will wait until {}.','mato utilu'],['I will finish by {}.','pino pipolu'],['I have worked since {}.','woko pulomute'],['I left before {}.','lepo pipolu'],['I left after {}.','lepo aputi'],['I work from {} to Friday.','woko pulomute']]) out.push([p, p.replace('{}', w), l + ' ' + m, '']);
    return out;
  }
  for (const [w, l] of [['朝','mola'],['昼','teia|nona|nuna|apuja'],['夜','naita'],['夕方','ipa'],['明日','moloa'],['昨日','jesutea'],['今日','tuteia'],['来週','wika'],['先月','monata'],['去年','ila'],['月曜日','moputa'],['三月','monata'],['九時','ula ja'],['春','sulina|sepuli|'],['夏休み','olima|lesuno'],['週末','wika|'],['三時半',''],['五日',''],['今朝','mola'],['今夜','tonita']]) for (const [p, m] of [['{}から働く。','pulomute woko'],['{}まで待つ。','utilu mato'],['{}までに終わる。','pipolu pino'],['{}に会う。','mito'],['{}は忙しい。','wuje'],['{}の前に行く。','pipolu iko'],['{}のあとで行く。','aputi iko'],['{}からずっと雨だ。','pulomute lena'],['{}までには帰る。','pipolu letulo'],['{}も働く。','woko olusi']]) if (!/のあと|の前/.test(p) || !/今日|昨日|明日/.test(w)) out.push([p, p.replace('{}', w), l + ' ' + m, '']);
  for (const [q, w] of [['どこ','wela'],['いつ','wena'],['誰','kua'],['何時','ula'],['何','wata']]) for (const [p, m] of [['から来ましたか。','pulomute'],['まで行きますか。','utilu|tote'],['に行きますか。',''],['が好きですか。',''],['を見ましたか。',''],['と話しましたか。','witute'],['の本ですか。','']]) {
    if (/いつ|何時/.test(q) && /^[がをとの]/.test(p) || q === '何' && /に行/.test(p)) continue;
    out.push(['疑問詞', q + p, w + ' ' + m + ' ka', '']);
  }
  return out;
}
// 動詞のない短い返事（In the kitchen. / 台所で。）。名詞は辞書の全部、形容詞・副詞も全部
function shortAnswers(lang) {
  const out = [], one = (e, pos) => e.pos === pos && ((lang === 'en' ? e.en : e.ja) || []).filter(x => lang === 'en' ? /^[a-z]+$/.test(x) : /^[一-鿿ァ-ヶー]+[いな]?$/.test(x))[0];
  ents.forEach(e => {
    const n = one(e, 'noun'), a = one(e, 'adj');
    if (n && lang === 'en') { out.push(['my N', 'My ' + n + '.', 'mi', e.w]); out.push(['with the N', 'With the ' + n + '.', 'witute', e.w]); out.push(['about the N?', 'About the ' + n + '?', 'paute ka', e.w]); }
    if (n && lang === 'ja') { out.push(['Nも', n + 'も。', 'olusi', e.w]); out.push(['Nから', n + 'から。', 'pulomute', e.w]); }
    if (a && lang === 'en') { out.push(['A!', a[0].toUpperCase() + a.slice(1) + '!', 'pio', e.w]); out.push(['Very A.', 'Very ' + a + '.', 'peli', e.w]); }
  });
  return out;
}
// 命令: 動詞の全部 × 目的語（Drink water. / Please … / Don't …）
function imperatives() {
  const out = [];
  ents.forEach(e => {
    const v = e.pos === 'verb' && (e.en || []).filter(x => /^[a-z]+$/.test(x))[0];
    if (!v) return;
    for (const [o, w] of [['water', 'jeta'], ['apples', 'apa'], ['fresh milk', 'miluka'], ['your brother', 'pulata']]) {
      if (v === 'call' && w === 'pulata') continue;   // call your brother は「電話する」（docs/proposals/060）
      out.push(['V O', v[0].toUpperCase() + v.slice(1) + ' ' + o + '.', w, e.w]);
      out.push(['Please V O', 'Please ' + v + ' ' + o + '.', 'pilisu ' + w, e.w]);
      out.push(["Don't V O", "Don't " + v + ' ' + o + '.', 'no ' + w, e.w]);
    }
  });
  return out;
}
// 番号と順番: page 20 / 5th bus / 20ページ / 三番のバス
function numbered(lang) {
  const out = [], N = [[1, 'one', '一', 'pa'], [2, 'two', '二', 'to'], [3, 'three', '三', 'te'], [5, 'five', '五', 'pe'], [12, 'twelve', '十二', 'pa pulu to'], [20, 'twenty', '二十', 'to pulu']];
  for (const [n, w, k, l] of N) {
    if (lang === 'en') {
      const o = n + ({ 1: 'st', 2: 'nd', 3: 'rd' }[n] || 'th');
      for (const [f, x] of [['Open page {}.', 'laka apelo'], ['I live in room {}.', 'luma lipo'], ['We took bus number {}.', 'puwa teko'], ['Read chapter {}.', 'samota loto'], ['Go to gate {}.', 'kana iko']]) for (const y of [String(n), w]) out.push(['N number', f.replace('{}', y), 'semuna ' + l + ' ' + x, '']);
      for (const [f, x] of [['Open the {} page.', 'laka apelo'], ['We took the {} bus.', 'puwa teko'], ['She lives in the {} house.', 'usa lipo']]) out.push(['Nth', f.replace('{}', o), 'semuna ' + l + ' ' + x, '']);
    } else for (const y of [String(n), k]) {
      if (n > 1) out.push(['番', y + '番のバスに乗る。', 'puwa semuna laio ' + l, '']);
      if (n > 1) out.push(['番だ', '答えは' + y + '番だ。', 'anusa semuna ' + l, '']);
      out.push(['ページを開く', y + 'ページを開く。', 'laka apelo ' + (y === '一' ? 'puse' : 'semuna ' + l), '']);
      out.push(['ページ読む', '本を' + y + 'ページ読んだ。', 'laka loto pupa ' + l, '']);
      out.push(['番目', y + '番目の家に住む。', (n === 1 ? 'puse|semuna' : 'semuna ' + l) + ' usa lipo', '']);
    }
  }
  return out;
}
// 比べる文・事実を言う文・並んだ動詞（使役・受け身・手伝う）（docs/proposals/045）
function compared(lang) {
  const out = [], go = (k, f, need) => { if (/^[ -~]+$/.test(f) === (lang === 'en')) out.push([k, f, need, '']); };
  for (const [a, c, w, est] of [['tall', 'taller', 'wawe', 'tallest'], ['old', 'older', 'ole|oto', 'oldest'], ['big', 'bigger', 'lase', 'biggest'], ['expensive', 'more expensive', 'ekepe|ile', 'most expensive'], ['good', 'better', 'kute', 'best'], ['kind', 'kinder', 'kaie', 'kindest']])
    for (const [k, f, x] of [['than NP', `Tom is ${c} than my brother.`, 'moli tanute pulata Tomu'], ['than S V', `Tom is ${c} than I thought.`, 'moli tanute omo'], ['than it looks', `The house is ${c} than it looks.`, 'moli tanute usa'], ['than last year', `The house is ${c} than last year.`, 'moli tanute ila'], ['as as', `Tom is as ${a} as my brother.`, 'seme pulata'], ['not as as', `Tom isn't as ${a} as my brother.`, 'no seme pulata'], ['as it looks', `The house is not as ${a} as it looks.`, 'no seme ajiwa'], ['much', `Tom is much ${c} than my brother.`, 'suti moli tanute'], ['Which', `Which is ${c}, this or that?`, 'wata moli iliu teliu ka'], ['a N than', `I want a ${c} house than this.`, 'moli tanute usa wonuto'], ['the most', `This is the ${est} house in the town.`, 'mosi usa'], ['how much', `How much ${c} is this house?`, 'moli usa ka aua'], ['at school', `Tom is ${c} at school than my brother.`, 'moli tanute pulata sukula']]) go(k, f, w + ' ' + x);
  for (const [a, w] of [['大きい', 'lase'], ['高い', 'ile|ekepe'], ['新しい', 'nue'], ['静かだ', 'kue'], ['便利だ', 'konape'], ['古い', 'ole|ote']]) {
    const na = a.endsWith('だ'), st = a.replace(/だ$/, ''), q = na ? st : a, at = na ? st + 'な' : a;
    for (const [k, f, x] of [['より', `この家はあの家より${a}。`, 'moli tanute'], ['思ったより', `この家は思ったより${a}。`, 'moli tanute omo'], ['見た目より', `この家は見た目より${a}。`, 'moli tanute ajiwa'], ['いつもより', `この町はいつもより${a}。`, 'moli tanute'], ['ほど〜ない', `この家はあの家ほど${na ? st + 'ではない' : a.replace(/い$/, 'くない')}。`, 'no seme'], ['同じくらい', `この家はあの家と同じくらい${a}。`, 'seme'], ['一番', `この家が一番${a}。`, 'mosi'], ['どちらが', `この家とあの家とどちらが${q}ですか。`, 'wata ka usa'], ['もっと', `もっと${at}家がほしい。`, 'moli usa wonuto'], ['ずっと', `この家はあの家よりずっと${a}。`, 'suti moli tanute'], ['より〜N', `あの家より${at}家を買った。`, 'moli tanute puo']]) go(k, f, w + ' ' + x);
  }
  return out;
}
function factual(lang) {
  const out = [], go = (k, f, need) => { if (/^[ -~]+$/.test(f) === (lang === 'en')) out.push([k, f, need, '']); };
  const S = [['he came', 'li komo pasu'], ['Tom is late', 'Tomu jame'], ['you should rest', 'tu sati lesuno'], ["they didn't know", 'lisu no mo pasu'], ['the train will stop', 'tulena putu sutopo'], ['she can swim', 'li kani suwimo']];
  for (const [a, x] of [['true', 'tulue'], ['strange', 'sutape'], ['important', 'ime'], ['possible', 'pose'], ['clear', 'kile'], ['sad', 'sae'], ['good', 'kute'], ['natural', 'natupe'], ['necessary', 'nese']]) for (const [q, w] of S) { go('It is', `It is ${a} that ${q}.`, x + ' ' + w); go('Is it?', `Is it ${a} that ${q}?`, x + ' ' + w + ' ka'); go('It was', `It was ${a} that ${q}.`, x + ' ' + w + ' pasu'); go("isn't", `It isn't ${a} that ${q}.`, x + ' ' + w + ' no'); }
  for (const [v, x] of [['think', 'omo'], ['know', 'mo'], ['hope', 'opo'], ['believe', 'pipo'], ['hear', 'oo'], ['feel', 'pilo'], ['remember', 'upo']]) for (const [q, w] of S) { go('I V that', `I ${v} that ${q}.`, x + ' ' + w + ' mi'); go('I V', `I ${v} ${q}.`, x + ' ' + w + ' mi'); go("don't V", `I don't ${v} that ${q}.`, x + ' ' + w + ' mi no'); go('Do you V', `Do you ${v} that ${q}?`, x + ' ' + w + ' tu ka'); }
  for (const [a, x] of [['honest', 'one'], ['kind', 'kaie'], ['busy', 'wuje'], ['late', 'jame'], ['sick', 'sike'], ['tired', 'tilete'], ['rich', 'lise']]) { go('Being A', `Being ${a} is good.`, 'piona kute ' + x); go('of being A', `He is afraid of being ${a}.`, 'piona apupe ' + x); go('for being A', `Thank you for being ${a}.`, 'piona tanako ' + x); go('hate being A', `I hate being ${a}.`, 'piona amo ' + x); }
  for (const [a, x] of [['本当だ', 'tulue'], ['残念だ', 'wita'], ['確かだ', 'sule'], ['明らかだ', 'kile'], ['本当ですか', 'tulue ka']]) for (const [q, w] of [['彼が来た', 'li komo pasu'], ['トムが遅れた', 'Tomu pasu'], ['彼らが知らなかった', 'lisu mo no pasu'], ['妹が本を読んだ', 'sula pupa loto'], ['先生が来ない', 'titusa no komo'], ['彼が親切な', 'li kaie']]) go('のは', `${q}のは${a}。`, x + ' ' + w);
  for (const [a, na, x] of [['正直', 1, 'one'], ['親切', 1, 'kaie'], ['静か', 1, 'kue'], ['忙しい', 0, 'wuje'], ['早い', 0, 'ike'], ['新しい', 0, 'nue']]) { go('こと', `${na ? a + 'である' : a}ことは大切だ。`, 'piona palese ' + x); go('Aの', `${na ? a + 'な' : a}のは良い。`, 'kute ' + x); go('良いこと', `それは${na ? a + 'な' : a}ことだ。`, 'sina ' + x); }
  return out;
}
function sharing(lang) {
  const out = [], go = (k, f, need) => { if (/^[ -~]+$/.test(f) === (lang === 'en')) out.push([k, f, need, '']); };
  for (const [s, x] of [['He', 'li'], ['Tom', 'Tomu'], ['The boy', 'poa']]) {
    for (const [v, g] of [['made', 'koso'], ['let', 'koso'], ['helped', 'elupo'], ['saw', 'sio'], ['heard', 'oo']]) for (const [o, y] of [['me', 'mi'], ['her', 'li'], ['the children', 'silupa'], ['his mother', 'mama']]) for (const [a, b, w] of [['run', 'jump', 'lano|lanona jupo|jupona'], ['cook', 'clean the room', 'kuko|kukona kuleno|kulenona luma'], ['read the book', 'write a letter', 'loto|lotona pupa kako|kakona sita']]) go(v + ' O V and V', `${s} ${v} ${o} ${a} and ${b}.`, x + ' pasu e ' + g + ' ' + y + ' ' + w);
    for (const [p, w] of [['praised', 'peleso'], ['scolded', 'sukoto'], ['invited', 'inupo'], ['arrested', 'aleo'], ['helped', 'elupo']]) { go('PP and past', `${s} was ${p} and smiled.`, 'somena pasu e sumilo ' + w + ' ' + x); go('want to be PP', `${s} wanted to be ${p}.`, 'wonuto somena ' + w + 'na ' + x); }
    for (const [a, b, w] of [['sings', 'dances', 'sino tanuso'], ['reads', 'writes', 'loto kako'], ['called', 'came', 'kolo komo']]) { go('neither V', `${s} neither ${a} nor ${b}.`, 'no e ' + w + ' ' + x); go('both V', `${s} both ${a} and ${b}.`, 'e ' + w + ' ' + x); }
  }
  for (const [s, x] of [['彼', 'li'], ['トム', 'Tomu'], ['先生', 'titusa']]) {
    for (const [a, w] of [['遊ばせ', 'puleona'], ['笑わせ', 'lapona'], ['歌わせ', 'sinona'], ['泳がせ', 'suwimona|suwama'], ['走らせ', 'lanona'], ['休ませ', 'lesunona']]) { go('〜せて、', `${s}は子供を${a}て、帰った。`, 'koso silupa pasu e letulo ' + w + ' ' + x); go('〜せた', `${s}は子供を${a}た。`, 'koso silupa pasu ' + w + ' ' + x); }
    for (const [a, w] of [['褒められ', 'peleso'], ['叱られ', 'sukoto'], ['招待され', 'inupo'], ['助けられ', 'elupo'], ['選ばれ', 'tuso']]) { go('〜られて、', `${s}は${a}て、笑った。`, 'somena e lapo pasu ' + w + ' ' + x); go('〜られた', `${s}は${a}た。`, 'somena pasu ' + w + ' ' + x); }
    for (const [a, w] of [['皿を洗わせ', 'pula wasona'], ['部屋を掃除させ', 'luma kulenona'], ['本を読ませ', 'pupa lotona']]) go('人のない使役', `${s}は${a}た。`, 'koso somena pasu ' + w + ' ' + x);
  }
  return out;
}
// 使役 + 授受（使わせてくれる）、節を目的語にする動詞、数の比べ方（docs/proposals/046）
function granting() {
  const out = [];
  for (const [a, w] of [['車を使わせて', 'kala jusona'], ['早く帰らせて', 'letulona'], ['本を読ませて', 'pupa lotona'], ['休ませて', 'lesunona'], ['部屋で寝させて', 'luma neona']])
    for (const [k, f, x] of [['くれる', '父は日曜日にXくれる。', 'sunuta mi pama koso'], ['くれた', '父は昨日Xくれた。', 'mi pama koso pasu'], ['くれない', '父は私にXくれない。', 'mi pama no koso'], ['もらった', '私は父にXもらった。', 'pama mi koso pasu'], ['ください', '私にXください。', 'mi koso pilisu'], ['もらえますか', 'Xもらえますか。', 'mi koso pilisu'], ['あげた', '私は妹にXあげた。', 'sula koso mi pasu'], ['てくれてありがとう', 'Xくれてありがとう。', 'tanako mi tu kosona']]) out.push(['使役+' + k, f.replace('X', a), w + ' ' + x, '']);
  for (const [a, te, w] of [['妹が歌う', '妹が歌っている', 'sula sino|sinona'], ['子供たちが公園で遊ぶ', '子供たちが公園で遊んでいる', 'silupa puleo|puleona paka'], ['彼が車を洗う', '彼が車を洗っている', 'li waso|wasona kala'], ['母が夕食を作る', '母が夕食を作っている', 'mama meko|mekona tinepa'], ['鳥が飛ぶ', '鳥が飛んでいる', 'pata pulaio|pulaiona']])
    for (const [k, f, x] of [['のを見た', '私はXのを見た。', 'mi pasu sio'], ['ているのを見た', 'Yのを見た。', 'pasu sio'], ['のを聞いた', '私はXのを聞いた。', 'mi pasu oo'], ['のを手伝った', '私はXのを手伝った。', 'mi pasu elupo'], ['のを待つ', '私はXのを待っている。', 'mi mato'], ['のを知っている', '私はXのを知っている。', 'mi mo'], ['のが好き', '私はXのが好きだ。', 'mi laiko'], ['のを忘れた', '私はXのを忘れた。', 'mi pasu poko'], ['のは嬉しい', 'Xのは嬉しい。', 'kulate'], ['のを止めた', '私はXのを止めた。', 'mi pasu alujo']]) out.push([k, f.replace('X', a).replace('Y', te), w + ' ' + x, '']);
  return out;
}
function amounts(lang) {
  const out = [], go = (k, f, need) => { if (/^[ -~]+$/.test(f) === (lang === 'en')) out.push([k, f, need, '']); };
  for (const [e, j, l] of [['books', '本', 'pupa'], ['friends', '友達', 'pulena'], ['cats', '猫', 'kata']]) {
    for (const [q, m] of [['twice', 'to'], ['three times', 'te']]) for (const y of ['me', 'I do', 'my brother']) go('times', `Tom has ${q} as many ${e} as ${y}.`, m + ' taima seme Tomu mi ' + l);
    for (const [k, f, x] of [['as many', `Tom has as many ${e} as me.`, 'seme Tomu mi'], ['as many', `Tom has as many ${e} as my brother.`, 'seme pulata'], ['not as many', `Tom doesn't have as many ${e} as I do.`, 'no seme mi'], ['more', `Tom has more ${e} than I do.`, 'moli tanute mi'], ['fewer', `Tom has fewer ${e} than me.`, 'lese tanute mi'], ['the most', `Tom has the most ${e}.`, 'mosi'],
      ['倍', `トムは私の二倍の${j}を持っている。`, 'to taima mi Tomu'], ['同じくらい', `トムは私と同じくらい${j}を持っている。`, 'seme mi Tomu'], ['より多く', `トムは私より多くの${j}を持っている。`, 'moli tanute mi Tomu'], ['より多い', `トムは私より${j}が多い。`, 'moli tanute mi Tomu'], ['ほど', `トムは私ほど${j}を持っていない。`, 'no mi seme Tomu'], ['一番', `トムが一番${j}を持っている。`, 'mosi Tomu']]) go(k, f, l + ' ' + x);
  }
  return out;
}
// 日常の言い方の抜け（docs/proposals/047）× 名詞・動詞
function daily(lang) {
  const out = [], go = (k, f, need) => { if (/^[ -~]+$/.test(f) === (lang === 'en')) out.push([k, f, need, '']); };
  for (const [j, l] of [['お金', 'mopa'], ['時間', 'taima'], ['水', 'jeta'], ['本', 'pupa'], ['友達', 'pulena']]) for (const [k, f, x] of [['もうない', `${j}はもうない。`, 'oleti|naui no'], ['ほとんどない', `${j}がほとんどない。`, 'elumi no'], ['必要ない', `${j}は必要ない。`, 'no nese'], ['しかない', `${j}しかない。`, 'onuli'], ['関係ない', `${j}は関係ない。`, 'no leleja']]) go(k, f, l + ' ' + x);
  for (const [d, m, te, ta, a, l] of [['学校へ行く', '行き', '行って', '行った', '行か', 'iko sukula'], ['本を読む', '読み', '読んで', '読んだ', '読ま', 'loto pupa'], ['車を洗う', '洗い', '洗って', '洗った', '洗わ', 'waso kala'], ['帰る', '帰り', '帰って', '帰った', '帰ら', 'letulo'], ['皿を割る', '割り', '割って', '割った', '割ら', 'pula']])
    for (const [k, f, x] of [['だろうと思う', `彼は${d}だろうと思う。`, 'li omo'], ['ところだった', `彼は${d}ところだった。`, 'li suni pasu'], ['つもりはなかった', `彼は${d}つもりはなかった。`, 'li pasu no'], ['めったに', `彼はめったに${d.replace(/.$/, '')}${a.slice(-1)}ない。`, 'li laleti'], ['なきゃダメ', `${d.replace(/.$/, '')}${a.slice(-1)}なきゃダメだ。`, 'masi'], ['んじゃない', `${d}んじゃないぞ。`, 'no'], ['なんて信じられない', `彼が${d}なんて信じられない。`, 'li pipo no']]) go(k, f, x + ' ' + l.split(' ').map(z => /o$/.test(z) ? z + '|' + z + 'na' : z).join(' '));
  for (const [e, l] of [['drive', 'tulao'], ['read', 'loto'], ['walk', 'wako'], ['sing', 'sino'], ['laugh', 'lapo|lapona'], ['sleep', 'neo']]) { const g = e === 'drive' ? 'driving' : e + 'ing', n = l.split('|')[0] + 'na';
    for (const [k, f, x] of [['tried not to', `He tried not to ${e}.`, 'li pasu ajio ' + n], ['tried to stop', `He tried to stop ${g}.`, 'li pasu tolo sutopona ' + n], ['stopped', `He stopped ${g}.`, 'li pasu sutopo ' + n], ['enjoys', `She enjoys ${g}.`, 'li enuso ' + n], ['any longer', `I can't ${e} any longer.`, 'mi kani no naui ' + l], ['accustomed to', `I am accustomed to ${g}.`, 'mi atijo ' + n]]) go(k, f, x); }
  for (const [e, l] of [['teacher', 'titusa'], ['friend', 'pulena'], ['doctor', 'toka'], ['liar', 'woawa']]) for (const [k, f, x] of [['regard as', `We regard him as a ${e}.`, 'misu lekuko li kasolu'], ['known as', `He is known as a ${e}.`, 'somena mo li kasolu'], ['as if', `She looks as if she were a ${e}.`, 'li simo pio'], ['the one you like', `The ${e} you like is out.`, 'tu laiko ta'], ['mistake for', `I mistook you for a ${e}.`, 'mi pasu misato tu pote']]) go(k, f, x + ' ' + l);
  return out;
}
// 否定・数・相手が落ちない／入れ替わらないこと（docs/proposals/048）× 動詞・名詞
function sense(lang) {
  const out = [], go = (k, f, need) => { if (/^[ -~]+$/.test(f) === (lang === 'en')) out.push([k, f, need, '']); };
  for (const [d, a, l] of [['学校へ行く', '行か', 'ikona sukula'], ['本を読む', '読ま', 'lotona pupa'], ['車を洗う', '洗わ', 'wasona kala'], ['彼に会う', '会わ', 'mitona li'], ['手紙を書く', '書か', 'kakona sita']]) {
    const n = d.replace(/[^をへに]+$/, '') + a;
    for (const [k, f, x] of [['ないことにした', `私は${n}ないことにした。`, 'mi pasu poso no'], ['ないつもり', `私は${n}ないつもりだ。`, 'mi pulao no'], ['ないようにする', `私は${n}ないようにする。`, 'mi ajio']]) go(k, f, x + ' ' + l);
  }
  for (const [d, l] of [['知っている', 'mo'], ['来る', 'komo'], ['笑った', 'lapo pasu'], ['働いている', 'wako|jako|weko|luko|konu']]) for (const [k, s, x] of [['誰もが', '誰もが', 'epule'], ['私たちはみんな', '私たちはみんな', 'epule misu'], ['彼らはみんな', '彼らはみんな', 'epule lisu']]) go(k, `${s}${d}。`, x + ' ' + l);
  for (const [j, l] of [['難しい', 'tipike'], ['正しい', 'kolete'], ['高い', 'ile'], ['危険だ', 'tene']]) for (const [k, f, x] of [['私は〜と思う', `私は${j}と思う。`, 'mi omo pio'], ['あなたは彼が〜と思いますか', `あなたは彼が${j}と思いますか。`, 'tu omo li pio ka'], ['〜と思う？', `これは${j}と思う？`, 'tu omo iliu pio ka']]) go(k, f, x + ' ' + l);
  for (const [n, q] of [[2, 'to'], [3, 'te']]) for (const [a, x, b, y] of [['りんご', 'apa', '卵', 'eka'], ['本', 'pupa', '鉛筆', 'penala|penasu|pesila']]) go('NとNの数', `${a}${n}個と${b}1個を買った。`, 'pasu une|one|wane|ona|e ' + q + ' ' + x);
  for (const [e, l] of [['Tom', 'Tomu'], ['a liar', 'woawa'], ['my friend', 'pulena'], ['a genius', 'sinuta|kunusa|sinija|kasolu']]) for (const [k, f, x] of [['call X Y', `They call him ${e}.`, 'lisu kolo li kasolu'], ['consider X Y', `I consider him ${e}.`, 'mi li kasolu']]) go(k, f, x + ' ' + l);
  for (const [e, l] of [['come', 'komo'], ['go home', 'iko|letulo'], ['ask him', 'asuko li'], ['take a rest', 'lesuno|lesuna']]) go("why don't you V", `Why don't you ${e}?`, 'tu sati ' + l);
  for (const [e, l] of [['them', 'lisu'], ['the books', 'pupa'], ['his friends', 'pulena']]) go('none of', `I know none of ${e}.`, 'mi no mo ' + l);
  return out;
}
// 引用の中の命令・禁止・許可・平叙（docs/proposals/049）× 言う人・相手・動詞
function quoting(lang) {
  const out = [], go = (k, f, need) => { if (/^[ -~]+$/.test(f) === (lang === 'en')) out.push([k, f, need, '']); };
  for (const [s, x] of [['先生', 'titusa'], ['母', 'mama'], ['トム', 'Tomu']]) for (const [r, y] of [['私に', 'mi'], ['彼に', 'li'], ['', '']])
    for (const [d, te, nai, imp, w] of [['走る', '走って', '走ら', '走れ', 'lano'], ['本を読む', '本を読んで', '本を読ま', '本を読め', 'loto pupa'], ['待つ', '待って', '待た', '待て', 'mato'], ['野菜を食べる', '野菜を食べて', '野菜を食べ', '野菜を食べろ', 'ito weja'], ['ここで泳ぐ', 'ここで泳いで', 'ここで泳が', 'ここで泳げ', 'suwimo ili']])
      for (const [k, f, z] of [['てはいけない', `${s}は${r}${te}はいけないと言った。`, 'masi no'], ['てもいい', `${s}は${r}${te}もいいと言った。`, 'kani'], ['なくてもいい', `${s}は${r}${nai}なくてもいいと言った。`, 'no nijo'], ['て', `${s}は${r}${te}と言った。`, 'sati'], ['ないで', `${s}は${r}${nai}ないでと言った。`, 'sati no'], ['てください', `${s}は${r}${te}くださいと頼んだ。`, 'sati tano'], ['命令', `${s}は${r}${imp}と言った。`, 'sati'], ['な', `${s}は${r}${d}なと言った。`, 'sati no']]) go(k, f, 'pasu ' + z + ' ' + x + ' ' + y + ' ' + (z === 'no nijo' ? w.replace(/^\w+/, '$&na') : w) + (/tano/.test(z) ? '' : ' juo'));
  for (const [s, x] of [['彼', 'li'], ['彼女', 'li'], ['母', 'mama'], ['トム', 'Tomu']]) for (const [c, w] of [['雨が降る', 'lena'], ['それは嘘だ', 'lija'], ['時間がない', 'taima no'], ['行かない', 'iko no'], ['疲れた', 'tilete'], ['犬が逃げた', 'tuka pasu']]) for (const [k, v, z] of [['と彼は言った', 'は言った', 'juo pasu'], ['と彼は思う', 'は思う', 'omo']]) go(k, `${c}と${s}${v}。`, z + ' ' + x + ' ' + w);
  for (const [d, w] of [['走る', 'lanona'], ['説明する', 'esupona'], ['手紙を書く', 'kakona sita'], ['謝る', 'apomona']]) for (const [k, f, z] of [['必要はない', `${d}必要はない。`, 'no nijo'], ['必要はなかった', `${d}必要はなかった。`, 'pasu no nijo']]) go(k, f, z + ' ' + w);
  for (const [v, w] of [['go', 'ikona'], ['wait', 'matona'], ['speak', 'tokona'], ['run', 'lanona']]) for (const [k, f, z] of [["didn't have to", `He didn't have to ${v}.`, 'li pasu no nijo'], ["doesn't need to", `He doesn't need to ${v}.`, 'li no nijo'], ['no need', `There is no need to ${v}.`, 'no nijo']]) go(k, f, z + ' ' + w);
  return out;
}
// 大きな数・小数・名詞のない数（docs/proposals/050）× 文の形
function numbers(lang) {
  const out = [];
  const go = (k, f, need) => { if (/^[ -~]+$/.test(f) === (lang === 'en')) out.push([k, f, need, '']); };
  const big = [['100万', 'one million', '1 million', 'pa mimia'], ['350万', '3.5 million', '3.5 million', 'te mimia pe kupulu mipulu'], ['1億', '100 million', '100 million', 'pa kupulu mimia'],
    ['1億2千万', '120 million', '120 million', 'pa kupulu to pulu mimia'], ['80億', '8 billion', '8 billion', 'wa mipulu mimia'], ['1兆', 'one trillion', '1 trillion', 'pa mimia'],
    ['三百万', '3,000,000', '3,000,000', 'te mimia'], ['五千', 'five thousand', '5,000', 'pe mipulu']];
  for (const [j, e, d, w] of big) {
    go('人', j + '人が住んでいる。', w + ' mana lipo');
    go('金', '彼は' + j + '円を払った。', w + ' li pasu pako jena');
    go('約', '約' + j + '人が来た。', w + ' luwi mana pasu komo');
    go('人', 'There are ' + e + ' people.', w + ' mana alo');
    go('金', 'He paid ' + e + ' yen.', w + ' li pasu pako jena');
    go('ドル', 'He paid $' + d + '.', w + ' li pasu pako tokapa');
    go('約', 'About ' + e + ' people came.', w + ' luwi mana pasu komo');
  }
  for (const [n, w] of [['0.5', 'ni pina pe'], ['1.5', 'pa pina pe'], ['3.14', 'te pina pa ku'], ['12.05', 'pa pulu to pina ni pe'], ['38.5', 'te pulu wa pina pe']]) {
    go('小数', '川の幅は' + n + 'メートルだ。', w + ' metela lipa');
    go('小数', '彼は' + n + 'キロ走った。', w + ' kipoma li lano');
    go('小数', '気温は' + n + '度だ。', w + ' temupa tekila');
    go('小数', 'He ran ' + n + ' kilometers.', w + ' kipoma li pasu lano');
    go('小数', 'The box weighs ' + n + ' kilograms.', w + ' kikoka peka wepa');
    go('小数', 'It is ' + n + ' meters long.', w + ' metela lenuma');
  }
  for (const [n, e, w] of [['5', 'five', 'pe'], ['7', 'seven', 'se'], ['12', 'twelve', 'pa pulu to'], ['100', '100', 'pa kupulu']]) {
    go('数だけ', '答えは' + n + 'だ。', w + ' anusa pio');
    go('数だけ', '数は' + n + 'になった。', w + ' numa pasu pekomo');
    go('数だけ', n + 'が好きだ。', w + ' suke');
    go('数だけ', '昨日' + n + '冊読んだ。', w + ' pasu loto jesutea');
    go('数だけ', '私は' + n + '個買った。', w + ' mi pasu puo');
    go('数だけ', 'The answer is ' + e + '.', w + ' anusa pio');
    go('数だけ', 'I bought ' + e + '.', w + ' mi pasu puo');
    go('数だけ', 'My number is ' + n + '.', w + ' mi numa pio');
  }
  for (const [h, m, w] of [['six', 'thirty', 'so minuta te pulu'], ['eight', 'fifteen', 'wa minuta pa pulu pe'], ['ten', 'forty', 'pa pulu minuta ku pulu']]) {
    go('時刻', 'School starts at ' + h + '-' + m + '.', w + ' ula');
    go('時刻', 'He came at ' + h + ' ' + m + '.', w + ' ula');
  }
  for (const [x, w] of [['ten to eight', 'se minuta pe pulu'], ['quarter past nine', 'ja minuta pa pulu pe'], ['twenty after six', 'so minuta to pulu']]) {
    go('時刻', 'It is ' + x + '.', w + ' ula');
    go('時刻', 'He left at ' + x + '.', w + ' ula');
  }
  for (const [a, b, o, p, r, z] of [['2', '3', '足す', 'plus', '5', 'ano pe'], ['10', '6', '引く', 'minus', '4', 'talo ku'], ['3', '4', 'かける', 'times', '12', 'mululo pa pulu to'], ['10', '5', '割る', 'divided by', '2', 'suposo to']]) {
    go('計算', a + o + b + 'は' + r + 'だ。', z);
    go('計算', a + ' ' + p + ' ' + b + ' is ' + r + '.', z);
  }
  return out;
}
// 注意の出ない誤りの直し（docs/proposals/052）× 文の形
function silent(lang) {
  const out = [];
  if (lang === 'en') {
    for (const [s, w] of [['I', 'mi'], ['She', 'li'], ['Tom', 'Tomu']]) {
      const be = s === 'I' ? 'am' : 'is', was = 'was', my = s === 'I' ? 'my' : 'her';
      out.push(['broke', s + ' ' + be + ' broke.', w + ' no oto mopa', '']);
      out.push(['broke', s + ' ' + was + ' broke.', w + ' pasu no oto mopa', '']);
      out.push(['done', s + ' ' + be + ' done with ' + my + ' work.', w + ' pinu pino', '']);
      for (const [o, ow] of [['him', 'li'], ['me', 'mi'], ['them', 'lisu']]) if (!(s === 'I' && o === 'me')) {
        out.push(['rang', s + ' rang ' + o + ' yesterday.', w + ' pasu pono ' + ow, '']);
        out.push(['pick up', s + ' picked ' + o + ' up at the station.', w + ' pasu iko pote welukona ' + ow, '']);
      }
      for (const [n, nw] of [['the TV', 'tipia'], ['the radio', 'lapia']]) out.push(['turn down', s + ' turned down ' + n + '.', nw + ' kue', '']);
      for (const [n, nw] of [['week', 'wika'], ['month', 'monata'], ['day', 'teia']]) out.push(['in a', s + ' will come back in a ' + n + '.', 'inute pa ' + nw, '']);
      for (const [n, nw] of [['dinner', 'tinepa'], ['lunch', 'lunusa'], ['breakfast', 'putika']]) out.push(['make', s + ' made our ' + n + '.', w + ' pasu meko misu ' + nw, '']);
    }
    for (const [n, w] of [['students', 'sutua'], ['people', 'mana'], ['children', 'silupa'], ['shops', 'sopa']]) {
      out.push(['almost all', 'Almost all the ' + n + ' are new.', 'elumi epule ' + w, '']);
      out.push(['almost all', 'Nearly all the ' + n + ' are new.', 'elumi epule ' + w, '']);
      out.push(['a good many', 'A good many ' + n + ' are new.', 'mene ' + w + ' pio nue', '']);
    }
    for (const [n, nw] of [['clock', 'wuta'], ['machine', 'masina'], ['computer', 'koma']]) for (const t of ['The', 'My']) out.push(['broken', t + ' ' + n + ' is broken.', nw + ' sanelo', '']);
    for (const [v, w] of [['cut bread', 'katona pana'], ['make cars', 'mekona'], ['carry water', 'jeta'], ['clean the room', 'kulenona luma']]) out.push(['used to', 'This is used to ' + v + '.', 'somena juso', ''], ['used to', 'This is used to ' + v + '.', w, '']);
    return out;
  }
  for (const [s, w] of [['彼は', 'li'], ['私は', 'mi'], ['トムは', 'Tomu']]) {
    for (const [p, pw] of [['釣りに', 'nisina'], ['学校へ', 'sukula'], ['コンサートに', 'konusa']]) out.push(['いった', s + p + 'いった。', w + ' pasu iko tote ' + pw, '']);
    for (const [g, gw] of [['犬に骨を', 'puna'], ['花に水を', 'jeta'], ['弟に本を', 'pupa']]) out.push(['やる', s + g + 'やった。', w + ' pasu kipo ' + gw, '']);
    for (const a of ['もう少しで', 'もうちょっとで', 'あやうく']) for (const [v, vw] of [['死ぬ', 'taio'], ['川に落ちる', 'pao'], ['電車に乗り遅れる', 'no katuso tulena']]) out.push(['ところだった', s + a + v + 'ところだった。', w + ' noki pasu ' + vw, '']);
    for (const [v, vw] of [['行く', 'ikona'], ['結婚する', 'malona'], ['結婚しない', 'no malona'], ['勉強する', 'sutukona']]) out.push(['決心', s + v + 'と決心した。', w + ' pasu poso ' + vw, '']);
    for (const [n, nw] of [['犬', 'tuka'], ['子供', 'silupa']]) out.push(['面倒', s + n + 'の面倒を見た。', w + ' pasu kelo ' + nw, '']);
  }
  for (const [n, nw] of [['事故', 'akika'], ['地震', 'ijuta'], ['問題', 'pulopa']]) for (const [t, tw] of [['昨日', 'jesutea'], ['日本で', 'atute Sapanu']]) out.push(['起きる', t + n + 'が起きた。', nw + ' pasu apo ' + tw, '']);
  for (const [v, vw] of [['転ばない', 'no tumupo'], ['忘れない', 'no poko'], ['遅れない', 'no'], ['走らない', 'no lano']]) for (const e of ['ように。', 'ようにね。']) out.push(['ないように', v + e, vw, '']);
  for (const [f, fw] of [['夕食', 'tinepa'], ['朝ご飯', 'putika'], ['昼食', 'lunusa']]) for (const e of ['ができています。', 'の準備ができた。', 'はもうできた？']) out.push(['できた', f + e, fw + ' pio lipe', '']);
  for (const [a, aw] of [['忙しい', 'pio wuje'], ['疲れていた', 'pasu pio tilete'], ['雨が降っていた', 'lena pasu konu pao']]) for (const e of ['からだ。', 'からです。', 'からだよ。']) out.push(['からだ', a + e, 'pikosu ' + aw, '']);
  return out;
}
// 〜なくてもいい・don't have to = no nijo + 動名詞（docs/proposals/059）
function noneed(lang) {
  const out = [], V = [['急ぐ', '急が', 'hurry', 'ulona'], ['行く', '行か', 'go', 'ikona'], ['待つ', '待た', 'wait', 'matona'], ['お金を払う', 'お金を払わ', 'pay the money', 'pakona mopa'], ['本を読む', '本を読ま', 'read the book', 'lotona pupa'], ['野菜を食べる', '野菜を食べ', 'eat vegetables', 'itona']];
  if (lang === 'ja') {
    for (const [d, n, , w] of V) {
      for (const e of ['いい。', 'いいです。', 'よい。', 'かまわない。', '大丈夫です。']) out.push(['なくても', n + 'なくても' + e, 'tu no nijo ' + w, '']);
      out.push(['なくて', n + 'なくていいよ。', 'tu no nijo ' + w, ''], ['か', n + 'なくてもいいですか。', 'mi no nijo ' + w + ' ka', ''], ['過去', n + 'なくてもよかった。', 'pasu no nijo ' + w, '']);
      for (const [s, x] of [['私', 'mi'], ['彼', 'li'], ['母', 'mama'], ['トム', 'Tomu']]) out.push(['主語', s + 'は' + n + 'なくてもいい。', x + ' no nijo ' + w, ''], ['と思う', s + 'は' + n + 'なくてもいいと思う。', 'omo', 'no nijo ' + w.split(' ')[0]]);
      out.push(['ので', n + 'なくてもいいので、嬉しい。', 'pikosu no nijo ' + w, ''], ['が', n + 'なくてもいいが、寝る。', 'no nijo ' + w + ' patu', ''], ['人', n + 'なくてもいい人がいる。', 'mana ta li no nijo ' + w + ' alo', ''], ['必要', d + '必要はないですか。', 'no nijo ' + w + ' ka', '']);
    }
    for (const [a, w] of [['高く', 'ile'], ['大きく', 'lase'], ['新しく', 'nue'], ['金持ちで', 'lise'], ['先生で', 'titusa'], ['きれいで', 'kulene']]) out.push(['である', a + 'なくてもいい。', 'no nijo piona ' + w, '']);
    return out;
  }
  for (const [, , e, w] of V) {
    for (const [s, x] of [['I', 'mi'], ['You', 'tu'], ['We', 'misu'], ['Tom and I', '']]) if (x) out.push(["don't have to", s + " don't have to " + e + '.', x + ' no nijo ' + w, ''], ['need not', s + ' need not ' + e + '.', x + ' no nijo ' + w, '']);
    for (const [s, x] of [['He', 'li'], ['Tom', 'Tomu'], ['My mother', 'mi mama']]) out.push(["doesn't have to", s + " doesn't have to " + e + '.', x + ' no nijo ' + w, '']);
    out.push(["didn't have to", "You didn't have to " + e + '.', 'tu pasu no nijo ' + w, ''], ["won't have to", "You won't have to " + e + '.', 'tu putu no nijo ' + w, ''], ['said', "He said I don't have to " + e + '.', 'li pasu juo mi no nijo ' + w, '']);
  }
  for (const [a, w] of [['rich', 'lise'], ['big', 'lase'], ['new', 'nue']]) out.push(['be', "It doesn't have to be " + a + '.', 'li no nijo piona ' + w, '']);
  return out;
}
// もしかすると・〜てほしい・going to V など、注意なしで意味が違っていた形（docs/proposals/060）
function round3(lang) {
  const out = [], go = (k, f, need) => out.push([k, f, need, '']);
  if (lang === 'ja') {
    for (const p of ['もしかすると', 'もしかしたら', 'ひょっとすると', 'ひょっとしたら']) for (const [c, w] of [['雨が降る', 'lena'], ['彼が来る', 'li'], ['先生が知っている', 'titusa']]) go('もしかすると', `${p}${c}かもしれない。`, 'mei ' + w);
    for (const [n, w] of [['トム', 'Tomu'], ['ケン', 'Kenu'], ['ボブ', 'Popu']]) { go('と呼んで', `${n}と呼んでください。`, 'kolo mi kasolu ' + w); go('と呼んでも', `${n}って呼んでもいい？`, 'kolo tu kasolu ' + w + ' ka'); }
    for (const [p, w] of [['学校', 'sukula'], ['病院', 'osa'], ['駅', 'sutea'], ['公園', 'paka']]) go('助詞なし', `今日${p}行くよ。`, 'iko tote ' + w);
    for (const [v, w] of [['来て', 'komona'], ['待って', 'matona'], ['手伝って', 'elupona'], ['ここに残って', 'lemenona ili'], ['窓を開けて', 'apelona winuta'], ['本を読んで', 'lotona pupa']]) for (const e of ['ほしい', 'もらいたい', 'いただきたい']) {
      go('てほしい', `${v}${e}。`, 'wonuto tu tote ' + w); go('にてほしい', `彼に${v}${e}。`, 'wonuto li tote ' + w); go('トムに', `トムに${v}${e}です。`, 'wonuto Tomu tote ' + w); go('てほしいか', `${v}${e}ですか。`, 'wonuto mi tote ka ' + w);
    }
    for (const [n, w] of [['三日', 'te teia'], ['二時間', 'to ula'], ['一週間', 'pa wika'], ['五分', 'pe minuta']]) for (const e of ['したら', 'すれば', 'すると']) go('三日したら', `${n}${e}戻る。`, 'letulo aputi ' + w);
    for (const [n, w] of [['子供', 'silupa'], ['店', 'sopa'], ['町', 'tona'], ['本', 'pupa']]) { go('どのNも', `どの${n}もきれいだ。`, 'epule kulene ' + w); go('どのNにも', `どの${n}にも名前がある。`, 'epule nema alo ' + w); }
    for (const [s, w] of [['春', 'supila'], ['彼', 'li'], ['電車', 'tulena'], ['友達', 'pulena']]) go('やって来る', `${s}がやって来た。`, 'pasu komo ' + w);
    for (const [v, w] of [['薬を飲ま', 'liko metisa'], ['急が', 'ulo'], ['勉強し', 'sutuko'], ['行か', 'iko']]) go('なくては', `${v}なくては。`, 'masi ' + w);
    for (const [n, w] of [['数学', 'masa'], ['英語', 'emula'], ['テニス', 'tenisa'], ['料理', 'kukona']]) { go('得意', `${n}が得意です。`, 'pio sukile atute ' + w); go('苦手', `${n}が苦手です。`, 'pio unise atute ' + w); go('お上手', `${n}、お上手ですね。`, 'pio sukile atute ' + w); }
    for (const [v, w] of [['帽子をかぶって', 'kiona kasa'], ['音楽を聴いて', 'oona musa'], ['公園へ行って', 'ikona paka']]) for (const [x, y] of [['歩く', 'wakona'], ['過ごす', 'penona']]) go('てVのが好き', `母は${v}${x}のが好きだ。`, 'mama laiko e ' + w + ' ' + y);
    for (const [v, w] of [['言って', 'juo'], ['電話して', 'pono'], ['来て', 'komo'], ['手伝って', 'elupo']]) go('てくれればよかった', `${v}くれればよかったのに。`, 'tu sati pasu ' + w);
    for (const [s, x] of [['彼女', 'li'], ['母', 'mama'], ['トム', 'Tomu']]) for (const [v, w] of [['勝つ', 'wino'], ['成功する', 'mukuto'], ['来る', 'komo']]) { go('と信じている', `${s}は${v}と信じている。`, x + ' pipo ' + w); go('ものと確信', `私は${s}が${v}ものと確信している。`, 'mi pipo ' + x + ' ' + w); }
    for (const [v, w] of [['何をする', 'topo wata'], ['どこへ行く', 'iko wela'], ['誰に頼む', 'tano kua']]) for (const [s, x] of [['ジョン', 'Sonu'], ['母', 'mama'], ['彼', 'li']]) go('べきか分からない', `${s}は${v}べきか分からない。`, x + ' no weko sati ka ' + w);
    for (const [n, w] of [['学生', 'sutua'], ['客', 'kesuta'], ['子供', 'silupa']]) go('一人も', `${n}は一人も来なかった。`, 'epule pasu no komo ' + w);
    for (const [v, w] of [['笑わ', 'lapona'], ['泣か', 'kulaiona']]) go('ずにはいられない', `${v}ずにはいられなかった。`, 'kani pasu no alujo ' + w);
    return out;
  }
  for (const [v, w] of [['rest', 'lesuno'], ['fall', 'pao'], ['cook', 'kuko'], ['dance', 'tanuso'], ['walk', 'wako'], ['talk', 'toko']]) for (const [s, x] of [['I am', 'mi'], ['He is', 'li'], ['Tom is', 'Tomu']]) go('going to V', `${s} going to ${v}.`, x + ' putu ' + w);
  for (const [w, x] of [['rain', 'lena'], ['snow', 'sunoa']]) for (const e of ['.', ' tomorrow.', ' soon.']) go('going to rain', `It is going to ${w}${e}`, x + ' putu pao');
  for (const [s, x] of [['The fireman', 'paila'], ['My brother', 'pulata'], ['The girl', 'metana'], ['His father', 'pama']]) for (const [v, w] of [['put the book on the desk', 'puto'], ['cut the bread', 'kato'], ['shut the door', 'kuloso']]) go('三人称 put', `${s} ${v}.`, 'pasu ' + w + ' ' + x);
  for (const [v, w] of [['she walked', 'wako'], ['he worked', 'woko'], ['they danced', 'tanuso']]) go('as = while', `I sang as ${v}.`, 'wailu ' + w);
  for (const [a, w] of [['tired', 'tilete'], ['sick', 'sike'], ['rich', 'lise']]) go('As = because', `As he was ${a}, he went home.`, 'pikosu pio ' + w);
  for (const [v, w] of [['swimming', 'suwama'], ['fishing', 'nisina'], ['shopping', 'sopina'], ['skiing', 'mukia']]) for (const [f, x] of [['He went', 'li pasu iko'], ["Let's go", 'misu iko'], ['I want to go', 'mi wonuto ikona']]) go('go Ving', `${f} ${v}.`, x + ' pote ' + w);
  for (const f of ['Call me.', 'Please call me tomorrow.', 'If you need help, call me.', 'When you arrive, call me.']) go('call me', f, 'pono mi');
  for (const [v, w] of [['stolen the money', 'satilo'], ['broken the window', 'puleko'], ['seen the movie', 'sio'], ['lost his key', 'luso']]) for (const [s, x] of [["He'd", 'pasu pinu'], ["He's", 'pinu'], ["She's already", 'oleti pinu']]) go("'d・'s + 過去分詞", `${s} ${v}.`, 'li ' + x + ' ' + w);
  for (const [a, w] of [['perfect', 'peline'], ['easy', 'ise'], ['a fool', 'wula']]) go('far from', `He is far from ${a}.`, 'enuti no pio ' + w);
  for (const [o, w] of [['a car', 'kala'], ['a dog', 'tuka'], ['money', 'mopa']]) { go('but he does', `I don't have ${o}, but he does.`, 'mi no oto li patu ' + w); go("but I don't", `He has ${o}, but I don't.`, 'li no oto mi patu ' + w); }
  for (const [n, w] of [['book', 'pupa'], ['song', 'soma'], ['teacher', 'titusa']]) go('Why is X loved by', `Why is this ${n} loved by young people?`, 'jowe waia lopo ka ' + w);
  for (const [v, w] of [['come', 'komo'], ['help us', 'elupo'], ['win', 'wino']]) go('think he would', `I think he would ${v}.`, 'mi omo li wutu ' + w);
  for (const [n, w] of [['two hours', 'to ula'], ['three days', 'te teia'], ['a week', 'pa wika']]) { go('been here for', `I have been here for ${n}.`, 'mi alo iliu pupaka ' + w); go('all day', `He was in bed for ${n}.`, 'li pasu alo ' + w); }
  for (const t of ['day', 'night', 'morning']) go('all day', `I was busy all ${t}.`, 'mi pasu pio wuje ose');
  for (const [v, w] of [['laughing', 'lapona'], ['crying', 'kulaiona']]) go("can't help", `I can't help ${v}.`, 'mi kani no sutopo ' + w);
  for (const [v, w] of [['golf', 'nolopa'], ['tennis', 'tenisa']]) go('for me to play', `It is easy for me to play ${v}.`, 'ise pote mi puleona ' + w);
  return out;
}
// 道具の「で」・わけの「で」・分詞で始まる文・数を聞く主語 などで、注意なしで意味が違っていた形（docs/proposals/062）
function round5(lang) {
  const out = [], go = (k, f, need) => out.push([k, f, need, '']);
  if (lang === 'ja') {
    for (const [n, w] of [['鉛筆', 'penusa'], ['ペン', 'pena'], ['ボールペン', 'pena']]) for (const [a, x] of [['名前を書いた', 'kako nema'], ['手紙を書いた', 'kako sita']]) go('道具の「で」', `${n}で${a}。`, 'pasu witute ' + w + ' ' + x);
    for (const [n, w] of [['はさみ', 'sisala'], ['ナイフ', 'naipa']]) for (const [o, x] of [['紙', 'pipa'], ['パン', 'pana'], ['肉', 'mita']]) go('道具の「で」', `彼は${n}で${o}を切った。`, 'li pasu kato witute ' + w + ' ' + x);
    for (const [n, w] of [['人', 'mana'], ['水', 'jeta'], ['本', 'pupa']]) for (const [t, x] of [['部屋', 'luma'], ['箱', 'peka']]) go('でいっぱい', `${t}は${n}でいっぱいだ。`, 'pio pule witute ' + w + ' ' + x);
    for (const [n, w] of [['公園', 'paka'], ['学校', 'sukula'], ['家', 'usa']]) for (const [v, x] of [['手紙を書いた', 'kako sita'], ['本を読んだ', 'loto pupa']]) go('場所の「で」', `彼は${n}で${v}。`, 'li pasu atute ' + w + ' ' + x);
    for (const [n, w] of [['バス', 'puwa'], ['電車', 'tulena']]) go('乗り物の「で」', `${n}で学校に行く。`, 'iko atute sukula ' + w);
    for (const [n, w] of [['雪', 'sunoa'], ['台風', 'tipuma'], ['病気', 'wisisa']]) for (const [v, x] of [['遅れた', 'telo'], ['会議が遅れた', 'telo']]) go('わけの「で」', `${n}で${v}。`, 'pasu pikosu ' + w + ' ' + x);
    for (const [n, w] of [['百円', 'jena'], ['５ドル', 'tokapa']]) for (const [o, x] of [['本', 'pupa'], ['花', 'pulaua']]) go('値段の「で」', `${n}で${o}を買った。`, 'pasu puo pote ' + w + ' ' + x);
    for (const [n, w] of [['日曜日', 'sunuta'], ['冬', 'winapa'], ['夜', 'naita'], ['休みの日', '']]) for (const [v, x] of [['働く', 'woko'], ['走る', 'lano']]) go('日曜日でも', `彼は${n}でも${v}。`, 'li olusi ' + w + ' ' + x);
    for (const [v, x] of [['行こう', 'iko'], ['待とう', 'mato'], ['手伝おう', 'elupo'], ['話そう', 'toko']]) { go('私は行こう', `私は${v}。`, 'mi putu ' + x); go('私たちは行こう', `私たちは${v}。`, 'misu ' + x); }
    for (const [n, w] of [['本', 'pupa'], ['手紙', 'sita'], ['お金', 'mopa']]) go('に…が送られた', `彼女に${n}が送られた。`, 'somena pasu seno tote li ' + w);
    for (const [n, w] of [['健康', 'ilapa'], ['体', '']]) go('に悪い', `お酒は${n}に悪い。`, 'pio male tote ' + w);
    for (const [v, x] of [['食べ', 'ito'], ['寝', 'neo'], ['調べ', '']]) go('てみたら', `${v}てみたら？`, 'sati ka ' + x);
    for (const [n, w] of [['トム', 'Tomu'], ['先生', 'titusa'], ['母', 'mama']]) go('まだ起きている', `${n}はまだ起きている。`, 'no neo ' + w);
    for (const [n, w] of [['石', 'sutona'], ['木', 'wupa'], ['金', '']]) for (const [t, x] of [['橋', 'pumita'], ['箱', 'peka']]) go('でできている', `その${t}は${n}でできている。`, 'somena meko pulomute ' + w + ' ' + x);
    return out;
  }
  for (const [n, w] of [['pencil', 'penusa'], ['pen', 'pena']]) go('with a pen', `He wrote a letter with a ${n}.`, 'li pasu kako sita witute ' + w);
  for (const [v, x] of [['came', 'komo'], ['laughed', 'lapo'], ['died', 'taio'], ['ran', 'lano']]) for (const [n, w] of [['people', 'mana'], ['students', 'sutua'], ['dogs', 'tuka']]) go('How many come', `How many ${n} ${v}?`, 'aua mene pasu ka ' + w + ' ' + x);
  for (const [n, w] of [['window', 'winuta'], ['door', 'tola'], ['cup', 'kapa']]) go('Which was broken', `Which ${n} was broken?`, 'somena pasu ka ' + w);
  for (const [v, x] of [['Seeing', 'sio'], ['Hearing', 'oo']]) for (const [o, y] of [['me', 'mi'], ['the teacher', 'titusa'], ['the dog', 'tuka']]) go('Seeing me,', `${v} ${o}, she ran away.`, 'li pasu esako ' + x + ' ' + y);
  for (const [a, x] of [['tired', 'tilete'], ['sick', 'sike'], ['busy', 'wuje']]) go('Being tired,', `Being ${a}, he stayed home.`, 'pikosu li pasu pio suteo ' + x);
  for (const [v, x] of [['Having finished lunch', 'pino'], ['Having read the book', 'loto'], ['Having written the letter', 'kako']]) go('Having done,', `${v}, he went out.`, 'aputi li pasu tepato ' + x);
  for (const [a, x] of [['famous', 'pamuse'], ['rich', 'lise'], ['strong', 'tulone'], ['happy', 'ape']]) { go('want to become A', `He wants to become ${a}.`, 'li wonuto pekomona ' + x); go('begin to get A', `She began to get ${a}.`, 'li pasu sutato pekomona ' + x); }
  for (const [d, x] of [['Sunday', 'sunuta'], ['Monday', 'moputa']]) for (const [v, y] of [['works', 'woko'], ['swims', 'suwimo']]) go('Even on', `Even on ${d} he ${v}.`, 'li olusi ' + x + ' ' + y);
  for (const [n, w] of [['cancer', 'nanuka'], ['the disease', 'wisisa']]) go('die of', `Her father died of ${n}.`, 'pama pasu taio pikosu ' + w);
  for (const [v, x] of [['go', 'ikona'], ['wait', 'matona'], ['run', 'lanona']]) go('too A to V', `I was too tired to ${v}.`, 'mi tui pasu pio tilete pote ' + x);
  for (const [v, x] of [['wait', 'mato'], ['listen', 'oo'], ['sit down', 'sito']]) go('Just V', `Just ${v}.`, x);
  for (const [m, x] of [['go', 'iko'], ['wait', 'mato']]) go('If ... I will', `If it rains I will ${m}.`, 'ipu lena pao mi putu ' + x);
  return out;
}
// ひらがなの切れ端・強調の文・関係節の動詞・言いかえの表・英語の決まった言い方 などで、訳せないか注意なしで意味が違っていた形（docs/proposals/063）
function round6(lang) {
  const out = [], go = (k, f, need) => out.push([k, f, need, '']);
  if (lang === 'ja') {
    for (const [v, w] of [['帰る', 'letulo'], ['待つ', 'mato'], ['休む', 'lesuno']]) for (const c of ['言った', '頼んだ']) go('Vるよう言う', `父は彼に${v}よう${c}。`, 'pama li ' + w);
    for (const [n, w] of [['時間', 'taima'], ['お金', 'mopa'], ['地図', 'mapa']]) go('がなければ', `${n}がなければ、行けない。`, 'ipu no kani ' + w);
    for (const [n, w] of [['バス', 'puwa'], ['電車', 'tulena'], ['先生', 'titusa']]) go('ほうが', `母は${n}のほうが好きだ。`, 'mama moli ' + w);
    for (const [n, w] of [['トム', 'Tomu'], ['先生', 'titusa'], ['母', 'mama']]) for (const [v, x] of [['窓を割った', 'winuta'], ['本を買った', 'puo pupa']]) go('〜したのは X だ', `${v}のは${n}だ。`, 'pasu ' + w + ' ' + x);
    for (const [n, w] of [['犬', 'tuka'], ['友達', 'pulena'], ['車', 'kala']]) go('に囲まれている', `彼は${n}に囲まれている。`, 'li ' + w);
    for (const [n, w] of [['六十', 'so pulu'], ['八十', 'wa pulu'], ['五十', 'pe pulu']]) go('N歳で死ぬ', `彼は${n}歳で死んだ。`, 'li pasu taio atute ila ' + w);
    for (const [n, w] of [['才能', 'talela'], ['権利', ''], ['能力', '']]) go('〜する才能がある', `彼女には歌う${n}がある。`, 'li pote sinona ' + w);
    for (const [v, w] of [['寝る', 'neona'], ['食べる', 'itona'], ['帰る', 'letulona']]) go('〜する時間だ', `もう${v}時間だ。`, 'pio taima pote ' + w);
    for (const [n, w] of [['先生', 'titusa'], ['友達', 'pulena'], ['医者', 'toka']]) for (const k of ['ずつ']) go('N人ずつ', `${n}が一人ずつ来た。`, 'pasu komo jewuna ' + w);
    for (const [n, w] of [['母', 'mama'], ['先生', 'titusa'], ['トム', 'Tomu']]) go('に見られずに', `${n}に見られずに部屋を出た。`, 'no sio pasu lepo luma ' + w);
    for (const [n, w] of [['風', 'wuna'], ['流れ', '']]) for (const [v, x] of [['歩いた', 'wako'], ['走った', 'lano']]) go('に逆らって', `彼は${n}に逆らって${v}。`, 'li pasu amete ' + x + ' ' + w);
    for (const [k, w] of [['帰国', 'kanuta'], ['就職', ''], ['出産', ''], ['禁煙', '']]) for (const [e, x] of [['した', 'pasu'], ['したい', 'wonuto'], ['しなかった', 'no']]) go('言いかえ（する）', `彼女は${k}${e}。`, 'li ' + x + ' ' + w);
    for (const [k, w] of [['ネコ', 'kata'], ['美人', ''], ['我が家', 'usa'], ['海外', 'kanuta'], ['中古車', 'kala']]) go('言いかえ（名詞）', `これは${k}の写真だ。`, 'iliu popa ' + w);
    for (const [n, w] of [['本', 'pupa'], ['人', 'mana'], ['ごみ', 'tutasa']]) go('だらけ', `部屋は${n}だらけだ。`, 'luma pule witute ' + w);
    for (const [v, w] of [['知っている', 'mo'], ['見た', 'sio']]) go('かのように', `彼はすべてを${v}かのように話す。`, 'kasolu li toko ' + w);
    for (const [n, w] of [['協力', 'kupika'], ['説明', ''], ['招待', '']]) go('いただきありがとう', `ご${n}いただきありがとうございます。`, 'tanako ' + w);
    for (const [n, w] of [['ピアノ', 'niana'], ['テニス', 'tenisa'], ['チェス', '']]) go('みんなで', `みんなで${n === 'ピアノ' ? 'ピアノを弾いた' : n + 'をした'}。`, 'ewa pasu puleo ' + w);
    for (const [n, w] of [['スミス', ''], ['トム', 'Tomu']]) go('名前+あいさつ', `${n}さん、おはようございます。`, w);
    return out;
  }
  for (const [n, w] of [['news', 'nota'], ['water', 'jeta'], ['music', 'musa'], ['advice', '']]) go('This is good N', `This is good ${n}.`, 'iliu pio kute ' + w);
  for (const [n, w] of [['people', 'mana'], ['friends', 'pulena'], ['books', 'pupa']]) go('They are good Ns', `They are good ${n}.`, 'pio kute ' + w);
  for (const [f, w] of [['a lot of fun', ''], ['great fun', '']]) for (const [s, x] of [['The party', 'naluwa'], ['The trip', 'tupipa']]) go('fun', `${s} was ${f}.`, 'pasu pio ' + x);
  for (const [n, w] of [['Tom', 'Tomu'], ['Mary', 'Meali']]) for (const [v, x] of [['speak', 'toko'], ['swim', 'suwimo']]) go('the last person', `${n} never fails to ${v} to me.`.replace(v === 'swim' ? ' to me' : '#', ''), 'aloi ' + w + ' ' + x);
  for (const [p, x] of [['him', 'li'], ['the girl', 'metana'], ['Tom', 'Tomu']]) go('sick of', `I'm sick of ${p}.`, 'mi pio ' + x);
  for (const [w0, w] of [['it is', 'pio'], ['he was', 'pasu pio']]) go('How A S is', `I don't know how old ${w0}.`, 'mi no mo oto wata ila ka');
  for (const [q, w] of [['when', 'wena'], ['where', 'wela'], ['why', 'waia']]) go('asked wh would', `She asked me ${q} he would come.`, 'li pasu asuko mi li putu komo ' + w);
  for (const [q, w] of [['Why he left', 'waia'], ['Where she went', 'wela'], ['Who broke it', 'kua']]) go('is a mystery', `${q} is a mystery.`, 'awa no mo ka ' + w);
  for (const [n, w] of [['drink', 'liko'], ['sleep', 'neo']]) go("It's time", `It's time you went to ${n === 'drink' ? 'work' : 'bed'}.`, 'pio taima ta tu ta');
  for (const [n, w] of [['city', 'sima'], ['lake', 'lama'], ['river', 'lipa']]) go('No other N', `No other ${n} is as big as this.`, 'mosi lase ' + w);
  for (const [a, w] of [['use', 'use'], ['value', ''], ['importance', 'ime']]) { go('of great N', `The book was of great ${a}.`.replace('was', 'is'), 'pupa peli pio ' + w); go('of no N', `The book is of no ${a}.`, 'pupa no pio ' + w); }
  for (const [v, w] of [['reading', 'lotona'], ['seeing', 'siona'], ['buying', 'puona']]) go('worth', `The book is not worth ${v}.`, 'pupa no oto woleta pote ' + w);
  for (const [q, w] of [['Who', 'kua'], ['What', 'wata'], ['Where', 'wela']]) go('on earth', `${q} on earth is that?`, 'ka ' + w);
  for (const [v, w] of [['entered', 'enato'], ['left', ''], ['came', 'komo']]) go('one after another', `The students ${v} one after another.`, 'sutua jewuna ' + w);
  for (const [n, w] of [['the key', 'kia'], ['a taxi', 'takuta'], ['the hotel', '']]) go('hard time', `She had a hard time finding ${n}.`, 'pasu pio tipike pote li painona ' + w);
  for (const [n, w] of [['Paris', 'Pali'], ['school', 'sukula'], ['work', '']]) go('leave for', `He leaves for ${n} tomorrow.`, 'li tote moloa ' + w);
  for (const [a, w] of [['restroom', 'toiwa'], ['backyard', 'kaloma'], ['jail', 'pulia'], ['ferry', 'sipa']]) go('言いかえ（名詞）', `Tom is in the ${a}.`, 'Tomu ' + w);
  for (const [a, w] of [['furious', 'ane'], ['drowsy', 'sulite'], ['astonished', 'sulupe'], ['chubby', 'pake']]) go('言いかえ（形容詞）', `My brother was ${a}.`, 'pulata pasu ' + w);
  for (const [a, w] of [['bring', ''], ['take', '']]) go('turns', `They took turns ${a}ing it.`.replace('takeing', 'taking'), 'lisu pasu jewuna');
  for (const [n, w] of [['Mr. Brown', ''], ['Tom', 'Tomu'], ['Mary', 'Meali']]) go('Hello N', `Hello, ${n}.`, 'kelosu ' + w);
  return out;
}
// 文の入口（There must be・Here comes・ある日・〜のです など）で、注意なしで意味が違っていた形（docs/proposals/061）
function round4(lang) {
  const out = [], go = (k, f, need) => out.push([k, f, need, '']);
  if (lang === 'ja') {
    for (const [n, w] of [['日', 'teia'], ['朝', 'mola'], ['晩', 'ipa'], ['夏の日', 'sumela']]) go('ある日', `ある${n}、彼は出かけた。`, 'li pasu tepato pa ' + w);
    for (const [n, w] of [['村', 'pilama'], ['国', 'kanuta'], ['町', 'tona']]) go('ある村に', `ある${n}に王がいた。`, 'kina pasu alo pa ' + w);
    for (const [n, w] of [['本', 'pupa'], ['車', 'kala'], ['傘', 'umuta'], ['靴', 'sua']]) { go('私のです', `この${n}は私のです。`, 'pio mi sina ' + w); go('誰のですか', `この${n}は誰のですか。`, 'pio kua sina ka ' + w); go('トムのだ', `この${n}はトムのだ。`, 'pio Tomu sina ' + w); }
    for (const [a, w] of [['濡れ', 'wete'], ['乾い', 'tulaie']]) for (const [n, x] of [['靴', 'sua'], ['服', 'kulosa']]) go('濡れた', `${n}が${a}た。`, 'pasu pekomo ' + x);
    for (const [a, w] of [['がっかりし', 'tisape'], ['興奮し', 'ekuse'], ['満足し', 'satase'], ['感動し', 'imame']]) for (const d of ['', 'とても', '大変']) go('興奮した', `彼は${d}${a}た。`, 'li pasu pio ' + w);
    for (const [v, w] of [['考え', 'kanaona'], ['食べ', 'itona'], ['笑わ', 'lapona'], ['泣か', 'kulaiona']]) go('ずにいられない', `${v}ずにはいられない。`, 'kani no alujo ' + w);
    for (const [v, w] of [['来', 'komo'], ['勝ち', 'wino']]) if (v !== '来') go('ますように', `彼が${v}ますように。`, 'opo li ' + w);
    for (const [v, w] of [['泳い', 'suwimo'], ['読ん', 'loto'], ['働い', 'woko'], ['遊ん', 'puleo']]) go('たものだ', `彼は毎日${v}だものだ。`.replace('いだ', v === '働い' ? 'いた' : 'いだ'), 'li opi pasu ' + w);
    for (const [n, w] of [['花', 'pulaua'], ['月', 'muna'], ['声', 'pisa'], ['絵', 'pika']]) go('花がきれい', `その${n}はとてもきれいだ。`, 'peli pio piete ' + w);
    for (const [n, w] of [['部屋', 'luma'], ['水', 'jeta'], ['手', 'ena']]) go('部屋がきれい', `その${n}はとてもきれいだ。`, 'peli pio kulene ' + w);
    for (const [n, w] of [['先生', 'titusa'], ['医者', 'toka'], ['弁護士', '']]) go('をしている', `母は${n}をしている。`, 'mama pio');
    for (const [n, w] of [['本', 'pupa'], ['車', 'kala'], ['家', 'usa']]) go('これが買った', `これが昨日買った${n}です。`, 'iliu pio ta pasu puo ' + w);
    for (const [q, w] of [['なんで', 'waia'], ['どうして', 'waia'], ['なぜ', 'waia']]) for (const [v, x] of [['泣いてる', 'kulaio'], ['怒った', 'ane'], ['行く', 'iko']]) go('なんで〜んだ', `${q}${v}んだ。`, 'ka ' + w + ' ' + x);
    for (const [v, w] of [['行か', 'iko'], ['帰ら', 'letulo'], ['勉強し', 'sutuko'], ['急が', 'ulo']]) go('ないと', `もう${v}ないと。`, 'masi ' + w);
    return out;
  }
  for (const [m, w] of [['must', 'masi'], ['may', 'mei'], ['will', 'putu'], ['can', 'kani'], ['should', 'sati']]) for (const [n, x] of [['a mistake', 'misupa'], ['a reason', 'lisa'], ['a way', 'weia']]) go('There must be', `There ${m} be ${n}.`, w + ' alo ' + x);
  for (const [n, x] of [['a mistake', 'misupa'], ['a problem', 'pulopa'], ['an accident', 'akika']]) { go('There has been', `There has been ${n}.`, 'pinu alo ' + x); go('There must have been', `There must have been ${n}.`, 'masi alo ' + x); }
  for (const [n, x] of [['bus', 'puwa'], ['teacher', 'titusa'], ['train', 'tulena']]) go('Here comes', `Here comes the ${n}.`, 'konu komo ' + x);
  for (const [n, x] of [['book', 'pupa'], ['car', 'kala'], ['umbrella', 'umuta'], ['house', 'usa']]) { for (const [p, y] of [['mine', 'mi'], ['yours', 'tu'], ['ours', 'misu'], ['theirs', 'lisu'], ["Tom's", 'Tomu']]) go('mine', `This ${n} is ${p}.`, 'pio sina ' + y + ' ' + x); go('Whose is', `Whose is this ${n}?`, 'pio kua sina ka ' + x); }
  for (const [n, x] of [['book', 'pupa'], ['car', 'kala'], ['bag', 'teka']]) go('than yours', `My ${n} is bigger than yours.`, 'moli lase tanute tu sina ' + x);
  for (const [v, x] of [['cry', 'kulaiona'], ['laugh', 'lapona'], ['wait', 'matona']]) go('What made', `What made you ${v}?`, 'wata pasu koso tu ka ' + x);
  for (const [v, x] of [['do', 'topona'], ['buy', 'puona'], ['read', 'lotona']]) go('What want O to V', `What do you want me to ${v}?`, 'tu wonuto mi wata ka ' + x);
  for (const [n, x] of [['Tom', 'Tomu'], ['Mary', 'Meali'], ['My sister', 'sula']]) for (const [k, y] of [['Japanese', 'Sapanu'], ['Chinese', 'Kina|Sina']]) go('is Japanese', `Is ${n.replace('My', 'your')} Japanese?`, 'pio mana ka ' + x);
  for (const [n, x] of [['days', 'teia'], ['books', 'pupa'], ['friends', 'pulena']]) { go('a few', `I have a few ${n}.`, 'mi oto sepele ' + x); go('few', `I have few ${n}.`, 'mi oto piue ' + x); }
  for (const [n, x] of [['water', 'jeta'], ['money', 'mopa'], ['time', 'taima']]) { go('little', `He has little ${n}.`, 'li oto piue ' + x); go('a little', `He has a little ${n}.`, 'li oto sumole ' + x); }
  for (const [n, x] of [['plane', 'palana'], ['flight', 'mulita']]) go('take off', `The ${n} took off at nine.`, 'pasu tepato ula ja ' + x);
  for (const [n, x] of [['hat', 'kasa'], ['coat', 'kuta'], ['shoes', 'sua']]) go('take off', `He took off his ${n}.`, 'li pasu unapo ' + x);
  for (const [o, x] of [['me', 'mi'], ['her', 'li'], ['Tom', 'Tomu']]) { go('kept waiting', `He kept ${o} waiting.`, 'pasu koso matona ' + x); go('leave alone', `Leave ${o} alone.`, 'no tipupo ' + x); }
  for (const [n, x] of [['bag', 'teka'], ['car', 'kala'], ['watch', 'wuta']]) go('had stolen', `Tom had his ${n} stolen.`, 'somena pasu satilo Tomu ' + x);
  for (const [s, x] of [['I', 'mi'], ['She', 'li'], ['Tom', 'Tomu']]) go('on my own', `${s} did it on ${s === 'I' ? 'my' : s === 'She' ? 'her' : 'his'} own.`, 'aloni pasu topo ' + x);
  for (const [n, x] of [['road', 'loka'], ['street', 'sutala'], ['river', 'lipa']]) go('ran across', `The dog ran across the ${n}.`, 'tuka pasu kulupo ' + x);
  for (const [v, x] of [['wait', 'matona'], ['work', 'wokona'], ['sleep', 'neona']]) go('All you have to do', `All you have to do is ${v}.`, 'tu onuli nijo ' + x);
  return out;
}
// 〜したいこと・好きだが嫌いだ・2週間で・whether と matter・order・found O ADJ（docs/proposals/058）
function round2(lang) {
  const out = [];
  if (lang === 'ja') {
    for (const [n, w, v] of [['映画', 'mupa', [['見', 'siona']]], ['本', 'pupa', [['読み', 'lotona'], ['買い', 'puona']]], ['料理', 'kukona', [['食べ', 'itona'], ['作り', 'mekona']]], ['こと', 'sina', [['話し', 'tokona'], ['言い', 'juona'], ['聞き', 'asukona'], ['し', 'topona']]]])
      for (const [st, vw] of v) for (const [t, neg] of [['たい', 'wonuto '], ['たくない', 'no wonuto ']]) {
        if (n === 'こと' && neg !== 'wonuto ') continue;
        out.push(['〜たいN', st + t + n + 'がある。', w + ' ta ' + neg + vw + ' ta alo', '']);
        out.push(['Sが〜たいN', '私が' + st + t + n + 'がある。', w + ' ta mi ' + neg + vw + ' ta alo', '']);
      }
    for (const [n, w] of [['犬', 'tuka'], ['肉', 'mita'], ['音楽', 'musa']]) for (const [a, aw] of [['彼', 'li'], ['父', 'pama'], ['トム', 'Tomu']]) for (const [b, bw] of [['私', 'mi'], ['妻', 'waipa'], ['母', 'mama']]) for (const c of ['だが、', 'ですが、', 'だけど、']) out.push(['好き・嫌い', a + 'は' + n + 'が好き' + c + b + 'は嫌いだ。', aw + ' laiko ' + w + ' patu ' + bw + ' amo ' + w, '']);
    for (const [n, w] of [['三日', 'te teia'], ['2週間', 'to wika'], ['一時間', 'pa ula'], ['10分', 'pa pulu minuta']]) for (const [v, vw] of [['やってください。', 'pilisu topo'], ['終わった。', 'pasu pino'], ['読んだ。', 'pasu loto'], ['作ります。', 'meko']]) out.push(['期限の で', n + 'で' + v, vw + ' inute ' + w, '']);
    for (const [st, w] of [['旅行が楽しい', 'tupipa pio enuke'], ['雪が降らない', 'sunoa no pao'], ['お父さんが元気だ', 'pama pio miwe'], ['天気がいい', 'weta pio kute']]) for (const e of ['といいね。', 'といいですね。']) out.push(['といいね', st + e, 'opo ' + w, '']);
    for (const [a, w] of [['きれいだ', 'kulene|piete'], ['正しい', 'kolete'], ['簡単だ', 'ise']]) { out.push(['私も', '私も' + a + 'と思う。', 'mi olusi omo pio ' + w, '']); for (const [b, bw] of [['父', 'pama'], ['母', 'mama'], ['トム', 'Tomu']]) out.push(['と思っている', b + 'は' + a + 'と思っている。', bw + ' konu omo pio ' + w, '']); }
    return out;
  }
  for (const [o, w] of [['with him', 'li'], ['with Tom', 'Tomu'], ['with my car', 'mi kala']]) { out.push(['matter', 'Something is the matter ' + o + '.', 'sema pasu apo tote ' + w, '']); out.push(['matter?', 'Is anything the matter ' + o + '?', 'sema pasu apo tote ' + w + ' ka', '']); }
  for (const [n, w] of [['a pizza', 'nisa'], ['two books', 'to pupa'], ['some soup', 'suma'], ['a new car', 'nue kala']]) { out.push(['order N', 'I ordered ' + n + '.', 'mi pasu meko oleja pote', w.split(' ').pop()]); out.push(['order N', 'She wants to order ' + n + '.', 'li wonuto mekona oleja pote', w.split(' ').pop()]); }
  for (const [o, w] of [['me', 'mi'], ['him', 'li'], ['them', 'lisu']]) out.push(['order to', 'She ordered ' + o + ' to go.', 'li pasu olo ' + w + ' sati iko', '']);
  for (const [o, w] of [['the book', 'pupa'], ['the question', 'kuwea'], ['his car', 'li kala'], ['him', 'li']]) for (const [a, aw] of [['difficult', 'tipike'], ['good', 'kute'], ['very old', 'ole'], ['beautiful', 'piete']]) out.push(['found O ADJ', 'I found ' + o + ' ' + a + '.', 'mi pasu paino ' + w, 'pasu ' + aw]);
  for (const [c, w] of [['he comes', 'li komo'], ['you are late', 'tu pio jame'], ['Tom likes it', 'Tomu laiko li'], ['she can swim', 'li kani suwimo']]) {
    out.push(['whether', "It doesn't matter whether " + c + '.', w + ' ka no pio ime', '']); out.push(['whether', "It doesn't matter whether " + c + ' or not.', w + ' ka no pio ime', '']);
    out.push(['whether', 'Whether ' + c + ' is important.', w + ' ka pio ime', '']); out.push(['whether', 'Whether ' + c + ' or not is not important.', w + ' ka no pio ime', '']);
  }
  return out;
}
// 数の付いた名詞の並び・N本の〜（docs/proposals/057）
function counted() {
  const out = [], A = [['車', '台', 'kala'], ['犬', '匹', 'tuka'], ['大人', '人', 'atupa'], ['りんご', '個', 'apa'], ['本', '冊', 'pupa'], ['ペン', '本', 'pena']], B = [['バイク', '台', 'jotola'], ['猫', '匹', 'kata'], ['子供', '人', 'silupa'], ['みかん', '個', 'mika'], ['鉛筆', '本', 'penusa']], K = [['1', 'pa'], ['2', 'to'], ['三', 'te']];
  for (const [n, c, w] of A) {
    for (const [k, kw] of K) { out.push(['Nの', k + c + 'の' + n + 'を買った。', 'pasu puo ' + kw + ' ' + w, '']); }
    for (const [n2, c2, w2] of B) for (const [k, kw, j, jw] of [['2', 'to', '1', 'pa'], ['1', 'pa', '三', 'te']]) {
      out.push(['並び', n + k + c + 'と' + n2 + j + c2, kw + ' ' + w + ' e ' + jw + ' ' + w2, '']);
      out.push(['ください', n + k + c + 'と' + n2 + j + c2 + 'ください。', 'pilisu eno ' + kw + ' ' + w + ' e ' + jw + ' ' + w2 + ' tote mi', '']);
    }
  }
  return out;
}
// 品物の 高い・両方が関係節の比べる文・並んだ動詞の のを見た／のを手伝った（docs/proposals/056）
function seenrel() {
  const out = [], N = [['車', 'kala'], ['本', 'pupa'], ['時計', 'wuta'], ['服', 'kulosa']];
  for (const [n, w] of N) {
    for (const [t, tw] of [['高い', 'pio ekepe'], ['高かった', 'pasu pio ekepe'], ['高くない', 'no pio ekepe'], ['高すぎる', 'tui pio ekepe'], ['私の' + n + 'より高い', 'pio moli ekepe tanute mi ' + w]]) out.push(['高い', 'この' + n + 'は' + t + '。', 'iliu ' + w + ' ' + tw, '']);
    out.push(['高い', '高い' + n + 'を買った。', 'pasu puo ekepe ' + w, '']);
    for (const [a, aw, b, bw] of [['彼', 'li', '私', 'mi'], ['トム', 'Tomu', '母', 'mama']]) for (const [c, x, y] of [['より古い', 'pio moli ole tanute', ''], ['ほど古くない', 'no pio seme ole tote', ''], ['と同じくらい古い', 'pio seme ole tote', '']]) out.push(['関係節×比べる', a + 'が買った' + n + 'は' + b + 'が買った' + n + c + '。', w + ' ta ' + aw + ' pasu puo ta ' + x + ' ' + w + ' ta ' + bw + ' pasu puo ta', '']);
  }
  for (const [a, w] of [['山', 'mota'], ['建物', 'nuila']]) out.push(['高い', 'この' + a + 'は高い。', 'iliu ' + w + ' pio ile', '']);
  for (const [a, w] of [['彼', 'li'], ['母', 'mama'], ['子供', 'silupa']]) {
    for (const [p, q, x, y] of [['歌いながら', '踊る', 'sino', 'tanuso'], ['泣きながら', '歩く', 'kulaio', 'wako'], ['食べながら', '話す', 'ito', 'toko']]) out.push(['ながら×見た', a + 'が' + p + q + 'のを見た。', 'pasu sio ' + w + ' ' + x + ' e ' + w + ' ' + y, '']);
    for (const [p, q, x, y] of [['料理して', '掃除する', 'kukona', 'kulenona'], ['歌って', '踊る', 'sinona', 'tanusona']]) out.push(['手伝った', '私は' + a + 'が' + p + q + 'のを手伝った。', 'mi pasu elupo ' + w + ' pote ' + x + ' e mi pasu elupo ' + w + ' pote ' + y, '']);
    out.push(['手伝った', a + 'が料理するのを手伝った。', 'pasu elupo ' + w + ' pote kukona', '']);
  }
  return out;
}
// 〜をありがとう・〜おめでとう・よく＝しばしば・〜がち・時代遅れ（docs/proposals/055）
function reword() {
  const out = [];
  for (const [n, w] of [['お電話', 'tela'], ['手紙を', 'sita'], ['アドバイスを', 'atena'], ['花を', 'pulaua']]) for (const e of ['ありがとう。', 'ありがとうございます。', 'ありがとうございました。']) out.push(['ありがとう', n + e, 'mi tanako tu pote ' + w, '']);
  for (const [n, w] of [['みんな', 'ewa'], ['トム', 'Tomu'], ['先生', 'titusa'], ['お母さん、', 'mama']]) for (const [e, ew] of [['ありがとう。', 'tanako'], ['おめでとうございます。', 'selepo']]) out.push(['呼びかけ', n + e, w + ' mi ' + ew + ' tu', '']);
  for (const [n, w] of [['ご結婚', 'malona'], ['ご婚約', 'onaja'], ['合格', 'pasona']]) for (const e of ['おめでとう。', 'おめでとうございます。']) out.push(['おめでとう', n + e, 'mi selepo tu pote ' + w, '']);
  for (const [s, w] of [['彼は', 'li'], ['私は', 'mi'], ['トムは', 'Tomu']]) {
    for (const [v, vw] of [['コーヒーを飲む', 'liko kupa'], ['テレビを見る', 'sio tipia'], ['その公園へ行く', 'iko tote teliu paka'], ['本を読みます', 'loto pupa']]) out.push(['よく', s + 'よく' + v + '。', w + ' opi ' + vw, '']);
    out.push(['がち', s + '遅れがちだ。', w + ' opi telo', '']); out.push(['がち', s + 'それを忘れがちである。', w + ' opi poko', '']);
    out.push(['早起き', s + '早起きする。', w + ' ewi oko', '']); out.push(['皿洗い', s + '皿洗いをした。', w + ' pasu waso pula', '']);
    out.push(['当地', s + '当地に住んでいる。', w + ' lipo atute ili', '']); out.push(['いとこ', s + '医者でない。', w + ' no pio', '']);
  }
  for (const [n, w] of [['この服', 'iliu kulosa'], ['その言葉', 'teliu wota']]) for (const k of ['時代', '流行']) out.push(['遅れ', n + 'は' + k + '遅れだ。', w + ' pio ole', '']);
  for (const [n, w] of [['1時間', 'pa ula'], ['二時間', 'to ula']]) for (const e of ['待った。', 'しか待たなかった。']) out.push(['たった', 'たった' + n + e, 'onuli pasu mato ' + w, '']);
  return out;
}
// 引用が2重の文・N倍の〜さ・N割引き・文頭の過去分詞（docs/proposals/054）
function nested(lang) {
  const out = [];
  if (lang === 'en') {
    for (const [p, n, w] of [['Boiled', 'eggs', 'eka ta somena pasu poiwo ta'], ['Fried', 'fish', 'tosa ta somena pasu putilo ta'], ['Broken', 'glass', 'kalasa ta somena pasu puleko ta'], ['Stolen', 'money', 'mopa ta somena pasu satilo ta'], ['Fallen', 'leaves', 'lika ta li pasu pao']]) {
      const be = /s$/.test(n) && n !== 'glass' ? 'are' : 'is', was = be === 'are' ? 'were' : 'was';
      out.push(['文頭', p + ' ' + n + ' ' + be + ' good.', w + ' pio kute', '']);
      out.push(['文頭', p + ' ' + n + ' ' + was + ' not good.', w + ' pasu no pio kute', '']);
      out.push(['文頭', p + ' ' + n + ' will be expensive.', w + ' putu pio ekepe', '']);
    }
    for (const [p, n, w] of [['fried', 'potatoes', 'potata ta somena pasu putilo ta'], ['broken', 'chairs', 'sila ta somena pasu puleko ta'], ['stolen', 'cars', 'kala ta somena pasu satilo ta']]) for (const d of ['These', 'Those']) out.push(['These', d + ' ' + p + ' ' + n + ' are new.', w + ' pio nue', '']);
    return out;
  }
  for (const [s, w, p] of [['トムは', 'Tomu', 'li'], ['私は', 'mi', 'mi'], ['彼らは', 'lisu', 'lisu'], ['', '', '']])
    for (const [c, cw] of [['メアリーが来る', 'Meali komo'], ['彼が正しい', 'li pio kolete'], ['雨が降らない', 'lena no pao'], ['メアリーが忙しい', 'Meali pio wuje']])
      for (const [a, aw] of [['思った', 'pasu omo'], ['思う', 'omo'], ['聞いた', 'pasu oo']])
        out.push(['2重', s + c + 'と' + a + 'と言った。', [w, 'pasu juo', p, aw, cw].join(' '), '']);
  for (const [n, nw] of [['2倍', 'to taima'], ['三倍', 'te taima'], ['10倍', 'pa pulu taima']]) for (const [h, hw] of [['大きさ', 'lase'], ['長さ', 'lote'], ['広さ', 'wite'], ['重さ', 'ipe'], ['値段', 'ekepe']]) out.push(['倍', 'この箱はあの箱の' + n + 'の' + h + 'だ。', 'iliu peka pio ' + nw + ' seme ' + hw + ' tote teliu peka', '']);
  for (const [d, w] of [['1割', 'pa pulu pepuka'], ['二割', 'to pulu pepuka'], ['30パーセント', 'te pulu pepuka']]) for (const e of ['引きで買った。', '引きで本を買った。']) out.push(['割引き', d + e, w + ' tiwuka', '']);
  return out;
}
// 名詞を前から飾る動詞の形・引用の中の理由と条件（docs/proposals/051）× 文の形
function attributes(lang) {
  const out = [];
  if (lang === 'en') {
    const rows = [['sleeping', 'baby', 'pepa ta li neo'], ['running', 'man', 'mata ta li lano'], ['crying', 'child', 'silupa ta li kulaio'], ['broken', 'window', 'winuta ta somena pasu puleko ta'],
      ['stolen', 'car', 'kala ta somena pasu satilo ta'], ['burning', 'house', 'usa ta li pupuno'], ['escaped', 'prisoner', 'numima ta li pasu esako'], ['waiting', 'room', 'matona luma'], ['washing', 'machine', 'lonuna masina'], ['walking', 'stick', 'wakona setika']];
    for (const [v, n, w] of rows) for (const d of ['The', 'My', 'This']) {
      const f = d + ' ' + v + ' ' + n, g = f.toLowerCase();
      out.push([v, f + ' is big.', w + ' pio lase', '']);
      out.push([v, 'I saw ' + g + '.', 'pasu sio ' + w, '']);
      out.push([v, 'He looked at ' + g + '.', w, '']);
      out.push([v, 'Is ' + g + ' big?', w + ' pio lase ka', '']);
    }
    return out;
  }
  const subs = [['忙しいから', 'pikosu pio wuje'], ['寒いので', 'pikosu pio kole'], ['雨が降れば', 'ipu lena pao'], ['雨が降ると', 'wenute lena pao'], ['時間がないから', 'pikosu taima no alo'], ['バスが遅れたら', 'puwa']];
  const mains = [['彼は来ない', 'li no komo'], ['行けない', 'kani no iko'], ['人は困る', 'mana'], ['道が濡れる', 'loka pekomo wete']];
  const says = [['と思う', 'omo'], ['と思った', 'pasu omo'], ['と言った', 'pasu juo'], ['と聞いた', 'pasu oo']];
  for (const [s, sw] of subs) for (const [m, mw] of mains) for (const [q, qw] of says) out.push(['引用' + q, s + m + q + '。', [qw, mw, sw].join(' '), '']);
  for (const [v, w] of [['彼が来た', 'li komo'], ['彼が笑う', 'li lapo'], ['合格した', 'paso'], ['彼女が英語を話す', 'li toko emula']]) for (const f of ['驚いた', 'がっかりした', '感心した']) out.push(['のに', v + 'のに' + f + '。', 'pikosu ' + w, '']);
  return out;
}
const ALL = { 'words-en': () => wordList('en'), 'words-ja': () => wordList('ja'), 'verbs-en': verbsEn, 'verbs-ja': verbsJa, 'patterns-en': () => PE, 'patterns-ja': () => PJ, 'adj-en': () => adjList('en'), 'adj-ja': () => adjList('ja'),
  'adjunct-en': adjunctEn, 'adjunct-ja': adjunctJa, 'clause-en': clauseEn, 'clause-ja': clauseJa, 'rel-en': relEn, 'rel-ja': relJa, 'voice-en': voiceEn, 'voice-ja': voiceJa, 'benefit-ja': benefitJa, 'ask-en': () => askCompare('en'), 'ask-ja': () => askCompare('ja'), 'whose-en': () => partOf('en'), 'whose-ja': () => partOf('ja'), 'wh-en': () => whInside('en'), 'wh-ja': () => whInside('ja'), 'polite-en': () => politeFocus('en'), 'polite-ja': () => politeFocus('ja'), 'coord-en': () => coordVerbs('en'), 'coord-ja': () => coordVerbs('ja'), 'question-en': () => asking('en'), 'question-ja': () => asking('ja'), 'time-en': () => timeWords('en'), 'time-ja': () => timeWords('ja'), 'short-en': () => shortAnswers('en'), 'short-ja': () => shortAnswers('ja'), 'imp-en': imperatives, 'number-en': () => numbered('en'), 'number-ja': () => numbered('ja'), 'than-en': () => compared('en'), 'than-ja': () => compared('ja'), 'fact-en': () => factual('en'), 'fact-ja': () => factual('ja'), 'share-en': () => sharing('en'), 'share-ja': () => sharing('ja'), 'grant-ja': granting, 'amount-en': () => amounts('en'), 'amount-ja': () => amounts('ja'), 'daily-en': () => daily('en'), 'daily-ja': () => daily('ja'), 'sense-en': () => sense('en'), 'sense-ja': () => sense('ja'), 'quote-en': () => quoting('en'), 'quote-ja': () => quoting('ja'), 'num-en': () => numbers('en'), 'num-ja': () => numbers('ja'), 'attr-en': () => attributes('en'), 'attr-ja': () => attributes('ja'), 'silent-en': () => silent('en'), 'silent-ja': () => silent('ja'), 'nest-en': () => nested('en'), 'nest-ja': () => nested('ja'), 'reword-ja': () => reword(), 'seenrel-ja': () => seenrel(), 'counted-ja': () => counted(), 'round2-en': () => round2('en'), 'round2-ja': () => round2('ja'), 'noneed-en': () => noneed('en'), 'round6-en': () => round6('en'), 'round6-ja': () => round6('ja'), 'round5-en': () => round5('en'), 'round5-ja': () => round5('ja'), 'round4-en': () => round4('en'), 'round4-ja': () => round4('ja'), 'round3-ja': () => round3('ja'), 'round3-en': () => round3('en'), 'noneed-ja': () => noneed('ja') };
const pick = process.argv[2];
if (pick && !ALL[pick]) { console.error('使い方: node tools/grid_check.js [' + Object.keys(ALL).join('|') + '] [件数]'); process.exit(1); }
(pick ? [pick] : Object.keys(ALL)).forEach(k => run(k, ALL[k](), pick ? parseInt(process.argv[3] || '3', 10) : 0));
