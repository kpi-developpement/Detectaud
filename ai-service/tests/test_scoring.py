"""Scoring regression tests built from real false positives seen in production."""
from app.keyword_engine import get_default_keywords, scan_keywords_in_segments
from app.schemas import TranscriptSegment, TranscriptWord
from app.semantic_fraud import analyze_fraud_semantics


def seg(start, text, probs=None):
    """Segment with word timings (0.4 s per word) and optional per-word probabilities."""
    words = []
    t = start
    for i, w in enumerate(text.split()):
        p = probs.get(i, 0.95) if probs else 0.95
        words.append(TranscriptWord(w=w, s=round(t, 2), e=round(t + 0.35, 2), p=p))
        t += 0.4
    return TranscriptSegment(start_sec=start, end_sec=round(t, 2), text=text, words=words)


def analyze(*segments):
    text = " ".join(s.text for s in segments)
    matches = scan_keywords_in_segments(text, list(segments), get_default_keywords())
    return matches, analyze_fraud_semantics(text, matches, list(segments))


def test_facebook_heard_for_freebox_is_discarded():
    m, r = analyze(seg(10, "il faut redémarrer la Facebook du client après le passage du technicien"))
    assert m[0].assessment == "LIKELY_MISHEARD"
    assert r["verdict"] == "CLEAN"


def test_partenaire_d_arrange_is_a_transcription_error():
    m, r = analyze(seg(3, "bonjour je suis technicien Kyntus partenaire d'arrange pour votre fibre"))
    assert m[0].assessment == "LIKELY_MISHEARD"
    assert r["verdict"] == "CLEAN"


def test_ca_vous_arrange_is_benign():
    m, r = analyze(seg(3, "je peux passer demain à dix heures si ça vous arrange"))
    assert m[0].assessment == "BENIGN_CONTEXT"
    assert r["verdict"] == "CLEAN"


def test_photo_of_the_pto_is_benign():
    m, r = analyze(seg(5, "envoie-moi une photo de la PTO et du boîtier quand tu as fini"))
    assert all(x.assessment == "BENIGN_CONTEXT" for x in m)
    assert r["verdict"] == "CLEAN"


def test_cash_is_a_clear_alert():
    m, r = analyze(seg(30, "tu me donnes cinquante euros en cash et je valide ton dossier"))
    assert r["verdict"] == "FRAUD_ALERT"
    assert r["risk_score"] >= 70


def test_whatsapp_plus_cash_scores_higher_than_cash_alone():
    _, alone = analyze(seg(30, "tu me donnes le cash ce soir"))
    _, both = analyze(seg(30, "tu me donnes le cash ce soir"), seg(80, "écris moi sur WhatsApp pas ici"))
    assert both["risk_score"] > alone["risk_score"]


def test_repetitions_are_merged_and_do_not_inflate():
    _, once = analyze(seg(30, "tu me donnes le cash ce soir"))
    m, many = analyze(seg(30, "le cash le cash le cash tu me donnes le cash"))
    assert len(m) == 1 and m[0].occurrences == 4
    assert many["risk_score"] == once["risk_score"]


def test_low_confidence_strong_word_goes_to_review_not_alert():
    m, r = analyze(seg(30, "il m'a parlé de cash hier", probs={4: 0.32}))
    assert m[0].assessment == "LOW_CONFIDENCE"
    assert r["verdict"] == "TO_REVIEW"


def test_single_ambiguous_word_outside_tech_context_is_not_an_alert():
    _, r = analyze(seg(30, "tu me réserves ça pour samedi"))
    assert r["verdict"] in ("CLEAN", "TO_REVIEW")
    assert not r["fraud_detected"]


def test_marker_uses_word_timestamp():
    m, _ = analyze(seg(100, "alors voilà tu me donnes le cash ce soir"))
    assert m[0].timestamp_sec == 102.4  # 7th word, 0.4 s per word


def test_old_recordings_without_words_still_work():
    s = TranscriptSegment(start_sec=0, end_sec=10, text="on se fait un virement en cash discret")
    m, r = analyze(s)
    assert {x.keyword for x in m} >= {"Cash", "Virement"}
    assert r["verdict"] == "FRAUD_ALERT"


def test_coded_pattern_without_keyword_is_suspect():
    _, r = analyze(seg(12, "on règle ça de la main à la main sans facture"))
    assert r["verdict"] == "SUSPECT_AI"


def test_clean_call():
    m, r = analyze(seg(0, "bonjour je vous appelle pour le rendez-vous de raccordement fibre de demain"))
    assert m == [] and r["verdict"] == "CLEAN" and r["risk_score"] == 0


def test_collusion_cue_overrides_technical_context():
    from app.keyword_engine import scan_keywords_in_segments
    from app.schemas import TranscriptSegment

    text = "le technicien pour la fibre on peut s arranger en cash entre nous personne ne saura"
    seg = TranscriptSegment(start_sec=0, end_sec=8, text=text)
    m = [x for x in scan_keywords_in_segments(text, [seg]) if x.keyword.lower().startswith("arrang")]
    assert m and m[0].assessment == "SUSPECT"

    text2 = "le technicien passe demain pour la fibre si ca vous arrange"
    seg2 = TranscriptSegment(start_sec=0, end_sec=8, text=text2)
    m2 = [x for x in scan_keywords_in_segments(text2, [seg2]) if x.keyword.lower().startswith("arrang")]
    assert m2 and m2[0].assessment == "BENIGN_CONTEXT"
