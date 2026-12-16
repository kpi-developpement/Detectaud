"""
Corrections of business words Whisper regularly mishears on telephone audio
("Ufi" -> "wifi", "Quintos" -> "Kyntus", "live box" -> "Livebox"...).

Applied to the transcript BEFORE keyword scanning, so detections, highlights and the text the
auditor reads all use the corrected words. Word timings are kept: a corrected sequence of words
becomes one word spanning them.

Extra corrections: TRANSCRIPT_FIXES="mot entendu=>mot correct; autre variante=>mot correct".
Only add sequences that can never be a real word in these calls.
"""
import re
from typing import Dict, List, Optional, Tuple

from .keyword_engine import strip_accents
from .schemas import TranscriptSegment, TranscriptWord

# heard (normalized: lowercase, no accents, words separated by spaces) -> written
DEFAULT_FIXES: Dict[str, str] = {
    # wifi
    "ufi": "wifi",
    "uifi": "wifi",
    "ouifi": "wifi",
    "oui fi": "wifi",
    "wi fi": "wifi",
    "wifis": "wifi",
    # company
    "quintos": "Kyntus",
    "quintus": "Kyntus",
    "kintus": "Kyntus",
    "kintos": "Kyntus",
    "kyntous": "Kyntus",
    "kentus": "Kyntus",
    "quentus": "Kyntus",
    "kin tus": "Kyntus",
    # boxes
    "live box": "Livebox",
    "lif box": "Livebox",
    "live boxe": "Livebox",
    "free box": "Freebox",
    "fri box": "Freebox",
    "b box": "Bbox",
    "bebox": "Bbox",
    # field jargon
    "p t o": "PTO",
    "pt o": "PTO",
}

_WORD_RE = re.compile(r"[A-Za-zÀ-ÖØ-öø-ÿ0-9]+")
_TRAIL_RE = re.compile(r"[^\wÀ-ÖØ-öø-ÿ]+$")


def _norm_word(w: str) -> str:
    return "".join(_WORD_RE.findall(strip_accents(w)))


def _load() -> List[Tuple[List[str], str]]:
    from .config import settings

    table = dict(DEFAULT_FIXES)
    for item in (settings.TRANSCRIPT_FIXES or "").split(";"):
        if "=>" not in item:
            continue
        heard, written = item.split("=>", 1)
        heard_n = " ".join(_norm_word(t) for t in heard.split() if _norm_word(t))
        if heard_n and written.strip():
            table[heard_n] = written.strip()
    rules = [(k.split(" "), v) for k, v in table.items()]
    # longest sequences first ("oui fil" before "oui fi")
    rules.sort(key=lambda r: -len(r[0]))
    return rules


_RULES: Optional[List[Tuple[List[str], str]]] = None


def rules() -> List[Tuple[List[str], str]]:
    global _RULES
    if _RULES is None:
        _RULES = _load()
    return _RULES


def _match_at(norms: List[str], i: int) -> Optional[Tuple[int, str]]:
    for heard, written in rules():
        n = len(heard)
        if i + n <= len(norms) and norms[i:i + n] == heard:
            return n, written
    return None


def fix_words(words: List[TranscriptWord]) -> Tuple[List[TranscriptWord], int]:
    norms = [_norm_word(w.w) for w in words]
    out: List[TranscriptWord] = []
    fixed = 0
    i = 0
    while i < len(words):
        hit = _match_at(norms, i) if norms[i] else None
        if not hit:
            out.append(words[i])
            i += 1
            continue
        n, written = hit
        first, last = words[i], words[i + n - 1]
        lead = " " if first.w.startswith(" ") else ""
        trail = _TRAIL_RE.search(last.w.rstrip())
        out.append(
            TranscriptWord(
                w=lead + written + (trail.group(0) if trail else ""),
                s=first.s,
                e=last.e,
                # the correction is certain only as far as Whisper heard the sounds
                p=round(max(w.p for w in words[i:i + n]), 3),
            )
        )
        fixed += 1
        i += n
    return out, fixed


def fix_text(text: str) -> Tuple[str, int]:
    """Same corrections on plain text (segments stored without words)."""
    tokens = list(re.finditer(r"\S+", text))
    if not tokens:
        return text, 0
    norms = [_norm_word(t.group(0)) for t in tokens]
    parts: List[str] = []
    fixed = 0
    pos = 0
    i = 0
    while i < len(tokens):
        hit = _match_at(norms, i) if norms[i] else None
        if not hit:
            i += 1
            continue
        n, written = hit
        start, end = tokens[i].start(), tokens[i + n - 1].end()
        trail = _TRAIL_RE.search(tokens[i + n - 1].group(0))
        parts.append(text[pos:start])
        parts.append(written + (trail.group(0) if trail else ""))
        pos = end
        fixed += 1
        i += n
    if not fixed:
        return text, 0
    parts.append(text[pos:])
    return "".join(parts), fixed


def fix_segments(segments: List[TranscriptSegment]) -> int:
    """Corrects the segments in place; returns how many corrections were made."""
    total = 0
    for seg in segments:
        if seg.words:
            words, n = fix_words(seg.words)
            if n:
                seg.words = words
                seg.text = "".join(w.w for w in words).strip()
                total += n
        else:
            text, n = fix_text(seg.text or "")
            if n:
                seg.text = text
                total += n
    return total
