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
nano .env        # POSTGRES_PASSWORD, NAS_PASSWORD (sans guillemets)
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
