@echo off
REM ==========================================================================
REM  Detectaud - Lancement du service IA FastAPI sur Windows (sans .venv)
REM  Compatible Device Guard : utilise uniquement python.exe (pas de pip.exe /
REM  uvicorn.exe generes) et installe UNIQUEMENT des wheels precompiles.
REM ==========================================================================
cd /d "%~dp0"

echo [1/2] Installation des dependances (wheels binaires uniquement)...
python -m pip install --user --only-binary=:all: -r requirements.txt
if errorlevel 1 (
  echo.
  echo ERREUR pendant l'installation. Voir le message ci-dessus.
  pause
  exit /b 1
)

echo [2/2] Demarrage FastAPI sur http://localhost:8000 ...
python -m uvicorn app.main:app --host 0.0.0.0 --port 8000
pause
