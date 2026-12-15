import logging
import os
import re
import shutil
import subprocess
import sys
import threading
import types
from typing import Any, List, Tuple

from .audio_prep import prepare_telephone_audio, rms
from .config import settings
from .schemas import TranscriptSegment, TranscriptWord

logger = logging.getLogger("detectaud.transcriber")

TARGET_SAMPLE_RATE = 16000


class TranscriptionResult:
    __slots__ = ("transcript", "duration_sec", "language", "segments", "speech_sec", "confidence")

    def __init__(self, transcript, duration_sec, language, segments, speech_sec=None, confidence=None):
        self.transcript = transcript
        self.duration_sec = duration_sec
        self.language = language
        self.segments = segments
        self.speech_sec = speech_sec
        self.confidence = confidence


# Phrases Whisper invents on noise / silence (learnt from subtitled videos)
HALLUCINATION_RE = re.compile(
    r"(sous[- ]titr|amara\.org|merci d'avoir regard|abonnez[- ]vous|n'oubliez pas de vous abonner|"
    r"radio[- ]canada|www\.|\.com\b|cliquez sur la cloche|à la prochaine vidéo|"
    r"^\W*(merci|musique|applaudissements|rires)\W*$)",
    re.IGNORECASE,
)
_REPEAT_RE = re.compile(r"\b(\w+)(?:[\s,]+\1\b){3,}", re.IGNORECASE)


def clean_segments(raw_segments) -> List[TranscriptSegment]:
    """Drop hallucinated / noise segments and collapse word loops."""
    out: List[TranscriptSegment] = []
    for seg in raw_segments:
        text = (seg.text or "").strip()
        if not text:
            continue
        no_speech = float(getattr(seg, "no_speech_prob", 0.0) or 0.0)
        logprob = float(getattr(seg, "avg_logprob", 0.0) or 0.0)
        compression = float(getattr(seg, "compression_ratio", 1.0) or 1.0)
        if HALLUCINATION_RE.search(text):
            continue
        if no_speech > 0.6 and logprob < -0.9:
            continue
        if compression > 2.6:
            continue
        words = None
        if getattr(seg, "words", None):
            words = [
                TranscriptWord(w=w.word.strip(), s=round(float(w.start), 2), e=round(float(w.end), 2), p=round(float(w.probability), 3))
                for w in seg.words
                if (w.word or "").strip()
            ]
            if words and len(words) <= 3 and max(w.p for w in words) < 0.3:
                continue  # a couple of very unsure words on noise
        text = _REPEAT_RE.sub(lambda m: m.group(1) + " " + m.group(1), text)
        out.append(
            TranscriptSegment(
                start_sec=round(float(seg.start), 2),
                end_sec=round(float(seg.end), 2),
                text=text,
                words=words or None,
            )
        )
    return out


_AV_ERROR: str | None = None


def _av_usable():
    """Return the PyAV module, or None when its native DLLs cannot be loaded.

    On some Windows installs (Python 3.14 + PyAV delvewheel) `import av` fails with
    `WinError 206` while registering `av.libs`. We then fall back to an ffmpeg binary.
    """
    global _AV_ERROR
    mod = sys.modules.get("av")
    if mod is not None and getattr(mod, "__detectaud_stub__", False):
        return None
    try:
        import av  # noqa: WPS433

        return av
    except Exception as exc:  # FileNotFoundError WinError 206, ImportError DLL load failed...
        _AV_ERROR = f"{type(exc).__name__}: {exc}"
        return None


def _ffmpeg_exe() -> str | None:
    try:
        import imageio_ffmpeg  # ships a static ffmpeg binary for Windows/Linux/macOS

        return imageio_ffmpeg.get_ffmpeg_exe()
    except Exception:
        return shutil.which("ffmpeg")


def _decode_with_ffmpeg(source, sampling_rate: int):
    import numpy as np

    exe = _ffmpeg_exe()
    if not exe:
        raise RuntimeError(
            "PyAV inutilisable (" + str(_AV_ERROR) + ") et aucun ffmpeg trouvé : "
            "installez-le avec `pip install imageio-ffmpeg`"
        )
    from_bytes = isinstance(source, (bytes, bytearray, memoryview))
    proc = subprocess.run(
        [exe, "-hide_banner", "-loglevel", "error", "-i", "pipe:0" if from_bytes else source,
         "-f", "s16le", "-ac", "1", "-ar", str(sampling_rate), "-"],
        input=bytes(source) if from_bytes else b"",
        capture_output=True,
        timeout=600,
        creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
    )
    if proc.returncode != 0:
        raise RuntimeError("ffmpeg: " + proc.stderr.decode("utf-8", "replace").strip()[-400:])
    return np.frombuffer(proc.stdout, dtype=np.int16).astype(np.float32) / 32768.0


def decode_audio_to_float32(file_path, sampling_rate: int = TARGET_SAMPLE_RATE):
    """
    Decode any audio (file path or in-memory bytes: wav/mp3/m4a/ogg/...) into a mono float32
    numpy array at 16 kHz.

    We decode ourselves instead of relying on faster_whisper.decode_audio, because recent
    faster-whisper releases call `av.open(..., metadata_errors=...)`, an argument removed in
    PyAV >= 14. Modern PyAV is the only version that ships prebuilt wheels for Python 3.13/3.14
    on Windows (no C compiler / Cython build needed), so this keeps installs binary-only.
    """
    import numpy as np

    av = _av_usable()
    if av is None:
        return _decode_with_ffmpeg(file_path, sampling_rate)

    resampler = av.audio.resampler.AudioResampler(
        format="s16", layout="mono", rate=sampling_rate
    )
    import io

    chunks = []
    src = io.BytesIO(bytes(file_path)) if isinstance(file_path, (bytes, bytearray, memoryview)) else file_path
    with av.open(src, mode="r") as container:
        if not container.streams.audio:
            return np.zeros(0, dtype=np.float32)
        stream = container.streams.audio[0]
        for frame in container.decode(stream):
            frame.pts = None
            for out in resampler.resample(frame):
                chunks.append(out.to_ndarray())
        for out in resampler.resample(None):
            chunks.append(out.to_ndarray())

    if not chunks:
        return np.zeros(0, dtype=np.float32)
    pcm = np.concatenate(chunks, axis=1).reshape(-1)
    return pcm.astype(np.float32) / 32768.0


class PreparedAudio:
    """Decoded, filtered and VAD-cut audio, reusable by several Whisper passes."""

    __slots__ = ("audio", "duration", "speech_chunks", "voiced", "speech_sec", "vad_opts")

    def __init__(self, audio, duration, speech_chunks, voiced, speech_sec, vad_opts):
        self.audio = audio
        self.duration = duration
        self.speech_chunks = speech_chunks
        self.voiced = voiced
        self.speech_sec = speech_sec
        self.vad_opts = vad_opts


def _parse_temperatures(raw: str) -> tuple:
    try:
        temps = tuple(float(x) for x in raw.replace(";", ",").split(",") if x.strip())
    except ValueError:
        temps = ()
    return temps or (0.0,)


_FW_IMPORT_READY = False


def _make_faster_whisper_importable() -> None:
    """faster_whisper.audio does `import av` at module level, but we never use its decoder
    (we pass numpy arrays). When PyAV is broken (e.g. Windows), a stub lets the import succeed."""
    global _FW_IMPORT_READY
    if _FW_IMPORT_READY:
        return
    if _av_usable() is None and not getattr(sys.modules.get("av"), "__detectaud_stub__", False):
        logger.warning("PyAV inutilisable (%s) : décodage via ffmpeg.", _AV_ERROR)
        for name in [m for m in sys.modules if m == "av" or m.startswith("av.") or m.startswith("faster_whisper")]:
            sys.modules.pop(name, None)
        stub = types.ModuleType("av")
        stub.__detectaud_stub__ = True
        sys.modules["av"] = stub
    _FW_IMPORT_READY = True


def prepare_audio(source):
    """Decode -> early rejection -> telephone filter -> VAD. Returns PreparedAudio, or a
    TranscriptionResult with no text when there is nothing to transcribe."""
    import numpy as np

    try:
        audio = decode_audio_to_float32(source)
    except Exception as exc:
        raise RuntimeError(f"décodage audio impossible ({type(exc).__name__}: {exc})") from exc
    duration = round(len(audio) / TARGET_SAMPLE_RATE, 2)
    lang = settings.DEFAULT_LANGUAGE
    if len(audio) == 0 or duration < settings.MIN_AUDIO_SEC or rms(audio) < settings.SILENCE_RMS:
        return TranscriptionResult("", duration, lang, [], speech_sec=0.0)
    max_len = int(settings.MAX_AUDIO_SEC * TARGET_SAMPLE_RATE)
    if len(audio) > max_len:
        logger.warning("Audio de %.0f s tronqué à %.0f s", duration, settings.MAX_AUDIO_SEC)
        audio = audio[:max_len]

    if settings.AUDIO_PREPROCESS:
        audio = prepare_telephone_audio(audio)

    # Voice activity detection once: decides NO_SPEECH early and feeds Whisper only the voiced parts
    _make_faster_whisper_importable()
    from faster_whisper.vad import VadOptions, collect_chunks, get_speech_timestamps

    vad_opts = VadOptions(threshold=settings.VAD_THRESHOLD, min_silence_duration_ms=500, speech_pad_ms=300)
    speech_chunks = get_speech_timestamps(audio, vad_opts)
    speech_sec = round(sum(c["end"] - c["start"] for c in speech_chunks) / TARGET_SAMPLE_RATE, 2)
    if speech_sec < settings.MIN_SPEECH_SEC:
        return TranscriptionResult("", duration, lang, [], speech_sec=speech_sec)
    voiced = np.concatenate(collect_chunks(audio, speech_chunks)[0], axis=0)
    return PreparedAudio(audio, duration, speech_chunks, voiced, speech_sec, vad_opts)


class LocalWhisperTranscriber:
    """
    100% On-Premise Speech-to-Text engine powered by faster-whisper.
    No external cloud API is used; audio never leaves the Kyntus infrastructure.
    """

    def __init__(self, model_size: str | None = None, beam_size: int | None = None,
                 temperatures: tuple | None = None, workers: int | None = None) -> None:
        self._model: Any = None
        self.beam_size = beam_size or settings.WHISPER_BEAM_SIZE
        self.temperatures = temperatures or _parse_temperatures(settings.WHISPER_TEMPERATURES)
        self.workers = workers or settings.WHISPER_NUM_WORKERS
        self._batched: Any = None
        self._lock = threading.Lock()
        self.active_device: str = "cpu"
        self.model_size: str = model_size or settings.WHISPER_MODEL_SIZE
        self.last_error: str | None = None

    def _ensure_loaded(self):
        if self._model is not None:
            return self._model

        with self._lock:
            if self._model is not None:
                return self._model

            _make_faster_whisper_importable()
            try:
                from faster_whisper import WhisperModel
            except Exception as exc:  # e.g. native DLL blocked by Windows Device Guard
                self.last_error = f"faster-whisper indisponible: {exc}"
                raise RuntimeError(self.last_error) from exc

            os.makedirs(settings.WHISPER_DOWNLOAD_ROOT, exist_ok=True)
            device = settings.WHISPER_DEVICE
            compute_type = settings.WHISPER_COMPUTE_TYPE

            if device == "auto":
                try:
                    import ctranslate2

                    cuda_count = ctranslate2.get_cuda_device_count()
                    device = "cuda" if cuda_count > 0 else "cpu"
                    if device == "cuda" and compute_type == "int8":
                        compute_type = "float16"
                except Exception:
                    device = "cpu"

            logger.info(
                "Loading local faster-whisper model '%s' on device=%s compute_type=%s",
                self.model_size,
                device,
                compute_type,
            )
            workers = self.workers
            cpu_threads = settings.WHISPER_CPU_THREADS or max(1, (os.cpu_count() or 4) // workers)
            try:
                self._model = WhisperModel(
                    self.model_size,
                    device=device,
                    compute_type=compute_type,
                    download_root=settings.WHISPER_DOWNLOAD_ROOT,
                    num_workers=workers,
                    cpu_threads=cpu_threads,
                )
                self.active_device = device
            except Exception as exc:
                logger.warning("Fallback to CPU int8 after model load error (%s)", exc)
                self._model = WhisperModel(
                    self.model_size,
                    device="cpu",
                    compute_type="int8",
                    download_root=settings.WHISPER_DOWNLOAD_ROOT,
                    num_workers=workers,
                    cpu_threads=cpu_threads,
                )
                self.active_device = "cpu"

            if self.active_device == "cuda" and settings.WHISPER_BATCH_SIZE > 0:
                try:
                    from faster_whisper import BatchedInferencePipeline

                    self._batched = BatchedInferencePipeline(model=self._model)
                except Exception as exc:  # older faster-whisper
                    logger.info("Batched inference unavailable (%s)", exc)
            logger.info(
                "Whisper ready: workers=%d cpu_threads=%d beam=%d batched=%s",
                workers, cpu_threads, self.beam_size, self._batched is not None,
            )

            self.last_error = None
            return self._model

    def transcribe_file(self, source) -> "TranscriptionResult":
        """Transcribe a file path or raw bytes. Cheap checks run first so silent / ringing-only
        calls never reach Whisper."""
        prepared = prepare_audio(source)
        if isinstance(prepared, TranscriptionResult):
            return prepared
        return self.transcribe_prepared(prepared)

    def transcribe_prepared(self, prep: "PreparedAudio") -> "TranscriptionResult":
        """Whisper on audio already decoded / filtered / VAD-cut (shared by the fast and refine passes)."""
        import numpy as np

        audio, duration, speech_chunks, voiced, speech_sec, vad_opts = (
            prep.audio, prep.duration, prep.speech_chunks, prep.voiced, prep.speech_sec, prep.vad_opts)
        model = self._ensure_loaded()

        common = dict(
            language=settings.DEFAULT_LANGUAGE,
            beam_size=self.beam_size,
            vad_filter=False,
            condition_on_previous_text=False,
            word_timestamps=settings.WHISPER_WORD_TIMESTAMPS,
            # Anti-hallucination: retry/skip windows that look like noise or loops
            temperature=self.temperatures,
            compression_ratio_threshold=2.4,
            log_prob_threshold=-1.0,
            no_speech_threshold=0.6,
            repetition_penalty=1.05,
            no_repeat_ngram_size=3,
        )
        if settings.WHISPER_HOTWORDS.strip():
            # Applied on every 30 s window (Kyntus -> not "Quintos", Freebox -> not "Facebook")
            common["hotwords"] = settings.WHISPER_HOTWORDS.strip()
        if settings.WHISPER_INITIAL_PROMPT.strip():
            common["initial_prompt"] = settings.WHISPER_INITIAL_PROMPT.strip()
        from faster_whisper.transcribe import restore_speech_timestamps

        def run_plain():
            gen, inf = model.transcribe(voiced, **common)
            # Back to the original timeline (we transcribed the voiced parts only)
            return list(restore_speech_timestamps(list(gen), speech_chunks, TARGET_SAMPLE_RATE)), inf

        try:
            if self._batched is not None:
                # The batched (GPU) pipeline does its own VAD chunking on the full audio
                batched_args = dict(common, vad_filter=True, vad_parameters=vad_opts)
                gen, info = self._batched.transcribe(audio, batch_size=settings.WHISPER_BATCH_SIZE, **batched_args)
                raw_segments = list(gen)
            else:
                raw_segments, info = run_plain()
        except Exception as exc:
            self.last_error = f"{type(exc).__name__}: {exc}"
            logger.exception("Whisper transcription error")
            if self._batched is None:
                raise
            logger.warning("Batched inference failed, retrying without batching")
            raw_segments, info = run_plain()

        segments_out = clean_segments(raw_segments)
        transcript = " ".join(s.text for s in segments_out).strip()
        probs = [w.p for s in segments_out for w in (s.words or [])]
        confidence = round(float(np.mean(probs)), 3) if probs else None
        detected_lang = getattr(info, "language", settings.DEFAULT_LANGUAGE) or "fr"
        return TranscriptionResult(transcript, duration, detected_lang, segments_out, speech_sec, confidence)

    def status(self) -> dict:
        return {
            "loaded": self._model is not None,
            "model_size": self.model_size,
            "device": self.active_device if self._model else settings.WHISPER_DEVICE,
            "compute_type": settings.WHISPER_COMPUTE_TYPE,
            "num_workers": self.workers,
            "beam_size": self.beam_size,
            "word_timestamps": settings.WHISPER_WORD_TIMESTAMPS,
            "preprocess": settings.AUDIO_PREPROCESS,
            "batched": self._batched is not None,
            "mode": "100% Local On-Premise (faster-whisper)",
            "last_error": self.last_error,
            "audio_decoder": "ffmpeg" if _av_usable() is None else "pyav",
        }


transcriber = LocalWhisperTranscriber()

# Accurate model for the second pass (cascade); None when WHISPER_REFINE_MODEL is empty
refiner = (
    LocalWhisperTranscriber(
        model_size=settings.WHISPER_REFINE_MODEL,
        beam_size=settings.WHISPER_REFINE_BEAM,
        temperatures=(0.0, 0.2, 0.4, 0.6),
        workers=settings.WHISPER_REFINE_WORKERS,
    )
    if settings.WHISPER_REFINE_MODEL
    else None
)
