package com.kyntus.detectaud.repository;

import com.kyntus.detectaud.model.AudioRecording;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;
import java.util.Optional;

public interface AudioRecordingRepository extends JpaRepository<AudioRecording, Long> {
    Optional<AudioRecording> findByRemotePath(String remotePath);
    boolean existsByRemotePath(String remotePath);

    /** Remote paths already analyzed successfully (one query instead of one per file during a scan). */
    @Query("SELECT r.remotePath FROM AudioRecording r WHERE r.verdict IS NULL OR r.verdict <> 'ERROR'")
    List<String> findAnalyzedRemotePaths();

    long countByFraudDetectedTrue();
    long countByVerdict(String verdict);
    long countByReviewStatus(String reviewStatus);
    long countByFraudDetectedTrueAndReviewStatus(String reviewStatus);

    @Query("SELECT DISTINCT r.dateFolder FROM AudioRecording r ORDER BY r.dateFolder DESC")
    List<String> findDistinctDateFolders();

    List<AudioRecording> findByVerdict(String verdict);

    /** Per date folder: total, fraud, errors, no-speech counts. */
    @Query("SELECT r.dateFolder, COUNT(r), "
            + "SUM(CASE WHEN r.fraudDetected = true THEN 1 ELSE 0 END), "
            + "SUM(CASE WHEN r.verdict = 'ERROR' THEN 1 ELSE 0 END), "
            + "SUM(CASE WHEN r.verdict = 'NO_SPEECH' THEN 1 ELSE 0 END), "
            + "SUM(CASE WHEN r.verdict = 'SUSPECT_AI' THEN 1 ELSE 0 END), "
            + "COALESCE(SUM(r.durationSec), 0), MAX(r.analyzedAt) "
            + "FROM AudioRecording r GROUP BY r.dateFolder ORDER BY r.dateFolder DESC")
    List<Object[]> folderStats();

    List<AudioRecording> findByReviewStatusIn(List<String> statuses, Sort sort);

    /** Keyset pagination for background jobs: never loads the whole table. */
    @Query("SELECT r FROM AudioRecording r WHERE r.id > :afterId AND r.transcript IS NOT NULL "
            + "AND r.verdict NOT IN ('ERROR', 'NO_SPEECH') ORDER BY r.id ASC")
    List<AudioRecording> findReEvaluationBatch(@Param("afterId") long afterId, Pageable page);

    @Query("SELECT COUNT(r) FROM AudioRecording r WHERE r.transcript IS NOT NULL AND r.verdict NOT IN ('ERROR', 'NO_SPEECH')")
    long countReEvaluable();

    @Query("SELECT r FROM AudioRecording r WHERE r.id > :afterId AND (r.callerNumber IS NULL OR "
            + "(r.alertSummary IS NULL AND r.verdict IN ('FRAUD_ALERT', 'SUSPECT_AI', 'TO_REVIEW', 'ERROR'))) ORDER BY r.id ASC")
    List<AudioRecording> findBackfillBatch(@Param("afterId") long afterId, Pageable page);
}
