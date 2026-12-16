import os
from pathlib import Path

# Automatically load the project-root .env (Detectaud/.env) and ai-service/.env if present,
# so `python -m uvicorn app.main:app` works on Windows without extra flags.
try:
    from dotenv import load_dotenv

    _here = Path(__file__).resolve().parent  # ai-service/app
    for _candidate in (_here.parent / ".env", _here.parent.parent / ".env"):
        if _candidate.is_file():
            load_dotenv(_candidate, override=False)
except Exception:
    pass

_AI_SERVICE_DIR = Path(__file__).resolve().parent.parent


def _resolve_dir(value: str) -> str:
    """Resolve relative model paths against the ai-service folder (works on Windows & Docker)."""
    p = Path(value)
    return str(p if p.is_absolute() else (_AI_SERVICE_DIR / p).resolve())


class Settings:
    WHISPER_MODEL_SIZE: str = os.getenv("WHISPER_MODEL_SIZE", "base")
    WHISPER_DEVICE: str = os.getenv("WHISPER_DEVICE", "auto")
    WHISPER_COMPUTE_TYPE: str = os.getenv("WHISPER_COMPUTE_TYPE", "int8")
    WHISPER_DOWNLOAD_ROOT: str = _resolve_dir(os.getenv("WHISPER_DOWNLOAD_ROOT", "models/whisper"))
    DEFAULT_LANGUAGE: str = os.getenv("DEFAULT_LANGUAGE", "fr")

    # --- Performance ---
    # Transcriptions run in parallel (one per worker). Match SCAN_PARALLELISM on the backend.
    WHISPER_NUM_WORKERS: int = max(1, int(os.getenv("WHISPER_NUM_WORKERS", "3")))
    # CPU threads per worker (0 = auto: cores / workers).
    WHISPER_CPU_THREADS: int = int(os.getenv("WHISPER_CPU_THREADS", "0"))
    # 1 = greedy (fastest), 5 = most accurate. 2 is a good speed/accuracy trade-off for keywords.
    WHISPER_BEAM_SIZE: int = max(1, int(os.getenv("WHISPER_BEAM_SIZE", "2")))
    # Vocabulary Whisper is biased towards on EVERY 30 s window (company, operators, field jargon).
    WHISPER_HOTWORDS: str = os.getenv("WHISPER_HOTWORDS") or (
        "Kyntus, Orange, SFR, Bouygues, Free, Freebox, Livebox, Bbox, wifi, fibre, PTO, boîtier, ONT, box, "
        "technicien, intervention sur site, raccordement, partenaire d'Orange, rendez-vous, débit"
    )
    # Context sentence given to Whisper for the first window (style + domain).
    WHISPER_INITIAL_PROMPT: str = os.getenv("WHISPER_INITIAL_PROMPT") or (
        "Appel téléphonique professionnel entre un technicien fibre Kyntus, partenaire d'Orange, et un client ou "
        "un collègue : intervention sur site, prise optique PTO, Freebox, Livebox, wifi, boîtier, raccordement."
    )
    # Extra corrections of misheard business words: "heard=>written; heard 2=>written 2" (see text_fixes.py)
    TRANSCRIPT_FIXES: str = os.getenv("TRANSCRIPT_FIXES", "")
    # Word-level timestamps + probabilities (precise markers, confidence-weighted scoring). ~10-15 % slower.
    WHISPER_WORD_TIMESTAMPS: bool = os.getenv("WHISPER_WORD_TIMESTAMPS", "true").lower() in ("1", "true", "yes")

    # --- Early rejection (no Whisper pass) ---
    # Audio shorter than this (seconds) or quieter than this RMS is classified NO_SPEECH without running Whisper
    MIN_AUDIO_SEC: float = float(os.getenv("MIN_AUDIO_SEC", "1.5"))
    SILENCE_RMS: float = float(os.getenv("SILENCE_RMS", "0.003"))
    # Less than this much voice (Silero VAD) -> NO_SPEECH (ringing, tones, empty voicemail)
    MIN_SPEECH_SEC: float = float(os.getenv("MIN_SPEECH_SEC", "1.2"))
    VAD_THRESHOLD: float = float(os.getenv("VAD_THRESHOLD", "0.5"))
    # Longer audio is truncated (protects workers against corrupted / endless files)
    MAX_AUDIO_SEC: float = float(os.getenv("MAX_AUDIO_SEC", "3600"))
    # Telephone voice band-pass + loudness normalization before Whisper
    AUDIO_PREPROCESS: bool = os.getenv("AUDIO_PREPROCESS", "true").lower() in ("1", "true", "yes")

    # --- Scoring ---
    # Words transcribed below this probability are "uncertain" (likely mishearing) and weigh less
    LOW_CONFIDENCE: float = float(os.getenv("LOW_CONFIDENCE", "0.55"))
    MEDIUM_CONFIDENCE: float = float(os.getenv("MEDIUM_CONFIDENCE", "0.75"))
    # Risk thresholds: >= ALERT -> FRAUD_ALERT, >= REVIEW -> TO_REVIEW, below -> CLEAN
    RISK_ALERT_THRESHOLD: int = int(os.getenv("RISK_ALERT_THRESHOLD", "70"))
    RISK_REVIEW_THRESHOLD: int = int(os.getenv("RISK_REVIEW_THRESHOLD", "40"))
    # Occurrences closer than this (seconds) are merged into one suspicious moment
    MOMENT_GAP_SEC: float = float(os.getenv("MOMENT_GAP_SEC", "15"))
    # Decoding temperatures of the main pass. "0" alone = fastest (no retries on noisy windows).
    WHISPER_TEMPERATURES: str = os.getenv("WHISPER_TEMPERATURES", "0,0.2,0.4")

    # --- Cascade: fast model on every call, accurate model only where it matters ---
    # Model re-transcribing calls the fast pass flagged (e.g. small, medium, large-v3-turbo). Empty = off.
    WHISPER_REFINE_MODEL: str = os.getenv("WHISPER_REFINE_MODEL", "").strip()
    WHISPER_REFINE_BEAM: int = max(1, int(os.getenv("WHISPER_REFINE_BEAM", "5")))
    # Also refine clean calls whose mean word confidence is below this (0 = only flagged calls)
    REFINE_BELOW_CONFIDENCE: float = float(os.getenv("REFINE_BELOW_CONFIDENCE", "0"))
    # Parallel refine transcriptions (the accurate model is heavier)
    WHISPER_REFINE_WORKERS: int = max(1, int(os.getenv("WHISPER_REFINE_WORKERS", "1")))

    # GPU only: batched inference (huge speed-up on CUDA). 0 disables.
    WHISPER_BATCH_SIZE: int = int(os.getenv("WHISPER_BATCH_SIZE", "8"))

    # Optional self-hosted custom fine-tuned CamemBERT model directory
    CUSTOM_CAMEMBERT_MODEL_DIR: str = _resolve_dir(
        os.getenv("CUSTOM_CAMEMBERT_MODEL_DIR", "models/kyntus-fraud-camembert")
    )

    # Optional 100% local Ollama instance (e.g. http://ollama:11434) — never calls external cloud APIs
    LOCAL_OLLAMA_URL: str = os.getenv("LOCAL_OLLAMA_URL", "").strip()
    LOCAL_OLLAMA_MODEL: str = os.getenv("LOCAL_OLLAMA_MODEL", "qwen2.5:3b").strip()
    # The LLM only reviews calls already flagged (FRAUD_ALERT / TO_REVIEW / SUSPECT_AI), never clean ones
    LOCAL_OLLAMA_TIMEOUT_SEC: float = float(os.getenv("LOCAL_OLLAMA_TIMEOUT_SEC", "25"))


settings = Settings()
