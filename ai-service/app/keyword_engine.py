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


# ------------------------------------------------------------------------------
# Tiers: how much a keyword means on its own.
#  STRONG    : a fraud indicator by itself (cash, pourboire, WhatsApp...)
#  MEDIUM    : suspicious, but needs a clear hearing (virement, cadeau, Facebook...)
#  AMBIGUOUS : everyday / telecom vocabulary (photo, facturation, profil, réserve...):
#              only counts when the surrounding conversation is not technical
# User keywords that are not listed here are MEDIUM.
# ------------------------------------------------------------------------------
KEYWORD_TIERS: Dict[str, str] = {
    **{k: "STRONG" for k in (
        "cash", "pourboire", "commission", "rib", "contrepartie", "whatsapp", "tinder",
        "antidater", "falsifier", "dedommager", "retribuer", "recompenser", "liquide", "pseudo",
    )},
    **{k: "MEDIUM" for k in (
        "virement", "argent", "cadeau", "faveur", "deal", "discret", "secret", "efface", "supprime",
        "regale", "facebook", "perso", "prive", "masque", "compenser", "negocier", "soigner",
        "exclusivite", "privilegie", "ascenseur", "simuler", "reutiliser", "couvrir", "balancer",
    )},
    **{k: "AMBIGUOUS" for k in (
        "photo", "profil", "facturation", "depanne", "reserve", "arrange", "arrangement", "geste",
        "recharge", "bip", "indicatif", "trace", "raccroche", "ailleurs", "convenu", "promis",
        "habitue", "motiver", "gagnant", "coincer", "virer", "previens",
    )},
}
TIER_POINTS = {"STRONG": 70.0, "MEDIUM": 45.0, "AMBIGUOUS": 22.0}

# Collusion cues: when one is near, technical vocabulary around no longer excuses an ambiguous word
COLLUSION_RE = re.compile(
    r"\bentre nous\b|\bpersonne (ne )?(le )?saura|\ben liquide\b|\ben cash\b|\ben especes?\b|"
    r"\bmain a la main\b|\bsans facture\b|\bau noir\b|\bdiscretement\b|\bpas de trace\b"
)

# Field-operations vocabulary: an ambiguous word surrounded by it is almost always legitimate
TECH_CONTEXT_RE = re.compile(
    r"\b(box|freebox|livebox|bbox|fibre|optique|pto|prise|boitier|onu|routeur|modem|debit|cable|cables|"
    r"technicien|intervention|rendez vous|rdv|raccordement|raccorde|poteau|chambre|armoire|pm|pbo|soudure|"
    r"ligne|operateur|orange|sfr|bouygues|free|kyntus|installation|installe|mesure|reflecto|signal|wifi|"
    r"client|abonnement|contrat|facture|ticket|adresse|etage|appartement|immeuble|gaine|compteur|"
    r"chantier|travaux|etiquette|photos? (du|de la|des|de l)|connexion|internet|"
    r"batterie|messagerie|creneau|planning|superviseur)\b"
)

# Everyday phrasings that contain a keyword but are not suspicious. Tested on the normalized
# token window around the occurrence ("ça vous arrange" -> "ca vous arrange").
BENIGN_PATTERNS: Dict[str, List[re.Pattern]] = {
    "arrange": [re.compile(r"\b(ca|cela|si ca|si cela|qui|quand)\s+(vous|nous|te|me|m|t|lui|leur|les)\s+arrang")],
    "arrangement": [re.compile(r"\barrangement\s+(des|du|de la|de l)\s+(cables?|fils?|equipements?|meubles?)")],
    "ailleurs": [re.compile(r"\b(d|par)\s+ailleurs\b")],
    "geste": [re.compile(r"\bgeste\s+commercial")],
    "bip": [re.compile(r"\b(apres|au|le|du)\s+bip\b|\bbip\s+sonore")],
    "raccroche": [re.compile(r"\b(je|on|vous|nous|ne)\s+(vous\s+)?raccroch|\braccrochez\s+pas|\bpas\s+raccroch")],
    "convenu": [re.compile(r"\bcomme\s+convenu|\bc est\s+convenu|\brendez vous\s+convenu")],
    "previens": [re.compile(r"\b(je|on)\s+(vous|te|le|la|les)\s+previen|\bprevenu\s+(le|la|les)\s+client")],
    "reserve": [re.compile(r"\bsous\s+reserve|\breserv\w*\s+(un|le|une|la|votre|ton)\s+(creneau|rendez|rdv|technicien|intervention|place)")],
    "facturation": [re.compile(r"\b(service|adresse|erreur|probleme|date|cycle)\s+(de\s+)?facturation|\bfacturation\s+(client|mensuelle|de l abonnement|de la ligne)")],
    "depanne": [re.compile(r"\bdepann\w*\s+(la|le|une|un|votre|sa|ta)\s+(ligne|box|client|connexion|installation|fibre|internet)|\b(intervention|ticket|demande)\s+de\s+depannage")],
    "profil": [re.compile(r"\bprofil\s+(client|technicien|de ligne|vdsl|adsl|fibre|wifi)")],
    "photo": [re.compile(r"\b(prendre|prends|prenez|envoyer|envoie|envoyez|faire|fais|faites)\s+(une|des|la|les)\s+photos?|\bphotos?\s+(du|de la|des|de l)\b")],
    "recharge": [re.compile(r"\brecharg\w*\s+(le|la|mon|ma|ton|ta|son|sa|votre)\s+(telephone|portable|batterie|tel)")],
    "trace": [re.compile(r"\btrac\w*\s+(le|la|du|de la)\s+(cable|ligne|parcours|reseau|fourreau)")],
    "virer": [re.compile(r"\bvirer?\s+(a|sur la)\s+(gauche|droite)")],
    "prive": [re.compile(r"\b(chemin|parking|domaine|terrain|propriete|voie|residence|jardin)\s+prive")],
    "masque": [re.compile(r"\bnumero\s+masque\s+(du|de la)\s+client|\bmasque\s+(chirurgical|de protection)")],
    "supprime": [re.compile(r"\bsupprim\w*\s+(le|la|les|ce|cette)\s+(message|mail|email|ticket|doublon|alarme)")],
    "efface": [re.compile(r"\beffac\w*\s+(le|la|les|ce|cette)\s+(message|messagerie|ecran|tableau)")],
}

# Words Whisper produces when it mishears telecom vocabulary on 8 kHz phone audio
MISHEARD_PATTERNS: Dict[str, List[re.Pattern]] = {
    # "Freebox", "Livebox", "sur site" -> "Facebook"
    "facebook": [re.compile(r"\b(box|freebox|livebox|bbox|free|fibre|site|technicien|intervention|routeur|modem|wifi|internet)\b")],
    # "partenaire d'Orange" -> "partenaire d'arrange"
    "arrange": [re.compile(r"\bd\s+arrange\b|\b(partenaire|chez|operateur|reseau|technicien|client|box|agence)s?\s+(d\s+)?arrange\b")],
    "arrangement": [re.compile(r"\b(chez|de|d)\s+arrangement\b")],
    # "Tinder" is a classic mis-hearing of "tendre" / "teinter" / "tiens deux"
    "tinder": [re.compile(r"\b(cable|fil|tirer|tire|fibre)\b")],
}


def get_default_keywords() -> List[KeywordInput]:
    items: List[KeywordInput] = []
    seen = set()
    for list_name, terms in (("LISTE_1", DEFAULT_LISTE_1), ("LISTE_2", DEFAULT_LISTE_2)):
        for term in terms:
            norm = strip_accents(term.strip())
            if norm and norm not in seen:
                seen.add(norm)
                items.append(KeywordInput(term=term.strip(), list_name=list_name, active=True))
    return items


def tier_of(norm_kw: str) -> str:
    return KEYWORD_TIERS.get(norm_kw, "MEDIUM")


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


_PHONETIC_RULES = [
    (r"ph", "f"), (r"qu", "k"), (r"gu(?=[eiy])", "g"), (r"c(?=[eiy])", "s"), (r"ck", "k"), (r"[cq]", "k"),
    (r"x", "ks"), (r"z", "s"), (r"w", "v"), (r"y", "i"), (r"h", ""),
    (r"(.)\1+", r"\1"),
    (r"eau|au", "o"), (r"ou", "u"), (r"(ai|ei)", "e"), (r"[stdxp]+$", ""), (r"(er|ez|et)$", "e"),
    (r"(an|am|en|em)(?![aeiouyAOE])", "A"), (r"(on|om)(?![aeiouyAOE])", "O"), (r"(ain|ein|in|im|un)(?![aeiouyAOE])", "E"),
    (r"e$", ""),
]


def phonetic_key(norm: str) -> str:
    """Rough French sound key: words Whisper confuses on phone audio ("arnac" / "arnaque")
    share it. Vowels are dropped after the first letter, nasal sounds are kept."""
    k = norm.lower()
    for rx, rep in _PHONETIC_RULES:
        k = re.sub(rx, rep, k)
    if not k:
        return ""
    return k[0] + re.sub(r"[aeiou]", "", k[1:])


class _Token:
    __slots__ = ("raw", "norm", "start", "end", "prob", "seg")

    def __init__(self, raw, norm, start, end, prob, seg):
        self.raw, self.norm, self.start, self.end, self.prob, self.seg = raw, norm, start, end, prob, seg


def _tokenize(segments: List[TranscriptSegment]) -> List[_Token]:
    """Flat token stream with real word timing/probability when Whisper gave words,
    otherwise times estimated from the character position inside the segment."""
    tokens: List[_Token] = []
    for si, seg in enumerate(segments):
        text = (seg.text or "").strip()
        if not text:
            continue
        if seg.words:
            for w in seg.words:
                for m in WORD_TOKEN_RE.finditer(w.w):
                    tokens.append(_Token(m.group(0), strip_accents(m.group(0)), w.s, w.e, w.p, si))
            continue
        span = max(0.0, seg.end_sec - seg.start_sec)
        n = max(1, len(text))
        for m in WORD_TOKEN_RE.finditer(text):
            t0 = seg.start_sec + span * m.start() / n
            t1 = seg.start_sec + span * m.end() / n
            tokens.append(_Token(m.group(0), strip_accents(m.group(0)), round(t0, 2), round(t1, 2), None, si))
    return tokens


def _context(tokens: List[_Token], i: int, j: int, before: int = 18, after: int = 18) -> str:
    lo, hi = max(0, i - before), min(len(tokens), j + after)
    text = " ".join(t.raw for t in tokens[lo:hi])
    return ("… " if lo > 0 else "") + text + (" …" if hi < len(tokens) else "")


def _window_norm(tokens: List[_Token], i: int, j: int, before: int = 12, after: int = 8) -> str:
    return " ".join(t.norm for t in tokens[max(0, i - before): min(len(tokens), j + after)])


def assess_occurrence(norm_kw: str, tier: str, window: str, prob: Optional[float]) -> Tuple[str, float, str]:
    """(assessment, weight 0..1, reason) for one keyword occurrence."""
    for rx in MISHEARD_PATTERNS.get(norm_kw, []):
        if rx.search(window):
            return "LIKELY_MISHEARD", 0.0, "probable erreur de transcription (vocabulaire télécom autour)"
    for rx in BENIGN_PATTERNS.get(norm_kw, []):
        if rx.search(window):
            return "BENIGN_CONTEXT", 0.1, "tournure courante, sans rapport avec une fraude"
    if tier == "AMBIGUOUS" and TECH_CONTEXT_RE.search(window) and not COLLUSION_RE.search(window):
        return "BENIGN_CONTEXT", 0.15, "terme métier employé dans un échange technique"
    if prob is not None:
        if prob < settings_low():
            return "LOW_CONFIDENCE", 0.6, f"mot mal entendu (confiance {round(prob * 100)} %)"
        if prob < settings_medium():
            return "SUSPECT", 0.85, ""
    return "SUSPECT", 1.0, ""


def settings_low() -> float:
    from .config import settings

    return settings.LOW_CONFIDENCE


def settings_medium() -> float:
    from .config import settings

    return settings.MEDIUM_CONFIDENCE


def scan_keywords_in_segments(
    transcript: str,
    segments: Optional[List[TranscriptSegment]] = None,
    keywords: Optional[List[KeywordInput]] = None,
    moment_gap_sec: Optional[float] = None,
) -> List[KeywordMatchOut]:
    """Find keyword occurrences, judge each one in its context, then merge them into
    suspicious moments: one entry per keyword per moment (with an occurrence count)."""
    from .config import settings

    gap = settings.MOMENT_GAP_SEC if moment_gap_sec is None else moment_gap_sec
    active_keywords = [
        kw for kw in (keywords if keywords is not None else get_default_keywords())
        if kw.active and kw.term.strip()
    ]
    if not transcript.strip() or not active_keywords:
        return []
    effective_segments = (
        segments if segments else [TranscriptSegment(start_sec=0.0, end_sec=0.0, text=transcript)]
    )
    tokens = _tokenize(effective_segments)
    if not tokens:
        return []

    single_rules: List[Tuple[str, str, str]] = []
    multi_rules: List[Tuple[str, List[str], str]] = []
    for kw in active_keywords:
        term = kw.term.strip()
        parts = [strip_accents(p) for p in WORD_TOKEN_RE.findall(term)]
        if not parts:
            continue
        if len(parts) > 1:
            multi_rules.append((term, parts, kw.list_name))
        else:
            single_rules.append((term, parts[0], kw.list_name))

    raw: List[KeywordMatchOut] = []

    def add(term, norm_kw, list_name, m_type, i, j):
        first, last = tokens[i], tokens[j - 1]
        probs = [t.prob for t in tokens[i:j] if t.prob is not None]
        prob = min(probs) if probs else None
        tier = tier_of(norm_kw)
        assessment, weight, reason = assess_occurrence(norm_kw, tier, _window_norm(tokens, i, j), prob)
        raw.append(
            KeywordMatchOut(
                keyword=term,
                matched_text=" ".join(t.raw for t in tokens[i:j]),
                list_name=list_name,
                match_type=m_type,
                timestamp_sec=round(first.start, 2),
                end_timestamp_sec=round(max(last.end, first.start), 2),
                context_snippet=_context(tokens, i, j),
                confidence=round(prob, 3) if prob is not None else None,
                tier=tier,
                assessment=assessment,
                reason=reason,
                weight=weight,
            )
        )

    # Sound-alike matching, only for words Whisper itself was unsure about and only for long
    # keywords (short ones would collide with ordinary words)
    phonetic_rules = []
    for term, norm_kw, list_name in single_rules:
        key = phonetic_key(norm_kw)
        if len(norm_kw) >= 6 and len(key) >= 4:
            phonetic_rules.append((term, norm_kw, list_name, key))
    low = settings.LOW_CONFIDENCE

    for i, tok in enumerate(tokens):
        hit = False
        for term, norm_kw, list_name in single_rules:
            m_type = _token_matches_keyword(tok.norm, norm_kw)
            if m_type:
                add(term, norm_kw, list_name, m_type, i, i + 1)
                hit = True
                break
        if not hit and phonetic_rules and tok.prob is not None and tok.prob < low and len(tok.norm) >= 4:
            key = phonetic_key(tok.norm)
            for term, norm_kw, list_name, kw_key in phonetic_rules:
                if key == kw_key:
                    add(term, norm_kw, list_name, "PHONETIC", i, i + 1)
                    m = raw[-1]
                    if m.assessment in ("SUSPECT", "LOW_CONFIDENCE"):
                        m.assessment = "LOW_CONFIDENCE"
                        m.weight = min(m.weight, 0.45)
                        m.reason = f"entendu « {tok.raw} », proche de « {term} » (mot mal entendu, à écouter)"
                    break
        for term, parts, list_name in multi_rules:
            n = len(parts)
            if i + n <= len(tokens) and all(tokens[i + k].norm == parts[k] for k in range(n)):
                add(term, " ".join(parts), list_name, "EXACT", i, i + n)

    return merge_into_moments(raw, gap)


def merge_into_moments(matches: List[KeywordMatchOut], gap: float) -> List[KeywordMatchOut]:
    """Group occurrences closer than `gap` seconds into one moment, and keep one entry per
    keyword per moment (the most incriminating one), counting the repetitions."""
    if not matches:
        return []
    ordered = sorted(matches, key=lambda m: m.timestamp_sec)
    moment_id = 0
    last_end = None
    for m in ordered:
        if last_end is not None and m.timestamp_sec - last_end > gap:
            moment_id += 1
        m.moment_id = moment_id
        last_end = max(last_end or 0.0, m.end_timestamp_sec)

    best: Dict[Tuple[int, str], KeywordMatchOut] = {}
    for m in ordered:
        key = (m.moment_id, strip_accents(m.keyword))
        cur = best.get(key)
        if cur is None:
            best[key] = m
            continue
        count = cur.occurrences + 1
        winner = m if m.weight > cur.weight else cur
        winner.occurrences = count
        best[key] = winner
    return sorted(best.values(), key=lambda m: (m.moment_id, m.timestamp_sec))
