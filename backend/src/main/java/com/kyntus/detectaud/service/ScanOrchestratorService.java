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
import java.util.concurrent.atomic.AtomicBoolean;

@Service
public class ScanOrchestratorService {

    private static final Logger log = LoggerFactory.getLogger(ScanOrchestratorService.class);

    private final SmbNasService smbNasService;
    private final AiClientService aiClientService;
    private final AudioRecordingRepository recordingRepo;
    private final ScanJobRepository scanJobRepo;
    private final NasSettingsRepository nasSettingsRepo;
    private final ObjectMapper objectMapper;

    private final AtomicBoolean scanInProgress = new AtomicBoolean(false);

    @Value("${detectaud.audio-cache-dir:./data/audio-cache}")
    private String audioCacheDir;

    public ScanOrchestratorService(
            SmbNasService smbNasService,
            AiClientService aiClientService,
            AudioRecordingRepository recordingRepo,
            ScanJobRepository scanJobRepo,
            NasSettingsRepository nasSettingsRepo,
            ObjectMapper objectMapper
    ) {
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

    public ScanJob startScanJob(String triggerType, String targetDateFolder, boolean forceReanalyze) {
        if (!scanInProgress.compareAndSet(false, true)) {
            throw new IllegalStateException("Un scan est déjà en cours d'exécution.");
        }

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

    private void executeScanPipeline(Long jobId, boolean forceReanalyze) {
        ScanJob job = scanJobRepo.findById(jobId).orElseThrow();
        try {
            Set<String> folderFilter = resolveFolderFilter(job.getTargetDateFolder());
            SmbNasService.NasDiscoveryResult discovery = smbNasService.discoverFiles(folderFilter);

            job.setSourceUsed(discovery.sourceUsed());
            job.setTotalDiscovered(discovery.files().size());
            job.setMessage(discovery.note() + " — " + discovery.files().size() + " fichier(s) audio trouvés.");
            scanJobRepo.save(job);

            int analyzed = 0;
            int skipped = 0;
            int fraudCount = 0;

            for (SmbNasService.DiscoveredAudio item : discovery.files()) {
                Optional<AudioRecording> existingOpt = recordingRepo.findByRemotePath(item.remotePath());
                if (!forceReanalyze && existingOpt.isPresent() && !"ERROR".equals(existingOpt.get().getVerdict())) {
                    skipped++;
                    job.setSkippedExisting(skipped);
                    scanJobRepo.save(job);
                    continue;
                }

                Path cachedAudio = null;
                try {
                    cachedAudio = smbNasService.materializeToCache(item);
                    JsonNode aiResult = aiClientService.analyzeAudioFile(cachedAudio);

                    AudioRecording rec = existingOpt.orElseGet(AudioRecording::new);
                    rec.setFileName(item.fileName());
                    rec.setDateFolder(item.dateFolder());
                    rec.setRemotePath(item.remotePath());
                    rec.setLocalCachePath(cachedAudio.toString());
                    rec.setSourceType(item.sourceType());
                    rec.setFileSizeBytes(item.fileSizeBytes());
                    rec.setFileLastModified(item.lastModified());
                    populateRecordingFromAiJson(rec, aiResult);
                    recordingRepo.save(rec);

                    analyzed++;
                    if (rec.isFraudDetected()) {
                        fraudCount++;
                    }
                } catch (Exception fileEx) {
                    log.error("Failed analyzing audio {}: {}", item.remotePath(), fileEx.getMessage());
                    AudioRecording errRec = existingOpt.orElseGet(AudioRecording::new);
                    errRec.setFileName(item.fileName());
                    errRec.setDateFolder(item.dateFolder());
                    errRec.setRemotePath(item.remotePath());
                    if (cachedAudio != null) {
                        errRec.setLocalCachePath(cachedAudio.toString());
                    }
                    errRec.setSourceType(item.sourceType());
                    errRec.setFileSizeBytes(item.fileSizeBytes());
                    errRec.setFileLastModified(item.lastModified());
                    errRec.setVerdict("ERROR");
                    errRec.setFraudDetected(false);
                    errRec.setAiExplanation("Erreur lors de l'analyse audio : " + fileEx.getMessage());
                    errRec.setAnalyzedAt(Instant.now());
                    recordingRepo.save(errRec);
                }

                job.setNewlyAnalyzed(analyzed);
                job.setFraudFound(fraudCount);
                job.setMessage(String.format(
                        "%s — %d/%d nouveaux audios analysés (%d déjà traités, %d alerte(s) fraude).",
                        discovery.note(), analyzed, discovery.files().size() - skipped, skipped, fraudCount
                ));
                scanJobRepo.save(job);
            }

            job.setStatus("COMPLETED");
            job.setFinishedAt(Instant.now());
            job.setMessage(String.format(
                    "Scan terminé (%s) : %d analysé(s), %d ignoré(s) (déjà scannés), %d alerte(s) fraude détectée(s).",
                    discovery.sourceUsed(), analyzed, skipped, fraudCount
            ));
            scanJobRepo.save(job);
        } catch (Exception ex) {
            log.error("Scan job #{} failed: {}", jobId, ex.getMessage());
            job.setStatus("FAILED");
            job.setFinishedAt(Instant.now());
            job.setMessage("Échec du scan : " + ex.getMessage());
            scanJobRepo.save(job);
        } finally {
            scanInProgress.set(false);
        }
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
        rec.setFileSizeBytes(Files.size(savedPath));
        rec.setFileLastModified(Instant.now());
        populateRecordingFromAiJson(rec, aiResult);

        return recordingRepo.save(rec);
    }

    public int reEvaluateAllExistingTranscripts() throws Exception {
        List<AudioRecording> all = recordingRepo.findAll();
        int updated = 0;
        for (AudioRecording rec : all) {
            if (rec.getTranscript() == null || "ERROR".equals(rec.getVerdict())) {
                continue;
            }
            JsonNode aiResult = aiClientService.reAnalyzeTranscript(rec.getTranscript(), rec.getSegmentsJson());
            populateRecordingFromAiJson(rec, aiResult);
            recordingRepo.save(rec);
            updated++;
        }
        return updated;
    }

    private void populateRecordingFromAiJson(AudioRecording rec, JsonNode ai) throws Exception {
        rec.setTranscript(ai.path("transcript").asText(""));
        rec.setDurationSec(ai.path("duration_sec").asDouble(0.0));
        rec.setSegmentsJson(objectMapper.writeValueAsString(ai.path("segments")));
        rec.setVerdict(ai.path("verdict").asText("CLEAN"));
        rec.setFraudDetected(ai.path("fraud_detected").asBoolean(false));
        rec.setRiskScore(ai.path("risk_score").asInt(0));
        rec.setSemanticScore(ai.path("semantic_score").asInt(0));
        rec.setMatchedListe1Count(ai.path("matched_liste_1_count").asInt(0));
        rec.setMatchedListe2Count(ai.path("matched_liste_2_count").asInt(0));

        JsonNode matchesNode = ai.path("keyword_matches");
        rec.setMatchesJson(objectMapper.writeValueAsString(matchesNode));

        Set<String> distinctKw = new LinkedHashSet<>();
        if (matchesNode.isArray()) {
            for (JsonNode m : matchesNode) {
                String kw = m.path("keyword").asText("");
                if (!kw.isBlank()) distinctKw.add(kw);
            }
        }
        rec.setMatchedKeywordsSummary(String.join(", ", distinctKw));
        rec.setSemanticCategoriesJson(objectMapper.writeValueAsString(ai.path("semantic_categories")));
        rec.setSemanticSignalsJson(objectMapper.writeValueAsString(ai.path("semantic_signals")));
        rec.setAiExplanation(ai.path("ai_explanation").asText(""));
        rec.setPotentialFalsePositiveHint(ai.path("potential_false_positive_hint").asBoolean(false));
        rec.setEngineUsed(ai.path("engine_used").asText("local-hybrid-fr-v1"));
        rec.setAnalyzedAt(Instant.now());
    }

    private Set<String> resolveFolderFilter(String target) {
        if (target == null || target.isBlank() || "ALL".equalsIgnoreCase(target)) {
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

    public boolean isScanRunning() {
        return scanInProgress.get();
    }
}
