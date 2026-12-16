# Project: Detectaud
_llm_extractor v3.0 · 2026-12-16 14:05 · 32 files · ~14,224 tokens_

> **How to read:** comments and import/using/package lines are stripped; files marked `[sig]` show signatures only: `{ … }` / `...` = body omitted; `[omitted]` = exists in the project but left out (token budget); `***` = redacted secret.

## Overview
**Stack:** FastAPI, Python, Next.js 16, React 19, Three.js, R3F, TypeScript, Framer Motion, GSAP
**Files:** tsx 43, css 33, java 24, py 16, ts 12, md 6, yaml 4, dockerfile 4, text 2, xml 2, json 2, bash 1, js 1
**Manifests:**
- `ai-service/requirements.txt` — deps: fastapi, uvicorn, python-multipart, python-dotenv, pydantic, numpy, av, imageio-ffmpeg, ctranslate2, faster-whisper, httpx
- `frontend/package.json` — scripts: dev=`next dev` | build=`next build` | start=`next start` | lint=`eslint` · deps: @react-three/fiber@9.8.2, framer-motion@15.0.2, geist@1.10.0, gsap@3.15.1, next@16.5.1, react@19.3.1, react-dom@19.3.1, three@0.187.0 · devDeps: @types/node, @types/react, @types/react-dom, @types/three, eslint, eslint-config-next, typescript

### API endpoints
- **DashboardAndScanController**: GET /api/overview (getOverview) · GET /api/scans/live (liveScan) · POST /api/scans/cancel (cancelScan) · POST /api/cache/purge (purgeCache) · GET /api/scans (listScans) · POST /api/scans/trigger (triggerScan) · GET /api/nas/settings (getNasSettings) · PUT /api/nas/settings (updateNasSettings) · POST /api/nas/test (testNasConnection) · GET /api/nas/folders (listNasFolders) · GET /api/ai/status (getAiStatus)
- **KeywordController**: GET /api/keywords (listAll) · POST /api/keywords (createKeyword) · POST /api/keywords/bulk (bulkAddKeywords) · PATCH /api/keywords/{id} (updateKeyword) · DELETE /api/keywords/{id} (deleteKeyword)
- **RecordingsController**: GET /api/recordings (listRecordings) · GET /api/recordings/folder-stats (folderStats) · POST /api/recordings/{id}/reanalyze (reanalyze) · GET /api/recordings/{id} (getRecording) · GET /api/recordings/{id}/audio (streamAudio) · PATCH /api/recordings/{id}/review (reviewRecording) · POST /api/recordings/upload (uploadAndAnalyze) · POST /api/recordings/clear (clearRecordings) · POST /api/recordings/re-evaluate (reEvaluateTranscripts) · GET /api/recordings/re-evaluate/status (reEvaluationStatus) · GET /api/dataset/export.jsonl (exportAnnotatedDatasetJsonl)
- **ai-service/app/main.py**: GET /health · GET /models/status · POST /analyze-text · POST /analyze-audio

### Front routes
- pages: `/` · `/login`
- api: `/api/[...path] [GET,POST,PUT,PATCH,DELETE]` · `/auth/login [POST]` · `/auth/logout [POST]`

### Data models
KeywordInput, TranscriptWord, TranscriptSegment, KeywordMatchOut, SemanticSignalOut, FraudAnalysisResponse, AnalyzeTextRequest, KeywordRule, NasSettingsEntity, ScanJob

## Structure
```
Detectaud/
  .github/workflows/ (1 files omitted)
  ai-service/
    app/
      __init__.py
      audio_prep.py [sig]
      config.py
      main.py [sig]
      schemas.py
      text_fixes.py [sig]
      keyword_engine.py [omitted]
      semantic_fraud.py [omitted]
      transcriber.py [omitted]
    tests/ (5 files omitted)
    training/
      train_camembert_fraud.py [sig]
    Dockerfile
    Dockerfile.gpu
    requirements-training.txt
    requirements.txt
  backend/
    src/main/
      java/com/kyntus/detectaud/
        config/ (2 files omitted)
        controller/
          DashboardAndScanController.java [sig]
          KeywordController.java [sig]
          RecordingsController.java [sig]
        model/
          KeywordRule.java [sig]
          NasSettingsEntity.java [sig]
          ScanJob.java [sig]
          AudioRecording.java [omitted]
        repository/ (4 files omitted)
        service/
          AiClientService.java [sig]
          AudioCacheService.java [sig]
          DatabaseMaintenance.java [sig]
          LiveScanTracker.java [sig]
          RecordingCleanupService.java [sig]
          RecordingEnricher.java [sig]
          RecordingQueryService.java [sig]
          ServiceDownException.java [sig]
          ScanOrchestratorService.java [omitted]
          SmbNasService.java [omitted]
        DetectaudApplication.java
      resources/ (1 files omitted)
    Dockerfile [omitted]
    maven-settings.xml [omitted]
    pom.xml [omitted]
  frontend/
    src/
      app/
        api/[...path]/
          route.ts [sig]
        auth/ (2 files omitted)
        login/ (1 files omitted)
        layout.tsx [sig]
        page.tsx [sig]
        globals.css [omitted]
      components/
        animation/ (5 files omitted)
        app/ (2 files omitted)
        audit/ (12 files omitted)
        auth/ (6 files omitted)
        background/ (3 files omitted)
        folders/ (4 files omitted)
        help/ (4 files omitted)
        keywords/ (4 files omitted)
        layout/ (10 files omitted)
        nas/ (6 files omitted)
        settings/ (2 files omitted)
        table/ (4 files omitted)
        ui/ (12 files omitted)
        README.md
      lib/ (5 files omitted)
      proxy.ts [omitted]
    README.md
    … +6 files omitted
  scripts/ (1 files omitted)
  README.md
  … +5 files omitted
```

## Files

### README.md
````md
# Detectaud — Plateforme d'Audit & Détection Anti-Fraude Audio NAS (100% On-Premise)

Application complète de surveillance quotidienne des enregistrements vocaux stockés sur le serveur NAS **`\\nas.kyntus.fr\Enregistrement\audio_mails`** (dossiers datés `YYYY-MM-DD`), combinant :

- **Frontend (`frontend/`)** : **Next.js** (TypeScript, App Router, Design System CSS natif orienté audit forensique, lecteur audio synchronisé avec saut direct aux secondes exactes des mots-clés détectés).
- **Backend (`backend/`)** : **Spring Boot 3.4 (Java 21)** + **SMBJ (SMB2/SMB3)** pour l'accès direct au partage réseau Windows/Samba `\\nas.kyntus.fr\Enregistrement`, planificateur quotidien dynamique, déduplication des audios déjà traités et persistance **PostgreSQL 16**.
- **Moteur IA 100% Local (`ai-service/`)** : **FastAPI (Python 3.12)** — **zéro API cloud externe** :
  1. **Transcription française locale** via `faster-whisper` (filtre vocal VAD + horodatage segment par segment, auto-détection GPU CUDA ou CPU `int8`).
  2. **Moteur linguistique français (`LISTE 1` & `LISTE 2` à poids égal)** : les 60 mots-clés initiaux déclenchent immédiatement une alerte dès leur première apparition (avec reconnaissance des pluriels et conjugaisons françaises, ex. *antidater → antidaté, efface → effacé, virement → virements*, tout en évitant les faux positifs sur les racines courtes comme *perso ≠ personne* ou *RIB ≠ attribuer*).
  3. **Analyseur sémantique contextuel & Fine-Tuning CamemBERT maison** : détecte également le langage frauduleux codé sans mot-clé exact (ex. *« de la main à la main », « appelle-moi sur mon 06 »*) et intègre un pipeline complet pour entraîner votre propre modèle français **`almanach/camembert-base`** sur vos appels qualifiés.

---

## Démarrage Rapide (Docker Compose + PostgreSQL)

1. Copiez le fichier d'environnement et renseignez le mot de passe SMB du compte `IA_Agent` :
   ```bash
   cp .env.example .env
   # Éditez NAS_PASSWORD dans .env (ce fichier est ignoré par Git)
   ```

2. Lancez toute la stack (PostgreSQL + FastAPI IA Locale + Spring Boot + Next.js) :
   ```bash
   docker compose up --build -d
   ```

3. Accédez à l'interface :
   - **Console Web Next.js** : `http://localhost:3000`
   - **API Spring Boot** : `http://localhost:8080/api/overview`
   - **Moteur IA FastAPI** : `http://localhost:8000/health`

---

## Entraîner votre propre IA Anti-Fraude Contextuelle (CamemBERT 100% Local)

1. Dans l'interface Detectaud, qualifiez vos alertes avec les boutons **« Confirmer la Fraude »** et **« Faux Positif (Appel Légitime) »** (visez **200 à 500 appels** variés).
2. Dans l'onglet **IA Locale & Paramètres**, cliquez sur **« Exporter le dataset (.jsonl) »**.
3. Lancez l'entraînement local :
   ```bash
   pip install -r ai-service/requirements-training.txt
   python ai-service/training/train_camembert_fraud.py \
     --dataset ./kyntus_fraud_dataset.jsonl \
     --output-dir ./ai-service/models/kyntus-fraud-camembert \
     --epochs 4
   ```
4. Le service FastAPI détecte et active automatiquement le modèle CamemBERT entraîné lors des analyses suivantes.
````

### ai-service/Dockerfile
```dockerfile
FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    WHISPER_DOWNLOAD_ROOT=/app/models/whisper

RUN apt-get update && apt-get install -y --no-install-recommends \
    ffmpeg \
    curl \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app

COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

COPY app ./app
COPY training ./training

RUN mkdir -p /app/models/whisper /app/models/kyntus-fraud-camembert

EXPOSE 8000
HEALTHCHECK --interval=30s --timeout=5s --start-period=40s CMD curl -fsS http://127.0.0.1:8000/health || exit 1

CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]
```

### ai-service/Dockerfile.gpu
```dockerfile
FROM nvidia/cuda:12.4.1-cudnn-runtime-ubuntu22.04

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    DEBIAN_FRONTEND=noninteractive \
    WHISPER_DOWNLOAD_ROOT=/app/models/whisper

RUN apt-get update && apt-get install -y --no-install-recommends \
    python3 python3-pip ffmpeg curl \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app

COPY requirements.txt .
RUN pip3 install --no-cache-dir -r requirements.txt

COPY app ./app
COPY training ./training

RUN mkdir -p /app/models/whisper /app/models/kyntus-fraud-camembert

EXPOSE 8000
HEALTHCHECK --interval=30s --timeout=5s --start-period=60s CMD curl -fsS http://127.0.0.1:8000/health || exit 1

CMD ["python3", "-m", "uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]
```

### ai-service/requirements-training.txt
```text
# Optional dependencies for fine-tuning & running your custom Kyntus CamemBERT fraud classifier
torch>=2.4.0
transformers>=4.46.0
datasets>=3.1.0
scikit-learn>=1.5.2
accelerate>=1.1.0
sentencepiece>=0.2.0
```

### ai-service/requirements.txt
```text
# Versions chosen so that EVERY native package ships a prebuilt wheel for
# Windows x64 on Python 3.11 -> 3.14 (no C compiler / Cython build required).
# Install on Windows with:  python -m pip install --only-binary=:all: -r requirements.txt
fastapi>=0.115.6
uvicorn>=0.34.0
python-multipart>=0.0.20
python-dotenv>=1.0.1
pydantic>=2.11
numpy>=2.3
av>=14
imageio-ffmpeg>=0.6.0
ctranslate2>=4.6
faster-whisper>=1.2.1
httpx>=0.28.1
```

### ai-service/app/__init__.py
```py

```

### ai-service/app/audio_prep.py · signatures only
```py
"""Light audio preparation for compressed 8 kHz telephone recordings.

Everything is vectorised numpy (FFT band-pass), so a 7-minute call costs a few
hundred milliseconds — negligible next to Whisper.
"""
import numpy as np

SR = 16000

LOW_STOP_HZ = 65.0
LOW_HZ = 120.0
HIGH_HZ = 3800.0
TARGET_RMS = 0.08
MAX_GAIN = 20.0

def telephone_bandpass(audio: np.ndarray, sr: int = SR) -> np.ndarray:
    ...

def normalize_loudness(audio: np.ndarray) -> np.ndarray:
    ...

def prepare_telephone_audio(audio: np.ndarray, sr: int = SR) -> np.ndarray:
    ...

def rms(audio: np.ndarray) -> float:
    ...
```

### ai-service/app/config.py
```py
import os
from pathlib import Path

try:
    from dotenv import load_dotenv

    _here = Path(__file__).resolve().parent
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

    WHISPER_NUM_WORKERS: int = max(1, int(os.getenv("WHISPER_NUM_WORKERS", "3")))
    WHISPER_CPU_THREADS: int = int(os.getenv("WHISPER_CPU_THREADS", "0"))
    WHISPER_BEAM_SIZE: int = max(1, int(os.getenv("WHISPER_BEAM_SIZE", "2")))
    WHISPER_HOTWORDS: str = os.getenv("WHISPER_HOTWORDS") or (
        "Kyntus, Orange, SFR, Bouygues, Free, Freebox, Livebox, Bbox, wifi, fibre, PTO, boîtier, ONT, box, "
        "technicien, intervention sur site, raccordement, partenaire d'Orange, rendez-vous, débit"
    )
    WHISPER_INITIAL_PROMPT: str = os.getenv("WHISPER_INITIAL_PROMPT") or (
        "Appel téléphonique professionnel entre un technicien fibre Kyntus, partenaire d'Orange, et un client ou "
        "un collègue : intervention sur site, prise optique PTO, Freebox, Livebox, wifi, boîtier, raccordement."
    )
    TRANSCRIPT_FIXES: str = os.getenv("TRANSCRIPT_FIXES", "")
    WHISPER_WORD_TIMESTAMPS: bool = os.getenv("WHISPER_WORD_TIMESTAMPS", "true").lower() in ("1", "true", "yes")

    MIN_AUDIO_SEC: float = float(os.getenv("MIN_AUDIO_SEC", "1.5"))
    SILENCE_RMS: float = float(os.getenv("SILENCE_RMS", "0.003"))
    MIN_SPEECH_SEC: float = float(os.getenv("MIN_SPEECH_SEC", "1.2"))
    VAD_THRESHOLD: float = float(os.getenv("VAD_THRESHOLD", "0.5"))
    MAX_AUDIO_SEC: float = float(os.getenv("MAX_AUDIO_SEC", "3600"))
    AUDIO_PREPROCESS: bool = os.getenv("AUDIO_PREPROCESS", "true").lower() in ("1", "true", "yes")

    LOW_CONFIDENCE: float = float(os.getenv("LOW_CONFIDENCE", "0.55"))
    MEDIUM_CONFIDENCE: float = float(os.getenv("MEDIUM_CONFIDENCE", "0.75"))
    RISK_ALERT_THRESHOLD: int = int(os.getenv("RISK_ALERT_THRESHOLD", "70"))
    RISK_REVIEW_THRESHOLD: int = int(os.getenv("RISK_REVIEW_THRESHOLD", "40"))
    MOMENT_GAP_SEC: float = float(os.getenv("MOMENT_GAP_SEC", "15"))
    WHISPER_TEMPERATURES: str = os.getenv("WHISPER_TEMPERATURES", "0,0.2,0.4")

    WHISPER_REFINE_MODEL: str = os.getenv("WHISPER_REFINE_MODEL", "").strip()
    WHISPER_REFINE_BEAM: int = max(1, int(os.getenv("WHISPER_REFINE_BEAM", "5")))
    REFINE_BELOW_CONFIDENCE: float = float(os.getenv("REFINE_BELOW_CONFIDENCE", "0"))
    WHISPER_REFINE_WORKERS: int = max(1, int(os.getenv("WHISPER_REFINE_WORKERS", "1")))

    WHISPER_BATCH_SIZE: int = int(os.getenv("WHISPER_BATCH_SIZE", "8"))

    CUSTOM_CAMEMBERT_MODEL_DIR: str = _resolve_dir(
        os.getenv("CUSTOM_CAMEMBERT_MODEL_DIR", "models/kyntus-fraud-camembert")
    )

    LOCAL_OLLAMA_URL: str = os.getenv("LOCAL_OLLAMA_URL", "").strip()
    LOCAL_OLLAMA_MODEL: str = os.getenv("LOCAL_OLLAMA_MODEL", "qwen2.5:3b").strip()
    LOCAL_OLLAMA_TIMEOUT_SEC: float = float(os.getenv("LOCAL_OLLAMA_TIMEOUT_SEC", "25"))

settings = Settings()
```

### ai-service/app/main.py · signatures only
```py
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
from .text_fixes import fix_segments, fix_text
from .transcriber import TranscriptionResult, prepare_audio, refiner, transcriber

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
    ...

@app.get("/models/status")
def models_status() -> dict:
    ...

def _build_response(transcript, language, duration_sec, segments, keywords, speech_sec=None, confidence=None) -> FraudAnalysisResponse:
    ...

@app.post("/analyze-text", response_model=FraudAnalysisResponse)
def analyze_text(req: AnalyzeTextRequest) -> FraudAnalysisResponse:
    ...

_whisper_slots = asyncio.Semaphore(settings.WHISPER_NUM_WORKERS)
_refine_slots = asyncio.Semaphore(settings.WHISPER_REFINE_WORKERS)

def _needs_refine(verdict: str, confidence) -> bool:
    """Cascade: the accurate model re-listens to flagged calls (and, optionally, unsure clean ones)."""
    ...

@app.post("/analyze-audio", response_model=FraudAnalysisResponse)
async def analyze_audio(
    file: UploadFile = File(...),
    keywords_json: Optional[str] = Form(default=None),
) -> FraudAnalysisResponse:
    ...
```

### ai-service/app/schemas.py
```py
from typing import List, Optional
from pydantic import BaseModel, Field

class KeywordInput(BaseModel):
    term: str
    list_name: str = "LISTE_1"
    active: bool = True

class TranscriptWord(BaseModel):
    """One recognised word. Compact keys keep the stored JSON small."""

    w: str
    s: float
    e: float
    p: float

class TranscriptSegment(BaseModel):
    start_sec: float
    end_sec: float
    text: str
    words: Optional[List[TranscriptWord]] = None

class KeywordMatchOut(BaseModel):
    keyword: str
    matched_text: str
    list_name: str
    match_type: str
    timestamp_sec: float
    end_timestamp_sec: float
    context_snippet: str
    confidence: Optional[float] = None
    tier: str = "MEDIUM"
    assessment: str = "SUSPECT"
    reason: str = ""
    weight: float = 1.0
    occurrences: int = 1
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
    verdict: str
    risk_score: int
    keyword_matches: List[KeywordMatchOut] = Field(default_factory=list)
    matched_liste_1_count: int = 0
    matched_liste_2_count: int = 0
    semantic_score: int = 0
    semantic_categories: List[str] = Field(default_factory=list)
    semantic_signals: List[SemanticSignalOut] = Field(default_factory=list)
    ai_explanation: str = ""
    potential_false_positive_hint: bool = False
    engine_used: str = "local-hybrid-fr-v2"
    transcript_confidence: Optional[float] = None
    speech_sec: Optional[float] = None
    llm_review: Optional[str] = None

class AnalyzeTextRequest(BaseModel):
    transcript: str
    keywords: Optional[List[KeywordInput]] = None
    segments: Optional[List[TranscriptSegment]] = None
```

### ai-service/app/text_fixes.py · signatures only
```py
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

DEFAULT_FIXES: Dict[str, str] = {
    "ufi": "wifi",
    "uifi": "wifi",
    "ouifi": "wifi",
    "oui fi": "wifi",
    "wi fi": "wifi",
    "wifis": "wifi",
    "quintos": "Kyntus",
    "quintus": "Kyntus",
    "kintus": "Kyntus",
    "kintos": "Kyntus",
    "kyntous": "Kyntus",
    "kentus": "Kyntus",
    "quentus": "Kyntus",
    "kin tus": "Kyntus",
    "live box": "Livebox",
    "lif box": "Livebox",
    "live boxe": "Livebox",
    "free box": "Freebox",
    "fri box": "Freebox",
    "b box": "Bbox",
    "bebox": "Bbox",
    "p t o": "PTO",
    "pt o": "PTO",
}

_WORD_RE = re.compile(r"[A-Za-zÀ-ÖØ-öø-ÿ0-9]+")
_TRAIL_RE = re.compile(r"[^\wÀ-ÖØ-öø-ÿ]+$")

def _norm_word(w: str) -> str:
    ...

def _load() -> List[Tuple[List[str], str]]:
    ...

_RULES: Optional[List[Tuple[List[str], str]]] = None

def rules() -> List[Tuple[List[str], str]]:
    ...

def _match_at(norms: List[str], i: int) -> Optional[Tuple[int, str]]:
    ...

def fix_words(words: List[TranscriptWord]) -> Tuple[List[TranscriptWord], int]:
    ...

def fix_text(text: str) -> Tuple[str, int]:
    """Same corrections on plain text (segments stored without words)."""
    ...

def fix_segments(segments: List[TranscriptSegment]) -> int:
    """Corrects the segments in place; returns how many corrections were made."""
    ...
```

### ai-service/training/train_camembert_fraud.py · signatures only
```py
"""
Detectaud — Script d'entraînement de votre propre modèle IA anti-fraude (CamemBERT 100% Local)
==============================================================================================

Ce script entraîne (fine-tune) un modèle français `almanach/camembert-base` sur VOS propres
appels annotés depuis l'interface Detectaud (boutons "Confirmer Fraude" / "Faux Positif"),
exportés au format JSONL via `GET /api/dataset/export.jsonl`.

Format attendu de chaque ligne du fichier JSONL :
  {"text": "transcription complète de l'appel...", "label": 1}  # 1 = FRAUDE, 0 = LEGITIME

Utilisation :
  pip install -r requirements-training.txt
  python training/train_camembert_fraud.py \
      --dataset ./kyntus_annotated_calls.jsonl \
      --output-dir ./models/kyntus-fraud-camembert \
      --epochs 4

Une fois entraîné, FastAPI détecte et charge automatiquement `./models/kyntus-fraud-camembert` !
Aucune donnée ne quitte votre serveur.
"""

import argparse
import json
import os
from typing import List, Dict

import numpy as np
from datasets import Dataset
from sklearn.metrics import accuracy_score, f1_score, precision_score, recall_score
from transformers import (
    AutoModelForSequenceClassification,
    AutoTokenizer,
    Trainer,
    TrainingArguments,
)

def load_jsonl(path: str) -> List[Dict]:
    ...

def compute_metrics(eval_pred):
    ...

def main():
    ...

if __name__ == "__main__":
    main()
```

### backend/src/main/java/com/kyntus/detectaud/DetectaudApplication.java
```java
@SpringBootApplication
@EnableScheduling
@EnableAsync
public class DetectaudApplication {

    public static void main(String[] args) {
        SpringApplication.run(DetectaudApplication.class, args);
    }
}
```

### backend/src/main/java/com/kyntus/detectaud/controller/DashboardAndScanController.java · signatures only
```java
@RestController
@RequestMapping("/api")
public class DashboardAndScanController {

    private final AudioRecordingRepository recordingRepo;
    private final KeywordRuleRepository keywordRepo;
    private final ScanJobRepository scanJobRepo;
    private final NasSettingsRepository nasSettingsRepo;
    private final SmbNasService smbNasService;
    private final ScanOrchestratorService scanOrchestrator;
    private final AiClientService aiClientService;
    private final RecordingQueryService queries;
    private final AudioCacheService audioCache;

    public DashboardAndScanController(
            AudioRecordingRepository recordingRepo,
            KeywordRuleRepository keywordRepo,
            ScanJobRepository scanJobRepo,
            NasSettingsRepository nasSettingsRepo,
            SmbNasService smbNasService,
            ScanOrchestratorService scanOrchestrator,
            AiClientService aiClientService,
            RecordingQueryService queries,
            AudioCacheService audioCache
    ) { … }

    @GetMapping("/overview")
    public Map<String, Object> getOverview() { … }

    @GetMapping("/scans/live")
    public Map<String, Object> liveScan() { … }

    @PostMapping("/scans/cancel")
    public ResponseEntity<?> cancelScan() { … }

    @PostMapping("/cache/purge")
    public Map<String, Object> purgeCache() { … }

    @GetMapping("/scans")
    public List<ScanJob> listScans() { … }

    @PostMapping("/scans/trigger")
    public ResponseEntity<?> triggerScan(@RequestBody(required = false) Map<String, Object> body) { … }

    @GetMapping("/nas/settings")
    public Map<String, Object> getNasSettings() { … }

    @PutMapping("/nas/settings")
    public Map<String, Object> updateNasSettings(@RequestBody Map<String, Object> payload) { … }

    @PostMapping("/nas/test")
    public Map<String, Object> testNasConnection() { … }

    @GetMapping("/nas/folders")
    public Map<String, Object> listNasFolders() { … }

    @GetMapping("/ai/status")
    public Map<String, Object> getAiStatus() { … }

    private Map<String, Object> maskSettings(NasSettingsEntity s) { … }
}
```

### backend/src/main/java/com/kyntus/detectaud/controller/KeywordController.java · signatures only
```java
@RestController
@RequestMapping("/api/keywords")
public class KeywordController {

    private final KeywordRuleRepository keywordRepo;
    private final com.kyntus.detectaud.service.AiClientService aiClient;

    public KeywordController(KeywordRuleRepository keywordRepo, com.kyntus.detectaud.service.AiClientService aiClient) { … }

    @GetMapping
    public List<KeywordRule> listAll() { … }

    @PostMapping
    public ResponseEntity<?> createKeyword(@RequestBody Map<String, Object> body) { … }

    @PostMapping("/bulk")
    public ResponseEntity<?> bulkAddKeywords(@RequestBody Map<String, Object> body) { … }

    @PatchMapping("/{id}")
    public ResponseEntity<?> updateKeyword(@PathVariable Long id, @RequestBody Map<String, Object> body) { … }

    @DeleteMapping("/{id}")
    public ResponseEntity<?> deleteKeyword(@PathVariable Long id) { … }
}
```

### backend/src/main/java/com/kyntus/detectaud/controller/RecordingsController.java · signatures only
```java
@RestController
@RequestMapping("/api")
public class RecordingsController {

    private final AudioRecordingRepository recordingRepo;
    private final ScanOrchestratorService scanOrchestrator;
    private final ObjectMapper objectMapper;
    private final RecordingQueryService queries;
    private final AudioCacheService audioCache;
    private final RecordingCleanupService cleanup;

    public RecordingsController(
            AudioRecordingRepository recordingRepo,
            ScanOrchestratorService scanOrchestrator,
            ObjectMapper objectMapper,
            RecordingQueryService queries,
            AudioCacheService audioCache,
            RecordingCleanupService cleanup
    ) { … }

    @GetMapping("/recordings")
    public Map<String, Object> listRecordings(
            @RequestParam(required = false) String filter,
            @RequestParam(required = false) String dateFolder,
            @RequestParam(required = false) String search,
            @RequestParam(required = false, defaultValue = "false") boolean hideNoSpeech,
            @RequestParam(required = false, defaultValue = "risk") String sort,
            @RequestParam(required = false, defaultValue = "0") int page,
            @RequestParam(required = false, defaultValue = "50") int size
    ) { … }

    @GetMapping("/recordings/folder-stats")
    public List<Map<String, Object>> folderStats() { … }

    @PostMapping("/recordings/{id}/reanalyze")
    public ResponseEntity<?> reanalyze(@PathVariable Long id) { … }

    @GetMapping("/recordings/{id}")
    public ResponseEntity<AudioRecording> getRecording(@PathVariable Long id) { … }

    @GetMapping("/recordings/{id}/audio")
    public ResponseEntity<Resource> streamAudio(@PathVariable Long id) { … }

    @PatchMapping("/recordings/{id}/review")
    public ResponseEntity<?> reviewRecording(
            @PathVariable Long id,
            @RequestBody Map<String, String> payload
    ) { … }

    @PostMapping("/recordings/upload")
    public ResponseEntity<?> uploadAndAnalyze(
            @RequestParam("file") MultipartFile file,
            @RequestParam(value = "dateFolder", required = false) String dateFolder
    ) { … }

    @PostMapping("/recordings/clear")
    public ResponseEntity<?> clearRecordings(@RequestBody Map<String, Object> body) { … }

    @PostMapping("/recordings/re-evaluate")
    public ResponseEntity<?> reEvaluateTranscripts() { … }

    @GetMapping("/recordings/re-evaluate/status")
    public Map<String, Object> reEvaluationStatus() { … }

    @GetMapping("/dataset/export.jsonl")
    public ResponseEntity<byte[]> exportAnnotatedDatasetJsonl() throws Exception { … }
}
```

### backend/src/main/java/com/kyntus/detectaud/model/KeywordRule.java · signatures only
```java
@Entity
@Table(name = "keyword_rules", indexes = {
        @Index(name = "idx_keyword_list", columnList = "listName"),
        @Index(name = "idx_keyword_active", columnList = "active")
})
public class KeywordRule {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(nullable = false, length = 120)
    private String term;

    @Column(nullable = false, unique = true, length = 120)
    private String normalizedTerm;

    @Column(nullable = false, length = 32)
    private String listName;

    @Column(nullable = false)
    private boolean active = true;

    @Column(nullable = false)
    private Instant createdAt = Instant.now();

    public KeywordRule() { … }

    public KeywordRule(String term, String normalizedTerm, String listName, boolean active) { … }

    public Long getId() { … }

    public void setId(Long id) { … }

    public String getTerm() { … }

    public void setTerm(String term) { … }

    public String getNormalizedTerm() { … }

    public void setNormalizedTerm(String normalizedTerm) { … }

    public String getListName() { … }

    public void setListName(String listName) { … }

    public boolean isActive() { … }

    public void setActive(boolean active) { … }

    public Instant getCreatedAt() { … }

    public void setCreatedAt(Instant createdAt) { … }
}
```

### backend/src/main/java/com/kyntus/detectaud/model/NasSettingsEntity.java · signatures only
```java
@Entity
@Table(name = "nas_settings")
public class NasSettingsEntity {

    @Id
    private Long id = 1L;

    @Column(nullable = false, length = 16)
    private String mode = "SMB";

    @Column(nullable = false, length = 255)
    private String host = "nas.kyntus.fr";

    @Column(nullable = false)
    private int port = 445;

    @Column(nullable = false, length = 255)
    private String shareName = "Enregistrement";

    @Column(length = 255)
    private String basePath = "audio_mails";

    @Column(length = 128)
    private String domain = "";

    @Column(length = 128)
    private String username = "IA_Agent";

    @Column(length = 512)
    private String password = "";

    @Column(length = 512)
    private String localFallbackDir = "./data/nas-mirror/audio_mails";

    @Column(nullable = false)
    private boolean autoFallbackLocal = true;

    @Column(nullable = false)
    private boolean dailyScanEnabled = true;

    @Column(nullable = false, length = 8)
    private String dailyScanTime = "02:00";

    @Column(length = 16)
    private String lastAutoScanDate;

    private Instant updatedAt = Instant.now();

    public Long getId() { … }

    public void setId(Long id) { … }

    public String getMode() { … }

    public void setMode(String mode) { … }

    public String getHost() { … }

    public void setHost(String host) { … }

    public int getPort() { … }

    public void setPort(int port) { … }

    public String getShareName() { … }

    public void setShareName(String shareName) { … }

    public String getBasePath() { … }

    public void setBasePath(String basePath) { … }

    public String getDomain() { … }

    public void setDomain(String domain) { … }

    public String getUsername() { … }

    public void setUsername(String username) { … }

    public String getPassword() { … }

    public void setPassword(String password) { … }

    public String getLocalFallbackDir() { … }

    public void setLocalFallbackDir(String localFallbackDir) { … }

    public boolean isAutoFallbackLocal() { … }

    public void setAutoFallbackLocal(boolean autoFallbackLocal) { … }

    public boolean isDailyScanEnabled() { … }

    public void setDailyScanEnabled(boolean dailyScanEnabled) { … }

    public String getDailyScanTime() { … }

    public void setDailyScanTime(String dailyScanTime) { … }

    public String getLastAutoScanDate() { … }

    public void setLastAutoScanDate(String lastAutoScanDate) { … }

    public Instant getUpdatedAt() { … }

    public void setUpdatedAt(Instant updatedAt) { … }
}
```

### backend/src/main/java/com/kyntus/detectaud/model/ScanJob.java · signatures only
```java
@Entity
@Table(name = "scan_jobs")
public class ScanJob {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(nullable = false, length = 32)
    private String triggerType;

    @Column(length = 64)
    private String targetDateFolder;

    @Column(length = 32)
    private String sourceUsed;

    @Column(nullable = false, length = 32)
    private String status;

    private int totalDiscovered;
    private int newlyAnalyzed;
    private int skippedExisting;
    private int fraudFound;

    @Column(columnDefinition = "TEXT")
    private String message;

    @Column(nullable = false)
    private Instant startedAt = Instant.now();

    private Instant finishedAt;

    public Long getId() { … }

    public void setId(Long id) { … }

    public String getTriggerType() { … }

    public void setTriggerType(String triggerType) { … }

    public String getTargetDateFolder() { … }

    public void setTargetDateFolder(String targetDateFolder) { … }

    public String getSourceUsed() { … }

    public void setSourceUsed(String sourceUsed) { … }

    public String getStatus() { … }

    public void setStatus(String status) { … }

    public int getTotalDiscovered() { … }

    public void setTotalDiscovered(int totalDiscovered) { … }

    public int getNewlyAnalyzed() { … }

    public void setNewlyAnalyzed(int newlyAnalyzed) { … }

    public int getSkippedExisting() { … }

    public void setSkippedExisting(int skippedExisting) { … }

    public int getFraudFound() { … }

    public void setFraudFound(int fraudFound) { … }

    public String getMessage() { … }

    public void setMessage(String message) { … }

    public Instant getStartedAt() { … }

    public void setStartedAt(Instant startedAt) { … }

    public Instant getFinishedAt() { … }

    public void setFinishedAt(Instant finishedAt) { … }
}
```

### backend/src/main/java/com/kyntus/detectaud/service/AiClientService.java · signatures only
```java
@Service
public class AiClientService {

    private static final Logger log = LoggerFactory.getLogger(AiClientService.class);

    private final KeywordRuleRepository keywordRepo;
    private final ObjectMapper objectMapper;
    private final RestTemplate restTemplate;

    @Value("${detectaud.ai-service-url:http://localhost:8000}")
    private String aiServiceUrl;

    @Value("${detectaud.ai-service-urls:}")
    private String extraAiServiceUrls;

    private volatile List<String> endpoints;
    private final Map<String, java.util.concurrent.atomic.AtomicInteger> inFlight = new java.util.concurrent.ConcurrentHashMap<>();

    private final RestTemplate quickTemplate;

    private volatile List<Map<String, Object>> cachedKeywords;
    private volatile long cachedKeywordsAt;

    public AiClientService(
            KeywordRuleRepository keywordRepo,
            ObjectMapper objectMapper,
            @Value("${detectaud.ai.connect-timeout-sec:5}") int connectTimeoutSec,
            @Value("${detectaud.ai.read-timeout-sec:900}") int readTimeoutSec
    ) { … }

    private List<Map<String, Object>> keywordPayload() { … }

    public void invalidateKeywords() { … }

    public List<String> transcriptionEndpoints() { … }

    private List<String> endpointsByLoad() { … }

    public JsonNode analyzeAudioFile(Path audioFilePath) throws Exception { … }

    public boolean anyServerUp() { … }

    static boolean isServiceSideFailure(int status, String detail) { … }

    static class AiUnreachableException extends IllegalStateException {
        AiUnreachableException(String msg, Throwable cause) { … }
    }

    private JsonNode analyzeAudioFileOn(String base, Path audioFilePath) throws Exception { … }

    public JsonNode reAnalyzeTranscript(String transcript, String segmentsJson) throws Exception { … }

    public Map<String, Object> fetchAiStatus() { … }
}
```

### backend/src/main/java/com/kyntus/detectaud/service/AudioCacheService.java · signatures only
```java
@Service
public class AudioCacheService {

    private static final Logger log = LoggerFactory.getLogger(AudioCacheService.class);

    private final RecordingQueryService queries;
    private final AudioRecordingRepository repo;
    private final SmbNasService smbNasService;

    @Value("${detectaud.cache.clean-days:7}")
    private int cleanDays;

    @Value("${detectaud.cache.alert-days:0}")
    private int alertDays;

    @Value("${detectaud.cache.max-gb:0}")
    private double maxGb;

    public AudioCacheService(RecordingQueryService queries, AudioRecordingRepository repo, SmbNasService smbNasService) { … }

    @Scheduled(cron = "${detectaud.cache.purge-cron:0 40 3 * * *}")
    public void scheduledPurge() { … }

    public synchronized Map<String, Object> purge() { … }

    public Path ensureLocal(AudioRecording rec) throws Exception { … }
}
```

### backend/src/main/java/com/kyntus/detectaud/service/DatabaseMaintenance.java · signatures only
```java
@Component
public class DatabaseMaintenance {

    private static final Logger log = LoggerFactory.getLogger(DatabaseMaintenance.class);

    private static final List<String> DDL = List.of(
            "CREATE INDEX IF NOT EXISTS idx_rec_fts ON audio_recordings USING gin (to_tsvector('french', coalesce(transcript, '')))",
            "CREATE INDEX IF NOT EXISTS idx_rec_risk_order ON audio_recordings (fraud_detected DESC, risk_score DESC, analyzed_at DESC)",
            "CREATE INDEX IF NOT EXISTS idx_rec_folder_verdict ON audio_recordings (date_folder, verdict)",
            "CREATE INDEX IF NOT EXISTS idx_rec_cached ON audio_recordings (analyzed_at) WHERE local_cache_path IS NOT NULL",
            "ALTER TABLE audio_recordings ALTER COLUMN transcript SET COMPRESSION lz4",
            "ALTER TABLE audio_recordings ALTER COLUMN segments_json SET COMPRESSION lz4",
            "ALTER TABLE audio_recordings ALTER COLUMN matches_json SET COMPRESSION lz4"
    );

    private final JdbcTemplate jdbc;
    private final AudioRecordingRepository repo;
    private final ObjectMapper mapper;

    public DatabaseMaintenance(JdbcTemplate jdbc, AudioRecordingRepository repo, ObjectMapper mapper) { … }

    @EventListener(ApplicationReadyEvent.class)
    public void onReady() { … }

    private void backfill() { … }
}
```

### backend/src/main/java/com/kyntus/detectaud/service/LiveScanTracker.java · signatures only
```java
@Component
public class LiveScanTracker {

    public static final class FolderProgress {
        public final String dateFolder;
        public int found;
        public int skipped;
        public int analyzed;
        public int fraud;
        public int noSpeech;
        public int errors;
        public boolean listed;

        FolderProgress(String dateFolder) { … }
    }

    public record InFlight(String fileName, String dateFolder, long sizeBytes, Instant startedAt) {}

    public record Done(Long id, String fileName, String dateFolder, String verdict, int riskScore,
                       Double durationSec, long tookMs, Instant at) {}

    private final Map<String, FolderProgress> folders = new LinkedHashMap<>();
    private final Map<String, InFlight> inFlight = new ConcurrentHashMap<>();
    private final Deque<Done> recent = new ArrayDeque<>();
    private volatile Long jobId;
    private volatile String currentFolder;
    private volatile Instant startedAt;
    private volatile String paused;

    public synchronized void start(Long jobId) { … }

    public void paused(String note) { … }

    public void abandon(String remotePath) { … }

    public synchronized void listing(String folder) { … }

    public synchronized void listed(String folder, int found) { … }

    public synchronized void skipped(String folder) { … }

    public void begin(String remotePath, String fileName, String folder, long size) { … }

    public synchronized void finish(String remotePath, Long id, String fileName, String folder,
                                    String verdict, int risk, Double durationSec, boolean fraud) { … }

    public synchronized Map<String, Object> snapshot(boolean running) { … }
}
```

### backend/src/main/java/com/kyntus/detectaud/service/RecordingCleanupService.java · signatures only
```java
@Service
public class RecordingCleanupService {

    private static final Logger log = LoggerFactory.getLogger(RecordingCleanupService.class);

    private final NamedParameterJdbcTemplate jdbc;
    private final ScanOrchestratorService orchestrator;
    private final Path cacheRoot;

    public RecordingCleanupService(NamedParameterJdbcTemplate jdbc,
                                   ScanOrchestratorService orchestrator,
                                   @Value("${detectaud.audio-cache-dir:./data/audio-cache}") String cacheDir) { … }

    @Transactional
    public Map<String, Object> clear(List<String> folders, boolean keepQualified) { … }
}
```

### backend/src/main/java/com/kyntus/detectaud/service/RecordingEnricher.java · signatures only
```java
public final class RecordingEnricher {

    private static final Pattern CALL_NAME = Pattern.compile(
            "^_?(\\+?\\d{2,15})_(\\+?\\d{2,15})_(\\d{4}-\\d{2}-\\d{2}-\\d{2}-\\d{2}-\\d{2})");
    private static final DateTimeFormatter CALL_TS = DateTimeFormatter.ofPattern("yyyy-MM-dd-HH-mm-ss");

    private RecordingEnricher() { … }

    public static void parseCallMetadata(AudioRecording rec, ZoneId zone) { … }

    public static boolean counts(JsonNode match) { … }

    public static String keywordSummary(JsonNode matches) { … }

    public static String alertSummary(String verdict, JsonNode matches, JsonNode signals, String explanation) { … }

    public static void refreshDerived(AudioRecording rec, ObjectMapper mapper) { … }

    private static String clock(double sec) { … }

    private static String truncate(String s, int max) { … }
}
```

### backend/src/main/java/com/kyntus/detectaud/service/RecordingQueryService.java · signatures only
```java
@Service
public class RecordingQueryService {

    public record Query(String filter, String dateFolder, String search, boolean hideNoSpeech,
                        String sort, int page, int size) {}

    private static final String COLUMNS = """
            id, file_name, date_folder, duration_sec, verdict, fraud_detected, risk_score,
            matched_keywords_summary, alert_summary, review_status, analyzed_at, caller_number,
            callee_number, call_started_at, transcript_confidence, llm_review,
            potential_false_positive_hint, source_type, LEFT(transcript, 220) AS excerpt
            """;

    private final NamedParameterJdbcTemplate jdbc;

    public RecordingQueryService(NamedParameterJdbcTemplate jdbc) { … }

    public Map<String, Object> list(Query q) { … }

    private static Map<String, Object> row(ResultSet rs) throws SQLException { … }

    private static String iso(Timestamp t) { … }

    public Map<String, Long> overviewCounts() { … }

    public List<Object[]> cachedFilesForPurge(int cleanDays, int alertDays) { … }

    public void clearCachePath(long id) { … }
}
```

### backend/src/main/java/com/kyntus/detectaud/service/ServiceDownException.java · signatures only
```java
public class ServiceDownException extends RuntimeException {

    private final String component;

    public ServiceDownException(String component, String message, Throwable cause) { … }

    public String component() { … }
}
```

### frontend/README.md
````md
This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.
````

### frontend/src/app/layout.tsx · signatures only
```tsx
import type { Metadata } from "next";
import { GeistMono } from "geist/font/mono";
import { GeistSans } from "geist/font/sans";
import localFont from "next/font/local";
import { THEME_BOOT_SCRIPT } from "@/lib/theme";
import "./globals.css";

const instrument = localFont({
  variable: "--font-instrument",
  display: "swap",
  src: [
    { path: "./fonts/instrument-serif-latin-400-normal.woff2", weight: "400", style: "normal" },
    { path: "./fonts/instrument-serif-latin-400-italic.woff2", weight: "400", style: "italic" },
  ],
});

export const metadata: Metadata = {
  title: "Detectaud — Audit anti-fraude des appels",
  description:
    "Audit quotidien des enregistrements du NAS Kyntus : transcription locale et détection de fraude par mots-clés et analyse contextuelle.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) { … }
```

### frontend/src/app/page.tsx · signatures only
```tsx
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import DetectaudApp from "@/components/app/DetectaudApp";
import { SESSION_COOKIE, verifySession } from "@/lib/auth";

export const dynamic = "force-dynamic";

export default async function Page() { … }
```

### frontend/src/app/api/[...path]/route.ts · signatures only
```ts
import { NextRequest } from "next/server";

export const dynamic = "force-dynamic";

const HOP_BY_HOP_HEADERS = new Set([
  "connection",
  "keep-alive",
  "proxy-authenticate",
  "proxy-authorization",
  "te",
  "trailer",
  "transfer-encoding",
  "upgrade",
  "host",
]);

async function proxyToBackend(
  req: NextRequest,
  context: { params: Promise<{ path: string[] }> }
): Promise<Response> { … }

export const GET = proxyToBackend;
export const POST = proxyToBackend;
export const PUT = proxyToBackend;
export const PATCH = proxyToBackend;
export const DELETE = proxyToBackend;
```

### frontend/src/components/README.md
```md
# Composants Detectaud

Chaque composant vit dans son propre fichier, avec son style à côté (`*.module.css`).
Les couleurs, rayons, espacements et polices sont des variables dans `src/app/globals.css`.

| Dossier | Rôle | Fichiers |
|---|---|---|
| `background/` | Fond interactif three.js (champ d'ondes sonores, suit la souris, s'agite pendant un scan) | `InteractiveBackground.tsx` (canvas), `WaveField.tsx` (géométrie + shaders GLSL) |
| `animation/` | Animations réutilisables | `PageReveal.tsx` (entrée GSAP au chargement), `CountUp.tsx` (compteurs GSAP), `FadeSwap.tsx` (transition Framer Motion), `motionTokens.ts`, `useReducedMotion.ts` |
| `layout/` | Cadre de l'app | `Topbar.tsx`, `NavTabs.tsx` (soulignement animé), `ScanProgress.tsx` (barre de scan, débit, temps restant), `Toast.tsx` |
| `ui/` | Briques de base | `Button.tsx`, `Badge.tsx`, `Panel.tsx`, `Field.tsx` (input, select, textarea), `EmptyState.tsx` |
| `table/` | Tableaux | `DataTable.tsx` (générique), `ScanHistoryTable.tsx` |
| `audit/` | Onglet Surveillance | `AuditView.tsx`, `MetricStrip.tsx`, `FilterBar.tsx`, `RecordingList.tsx`, `ForensicInspector.tsx`, `AudioTimeline.tsx` (lecteur avec repères) |
| `nas/` | Onglet NAS et scans | `NasView.tsx`, `FolderCalendar.tsx` (dossiers par mois), `DiagnosticNotice.tsx` |
| `keywords/` | Onglet Mots-clés | `KeywordsView.tsx`, `KeywordPill.tsx` |
| `settings/` | Onglet IA et paramètres | `SettingsView.tsx` |
| `app/` | Assemblage et état global | `DetectaudApp.tsx` |

Bibliothèques : `three` + `@react-three/fiber` (fond), `gsap` (entrée et compteurs), `framer-motion` (transitions et indicateurs).
Toutes les animations respectent `prefers-reduced-motion`.
```
## Not included
- omitted (budget): 118 files — see `[omitted]` in Structure
