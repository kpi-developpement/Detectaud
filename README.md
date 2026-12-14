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
