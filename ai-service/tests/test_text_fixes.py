from app.keyword_engine import scan_keywords_in_segments
from app.main import _build_response
from app.schemas import KeywordInput, TranscriptSegment, TranscriptWord
from app.text_fixes import fix_segments, fix_text


def W(w, s, p=0.9):
    return TranscriptWord(w=w, s=s, e=s + 0.4, p=p)


def test_misheard_business_words_are_fixed_in_words_and_text():
    seg = TranscriptSegment(
        start_sec=0, end_sec=4, text="le Ufi de la live box, Quintos",
        words=[W(" le", 0), W(" Ufi", 0.4, 0.3), W(" de", 0.8), W(" la", 1.2), W(" live", 1.6), W(" box,", 2.0), W(" Quintos", 2.4)],
    )
    assert fix_segments([seg]) == 3
    assert seg.text == "le wifi de la Livebox, Kyntus"
    livebox = [w for w in seg.words if "Livebox" in w.w][0]
    assert (livebox.s, livebox.e) == (1.6, 2.4)  # spans the two heard words


def test_plain_text_fix_keeps_punctuation():
    assert fix_text("Le wi fi ne marche pas. Quintos!") == ("Le wifi ne marche pas. Kyntus!", 2)


def test_build_response_uses_fixed_text():
    seg = TranscriptSegment(start_sec=0, end_sec=2, text="je suis de Quintos", words=[W(" je", 0), W(" suis", 0.4), W(" de", 0.8), W(" Quintos", 1.2)])
    r = _build_response("je suis de Quintos", "fr", 2.0, [seg], [])
    assert "Kyntus" in r.transcript and "Quintos" not in r.transcript


KW = [KeywordInput(term="arnaque", list_name="LISTE_1", active=True)]


def _seg(word, p):
    return [TranscriptSegment(start_sec=0, end_sec=3, text=f"c'est une {word}",
                              words=[W(" c'est", 0), W(" une", 0.5), W(f" {word}", 1.0, p)])]


def test_sound_alike_keyword_on_uncertain_word_is_flagged_but_weak():
    m = scan_keywords_in_segments("c'est une arnac", _seg("arnac", 0.3), KW)
    assert len(m) == 1
    assert m[0].match_type == "PHONETIC"
    assert m[0].assessment == "LOW_CONFIDENCE" and m[0].weight <= 0.45
    assert "arnac" in m[0].reason


def test_sound_alike_ignored_when_whisper_was_sure():
    assert scan_keywords_in_segments("c'est une arnac", _seg("arnac", 0.95), KW) == []
