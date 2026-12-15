import numpy as np

from app.audio_prep import prepare_telephone_audio
from app.transcriber import HALLUCINATION_RE, clean_segments


def test_bandpass_removes_hum_and_normalizes():
    sr = 16000
    t = np.arange(sr * 2) / sr
    voice = 0.01 * np.sin(2 * np.pi * 440 * t)
    hum = 0.2 * np.sin(2 * np.pi * 50 * t)
    out = prepare_telephone_audio((voice + hum).astype(np.float32))
    spec = np.abs(np.fft.rfft(out))
    freqs = np.fft.rfftfreq(out.size, 1 / sr)
    assert spec[np.argmin(abs(freqs - 50))] < 0.01 * spec[np.argmin(abs(freqs - 440))]
    assert np.max(np.abs(out)) <= 0.98


def test_hallucinations_are_dropped():
    class S:
        def __init__(self, text):
            self.text, self.start, self.end = text, 0, 1
            self.no_speech_prob, self.avg_logprob, self.compression_ratio, self.words = 0.1, -0.3, 1.2, None

    out = clean_segments([S("Sous-titres réalisés par la communauté d'Amara.org"), S("Merci."), S("Bonjour monsieur")])
    assert [s.text for s in out] == ["Bonjour monsieur"]
    assert HALLUCINATION_RE.search("Merci d'avoir regardé cette vidéo")
