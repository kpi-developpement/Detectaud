package com.kyntus.detectaud.model;

import jakarta.persistence.*;
import java.time.Instant;

@Entity
@Table(name = "scan_jobs")
public class ScanJob {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(nullable = false, length = 32)
    private String triggerType; // SCHEDULED_DAILY, MANUAL

    @Column(length = 64)
    private String targetDateFolder; // ALL, DAILY_RECENT, or YYYY-MM-DD

    @Column(length = 32)
    private String sourceUsed; // NAS_SMB, LOCAL_MIRROR

    @Column(nullable = false, length = 32)
    private String status; // RUNNING, COMPLETED, FAILED

    private int totalDiscovered;
    private int newlyAnalyzed;
    private int skippedExisting;
    private int fraudFound;

    @Column(columnDefinition = "TEXT")
    private String message;

    @Column(nullable = false)
    private Instant startedAt = Instant.now();

    private Instant finishedAt;

    public Long getId() {
        return id;
    }

    public void setId(Long id) {
        this.id = id;
    }

    public String getTriggerType() {
        return triggerType;
    }

    public void setTriggerType(String triggerType) {
        this.triggerType = triggerType;
    }

    public String getTargetDateFolder() {
        return targetDateFolder;
    }

    public void setTargetDateFolder(String targetDateFolder) {
        this.targetDateFolder = targetDateFolder;
    }

    public String getSourceUsed() {
        return sourceUsed;
    }

    public void setSourceUsed(String sourceUsed) {
        this.sourceUsed = sourceUsed;
    }

    public String getStatus() {
        return status;
    }

    public void setStatus(String status) {
        this.status = status;
    }

    public int getTotalDiscovered() {
        return totalDiscovered;
    }

    public void setTotalDiscovered(int totalDiscovered) {
        this.totalDiscovered = totalDiscovered;
    }

    public int getNewlyAnalyzed() {
        return newlyAnalyzed;
    }

    public void setNewlyAnalyzed(int newlyAnalyzed) {
        this.newlyAnalyzed = newlyAnalyzed;
    }

    public int getSkippedExisting() {
        return skippedExisting;
    }

    public void setSkippedExisting(int skippedExisting) {
        this.skippedExisting = skippedExisting;
    }

    public int getFraudFound() {
        return fraudFound;
    }

    public void setFraudFound(int fraudFound) {
        this.fraudFound = fraudFound;
    }

    public String getMessage() {
        return message;
    }

    public void setMessage(String message) {
        this.message = message;
    }

    public Instant getStartedAt() {
        return startedAt;
    }

    public void setStartedAt(Instant startedAt) {
        this.startedAt = startedAt;
    }

    public Instant getFinishedAt() {
        return finishedAt;
    }

    public void setFinishedAt(Instant finishedAt) {
        this.finishedAt = finishedAt;
    }
}
