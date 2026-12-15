import logging
import os
import shutil
import subprocess
import sys
import threading
import types
from typing import Any, List, Tuple

from .config import settings
from .schemas import TranscriptSegment

logger = logging.getLogger("detectaud.transcriber")

TARGET_SAMPLE_RATE = 16000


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


def _decode_with_ffmpeg(file_path: str, sampling_rate: int):
    import numpy as np

    exe = _ffmpeg_exe()
    if not exe:
        raise RuntimeError(
            "PyAV inutilisable (" + str(_AV_ERROR) + ") et aucun ffmpeg trouvé : "
            "installez-le avec `pip install imageio-ffmpeg`"
        )
    proc = subprocess.run(
        [exe, "-nostdin", "-hide_banner", "-loglevel", "error", "-i", file_path,
         "-f", "s16le", "-ac", "1", "-ar", str(sampling_rate), "-"],
        capture_output=True,
        timeout=600,
        creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
    )
    if proc.returncode != 0:
        raise RuntimeError("ffmpeg: " + proc.stderr.decode("utf-8", "replace").strip()[-400:])
    return np.frombuffer(proc.stdout, dtype=np.int16).astype(np.float32) / 32768.0


def decode_audio_to_float32(file_path: str, sampling_rate: int = TARGET_SAMPLE_RATE):
    """
    Decode any audio file (wav/mp3/m4a/ogg/...) into a mono float32 numpy array at 16 kHz.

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
    chunks = []
    with av.open(file_path, mode="r") as container:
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


class LocalWhisperTranscriber:
    """
    100% On-Premise Speech-to-Text engine powered by faster-whisper.
    No external cloud API is used; audio never leaves the Kyntus infrastructure.
    """

    def __init__(self) -> None:
        self._model: Any = None
        self._batched: Any = None
        self._lock = threading.Lock()
        self.active_device: str = "cpu"
        self.model_size: str = settings.WHISPER_MODEL_SIZE
        self.last_error: str | None = None

    def _ensure_loaded(self):
        if self._model is not None:
            return self._model

        with self._lock:
            if self._model is not None:
                return self._model

            if _av_usable() is None:
                # faster_whisper.audio does `import av` at module level, but we never use
                # its decoder (we pass numpy arrays). A stub lets the import succeed.
                logger.warning("PyAV inutilisable (%s) : décodage via ffmpeg.", _AV_ERROR)
                for name in [m for m in sys.modules if m == "av" or m.startswith("av.") or m.startswith("faster_whisper")]:
                    sys.modules.pop(name, None)
                stub = types.ModuleType("av")
                stub.__detectaud_stub__ = True
                sys.modules["av"] = stub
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
            workers = settings.WHISPER_NUM_WORKERS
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
                workers, cpu_threads, settings.WHISPER_BEAM_SIZE, self._batched is not None,
            )

            self.last_error = None
            return self._model

    def transcribe_file(self, file_path: str) -> Tuple[str, float, str, List[TranscriptSegment]]:
        model = self._ensure_loaded()
        try:
            audio = decode_audio_to_float32(file_path)
        except Exception as exc:
            raise RuntimeError(f"décodage audio impossible ({type(exc).__name__}: {exc})") from exc
        duration = round(len(audio) / TARGET_SAMPLE_RATE, 2)
        if len(audio) == 0:
            return "", 0.0, settings.DEFAULT_LANGUAGE, []
        # Fast path: too short or almost silent -> no Whisper pass at all (ringing-only files are common)
        if duration < settings.MIN_AUDIO_SEC:
            return "", duration, settings.DEFAULT_LANGUAGE, []
        import numpy as np

        if float(np.sqrt(np.mean(np.square(audio)))) < settings.SILENCE_RMS:
            return "", duration, settings.DEFAULT_LANGUAGE, []

        common = dict(
            language=settings.DEFAULT_LANGUAGE,
            beam_size=settings.WHISPER_BEAM_SIZE,
            vad_filter=True,
            vad_parameters={"min_silence_duration_ms": 350},
            condition_on_previous_text=False,
        )
        if settings.WHISPER_HOTWORDS.strip():
            # Biases Whisper towards company/product names it would otherwise misspell (Kyntus -> "Quintos")
            common["hotwords"] = settings.WHISPER_HOTWORDS.strip()
        try:
            if self._batched is not None:
                segments_gen, info = self._batched.transcribe(audio, batch_size=settings.WHISPER_BATCH_SIZE, **common)
            else:
                segments_gen, info = model.transcribe(audio, **common)
            raw_segments = list(segments_gen)  # the generator does the actual decoding work
        except Exception as exc:
            self.last_error = f"{type(exc).__name__}: {exc}"
            logger.exception("Whisper transcription error")
            if self._batched is None:
                raise
            logger.warning("Batched inference failed, retrying without batching")
            segments_gen, info = model.transcribe(audio, **common)
            raw_segments = list(segments_gen)

        segments_out: List[TranscriptSegment] = []
        full_parts: List[str] = []

        for seg in raw_segments:
            cleaned = (seg.text or "").strip()
            if not cleaned:
                continue
            segments_out.append(
                TranscriptSegment(
                    start_sec=round(float(seg.start), 2),
                    end_sec=round(float(seg.end), 2),
                    text=cleaned,
                )
            )
            full_parts.append(cleaned)

        transcript = " ".join(full_parts).strip()
        detected_lang = getattr(info, "language", settings.DEFAULT_LANGUAGE) or "fr"
        return transcript, duration, detected_lang, segments_out

    def status(self) -> dict:
        return {
            "loaded": self._model is not None,
            "model_size": self.model_size,
            "device": self.active_device if self._model else settings.WHISPER_DEVICE,
            "compute_type": settings.WHISPER_COMPUTE_TYPE,
            "num_workers": settings.WHISPER_NUM_WORKERS,
            "beam_size": settings.WHISPER_BEAM_SIZE,
            "batched": self._batched is not None,
            "mode": "100% Local On-Premise (faster-whisper)",
            "last_error": self.last_error,
            "audio_decoder": "ffmpeg" if _av_usable() is None else "pyav",
        }


transcriber = LocalWhisperTranscriber()
