import io
import wave

import numpy as np

from app.transcriber import transcriber


def wav_bytes(samples, sr=8000):
    buf = io.BytesIO()
    with wave.open(buf, "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(sr)
        w.writeframes((np.clip(samples, -1, 1) * 32767).astype(np.int16).tobytes())
    return buf.getvalue()


def test_ringback_tone_is_no_speech_without_whisper():
    sr = 8000
    t = np.arange(sr * 12) / sr
    ring = 0.3 * np.sin(2 * np.pi * 440 * t) * ((t % 5) < 1.5)  # French ringback: 1.5 s on / 3.5 s off
    res = transcriber.transcribe_file(wav_bytes(ring))
    assert res.transcript == "" and res.speech_sec < 1.2
    assert transcriber._model is None  # Whisper never loaded


def test_silence_and_too_short():
    assert transcriber.transcribe_file(wav_bytes(np.zeros(8000 * 5))).transcript == ""
    assert transcriber.transcribe_file(wav_bytes(0.2 * np.random.randn(4000))).duration_sec < 1
