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
    # Vocabulary Whisper should recognise (company, clients, jargon). Space or comma separated.
    WHISPER_HOTWORDS: str = os.getenv(
        "WHISPER_HOTWORDS",
        "Kyntus, Orange, SFR, Bouygues, Free, fibre, box, Livebox, technicien, intervention, raccordement, partenaire",
    )
    # Audio shorter than this (seconds) or quieter than this RMS is classified NO_SPEECH without running Whisper
    MIN_AUDIO_SEC: float = float(os.getenv("MIN_AUDIO_SEC", "1.5"))
    SILENCE_RMS: float = float(os.getenv("SILENCE_RMS", "0.003"))
    # GPU only: batched inference (huge speed-up on CUDA). 0 disables.
    WHISPER_BATCH_SIZE: int = int(os.getenv("WHISPER_BATCH_SIZE", "8"))

    # Optional self-hosted custom fine-tuned CamemBERT model directory
    CUSTOM_CAMEMBERT_MODEL_DIR: str = _resolve_dir(
        os.getenv("CUSTOM_CAMEMBERT_MODEL_DIR", "models/kyntus-fraud-camembert")
    )

    # Optional 100% local Ollama instance (e.g. http://ollama:11434) — never calls external cloud APIs
    LOCAL_OLLAMA_URL: str = os.getenv("LOCAL_OLLAMA_URL", "").strip()
    LOCAL_OLLAMA_MODEL: str = os.getenv("LOCAL_OLLAMA_MODEL", "qwen2.5:3b").strip()


settings = Settings()
