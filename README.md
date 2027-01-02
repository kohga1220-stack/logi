# Logi

**Logi** is a minimalist constructed language designed for logical clarity and cross-linguistic accessibility.

**Logi**（ロジ）は、論理的な明快さと言語的な公平性を目指して設計された人工言語です。

> "logical → logi" — log(1) = 0, the origin point.

---

## Design Principles / 設計原則

- **SVO-fixed word order** — Subject → Verb → Object, no exceptions
- **15-phoneme system** — 5 vowels + 9 consonants (no r/l confusion)
- **(C)V syllable structure** — every syllable ends in a vowel; no consonant clusters
- **Suffix-based part-of-speech** — noun `-a`, verb `-o`, adjective `-e`, adverb `-i`, preposition `-te`
- **No passive voice** — always active SVO
- **No plural suffix** — plurality expressed via `mene` (many)
- **3,954-word core dictionary** — machine-validated; zero homophones
- **Function words take `-u`**: a final consonant gets `-u` (`pas`→`pasu`), a consonant cluster is split by `u` (`tante`→`tanute`)

---

## Phonology / 音韻論

| | Sounds |
|---|---|
| Vowels（母音）| a, e, i, o, u |
| Consonants（子音）| p, t, k, m, n, s, l, w, j |

Syllable structure: **(C)V only**
No consonant clusters. No word-final consonants.

---

## Quick Grammar / 文法早見表

| Feature | Rule | Example |
|---|---|---|
| Word order | S-V-O | mi toko tu. |
| Past tense | pasu + V | mi pasu toko tu. |
| Future | putu + V | mi putu toko tu. |
| Negation | no + V | mi no toko tu. |
| Question | V … ka? | tu pio kute ka? |
| Wh-question | wh-word stays in place | kua komo ka? / tu iko tote wela ka? |
| Progressive | konu + V | mi konu toko tu. |
| Perfective | pinu + V | mi pinu toko tu. |
| Gerund | V + na | piona（being）, titusona（teaching）|
| Comparative | moli + adj + tanute | mi pio moli kute tanute tu. |
| Superlative | mosi + adj | mi mosi laiko apa. |
| Relative clause | N + ta + clause | mana ta li lano（the person who runs）|

---

## Sample Text / 例文

**Japanese / 日本語**
こんにちは。私は20歳で、大学生です。好きな食べ物はリンゴです。私はあなたと友達になりたいと思います。あなたの名前はなんですか？好きな食べ物はなんですか？いろいろ私に教えてください。

**Logi**
mi toko tu. mi oto to pulu ila e mi pio sutua. mi mosi laiko apa. mi wonuto piona pulena witute tu. tu nema pio wata ka? tu laiko wata puta ka? tituso mene sina tote mi.

**English gloss**
I greet you. I have 20 years and I am a student. I most like apple. I want the being-friend with you. Your name is what? You like what food? Teach many things to me.

---

## Numbers / 数詞

| 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 |
|---|---|---|---|---|---|---|---|---|---|
| ni | pa | to | te | ku | pe | so | se | wa | ja |

Units: `pulu`（×10）, `kupulu`（×100）, `mipulu`（×1000）

Examples: 20 = `to pulu` / 25 = `to pulu pe` / 2025 = `to mipulu ni kupulu to pulu pe`

---

## Pronouns / 代名詞

| | Singular | Plural (inclusive) | Plural (exclusive) |
|---|---|---|---|
| 1st | mi | misu | mipu |
| 2nd | tu | tusu | — |
| 3rd | li | lisu | — |
| Reflexive | selu | — | — |

---

## Translator / 翻訳機

Open `web/index.html` in a browser, type Japanese or English, and the Logi translation appears below. It is a dictionary-and-rules tool for simple sentences, not machine translation; see [`web/README.md`](web/README.md) for what it can and cannot do.

`web/index.html` をブラウザで開き、日本語か英語を入力すると、下に Logi の訳が出ます。辞書と簡単なルールによる簡易版です（詳しくは [`web/README.md`](web/README.md)）。

---

## Repository Structure / リポジトリ構成

```
logi/
├── README.md
├── docs/
│   ├── grammar.md          Full grammar specification / 文法仕様書（完全版）
│   ├── WORKFLOW.md         Roles, scopes and procedures for M1ko / Claude / Antigravity / 3者の分担と進め方
│   └── STATUS.md           Current state, pending decisions, handoff / いまの状態と引き継ぎ
├── logilang/               Write in Logi words, prove with Dafny, then run as Python (minimal) / Logi の語で書き、Dafny で証明してから動かす最小版（see logilang/README.md）
├── web/
│   └── index.html          Translator page (Japanese/English → Logi) / 翻訳機（see web/README.md）
├── corpus/
│   └── examples.csv        198 example sentences by grammar feature / 機能別例文198文
├── dictionary/
│   ├── final.csv           3,954-word validated dictionary / 検証済み辞書3,954語
│   ├── eiken3_additions.csv  Eiken grade-3 level word list added in v0.7 / 英検3級レベルの追加語リスト
│   ├── word_review.csv     Review status of the added words (draft / ok / fix) / 追加語の確認状況
│   ├── core_additions.csv  Everyday Japanese word list added in v0.8 / 日本語の基本語彙の追加語リスト
│   ├── pending_words.csv     Saved provisional words, not part of the dictionary / 保存した仮の語（辞書の語ではない）
│   ├── modern_tech_additions.csv Modern tech & digital word list added in v0.9 / 現代・IT語彙の追加語リスト
│   ├── sources/            Source word lists (NINJAL, CC BY 4.0) / 語彙の出典データ
│   └── glossary_en.csv     English meanings for the translator (unreviewed) / 翻訳機用の英語の意味（未確認）
└── tools/
    ├── check_consistency.py  Checks docs vs. dictionary (word counts, version, registered lists) / 文書と辞書の整合性検査
    ├── check_scope.py      Checks that anti/* branches stay in their scope / 担当範囲の検査
    ├── coin_words.py       Coins Logi words for the addition lists / 追加語の造語
    ├── core_candidates.py  Lists basic words missing from the dictionary / 辞書に無い基本語の候補
    ├── build_web.py        Builds web/lexicon.js for the translator / 翻訳機の辞書データ生成
    ├── make_review.py      Review tables for synonyms, the corpus and the added words / 確認表の生成
    ├── synonyms.py         Canonical-word chooser for synonym groups / 同義語の正本選定
    ├── gloss.py            Dictionary-based word gloss for Logi sentences / 辞書ベースの語注生成
    ├── senses/             Builds the word-sense table in web/translator.js from sentence pairs / 語の選び分けの表を対訳から作る
    ├── legacy/             Old regenerate/resolve pipeline (needs raw.csv; see legacy/README.md) / 旧パイプライン
    └── validate.py         Phonology rule checker (default: dictionary/final.csv) / 音韻ルール検証
```

---

## Version History / 変更履歴

| Version | Changes |
|---|---|
| v0.1 | Initial release as SVO-Logi / NGSL |
| v0.2 | Removed `r`, fixed syllable structure to (C)V |
| v0.3 | Preposition suffix `-de` → `-te`; gerund `-ina` → `-na`; plural `-s` abolished; `ka?` question rule; 602-word dictionary, 100% rule-compliant |
| v0.4 | Added `corpus/examples.csv` (51 sentences) and `tools/gloss.py`; fixed non-dictionary doc examples (`rano`→`lano`, `tikona`→`titusona`) |
| v0.4 | 33 synonyms marked `deprecated` in `final.csv` (`status` / `replaced_by` columns; see `tools/synonyms.py`) |
| v0.4 | Function words with a final consonant take `-u` (`pas`→`pasu`, `fut`→`putu`, `mor`→`moli` (existing adverb), `mis`→`misu`, `tante`→`tanute` …); reflexive `so`→`selu`, conjunction `so`→`sonu` (6 stays `so`); numerals, unit words, `mipu`, `selu` added; duplicate `komo` removed; 616 words |
| v0.5 | Numerals 2/4/5 changed `tu`/`ka`/`li` → `to`/`ku`/`pe` (no numeral/function-word homophones left); verb `po` → `tulimo` (its gerund no longer collides with `pona`) |
| v0.5 | Added the web translator (`web/`), `tools/build_web.py` and `dictionary/glossary_en.csv` (English meanings, unreviewed) |
| v0.6 | 8 subordinating conjunctions added (`pikosu` because, `wenute` when, `wailu` while, `pipolu` before, `aputi` after, `utilu` until, `ulesu` unless, `oluto` although); they go at the start of their clause, clause order follows the source; 624 words |
| v0.7 | 487 words of Eiken grade-3 level added (nouns, verbs, adjectives, adverbs, prepositions, pronouns; coined by `tools/coin_words.py` from `dictionary/eiken3_additions.csv`); translator reads prepositions and pronouns from the dictionary; 1,111 words |
| v0.8 | 549 everyday Japanese words added (nouns, verbs, adjectives, adverbs such as `tulima` dream, `lipeta` lifetime, `topo` do); chosen from the NINJAL basic-vocabulary lists (CC BY 4.0, see `dictionary/sources/`) with `tools/core_candidates.py`, coined by `tools/coin_words.py` from `dictionary/core_additions.csv`; 1,660 words |
| v0.9 | 10 modern tech & digital words added (`alutipa` AI, `netuwa` network, `sumawa` smartphone, `pupoko` program, etc.); 1,670 words |
| v0.9.1 | Noun `puwoja` (program) added; `modern_tech_additions.csv` registered in `tools/coin_words.py`; shared-stem pairs now keep edit distance 2 from every word except their partner; word counts synced; 1,671 words |
| v0.10 | Demonstratives `iliu` (this) / `teliu` (that), answer `jesu` (yes; `no` is reused for no), `aua mene` (how many / how much), `wata ila` (how old) — decided in `docs/proposals/001`; the translator handles them (also verb nominalization); 1,674 words |
| v0.11 | Greetings `kelosu` (hello) / `kupaju` (goodbye) / `pilisu` (please) as interjections — decided in `docs/proposals/002`; short function words are coined as fixed 3-syllable forms (`dictionary/interjection_additions.csv`); the translator handles them; 1,702 words |
| v0.12 | Imperatives, requests, prohibitions and invitations marked by a final `!` — decided in `docs/proposals/003`: imperative = verb sentence without a subject, request = leading `pilisu,`, prohibition = `no`, invitation = subject `misu`; no new words; the translator handles them; 1,701 words |
| v0.13 | Permission, requests and offers as questions, expressed with the modal adverbs — decided in `docs/proposals/004`: permission and request = `kani`, offer = `sati`, polite request = leading `pilisu,`; fixes the mistranslation of *May I* (`mei` = *might*); no new words; the translator handles them; 1,724 words |
| v0.14 | Everyday greetings built from existing words — decided in `docs/proposals/005`: good morning `kute mola.`, good night `kute naita.`, sorry `mi pio moke.`, thanks `mi tanako tu.`; no new words; the translator handles them; 1,724 words |
| v0.15 | Permission, prohibition and not-necessary as statements — decided in `docs/proposals/006`: `tu kani ito apa.` (may), `tu masi no ito apa.` (must not), `tu kani no ito apa.` (need not); *You may* now maps to `kani` (possibility *may* stays `mei`); no new words; the translator handles them; 1,724 words |
| v0.16 | Purpose, manner and contrast — decided in `docs/proposals/007`: purpose = `pote` + gerund (`mi iko tote sukula pote itona apa.`), manner = new conjunction `kasolu` (*as*), contrast = `patu`; the translator handles them; 1,745 words |
| v0.17 | Dates and times — decided in `docs/proposals/008`: unit + number = calendar/clock (`monata te teia pe` = March 5, `ula te` = 3 o'clock), number + unit = quantity; prepositions by kind (`atute` clock, `onute` weekday/date, `inute` month/year); every/next/last/this + unit = `epule`/`nete`/`sese`/`iliu`; the translator handles them; no new words, 1,745 words |
| v0.18 | Indirect questions and commands — decided in `docs/proposals/009`: clause + `ka` (`li pasu asuko mi pasu ito wata ka.`), commands via `sati` (`li pasu juo mi sati ito apa.`), same-person subject `selu`; the translator handles them; no new words, 1,745 words |
| v0.19 | Honorifics — decided in `docs/proposals/010`: no levels of politeness; honorific verbs map to the plain verb (*おっしゃる* = `juo`), お/ご/さん/様 are dropped, *お待ちください* = `pilisu, mato!`, *いらっしゃいませ* = `weluko!`; the translator handles Japanese honorifics; no new words, 1,745 words |
| v0.20 | Daily phrases — decided in `docs/proposals/011`: *Good evening* = `kute ipa.`, *How are you?* = `tu pio miwe ka?`, *Good luck* = `kute luna!`, *See you tomorrow* = `mi putu sio tu moloa.`; the translator handles them; no new words, 1,745 words |
| v0.21 | Counters, ordinals and units — decided in `docs/proposals/013` (M1ko left it to Claude; option A): counters are dropped (`mi ito te apa.`), ordinals = noun + `semuna` + number (`usa semuna te.`), times = `te taima`, units = number + unit word (`to litapa jeta.`); the translator handles them; no new words |
| v0.22 | Comparison, continued — decided in `docs/proposals/014` (option A): equal = `pio seme ADJ tote X`, verb comparison = `moli ADV tanute X` after the verb, superlative range = `inute`; the translator handles them; no new words |
| v0.23 | Change of state — decided in `docs/proposals/015` (M1ko left it to Claude; option A, with `initi` for *ますます*): become = `pekomo` + noun/adjective (`li pekomo kole.`), gradually = `kulapi`, increasingly = `initi`, make X Y = `koso` + object + complement (`mi koso luma lase.`); the translator handles them; no new words |
| v0.24 | Adverbs from adjectives — decided in `docs/proposals/016` (M1ko left it to Claude; option A): adjective ending `-e` → `-i` (`ape` → `api`, `piete` → `pieti`), derived adverbs are not stored in the dictionary, a dictionary word with the same form wins; the translator handles Japanese 〜く/〜に and English -ly; no new words |
| v0.25 | Multiples, fractions and percentages — decided in `docs/proposals/017` (M1ko left it to Claude; option A): twice = `N taima seme ADJ tote X`, half = `alema` + noun, fractions = numerator + `semuna` + denominator (`pa semuna te`), percent = number + `pepuka`; the translator handles them; no new words |
| v0.26 | Verb phrases — decided in `docs/proposals/018` (M1ko left it to Claude; option A): *want to* = `wonuto` + gerund, *start / finish / continue* = `sutato` / `pino` / `konupo` + gerund, *too* = `tui` (adverb position: `mi tui pasu ito.`), *easy / hard to* = `pio ise` / `pio tipike` + gerund; the translator handles Japanese and English, and the English `too` → `olusi` bug is fixed; no new words |
| v0.27 | Giving and receiving — decided in `docs/proposals/019` (M1ko left it to Claude; option A): *give* = `kipo` + thing + `tote` + receiver, *receive* = `leso` + thing + `pulomute` + giver, *do (something) for me* = the verb + `pote` + receiver, *have (someone) do* = an active sentence with the doer as subject; the translator handles Japanese and English; no new words |
| v0.28 | Experience, plans and decisions — decided in `docs/proposals/020` (M1ko left it to Claude; option A): *have read / have never read* = `pinu` (+ `nepi` / `epepi`), *plan to* = `pulao` + gerund, *decide to* = `poso` + gerund, *have just ~ed* = `onuli pasu`; the translator handles Japanese and English; no new words |
| v0.29 | States, becoming and "about to" — decided in `docs/proposals/022` (M1ko left it to Claude; option A): stative verbs in *-te iru* get no progressive marker (`li malo.` = he is married), *come to V* = `pekomo` + gerund, *it was decided that* = `somena pasu poso` + gerund, *about to V* = `suni`; the translator handles Japanese and English; no new words |
| v0.30 | Ability, resulting states and *make* — decided in `docs/proposals/023` (M1ko left everything to Claude; option A): *became able to* = `pekomo kani V`, *-te iru* for a resulting state = `pio` + adjective (`winuta pio apele.`), *make him a teacher* = `koso` (role nouns) vs *make me lunch* = `meko` + `pote`; the translator handles Japanese and English; no new words |
| v0.31 | Quantity and degree — decided in `docs/proposals/024` (M1ko said "全て許可"; option A): *a lot* = `meni`, *all of it* = `epuli`, *most N* = `elumi epule` N, *not very / not much* = `peli` / `meni` + `no`, *a little* = `sumoli`; the translator handles Japanese and English; no new words |
| v0.32 | Scope of negation — decided in `docs/proposals/025` (M1ko said "全て許可"; option A): partial negation = `no` right before the quantifier/adverb (`no ewa pasu komo.` *Not everyone came*), total negation = `awa` / `aja` + `no` (*Nobody came*), *〜wake dewa nai* negates the preceding clause; the translator handles Japanese and English; no new words |
| v0.33 | "Not only A but also B", "nowhere", "never" — decided in `docs/proposals/027` (M1ko said "全てお任せで"; option A): two clauses with `no onuli` / `patu … olusi` (`mi no onuli ito apa, patu mi olusi ito panama.`), `no` + verb + `epule pupaka` (*nowhere*), `nepi` (*never*), `nepi aki` (*never again*). No new words. The translator also handles *There is (no) N* / 水がない (`jeta no alo.`) |
| v0.34 | Counting times, durations, "ago / later", "somewhere", "both A and B" — decided in `docs/proposals/028` (M1ko delegated the choice; option A): `te taima`, `to taima epule wika`, `te ula`, `te ila pipolu`, `some pupaka`, `pope A e B`. No new words. The translator now always reports words it could not place in the output |
| v0.35 | Names — decided in `docs/proposals/029` (M1ko delegated the choice; option A): adapt the sound, capitalize the first letter (`Tomu`, `Kioto`, `Sapanu`), put the country before `mana` / `lanua` (`Sapanu mana` *Japanese person*). 154 common names in `dictionary/names.csv` (not counted as dictionary words) |
| v0.36 | Spoken Japanese, passives, obligation and guesses — decided in `docs/proposals/030` (M1ko delegated the choice; option A): sentence-final particles are dropped, passives are rewritten as active sentences (`tuka pasu piwo li.` *He was bitten by a dog*, `somena` when the agent is unknown), `masi` / `sati` / `mei` cover *must be / should / may*, `wonuto tu tote komona` *want you to come*, `lena pao` *it rains*. No new words |
| v0.37 | Relative and content clauses — decided in `docs/proposals/031` (M1ko delegated the choice; option C for relatives): `ta` also marks the gap (`pupa ta Tomu pasu meko ta` *the book Tom made*, `usa ta li lipo atute ta` *the house where he lives*), `mi mo li pasu komo` *I know that he came*, `sina ta li pasu juo ta` *what he said*, `aua suwimo ka` *how to swim*. No new words |
| v0.38 | Everyday expressions — decided in `docs/proposals/032` (M1ko delegated the choice): `simo` *look / seem*, `lisu juo` *I hear that*, prepositional phrases after the noun (`pupa onute tesuka` *the book on the desk*), amounts in comparisons, `naui no` *no longer*, `weso … wutu` *I wish*, vocatives, exclamations with `peli`, *meet / get on / enter* take a bare object. 50 everyday words added; 224 Japanese and 134 English glosses added to existing words |
| v0.39 | Remaining prepositions, number ranges, "no matter who" — decided in `docs/proposals/033` (M1ko delegated the choice): `etete` *except* (new function word), `atute usa pukona` *in front of the house*, `kasolu mi pama suwuka` *instead of my father*, `luwi te ula` *about three hours*, `te o moli mana` *at least three people*, `oluto awa komo` *whoever comes*, `ipu tu moli ito, tu moli wonuto` *the more you eat, the more you want*, `wata A o B` *which, A or B*, order tense → aspect → `no`. 50 everyday words added |
| v0.40 | Everyday lists and word order — decided in `docs/proposals/034` (M1ko delegated the choice), no new function words: *A, B, and C* joined with `e`, *give Tom a book* → `kipo … tote Tomu`, *by tomorrow* `pipolu moloa`, *a glass of water* `pa kalasa jeta`, *it takes ten minutes* `teko pa pulu minuta`. 50 everyday words added, and Japanese spellings and synonyms added to existing words from the basic-vocabulary list |
| v0.41 | Basic words, places and greetings — decided in `docs/proposals/035` (M1ko delegated the choice), no new function words: shops and schools as two existing words (`pupa sopa` *bookstore*, `ile sukula` *high school*), colours, *every 15 minutes* `epule pa pulu pe minuta`, *outside the house* `atute usa utuwa`, more fixed greetings. 150 everyday words added |
| v0.42 | Topic objects and silent mistranslations — decided in `docs/proposals/036` (M1ko delegated the choice), no new words: *この本は母が書いた* is `mama pasu kako iliu pupa` (the topic is the object), tense on every te-clause, object *who* / *whose*, causative gerunds, *to become* `pote pekomona`. `tools/grid_check.js` crosses every word with common sentence patterns and counts dropped words |
| v0.43 | Relative clauses, negative quotes and adjective patterns — decided in `docs/proposals/037` (M1ko delegated the choice), no new words: *彼は来ないと思う* is `omo li no komo` (not a condition), *私は誰も知らない* is `mi no mo awa`, *the book you gave me* is `pupa ta tu pasu kipo ta tote mi`, *two hundred* is `to kupulu`. `tools/grid_check.js` now crosses every adjective with common sentence patterns |
| v0.44 | Inner subjects and everyday phrases — decided in `docs/proposals/038` (M1ko delegated the choice), no new words: *私は彼が来るまで待つ* is `utilu li komo, mi mato` (he comes, I wait), a thing is no longer carried over as the one who reads or buys, *犬か猫* is `tuka o kata`, *want to know why …* is `wonuto mona … ka` |
| v0.45 | Clause subjects and adjuncts — decided in `docs/proposals/039` (M1ko delegated the choice), no new words: *三年前、彼は学生だった* keeps its time (`li pasu pio sutua te ila pipolu`), *what I want to buy* is `sina ta mi wonuto puona ta`, and subjects stay with their own clause across 24 Japanese and 20 English connectives, and passives, causatives and favours (てもらう, てくれる) combine with たい, つもり, ことがある and the like. `tools/grid_check.js` now crosses connectives × subjects and adjuncts × predicates |
| v0.46 | Possessor clauses and questions inside sentences — decided in `docs/proposals/040` (M1ko delegated the choice), no new words: *目が青い猫 / a cat whose eyes are blue* is `kata ta li aia pio pulue`, *What do you think he read?* is `tu omo li pasu loto wata ka?`, and a clause + `ka` can be a subject. Polite forms (*お待ちになる*, *お持ちします*) are read as their plain verbs (`docs/proposals/041`). Eight more crossings in `tools/grid_check.js` |
| v0.47 | Auxiliaries over joined verbs — decided in `docs/proposals/042` (M1ko delegated the choice), no new headwords: *You should not drink and drive* is `tu sati no liko, e tu sati no tulao`, *I want to eat and sleep* is `mi wonuto itona e neona`, and *A か B* joins clauses with `o`. 80 Japanese and 119 English everyday synonyms were added to existing words |
| v0.48 | Short answers and time words — decided in `docs/proposals/043` (M1ko delegated the choice), no new headwords: *In the kitchen.* is `inute kisena.`, *Why not?* is `waia no ka?`, *明日まで待つ* is `mato utilu moloa`, *高くない店* is `sopa ta li no pio ile`, *どのくらい遠いですか* is `pio aua jale ka?` |
| v0.49 | Imperatives and numbered things — decided in `docs/proposals/044` (M1ko delegated the choice), no new headwords: *Drink water.* is `liko jeta!`, *page 20* / *三番のバス* is `laka semuna to pulu` / `puwa semuna te`, *Too many people came* is `tui mene mana pasu komo`, *カフェに行かない？* is `misu iko tote kupa sopa!` |
| v0.50 | Facts, comparisons and shared subjects — decided in `docs/proposals/045` (M1ko delegated the choice), no new headwords: *It is strange that he came* is `li pio sutape ta li pasu komo ta`, *あの家より大きい家* is `usa ta li pio moli lase tanute teliu usa`, *being kind* is `piona kaie`, and in *He was scolded and cried* the one who cried is now `li`, not `somena` |
| v0.51 | Letting and amounts — decided in `docs/proposals/046` (M1ko delegated the choice), no new headwords: *父は車を使わせてくれた* is `pama pasu koso mi tote jusona kala`, *twice as many books as I do* is `to taima seme mene pupa tote mi`, *Tom has the most books* is `Tomu mosi oto pupa` |
| v0.52 | Everyday gaps — decided in `docs/proposals/047` (M1ko delegated the choice): *as* is `kasolu` (`misu lekuko li kasolu ime mata` *we regard him as an important man*), `laleti` *rarely* takes no extra `no`, `li suni pasu neo` *she was about to sleep*, `mi pasu ajio lapona` *I tried not to laugh*. 50 everyday words added |
| v0.53 | Meaning errors — decided in `docs/proposals/048` (M1ko delegated the choice), no new headwords: *call me Tom* is `kolo mi kasolu Tomu`, *私たちは離婚しないことにした* is `misu pasu poso no tipokona`, *all of us* is `epule misu`. Fixes the reversed or shifted meanings found in `docs/review/translation_check_v051.md`, and adds notes for idioms and for negations or numbers that may be missing from the output |
| v0.54 | Reported commands — decided in `docs/proposals/049` (M1ko delegated the choice), no new headwords: *she told me not to go* / *行かないでと言った* is `li pasu juo mi sati no iko`, *〜てはいけないと言った* keeps `masi no`. *Do not need to* / *〜する必要はない* is now `no nijo` + verbal noun instead of `kani no`, which also reads as "cannot" |
| v0.55 | Large numbers — decided in `docs/proposals/050` (M1ko delegated the choice): one million and above count in `mimia` (*3.5 million* is `te mimia pe kupulu mipulu`, up to 999 trillion), decimals read digit by digit after `pina` (*3.14* is `te pina pa ku`), a number can stand without a noun (*the answer is 5* is `anusa pio pe`), and sums use existing verbs. Adds 50 everyday words (batch 38) |
| v0.56 | Words before a noun and what a quote covers — decided in `docs/proposals/051` (M1ko delegated the choice): *the sleeping baby* is a relative clause (`pepa ta li neo`), *a waiting room* is gerund + noun (`matona luma`), and in *I think he won't come because he is busy* the reason belongs to the thought (`omo li no komo, pikosu li pio wuje`; until now the Japanese sentence came out as *he thinks*) |
| v0.57 | Silent errors — decided in `docs/proposals/052` (M1ko delegated the choice), no new headwords: found by reading translations that raised no warning. *The path is broken* is `loka sanelo`, *I'll pick you up* is `iko pote welukona`, *used to cut bread* is `juso … pote`, *an accident happened* is `apo` (not *woke up*), and *nearly fell* is `noki pasu pao` |
| v0.58 | Names and in-laws — decided in `docs/proposals/053` (M1ko delegated the choice), no new headwords: *mother-in-law* is `malona mama` (mother by marriage), the word after *Mr.*/*Ms.* is always a name (*Mr. Hill* is `Ilu`, not a hill), and more silent errors are fixed (*She is already back* is `li oleti pinu letulo`) |
| v0.59 | Nested quotes and multiples — decided in `docs/proposals/054` (M1ko delegated the choice), no new headwords: *Tom said he thought Mary would come* keeps both verbs from Japanese too (`Tomu pasu juo li pasu omo Meali komo`), *twice the size of* and *10% off* work in Japanese, and *Boiled eggs are good* is no longer read as a command |
| v0.60 | Thanks, congratulations and *often* — decided in `docs/proposals/055` (M1ko delegated the choice), no new headwords: Japanese *N wo arigatou* / *N omedetou* keep their reason (`mi tanako tu pote tela`, `mi selepo tu pote malona`), and *yoku* before *drink, watch, read…* now means *often* (`opi`) instead of *well* (`poni`) |
| v0.61 | Prices and paired relatives — decided in `docs/proposals/056` (M1ko delegated the choice), no new headwords: Japanese *takai* about goods is *expensive* (`ekepe`), not *tall* (`ile`), and *the book he wrote is more interesting than the book I wrote* keeps the right subject from Japanese |
| v0.62 | Counted lists — decided in `docs/proposals/057` (M1ko delegated the choice), no new headwords: *two cars and one motorcycle* and *two coffees and one tea, please* work from Japanese (`to kala e pa jotola`), and *2-hon no pen* is *two pens*, not *two book pens* |
| v0.63 | Second review fixes — decided in `docs/proposals/058` (M1ko delegated the choice), no new headwords: *a film I want to see* no longer comes out of Japanese as *a film that wants to see*, *in two weeks* is always `inute`, *whether he comes* can be the subject (`li komo ka no pio ime`), and *the matter*, *order soup*, *engaged in* and *I found it difficult* have their own renderings |
| v0.64 | Not having to — decided in `docs/proposals/059` by M1ko, no new headwords: *you don't have to hurry* is `tu no nijo ulona` (no need to hurry), no longer `tu kani no ulo`, which also read as *you can't hurry* |
| v0.65 | Silent errors, round three — decided in `docs/proposals/060` (M1ko delegated the choice), no new headwords: *it is going to rain* is no longer *rain is going to autumn*, *I don't have a car, but my sister does* keeps the verb, *I want you to come* from Japanese without a stated person uses `tu`, and *no Japanese people were there* counts people instead of owning nobody |
| v0.66 | How sentences open — decided in `docs/proposals/061` (M1ko delegated the choice), no new headwords: *there must be a mistake* is `misupa masi alo`, *this book is mine* is `iliu pupa pio mi sina` (my thing) instead of *this book is me*, *a few* (`sepele`) and *few* (`piue`) are kept apart, *one day* from Japanese is `pa teia`, and hashes of the sentences used for tuning are published so reviewers can leave them out |
| v0.67 | What *de* means — decided in `docs/proposals/062` (M1ko delegated the choice), 50 new content words: tools take `witute` (*cut with a knife*), causes take `pikosu` (*died of cancer*), prices take `pote`, and places keep `atute`; *Seeing me, he ran away* is no longer a command, *how many people came* no longer reads as *how did many people come*, and *works even on Sunday* no longer says *it is Sunday, but* |
| v0.68 | Rewording unknown words — decided in `docs/proposals/063` (M1ko delegated the choice), 50 new content words: about 550 Japanese and English expressions missing from the dictionary are read as ones it has (*restroom* as *toilet*, 帰国する as *return to one's country*), *this is good news* no longer drops its noun, *one after another* is `inute jewuna` (in turn), and *asked when she would come* uses `putu` instead of the hypothetical `wutu` |
| v0.69 | Every inflection — decided in `docs/proposals/064` (M1ko delegated the choice), 50 new content words: `tools/forms_grid.js` tries 208 Japanese verb endings, 883 adjective and noun sentences, and 247 English verb forms, and the test suite fails if more of them stop translating; bare imperatives (食べろ), *-sō*, *must be … I think*, and *and he often fell* now translate, and *two apples are left* no longer means the left-hand side |
| v0.70 | Compound verbs and idioms — decided in `docs/proposals/065` (M1ko delegated the choice), no new words: 337 Japanese compound verbs that are not in the dictionary (取り壊す, 飛び越える) are read through a close verb that is, in every inflected form; *shusshin*, *dokushin*, *-mai*, *be aware of*, *despite the rain*, and about 150 other common phrasings found by counting what was left untranslated now translate |
| v0.71 | What was still left untranslated — decided in `docs/proposals/066` (M1ko delegated the choice): 50 content words (batch 42: 海産物, 民主主義, 由来する, …), 220 kanji nouns and 76 *-suru* verbs read through a close dictionary word (拳銃 → 銃, 延長する → 延ばす, also in the passive), 27 katakana words, and 21 more names (アラビア, ハンガリー, マユコ, …) |
| v0.72 | Try again in other words — decided in `docs/proposals/067` (M1ko delegated the choice), no new words: when a sentence does not translate, the translator rephrases it (about 1,300 Japanese and 970 English rules) and keeps the better result, and sentences that already translate are left alone; *be not allowed to* is now `masi no`, 自分で is `aloni`, about 190 conversational forms that were silently wrong (*should be fine*, *count on me*, 先に知らせて, 田中と申します) are corrected, curly apostrophes work, and 109 more names are known |
| v0.73 | As fast as, if only, and leftovers — decided in `docs/proposals/068` (M1ko delegated the choice), no new words: *runs as fast as me* is `lano seme pasuti tote mi`, 去年と同じ店 is `seme sopa tote sese ila`, 〜たら…のに puts `wutu` in both clauses; the forms from the seventh translation check (*It's my fault*, *Why don't I…*, この前会ったとき, お忙しいところ, …) and many leftover English patterns (*robbed her of*, *after a while*, *have no right to*) are fixed; 45 rewordings collected from the theme sentences (新幹線, 志望校, 解き直す, …) are in; when the translator rephrases a sentence, the page now shows how |
| v0.74 | Letter names and conversation leftovers — decided in `docs/proposals/069` (M1ko delegated the choice), no new words: A社 and *Company B* are `komapa A` and `komapa B` (the letter is kept as written), 年末 is `ila enapa`, 〜ように指示する takes a `sati` clause; the 25 forms still failing in conversation (そうなの, 早めに, 今後ともよろしく, *all set*, *compared to*, *as strong as you*, …) and other common leftovers (〜しがち, めったにない, *skip school*, *out of ink*, …) are fixed |
| v0.75 | Clause-by-clause translation and reversed meanings — decided in `docs/proposals/070` (M1ko delegated the choice), no new words: when a sentence cannot be translated whole, it is split at its connectives, translated clause by clause and joined again; forms that came out with the opposite meaning are fixed (*don't really have to*, 〜とは限らない is `no suli`, 母に〜てと言われた is `mama pasu juo sati …`); 〜でしょう after a noun keeps `pio`; *everyone's*, *nobody's*, and 108 words common in conversation are now read |
| v0.76 | More conversation — decided in `docs/proposals/071` (M1ko delegated the choice), no new words: questions that open with a connective keep it (*But can you swim?* is `patu tu kani suwimo ka?`), *Will you eat now, or will you wait?* is one question joined by `o`, *That must be hard* is `suli pio` rather than the obligation `masi`, 〜てくれる？ is a request; many everyday phrases (*running late*, *make the deadline*, 割り勘, 手が離せない, …) are read; rephrasings are compared again after clause-by-clause translation |
| v0.77 | Frequent words — decided in `docs/proposals/072` (M1ko delegated the choice), no new words: about 1,560 frequent English words and 1,580 Japanese ones that the dictionary lacks are read through words it has (*tumor* → bad lump, イベント → 行事), and the page shows the rephrasing; *A, then B* is two sentences with `aputi teliu`, 猫が苦手 is `no laiko`, 休みがいる is `pio nese`; the forms found in the ninth translation check are fixed (*Mr.* no longer ends a sentence, *kind of hard*, *two blocks away*, *take Friday off*, …) |
| v0.78 | Work, travel, clinic and school talk — decided in `docs/proposals/073` (M1ko delegated the choice), no new words: *agree / deny / recommend / regret that …* take a clause like *say that*; in *He hoped he would win* the *would* is `putu`, not the unreal `wutu`; losing a game is `laso`, losing a key is `luso`; 冷めないうちに is "before it cools"; many set phrases of business and everyday talk are read by meaning |
| v0.79 | Adverbs inside relative clauses — decided in `docs/proposals/074` (M1ko delegated the choice), no new words: *a man who never lies* keeps `nepi` inside the clause; *Getting up early is good* is `okona ewi pio kute`; 最近会っていない is `pinu no` (has not), while 今日は雨が降っていない stays `konu no`; *It doesn't matter who wins*, *No sooner … than* |
| v0.80 | Talk that was wrong without a warning — decided in `docs/proposals/075` (M1ko delegated the choice), no new words: 二階の店 is `sopa onute pupula semuna to` (it used to read as "eat the second floor"), 一階 is `pupula semuna pa`, 行けそうだ is `omo kani iko`; *a sandwich to go*, *I missed the last part*, *organize a party*, *My brother just started …* and 22 such sentences now keep their meaning; 35 rephrasings from four talk scenes |
| v0.81 | More talk, found by ZCode and checked by Duet — no new words and no grammar change (`docs/review/zcode_log.md`): お茶でも… is no longer "but", 見させていただきました is "I saw", 30度 about weather is degrees, 〜用の, チップ; *the classic mistake*, *The machine is manual*, *Are we ready to order* / *we haven't ordered yet*, *tip the waiter*, *People who often travel know …* |
| v0.82 | Six more rounds of 200 new talk sentences each — clinic, work, home, travel, school, shopping — no new words and no grammar change (`docs/review/zcode_log.md`): りんごをください works, あとでやる is no longer "make it slower", 右側に見えます is not "resembles the right side", 一時間目 is not an eye, 二十分遅れています keeps the minutes; *Is there Wi-Fi?*, *How much is it to the airport?*, *When is the paper due?*, *Here's your change* |
| v0.83 | Three more rounds of 200 new talk sentences each — phone and invitations, weather and city hall, mixed scenes — no new words and no grammar change (`docs/review/zcode_log.md`): 理由は聞かないで is *ask*, not *hear*, 泣き虫 is not an insect, 花嫁がきれい is beautiful rather than clean, 鍵をかけ忘れた works; *When did you last use it?*, *Nobody was hurt*, *There's nowhere to park*. The log also records how little phrase rules carry over to unseen sentences (12 of 1,200) |
| v0.84 | Word senses are now chosen from the surrounding words, no new words and no grammar change (`docs/proposals/076-choosing-senses.md`): a table built from Tatoeba sentence pairs (CC BY 2.0 FR) covers 20 Japanese and 32 English words — 金 money/gold, 窓を割る break, 熱 fever/heat, 教えて tell/teach; *take a bus*, *poor eyesight*, *heavy rain*, *was raised by*. On 20,001 pairs not used to build it, wrong words without a warning went from 554 to 467 and right words from 67.7% to 69.5% |
| v0.85 | Nine words added in batch 45 now appear in translations from Japanese (`docs/proposals/077-vacant-and-nine-words.md`): 副業 `nitewa`, 角度 `anila`, チップ `kikama`, 時差ぼけ `jetiwa`, 塾 `kejama`, 転校生 `jitana`, シャープペンシル `mesima`, 回覧板 `nijeka`, and 空いている `pakate` for seats and rooms (free time, uncrowded trains, holes and windows are told apart by the subject). No new words and no grammar change |
| v0.86 | 空いている about a day, a time or a person now means "have time" (`docs/proposals/078-free-time.md`): 来週は空いていません `taima no alo nete wika`, 彼は今日空いている `li oto taima tuteia`. Two time words joined by と, か or も (今週と来週) are both kept. No new words and no grammar change |

---

## Contributors / 共同開発

- **M1ko** ([@kohga1220-stack](https://github.com/kohga1220-stack)) — Project Owner & Designer
- **Claude** ([claude.ai](https://claude.ai) / Anthropic) — Grammar design: phonology, grammar specification, corpus, web translator, checking tools (see `docs/WORKFLOW.md`)
- **Antigravity** (Google DeepMind) — Vocabulary expansion: content words (nouns, verbs, adjectives, adverbs) under the rules Claude designs

---

## License / ライセンス

| Part | License |
|---|---|
| Language specification, dictionary and example corpus (`docs/`, `dictionary/`, `corpus/`) | [Creative Commons Attribution 4.0 International (CC BY 4.0)](https://creativecommons.org/licenses/by/4.0/) |
| Source code and tests (`tools/`, `tests/`, `ngsl/` and the other code files) | MIT License (see `LICENSE`) |

## Other content in this repository / このリポジトリの他の内容

`ngsl/` and the `*.ngsl` / `run_*.py` / `demo*.py` files at the root belong to **NGSL**, a separate statistical programming language project (documented in `ngsl/README.md`). It is unrelated to the constructed language Logi, although Logi was once called NGSL.

---

*Designed and developed by [@kohga1220-stack](https://github.com/kohga1220-stack) with Claude & Antigravity*
