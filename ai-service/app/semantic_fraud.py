import json
import logging
import os
import re
from typing import List, Optional, Tuple

import httpx

from .config import settings
from .keyword_engine import strip_accents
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

# Words that sometimes appear in standard administrative/technical calls when isolated
AMBIGUOUS_SINGLETON_WORDS = {"facturation", "photo", "profil", "reserve", "depanne"}
BENIGN_ADMIN_CONTEXT_RE = re.compile(
    r"\b(service facturation|service client|ticket|boitier|fibre|prise optique|support technique|facture mensuelle|espace client|dossier technique)\b"
)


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


def _query_local_ollama(transcript: str) -> Optional[Tuple[int, str]]:
    """
    Optional connector to a 100% local Ollama container on the internal network.
    Only runs if LOCAL_OLLAMA_URL is explicitly configured.
    """
    if not settings.LOCAL_OLLAMA_URL or not transcript.strip():
        return None

    prompt = (
        "Tu es un auditeur anti-fraude interne pour des appels téléphoniques en français. "
        "Analyse cette transcription et détermine s'il y a suspicion de fraude, pot-de-vin, "
        "arrangement en espèces/virement, contournement vers WhatsApp/numéro personnel, ou falsification. "
        'Réponds UNIQUEMENT en JSON valide: {"semantic_score": <0-100>, "explanation": "<1 phrase courte en français>"}\n\n'
        f"Transcription:\n{transcript[:2500]}"
    )
    try:
        resp = httpx.post(
            f"{settings.LOCAL_OLLAMA_URL.rstrip('/')}/api/generate",
            json={
                "model": settings.LOCAL_OLLAMA_MODEL,
                "prompt": prompt,
                "stream": False,
                "format": "json",
                "options": {"temperature": 0.1},
            },
            timeout=12.0,
        )
        if resp.status_code == 200:
            raw = resp.json().get("response", "{}")
            parsed = json.loads(raw)
            score = max(0, min(100, int(parsed.get("semantic_score", 0))))
            explanation = str(parsed.get("explanation", "")).strip()
            return score, explanation
    except Exception as exc:
        logger.debug("Local Ollama not reachable (%s), continuing with built-in engine.", exc)
    return None


def analyze_fraud_semantics(
    transcript: str,
    keyword_matches: List[KeywordMatchOut],
    segments: Optional[List[TranscriptSegment]] = None,
) -> dict:
    effective_segments = (
        segments
        if segments and len(segments) > 0
        else [TranscriptSegment(start_sec=0.0, end_sec=0.0, text=transcript)]
    )

    signals: List[SemanticSignalOut] = []
    categories_set = set()
    norm_full = strip_accents(transcript)

    # 1. Scan segments for coded/paraphrased fraud patterns (even without LISTE 1/2 keywords!)
    for seg in effective_segments:
        norm_seg = strip_accents(seg.text)
        for cat, label, regex, conf in CODED_FRAUD_PATTERNS:
            if re.search(regex, norm_seg):
                categories_set.add(cat)
                signals.append(
                    SemanticSignalOut(
                        category=cat,
                        label=label,
                        confidence=conf,
                        excerpt=seg.text,
                        timestamp_sec=seg.start_sec,
                    )
                )

    # 2. Classify typology of matched keywords (LISTE_1 & LISTE_2 have EQUAL weight)
    unique_norm_keywords = {strip_accents(m.keyword) for m in keyword_matches}
    for norm_kw in unique_norm_keywords:
        for cat, kw_set in KEYWORD_TYPOLOGY_MAP.items():
            if norm_kw in kw_set:
                categories_set.add(cat)

    # 3. Check benign administrative context hint (only when a single ambiguous word like "Facturation" matched)
    potential_fp_hint = False
    if (
        len(unique_norm_keywords) == 1
        and unique_norm_keywords.issubset(AMBIGUOUS_SINGLETON_WORDS)
        and len(signals) == 0
        and BENIGN_ADMIN_CONTEXT_RE.search(norm_full) is not None
    ):
        potential_fp_hint = True

    # 4. Compute semantic score (0..100)
    base_semantic = 0
    if signals:
        max_conf = max(s.confidence for s in signals)
        base_semantic = int(round(max_conf * 100))
        if len(signals) >= 2:
            base_semantic = min(98, base_semantic + 7)
    elif unique_norm_keywords:
        if potential_fp_hint:
            base_semantic = 35
        else:
            # Multi-category co-occurrence (e.g. WhatsApp + Cash, or Efface + Virement) = very strong contextual fraud!
            base_semantic = min(
                96,
                58 + (len(unique_norm_keywords) - 1) * 14 + max(0, len(categories_set) - 1) * 10,
            )

    engines_used = ["local-hybrid-fr-v1"]

    # 5. Optional custom fine-tuned CamemBERT model boost
    camembert_pred = camembert_classifier.predict(transcript) if transcript.strip() else None
    if camembert_pred is not None:
        engines_used.append("camembert-kyntus-finetuned")
        _, fraud_prob = camembert_pred
        camembert_score = int(round(fraud_prob * 100))
        base_semantic = int(round(0.45 * base_semantic + 0.55 * camembert_score))

    # 6. Optional 100% local Ollama LLM reasoning
    ollama_res = _query_local_ollama(transcript)
    ollama_explanation = ""
    if ollama_res is not None:
        engines_used.append(f"local-ollama({settings.LOCAL_OLLAMA_MODEL})")
        o_score, ollama_explanation = ollama_res
        base_semantic = max(base_semantic, o_score)

    # 7. Final Verdict & Equal-Weight Alert Rule:
    # User Rule A3: LISTE 1 and LISTE 2 have the SAME weight -> immediate FRAUD_ALERT as soon as >= 1 keyword matches!
    # Plus: if 0 keywords matched, but semantic AI detects coded fraud (>= 75), flag as SUSPECT_AI!
    has_keyword = len(keyword_matches) > 0
    if has_keyword:
        verdict = "FRAUD_ALERT"
        fraud_detected = True
        # Equal weight across LISTE 1 and LISTE 2: 1 keyword = min 72 risk score, scaling with distinct hits & context
        risk_score = min(
            100,
            max(72, 65 + len(unique_norm_keywords) * 10 + (12 if signals else 0) - (12 if potential_fp_hint else 0)),
        )
    elif base_semantic >= 75:
        verdict = "SUSPECT_AI"
        fraud_detected = True
        risk_score = base_semantic
    else:
        verdict = "CLEAN"
        fraud_detected = False
        risk_score = min(30, base_semantic)

    # 8. Build clear human-readable French audit explanation
    explanation = _build_explanation(
        keyword_matches=keyword_matches,
        categories=sorted(categories_set),
        signals=signals,
        potential_fp_hint=potential_fp_hint,
        ollama_explanation=ollama_explanation,
        verdict=verdict,
    )

    return {
        "fraud_detected": fraud_detected,
        "verdict": verdict,
        "risk_score": risk_score,
        "semantic_score": base_semantic,
        "semantic_categories": sorted(categories_set),
        "semantic_signals": signals,
        "ai_explanation": explanation,
        "potential_false_positive_hint": potential_fp_hint,
        "engine_used": " + ".join(engines_used),
    }


CATEGORY_LABELS_FR = {
    "TRANSACTION_OCCULTE": "transaction financière ou gratification hors circuit",
    "CANAL_PRIVE": "bascule vers un canal de communication privé non tracé",
    "DISSIMULATION": "tentative de dissimulation ou manipulation de trace",
    "ARRANGEMENT_ILLICITE": "arrangement personnel ou favoritisme",
}


def _build_explanation(
    keyword_matches: List[KeywordMatchOut],
    categories: List[str],
    signals: List[SemanticSignalOut],
    potential_fp_hint: bool,
    ollama_explanation: str,
    verdict: str,
) -> str:
    if ollama_explanation:
        return ollama_explanation

    if verdict == "CLEAN":
        return "Aucun mot-clé sensible (Liste 1 / Liste 2) ni schéma conversationnel frauduleux détecté."

    parts: List[str] = []
    if keyword_matches:
        distinct_words = []
        seen = set()
        for m in keyword_matches:
            key = f"{m.keyword} ({m.list_name.replace('_', ' ')})"
            if key not in seen:
                seen.add(key)
                distinct_words.append(key)
        parts.append(
            f"Alerte déclenchée par {len(keyword_matches)} occurrence(s) : {', '.join(distinct_words[:6])}."
        )

    if categories:
        human_cats = [CATEGORY_LABELS_FR.get(c, c) for c in categories]
        parts.append(f"Typologie détectée : {', '.join(human_cats)}.")

    if signals and not keyword_matches:
        parts.append(
            f"Alerte IA contextuelle sans mot-clé exact : {signals[0].label} (« {signals[0].excerpt} »)."
        )

    if potential_fp_hint:
        parts.append(
            "Note IA : terme isolé observé dans un contexte technique/administratif apparent — à confirmer par un auditeur."
        )

    return " ".join(parts)
