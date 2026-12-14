from typing import List, Optional
from pydantic import BaseModel, Field


class KeywordInput(BaseModel):
    term: str
    list_name: str = "LISTE_1"
    active: bool = True


class TranscriptSegment(BaseModel):
    start_sec: float
    end_sec: float
    text: str


class KeywordMatchOut(BaseModel):
    keyword: str
    matched_text: str
    list_name: str
    match_type: str  # EXACT | INFLECTION
    timestamp_sec: float
    end_timestamp_sec: float
    context_snippet: str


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
    verdict: str  # FRAUD_ALERT | SUSPECT_AI | CLEAN | NO_SPEECH
    risk_score: int  # 0 to 100
    keyword_matches: List[KeywordMatchOut] = Field(default_factory=list)
    matched_liste_1_count: int = 0
    matched_liste_2_count: int = 0
    semantic_score: int = 0
    semantic_categories: List[str] = Field(default_factory=list)
    semantic_signals: List[SemanticSignalOut] = Field(default_factory=list)
    ai_explanation: str = ""
    potential_false_positive_hint: bool = False
    engine_used: str = "local-hybrid-fr-v1"


class AnalyzeTextRequest(BaseModel):
    transcript: str
    keywords: Optional[List[KeywordInput]] = None
    segments: Optional[List[TranscriptSegment]] = None
