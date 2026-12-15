package com.kyntus.detectaud.service;

import com.kyntus.detectaud.model.AudioRecording;
import com.kyntus.detectaud.repository.AudioRecordingRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;

import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * Lifecycle of the local audio cache. Audio always stays on the NAS, so a purged file is simply
 * downloaded again when an auditor wants to listen to it.
 *  - clean / silent / failed calls: removed after {@code clean-days}
 *  - flagged or qualified calls: kept {@code alert-days} (0 = forever)
 *  - if the cache is still above {@code max-gb}, oldest files go first, clean ones before alerts
 */
@Service
public class AudioCacheService {

    private static final Logger log = LoggerFactory.getLogger(AudioCacheService.class);

    private final RecordingQueryService queries;
    private final AudioRecordingRepository repo;
    private final SmbNasService smbNasService;

    @Value("${detectaud.cache.clean-days:7}")
    private int cleanDays;

    @Value("${detectaud.cache.alert-days:0}")
    private int alertDays;

    @Value("${detectaud.cache.max-gb:0}")
    private double maxGb;

    public AudioCacheService(RecordingQueryService queries, AudioRecordingRepository repo, SmbNasService smbNasService) {
        this.queries = queries;
        this.repo = repo;
        this.smbNasService = smbNasService;
    }

    @Scheduled(cron = "${detectaud.cache.purge-cron:0 40 3 * * *}")
    public void scheduledPurge() {
        Map<String, Object> r = purge();
        log.info("Purge du cache audio : {}", r);
    }

    public synchronized Map<String, Object> purge() {
        List<Object[]> rows = queries.cachedFilesForPurge(cleanDays, alertDays);
        long total = 0;
        for (Object[] r : rows) total += (Long) r[2];
        long cap = maxGb > 0 ? (long) (maxGb * 1024 * 1024 * 1024) : Long.MAX_VALUE;
        int removed = 0;
        long freed = 0;
        for (Object[] r : rows) {
            boolean expired = (Boolean) r[4];
            if (!expired && total <= cap) continue;
            long size = (Long) r[2];
            try {
                Files.deleteIfExists(Paths.get((String) r[1]));
            } catch (Exception ex) {
                log.debug("Suppression impossible {} : {}", r[1], ex.getMessage());
                continue;
            }
            queries.clearCachePath((Long) r[0]);
            total -= size;
            freed += size;
            removed++;
        }
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("removedFiles", removed);
        out.put("freedMb", Math.round(freed / 1024.0 / 1024.0));
        out.put("cachedFiles", rows.size() - removed);
        out.put("cachedMb", Math.round(Math.max(0, total) / 1024.0 / 1024.0));
        out.put("cleanDays", cleanDays);
        out.put("alertDays", alertDays);
        out.put("maxGb", maxGb);
        return out;
    }

    /** Local audio for a recording, downloaded again from the NAS if it was purged. */
    public Path ensureLocal(AudioRecording rec) throws Exception {
        Path audio = rec.getLocalCachePath() != null ? Paths.get(rec.getLocalCachePath()) : null;
        if (audio != null && Files.isRegularFile(audio) && Files.size(audio) > 0) return audio;
        SmbNasService.DiscoveredAudio item = smbNasService.locate(rec)
                .orElseThrow(() -> new IllegalStateException("Fichier source introuvable sur le NAS (" + rec.getRemotePath() + ")."));
        try (SmbNasService.ScanSession session = smbNasService.openScanSession(1)) {
            audio = session.download(item);
        }
        rec.setLocalCachePath(audio.toString());
        repo.save(rec);
        return audio;
    }
}
