"""tools/pending_words.py のテスト（辞書は読むだけ。何も書き換えないことも確かめる）。"""

import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "tools"))

import pending_words  # noqa: E402

FILES = [ROOT / "dictionary" / n for n in ("final.csv", "glossary_en.csv", "anti_additions.csv", "word_review.csv")]


def run(*items):
    taken, verbs, pos_of, e2w = pending_words.load_state()
    return pending_words.propose([(w, p, 0, "") for w, p in items], taken, verbs, pos_of, e2w)


def test_parse_word_default_pos():
    assert pending_words.parse_word("Walrus") == ("walrus", "noun")
    assert pending_words.parse_word("quickly") == ("quickly", "adv")
    assert pending_words.parse_word("hopeful") == ("hopeful", "adj")
    assert pending_words.parse_word("hurry:verb") == ("hurry", "verb")


def test_parse_word_rejects_unknown_pos():
    try:
        pending_words.parse_word("walrus:prep")
    except ValueError:
        return
    raise AssertionError("ValueError が出るはず")


def test_existing_word_is_not_coined_again():
    result = run(("pigeon", "noun"))[0]
    assert result["status"] == "既存" and result["form"] == "jipea"


def test_new_word_gets_a_valid_form_not_in_dictionary():
    taken = pending_words.load_state()[0]
    result = run(("walrus", "noun"))[0]
    assert result["status"] == "OK" and result["form"].endswith("a") and result["form"] not in taken


def test_form_does_not_depend_on_other_words_in_the_same_run():
    alone = run(("walrus", "noun"))[0]["form"]
    with_others = {r["word"]: r["form"] for r in run(("narwhal", "noun"), ("walrus", "noun"), ("ocelot", "noun"))}
    assert with_others["walrus"] == alone
    assert run(("walrus", "noun"))[0]["form"] == alone


def test_same_form_for_different_words_is_flagged_not_changed(monkeypatch):
    monkeypatch.setattr(pending_words.coin_words, "coin", lambda *a, **k: "wakesa")
    rows = run(("walrus", "noun"), ("narwhal", "noun"))
    assert rows[0]["form"] == rows[1]["form"] == "wakesa"
    assert "同形: narwhal" in rows[0]["status"] and "同形: walrus" in rows[1]["status"]


def test_existing_word_lookup_checks_part_of_speech():
    # answer / fear / plan は、名詞（anusa・kowa・puloa）と動詞（anuso・kowo・pulao）が別の語
    for word, noun, verb in (("answer", "anusa", "anuso"), ("fear", "kowa", "kowo"), ("plan", "puloa", "pulao")):
        assert run((word, "verb"))[0]["form"] == verb
        assert run((word, "noun"))[0]["form"] == noun


def test_other_part_of_speech_shares_the_stem_when_coining():
    # 同じ英語の別品詞だけがある語は、語幹を共有して造語する（coin_words.py と同じ）。cook のような組を探す
    taken, verbs, pos_of, e2w = pending_words.load_state()
    pairs = [(en, p) for (en, p) in e2w if p == "noun" and (en, "verb") not in e2w and (en, "adj") not in e2w and len(en) > 3]
    assert pairs  # 少なくとも1語はあるはず
    en, _ = pairs[0]
    row = pending_words.propose([(en, "verb", 0, "")], taken, verbs, pos_of, e2w)[0]
    assert "語幹を共有" in row["note"]


def test_inflected_forms_of_existing_words_are_not_coined():
    assert run(("pigeons", "noun"))[0]["status"].startswith("既存")
    assert run(("running", "noun"))[0]["form"] == "lanona"    # 子音を重ねる -ing（run → lano、動名詞は動詞 + na）
    assert run(("cutting", "noun"))[0]["form"] == "katona"


def test_plural_of_unknown_word_is_coined_from_the_base_form():
    row = run(("walruses", "noun"))[0]
    assert "原形 walrus" in row["note"] and row["form"] == run(("walrus", "noun"))[0]["form"]


def test_numbers_and_function_words_are_not_coined():
    assert run(("five", "noun"))[0]["status"].startswith("対象外")
    assert run(("the", "noun"))[0]["status"].startswith("対象外")


def test_nothing_is_written(capsys):
    before = [p.read_bytes() for p in FILES]
    assert pending_words.main(["walrus", "hurry:verb"]) == 0
    assert [p.read_bytes() for p in FILES] == before
    assert "何も保存していません" in capsys.readouterr().out


def test_from_sentences_skips_function_words_and_japanese(tmp_path):
    path = tmp_path / "s.txt"
    path.write_text("I see a walrus and the walrus.\n私はセイウチを見た。\n", encoding="utf-8")
    items = pending_words.items_from_sentences(path)
    words = [w for w, *_ in items]
    assert "walrus" in words and all(w.isascii() for w in words)      # 機能語は、ここでは落とさず、propose と出力の側で省く


def run_estimated(*words):
    taken, verbs, pos_of, e2w = pending_words.load_state()
    return pending_words.propose([(w, pending_words.default_pos(w), 0, "", True) for w in words], taken, verbs, pos_of, e2w)


def test_estimated_pos_looks_up_existing_words_of_any_part_of_speech():
    # vegetable・detective・radish は、-ive・-ish などで形容詞と推定せず、既存の名詞を示す
    for row, form in zip(run_estimated("vegetable", "detective", "radish"), ("weja", "keteka", "latika")):
        assert row["form"] == form and row["status"].startswith("既存")


def test_explicit_pos_is_strict_and_shares_the_stem():
    taken, verbs, pos_of, e2w = pending_words.load_state()
    row = pending_words.propose([("vegetable", "adj", 0, "", False)], taken, verbs, pos_of, e2w)[0]
    assert "語幹を共有" in row["note"] and row["form"] != "weja"


def test_default_pos_only_uses_clear_suffixes():
    assert pending_words.default_pos("careful") == "adj"
    assert pending_words.default_pos("detective") == "noun"
    assert pending_words.default_pos("radish") == "noun"
    assert pending_words.default_pos("vegetable") == "noun"


def test_gerund_of_existing_verb_is_verb_plus_na():
    row = run(("cooking", "noun"))[0]
    assert row["form"] == "kukona" and "動名詞" in row["status"]


def test_existing_word_is_looked_up_before_the_stopword_check():
    row = run(("second", "noun"))[0]
    assert row["form"] == "sekopa" and row["status"] == "既存"


def test_ly_adverb_with_existing_adjective_is_derived_not_registered():
    rows = {r["word"]: r for r in run(("happily", "adv"))}
    assert rows["happily"]["form"] == "api" and rows["happily"]["status"].startswith("派生")


def test_function_words_in_the_dictionary_are_never_coined_even_with_explicit_pos():
    for word, form in (("her", "li"), ("during", "tupite"), ("because", "pikosu"), ("someone", "somena"), ("nothing", "noka")):
        for pos in ("noun", "verb"):
            row = run((word, pos))[0]
            assert row["form"] == form and row["status"].startswith("既存（機能語"), (word, pos, row)


def test_wh_and_relative_words_missing_from_the_dictionary_are_not_coined():
    for word in ("which", "whose"):
        assert run((word, "noun"))[0]["status"].startswith("対象外")


def test_derived_adverb_form_that_collides_with_a_dictionary_word_is_not_called_derived():
    taken, verbs, pos_of, e2w = pending_words.load_state()
    row = pending_words.propose([("hardly", "adv", 0, "")], taken, verbs, pos_of, e2w, pending_words.load_meanings())[0]
    assert row["form"] == "-" and "同形" in row["status"] and "aluki" in row["status"]


def test_ly_without_an_adjective_is_estimated_as_a_noun():
    row = run_estimated("jelly")[0]
    assert row["pos"] == "noun" and row["status"] in ("OK",) or row["status"].startswith("OK")


def test_sentence_output_hides_function_words_and_says_how_many(tmp_path, capsys):
    path = tmp_path / "s.txt"
    path.write_text("They enjoy a warm and hearty breakfast.\nShe washes her hands and gargles at the sink.\n", encoding="utf-8")
    assert pending_words.main(["--from-sentences", str(path)]) == 0
    out = capsys.readouterr().out
    assert "| hearty |" in out and "| the |" not in out and "| and |" not in out and "機能語・数詞として省いた語" in out
