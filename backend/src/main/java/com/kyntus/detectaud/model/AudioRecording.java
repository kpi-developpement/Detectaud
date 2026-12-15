package com.kyntus.detectaud.model;

import jakarta.persistence.*;
import java.time.Instant;

@Entity
@Table(name = "audio_recordings", indexes = {
        @Index(name = "idx_rec_date_folder", columnList = "dateFolder"),
        @Index(name = "idx_rec_verdict", columnList = "verdict"),
        @Index(name = "idx_rec_fraud", columnList = "fraudDetected"),
        @Index(name = "idx_rec_review", columnList = "reviewStatus"),
        @Index(name = "idx_rec_analyzed_at", columnList = "analyzedAt"),
        @Index(name = "idx_rec_risk", columnList = "riskScore"),
        @Index(name = "idx_rec_caller", columnList = "callerNumber"),
        @Index(name = "idx_rec_callee", columnList = "calleeNumber"),
        @Index(name = "idx_rec_call_started", columnList = "callStartedAt")
})
public class AudioRecording {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(nullable = false, length = 260)
    private String fileName;

    @Column(nullable = false, length = 64)
    private String dateFolder;

    @Column(nullable = false, unique = true, length = 700)
    private String remotePath;

    @Column(length = 700)
    private String localCachePath;

    @Column(nullable = false, length = 32)
    private String sourceType; // NAS_SMB, LOCAL_MIRROR, MANUAL_UPLOAD

    private Long fileSizeBytes;

    private Instant fileLastModified;

    private Double durationSec;

    @Column(columnDefinition = "TEXT")
    private String transcript;

    @Column(columnDefinition = "TEXT")
    private String segmentsJson;

    @Column(nullable = false, length = 32)
    private String verdict; // FRAUD_ALERT, SUSPECT_AI, TO_REVIEW, CLEAN, NO_SPEECH, ERROR

    @Column(nullable = false)
    private boolean fraudDetected;

    @Column(nullable = false)
    private int riskScore;

    @Column(nullable = false)
    private int semanticScore;

    @Column(nullable = false)
    private int matchedListe1Count;

    @Column(nullable = false)
    private int matchedListe2Count;

    @Column(columnDefinition = "TEXT")
    private String matchedKeywordsSummary;

    @Column(columnDefinition = "TEXT")
    private String matchesJson;

    @Column(columnDefinition = "TEXT")
    private String semanticCategoriesJson;

    @Column(columnDefinition = "TEXT")
    private String semanticSignalsJson;

    @Column(columnDefinition = "TEXT")
    private String aiExplanation;

    @Column(nullable = false)
    private boolean potentialFalsePositiveHint;

    @Column(length = 128)
    private String engineUsed;

    @Column(nullable = false, length = 32)
    private String reviewStatus = "PENDING"; // PENDING, CONFIRMED_FRAUD, FALSE_POSITIVE, TRANSCRIPTION_ERROR

    @Column(columnDefinition = "TEXT")
    private String reviewerNote;

    private Instant reviewedAt;

    @Column(nullable = false)
    private Instant analyzedAt = Instant.now();

    // --- Call metadata parsed from the NAS file name (caller_callee_yyyy-MM-dd-HH-mm-ss_xxx.mp3) ---
    @Column(length = 32)
    private String callerNumber;

    @Column(length = 32)
    private String calleeNumber;

    private Instant callStartedAt;

    // --- Analysis quality ---
    /** Mean word recognition probability (0..1), null for old analyses. */
    private Double transcriptConfidence;

    /** Seconds of detected voice. */
    private Double speechSec;

    /** One-line reason shown in lists ("« cash » à 01:12 : …"), so lists never load the heavy JSON. */
    @Column(length = 500)
    private String alertSummary;

    /** Local LLM second opinion on flagged calls: FRAUD, LEGIT, TRANSCRIPTION_ERROR. */
    @Column(length = 32)
    private String llmReview;

    public Long getId() {
        return id;
    }

    public void setId(Long id) {
        this.id = id;
    }

    public String getFileName() {
        return fileName;
    }

    public void setFileName(String fileName) {
        this.fileName = fileName;
    }

    public String getDateFolder() {
        return dateFolder;
    }

    public void setDateFolder(String dateFolder) {
        this.dateFolder = dateFolder;
    }

    public String getRemotePath() {
        return remotePath;
    }

    public void setRemotePath(String remotePath) {
        this.remotePath = remotePath;
    }

    public String getLocalCachePath() {
        return localCachePath;
    }

    public void setLocalCachePath(String localCachePath) {
        this.localCachePath = localCachePath;
    }

    public String getSourceType() {
        return sourceType;
    }

    public void setSourceType(String sourceType) {
        this.sourceType = sourceType;
    }

    public Long getFileSizeBytes() {
        return fileSizeBytes;
    }

    public void setFileSizeBytes(Long fileSizeBytes) {
        this.fileSizeBytes = fileSizeBytes;
    }

    public Instant getFileLastModified() {
        return fileLastModified;
    }

    public void setFileLastModified(Instant fileLastModified) {
        this.fileLastModified = fileLastModified;
    }

    public Double getDurationSec() {
        return durationSec;
    }

    public void setDurationSec(Double durationSec) {
        this.durationSec = durationSec;
    }

    public String getTranscript() {
        return transcript;
    }

    public void setTranscript(String transcript) {
        this.transcript = transcript;
    }

    public String getSegmentsJson() {
        return segmentsJson;
    }

    public void setSegmentsJson(String segmentsJson) {
        this.segmentsJson = segmentsJson;
    }

    public String getVerdict() {
        return verdict;
    }

    public void setVerdict(String verdict) {
        this.verdict = verdict;
    }

    public boolean isFraudDetected() {
        return fraudDetected;
    }

    public void setFraudDetected(boolean fraudDetected) {
        this.fraudDetected = fraudDetected;
    }

    public int getRiskScore() {
        return riskScore;
    }

    public void setRiskScore(int riskScore) {
        this.riskScore = riskScore;
    }

    public int getSemanticScore() {
        return semanticScore;
    }

    public void setSemanticScore(int semanticScore) {
        this.semanticScore = semanticScore;
    }

    public int getMatchedListe1Count() {
        return matchedListe1Count;
    }

    public void setMatchedListe1Count(int matchedListe1Count) {
        this.matchedListe1Count = matchedListe1Count;
    }

    public int getMatchedListe2Count() {
        return matchedListe2Count;
    }

    public void setMatchedListe2Count(int matchedListe2Count) {
        this.matchedListe2Count = matchedListe2Count;
    }

    public String getMatchedKeywordsSummary() {
        return matchedKeywordsSummary;
    }

    public void setMatchedKeywordsSummary(String matchedKeywordsSummary) {
        this.matchedKeywordsSummary = matchedKeywordsSummary;
    }

    public String getMatchesJson() {
        return matchesJson;
    }

    public void setMatchesJson(String matchesJson) {
        this.matchesJson = matchesJson;
    }

    public String getSemanticCategoriesJson() {
        return semanticCategoriesJson;
    }

    public void setSemanticCategoriesJson(String semanticCategoriesJson) {
        this.semanticCategoriesJson = semanticCategoriesJson;
    }

    public String getSemanticSignalsJson() {
        return semanticSignalsJson;
    }

    public void setSemanticSignalsJson(String semanticSignalsJson) {
        this.semanticSignalsJson = semanticSignalsJson;
    }

    public String getAiExplanation() {
        return aiExplanation;
    }

    public void setAiExplanation(String aiExplanation) {
        this.aiExplanation = aiExplanation;
    }

    public boolean isPotentialFalsePositiveHint() {
        return potentialFalsePositiveHint;
    }

    public void setPotentialFalsePositiveHint(boolean potentialFalsePositiveHint) {
        this.potentialFalsePositiveHint = potentialFalsePositiveHint;
    }

    public String getEngineUsed() {
        return engineUsed;
    }

    public void setEngineUsed(String engineUsed) {
        this.engineUsed = engineUsed;
    }

    public String getReviewStatus() {
        return reviewStatus;
    }

    public void setReviewStatus(String reviewStatus) {
        this.reviewStatus = reviewStatus;
    }

    public String getReviewerNote() {
        return reviewerNote;
    }

    public void setReviewerNote(String reviewerNote) {
        this.reviewerNote = reviewerNote;
    }

    public Instant getReviewedAt() {
        return reviewedAt;
    }

    public void setReviewedAt(Instant reviewedAt) {
        this.reviewedAt = reviewedAt;
    }

    public Instant getAnalyzedAt() {
        return analyzedAt;
    }

    public void setAnalyzedAt(Instant analyzedAt) {
        this.analyzedAt = analyzedAt;
    }

    public String getCallerNumber() {
        return callerNumber;
    }

    public void setCallerNumber(String callerNumber) {
        this.callerNumber = callerNumber;
    }

    public String getCalleeNumber() {
        return calleeNumber;
    }

    public void setCalleeNumber(String calleeNumber) {
        this.calleeNumber = calleeNumber;
    }

    public Instant getCallStartedAt() {
        return callStartedAt;
    }

    public void setCallStartedAt(Instant callStartedAt) {
        this.callStartedAt = callStartedAt;
    }

    public Double getTranscriptConfidence() {
        return transcriptConfidence;
    }

    public void setTranscriptConfidence(Double transcriptConfidence) {
        this.transcriptConfidence = transcriptConfidence;
    }

    public Double getSpeechSec() {
        return speechSec;
    }

    public void setSpeechSec(Double speechSec) {
        this.speechSec = speechSec;
    }

    public String getAlertSummary() {
        return alertSummary;
    }

    public void setAlertSummary(String alertSummary) {
        this.alertSummary = alertSummary;
    }

    public String getLlmReview() {
        return llmReview;
    }

    public void setLlmReview(String llmReview) {
        this.llmReview = llmReview;
    }
}
