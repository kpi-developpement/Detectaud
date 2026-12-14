package com.kyntus.detectaud.controller;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.kyntus.detectaud.model.AudioRecording;
import com.kyntus.detectaud.repository.AudioRecordingRepository;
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

    public RecordingsController(
            AudioRecordingRepository recordingRepo,
            ScanOrchestratorService scanOrchestrator,
            ObjectMapper objectMapper
    ) {
        this.recordingRepo = recordingRepo;
        this.scanOrchestrator = scanOrchestrator;
        this.objectMapper = objectMapper;
    }

    @GetMapping("/recordings")
    public List<AudioRecording> listRecordings(
            @RequestParam(required = false) String filter,
            @RequestParam(required = false) String dateFolder,
            @RequestParam(required = false) String search
    ) {
        List<AudioRecording> all = recordingRepo.findAll(
                Sort.by(Sort.Order.desc("fraudDetected"), Sort.Order.desc("riskScore"), Sort.Order.desc("analyzedAt"))
        );
        String q = search != null ? search.trim().toLowerCase(Locale.ROOT) : "";

        return all.stream()
                .filter(r -> {
                    if (dateFolder != null && !dateFolder.isBlank() && !"ALL".equalsIgnoreCase(dateFolder)) {
                        if (!dateFolder.equals(r.getDateFolder())) return false;
                    }
                    if (filter != null && !filter.isBlank() && !"ALL".equalsIgnoreCase(filter)) {
                        switch (filter.toUpperCase(Locale.ROOT)) {
                            case "FRAUD" -> { if (!r.isFraudDetected()) return false; }
                            case "KEYWORD_ALERT" -> { if (!"FRAUD_ALERT".equals(r.getVerdict())) return false; }
                            case "SUSPECT_AI" -> { if (!"SUSPECT_AI".equals(r.getVerdict())) return false; }
                            case "CLEAN" -> { if (r.isFraudDetected()) return false; }
                            case "PENDING_REVIEW" -> {
                                if (!r.isFraudDetected() || !"PENDING".equals(r.getReviewStatus())) return false;
                            }
                            case "CONFIRMED_FRAUD" -> { if (!"CONFIRMED_FRAUD".equals(r.getReviewStatus())) return false; }
                            case "FALSE_POSITIVE" -> { if (!"FALSE_POSITIVE".equals(r.getReviewStatus())) return false; }
                        }
                    }
                    if (!q.isEmpty()) {
                        String hay = ((r.getFileName() != null ? r.getFileName() : "") + " "
                                + (r.getTranscript() != null ? r.getTranscript() : "") + " "
                                + (r.getMatchedKeywordsSummary() != null ? r.getMatchedKeywordsSummary() : "") + " "
                                + (r.getDateFolder() != null ? r.getDateFolder() : "")).toLowerCase(Locale.ROOT);
                        return hay.contains(q);
                    }
                    return true;
                })
                .toList();
    }

    @GetMapping("/recordings/{id}")
    public ResponseEntity<AudioRecording> getRecording(@PathVariable Long id) {
        return recordingRepo.findById(id)
                .map(ResponseEntity::ok)
                .orElse(ResponseEntity.notFound().build());
    }

    @GetMapping("/recordings/{id}/audio")
    public ResponseEntity<Resource> streamAudio(@PathVariable Long id) {
        Optional<AudioRecording> opt = recordingRepo.findById(id);
        if (opt.isEmpty() || opt.get().getLocalCachePath() == null) {
            return ResponseEntity.notFound().build();
        }
        Path audioPath = Paths.get(opt.get().getLocalCachePath());
        if (!Files.isRegularFile(audioPath)) {
            return ResponseEntity.notFound().build();
        }
        String lower = audioPath.getFileName().toString().toLowerCase(Locale.ROOT);
        String mime = "audio/wav";
        if (lower.endsWith(".mp3")) mime = "audio/mpeg";
        else if (lower.endsWith(".ogg") || lower.endsWith(".opus")) mime = "audio/ogg";
        else if (lower.endsWith(".m4a") || lower.endsWith(".aac")) mime = "audio/mp4";
        else if (lower.endsWith(".flac")) mime = "audio/flac";

        Resource resource = new FileSystemResource(audioPath);
        return ResponseEntity.ok()
                .contentType(MediaType.parseMediaType(mime))
                .header(HttpHeaders.ACCEPT_RANGES, "bytes")
                .body(resource);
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
        if (!Set.of("PENDING", "CONFIRMED_FRAUD", "FALSE_POSITIVE").contains(status)) {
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

    @PostMapping("/recordings/re-evaluate")
    public ResponseEntity<?> reEvaluateTranscripts() {
        try {
            int count = scanOrchestrator.reEvaluateAllExistingTranscripts();
            return ResponseEntity.ok(Map.of(
                    "updatedCount", count,
                    "message", count + " transcription(s) ré-évaluée(s) avec le dictionnaire actif."
            ));
        } catch (Exception ex) {
            return ResponseEntity.internalServerError().body(Map.of("error", ex.getMessage()));
        }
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
            sb.append(objectMapper.writeValueAsString(line)).append("\n");
        }
        byte[] bytes = sb.toString().getBytes(StandardCharsets.UTF_8);
        return ResponseEntity.ok()
                .header(HttpHeaders.CONTENT_DISPOSITION, "attachment; filename=\"kyntus_fraud_dataset.jsonl\"")
                .contentType(MediaType.APPLICATION_NDJSON)
                .body(bytes);
    }
}
