import json
import logging
import os
import re
from typing import List, Optional, Tuple

import httpx

from .config import settings
from .keyword_engine import TIER_POINTS, strip_accents
from .schemas import KeywordMatchOut, SemanticSignalOut, TranscriptSegment

logger = logging.getLogger("detectaud.semantic")

# ==============================================================================
# 100% Local Contextual Fraud Pattern Graph (French Telecom / Field Operations)
# Detects coded / paraphrased fraud even when speakers avoid exact LISTE 1/2 words,
# AND explains the business typology when keywords ARE triggered.
# ==============================================================================
CODED_FRAUD_PATTERNS: List[Tuple[str, str, str, float]] = [
    (
        "TRANSACTION_OCCULTE",
        "Paiement hors circuit officiel (espèces / main à la main)",
        r"\b(de la main a la main|en especes|sous la table|petit billet|sans facture|hors facture|hors facturation|sans passer par (la boite|kyntus|le bureau|la societe)|entre nous deux)\b",
        0.92,
    ),
    (
        "TRANSACTION_OCCULTE",
        "Proposition chiffrée contre intervention ou validation",
        r"\b(\d{2,4}\s*(euros?|€|balles|dirhams?|dh))\b.{0,55}\b(valide|passe|dossier|priorite|aujourd'hui|tout de suite|directement|sans trace)\b",
        0.86,
    ),
    (
        "CANAL_PRIVE",
        "Migration vers ligne personnelle / hors enregistrement",
        r"\b(mon zero six|ton zero six|mon 06|ton 06|mon 07|ton 07|numero personnel|ligne perso|appelle[- ]moi en direct|pas sur cette ligne|ligne est enregistree|appel enregistre)\b",
        0.89,
    ),
    (
        "DISSIMULATION",
        "Dissimulation ou manipulation de dossier / trace",
        r"\b(sans laisser de trace|personne ne saura|ni vu ni connu|ne dis rien au superviseur|change la date|modifie le rapport|faux compte[- ]rendu)\b",
        0.93,
    ),
    (
        "ARRANGEMENT_ILLICITE",
        "Arrangement ou contrepartie implicite",
        r"\b(on peut s'entendre|je fais passer ton dossier avant|tu me dois une|renvoi d'ascenseur|petit coup de pouce contre)\b",
        0.84,
    ),
]

# Keyword-to-typology mapping for rich French audit explanations
KEYWORD_TYPOLOGY_MAP = {
    "TRANSACTION_OCCULTE": {
        "virement", "argent", "cash", "commission", "pourboire", "rib",
        "contrepartie", "cadeau", "liquide", "recharge", "dedommager",
        "compenser", "retribuer", "recompenser", "regale", "virer",
    },
    "CANAL_PRIVE": {
        "whatsapp", "perso", "prive", "facebook", "tinder", "raccroche",
        "ailleurs", "masque", "indicatif", "bip", "pseudo",
    },
    "DISSIMULATION": {
        "discret", "secret", "efface", "supprime", "trace", "couvrir",
        "antidater", "falsifier", "simuler", "reutiliser", "balancer", "coincer",
    },
    "ARRANGEMENT_ILLICITE": {
        "arrange", "arrangement", "depanne", "faveur", "geste", "deal",
        "ascenseur", "gagnant", "negocier", "motiver", "soigner", "convenu",
        "promis", "habitue", "previens", "privilegie", "exclusivite", "reserve",
    },
}

class LocalCustomCamembertClassifier:
    """
    Loads a locally fine-tuned CamemBERT fraud classifier from disk if trained by Kyntus
    via `training/train_camembert_fraud.py`. 100% offline, zero external API calls.
    """

    def __init__(self) -> None:
        self._pipeline = None
        self._checked = False

    def predict(self, text: str) -> Optional[Tuple[bool, float]]:
        model_dir = settings.CUSTOM_CAMEMBERT_MODEL_DIR
        if not os.path.isdir(model_dir) or not os.path.isfile(
            os.path.join(model_dir, "config.json")
        ):
            return None

        if not self._checked:
            self._checked = True
            try:
                from transformers import pipeline  # type: ignore

                self._pipeline = pipeline(
                    "text-classification",
                    model=model_dir,
                    tokenizer=model_dir,
                    truncation=True,
                    max_length=512,
                )
                logger.info("Loaded custom fine-tuned CamemBERT fraud model from %s", model_dir)
            except Exception as exc:
                logger.warning("Could not load custom CamemBERT model: %s", exc)
                self._pipeline = None

        if self._pipeline is None:
            return None

        try:
            result = self._pipeline(text[:2000])[0]
            label = str(result.get("label", "")).upper()
            score = float(result.get("score", 0.0))
            is_fraud = label in ("FRAUD", "LABEL_1", "1")
            return (is_fraud, score if is_fraud else 1.0 - score)
        except Exception as exc:
            logger.warning("Custom CamemBERT inference error: %s", exc)
            return None

    def is_available(self) -> bool:
        model_dir = settings.CUSTOM_CAMEMBERT_MODEL_DIR
        return os.path.isdir(model_dir) and os.path.isfile(
            os.path.join(model_dir, "config.json")
        )


camembert_classifier = LocalCustomCamembertClassifier()


def _fmt_time(sec: float) -> str:
    sec = max(0, int(sec))
    return f"{sec // 60:02d}:{sec % 60:02d}"


def _query_local_ollama(transcript: str, keyword_matches: List[KeywordMatchOut], signals: List[SemanticSignalOut]) -> Optional[dict]:
    """Second opinion of a local LLM, ONLY for calls already flagged. Returns
    {"classification": FRAUD|LEGIT|TRANSCRIPTION_ERROR, "confidence": 0..1, "explanation": str}."""
    if not settings.LOCAL_OLLAMA_URL or not transcript.strip():
        return None
    excerpts = []
    for m in keyword_matches:
        if m.assessment in ("SUSPECT", "LOW_CONFIDENCE"):
            conf = f", confiance {round(m.confidence * 100)} %" if m.confidence is not None else ""
            excerpts.append(f"- [{_fmt_time(m.timestamp_sec)}] mot « {m.matched_text} »{conf} : {m.context_snippet}")
    for sg in signals:
        excerpts.append(f"- [{_fmt_time(sg.timestamp_sec)}] {sg.label} : {sg.excerpt}")
    prompt = (
        "Tu es auditeur anti-fraude chez Kyntus, sous-traitant fibre partenaire d'Orange. Les appels sont entre "
        "techniciens, clients et collègues ; la transcription automatique (audio téléphone 8 kHz) contient des "
        "erreurs (ex. « Freebox » ou « sur site » transcrits « Facebook », « d'Orange » transcrit « d'arrange »). "
        "Fraude = paiement ou cadeau hors circuit, demande de passer par WhatsApp/numéro perso pour éviter "
        "l'enregistrement, falsification de compte-rendu ou de date, arrangement contre contrepartie.\n"
        "Passages signalés :\n" + "\n".join(excerpts[:8]) + "\n\n"
        f"Transcription (début) :\n{transcript[:2500]}\n\n"
        "Classe l'appel. Réponds UNIQUEMENT en JSON : "
        '{"classification": "FRAUD" | "LEGIT" | "TRANSCRIPTION_ERROR", "confidence": <0..1>, '
        '"explanation": "<une phrase courte en français>"}'
    )
    try:
        resp = httpx.post(
            f"{settings.LOCAL_OLLAMA_URL.rstrip('/')}/api/generate",
            json={
                "model": settings.LOCAL_OLLAMA_MODEL,
                "prompt": prompt,
                "stream": False,
                "format": "json",
                "options": {"temperature": 0.1, "num_predict": 160},
            },
            timeout=settings.LOCAL_OLLAMA_TIMEOUT_SEC,
        )
        if resp.status_code == 200:
            parsed = json.loads(resp.json().get("response", "{}"))
            cls = str(parsed.get("classification", "")).upper().strip()
            if cls not in ("FRAUD", "LEGIT", "TRANSCRIPTION_ERROR"):
                return None
            conf = float(parsed.get("confidence", 0.0) or 0.0)
            return {
                "classification": cls,
                "confidence": max(0.0, min(1.0, conf if conf <= 1 else conf / 100)),
                "explanation": str(parsed.get("explanation", "")).strip(),
            }
    except Exception as exc:
        logger.info("Local Ollama review skipped (%s)", exc)
    return None


def keyword_risk(keyword_matches: List[KeywordMatchOut]) -> Tuple[float, set, bool]:
    """Risk points from keywords: the strongest distinct keyword counts fully, the next ones
    less and less (repetition never inflates the score). Returns (points, categories, has_certain_strong)."""
    best: dict = {}
    moments: dict = {}
    for m in keyword_matches:
        norm = strip_accents(m.keyword)
        pts = TIER_POINTS.get(m.tier, 45.0) * m.weight
        best[norm] = max(best.get(norm, 0.0), pts)
        if m.weight >= 0.5:
            moments.setdefault(norm, set()).add(m.moment_id)
    ranked = sorted(best.values(), reverse=True)
    if not ranked or ranked[0] <= 0:
        return 0.0, set(), False
    points = ranked[0] + 0.5 * (ranked[1] if len(ranked) > 1 else 0) + 0.3 * sum(ranked[2:])
    # The same word coming back in several separate moments is a (small) aggravating factor
    points += min(10.0, 4.0 * sum(max(0, len(v) - 1) for v in moments.values()))
    cats = set()
    for norm, pts in best.items():
        if pts >= 20:
            for cat, kw_set in KEYWORD_TYPOLOGY_MAP.items():
                if norm in kw_set:
                    cats.add(cat)
    points += 8.0 * max(0, len(cats) - 1)
    strong_certain = any(m.tier == "STRONG" and m.assessment == "SUSPECT" and m.weight >= 0.85 for m in keyword_matches)
    return min(100.0, points), cats, strong_certain


def analyze_fraud_semantics(
    transcript: str,
    keyword_matches: List[KeywordMatchOut],
    segments: Optional[List[TranscriptSegment]] = None,
) -> dict:
    effective_segments = segments if segments else [TranscriptSegment(start_sec=0.0, end_sec=0.0, text=transcript)]

    # 1. Coded / paraphrased fraud patterns (no keyword needed)
    signals: List[SemanticSignalOut] = []
    categories_set = set()
    for seg in effective_segments:
        norm_seg = strip_accents(seg.text)
        for cat, label, regex, conf in CODED_FRAUD_PATTERNS:
            if re.search(regex, norm_seg):
                categories_set.add(cat)
                signals.append(SemanticSignalOut(category=cat, label=label, confidence=conf, excerpt=seg.text, timestamp_sec=seg.start_sec))

    # 2. Keywords, weighted by tier, hearing confidence and context
    kw_points, kw_cats, strong_certain = keyword_risk(keyword_matches)
    categories_set |= kw_cats
    signal_points = 0.0
    if signals:
        signal_points = max(sg.confidence for sg in signals) * 100 + (7 if len(signals) >= 2 else 0)
    semantic = signal_points

    engines_used = ["local-hybrid-fr-v2"]
    camembert_pred = camembert_classifier.predict(transcript) if transcript.strip() else None
    if camembert_pred is not None:
        engines_used.append("camembert-kyntus-finetuned")
        semantic = 0.45 * semantic + 0.55 * camembert_pred[1] * 100

    risk = max(kw_points, semantic) + (10 if kw_points >= 20 and semantic >= 60 else 0)
    risk = int(round(min(100.0, risk)))

    def verdict_for(r: int) -> str:
        if r >= settings.RISK_ALERT_THRESHOLD:
            return "FRAUD_ALERT" if kw_points >= semantic else "SUSPECT_AI"
        if r >= settings.RISK_REVIEW_THRESHOLD:
            return "TO_REVIEW"
        return "CLEAN"

    verdict = verdict_for(risk)

    # 3. Local LLM as a second filter, only on flagged calls
    llm = None
    if verdict != "CLEAN":
        llm = _query_local_ollama(transcript, keyword_matches, signals)
    if llm is not None:
        engines_used.append(f"local-ollama({settings.LOCAL_OLLAMA_MODEL})")
        cls, conf = llm["classification"], llm["confidence"]
        if cls in ("LEGIT", "TRANSCRIPTION_ERROR") and conf >= 0.75 and not strong_certain and signal_points < 85:
            risk = min(risk, settings.RISK_REVIEW_THRESHOLD - 1 if verdict == "TO_REVIEW" else settings.RISK_ALERT_THRESHOLD - 1)
            verdict = verdict_for(risk)
        elif cls == "FRAUD" and conf >= 0.8 and verdict == "TO_REVIEW":
            risk = max(risk, settings.RISK_ALERT_THRESHOLD)
            verdict = "FRAUD_ALERT" if keyword_matches else "SUSPECT_AI"

    fraud_detected = verdict in ("FRAUD_ALERT", "SUSPECT_AI")
    discarded = [m for m in keyword_matches if m.assessment in ("BENIGN_CONTEXT", "LIKELY_MISHEARD")]
    potential_fp_hint = bool(keyword_matches) and (
        verdict in ("CLEAN", "TO_REVIEW") or len(discarded) == len(keyword_matches)
    )

    explanation = _build_explanation(keyword_matches, sorted(categories_set), signals, verdict, llm)
    return {
        "fraud_detected": fraud_detected,
        "verdict": verdict,
        "risk_score": risk,
        "semantic_score": int(round(min(100.0, semantic))),
        "semantic_categories": sorted(categories_set),
        "semantic_signals": signals,
        "ai_explanation": explanation,
        "potential_false_positive_hint": potential_fp_hint,
        "engine_used": " + ".join(engines_used),
        "llm_review": llm["classification"] if llm else None,
    }


CATEGORY_LABELS_FR = {
    "TRANSACTION_OCCULTE": "paiement ou gratification hors circuit",
    "CANAL_PRIVE": "bascule vers un canal privé non tracé",
    "DISSIMULATION": "dissimulation ou manipulation de trace",
    "ARRANGEMENT_ILLICITE": "arrangement personnel ou favoritisme",
}


def _quote(m: KeywordMatchOut) -> str:
    return f"« {m.keyword} » ({_fmt_time(m.timestamp_sec)})"


def _build_explanation(
    keyword_matches: List[KeywordMatchOut],
    categories: List[str],
    signals: List[SemanticSignalOut],
    verdict: str,
    llm: Optional[dict],
) -> str:
    """One or two short sentences: the conclusion, then what was set aside."""
    kept = [m for m in keyword_matches if m.assessment == "SUSPECT"]
    unsure = [m for m in keyword_matches if m.assessment == "LOW_CONFIDENCE"]
    misheard = [m for m in keyword_matches if m.assessment == "LIKELY_MISHEARD"]
    benign = [m for m in keyword_matches if m.assessment == "BENIGN_CONTEXT"]
    parts: List[str] = []

    if verdict in ("FRAUD_ALERT", "SUSPECT_AI"):
        if kept:
            strong = [m for m in kept if m.tier == "STRONG"] or kept
            parts.append("Indicateurs retenus : " + ", ".join(_quote(m) for m in strong[:4]) + ".")
        elif signals:
            parts.append(f"Formulation suspecte sans mot-clé exact : {signals[0].label.lower()}.")
        if categories:
            parts.append("Typologie : " + ", ".join(CATEGORY_LABELS_FR.get(c, c) for c in categories[:2]) + ".")
    elif verdict == "TO_REVIEW":
        what = kept or unsure or signals
        if unsure and not kept:
            parts.append("Signal faible à écouter : " + ", ".join(f"« {m.keyword} » ({round((m.confidence or 0) * 100)} % de confiance)" for m in unsure[:3]) + ".")
        elif kept:
            parts.append("Signal faible à écouter : " + ", ".join(_quote(m) for m in kept[:3]) + ".")
        elif what:
            parts.append(f"Signal faible : {signals[0].label.lower()}.")
    elif not keyword_matches and not signals:
        return "Aucun indicateur de fraude dans la conversation."
    else:
        parts.append("Aucun indicateur de fraude retenu.")

    set_aside = []
    if misheard:
        set_aside.append(", ".join(f"« {m.keyword} »" for m in misheard[:3]) + " probablement mal transcrit")
    if benign:
        set_aside.append(", ".join(f"« {m.keyword} »" for m in benign[:3]) + " en contexte normal")
    if set_aside:
        parts.append("Écartés : " + " ; ".join(set_aside) + ".")
    if llm and llm.get("explanation"):
        label = {"FRAUD": "fraude", "LEGIT": "appel légitime", "TRANSCRIPTION_ERROR": "erreur de transcription"}[llm["classification"]]
        parts.append(f"Avis IA locale ({label}) : {llm['explanation']}")
    return " ".join(parts)
