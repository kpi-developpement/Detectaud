package com.kyntus.detectaud.model;

import jakarta.persistence.*;
import java.time.Instant;

@Entity
@Table(name = "nas_settings")
public class NasSettingsEntity {

    @Id
    private Long id = 1L;

    @Column(nullable = false, length = 16)
    private String mode = "SMB"; // SMB or LOCAL

    @Column(nullable = false, length = 255)
    private String host = "nas.kyntus.fr";

    @Column(nullable = false)
    private int port = 445;

    @Column(nullable = false, length = 255)
    private String shareName = "Enregistrement";

    @Column(length = 255)
    private String basePath = "audio_mails";

    @Column(length = 128)
    private String domain = "";

    @Column(length = 128)
    private String username = "IA_Agent";

    @Column(length = 512)
    private String password = "";

    @Column(length = 512)
    private String localFallbackDir = "./data/nas-mirror/audio_mails";

    @Column(nullable = false)
    private boolean autoFallbackLocal = true;

    @Column(nullable = false)
    private boolean dailyScanEnabled = true;

    @Column(nullable = false, length = 8)
    private String dailyScanTime = "02:00"; // HH:mm (24h)

    @Column(length = 16)
    private String lastAutoScanDate; // YYYY-MM-DD

    private Instant updatedAt = Instant.now();

    public Long getId() {
        return id;
    }

    public void setId(Long id) {
        this.id = id;
    }

    public String getMode() {
        return mode;
    }

    public void setMode(String mode) {
        this.mode = mode;
    }

    public String getHost() {
        return host;
    }

    public void setHost(String host) {
        this.host = host;
    }

    public int getPort() {
        return port;
    }

    public void setPort(int port) {
        this.port = port;
    }

    public String getShareName() {
        return shareName;
    }

    public void setShareName(String shareName) {
        this.shareName = shareName;
    }

    public String getBasePath() {
        return basePath;
    }

    public void setBasePath(String basePath) {
        this.basePath = basePath;
    }

    public String getDomain() {
        return domain;
    }

    public void setDomain(String domain) {
        this.domain = domain;
    }

    public String getUsername() {
        return username;
    }

    public void setUsername(String username) {
        this.username = username;
    }

    public String getPassword() {
        return password;
    }

    public void setPassword(String password) {
        this.password = password;
    }

    public String getLocalFallbackDir() {
        return localFallbackDir;
    }

    public void setLocalFallbackDir(String localFallbackDir) {
        this.localFallbackDir = localFallbackDir;
    }

    public boolean isAutoFallbackLocal() {
        return autoFallbackLocal;
    }

    public void setAutoFallbackLocal(boolean autoFallbackLocal) {
        this.autoFallbackLocal = autoFallbackLocal;
    }

    public boolean isDailyScanEnabled() {
        return dailyScanEnabled;
    }

    public void setDailyScanEnabled(boolean dailyScanEnabled) {
        this.dailyScanEnabled = dailyScanEnabled;
    }

    public String getDailyScanTime() {
        return dailyScanTime;
    }

    public void setDailyScanTime(String dailyScanTime) {
        this.dailyScanTime = dailyScanTime;
    }

    public String getLastAutoScanDate() {
        return lastAutoScanDate;
    }

    public void setLastAutoScanDate(String lastAutoScanDate) {
        this.lastAutoScanDate = lastAutoScanDate;
    }

    public Instant getUpdatedAt() {
        return updatedAt;
    }

    public void setUpdatedAt(Instant updatedAt) {
        this.updatedAt = updatedAt;
    }
}
