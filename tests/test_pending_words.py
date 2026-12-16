"""tools/pending_words.py のテスト（辞書は読むだけ。何も書き換えないことも確かめる）。"""

import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "tools"))

import pending_words  # noqa: E402

FILES = [ROOT / "dictionary" / n for n in ("final.csv", "glossary_en.csv", "anti_additions.csv", "word_review.csv")]


def test_parse_word_default_pos():
    assert pending_words.parse_word("Walrus") == ("walrus", "noun")
    assert pending_words.parse_word("quickly") == ("quickly", "adv")
    assert pending_words.parse_word("hurry:verb") == ("hurry", "verb")


def test_parse_word_rejects_unknown_pos():
    try:
        pending_words.parse_word("walrus:prep")
    except ValueError:
        return
    raise AssertionError("ValueError が出るはず")


def test_existing_word_is_not_coined_again():
    taken, verbs, english = pending_words.load_state()
    result = pending_words.propose([("pigeon", "noun", 0, "")], taken, verbs, english)[0]
    assert result["status"] == "既存" and result["form"] == "jipea"


def test_new_word_gets_a_valid_form_not_in_dictionary():
    taken, verbs, english = pending_words.load_state()
    result = pending_words.propose([("walrus", "noun", 0, "")], taken, verbs, english)[0]
    assert result["status"] == "OK"
    assert result["form"].endswith("a") and result["form"] not in taken


def test_proposals_do_not_collide_with_each_other():
    taken, verbs, english = pending_words.load_state()
    items = [(w, "noun", 0, "") for w in ("walrus", "lantern2", "narwhal", "ocelot", "pangolin")]
    forms = [r["form"] for r in pending_words.propose(items, taken, verbs, english)]
    assert len(set(forms)) == len(forms)


def test_same_input_gives_same_form():
    taken, verbs, english = pending_words.load_state()
    a = pending_words.propose([("walrus", "noun", 0, "")], taken, verbs, english)[0]["form"]
    b = pending_words.propose([("walrus", "noun", 0, "")], taken, verbs, english)[0]["form"]
    assert a == b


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
    assert "walrus" in words and "and" not in words and "the" not in words
    assert all(w.isascii() for w in words)


def test_inflected_form_of_existing_word_is_not_coined():
    taken, verbs, english = pending_words.load_state()
    result = pending_words.propose([("pigeons", "noun", 0, "")], taken, verbs, english)[0]
    assert result["status"].startswith("既存") and result["form"] == "jipea"
