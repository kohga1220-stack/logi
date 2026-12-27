// 活用と文末の形の総当たり（docs/proposals/064）
//   node tools/forms_grid.js            3つの表を全部調べる。目安を超えて訳せない形が増えたら終了コード 1
//   node tools/forms_grid.js ja|adj|en  1つだけ
//   node tools/forms_grid.js ja 食べる / en eat   その語の訳を全部出す
// 調べるのは「訳せたか・語が落ちていないか」だけで、意味が正しいかは見ていない（点検は docs/review/）。
'use strict';
const path = require('path');
const R = process.env.REPO || path.join(__dirname, '..');
const T = require(R + '/web/translator.js').createTranslator(require(R + '/web/lexicon.js'));
const part = process.argv[2] || '', word = process.argv[3];
// 今も訳せない形の数。検査の文じたいが不自然なもの（「彼は行くと。」の類）を含む
const LIMIT = { ja: 3, adj: 2, en: 0 };
const result = {};

// 日本語の動詞の活用と文末の形
if (!part || part === 'ja') result.ja = (function () {
const V={食べる:['食べ','食べ','食べて','食べた','食べれ','食べよう','食べられ','食べられ','食べさせ','ito'],行く:['行か','行き','行って','行った','行け','行こう','行け','行かれ','行かせ','iko'],話す:['話さ','話し','話して','話した','話せ','話そう','話せ','話され','話させ','toko'],読む:['読ま','読み','読んで','読んだ','読め','読もう','読め','読まれ','読ませ','loto'],見る:['見','見','見て','見た','見れ','見よう','見られ','見られ','見させ','sio'],勉強する:['勉強し','勉強し','勉強して','勉強した','勉強すれ','勉強しよう','勉強でき','勉強され','勉強させ','sutuko'],買う:['買わ','買い','買って','買った','買え','買おう','買え','買われ','買わせ','puo'],待つ:['待た','待ち','待って','待った','待て','待とう','待て','待たれ','待たせ','mato']};
const F=[];const add=(n,f)=>F.push([n,f]);
// a:未然 i:連用 e:て t:た b:仮定 o:意向 p:可能 s:使役 d:辞書
`d a+ない t a+なかった i+ます i+ません i+ました i+ませんでした i+たい i+たくない i+たかった i+たくなかった i+たいです i+たくないです i+たかったです i+たがる i+たがっている
p+る p+ない p+た p+なかった p+ます p+ません p+ました p+ませんでした p+るようになった p+なくなった d+ことができる d+ことができない d+ことができた d+ことができなかった d+ことができます d+ことができません d+ことができました
a+なければならない a+なければいけない a+なくてはならない a+なくちゃ a+なきゃ a+なければなりません a+なければならなかった a+ないといけない d+べきだ d+べきではない d+べきだった d+必要がある d+必要はない a+なくてもいい a+なくてもよかった e+もいい e+はいけない e+もかまわない e+はだめだ
e+いる e+いない e+いた e+いなかった e+います e+いません e+いました e+いませんでした e+る e+た e+ない e+しまった e+しまう e+おく e+おいた e+みる e+みた e+みたい e+ある e+くれた e+くれる e+くれない e+くれなかった e+もらった e+もらう e+もらえなかった e+あげた e+ほしい e+ほしかった e+ほしくない e+ください e+くれ e+くれませんか e+いただけますか
o o+とした o+としている o+と思う o+と思った o+と思っている i+ましょう i+ましょうか i+ませんか a+ない?
i+始める i+始めた i+続ける i+続けた i+終わった i+終える i+すぎた i+すぎる i+やすい i+にくい i+方 i+ながら i+そうだ i+そうになった
d+つもりだ d+つもりだった d+つもりはない d+予定だ d+だろう d+でしょう d+かもしれない d+かもしれません d+はずだ d+はずがない d+に違いない d+らしい d+ようだ d+そうだ d+ところだ t+ところだ t+ばかりだ t+ことがある t+ことがない t+ことはない d+ことがある d+ことにした d+ことになった d+ことになっている d+ようにしている d+ようになった a+ないようにする
t+だろう t+かもしれない t+はずだ t+に違いない t+らしい t+ようだ t+そうだ t+方がいい a+ない方がいい t+方がよかった a+なかったかもしれない a+ないだろう a+ないかもしれない a+ないでしょう a+ないらしい a+なかっただろう a+なかったらしい
i+なさい d+な a+ないで a+ないでください a+ないでくれ e+ね
d+のは楽しい d+のが好きだ d+のをやめた d+のを忘れた i+に行く i+に行った i+に来た d+ために起きた d+ように言った a+ないように言った
t+ら嬉しい e+よかった a+なくてよかった b+ばよかった t+らいい a+なければよかった a+ずにはいられない d+しかない d+だけだ e+ばかりいる e+からだ
s+る s+た s+ない s+なかった s+ます s+ました s+られた s+てくれた s+てください s+ないで
d+んだ d+んです t+んだ t+んです a+ないんだ a+なかったんです d+の? t+の? d+か t+か a+ないか i+ますか i+ましたか i+ませんでしたか d+よね t+よね`.split(/\s+/).forEach(f=>add(f,f));
const K={a:0,i:1,e:2,t:3,b:4,o:5,p:6,u:7,s:8};let bad=0;const only=word;
for(const [n] of F){const m=/^(\w)\+?(.*)$/.exec(n);const fails=[];for(const d in V){const v=V[d];const st=m[1]==='d'?d:v[K[m[1]]];const q=m[2]==='?';let x='彼は'+st+m[2].replace('?','')+(/\?|か$/.test(m[2])?'？':'。');
 if(/ように言/.test(x))x='私に'+st+m[2]+'。';const r=T.translate(x);const w=v[9];if(!r.logi||/\[/.test(r.logi)||r.unknown&&r.unknown.length||r.notes.some(z=>/入れられ|解析|否定/.test(z))||!new RegExp('\\b'+w+'(na)?\\b').test(r.logi))fails.push(x+' → '+r.logi+(r.notes.length?' ※'+r.notes.join('/').slice(0,40):''));}
 if(fails.length){bad++;console.log(n+' ('+fails.length+'/8)  '+fails.slice(0,only?8:2).join('  |  '));}}
return [F.length, bad];
}());

// 日本語の形容詞・形容動詞・名詞の文
if (!part || part === 'adj') result.adj = (function () {
const A={暑い:'今日は',高い:'その本は',良い:'彼は',忙しい:'彼は',難しい:'その問題は'},N={静か:'この町は',元気:'彼は',親切:'彼は',有名:'その町は'},M={先生:'彼は',学生:'彼は',日本人:'彼は',休み:'今日は'};
const fa=`い。 くない。 かった。 くなかった。 いです。 くないです。 かったです。 くなかったです。 くありません。 くありませんでした。 くなる。 くなった。 くなってきた。 くなるだろう。 いだろう。 いでしょう。 かっただろう。 いかもしれない。 くないかもしれない。 いに違いない。 いはずだ。 いらしい。 いようだ。 いみたいだ。 いそうだ。 すぎる。 すぎた。 すぎない。 くてもいい。 くて困る。 いと思う。 くないと思う。 いと思った。 いとは思わない。 いですか？ くないですか？ かったですか？ い？ くない？ いの？ いんだ。 いんです。 かったんです。 いね。 いよ。 いから嬉しい。 いので帰った。 いけど好きだ。 いのに行った。 ければ行く。 かったら行く。 いなら行く。 いとき嬉しい。 いほどいい。 いことは分かっている。 く見える。 く感じる。 いままだ。 いわけではない。 いとは限らない。 くはない。 いし便利だ。 くするつもりだ。 くない方がいい。 い方がいい。 くなければならない。 くても行く。 いかどうか分からない。 いって聞いた。 いと言った。 いそうですね。`.split(/\s+/);
const fn=`だ。 ではない。 じゃない。 だった。 ではなかった。 じゃなかった。 です。 ではありません。 じゃありません。 でした。 ではありませんでした。 じゃないです。 になる。 になった。 になりました。 になるだろう。 だろう。 でしょう。 だっただろう。 かもしれない。 ではないかもしれない。 だったかもしれない。 に違いない。 のはずだ。 らしい。 のようだ。 みたいだ。 だそうだ。 だったそうだ。 だと思う。 ではないと思う。 じゃないと思う。 だと思った。 だとは思わない。 ですか？ ではないですか？ じゃないの？ でしたか？ なの？ なんだ。 なんです。 だったんです。 だね。 だよ。 だから嬉しい。 なので帰った。 だけど好きだ。 なのに行った。 なら行く。 だったら行く。 のとき嬉しい。 に見える。 のままだ。 というわけではない。 とは限らない。 だし便利だ。 でなければならない。 でも行く。 かどうか分からない。 だって聞いた。 だと言った。 だということを知っている。 であることを知っている。 であるべきだ。 でいてほしい。 でいてください。`.split(/\s+/);
let bad=0,n=0;function run(o,forms,cut,na){for(const f of forms){const fl=[];for(const k in o){let g=f;if(na)g=g.replace(/^の(?=はず|よう|とき|まま)/,'な');let x=o[k]+(cut?k.slice(0,-1):k)+g;const r=T.translate(x);n++;if(!r.logi||/\[/.test(r.logi)||(r.notes||[]).some(z=>/入れられ|解析|否定|未対応/.test(z)))fl.push(x+' → '+r.logi+(r.notes.length?' ※'+r.notes.join('/').slice(0,30):''));}
if(fl.length){bad++;console.log(fl.length+'/'+Object.keys(o).length+' '+fl.slice(0,2).join(' | '))}}}
run(A,fa,true);run(N,fn,false,true);run(M,fn,false);return [n, bad];
}());

// 英語の動詞の形と文型
if (!part || part === 'en') result.en = (function () {
const V={read:['reads','read','read','reading','the book'],eat:['eats','ate','eaten','eating','an apple'],go:['goes','went','gone','going','to school'],play:['plays','played','played','playing','tennis'],write:['writes','wrote','written','writing','a letter'],sleep:['sleeps','slept','slept','sleeping',''],buy:['buys','bought','bought','buying','a car'],run:['runs','ran','run','running','']};
const F=`He S O.|He P O.|He doesn't B O.|He didn't B O.|He will B O.|He won't B O.|He is G O.|He isn't G O.|He was G O.|He wasn't G O.|He has N O.|He hasn't N O yet.|He had N O.|He has been G O.|He had been G O.|He will be G O.|He will have N O.|He can B O.|He can't B O.|He could B O.|He couldn't B O.|He could have N O.|He couldn't have N O.|He may B O.|He may not B O.|He might B O.|He might not B O.|He may have N O.|He might have N O.|He must B O.|He must not B O.|He must have N O.|He has to B O.|He doesn't have to B O.|He had to B O.|He didn't have to B O.|He will have to B O.|He should B O.|He shouldn't B O.|He should have N O.|He shouldn't have N O.|He ought to B O.|He had better B O.|He had better not B O.|He would B O.|He would like to B O.|He would rather B O.|He would have N O.|He wouldn't have N O.|He used to B O.|He didn't use to B O.|He is going to B O.|He isn't going to B O.|He was going to B O.|He is about to B O.|He is able to B O.|He was able to B O.|He wasn't able to B O.|He will be able to B O.|He wants to B O.|He wanted to B O.|He doesn't want to B O.|He wants me to B O.|He tried to B O.|He is trying to B O.|He decided to B O.|He decided not to B O.|He likes to B O.|He likes G O.|He enjoys G O.|He enjoyed G O.|He started to B O.|He started G O.|He stopped G O.|He finished G O.|He keeps G O.|He kept G O.|He forgot to B O.|He remembered to B O.|He seems to B O.|He seems to have N O.|He seemed to B O.|He appears to B O.|He is supposed to B O.|He was supposed to B O.|He is allowed to B O.|He isn't allowed to B O.|He is likely to B O.|He happened to B O.|He hopes to B O.|He plans to B O.|He promised to B O.|He refused to B O.|He managed to B O.|He failed to B O.|He needs to B O.|He doesn't need to B O.|He is ready to B O.|He is happy to B O.|He is afraid to B O.|He is too tired to B O.|He is old enough to B O.|He let me B O.|He made me B O.|He helped me B O.|He asked me to B O.|He told me to B O.|He told me not to B O.|He saw me B O.|He saw me G O.|He always S O.|He never S O.|He has never N O.|He has already N O.|He has just N O.|He often S O.|He seldom S O.|He almost P O.|He still S O.|He no longer S O.|He only P O.|He did B O.|He does B O.|He not only P O but also P O.|Does he B O?|Did he B O?|Didn't he B O?|Doesn't he B O?|Will he B O?|Won't he B O?|Is he G O?|Was he G O?|Has he N O?|Has he ever N O?|Can he B O?|Can't he B O?|Could he B O?|May I B O?|Must he B O?|Should he B O?|Would he B O?|Does he have to B O?|Is he going to B O?|When did he B O?|When will he B O?|Why did he B O?|Why doesn't he B O?|Why is he G O?|How did he B O?|How can I B O?|Where did he B O?|Who P O?|Who will B O?|Who is G O?|Who can B O?|How often does he B O?|What made him B O?|He S O, doesn't he?|He P O, didn't he?|He can B O, can't he?|B O.|Don't B O.|Please B O.|Please don't B O.|Let's B O.|Let's not B O.|Let me B O.|Never B O.|Let him B O.|If he S O, I will be happy.|If he P O, I would be happy.|If he had N O, I would have been happy.|When he S O, he is happy.|After he P O, he was happy.|Before he S O, he is happy.|While he was G O, I was happy.|Because he P O, he was happy.|Although he P O, he was not happy.|Unless he S O, I will be sad.|After G O, he was happy.|Before G O, he was happy.|By G O, he became happy.|Without G O, he left.|I think he S O.|I think he will B O.|I know that he P O.|I don't think he S O.|I hope he will B O.|I wish he could B O.|I wish he had N O.|I heard that he P O.|I wonder if he will B O.|I don't know why he P O.|I don't know when he will B O.|I know how to B O.|He said he would B O.|He said he had N O.|It is good to B O.|It is fun to B O.|It is easy for him to B O.|It is time to B O.|It is important that he S O.|G O is fun.|To B O is fun.|His hobby is G O.|The man who S O is my father.|The man who P O is my father.|The man G O is my father.|It takes time to B O.|I'm tired because I P O.|He came here to B O.|He came here in order to B O.|He is good at G O.|He is interested in G O.|He is tired of G O.|He is used to G O.|He is busy G O.|He thought about G O.|I look forward to G O.|Thank you for G O.|I'm sorry for G O.|He went out without G O.|Instead of G O, he left.|He was so tired that he couldn't B O.|I had him B O.|I got him to B O.|I want to B O again.|Shall we B O?|Shall I B O?|How about G O?|Why don't we B O?|Why don't you B O?|Would you like to B O?|Would you B O?|Could you B O?|Could you please B O?|Do you mind if I B O?|Do you want to B O?|You had better B O.|You must have N O.|I'd like you to B O.|I feel like G O.|I can't help G O.|I'm looking forward to G O.|There is no time to B O.|I have something to B.|He is the first man to B O.`.split('|');
let bad=0;const all=word;
for(const f of F){const fl=[];for(const b in V){if(all&&b!==all)continue;const v=V[b];const M={B:b,S:v[0],P:v[1],N:v[2],G:v[3],O:v[4]};let x=f.replace(/\b[BSPNGO]\b/g,k=>M[k]).replace(/ +/g,' ').replace(/ ([.?,])/g,'$1');x=x[0].toUpperCase()+x.slice(1);const r=T.translate(x);if(all){console.log(x+' → '+r.logi);continue}
 if(!r.logi||/\[/.test(r.logi)||(r.unknown||[]).length||r.notes.some(z=>/入れられ|未対応|訳していま|否定/.test(z)))fl.push(x+' → '+r.logi+(r.notes.length?' ※'+r.notes.join('/').slice(0,40):''));}
 if(fl.length){bad++;console.log(fl.length+'/8 '+fl.slice(0,2).join('  |  '));}}
return [F.length, bad];
}());

let over = 0;
for (const k in result) {
  const bad = result[k][1];
  if (!word) console.log(k + ': ' + result[k][0] + ' 形、訳せない形 ' + bad + '（目安 ' + LIMIT[k] + '）');
  if (!word && bad > LIMIT[k]) over = 1;
}
process.exit(over);
