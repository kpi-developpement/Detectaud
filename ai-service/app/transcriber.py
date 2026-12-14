import logging
import os
import threading
from typing import Any, List, Tuple

from .config import settings
from .schemas import TranscriptSegment

logger = logging.getLogger("detectaud.transcriber")

TARGET_SAMPLE_RATE = 16000


def decode_audio_to_float32(file_path: str, sampling_rate: int = TARGET_SAMPLE_RATE):
    """
    Decode any audio file (wav/mp3/m4a/ogg/...) into a mono float32 numpy array at 16 kHz.

    We decode ourselves instead of relying on faster_whisper.decode_audio, because recent
    faster-whisper releases call `av.open(..., metadata_errors=...)`, an argument removed in
    PyAV >= 14. Modern PyAV is the only version that ships prebuilt wheels for Python 3.13/3.14
    on Windows (no C compiler / Cython build needed), so this keeps installs binary-only.
    """
    import av  # imported lazily so the API can start even if the native lib is unavailable
    import numpy as np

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
        audio = decode_audio_to_float32(file_path)
        duration = round(len(audio) / TARGET_SAMPLE_RATE, 2)
        if len(audio) == 0:
            return "", 0.0, settings.DEFAULT_LANGUAGE, []

        common = dict(
            language=settings.DEFAULT_LANGUAGE,
            beam_size=settings.WHISPER_BEAM_SIZE,
            vad_filter=True,
            vad_parameters={"min_silence_duration_ms": 350},
            condition_on_previous_text=False,
        )
        if self._batched is not None:
            segments_gen, info = self._batched.transcribe(audio, batch_size=settings.WHISPER_BATCH_SIZE, **common)
        else:
            segments_gen, info = model.transcribe(audio, **common)

        segments_out: List[TranscriptSegment] = []
        full_parts: List[str] = []

        for seg in segments_gen:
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
        }


transcriber = LocalWhisperTranscriber()
