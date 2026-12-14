package com.kyntus.detectaud.repository;

import com.kyntus.detectaud.model.AudioRecording;
import org.springframework.data.domain.Sort;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;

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

    List<AudioRecording> findByReviewStatusIn(List<String> statuses, Sort sort);
}
