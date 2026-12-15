from typing import List, Optional
from pydantic import BaseModel, Field


class KeywordInput(BaseModel):
    term: str
    list_name: str = "LISTE_1"
    active: bool = True


class TranscriptWord(BaseModel):
    """One recognised word. Compact keys keep the stored JSON small."""

    w: str  # word as written
    s: float  # start (s)
    e: float  # end (s)
    p: float  # recognition probability 0..1


class TranscriptSegment(BaseModel):
    start_sec: float
    end_sec: float
    text: str
    words: Optional[List[TranscriptWord]] = None


class KeywordMatchOut(BaseModel):
    keyword: str
    matched_text: str
    list_name: str
    match_type: str  # EXACT | INFLECTION
    timestamp_sec: float
    end_timestamp_sec: float
    context_snippet: str
    # --- v2 (absent on recordings analysed before) ---
    confidence: Optional[float] = None  # recognition probability of the matched word(s)
    tier: str = "MEDIUM"  # STRONG | MEDIUM | AMBIGUOUS
    # SUSPECT | LOW_CONFIDENCE | BENIGN_CONTEXT | LIKELY_MISHEARD
    assessment: str = "SUSPECT"
    reason: str = ""  # why the occurrence was down-weighted, if it was
    weight: float = 1.0  # contribution to the risk score (0..1)
    occurrences: int = 1  # same keyword repeated inside the same moment
    moment_id: int = 0


class SemanticSignalOut(BaseModel):
    category: str
    label: str
    confidence: float
    excerpt: str
    timestamp_sec: float = 0.0


class FraudAnalysisResponse(BaseModel):
    transcript: str
    language: str = "fr"
    duration_sec: float = 0.0
    segments: List[TranscriptSegment] = Field(default_factory=list)
    fraud_detected: bool
    verdict: str  # FRAUD_ALERT | SUSPECT_AI | TO_REVIEW | CLEAN | NO_SPEECH
    risk_score: int  # 0 to 100
    keyword_matches: List[KeywordMatchOut] = Field(default_factory=list)
    matched_liste_1_count: int = 0
    matched_liste_2_count: int = 0
    semantic_score: int = 0
    semantic_categories: List[str] = Field(default_factory=list)
    semantic_signals: List[SemanticSignalOut] = Field(default_factory=list)
    ai_explanation: str = ""
    potential_false_positive_hint: bool = False
    engine_used: str = "local-hybrid-fr-v2"
    # Mean word probability of the transcript (None when unknown)
    transcript_confidence: Optional[float] = None
    # Seconds of detected voice
    speech_sec: Optional[float] = None
    # Second-opinion of the local LLM on flagged calls: FRAUD | LEGIT | TRANSCRIPTION_ERROR
    llm_review: Optional[str] = None


class AnalyzeTextRequest(BaseModel):
    transcript: str
    keywords: Optional[List[KeywordInput]] = None
    segments: Optional[List[TranscriptSegment]] = None
