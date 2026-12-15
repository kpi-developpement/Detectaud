package com.kyntus.detectaud.controller;

import com.kyntus.detectaud.model.NasSettingsEntity;
import com.kyntus.detectaud.model.ScanJob;
import com.kyntus.detectaud.repository.AudioRecordingRepository;
import com.kyntus.detectaud.repository.KeywordRuleRepository;
import com.kyntus.detectaud.repository.NasSettingsRepository;
import com.kyntus.detectaud.repository.ScanJobRepository;
import com.kyntus.detectaud.service.AiClientService;
import com.kyntus.detectaud.service.AudioCacheService;
import com.kyntus.detectaud.service.RecordingQueryService;
import com.kyntus.detectaud.service.ScanOrchestratorService;
import com.kyntus.detectaud.service.SmbNasService;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api")
public class DashboardAndScanController {

    private final AudioRecordingRepository recordingRepo;
    private final KeywordRuleRepository keywordRepo;
    private final ScanJobRepository scanJobRepo;
    private final NasSettingsRepository nasSettingsRepo;
    private final SmbNasService smbNasService;
    private final ScanOrchestratorService scanOrchestrator;
    private final AiClientService aiClientService;
    private final RecordingQueryService queries;
    private final AudioCacheService audioCache;

    public DashboardAndScanController(
            AudioRecordingRepository recordingRepo,
            KeywordRuleRepository keywordRepo,
            ScanJobRepository scanJobRepo,
            NasSettingsRepository nasSettingsRepo,
            SmbNasService smbNasService,
            ScanOrchestratorService scanOrchestrator,
            AiClientService aiClientService,
            RecordingQueryService queries,
            AudioCacheService audioCache
    ) {
        this.queries = queries;
        this.audioCache = audioCache;
        this.recordingRepo = recordingRepo;
        this.keywordRepo = keywordRepo;
        this.scanJobRepo = scanJobRepo;
        this.nasSettingsRepo = nasSettingsRepo;
        this.smbNasService = smbNasService;
        this.scanOrchestrator = scanOrchestrator;
        this.aiClientService = aiClientService;
    }

    @GetMapping("/overview")
    public Map<String, Object> getOverview() {
        Map<String, Object> res = new LinkedHashMap<>();
        Map<String, Long> c = queries.overviewCounts();
        res.put("totalRecordings", c.get("total"));
        res.put("fraudAlertsTotal", c.get("fraud"));
        res.put("keywordAlerts", c.get("keyword_alerts"));
        res.put("suspectAiAlerts", c.get("suspect_ai"));
        res.put("toReviewAlerts", c.get("to_review"));
        res.put("cleanRecordings", c.get("clean"));
        res.put("errorRecordings", c.get("errors"));
        res.put("noSpeechRecordings", c.get("no_speech"));
        res.put("pendingReview", c.get("pending_review"));
        res.put("confirmedFraud", c.get("confirmed"));
        res.put("falsePositives", c.get("false_positive"));
        res.put("transcriptionErrors", c.get("transcription_error"));
        res.put("annotatedDatasetCount", c.get("confirmed") + c.get("false_positive"));

        res.put("keywordsListe1", keywordRepo.countByListName("LISTE_1"));
        res.put("keywordsListe2", keywordRepo.countByListName("LISTE_2"));
        res.put("dateFolders", recordingRepo.findDistinctDateFolders());
        res.put("scanRunning", scanOrchestrator.isScanRunning());

        List<ScanJob> jobs = scanJobRepo.findTop20ByOrderByStartedAtDesc();
        res.put("latestScan", jobs.isEmpty() ? null : jobs.get(0));

        NasSettingsEntity s = smbNasService.getSettings();
        res.put("nasUncPath", "\\\\" + s.getHost() + "\\" + s.getShareName()
                + (s.getBasePath() != null && !s.getBasePath().isBlank() ? "\\" + s.getBasePath() : ""));
        res.put("dailyScanEnabled", s.isDailyScanEnabled());
        res.put("dailyScanTime", s.getDailyScanTime());
        return res;
    }

    /** What the running scan is doing right now (files in progress, per-folder progress, latest results). */
    @GetMapping("/scans/live")
    public Map<String, Object> liveScan() {
        return scanOrchestrator.liveStatus();
    }

    /** Stops the running scan cleanly (files already in progress finish). */
    @PostMapping("/scans/cancel")
    public ResponseEntity<?> cancelScan() {
        return scanOrchestrator.requestCancel()
                ? ResponseEntity.ok(Map.of("cancelling", true))
                : ResponseEntity.status(409).body(Map.of("error", "Aucun scan en cours."));
    }

    @PostMapping("/cache/purge")
    public Map<String, Object> purgeCache() {
        return audioCache.purge();
    }

    @GetMapping("/scans")
    public List<ScanJob> listScans() {
        return scanJobRepo.findTop20ByOrderByStartedAtDesc();
    }

    @PostMapping("/scans/trigger")
    public ResponseEntity<?> triggerScan(@RequestBody(required = false) Map<String, Object> body) {
        try {
            String targetFolder = body != null && body.get("targetDateFolder") != null
                    ? String.valueOf(body.get("targetDateFolder"))
                    : "ALL";
            boolean force = body != null && Boolean.TRUE.equals(body.get("forceReanalyze"));
            ScanJob job = scanOrchestrator.startScanJob("MANUAL", targetFolder, force);
            return ResponseEntity.ok(job);
        } catch (IllegalStateException ex) {
            return ResponseEntity.status(409).body(Map.of("error", ex.getMessage()));
        }
    }

    @GetMapping("/nas/settings")
    public Map<String, Object> getNasSettings() {
        NasSettingsEntity s = smbNasService.getSettings();
        return maskSettings(s);
    }

    @PutMapping("/nas/settings")
    public Map<String, Object> updateNasSettings(@RequestBody Map<String, Object> payload) {
        NasSettingsEntity s = smbNasService.getSettings();
        if (payload.containsKey("mode")) s.setMode(String.valueOf(payload.get("mode")));
        if (payload.containsKey("host")) s.setHost(String.valueOf(payload.get("host")).trim());
        if (payload.containsKey("port")) s.setPort(Integer.parseInt(String.valueOf(payload.get("port"))));
        if (payload.containsKey("shareName")) s.setShareName(String.valueOf(payload.get("shareName")).trim());
        if (payload.containsKey("basePath")) s.setBasePath(String.valueOf(payload.get("basePath")).trim());
        if (payload.containsKey("domain")) s.setDomain(String.valueOf(payload.get("domain")).trim());
        if (payload.containsKey("username")) s.setUsername(String.valueOf(payload.get("username")).trim());
        if (payload.containsKey("password")) {
            String pwd = String.valueOf(payload.get("password"));
            if (!pwd.isBlank() && !pwd.startsWith("••••")) {
                s.setPassword(pwd);
            }
        }
        if (payload.containsKey("localFallbackDir")) {
            s.setLocalFallbackDir(String.valueOf(payload.get("localFallbackDir")).trim());
        }
        if (payload.containsKey("autoFallbackLocal")) {
            s.setAutoFallbackLocal(Boolean.parseBoolean(String.valueOf(payload.get("autoFallbackLocal"))));
        }
        if (payload.containsKey("dailyScanEnabled")) {
            s.setDailyScanEnabled(Boolean.parseBoolean(String.valueOf(payload.get("dailyScanEnabled"))));
        }
        if (payload.containsKey("dailyScanTime")) {
            s.setDailyScanTime(String.valueOf(payload.get("dailyScanTime")).trim());
        }
        s.setUpdatedAt(Instant.now());
        nasSettingsRepo.save(s);
        return maskSettings(s);
    }

    @PostMapping("/nas/test")
    public Map<String, Object> testNasConnection() {
        return smbNasService.testConnection();
    }

    @GetMapping("/nas/folders")
    public Map<String, Object> listNasFolders() {
        return smbNasService.listFoldersOverview();
    }

    @GetMapping("/ai/status")
    public Map<String, Object> getAiStatus() {
        return aiClientService.fetchAiStatus();
    }

    private Map<String, Object> maskSettings(NasSettingsEntity s) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("mode", s.getMode());
        m.put("host", s.getHost());
        m.put("port", s.getPort());
        m.put("shareName", s.getShareName());
        m.put("basePath", s.getBasePath());
        m.put("domain", s.getDomain());
        m.put("username", s.getUsername());
        m.put("hasPassword", s.getPassword() != null && !s.getPassword().isBlank());
        m.put("passwordMasked", (s.getPassword() != null && !s.getPassword().isBlank()) ? "••••••••••••" : "");
        m.put("localFallbackDir", s.getLocalFallbackDir());
        m.put("autoFallbackLocal", s.isAutoFallbackLocal());
        m.put("dailyScanEnabled", s.isDailyScanEnabled());
        m.put("dailyScanTime", s.getDailyScanTime());
        m.put("lastAutoScanDate", s.getLastAutoScanDate());
        return m;
    }
}
