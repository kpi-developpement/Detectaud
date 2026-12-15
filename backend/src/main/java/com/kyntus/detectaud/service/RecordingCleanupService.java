package com.kyntus.detectaud.service;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * Removes analysis results so folders can be scanned again from scratch.
 * The audio stays on the NAS: only database rows and local cache copies are deleted.
 * Qualified calls (training data) are kept unless explicitly included.
 */
@Service
public class RecordingCleanupService {

    private static final Logger log = LoggerFactory.getLogger(RecordingCleanupService.class);

    private final NamedParameterJdbcTemplate jdbc;
    private final ScanOrchestratorService orchestrator;
    private final Path cacheRoot;

    public RecordingCleanupService(NamedParameterJdbcTemplate jdbc,
                                   ScanOrchestratorService orchestrator,
                                   @Value("${detectaud.audio-cache-dir:./data/audio-cache}") String cacheDir) {
        this.jdbc = jdbc;
        this.orchestrator = orchestrator;
        this.cacheRoot = Paths.get(cacheDir).toAbsolutePath().normalize();
    }

    /**
     * @param folders       date folders to clear; null or empty = every folder
     * @param keepQualified keep calls already confirmed / marked false positive / transcription error
     */
    @Transactional
    public Map<String, Object> clear(List<String> folders, boolean keepQualified) {
        if (orchestrator.isScanRunning()) {
            throw new IllegalStateException("Un scan est en cours : arrêtez-le avant de vider des dossiers.");
        }
        if (orchestrator.isReEvaluationRunning()) {
            throw new IllegalStateException("Une ré-évaluation est en cours : attendez qu'elle se termine.");
        }
        boolean all = folders == null || folders.isEmpty();
        MapSqlParameterSource p = new MapSqlParameterSource();
        StringBuilder where = new StringBuilder(" WHERE 1=1");
        if (!all) {
            where.append(" AND date_folder IN (:folders)");
            p.addValue("folders", folders);
        }
        if (keepQualified) {
            where.append(" AND review_status = 'PENDING'");
        }

        List<String> cached = jdbc.queryForList(
                "SELECT local_cache_path FROM audio_recordings" + where + " AND local_cache_path IS NOT NULL", p, String.class);
        int deleted = jdbc.update("DELETE FROM audio_recordings" + where, p);

        int files = 0;
        for (String path : cached) {
            try {
                Path f = Paths.get(path).toAbsolutePath().normalize();
                // only our own cache copies, never a mirror or NAS file
                if (f.startsWith(cacheRoot) && Files.deleteIfExists(f)) files++;
            } catch (Exception ex) {
                log.debug("Cache non supprimé {} : {}", path, ex.getMessage());
            }
        }

        int jobs = 0;
        if (all && !keepQualified) {
            jobs = jdbc.update("DELETE FROM scan_jobs WHERE status <> 'RUNNING'", new MapSqlParameterSource());
        }

        Long kept = jdbc.queryForObject("SELECT COUNT(*) FROM audio_recordings" + (all ? "" : " WHERE date_folder IN (:folders)"), p, Long.class);
        log.info("Nettoyage : {} appel(s) supprimé(s) ({}), {} fichier(s) cache, {} scan(s) d'historique, {} gardé(s).",
                deleted, all ? "tous les dossiers" : folders, files, jobs, kept);

        Map<String, Object> out = new LinkedHashMap<>();
        out.put("deletedRecordings", deleted);
        out.put("deletedCacheFiles", files);
        out.put("deletedScanJobs", jobs);
        out.put("keptRecordings", kept == null ? 0 : kept);
        return out;
    }
}
