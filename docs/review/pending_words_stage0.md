# 段階0 の出力（提案026）

`python tools/pending_words.py --from-sentences dictionary/sources/sentences_daily_life.txt` の出力（2026-12-16、辞書 3,251 行の状態）。仮の形で、何も保存していない。品詞は仮（既定は noun）。辞書に入れるには WORKFLOW §2 の手順を通す。

| 英語 | 品詞（仮） | 仮の Logi の形 | 検査 | 注意 | 回数 | 例文 |
|---|---|---|---|---|---|---|
| thoroughly | adv | `toluli` | OK | - | 2 | She puts toothpaste on her toothbrush and brushes thoroughly. |
| dining | noun | `tijila` | OK | 語形変化かもしれない（原形を確かめる） | 2 | We sit together around the dining table. |
| sink | noun | `jipuka` | OK | 同じ英語の別品詞の既存語 sinuto（verb）の語幹を共有 | 2 | She brings dirty plates and cups to the kitchen sink. |
| her | noun | `ina` | OK（同形: each） | - | 2 | She puts on her wool coat and wraps a scarf around her neck. |
| counter | noun | `lunaja` | OK | - | 2 | She selects fresh fish and lean chicken from the meat counter. |
| mild | noun | `milasa` | OK | - | 1 | I wash my face with mild soap and warm water. |
| jam | noun | `nama` | OK | - | 1 | I spread butter and strawberry jam on warm toast. |
| hearty | noun | `iluta` | OK | - | 1 | They enjoy a warm and hearty breakfast. |
| running | noun | `lano`（既存の語） | 既存（run の語形変化） | - | 1 | I wash the greasy dishes and rinse them under running water. |
| each | noun | `ina` | OK（同形: her） | 同じ英語の別品詞の既存語 ituse（adj）の語幹を共有 | 1 | She dries each ceramic dish with a clean cotton towel. |
| ceramic | noun | `netama` | OK | - | 1 | She dries each ceramic dish with a clean cotton towel. |
| wool | noun | `wuka` | OK | - | 1 | She puts on her wool coat and wraps a scarf around her neck. |
| crossing | noun | `kulupo`（既存の語） | 既存（cross の語形変化） | - | 1 | We cross the pedestrian crossing when the light turns green. |
| patiently | adv | `patipi` | OK | - | 1 | Passengers wait patiently on the railway platform. |
| overhead | noun | `opela` | OK | 同じ英語の別品詞の既存語 opili（adv）の語幹を共有 | 1 | I board the crowded train and hold onto an overhead strap. |
| paperback | noun | `nasela` | OK | - | 1 | She reads an interesting paperback book on the train. |
| coworkers | noun | `joela` | OK | 複数形。原形 coworker で造語 | 1 | I arrive at the office building and greet my coworkers. |
| desktop | noun | `nejuka` | OK | - | 1 | She turns on her desktop computer and logs into her account. |
| logs | noun | `lona` | OK | 複数形。原形 log で造語 | 1 | She turns on her desktop computer and logs into her account. |
| urgent | noun | `uluka` | OK | 同じ英語の別品詞の既存語 ulume（adj）の語幹を共有 | 1 | He checks urgent emails and writes polite replies. |
| emails | noun | `emela` | OK | 複数形。原形 email で造語 | 1 | He checks urgent emails and writes polite replies. |
| team | noun | `tiwa` | OK | - | 1 | We hold a team meeting in the conference room to discuss the project. |
| vending | noun | `nenita` | OK | 語形変化かもしれない（原形を確かめる） | 1 | I buy a cold drink from the vending machine in the hallway. |
| typing | noun | `sola`（既存の語） | 既存（type の語形変化） | - | 1 | She returns to her desk and resumes typing reports. |
| workday | noun | `wokuma` | OK | - | 1 | The workday ends at five in the evening. |
| home | noun | `owa` | OK（同形: hot） | - | 1 | She stops by the local supermarket on her way home. |
| aisle | noun | `esula` | OK | - | 1 | He takes a shopping cart and browses through the produce aisle. |
| produce | noun | `lujota` | OK | - | 1 | He takes a shopping cart and browses through the produce aisle. |
| register | noun | `lemija` | OK | 同じ英語の別品詞の既存語 lekimo（verb）の語幹を共有 | 1 | We stand in line at the cash register to pay. |
| cash | noun | `kesa` | OK | - | 1 | We stand in line at the cash register to pay. |
| cashier | noun | `wasima` | OK | - | 1 | The cashier scans each item and announces the total price. |
| announces | noun | `anuna` | OK | 複数形。原形 announce で造語 | 1 | The cashier scans each item and announces the total price. |
| coins | noun | `kiuja` | OK | 複数形。原形 coin で造語 | 1 | I pay with coins and bills from my leather wallet. |
| leather | noun | `likema` | OK | - | 1 | I pay with coins and bills from my leather wallet. |
| printed | noun | `nulina`（既存の語） | 既存（print の語形変化） | - | 1 | She takes the printed receipt and packs groceries into reusable bags. |
| groceries | noun | `kemosa` | OK | 複数形。原形 grocery で造語 | 1 | She takes the printed receipt and packs groceries into reusable bags. |
| reusable | adj | `leupe` | OK | - | 1 | She takes the printed receipt and packs groceries into reusable bags. |
| wooden | noun | `wuwena` | OK | - | 1 | I place a wooden cutting board on the kitchen counter. |
| cutting | noun | `kato`（既存の語） | 既存（cut の語形変化） | - | 1 | I place a wooden cutting board on the kitchen counter. |
| pot | noun | `wopa` | OK（同形: sofa） | - | 1 | She pours rich broth into the pot and simmers it gently. |
| hot | noun | `owa` | OK（同形: home） | 同じ英語の別品詞の既存語 ote（adj）の語幹を共有 | 1 | We eat hot stew and steamed rice together happily. |
| stew | noun | `suwa` | OK | 同じ英語の別品詞の既存語 suko（verb）の語幹を共有 | 1 | We eat hot stew and steamed rice together happily. |
| steamed | noun | `susiwa`（既存の語） | 既存（steam の語形変化） | - | 1 | We eat hot stew and steamed rice together happily. |
| rag | noun | `lasa` | OK（同形: rack） | - | 1 | She wipes the dining table thoroughly with a damp rag. |
| fluffy | noun | `jiluwa` | OK（同形: dryer） | - | 1 | I wrap myself in a thick fluffy bath towel. |
| dryer | noun | `jiluwa` | OK（同形: fluffy） | - | 1 | She dries her wet hair with a warm hair dryer. |
| washing | noun | `waso`（既存の語） | 既存（wash の語形変化） | - | 1 | He puts dirty laundry into the washing machine drum. |
| wash | noun | `wasa` | OK | 同じ英語の別品詞の既存語 waso（verb）の語幹を共有 | 1 | I add laundry detergent and start the wash cycle. |
| cycle | noun | `nikila` | OK | - | 1 | I add laundry detergent and start the wash cycle. |
| drying | noun | `tulaio`（既存の語） | 既存（dry の語形変化） | - | 1 | She hangs wet shirts and socks on the balcony drying rack. |
| rack | noun | `lasa` | OK（同形: rag） | - | 1 | She hangs wet shirts and socks on the balcony drying rack. |
| living | noun | `lipo`（既存の語） | 既存（live の語形変化） | - | 1 | We relax on the comfortable sofa in the living room. |
| sofa | noun | `wopa` | OK（同形: pot） | - | 1 | We relax on the comfortable sofa in the living room. |
| asleep | noun | `asula` | OK | - | 1 | We fall asleep peacefully in the dark and quiet room. |

仮の形です（何も保存していません）。品詞は語の意味で確かめ、辞書に入れるときは WORKFLOW §2 の手順を通してください。
