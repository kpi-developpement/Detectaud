import asyncio
import json
import logging
import time
from typing import List, Optional

from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from starlette.concurrency import run_in_threadpool

from .config import settings
from .keyword_engine import get_default_keywords, scan_keywords_in_segments
from .schemas import AnalyzeTextRequest, FraudAnalysisResponse, KeywordInput
from .semantic_fraud import analyze_fraud_semantics, camembert_classifier
from .transcriber import transcriber

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(name)s - %(message)s",
)
logger = logging.getLogger("detectaud.ai")

app = FastAPI(
    title="Detectaud Local AI Engine",
    description="100% On-Premise French Audio Transcription (faster-whisper) & Hybrid Fraud Detection Service",
    version="1.0.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/health")
def health() -> dict:
    return {
        "status": "UP",
        "service": "detectaud-ai-service",
        "whisper": transcriber.status(),
        "custom_camembert_loaded": camembert_classifier.is_available(),
        "local_ollama_configured": bool(settings.LOCAL_OLLAMA_URL),
        "default_keywords_count": len(get_default_keywords()),
    }


@app.get("/models/status")
def models_status() -> dict:
    return {
        "stt_engine": transcriber.status(),
        "semantic_engine": {
            "mode": "100% On-Premise (Zero Cloud API)",
            "french_morphological_matcher": True,
            "coded_fraud_pattern_graph": True,
            "custom_camembert_dir": settings.CUSTOM_CAMEMBERT_MODEL_DIR,
            "custom_camembert_ready": camembert_classifier.is_available(),
            "local_ollama_url": settings.LOCAL_OLLAMA_URL or None,
            "local_ollama_model": settings.LOCAL_OLLAMA_MODEL if settings.LOCAL_OLLAMA_URL else None,
        },
    }


def _build_response(transcript, language, duration_sec, segments, keywords, speech_sec=None, confidence=None) -> FraudAnalysisResponse:
    kw_matches = scan_keywords_in_segments(transcript=transcript, segments=segments, keywords=keywords)
    sem = analyze_fraud_semantics(transcript=transcript, keyword_matches=kw_matches, segments=segments)
    counted = [m for m in kw_matches if m.assessment in ("SUSPECT", "LOW_CONFIDENCE")]
    return FraudAnalysisResponse(
        transcript=transcript,
        language=language,
        duration_sec=duration_sec,
        segments=segments or [],
        fraud_detected=sem["fraud_detected"],
        verdict=sem["verdict"],
        risk_score=sem["risk_score"],
        keyword_matches=kw_matches,
        matched_liste_1_count=len({m.keyword for m in counted if m.list_name == "LISTE_1"}),
        matched_liste_2_count=len({m.keyword for m in counted if m.list_name == "LISTE_2"}),
        semantic_score=sem["semantic_score"],
        semantic_categories=sem["semantic_categories"],
        semantic_signals=sem["semantic_signals"],
        ai_explanation=sem["ai_explanation"],
        potential_false_positive_hint=sem["potential_false_positive_hint"],
        engine_used=sem["engine_used"],
        transcript_confidence=confidence,
        speech_sec=speech_sec,
        llm_review=sem["llm_review"],
    )


@app.post("/analyze-text", response_model=FraudAnalysisResponse)
def analyze_text(req: AnalyzeTextRequest) -> FraudAnalysisResponse:
    segs = req.segments or []
    probs = [w.p for sg in segs for w in (sg.words or [])]
    confidence = round(sum(probs) / len(probs), 3) if probs else None
    return _build_response(
        req.transcript,
        "fr",
        segs[-1].end_sec if segs else 0.0,
        segs,
        req.keywords,
        confidence=confidence,
    )


# Never accept more transcriptions than Whisper workers: extra requests wait here instead of
# piling up threads and memory (the backend's own timeout protects it from waiting forever).
_whisper_slots = asyncio.Semaphore(settings.WHISPER_NUM_WORKERS)


@app.post("/analyze-audio", response_model=FraudAnalysisResponse)
async def analyze_audio(
    file: UploadFile = File(...),
    keywords_json: Optional[str] = Form(default=None),
) -> FraudAnalysisResponse:
    parsed_keywords: Optional[List[KeywordInput]] = None
    if keywords_json:
        try:
            parsed_keywords = [KeywordInput(**item) for item in json.loads(keywords_json)]
        except Exception as exc:
            raise HTTPException(status_code=400, detail=f"Invalid keywords_json payload: {exc}")

    content = await file.read()  # decoded in memory: no temp file round-trip
    if not content:
        raise HTTPException(status_code=400, detail="Uploaded audio file is empty.")
    logger.info("Transcribing audio '%s' (%d bytes)", file.filename, len(content))
    started = time.perf_counter()
    async with _whisper_slots:
        try:
            result = await run_in_threadpool(transcriber.transcribe_file, content)
        except Exception as exc:
            logger.exception("Transcription failed for '%s'", file.filename)
            raise HTTPException(status_code=500, detail=f"Transcription impossible ({type(exc).__name__}): {exc}") from exc
    took = time.perf_counter() - started

    if not result.transcript.strip():
        logger.info("'%s' : aucune parole (%.1f s de voix) en %.1f s", file.filename, result.speech_sec or 0, took)
        return FraudAnalysisResponse(
            transcript="",
            language=result.language,
            duration_sec=result.duration_sec,
            segments=[],
            fraud_detected=False,
            verdict="NO_SPEECH",
            risk_score=0,
            ai_explanation="Aucune parole exploitable : sonnerie, tonalité, messagerie vide ou silence.",
            speech_sec=result.speech_sec,
        )

    resp = await run_in_threadpool(
        _build_response,
        result.transcript,
        result.language,
        result.duration_sec,
        result.segments,
        parsed_keywords,
        result.speech_sec,
        result.confidence,
    )
    logger.info("'%s' : %s %d/100 (%.0f s audio, %.1f s voix) en %.1f s",
                file.filename, resp.verdict, resp.risk_score, result.duration_sec, result.speech_sec or 0, took)
    return resp
