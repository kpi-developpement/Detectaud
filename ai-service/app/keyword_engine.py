import re
import unicodedata
from typing import Dict, List, Optional, Tuple

from .schemas import KeywordInput, KeywordMatchOut, TranscriptSegment

DEFAULT_LISTE_1: List[str] = [
    "Virement",
    "Argent",
    "Cash",
    "Commission",
    "Pourboire",
    "RIB",
    "Contrepartie",
    "Cadeau",
    "Arrange",
    "Arrangement",
    "Dépanne",
    "Faveur",
    "Geste",
    "Deal",
    "Discret",
    "Secret",
    "Efface",
    "Supprime",
    "WhatsApp",
    "Perso",
    "Privé",
    "Régale",
    "Réserve",
    "Facturation",
    "Facebook",
    "Tinder",
]

DEFAULT_LISTE_2: List[str] = [
    "Dédommager",
    "Compenser",
    "Rétribuer",
    "Récompenser",
    "Liquide",
    "Recharge",
    "Ascenseur",
    "Gagnant",
    "Négocier",
    "Motiver",
    "Soigner",
    "Convenu",
    "Promis",
    "Habitué",
    "Raccroche",
    "Ailleurs",
    "Tracé",
    "Masqué",
    "Couvrir",
    "Balancer",
    "Coincer",
    "Virer",
    "Préviens",
    "Privilégie",
    "Exclusivité",
    "Indicatif",
    "Bip",
    "Pseudo",
    "Antidater",
    "Falsifier",
    "Simuler",
    "Réutiliser",
    "Photo",
    "Profil",
]


def strip_accents(text: str) -> str:
    normalized = unicodedata.normalize("NFD", text)
    return "".join(ch for ch in normalized if unicodedata.category(ch) != "Mn").lower()


# Curated French morphological variants (plurals & conjugations) for key verbs/nouns
# while avoiding false positives on short stems like "perso" != "personne", "rib" != "attribuer", "virer" != "environ".
FRENCH_INFLECTION_PREFIXES: Dict[str, Tuple[str, ...]] = {
    "arrange": ("arrang",),
    "arrangement": ("arrangement",),
    "depanne": ("depann",),
    "efface": ("effac",),
    "supprime": ("supprim",),
    "regale": ("regal",),
    "dedommager": ("dedommag",),
    "compenser": ("compens",),
    "retribuer": ("retribu",),
    "recompenser": ("recompens",),
    "negocier": ("negoci",),
    "motiver": ("motiv",),
    "soigner": ("soign",),
    "raccroche": ("raccroch",),
    "couvrir": ("couvr", "couvert"),
    "balancer": ("balanc",),
    "coincer": ("coinc",),
    "previens": ("preven", "previen", "prevenu"),
    "privilegie": ("privilegi",),
    "antidater": ("antidat",),
    "falsifier": ("falsifi",),
    "simuler": ("simul",),
    "reutiliser": ("reutilis",),
    "discret": ("discret", "discretement"),
    "secret": ("secret", "secretement"),
    "prive": ("prive", "privee", "prives", "privees"),
    "virement": ("virement", "virements"),
    "cadeau": ("cadeau", "cadeaux"),
    "commission": ("commission", "commissions"),
    "pourboire": ("pourboire", "pourboires"),
    "contrepartie": ("contrepartie", "contreparties"),
    "faveur": ("faveur", "faveurs"),
    "geste": ("geste", "gestes"),
    "deal": ("deal", "deals"),
    "liquide": ("liquide", "liquides"),
    "recharge": ("recharge", "recharges", "recharger"),
    "gagnant": ("gagnant", "gagnants", "gagnante"),
    "convenu": ("convenu", "convenue", "convenus"),
    "promis": ("promis", "promise", "promet", "promettre"),
    "habitue": ("habitue", "habitues", "habituee"),
    "trace": ("trace", "tracee", "traces", "tracer"),
    "masque": ("masque", "masquee", "masques", "masquer"),
    "virer": ("virer", "vire", "vires", "virees", "virons", "virez"),
    "exclusivite": ("exclusivite", "exclusivites"),
    "indicatif": ("indicatif", "indicatifs"),
    "bip": ("bip", "biper", "bipe"),
    "pseudo": ("pseudo", "pseudos"),
    "photo": ("photo", "photos"),
    "profil": ("profil", "profils"),
    "facturation": ("facturation", "facturations"),
    "reserve": ("reserve", "reserves", "reserver"),
}

WORD_TOKEN_RE = re.compile(r"[A-Za-zÀ-ÖØ-öø-ÿ0-9_]+", re.UNICODE)


# Everyday phrasings that contain a keyword but are not suspicious ("ça vous arrange ?").
# Key = normalized keyword; value = regex on the normalized segment text, tested around the match.
BENIGN_CONTEXTS = {
    "arrange": re.compile(r"\b(ca|cela|si ca|si cela)\s+(vous|nous|te|me|m|t|lui|leur)\s*'?\s*arrang"),
    "arranger": re.compile(r"\b(ca|cela|si ca|si cela)\s+(vous|nous|te|me|m|t|lui|leur)\s*'?\s*arrang"),
}


def _is_benign(norm_kw: str, norm_seg: str, start: int, end: int) -> bool:
    rx = BENIGN_CONTEXTS.get(norm_kw)
    if rx is None:
        return False
    window = norm_seg[max(0, start - 30): end + 5]
    return bool(rx.search(window))


def _time_at(seg: TranscriptSegment, char_index: int) -> float:
    """Whisper only times whole segments: estimate a word's time from its position in the segment text."""
    text_len = max(1, len(seg.text))
    span = max(0.0, seg.end_sec - seg.start_sec)
    ratio = min(1.0, max(0.0, char_index / text_len))
    return round(seg.start_sec + span * ratio, 2)


def get_default_keywords() -> List[KeywordInput]:
    items: List[KeywordInput] = []
    seen = set()
    for term in DEFAULT_LISTE_1:
        norm = strip_accents(term.strip())
        if norm and norm not in seen:
            seen.add(norm)
            items.append(KeywordInput(term=term.strip(), list_name="LISTE_1", active=True))
    for term in DEFAULT_LISTE_2:
        norm = strip_accents(term.strip())
        if norm and norm not in seen:
            seen.add(norm)
            items.append(KeywordInput(term=term.strip(), list_name="LISTE_2", active=True))
    return items


def _token_matches_keyword(norm_token: str, norm_kw: str) -> Optional[str]:
    """
    Returns 'EXACT' for direct normalized token match, 'INFLECTION' for safe French plural/conjugation match,
    or None if no match.
    """
    if norm_token == norm_kw:
        return "EXACT"

    # Safe explicit variants/prefixes table
    if norm_kw in FRENCH_INFLECTION_PREFIXES:
        variants = FRENCH_INFLECTION_PREFIXES[norm_kw]
        # Short exact lists (like virer, prive, photo, profil) vs stem prefixes (ending without vowel)
        if norm_kw in {
            "prive",
            "virement",
            "cadeau",
            "commission",
            "pourboire",
            "contrepartie",
            "faveur",
            "geste",
            "deal",
            "liquide",
            "recharge",
            "gagnant",
            "convenu",
            "promis",
            "habitue",
            "trace",
            "masque",
            "virer",
            "exclusivite",
            "indicatif",
            "bip",
            "pseudo",
            "photo",
            "profil",
            "facturation",
            "reserve",
            "discret",
            "secret",
        }:
            if norm_token in variants:
                return "INFLECTION"
            return None
        for prefix in variants:
            if norm_token.startswith(prefix) and len(norm_token) <= len(prefix) + 6:
                return "INFLECTION"
        return None

    # Dynamic user-added keywords (>= 5 chars): allow standard plural 's'/'x' or -er verb inflections
    if len(norm_kw) >= 5:
        if norm_token in (f"{norm_kw}s", f"{norm_kw}x"):
            return "INFLECTION"
        if norm_kw.endswith("er") and len(norm_kw) >= 6:
            stem = norm_kw[:-2]
            if norm_token in (
                stem + "e",
                stem + "es",
                stem + "ent",
                stem + "ons",
                stem + "ez",
                stem + "ais",
                stem + "ait",
                stem + "era",
            ):
                return "INFLECTION"

    return None


def scan_keywords_in_segments(
    transcript: str,
    segments: Optional[List[TranscriptSegment]] = None,
    keywords: Optional[List[KeywordInput]] = None,
) -> List[KeywordMatchOut]:
    active_keywords = [
        kw for kw in (keywords if keywords is not None else get_default_keywords())
        if kw.active and kw.term.strip()
    ]
    if not transcript.strip() or not active_keywords:
        return []

    effective_segments = (
        segments
        if segments and len(segments) > 0
        else [TranscriptSegment(start_sec=0.0, end_sec=0.0, text=transcript)]
    )

    # Pre-normalize active keywords (supporting both single-word and multi-word custom expressions)
    single_word_rules: List[Tuple[str, str, str]] = []  # (original_term, norm_term, list_name)
    multi_word_rules: List[Tuple[str, str, str]] = []

    for kw in active_keywords:
        clean_term = kw.term.strip()
        norm_term = strip_accents(clean_term)
        if " " in norm_term or "-" in norm_term:
            multi_word_rules.append((clean_term, norm_term, kw.list_name))
        else:
            single_word_rules.append((clean_term, norm_term, kw.list_name))

    matches: List[KeywordMatchOut] = []

    for seg in effective_segments:
        seg_text = seg.text.strip()
        if not seg_text:
            continue
        seg = TranscriptSegment(start_sec=seg.start_sec, end_sec=seg.end_sec, text=seg_text)
        norm_seg_full = strip_accents(seg_text)

        # 1. Single-word token matching
        for token_match in WORD_TOKEN_RE.finditer(seg_text):
            raw_token = token_match.group(0)
            norm_token = strip_accents(raw_token)
            for orig_term, norm_kw, list_name in single_word_rules:
                m_type = _token_matches_keyword(norm_token, norm_kw)
                if m_type and _is_benign(norm_kw, norm_seg_full, token_match.start(), token_match.end()):
                    break
                if m_type:
                    matches.append(
                        KeywordMatchOut(
                            keyword=orig_term,
                            matched_text=raw_token,
                            list_name=list_name,
                            match_type=m_type,
                            timestamp_sec=_time_at(seg, token_match.start()),
                            end_timestamp_sec=_time_at(seg, token_match.end()),
                            context_snippet=seg_text,
                        )
                    )
                    break

        # 2. Multi-word phrase matching (for future upgraded expressions added by user)
        if multi_word_rules:
            norm_seg = strip_accents(seg_text)
            for orig_term, norm_phrase, list_name in multi_word_rules:
                pattern = r"\b" + re.escape(norm_phrase) + r"\b"
                found = re.search(pattern, norm_seg)
                if found:
                    matches.append(
                        KeywordMatchOut(
                            keyword=orig_term,
                            matched_text=orig_term,
                            list_name=list_name,
                            match_type="EXACT",
                            timestamp_sec=_time_at(seg, found.start()),
                            end_timestamp_sec=_time_at(seg, found.end()),
                            context_snippet=seg_text,
                        )
                    )

    return matches
