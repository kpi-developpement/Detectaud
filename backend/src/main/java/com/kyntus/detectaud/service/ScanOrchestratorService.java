package com.kyntus.detectaud.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.kyntus.detectaud.model.AudioRecording;
import com.kyntus.detectaud.model.NasSettingsEntity;
import com.kyntus.detectaud.model.ScanJob;
import com.kyntus.detectaud.repository.AudioRecordingRepository;
import com.kyntus.detectaud.repository.NasSettingsRepository;
import com.kyntus.detectaud.repository.ScanJobRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.data.domain.PageRequest;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.web.multipart.MultipartFile;

import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.nio.file.StandardCopyOption;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.*;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Semaphore;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicLong;
import java.util.concurrent.atomic.AtomicReference;

@Service
public class ScanOrchestratorService {

    private static final Logger log = LoggerFactory.getLogger(ScanOrchestratorService.class);

    private final SmbNasService smbNasService;
    private final AiClientService aiClientService;
    private final AudioRecordingRepository recordingRepo;
    private final ScanJobRepository scanJobRepo;
    private final NasSettingsRepository nasSettingsRepo;
    private final ObjectMapper objectMapper;
    private final LiveScanTracker live;
    private final AudioCacheService audioCache;

    private final AtomicBoolean scanInProgress = new AtomicBoolean(false);
    private final AtomicBoolean cancelRequested = new AtomicBoolean(false);
    private final AtomicBoolean reEvalRunning = new AtomicBoolean(false);
    private final Map<String, Object> reEvalState = new ConcurrentHashMap<>(Map.of("running", false));

    /** Files smaller than this are ringing / hang-ups: stored NO_SPEECH without download nor AI. */
    @Value("${detectaud.scan.min-audio-bytes:3000}")
    private long minAudioBytes;

    @Value("${detectaud.storage.keep-words-for-clean:false}")
    private boolean keepWordsForClean;

    @Value("${detectaud.audio-cache-dir:./data/audio-cache}")
    private String audioCacheDir;

    /** Audios processed at the same time (download + AI). Match WHISPER_NUM_WORKERS on the AI side. */
    /** How long a scan waits for the AI service / NAS to come back before stopping. */
    @Value("${detectaud.scan.outage-max-minutes:30}")
    private int outageMaxMinutes;

    @Value("${detectaud.scan.parallelism:3}")
    private int scanParallelism;

    public ScanOrchestratorService(
            SmbNasService smbNasService,
            AiClientService aiClientService,
            AudioRecordingRepository recordingRepo,
            ScanJobRepository scanJobRepo,
            NasSettingsRepository nasSettingsRepo,
            ObjectMapper objectMapper,
            LiveScanTracker live,
            AudioCacheService audioCache
    ) {
        this.live = live;
        this.audioCache = audioCache;
        this.smbNasService = smbNasService;
        this.aiClientService = aiClientService;
        this.recordingRepo = recordingRepo;
        this.scanJobRepo = scanJobRepo;
        this.nasSettingsRepo = nasSettingsRepo;
        this.objectMapper = objectMapper;
    }

    /**
     * Dynamic Daily Scheduler: checks every 30 seconds whether the configured daily HH:mm has arrived
     * and executes the daily scan on today's & yesterday's YYYY-MM-DD folders on the NAS.
     */
    @Scheduled(fixedDelay = 30000, initialDelay = 20000)
    public void checkDailySchedule() {
        NasSettingsEntity settings = smbNasService.getSettings();
        if (!settings.isDailyScanEnabled()) {
            return;
        }
        try {
            LocalDate today = LocalDate.now(ZoneId.systemDefault());
            String todayStr = today.format(DateTimeFormatter.ISO_LOCAL_DATE);
            if (todayStr.equals(settings.getLastAutoScanDate())) {
                return;
            }

            LocalTime targetTime = LocalTime.parse(
                    settings.getDailyScanTime() != null && settings.getDailyScanTime().matches("\\d{2}:\\d{2}")
                            ? settings.getDailyScanTime()
                            : "02:00"
            );
            LocalTime now = LocalTime.now(ZoneId.systemDefault());
            if (!now.isBefore(targetTime)) {
                settings.setLastAutoScanDate(todayStr);
                nasSettingsRepo.save(settings);
                log.info("Launching scheduled daily NAS audio fraud scan for {}", todayStr);
                startScanJob("SCHEDULED_DAILY", "DAILY_RECENT", false);
            }
        } catch (Exception ex) {
            log.warn("Daily schedule check error: {}", ex.getMessage());
        }
    }

    /** A restart kills running scans: never leave them "RUNNING" forever. */
    @EventListener(ApplicationReadyEvent.class)
    public void recoverInterruptedScans() {
        for (ScanJob j : scanJobRepo.findByStatus("RUNNING")) {
            j.setStatus("INTERRUPTED");
            j.setFinishedAt(Instant.now());
            j.setMessage("Scan interrompu par un redémarrage du serveur après " + j.getNewlyAnalyzed()
                    + " analyse(s). Relancez-le : les appels déjà traités ne seront pas refaits.");
            scanJobRepo.save(j);
            log.warn("Scan #{} marqué INTERRUPTED (redémarrage).", j.getId());
        }
    }

    /** Stops the running scan: no new file is started, files in progress finish normally. */
    public boolean requestCancel() {
        if (!scanInProgress.get()) return false;
        cancelRequested.set(true);
        log.info("Annulation du scan demandée.");
        return true;
    }

    public ScanJob startScanJob(String triggerType, String targetDateFolder, boolean forceReanalyze) {
        if (scanInProgress.get()) {
            throw new IllegalStateException("Un scan est déjà en cours d'exécution.");
        }
        // Without a transcription server every file would be recorded as an error in a second
        if (!aiClientService.anyServerUp()) {
            String msg = "Service IA injoignable (" + String.join(", ", aiClientService.transcriptionEndpoints())
                    + ") : scan non lancé. Vérifiez « docker compose ps » / les logs du service IA, puis relancez.";
            ScanJob refused = new ScanJob();
            refused.setTriggerType(triggerType);
            refused.setTargetDateFolder(targetDateFolder == null || targetDateFolder.isBlank() ? "ALL" : targetDateFolder.trim());
            refused.setStatus("FAILED");
            refused.setStartedAt(Instant.now());
            refused.setFinishedAt(Instant.now());
            refused.setMessage(msg);
            scanJobRepo.save(refused);
            throw new IllegalStateException(msg);
        }
        if (!scanInProgress.compareAndSet(false, true)) {
            throw new IllegalStateException("Un scan est déjà en cours d'exécution.");
        }
        cancelRequested.set(false);

        ScanJob job = new ScanJob();
        job.setTriggerType(triggerType);
        job.setTargetDateFolder(targetDateFolder == null || targetDateFolder.isBlank() ? "ALL" : targetDateFolder.trim());
        job.setStatus("RUNNING");
        job.setStartedAt(Instant.now());
        job.setMessage("Connexion au NAS et découverte des fichiers audio...");
        final ScanJob savedJob = scanJobRepo.save(job);

        CompletableFuture.runAsync(() -> executeScanPipeline(savedJob.getId(), forceReanalyze));
        return savedJob;
    }

    /**
     * Streaming, parallel scan pipeline:
     *  - date folders are processed newest first, and analysis starts as soon as the first
     *    folder is listed (no waiting for the whole NAS listing);
     *  - already-analyzed files are filtered in memory from a single DB query;
     *  - {@code scanParallelism} workers each download (on a pooled SMB session) then analyze,
     *    so NAS transfers overlap with Whisper transcription;
     *  - job progress is persisted at most every ~1.5 s instead of after every file.
     */
    private void executeScanPipeline(Long jobId, boolean forceReanalyze) {
        ScanJob job = scanJobRepo.findById(jobId).orElseThrow();
        int parallelism = Math.max(1, scanParallelism);
        ExecutorService workers = Executors.newFixedThreadPool(parallelism, r -> {
            Thread t = new Thread(r, "scan-worker");
            t.setDaemon(true);
            return t;
        });
        Semaphore inFlight = new Semaphore(parallelism * 3);
        AtomicInteger discovered = new AtomicInteger();
        AtomicInteger skipped = new AtomicInteger();
        AtomicInteger analyzed = new AtomicInteger();
        AtomicInteger failed = new AtomicInteger();
        AtomicInteger fraud = new AtomicInteger();
        AtomicInteger postponed = new AtomicInteger();
        // Outage handling: AI service or NAS down -> pause and retry, never "ERROR" on every file
        AtomicLong outageSince = new AtomicLong();
        AtomicReference<String> outageNote = new AtomicReference<>();
        AtomicReference<String> abortReason = new AtomicReference<>();
        long outageMaxMs = Math.max(1, outageMaxMinutes) * 60_000L;
        AtomicLong lastSave = new AtomicLong();
        String sourceUsed = "?";

        live.start(jobId);
        try (SmbNasService.ScanSession session = smbNasService.openScanSession(parallelism)) {
            sourceUsed = session.source();
            final String note = session.note();
            Set<String> folderFilter = resolveFolderFilter(job.getTargetDateFolder());
            Set<String> alreadyDone = forceReanalyze
                    ? Set.of()
                    : new HashSet<>(recordingRepo.findAnalyzedRemotePaths());

            boolean retryErrors = "RETRY_ERRORS".equalsIgnoreCase(job.getTargetDateFolder());
            List<String> folders = retryErrors ? List.<String>of() : session.folders().stream()
                    .filter(f -> folderFilter.isEmpty() || folderFilter.contains(f))
                    .toList();
            synchronized (job) {
                job.setSourceUsed(sourceUsed);
                job.setMessage(note + " — " + folders.size() + " dossier(s) à parcourir, " + parallelism + " worker(s).");
                scanJobRepo.save(job);
            }
            log.info("Scan #{} : {} dossier(s), {} worker(s), {} audio(s) déjà analysés en base.",
                    jobId, folders.size(), parallelism, alreadyDone.size());

            Runnable progress = () -> {
                long now = System.currentTimeMillis();
                long prev = lastSave.get();
                if (now - prev < 1500 || !lastSave.compareAndSet(prev, now)) return;
                synchronized (job) {
                    job.setTotalDiscovered(discovered.get());
                    job.setSkippedExisting(skipped.get());
                    job.setNewlyAnalyzed(analyzed.get());
                    job.setFraudFound(fraud.get());
                    int todo = discovered.get() - skipped.get();
                    String pause = outageNote.get();
                    if (pause != null) {
                        job.setMessage(pause);
                    } else job.setMessage(String.format("%s — %d/%d nouveaux audios analysés (%d déjà traités, %d erreur(s), %d alerte(s) fraude).",
                            note, analyzed.get(), todo, skipped.get(), failed.get(), fraud.get()));
                    scanJobRepo.save(job);
                }
            };

            List<List<SmbNasService.DiscoveredAudio>> batches = new ArrayList<>();
            if (retryErrors) {
                List<SmbNasService.DiscoveredAudio> retry = new ArrayList<>();
                for (AudioRecording r : recordingRepo.findByVerdict("ERROR")) {
                    smbNasService.locate(r).ifPresent(retry::add);
                }
                batches.add(retry);
                for (SmbNasService.DiscoveredAudio d : retry) live.listed(d.dateFolder(), 1);
            } else if (folderFilter.isEmpty() && !session.rootFiles().isEmpty()) {
                batches.add(session.rootFiles());
            }

            Iterator<String> folderIt = folders.iterator();
            while (!cancelRequested.get()) {
                List<SmbNasService.DiscoveredAudio> batch;
                if (!batches.isEmpty()) {
                    batch = batches.remove(0);
                } else if (folderIt.hasNext()) {
                    String folder = folderIt.next();
                    live.listing(folder);
                    try {
                        batch = session.listFolder(folder);
                        live.listed(folder, batch.size());
                    } catch (Exception folderEx) {
                        log.warn("Scan #{} : dossier {} ignoré ({})", jobId, folder, folderEx.getMessage());
                        continue;
                    }
                } else {
                    break;
                }
                // Most recent calls first inside a folder too
                batch = new ArrayList<>(batch);
                batch.sort(Comparator.comparing(SmbNasService.DiscoveredAudio::fileName).reversed());

                for (SmbNasService.DiscoveredAudio item : batch) {
                    if (cancelRequested.get()) break;
                    discovered.incrementAndGet();
                    if (alreadyDone.contains(item.remotePath())) {
                        skipped.incrementAndGet();
                        live.skipped(item.dateFolder());
                        continue;
                    }
                    if (item.fileSizeBytes() > 0 && item.fileSizeBytes() < minAudioBytes) {
                        // Ringing / immediate hang-up: no download, no AI
                        AudioRecording rec = saveTooShort(item);
                        analyzed.incrementAndGet();
                        live.finish(item.remotePath(), rec.getId(), item.fileName(), item.dateFolder(), "NO_SPEECH", 0, rec.getDurationSec(), false);
                        progress.run();
                        continue;
                    }
                    inFlight.acquire();
                    workers.submit(() -> {
                        if (cancelRequested.get()) {
                            inFlight.release();
                            return;
                        }
                        live.begin(item.remotePath(), item.fileName(), item.dateFolder(), item.fileSizeBytes());
                        try {
                            AudioRecording rec = null;
                            long waitMs = 15_000;
                            while (!cancelRequested.get()) {
                                try {
                                    rec = processOne(session, item);
                                    if (outageSince.getAndSet(0) != 0) {
                                        outageNote.set(null);
                                        live.paused(null);
                                        log.info("Scan #{} : service rétabli, reprise.", jobId);
                                    }
                                    break;
                                } catch (ServiceDownException down) {
                                    long now = System.currentTimeMillis();
                                    outageSince.compareAndSet(0, now);
                                    long downFor = now - outageSince.get();
                                    if (downFor > outageMaxMs) {
                                        if (abortReason.compareAndSet(null, down.getMessage())) {
                                            log.error("Scan #{} arrêté : {} depuis {} min.", jobId, down.getMessage(), downFor / 60_000);
                                            cancelRequested.set(true);
                                        }
                                        break;
                                    }
                                    String pauseNote = String.format("%s — scan en pause, nouvel essai automatique (panne depuis %d min, arrêt après %d min).",
                                            down.getMessage(), downFor / 60_000, outageMaxMinutes);
                                    if (!pauseNote.equals(outageNote.getAndSet(pauseNote))) {
                                        log.warn("Scan #{} : {}", jobId, down.getMessage());
                                    }
                                    live.paused(pauseNote);
                                    progress.run();
                                    for (long t = 0; t < waitMs && !cancelRequested.get(); t += 1000) Thread.sleep(1000);
                                    waitMs = Math.min(60_000, waitMs * 2);
                                }
                            }
                            if (rec == null) {
                                // given up because of the outage or a stop: not an error, the next scan takes it
                                postponed.incrementAndGet();
                                live.abandon(item.remotePath());
                                return;
                            }
                            if (rec.isFraudDetected()) fraud.incrementAndGet();
                            analyzed.incrementAndGet();
                            live.finish(item.remotePath(), rec.getId(), item.fileName(), item.dateFolder(),
                                    rec.getVerdict(), rec.getRiskScore(), rec.getDurationSec(), rec.isFraudDetected());
                        } catch (Exception ex) {
                            failed.incrementAndGet();
                            live.finish(item.remotePath(), null, item.fileName(), item.dateFolder(), "ERROR", 0, null, false);
                        } finally {
                            inFlight.release();
                            progress.run();
                        }
                    });
                }
                progress.run();
            }

            workers.shutdown();
            workers.awaitTermination(7, TimeUnit.DAYS);
            boolean cancelled = cancelRequested.get();
            String aborted = abortReason.get();
            live.paused(null);

            synchronized (job) {
                job.setTotalDiscovered(discovered.get());
                job.setSkippedExisting(skipped.get());
                job.setNewlyAnalyzed(analyzed.get());
                job.setFraudFound(fraud.get());
                job.setStatus(aborted != null ? "FAILED" : cancelled ? "CANCELLED" : "COMPLETED");
                job.setFinishedAt(Instant.now());
                String head = aborted != null
                        ? "Scan arrêté : " + aborted + " (panne de plus de " + outageMaxMinutes + " min)"
                        : cancelled ? "Scan annulé" : "Scan terminé";
                job.setMessage(String.format(
                        "%s (%s) : %d analysé(s), %d ignoré(s) (déjà scannés), %d erreur(s), %d alerte(s) fraude détectée(s)%s.",
                        head, sourceUsed, analyzed.get(), skipped.get(), failed.get(), fraud.get(),
                        postponed.get() > 0 ? ", " + postponed.get() + " appel(s) non traités, repris au prochain scan" : ""));
                scanJobRepo.save(job);
            }
        } catch (Exception ex) {
            log.error("Scan job #{} failed: {}", jobId, ex.getMessage());
            workers.shutdownNow();
            synchronized (job) {
                job.setTotalDiscovered(discovered.get());
                job.setNewlyAnalyzed(analyzed.get());
                job.setFraudFound(fraud.get());
                job.setStatus("FAILED");
                job.setFinishedAt(Instant.now());
                job.setMessage("Échec du scan : " + ex.getMessage());
                scanJobRepo.save(job);
            }
        } finally {
            cancelRequested.set(false);
            scanInProgress.set(false);
        }
    }

    private AudioRecording saveTooShort(SmbNasService.DiscoveredAudio item) {
        AudioRecording rec = recordingRepo.findByRemotePath(item.remotePath()).orElseGet(AudioRecording::new);
        fillFileInfo(rec, item, null);
        rec.setTranscript("");
        rec.setSegmentsJson("[]");
        rec.setMatchesJson("[]");
        rec.setVerdict("NO_SPEECH");
        rec.setFraudDetected(false);
        rec.setRiskScore(0);
        rec.setSemanticScore(0);
        rec.setMatchedListe1Count(0);
        rec.setMatchedListe2Count(0);
        rec.setMatchedKeywordsSummary("");
        rec.setAlertSummary(null);
        rec.setSpeechSec(0.0);
        rec.setAiExplanation("Fichier trop court (" + item.fileSizeBytes() + " octets) : sonnerie ou appel raccroché.");
        rec.setEngineUsed("size-prefilter");
        rec.setAnalyzedAt(Instant.now());
        return recordingRepo.save(rec);
    }

    /** Downloads, analyzes and stores one audio. */
    private AudioRecording processOne(SmbNasService.ScanSession session, SmbNasService.DiscoveredAudio item) throws Exception {
        Optional<AudioRecording> existingOpt = recordingRepo.findByRemotePath(item.remotePath());
        Path cachedAudio = null;
        try {
            cachedAudio = session.download(item);
            JsonNode aiResult = aiClientService.analyzeAudioFile(cachedAudio);

            AudioRecording rec = existingOpt.orElseGet(AudioRecording::new);
            fillFileInfo(rec, item, cachedAudio);
            populateRecordingFromAiJson(rec, aiResult);
            return recordingRepo.save(rec);
        } catch (ServiceDownException down) {
            // outage, not a bad file: nothing is recorded, the caller pauses and retries
            throw down;
        } catch (Exception fileEx) {
            log.error("Failed analyzing audio {}: {}", item.remotePath(), fileEx.getMessage());
            AudioRecording errRec = existingOpt.orElseGet(AudioRecording::new);
            fillFileInfo(errRec, item, cachedAudio);
            errRec.setVerdict("ERROR");
            errRec.setFraudDetected(false);
            errRec.setAiExplanation("Erreur lors de l'analyse audio : " + fileEx.getMessage());
            RecordingEnricher.refreshDerived(errRec, objectMapper);
            errRec.setAnalyzedAt(Instant.now());
            try {
                recordingRepo.save(errRec);
            } catch (Exception saveEx) {
                log.warn("Could not persist error state for {}: {}", item.remotePath(), saveEx.getMessage());
            }
            throw fileEx;
        }
    }

    private static void fillFileInfo(AudioRecording rec, SmbNasService.DiscoveredAudio item, Path cachedAudio) {
        rec.setFileName(item.fileName());
        RecordingEnricher.parseCallMetadata(rec, ZoneId.systemDefault());
        rec.setDateFolder(item.dateFolder());
        rec.setRemotePath(item.remotePath());
        if (cachedAudio != null) rec.setLocalCachePath(cachedAudio.toString());
        rec.setSourceType(item.sourceType());
        rec.setFileSizeBytes(item.fileSizeBytes());
        rec.setFileLastModified(item.lastModified());
    }

    /**
     * Re-analyzes a single recording now: uses the cached audio when present, otherwise
     * downloads it again from the NAS. The review status is kept.
     */
    public AudioRecording reanalyzeRecording(Long id) throws Exception {
        AudioRecording rec = recordingRepo.findById(id).orElseThrow();
        Path audio = audioCache.ensureLocal(rec);
        try {
            JsonNode aiResult = aiClientService.analyzeAudioFile(audio);
            populateRecordingFromAiJson(rec, aiResult);
        } catch (ServiceDownException down) {
            // the previous result stays: the service is down, the audio is not at fault
            throw down;
        } catch (Exception ex) {
            rec.setVerdict("ERROR");
            rec.setFraudDetected(false);
            rec.setAiExplanation("Erreur lors de l'analyse audio : " + ex.getMessage());
            RecordingEnricher.refreshDerived(rec, objectMapper);
            rec.setAnalyzedAt(Instant.now());
            recordingRepo.save(rec);
            throw ex;
        }
        return recordingRepo.save(rec);
    }

    public AudioRecording analyzeUploadedAudio(MultipartFile file, String dateFolder) throws Exception {
        String originalName = file.getOriginalFilename() != null ? file.getOriginalFilename() : "upload_audio.wav";
        String safeName = originalName.replaceAll("[^A-Za-z0-9._-]", "_");
        String effectiveFolder = (dateFolder != null && !dateFolder.isBlank())
                ? dateFolder.trim()
                : LocalDate.now().format(DateTimeFormatter.ISO_LOCAL_DATE);

        Path uploadDir = Paths.get(audioCacheDir).toAbsolutePath().normalize().resolve("uploads").resolve(effectiveFolder);
        Files.createDirectories(uploadDir);
        String uniqueFileName = System.currentTimeMillis() + "_" + safeName;
        Path savedPath = uploadDir.resolve(uniqueFileName);
        Files.copy(file.getInputStream(), savedPath, StandardCopyOption.REPLACE_EXISTING);

        JsonNode aiResult = aiClientService.analyzeAudioFile(savedPath);

        AudioRecording rec = new AudioRecording();
        rec.setFileName(originalName);
        rec.setDateFolder(effectiveFolder);
        rec.setRemotePath("upload://" + effectiveFolder + "/" + uniqueFileName);
        rec.setLocalCachePath(savedPath.toString());
        rec.setSourceType("MANUAL_UPLOAD");
        RecordingEnricher.parseCallMetadata(rec, ZoneId.systemDefault());
        rec.setFileSizeBytes(Files.size(savedPath));
        rec.setFileLastModified(Instant.now());
        populateRecordingFromAiJson(rec, aiResult);

        return recordingRepo.save(rec);
    }

    /**
     * Re-scores every stored transcript with the current dictionary and engine, in the background,
     * 100 rows at a time (keyset pagination). Progress: {@link #reEvaluationStatus()}.
     */
    public Map<String, Object> startReEvaluation() {
        if (!reEvalRunning.compareAndSet(false, true)) {
            throw new IllegalStateException("Une ré-évaluation est déjà en cours.");
        }
        long total = recordingRepo.countReEvaluable();
        reEvalState.clear();
        reEvalState.putAll(Map.of("running", true, "total", total, "done", 0, "failed", 0, "startedAt", Instant.now().toString()));
        CompletableFuture.runAsync(() -> {
            int done = 0, failed = 0;
            long afterId = 0;
            try {
                while (true) {
                    List<AudioRecording> batch = recordingRepo.findReEvaluationBatch(afterId, PageRequest.of(0, 100));
                    if (batch.isEmpty()) break;
                    for (AudioRecording rec : batch) {
                        afterId = rec.getId();
                        try {
                            JsonNode aiResult = aiClientService.reAnalyzeTranscript(rec.getTranscript(), rec.getSegmentsJson());
                            populateRecordingFromAiJson(rec, aiResult);
                            done++;
                        } catch (Exception ex) {
                            failed++;
                            log.warn("Ré-évaluation de #{} impossible : {}", rec.getId(), ex.getMessage());
                        }
                    }
                    recordingRepo.saveAll(batch);
                    reEvalState.put("done", done);
                    reEvalState.put("failed", failed);
                }
                reEvalState.put("message", done + " transcription(s) ré-évaluée(s)" + (failed > 0 ? ", " + failed + " échec(s)." : "."));
            } catch (Exception ex) {
                reEvalState.put("message", "Ré-évaluation interrompue : " + ex.getMessage());
            } finally {
                reEvalState.put("running", false);
                reEvalState.put("finishedAt", Instant.now().toString());
                reEvalRunning.set(false);
            }
        });
        return reEvaluationStatus();
    }

    public Map<String, Object> reEvaluationStatus() {
        return new LinkedHashMap<>(reEvalState);
    }

    /**
     * Word-level details (timestamps + probabilities) are ~5x the size of the text. They are kept
     * for calls an auditor will open (alerts, to review); clean calls keep their segments only.
     */
    private JsonNode compactSegments(JsonNode segments, String verdict) {
        if (keepWordsForClean || !segments.isArray()
                || !("CLEAN".equals(verdict) || "NO_SPEECH".equals(verdict))) {
            return segments;
        }
        com.fasterxml.jackson.databind.node.ArrayNode out = objectMapper.createArrayNode();
        for (JsonNode seg : segments) {
            if (seg.isObject()) {
                com.fasterxml.jackson.databind.node.ObjectNode copy = ((com.fasterxml.jackson.databind.node.ObjectNode) seg).deepCopy();
                copy.remove("words");
                out.add(copy);
            } else {
                out.add(seg);
            }
        }
        return out;
    }

    private void populateRecordingFromAiJson(AudioRecording rec, JsonNode ai) throws Exception {
        rec.setTranscript(ai.path("transcript").asText(""));
        rec.setDurationSec(ai.path("duration_sec").asDouble(0.0));
        rec.setVerdict(ai.path("verdict").asText("CLEAN"));
        rec.setSegmentsJson(objectMapper.writeValueAsString(compactSegments(ai.path("segments"), rec.getVerdict())));
        rec.setFraudDetected(ai.path("fraud_detected").asBoolean(false));
        rec.setRiskScore(ai.path("risk_score").asInt(0));
        rec.setSemanticScore(ai.path("semantic_score").asInt(0));
        rec.setMatchedListe1Count(ai.path("matched_liste_1_count").asInt(0));
        rec.setMatchedListe2Count(ai.path("matched_liste_2_count").asInt(0));

        JsonNode matchesNode = ai.path("keyword_matches");
        rec.setMatchesJson(objectMapper.writeValueAsString(matchesNode));

        rec.setMatchedKeywordsSummary(RecordingEnricher.keywordSummary(matchesNode));
        rec.setSemanticCategoriesJson(objectMapper.writeValueAsString(ai.path("semantic_categories")));
        rec.setSemanticSignalsJson(objectMapper.writeValueAsString(ai.path("semantic_signals")));
        rec.setAiExplanation(ai.path("ai_explanation").asText(""));
        rec.setPotentialFalsePositiveHint(ai.path("potential_false_positive_hint").asBoolean(false));
        rec.setEngineUsed(ai.path("engine_used").asText("local-hybrid-fr-v1"));
        rec.setTranscriptConfidence(ai.hasNonNull("transcript_confidence") ? ai.get("transcript_confidence").asDouble() : null);
        if (ai.hasNonNull("speech_sec")) rec.setSpeechSec(ai.get("speech_sec").asDouble());
        rec.setLlmReview(ai.hasNonNull("llm_review") ? ai.get("llm_review").asText() : null);
        rec.setAlertSummary(RecordingEnricher.alertSummary(rec.getVerdict(), matchesNode, ai.path("semantic_signals"), rec.getAiExplanation()));
        rec.setAnalyzedAt(Instant.now());
    }

    private Set<String> resolveFolderFilter(String target) {
        if (target == null || target.isBlank() || "ALL".equalsIgnoreCase(target)) {
            return Collections.emptySet();
        }
        if ("RETRY_ERRORS".equalsIgnoreCase(target)) {
            return Collections.emptySet();
        }
        if ("TODAY".equalsIgnoreCase(target)) {
            return Set.of(LocalDate.now().format(DateTimeFormatter.ISO_LOCAL_DATE));
        }
        if ("DAILY_RECENT".equalsIgnoreCase(target)) {
            LocalDate today = LocalDate.now();
            return Set.of(
                    today.format(DateTimeFormatter.ISO_LOCAL_DATE),
                    today.minusDays(1).format(DateTimeFormatter.ISO_LOCAL_DATE)
            );
        }
        return Set.of(target);
    }

    public Map<String, Object> liveStatus() {
        return live.snapshot(scanInProgress.get());
    }

    public boolean isScanRunning() {
        return scanInProgress.get();
    }

    public boolean isReEvaluationRunning() {
        return reEvalRunning.get();
    }
}
