import json
import logging
import os
import tempfile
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


@app.post("/analyze-text", response_model=FraudAnalysisResponse)
def analyze_text(req: AnalyzeTextRequest) -> FraudAnalysisResponse:
    kw_matches = scan_keywords_in_segments(
        transcript=req.transcript,
        segments=req.segments,
        keywords=req.keywords,
    )
    sem = analyze_fraud_semantics(
        transcript=req.transcript,
        keyword_matches=kw_matches,
        segments=req.segments,
    )
    l1_count = sum(1 for m in kw_matches if m.list_name == "LISTE_1")
    l2_count = sum(1 for m in kw_matches if m.list_name == "LISTE_2")

    return FraudAnalysisResponse(
        transcript=req.transcript,
        language="fr",
        duration_sec=req.segments[-1].end_sec if req.segments else 0.0,
        segments=req.segments or [],
        fraud_detected=sem["fraud_detected"],
        verdict=sem["verdict"],
        risk_score=sem["risk_score"],
        keyword_matches=kw_matches,
        matched_liste_1_count=l1_count,
        matched_liste_2_count=l2_count,
        semantic_score=sem["semantic_score"],
        semantic_categories=sem["semantic_categories"],
        semantic_signals=sem["semantic_signals"],
        ai_explanation=sem["ai_explanation"],
        potential_false_positive_hint=sem["potential_false_positive_hint"],
        engine_used=sem["engine_used"],
    )


@app.post("/analyze-audio", response_model=FraudAnalysisResponse)
async def analyze_audio(
    file: UploadFile = File(...),
    keywords_json: Optional[str] = Form(default=None),
) -> FraudAnalysisResponse:
    parsed_keywords: Optional[List[KeywordInput]] = None
    if keywords_json:
        try:
            raw_list = json.loads(keywords_json)
            parsed_keywords = [KeywordInput(**item) for item in raw_list]
        except Exception as exc:
            raise HTTPException(status_code=400, detail=f"Invalid keywords_json payload: {exc}")

    suffix = os.path.splitext(file.filename or "audio.wav")[1] or ".wav"
    tmp_path = None
    try:
        with tempfile.NamedTemporaryFile(delete=False, suffix=suffix) as tmp:
            content = await file.read()
            if not content:
                raise HTTPException(status_code=400, detail="Uploaded audio file is empty.")
            tmp.write(content)
            tmp_path = tmp.name

        logger.info("Transcribing audio '%s' (%d bytes)", file.filename, len(content))
        # Run the CPU/GPU-bound transcription off the event loop so several audios are
        # transcribed in parallel (one per Whisper worker) instead of one at a time.
        try:
            transcript, duration_sec, lang, segments = await run_in_threadpool(transcriber.transcribe_file, tmp_path)
        except Exception as exc:
            logger.exception("Transcription failed for '%s'", file.filename)
            # Return the real cause so the backend can store and display it
            raise HTTPException(
                status_code=500,
                detail=f"Transcription impossible ({type(exc).__name__}): {exc}",
            ) from exc

        if not transcript.strip():
            # Ringing, empty voicemail or silence: nothing was said, so nothing to audit
            return FraudAnalysisResponse(
                transcript="",
                language=lang,
                duration_sec=duration_sec,
                segments=[],
                fraud_detected=False,
                verdict="NO_SPEECH",
                risk_score=0,
                keyword_matches=[],
                matched_liste_1_count=0,
                matched_liste_2_count=0,
                semantic_score=0,
                semantic_categories=[],
                semantic_signals=[],
                ai_explanation="Aucune parole détectée : sonnerie, messagerie vide ou silence.",
                potential_false_positive_hint=False,
                engine_used="local-hybrid-fr-v1",
            )

        kw_matches = scan_keywords_in_segments(
            transcript=transcript,
            segments=segments,
            keywords=parsed_keywords,
        )
        sem = analyze_fraud_semantics(
            transcript=transcript,
            keyword_matches=kw_matches,
            segments=segments,
        )
        l1_count = sum(1 for m in kw_matches if m.list_name == "LISTE_1")
        l2_count = sum(1 for m in kw_matches if m.list_name == "LISTE_2")

        return FraudAnalysisResponse(
            transcript=transcript,
            language=lang,
            duration_sec=duration_sec,
            segments=segments,
            fraud_detected=sem["fraud_detected"],
            verdict=sem["verdict"],
            risk_score=sem["risk_score"],
            keyword_matches=kw_matches,
            matched_liste_1_count=l1_count,
            matched_liste_2_count=l2_count,
            semantic_score=sem["semantic_score"],
            semantic_categories=sem["semantic_categories"],
            semantic_signals=sem["semantic_signals"],
            ai_explanation=sem["ai_explanation"],
            potential_false_positive_hint=sem["potential_false_positive_hint"],
            engine_used=sem["engine_used"],
        )
    finally:
        if tmp_path and os.path.exists(tmp_path):
            try:
                os.remove(tmp_path)
            except OSError:
                pass
