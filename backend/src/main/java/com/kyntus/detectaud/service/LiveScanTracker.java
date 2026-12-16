package com.kyntus.detectaud.service;

import org.springframework.stereotype.Component;

import java.time.Instant;
import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.Deque;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

/**
 * In-memory view of the scan that is running right now: which files are being analyzed,
 * progress per folder and the latest results. Read by GET /api/scans/live.
 */
@Component
public class LiveScanTracker {

    public static final class FolderProgress {
        public final String dateFolder;
        public int found;
        public int skipped;
        public int analyzed;
        public int fraud;
        public int noSpeech;
        public int errors;
        public boolean listed;

        FolderProgress(String dateFolder) {
            this.dateFolder = dateFolder;
        }
    }

    public record InFlight(String fileName, String dateFolder, long sizeBytes, Instant startedAt) {}

    public record Done(Long id, String fileName, String dateFolder, String verdict, int riskScore,
                       Double durationSec, long tookMs, Instant at) {}

    private final Map<String, FolderProgress> folders = new LinkedHashMap<>();
    private final Map<String, InFlight> inFlight = new ConcurrentHashMap<>();
    private final Deque<Done> recent = new ArrayDeque<>();
    private volatile Long jobId;
    private volatile String currentFolder;
    private volatile Instant startedAt;
    /** Non-null while the scan waits for the AI service / NAS to come back. */
    private volatile String paused;

    public synchronized void start(Long jobId) {
        this.jobId = jobId;
        this.startedAt = Instant.now();
        this.currentFolder = null;
        this.paused = null;
        folders.clear();
        inFlight.clear();
        recent.clear();
    }

    public void paused(String note) {
        this.paused = note;
    }

    /** A file given up because of an outage: it is not counted, the next scan takes it again. */
    public void abandon(String remotePath) {
        inFlight.remove(remotePath);
    }

    public synchronized void listing(String folder) {
        currentFolder = folder;
        folders.computeIfAbsent(folder, FolderProgress::new);
    }

    public synchronized void listed(String folder, int found) {
        FolderProgress p = folders.computeIfAbsent(folder, FolderProgress::new);
        p.found += found;
        p.listed = true;
    }

    public synchronized void skipped(String folder) {
        folders.computeIfAbsent(folder, FolderProgress::new).skipped++;
    }

    public void begin(String remotePath, String fileName, String folder, long size) {
        inFlight.put(remotePath, new InFlight(fileName, folder, size, Instant.now()));
    }

    public synchronized void finish(String remotePath, Long id, String fileName, String folder,
                                    String verdict, int risk, Double durationSec, boolean fraud) {
        InFlight f = inFlight.remove(remotePath);
        long took = f == null ? 0 : Instant.now().toEpochMilli() - f.startedAt().toEpochMilli();
        FolderProgress p = folders.computeIfAbsent(folder, FolderProgress::new);
        if ("ERROR".equals(verdict)) p.errors++;
        else p.analyzed++;
        if (fraud) p.fraud++;
        if ("NO_SPEECH".equals(verdict)) p.noSpeech++;
        recent.addFirst(new Done(id, fileName, folder, verdict, risk, durationSec, took, Instant.now()));
        while (recent.size() > 25) recent.removeLast();
    }

    public synchronized Map<String, Object> snapshot(boolean running) {
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("running", running);
        out.put("jobId", jobId);
        out.put("startedAt", startedAt);
        out.put("currentFolder", currentFolder);
        out.put("paused", paused);
        List<InFlight> now = new ArrayList<>(inFlight.values());
        now.sort(Comparator.comparing(InFlight::startedAt));
        out.put("inFlight", now);
        List<FolderProgress> fp = new ArrayList<>(folders.values());
        fp.sort(Comparator.comparing((FolderProgress x) -> x.dateFolder).reversed());
        out.put("folders", fp);
        out.put("recent", new ArrayList<>(recent));
        return out;
    }
}
