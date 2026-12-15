package com.kyntus.detectaud.controller;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.kyntus.detectaud.model.AudioRecording;
import com.kyntus.detectaud.repository.AudioRecordingRepository;
import com.kyntus.detectaud.service.AudioCacheService;
import com.kyntus.detectaud.service.RecordingCleanupService;
import com.kyntus.detectaud.service.RecordingQueryService;
import com.kyntus.detectaud.service.ScanOrchestratorService;
import org.springframework.core.io.FileSystemResource;
import org.springframework.core.io.Resource;
import org.springframework.data.domain.Sort;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.time.Instant;
import java.util.*;

@RestController
@RequestMapping("/api")
public class RecordingsController {

    private final AudioRecordingRepository recordingRepo;
    private final ScanOrchestratorService scanOrchestrator;
    private final ObjectMapper objectMapper;
    private final RecordingQueryService queries;
    private final AudioCacheService audioCache;
    private final RecordingCleanupService cleanup;

    public RecordingsController(
            AudioRecordingRepository recordingRepo,
            ScanOrchestratorService scanOrchestrator,
            ObjectMapper objectMapper,
            RecordingQueryService queries,
            AudioCacheService audioCache,
            RecordingCleanupService cleanup
    ) {
        this.cleanup = cleanup;
        this.queries = queries;
        this.audioCache = audioCache;
        this.recordingRepo = recordingRepo;
        this.scanOrchestrator = scanOrchestrator;
        this.objectMapper = objectMapper;
    }

    /** Paged light summaries; open one call with GET /recordings/{id} for the transcript and evidence. */
    @GetMapping("/recordings")
    public Map<String, Object> listRecordings(
            @RequestParam(required = false) String filter,
            @RequestParam(required = false) String dateFolder,
            @RequestParam(required = false) String search,
            @RequestParam(required = false, defaultValue = "false") boolean hideNoSpeech,
            @RequestParam(required = false, defaultValue = "risk") String sort,
            @RequestParam(required = false, defaultValue = "0") int page,
            @RequestParam(required = false, defaultValue = "50") int size
    ) {
        return queries.list(new RecordingQueryService.Query(filter, dateFolder, search, hideNoSpeech, sort, page, size));
    }

    /** Analysis state per NAS day folder, used by the calendar. */
    @GetMapping("/recordings/folder-stats")
    public List<Map<String, Object>> folderStats() {
        List<Map<String, Object>> out = new ArrayList<>();
        for (Object[] row : recordingRepo.folderStats()) {
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("dateFolder", row[0]);
            m.put("total", ((Number) row[1]).longValue());
            m.put("fraud", row[2] == null ? 0 : ((Number) row[2]).longValue());
            m.put("errors", row[3] == null ? 0 : ((Number) row[3]).longValue());
            m.put("noSpeech", row[4] == null ? 0 : ((Number) row[4]).longValue());
            m.put("suspect", row[5] == null ? 0 : ((Number) row[5]).longValue());
            m.put("totalDurationSec", row[6] == null ? 0 : Math.round(((Number) row[6]).doubleValue()));
            m.put("lastAnalyzedAt", row[7]);
            out.add(m);
        }
        return out;
    }

    /** Re-runs transcription + detection on one recording (synchronous). */
    @PostMapping("/recordings/{id}/reanalyze")
    public ResponseEntity<?> reanalyze(@PathVariable Long id) {
        try {
            return ResponseEntity.ok(scanOrchestrator.reanalyzeRecording(id));
        } catch (NoSuchElementException ex) {
            return ResponseEntity.notFound().build();
        } catch (Exception ex) {
            return ResponseEntity.internalServerError().body(Map.of("error", ex.getMessage() == null ? ex.toString() : ex.getMessage()));
        }
    }

    @GetMapping("/recordings/{id}")
    public ResponseEntity<AudioRecording> getRecording(@PathVariable Long id) {
        return recordingRepo.findById(id)
                .map(ResponseEntity::ok)
                .orElse(ResponseEntity.notFound().build());
    }

    /**
     * Audio with HTTP Range support (206 Partial Content: Spring serves byte ranges of a Resource),
     * so seeking in a long call is instant. A purged cache file is fetched again from the NAS.
     */
    @GetMapping("/recordings/{id}/audio")
    public ResponseEntity<Resource> streamAudio(@PathVariable Long id) {
        Optional<AudioRecording> opt = recordingRepo.findById(id);
        if (opt.isEmpty()) {
            return ResponseEntity.notFound().build();
        }
        Path audioPath;
        try {
            audioPath = audioCache.ensureLocal(opt.get());
        } catch (Exception ex) {
            return ResponseEntity.notFound().build();
        }
        String lower = audioPath.getFileName().toString().toLowerCase(Locale.ROOT);
        String mime = "audio/wav";
        if (lower.endsWith(".mp3")) mime = "audio/mpeg";
        else if (lower.endsWith(".ogg") || lower.endsWith(".opus")) mime = "audio/ogg";
        else if (lower.endsWith(".m4a") || lower.endsWith(".aac")) mime = "audio/mp4";
        else if (lower.endsWith(".flac")) mime = "audio/flac";

        return ResponseEntity.ok()
                .contentType(MediaType.parseMediaType(mime))
                .header(HttpHeaders.ACCEPT_RANGES, "bytes")
                .header(HttpHeaders.CACHE_CONTROL, "private, max-age=3600")
                .body(new FileSystemResource(audioPath));
    }

    @PatchMapping("/recordings/{id}/review")
    public ResponseEntity<?> reviewRecording(
            @PathVariable Long id,
            @RequestBody Map<String, String> payload
    ) {
        Optional<AudioRecording> opt = recordingRepo.findById(id);
        if (opt.isEmpty()) {
            return ResponseEntity.notFound().build();
        }
        AudioRecording rec = opt.get();
        String status = payload.getOrDefault("reviewStatus", "PENDING").toUpperCase(Locale.ROOT);
        if (!Set.of("PENDING", "CONFIRMED_FRAUD", "FALSE_POSITIVE", "TRANSCRIPTION_ERROR").contains(status)) {
            return ResponseEntity.badRequest().body(Map.of("error", "Invalid reviewStatus"));
        }
        rec.setReviewStatus(status);
        if (payload.containsKey("reviewerNote")) {
            rec.setReviewerNote(payload.get("reviewerNote"));
        }
        rec.setReviewedAt(Instant.now());
        return ResponseEntity.ok(recordingRepo.save(rec));
    }

    @PostMapping("/recordings/upload")
    public ResponseEntity<?> uploadAndAnalyze(
            @RequestParam("file") MultipartFile file,
            @RequestParam(value = "dateFolder", required = false) String dateFolder
    ) {
        try {
            AudioRecording saved = scanOrchestrator.analyzeUploadedAudio(file, dateFolder);
            return ResponseEntity.ok(saved);
        } catch (Exception ex) {
            return ResponseEntity.internalServerError().body(Map.of("error", ex.getMessage()));
        }
    }

    /**
     * Deletes analysis results of some folders (body: {"folders": [...], "keepQualified": true})
     * or of everything ({"all": true}). Audio stays on the NAS; a new scan re-analyzes it.
     */
    @PostMapping("/recordings/clear")
    public ResponseEntity<?> clearRecordings(@RequestBody Map<String, Object> body) {
        boolean all = Boolean.TRUE.equals(body.get("all"));
        boolean keepQualified = !Boolean.FALSE.equals(body.get("keepQualified"));
        List<String> folders = new ArrayList<>();
        if (body.get("folders") instanceof List<?> list) {
            for (Object o : list) if (o != null && !o.toString().isBlank()) folders.add(o.toString().trim());
        }
        if (!all && folders.isEmpty()) {
            return ResponseEntity.badRequest().body(Map.of("error", "Aucun dossier sélectionné."));
        }
        try {
            return ResponseEntity.ok(cleanup.clear(all ? null : folders, keepQualified));
        } catch (IllegalStateException ex) {
            return ResponseEntity.status(409).body(Map.of("error", ex.getMessage()));
        }
    }

    /** Starts the background re-scoring of every stored transcript; poll the status endpoint. */
    @PostMapping("/recordings/re-evaluate")
    public ResponseEntity<?> reEvaluateTranscripts() {
        try {
            return ResponseEntity.accepted().body(scanOrchestrator.startReEvaluation());
        } catch (IllegalStateException ex) {
            return ResponseEntity.status(409).body(Map.of("error", ex.getMessage()));
        }
    }

    @GetMapping("/recordings/re-evaluate/status")
    public Map<String, Object> reEvaluationStatus() {
        return scanOrchestrator.reEvaluationStatus();
    }

    @GetMapping("/dataset/export.jsonl")
    public ResponseEntity<byte[]> exportAnnotatedDatasetJsonl() throws Exception {
        List<AudioRecording> reviewed = recordingRepo.findByReviewStatusIn(
                List.of("CONFIRMED_FRAUD", "FALSE_POSITIVE"),
                Sort.by(Sort.Direction.ASC, "id")
        );
        StringBuilder sb = new StringBuilder();
        for (AudioRecording r : reviewed) {
            if (r.getTranscript() == null || r.getTranscript().isBlank()) continue;
            Map<String, Object> line = new LinkedHashMap<>();
            line.put("id", r.getId());
            line.put("file_name", r.getFileName());
            line.put("date_folder", r.getDateFolder());
            line.put("text", r.getTranscript());
            line.put("label", "CONFIRMED_FRAUD".equals(r.getReviewStatus()) ? 1 : 0);
            line.put("review_status", r.getReviewStatus());
            line.put("transcript_confidence", r.getTranscriptConfidence());
            sb.append(objectMapper.writeValueAsString(line)).append("\n");
        }
        byte[] bytes = sb.toString().getBytes(StandardCharsets.UTF_8);
        return ResponseEntity.ok()
                .header(HttpHeaders.CONTENT_DISPOSITION, "attachment; filename=\"kyntus_fraud_dataset.jsonl\"")
                .contentType(MediaType.APPLICATION_NDJSON)
                .body(bytes);
    }
}
