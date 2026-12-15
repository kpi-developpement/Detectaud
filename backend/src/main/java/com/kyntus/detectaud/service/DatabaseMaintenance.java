package com.kyntus.detectaud.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.kyntus.detectaud.model.AudioRecording;
import com.kyntus.detectaud.repository.AudioRecordingRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.data.domain.PageRequest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;

import java.time.ZoneId;
import java.util.List;
import java.util.concurrent.CompletableFuture;

/**
 * Schema pieces JPA cannot declare (expression indexes) and a one-time, background backfill of
 * the light columns for recordings analysed before they existed. Safe to run at every start.
 */
@Component
public class DatabaseMaintenance {

    private static final Logger log = LoggerFactory.getLogger(DatabaseMaintenance.class);

    private static final List<String> DDL = List.of(
            // French full-text search on transcripts
            "CREATE INDEX IF NOT EXISTS idx_rec_fts ON audio_recordings USING gin (to_tsvector('french', coalesce(transcript, '')))",
            // Default list order (risk first) and per-day listing
            "CREATE INDEX IF NOT EXISTS idx_rec_risk_order ON audio_recordings (fraud_detected DESC, risk_score DESC, analyzed_at DESC)",
            "CREATE INDEX IF NOT EXISTS idx_rec_folder_verdict ON audio_recordings (date_folder, verdict)",
            "CREATE INDEX IF NOT EXISTS idx_rec_cached ON audio_recordings (analyzed_at) WHERE local_cache_path IS NOT NULL",
            // Big text columns: lz4 compresses faster and tighter than the default (new rows; PostgreSQL 14+)
            "ALTER TABLE audio_recordings ALTER COLUMN transcript SET COMPRESSION lz4",
            "ALTER TABLE audio_recordings ALTER COLUMN segments_json SET COMPRESSION lz4",
            "ALTER TABLE audio_recordings ALTER COLUMN matches_json SET COMPRESSION lz4"
    );

    private final JdbcTemplate jdbc;
    private final AudioRecordingRepository repo;
    private final ObjectMapper mapper;

    public DatabaseMaintenance(JdbcTemplate jdbc, AudioRecordingRepository repo, ObjectMapper mapper) {
        this.jdbc = jdbc;
        this.repo = repo;
        this.mapper = mapper;
    }

    @EventListener(ApplicationReadyEvent.class)
    public void onReady() {
        for (String ddl : DDL) {
            try {
                jdbc.execute(ddl);
            } catch (Exception ex) {
                log.warn("Index non créé ({}): {}", ddl.substring(0, Math.min(60, ddl.length())), ex.getMessage());
            }
        }
        CompletableFuture.runAsync(this::backfill);
    }

    private void backfill() {
        long afterId = 0;
        int updated = 0;
        ZoneId zone = ZoneId.systemDefault();
        try {
            while (true) {
                List<AudioRecording> batch = repo.findBackfillBatch(afterId, PageRequest.of(0, 500));
                if (batch.isEmpty()) break;
                for (AudioRecording r : batch) {
                    afterId = r.getId();
                    if (r.getCallerNumber() == null) RecordingEnricher.parseCallMetadata(r, zone);
                    if (r.getAlertSummary() == null) RecordingEnricher.refreshDerived(r, mapper);
                }
                repo.saveAll(batch);
                updated += batch.size();
            }
            if (updated > 0) log.info("Backfill : métadonnées d'appel et résumés calculés pour {} enregistrement(s).", updated);
        } catch (Exception ex) {
            log.warn("Backfill interrompu : {}", ex.getMessage());
        }
    }
}
