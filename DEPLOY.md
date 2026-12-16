# Déploiement serveur (Docker)

Cible : serveur Linux interne, ex. `10.10.10.25`. Tout tourne dans Docker : Postgres, service IA (Whisper), backend Spring Boot, frontend Next.js.

| Service | Conteneur | Port sur le serveur | Accès |
|---|---|---|---|
| Frontend | `detectaud-frontend` | `3344` | réseau : **http://10.10.10.25:3344** |
| Backend | `detectaud-backend` | `127.0.0.1:2344` | serveur uniquement (debug) |
| Service IA | `detectaud-ai` | `127.0.0.1:8010` | serveur uniquement (debug) |
| Postgres | `detectaud-db` | `127.0.0.1:5436` | serveur uniquement (tunnel SSH) |

Le frontend joint le backend en interne (`http://backend:2344`) : aucune IP n'est compilée dans le frontend.

## Prérequis sur le serveur
- Docker + Docker Compose v2.
- Accès réseau sortant à : Docker Hub, npm, Maven Central (mirror Google), PyPI, `huggingface.co` (téléchargement du modèle Whisper au premier lancement).
- Accès au NAS : `nas.kyntus.fr` port `445`. Vérifier : `nc -vz nas.kyntus.fr 445`. Si le nom ne se résout pas, utiliser `extra_hosts` dans `docker-compose.yml`.

## Installation
```bash
git clone https://github.com/kpi-developpement/Detectaud.git
cd Detectaud
cp .env.example .env
nano .env        # NAS_PASSWORD (sans guillemets)
docker compose up -d --build
docker compose logs -f backend ai-service
```

## Mise à jour
```bash
git pull
docker compose up -d --build
```

## Données
- Base : volume `detectaud_pgdata`. Modèles Whisper : volume `detectaud_models`.
- Cache audio et copie locale du NAS : dossier `./data`.
- Sauvegarde : `docker exec detectaud-db pg_dump -U detectaud detectaud > backup.sql`

## Réglages du moteur (`.env`, tous optionnels)

| Variable | Défaut | Rôle |
|---|---|---|
| `WHISPER_HOTWORDS` | liste télécom (Kyntus, Freebox, PTO, intervention sur site…) | Vocabulaire métier favorisé par Whisper |
| `AUDIO_PREPROCESS` | `true` | Filtre bande téléphonique + normalisation avant transcription |
| `MIN_SPEECH_SEC` | `1.2` | En dessous : « Sans parole », sans lancer Whisper |
| `LOW_CONFIDENCE` | `0.55` | Mot détecté sous ce seuil = « incertain », poids réduit |
| `RISK_ALERT_THRESHOLD` / `RISK_REVIEW_THRESHOLD` | `70` / `40` | Alerte / « À vérifier » |
| `SCAN_MIN_AUDIO_BYTES` | `3000` | Fichiers plus petits : « Sans parole » sans téléchargement |
| `AI_READ_TIMEOUT_SEC` | `900` | Un audio bloqué ne bloque jamais un worker |
| `AUDIO_CACHE_CLEAN_DAYS` | `7` | Copies locales des appels sans anomalie purgées après N jours (re-téléchargées du NAS à l'écoute) |
| `AUDIO_CACHE_ALERT_DAYS` | `0` | Alertes / appels qualifiés : 0 = gardés |
| `AUDIO_CACHE_MAX_GB` | `0` | Plafond du cache (0 = sans plafond) |
| `WHISPER_TEMPERATURES` | `0,0.2,0.4` | Replis si transcription douteuse ; `0` = le plus rapide |
| `WHISPER_REFINE_MODEL` | vide | Cascade : modèle précis (ex. `small`, `large-v3-turbo`) relancé **seulement** sur les appels signalés |
| `WHISPER_REFINE_BEAM` / `WHISPER_REFINE_WORKERS` | `5` / `1` | Précision et parallélisme de la 2e passe |
| `REFINE_BELOW_CONFIDENCE` | `0` | 2e passe aussi si la confiance moyenne est sous ce seuil |
| `AI_SERVICE_URLS` | vide | Serveurs IA en plus (virgules) : répartition au moins chargé + bascule si l'un tombe |
| `SCAN_OUTAGE_MAX_MIN` | `30` | Service IA / NAS en panne : pause et nouvel essai, arrêt après N min (rien n'est compté en erreur) |
| `TRANSCRIPT_FIXES` | vide | Mots métier mal entendus à corriger, en plus de la liste intégrée : `entendu=>correct; autre=>correct` |
| `STORAGE_KEEP_WORDS_FOR_CLEAN` | `false` | Détail mot par mot gardé seulement pour les appels à risque |

### Débit : préréglage CPU recommandé

```
WHISPER_MODEL_SIZE=base
WHISPER_BEAM_SIZE=1
WHISPER_TEMPERATURES=0
WHISPER_REFINE_MODEL=small
WHISPER_NUM_WORKERS=<nproc / 2>
SCAN_PARALLELISM=<total des workers IA, tous serveurs confondus>
```

Ajouter un serveur IA : sur une autre machine, mettre `AI_SERVICE_BIND=0.0.0.0` dans son `.env` puis `docker compose up -d --build ai-service`
(port 8010 ouvert au serveur principal), puis `AI_SERVICE_URLS=http://<ip>:8010` ici.

Après une mise à jour du moteur, lancez **Mots-clés → Ré-évaluer l'historique** : les anciens appels
sont re-scorés en arrière-plan (sans re-transcription). « Ré-analyser » sur un appel re-transcrit l'audio
et ajoute la confiance mot par mot.

## Connexion (deux comptes)

L'application demande un identifiant sur `/login`. Deux comptes, définis dans `.env` :

| Compte | Variables | Droits |
|---|---|---|
| Admin | `AUTH_ADMIN_USER`, `AUTH_ADMIN_PASSWORD` | Tout, y compris ajouter, mettre en pause et supprimer les mots-clés, et ré-évaluer l'historique |
| Utilisateur | `AUTH_USER_USER`, `AUTH_USER_PASSWORD` | Tout le reste ; la liste des mots-clés lui est cachée (il voit seulement les mots détectés dans les appels) |

`AUTH_SECRET` signe les sessions (le changer déconnecte tout le monde). `AUTH_SESSION_HOURS` règle la durée d'une session (12 h par défaut). Pas de caractère `$` dans les mots de passe. Après modification : `docker compose up -d frontend`.

## Carte graphique NVIDIA (débit x5 à x10, transcription large-v3-turbo)

Sur CPU, chaque appel coûte des secondes de calcul : 10 000+ appels/jour plus l'historique
demandent un GPU. Avec une carte NVIDIA (pilote + `nvidia-container-toolkit` installés) :

```bash
docker compose -f docker-compose.yml -f docker-compose.gpu.yml up -d --build
```

Le service IA passe alors sur `large-v3-turbo` (le modèle précis) pour tous les appels, sans
seconde passe. Réglages : `WHISPER_MODEL_SIZE_GPU`, `WHISPER_NUM_WORKERS_GPU` (4),
`WHISPER_BEAM_SIZE_GPU` (5), `WHISPER_COMPUTE_TYPE_GPU` (`int8_float16`). Mettre
`SCAN_PARALLELISM` à environ 2 × `WHISPER_NUM_WORKERS_GPU`.
Non testé sur la machine de production : après le premier appel analysé, `curl -s http://127.0.0.1:8010/models/status` doit indiquer `"device": "cuda"`.
