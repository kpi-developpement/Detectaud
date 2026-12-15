"""Cascade: the accurate model only re-listens to calls the fast pass flagged."""
from fastapi.testclient import TestClient

from app import main
from app.schemas import TranscriptSegment
from app.transcriber import TranscriptionResult


class FakeModel:
    def __init__(self, text, size):
        self.text = text
        self.model_size = size
        self.calls = 0

    def transcribe_prepared(self, prep):
        self.calls += 1
        seg = TranscriptSegment(start_sec=0, end_sec=5, text=self.text)
        return TranscriptionResult(self.text, 5.0, "fr", [seg], speech_sec=5.0, confidence=0.9)

    def status(self):
        return {}


def _run(monkeypatch, fast_text, refine_text):
    fast, refine = FakeModel(fast_text, "base"), FakeModel(refine_text, "small")
    monkeypatch.setattr(main, "prepare_audio", lambda content: object())
    monkeypatch.setattr(main, "transcriber", fast)
    monkeypatch.setattr(main, "refiner", refine)
    r = TestClient(main.app).post("/analyze-audio", files={"file": ("a.mp3", b"x" * 100, "audio/mpeg")})
    assert r.status_code == 200
    return r.json(), refine.calls


def test_clean_call_is_not_refined(monkeypatch):
    body, calls = _run(monkeypatch, "le technicien passe demain pour la fibre", "unused")
    assert body["verdict"] == "CLEAN" and calls == 0


def test_flagged_call_is_refined_and_rescored(monkeypatch):
    # fast pass hears "cash", the accurate model hears the real (harmless) words
    body, calls = _run(monkeypatch, "tu me donnes du cash et je valide", "tu me donnes le code et je valide")
    assert calls == 1
    assert body["verdict"] == "CLEAN"
    assert "2e passe" in body["engine_used"]


def test_refine_confirms_fraud(monkeypatch):
    body, calls = _run(monkeypatch, "tu me donnes du cash", "tu me donnes cinquante euros en cash et je valide ton dossier")
    assert calls == 1 and body["verdict"] == "FRAUD_ALERT"
