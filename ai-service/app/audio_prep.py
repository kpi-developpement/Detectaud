"""Light audio preparation for compressed 8 kHz telephone recordings.

Everything is vectorised numpy (FFT band-pass), so a 7-minute call costs a few
hundred milliseconds — negligible next to Whisper.
"""
import numpy as np

SR = 16000

# Telephone voice band. Below ~90 Hz there is only hum / handling noise; above ~3.8 kHz
# an 8 kHz codec carries nothing but resampling artefacts.
LOW_STOP_HZ = 65.0  # hum (50/60 Hz) fully removed
LOW_HZ = 120.0
HIGH_HZ = 3800.0
TARGET_RMS = 0.08  # ~ -22 dBFS
MAX_GAIN = 20.0


def telephone_bandpass(audio: np.ndarray, sr: int = SR) -> np.ndarray:
    if audio.size < 2048:
        return audio
    spec = np.fft.rfft(audio)
    freqs = np.fft.rfftfreq(audio.size, d=1.0 / sr)
    # Soft (raised cosine) edges avoid ringing
    gain = np.ones_like(freqs)
    lo = freqs < LOW_HZ
    ramp = np.clip((freqs[lo] - LOW_STOP_HZ) / (LOW_HZ - LOW_STOP_HZ), 0, 1)
    gain[lo] = 0.5 - 0.5 * np.cos(np.pi * ramp)
    hi_start = HIGH_HZ * 0.92
    hi = freqs > hi_start
    gain[hi] = 0.5 + 0.5 * np.cos(np.pi * np.clip((freqs[hi] - hi_start) / (HIGH_HZ - hi_start), 0, 1))
    gain[freqs > HIGH_HZ] = 0.0
    out = np.fft.irfft(spec * gain, n=audio.size)
    return out.astype(np.float32, copy=False)


def normalize_loudness(audio: np.ndarray) -> np.ndarray:
    if audio.size == 0:
        return audio
    # Loudness of the voiced part only: frames above the 30th percentile of energy
    frame = 400
    n = audio.size // frame
    if n >= 4:
        frames = audio[: n * frame].reshape(n, frame)
        energy = np.sqrt(np.mean(frames * frames, axis=1))
        voiced = energy[energy >= np.percentile(energy, 30)]
        rms = float(np.mean(voiced)) if voiced.size else float(np.sqrt(np.mean(audio * audio)))
    else:
        rms = float(np.sqrt(np.mean(audio * audio)))
    peak = float(np.max(np.abs(audio)))
    if rms <= 1e-6 or peak <= 1e-6:
        return audio
    gain = min(TARGET_RMS / rms, 0.97 / peak, MAX_GAIN)
    return (audio * gain).astype(np.float32, copy=False)


def prepare_telephone_audio(audio: np.ndarray, sr: int = SR) -> np.ndarray:
    audio = audio - np.float32(np.mean(audio)) if audio.size else audio  # DC offset
    return normalize_loudness(telephone_bandpass(audio, sr))


def rms(audio: np.ndarray) -> float:
    return float(np.sqrt(np.mean(np.square(audio)))) if audio.size else 0.0
