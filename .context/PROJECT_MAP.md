# Project: Detectaud
_llm_extractor v3.0 · 2026-12-14 14:40 · 27 files · ~13,760 tokens_

> **How to read:** comments and import/using/package lines are stripped; files marked `[sig]` show signatures only: `{ … }` / `...` = body omitted; `[omitted]` = exists in the project but left out (token budget); `***` = redacted secret.

## Overview
**Stack:** FastAPI, Python, Next.js 16, React 19, Three.js, R3F, TypeScript, Framer Motion, GSAP
**Files:** tsx 31, css 26, java 17, py 9, ts 7, md 5, yaml 3, dockerfile 3, text 2, xml 2, json 2, bash 1, js 1
**Manifests:**
- `ai-service/requirements.txt` — deps: fastapi, uvicorn, python-multipart, python-dotenv, pydantic, numpy, av, ctranslate2, faster-whisper, httpx
- `frontend/package.json` — scripts: dev=`next dev` | build=`next build` | start=`next start` | lint=`eslint` · deps: @react-three/fiber@9.8.2, framer-motion@15.0.2, gsap@3.15.1, next@16.5.1, react@19.3.1, react-dom@19.3.1, three@0.187.0 · devDeps: @types/node, @types/react, @types/react-dom, @types/three, eslint, eslint-config-next, typescript

### API endpoints
- **DashboardAndScanController**: GET /api/overview (getOverview) · GET /api/scans (listScans) · POST /api/scans/trigger (triggerScan) · GET /api/nas/settings (getNasSettings) · PUT /api/nas/settings (updateNasSettings) · POST /api/nas/test (testNasConnection) · GET /api/nas/folders (listNasFolders) · GET /api/ai/status (getAiStatus)
- **KeywordController**: GET /api/keywords (listAll) · POST /api/keywords (createKeyword) · POST /api/keywords/bulk (bulkAddKeywords) · PATCH /api/keywords/{id} (updateKeyword) · DELETE /api/keywords/{id} (deleteKeyword)
- **RecordingsController**: GET /api/recordings (listRecordings) · GET /api/recordings/{id} (getRecording) · GET /api/recordings/{id}/audio (streamAudio) · PATCH /api/recordings/{id}/review (reviewRecording) · POST /api/recordings/upload (uploadAndAnalyze) · POST /api/recordings/re-evaluate (reEvaluateTranscripts) · GET /api/dataset/export.jsonl (exportAnnotatedDatasetJsonl)
- **ai-service/app/main.py**: GET /health · GET /models/status · POST /analyze-text · POST /analyze-audio

### Front routes
- pages: `/`
- api: `/api/[...path] [GET,POST,PUT,PATCH,DELETE]`

### Data models
KeywordInput, TranscriptSegment, KeywordMatchOut, SemanticSignalOut, FraudAnalysisResponse, AnalyzeTextRequest, KeywordRule, NasSettingsEntity, ScanJob

## Structure
```
Detectaud/
  .github/workflows/ (1 files omitted)
  ai-service/
    app/
      __init__.py
      config.py
      keyword_engine.py [sig]
      main.py [sig]
      schemas.py
      semantic_fraud.py [sig]
      transcriber.py [sig]
    training/
      train_camembert_fraud.py [sig]
    Dockerfile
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
          AudioRecording.java [sig]
          KeywordRule.java [sig]
          NasSettingsEntity.java [sig]
          ScanJob.java [sig]
        repository/ (4 files omitted)
        service/
          AiClientService.java [sig]
          ScanOrchestratorService.java [sig]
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
        layout.tsx
        page.tsx
        globals.css [omitted]
      components/
        animation/ (5 files omitted)
        app/ (2 files omitted)
        audit/ (12 files omitted)
        background/ (3 files omitted)
        keywords/ (4 files omitted)
        layout/ (8 files omitted)
        nas/ (6 files omitted)
        settings/ (2 files omitted)
        table/ (4 files omitted)
        ui/ (10 files omitted)
        README.md
      lib/ (3 files omitted)
    README.md
    … +6 files omitted
  scripts/ (1 files omitted)
  README.md
  .env.example [omitted]
  AGENTS.md [omitted]
  docker-compose.yml [omitted]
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

CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]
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
ctranslate2>=4.6
faster-whisper>=1.2.1
httpx>=0.28.1
```

### ai-service/app/__init__.py
```py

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
    WHISPER_BATCH_SIZE: int = int(os.getenv("WHISPER_BATCH_SIZE", "8"))

    CUSTOM_CAMEMBERT_MODEL_DIR: str = _resolve_dir(
        os.getenv("CUSTOM_CAMEMBERT_MODEL_DIR", "models/kyntus-fraud-camembert")
    )

    LOCAL_OLLAMA_URL: str = os.getenv("LOCAL_OLLAMA_URL", "").strip()
    LOCAL_OLLAMA_MODEL: str = os.getenv("LOCAL_OLLAMA_MODEL", "qwen2.5:3b").strip()

settings = Settings()
```

### ai-service/app/keyword_engine.py · signatures only
```py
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
    ...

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

def get_default_keywords() -> List[KeywordInput]:
    ...

def _token_matches_keyword(norm_token: str, norm_kw: str) -> Optional[str]:
    """Returns 'EXACT' for direct normalized token match, 'INFLECTION' for safe French plural/conjugation match,"""
    ...

def scan_keywords_in_segments(
    transcript: str,
    segments: Optional[List[TranscriptSegment]] = None,
    keywords: Optional[List[KeywordInput]] = None,
) -> List[KeywordMatchOut]:
    ...
```

### ai-service/app/main.py · signatures only
```py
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
    ...

@app.get("/models/status")
def models_status() -> dict:
    ...

@app.post("/analyze-text", response_model=FraudAnalysisResponse)
def analyze_text(req: AnalyzeTextRequest) -> FraudAnalysisResponse:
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

class TranscriptSegment(BaseModel):
    start_sec: float
    end_sec: float
    text: str

class KeywordMatchOut(BaseModel):
    keyword: str
    matched_text: str
    list_name: str
    match_type: str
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
    engine_used: str = "local-hybrid-fr-v1"

class AnalyzeTextRequest(BaseModel):
    transcript: str
    keywords: Optional[List[KeywordInput]] = None
    segments: Optional[List[TranscriptSegment]] = None
```

### ai-service/app/semantic_fraud.py · signatures only
```py
import json
import logging
import os
import re
from typing import List, Optional, Tuple

import httpx

from .config import settings
from .keyword_engine import strip_accents
from .schemas import KeywordMatchOut, SemanticSignalOut, TranscriptSegment

logger = logging.getLogger("detectaud.semantic")

CODED_FRAUD_PATTERNS: List[Tuple[str, str, str, float]] = [
    (
        "TRANSACTION_OCCULTE",
        "Paiement hors circuit officiel (espèces / main à la main)",
        r"\b(de la main a la main|en especes|sous la table|petit billet|sans facture|hors facture|hors facturation|sans passer par (la boite|kyntus|le bureau|la societe)|entre nous deux)\b",
        0.92,
    ),
    (
        "TRANSACTION_OCCULTE",
        "Proposition chiffrée contre intervention ou validation",
        r"\b(\d{2,4}\s*(euros?|€|balles|dirhams?|dh))\b.{0,55}\b(valide|passe|dossier|priorite|aujourd'hui|tout de suite|directement|sans trace)\b",
        0.86,
    ),
    (
        "CANAL_PRIVE",
        "Migration vers ligne personnelle / hors enregistrement",
        r"\b(mon zero six|ton zero six|mon 06|ton 06|mon 07|ton 07|numero personnel|ligne perso|appelle[- ]moi en direct|pas sur cette ligne|ligne est enregistree|appel enregistre)\b",
        0.89,
    ),
    (
        "DISSIMULATION",
        "Dissimulation ou manipulation de dossier / trace",
        r"\b(sans laisser de trace|personne ne saura|ni vu ni connu|ne dis rien au superviseur|change la date|modifie le rapport|faux compte[- ]rendu)\b",
        0.93,
    ),
    (
        "ARRANGEMENT_ILLICITE",
        "Arrangement ou contrepartie implicite",
        r"\b(on peut s'entendre|je fais passer ton dossier avant|tu me dois une|renvoi d'ascenseur|petit coup de pouce contre)\b",
        0.84,
    ),
]

KEYWORD_TYPOLOGY_MAP = {
    "TRANSACTION_OCCULTE": {
        "virement", "argent", "cash", "commission", "pourboire", "rib",
        "contrepartie", "cadeau", "liquide", "recharge", "dedommager",
        "compenser", "retribuer", "recompenser", "regale", "virer",
    },
    "CANAL_PRIVE": {
        "whatsapp", "perso", "prive", "facebook", "tinder", "raccroche",
        "ailleurs", "masque", "indicatif", "bip", "pseudo",
    },
    "DISSIMULATION": {
        "discret", "secret", "efface", "supprime", "trace", "couvrir",
        "antidater", "falsifier", "simuler", "reutiliser", "balancer", "coincer",
    },
    "ARRANGEMENT_ILLICITE": {
        "arrange", "arrangement", "depanne", "faveur", "geste", "deal",
        "ascenseur", "gagnant", "negocier", "motiver", "soigner", "convenu",
        "promis", "habitue", "previens", "privilegie", "exclusivite", "reserve",
    },
}

AMBIGUOUS_SINGLETON_WORDS = {"facturation", "photo", "profil", "reserve", "depanne"}
BENIGN_ADMIN_CONTEXT_RE = re.compile(
    r"\b(service facturation|service client|ticket|boitier|fibre|prise optique|support technique|facture mensuelle|espace client|dossier technique)\b"
)

class LocalCustomCamembertClassifier:
    """
    Loads a locally fine-tuned CamemBERT fraud classifier from disk if trained by Kyntus
    via `training/train_camembert_fraud.py`. 100% offline, zero external API calls.
    """

    def __init__(self) -> None:
        ...

    def predict(self, text: str) -> Optional[Tuple[bool, float]]:
        ...

    def is_available(self) -> bool:
        ...

camembert_classifier = LocalCustomCamembertClassifier()

def _query_local_ollama(transcript: str) -> Optional[Tuple[int, str]]:
    """Optional connector to a 100% local Ollama container on the internal network."""
    ...

def analyze_fraud_semantics(
    transcript: str,
    keyword_matches: List[KeywordMatchOut],
    segments: Optional[List[TranscriptSegment]] = None,
) -> dict:
    ...

CATEGORY_LABELS_FR = {
    "TRANSACTION_OCCULTE": "transaction financière ou gratification hors circuit",
    "CANAL_PRIVE": "bascule vers un canal de communication privé non tracé",
    "DISSIMULATION": "tentative de dissimulation ou manipulation de trace",
    "ARRANGEMENT_ILLICITE": "arrangement personnel ou favoritisme",
}

def _build_explanation(
    keyword_matches: List[KeywordMatchOut],
    categories: List[str],
    signals: List[SemanticSignalOut],
    potential_fp_hint: bool,
    ollama_explanation: str,
    verdict: str,
) -> str:
    ...
```

### ai-service/app/transcriber.py · signatures only
```py
import logging
import os
import threading
from typing import Any, List, Tuple

from .config import settings
from .schemas import TranscriptSegment

logger = logging.getLogger("detectaud.transcriber")

TARGET_SAMPLE_RATE = 16000

def decode_audio_to_float32(file_path: str, sampling_rate: int = TARGET_SAMPLE_RATE):
    """Decode any audio file (wav/mp3/m4a/ogg/...) into a mono float32 numpy array at 16 kHz."""
    ...

class LocalWhisperTranscriber:
    """
    100% On-Premise Speech-to-Text engine powered by faster-whisper.
    No external cloud API is used; audio never leaves the Kyntus infrastructure.
    """

    def __init__(self) -> None:
        ...

    def _ensure_loaded(self):
        ...

    def transcribe_file(self, file_path: str) -> Tuple[str, float, str, List[TranscriptSegment]]:
        ...

    def status(self) -> dict:
        ...

transcriber = LocalWhisperTranscriber()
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

    public DashboardAndScanController(
            AudioRecordingRepository recordingRepo,
            KeywordRuleRepository keywordRepo,
            ScanJobRepository scanJobRepo,
            NasSettingsRepository nasSettingsRepo,
            SmbNasService smbNasService,
            ScanOrchestratorService scanOrchestrator,
            AiClientService aiClientService
    ) { … }

    @GetMapping("/overview")
    public Map<String, Object> getOverview() { … }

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

    public KeywordController(KeywordRuleRepository keywordRepo) { … }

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

    public RecordingsController(
            AudioRecordingRepository recordingRepo,
            ScanOrchestratorService scanOrchestrator,
            ObjectMapper objectMapper
    ) { … }

    @GetMapping("/recordings")
    public List<AudioRecording> listRecordings(
            @RequestParam(required = false) String filter,
            @RequestParam(required = false) String dateFolder,
            @RequestParam(required = false) String search
    ) { … }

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

    @PostMapping("/recordings/re-evaluate")
    public ResponseEntity<?> reEvaluateTranscripts() { … }

    @GetMapping("/dataset/export.jsonl")
    public ResponseEntity<byte[]> exportAnnotatedDatasetJsonl() throws Exception { … }
}
```

### backend/src/main/java/com/kyntus/detectaud/model/AudioRecording.java · signatures only
```java
@Entity
@Table(name = "audio_recordings", indexes = {
        @Index(name = "idx_rec_date_folder", columnList = "dateFolder"),
        @Index(name = "idx_rec_verdict", columnList = "verdict"),
        @Index(name = "idx_rec_fraud", columnList = "fraudDetected"),
        @Index(name = "idx_rec_review", columnList = "reviewStatus"),
        @Index(name = "idx_rec_analyzed_at", columnList = "analyzedAt")
})
public class AudioRecording {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(nullable = false, length = 260)
    private String fileName;

    @Column(nullable = false, length = 64)
    private String dateFolder;

    @Column(nullable = false, unique = true, length = 700)
    private String remotePath;

    @Column(length = 700)
    private String localCachePath;

    @Column(nullable = false, length = 32)
    private String sourceType;

    private Long fileSizeBytes;

    private Instant fileLastModified;

    private Double durationSec;

    @Column(columnDefinition = "TEXT")
    private String transcript;

    @Column(columnDefinition = "TEXT")
    private String segmentsJson;

    @Column(nullable = false, length = 32)
    private String verdict;

    @Column(nullable = false)
    private boolean fraudDetected;

    @Column(nullable = false)
    private int riskScore;

    @Column(nullable = false)
    private int semanticScore;

    @Column(nullable = false)
    private int matchedListe1Count;

    @Column(nullable = false)
    private int matchedListe2Count;

    @Column(columnDefinition = "TEXT")
    private String matchedKeywordsSummary;

    @Column(columnDefinition = "TEXT")
    private String matchesJson;

    @Column(columnDefinition = "TEXT")
    private String semanticCategoriesJson;

    @Column(columnDefinition = "TEXT")
    private String semanticSignalsJson;

    @Column(columnDefinition = "TEXT")
    private String aiExplanation;

    @Column(nullable = false)
    private boolean potentialFalsePositiveHint;

    @Column(length = 128)
    private String engineUsed;

    @Column(nullable = false, length = 32)
    private String reviewStatus = "PENDING";

    @Column(columnDefinition = "TEXT")
    private String reviewerNote;

    private Instant reviewedAt;

    @Column(nullable = false)
    private Instant analyzedAt = Instant.now();

    public Long getId() { … }

    public void setId(Long id) { … }

    public String getFileName() { … }

    public void setFileName(String fileName) { … }

    public String getDateFolder() { … }

    public void setDateFolder(String dateFolder) { … }

    public String getRemotePath() { … }

    public void setRemotePath(String remotePath) { … }

    public String getLocalCachePath() { … }

    public void setLocalCachePath(String localCachePath) { … }

    public String getSourceType() { … }

    public void setSourceType(String sourceType) { … }

    public Long getFileSizeBytes() { … }

    public void setFileSizeBytes(Long fileSizeBytes) { … }

    public Instant getFileLastModified() { … }

    public void setFileLastModified(Instant fileLastModified) { … }

    public Double getDurationSec() { … }

    public void setDurationSec(Double durationSec) { … }

    public String getTranscript() { … }

    public void setTranscript(String transcript) { … }

    public String getSegmentsJson() { … }

    public void setSegmentsJson(String segmentsJson) { … }

    public String getVerdict() { … }

    public void setVerdict(String verdict) { … }

    public boolean isFraudDetected() { … }

    public void setFraudDetected(boolean fraudDetected) { … }

    public int getRiskScore() { … }

    public void setRiskScore(int riskScore) { … }

    public int getSemanticScore() { … }

    public void setSemanticScore(int semanticScore) { … }

    public int getMatchedListe1Count() { … }

    public void setMatchedListe1Count(int matchedListe1Count) { … }

    public int getMatchedListe2Count() { … }

    public void setMatchedListe2Count(int matchedListe2Count) { … }

    public String getMatchedKeywordsSummary() { … }

    public void setMatchedKeywordsSummary(String matchedKeywordsSummary) { … }

    public String getMatchesJson() { … }

    public void setMatchesJson(String matchesJson) { … }

    public String getSemanticCategoriesJson() { … }

    public void setSemanticCategoriesJson(String semanticCategoriesJson) { … }

    public String getSemanticSignalsJson() { … }

    public void setSemanticSignalsJson(String semanticSignalsJson) { … }

    public String getAiExplanation() { … }

    public void setAiExplanation(String aiExplanation) { … }

    public boolean isPotentialFalsePositiveHint() { … }

    public void setPotentialFalsePositiveHint(boolean potentialFalsePositiveHint) { … }

    public String getEngineUsed() { … }

    public void setEngineUsed(String engineUsed) { … }

    public String getReviewStatus() { … }

    public void setReviewStatus(String reviewStatus) { … }

    public String getReviewerNote() { … }

    public void setReviewerNote(String reviewerNote) { … }

    public Instant getReviewedAt() { … }

    public void setReviewedAt(Instant reviewedAt) { … }

    public Instant getAnalyzedAt() { … }

    public void setAnalyzedAt(Instant analyzedAt) { … }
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

    public AiClientService(KeywordRuleRepository keywordRepo, ObjectMapper objectMapper) { … }

    public JsonNode analyzeAudioFile(Path audioFilePath) throws Exception { … }

    public JsonNode reAnalyzeTranscript(String transcript, String segmentsJson) throws Exception { … }

    public Map<String, Object> fetchAiStatus() { … }
}
```

### backend/src/main/java/com/kyntus/detectaud/service/ScanOrchestratorService.java · signatures only
```java
@Service
public class ScanOrchestratorService {

    private static final Logger log = LoggerFactory.getLogger(ScanOrchestratorService.class);

    private final SmbNasService smbNasService;
    private final AiClientService aiClientService;
    private final AudioRecordingRepository recordingRepo;
    private final ScanJobRepository scanJobRepo;
    private final NasSettingsRepository nasSettingsRepo;
    private final ObjectMapper objectMapper;

    private final AtomicBoolean scanInProgress = new AtomicBoolean(false);

    @Value("${detectaud.audio-cache-dir:./data/audio-cache}")
    private String audioCacheDir;

    @Value("${detectaud.scan.parallelism:3}")
    private int scanParallelism;

    public ScanOrchestratorService(
            SmbNasService smbNasService,
            AiClientService aiClientService,
            AudioRecordingRepository recordingRepo,
            ScanJobRepository scanJobRepo,
            NasSettingsRepository nasSettingsRepo,
            ObjectMapper objectMapper
    ) { … }

    @Scheduled(fixedDelay = 30000, initialDelay = 20000)
    public void checkDailySchedule() { … }

    public ScanJob startScanJob(String triggerType, String targetDateFolder, boolean forceReanalyze) { … }

    private void executeScanPipeline(Long jobId, boolean forceReanalyze) { … }

    private boolean processOne(SmbNasService.ScanSession session, SmbNasService.DiscoveredAudio item) throws Exception { … }

    private static void fillFileInfo(AudioRecording rec, SmbNasService.DiscoveredAudio item, Path cachedAudio) { … }

    public AudioRecording analyzeUploadedAudio(MultipartFile file, String dateFolder) throws Exception { … }

    public int reEvaluateAllExistingTranscripts() throws Exception { … }

    private void populateRecordingFromAiJson(AudioRecording rec, JsonNode ai) throws Exception { … }

    private Set<String> resolveFolderFilter(String target) { … }

    public boolean isScanRunning() { … }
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

### frontend/src/app/layout.tsx
```tsx
import type { Metadata } from "next";
import { Geist, Geist_Mono, Instrument_Serif } from "next/font/google";
import "./globals.css";

const geist = Geist({ variable: "--font-geist", subsets: ["latin"] });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });
const instrument = Instrument_Serif({
  variable: "--font-instrument",
  subsets: ["latin"],
  weight: "400",
  style: ["normal", "italic"],
});

export const metadata: Metadata = {
  title: "Detectaud — Audit anti-fraude des appels",
  description:
    "Audit quotidien des enregistrements du NAS Kyntus : transcription locale et détection de fraude par mots-clés et analyse contextuelle.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="fr" className={`${geist.variable} ${geistMono.variable} ${instrument.variable}`}>
      <body>{children}</body>
    </html>
  );
}
```

### frontend/src/app/page.tsx
```tsx
import DetectaudApp from "@/components/app/DetectaudApp";

export default function Page() {
  return <DetectaudApp />;
}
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
- omitted (budget): 82 files — see `[omitted]` in Structure
