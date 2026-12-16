package com.kyntus.detectaud.service;

import com.hierynomus.msdtyp.AccessMask;
import com.hierynomus.msfscc.FileAttributes;
import com.hierynomus.msfscc.fileinformation.FileIdBothDirectoryInformation;
import com.hierynomus.mssmb2.SMB2CreateDisposition;
import com.hierynomus.mssmb2.SMB2ShareAccess;
import com.hierynomus.mserref.NtStatus;
import com.hierynomus.mssmb2.SMBApiException;
import com.hierynomus.mssmb2.SMB2Dialect;
import com.hierynomus.protocol.commons.EnumWithValue;
import com.hierynomus.smbj.SMBClient;
import com.hierynomus.smbj.SmbConfig;
import com.hierynomus.smbj.auth.AuthenticationContext;
import com.hierynomus.smbj.connection.Connection;
import com.hierynomus.smbj.session.Session;
import com.hierynomus.smbj.share.DiskShare;
import com.kyntus.detectaud.model.NasSettingsEntity;
import com.kyntus.detectaud.repository.NasSettingsRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

import java.io.IOException;
import java.io.InputStream;
import java.nio.file.*;
import java.time.Instant;
import java.util.*;
import java.util.concurrent.TimeUnit;
import java.util.stream.Stream;

@Service
public class SmbNasService {

    private static final Logger log = LoggerFactory.getLogger(SmbNasService.class);

    private static final Set<String> AUDIO_EXTENSIONS = Set.of(
            ".wav", ".mp3", ".m4a", ".ogg", ".flac", ".aac", ".opus", ".wma"
    );

    private final NasSettingsRepository settingsRepo;

    @Value("${detectaud.audio-cache-dir:./data/audio-cache}")
    private String audioCacheDir;

    public SmbNasService(NasSettingsRepository settingsRepo) {
        this.settingsRepo = settingsRepo;
    }

    public record DiscoveredAudio(
            String fileName,
            String dateFolder,
            String remotePath,
            String sourceType,
            long fileSizeBytes,
            Instant lastModified,
            String smbInternalPath,
            Path localSourcePath
    ) {}

    public record NasDiscoveryResult(
            String sourceUsed,
            String note,
            List<DiscoveredAudio> files
    ) {}

    public NasSettingsEntity getSettings() {
        return settingsRepo.findById(1L).orElseGet(() -> settingsRepo.save(new NasSettingsEntity()));
    }

    public Map<String, Object> testConnection() {
        NasSettingsEntity s = getSettings();
        Map<String, Object> result = new LinkedHashMap<>();
        String uncPath = "\\\\" + s.getHost() + "\\" + s.getShareName()
                + (s.getBasePath() != null && !s.getBasePath().isBlank() ? "\\" + s.getBasePath() : "");
        result.put("uncPath", uncPath);
        result.put("configuredMode", s.getMode());
        result.put("username", s.getUsername());

        if ("SMB".equalsIgnoreCase(s.getMode())) {
            try {
                List<String> folders = listSmbDateFolders(s);
                result.put("smbReachable", true);
                result.put("activeSource", "NAS_SMB");
                result.put("foldersCount", folders.size());
                result.put("sampleFolders", folders.stream().limit(15).toList());
                result.put("message", "Connexion SMB réussie vers " + uncPath + " (" + folders.size() + " dossiers détectés).");
                return result;
            } catch (Exception ex) {
                result.put("smbReachable", false);
                result.put("smbError", ex.getMessage());
                result.put("smbNetworkIssue", ex instanceof SmbStageException se && se.networkIssue);
                if (!s.isAutoFallbackLocal()) {
                    result.put("activeSource", "NONE");
                    result.put("message", "Échec connexion SMB vers " + uncPath + " : " + ex.getMessage());
                    return result;
                }
            }
        }

        // Local mirror check
        List<String> localFolders = listLocalDateFolders(s);
        result.put("localFallbackDir", s.getLocalFallbackDir());
        result.put("localMirrorReady", Files.isDirectory(Paths.get(s.getLocalFallbackDir())));
        result.put("activeSource", "LOCAL_MIRROR");
        result.put("foldersCount", localFolders.size());
        result.put("sampleFolders", localFolders.stream().limit(15).toList());
        if ("SMB".equalsIgnoreCase(s.getMode())) {
            boolean networkIssue = Boolean.TRUE.equals(result.get("smbNetworkIssue"));
            String reason = networkIssue
                    ? "NAS SMB (" + s.getHost() + ") injoignable sur le réseau (VPN/pare-feu ?)"
                    : "NAS SMB (" + s.getHost() + ") joignable mais accès refusé — vérifier identifiants/droits ci-dessous";
            result.put("message", reason + " — bascule active sur le répertoire miroir local (" + localFolders.size() + " dossiers).");
        } else {
            result.put("message", "Mode Répertoire Local actif (" + localFolders.size() + " dossiers détectés).");
        }
        return result;
    }

    public Map<String, Object> listFoldersOverview() {
        NasSettingsEntity s = getSettings();
        Map<String, Object> out = new LinkedHashMap<>();
        if ("SMB".equalsIgnoreCase(s.getMode())) {
            try {
                List<String> smbFolders = listSmbDateFolders(s);
                out.put("source", "NAS_SMB");
                out.put("folders", smbFolders);
                return out;
            } catch (Exception ex) {
                log.debug("SMB list folders unavailable ({}), checking local fallback.", ex.getMessage());
                if (!s.isAutoFallbackLocal()) {
                    out.put("source", "NAS_SMB_ERROR");
                    out.put("error", ex.getMessage());
                    out.put("folders", List.of());
                    return out;
                }
            }
        }
        out.put("source", "LOCAL_MIRROR");
        out.put("folders", listLocalDateFolders(s));
        return out;
    }

    public NasDiscoveryResult discoverFiles(Set<String> filterDateFolders) throws IOException {
        NasSettingsEntity s = getSettings();
        if ("SMB".equalsIgnoreCase(s.getMode())) {
            try {
                List<DiscoveredAudio> smbFiles = discoverSmbAudioFiles(s, filterDateFolders);
                return new NasDiscoveryResult(
                        "NAS_SMB",
                        "Scan SMB direct sur \\\\" + s.getHost() + "\\" + s.getShareName(),
                        smbFiles
                );
            } catch (Exception ex) {
                log.warn("SMB discovery failed on {}: {}", s.getHost(), ex.getMessage());
                if (!s.isAutoFallbackLocal()) {
                    throw new IOException("Connexion SMB impossible vers \\\\" + s.getHost() + "\\" + s.getShareName() + " : " + ex.getMessage(), ex);
                }
                List<DiscoveredAudio> fallbackFiles = discoverLocalAudioFiles(s, filterDateFolders);
                return new NasDiscoveryResult(
                        "LOCAL_MIRROR",
                        "NAS SMB injoignable (" + ex.getMessage() + ") — scan exécuté sur le miroir local",
                        fallbackFiles
                );
            }
        }

        List<DiscoveredAudio> localFiles = discoverLocalAudioFiles(s, filterDateFolders);
        return new NasDiscoveryResult("LOCAL_MIRROR", "Scan exécuté sur le dossier local configuré", localFiles);
    }

    public Path materializeToCache(DiscoveredAudio item) throws IOException {
        Path target = cacheTarget(item);
        if (isCached(target, item)) return target;
        if ("NAS_SMB".equals(item.sourceType())) {
            try (SmbHandle h = openShare(getSettings())) {
                copyFromShare(h.share, item, target);
            }
        } else {
            Files.copy(item.localSourcePath(), target, StandardCopyOption.REPLACE_EXISTING);
        }
        return target;
    }

    private Path cacheTarget(DiscoveredAudio item) throws IOException {
        Path cacheRoot = Paths.get(audioCacheDir).toAbsolutePath().normalize();
        Path folderDir = cacheRoot.resolve(sanitizeSegment(item.dateFolder()));
        Files.createDirectories(folderDir);
        return folderDir.resolve(sanitizeSegment(item.fileName()));
    }

    private static boolean isCached(Path target, DiscoveredAudio item) throws IOException {
        return Files.isRegularFile(target) && Files.size(target) > 0 && Files.size(target) == item.fileSizeBytes();
    }

    private static void copyFromShare(DiskShare share, DiscoveredAudio item, Path target) throws IOException {
        Path tmp = target.resolveSibling(target.getFileName() + ".part");
        try (com.hierynomus.smbj.share.File remoteFile = share.openFile(
                item.smbInternalPath(),
                EnumSet.of(AccessMask.GENERIC_READ),
                null,
                SMB2ShareAccess.ALL,
                SMB2CreateDisposition.FILE_OPEN,
                null);
             InputStream is = remoteFile.getInputStream()) {
            Files.copy(is, tmp, StandardCopyOption.REPLACE_EXISTING);
        }
        Files.move(tmp, target, StandardCopyOption.REPLACE_EXISTING);
    }

    /**
     * Long-lived access to the NAS for one scan: lists date folders once, then lists folders
     * and downloads files on a small pool of SMB sessions (one per worker thread) instead of
     * opening a brand-new connection for every single audio file.
     */
    public final class ScanSession implements AutoCloseable {
        private final NasSettingsEntity s;
        private final String source;
        private final String note;
        private final List<String> folders;
        private final List<DiscoveredAudio> rootFiles;
        private final int maxHandles;
        private final java.util.concurrent.BlockingQueue<SmbHandle> idle = new java.util.concurrent.LinkedBlockingQueue<>();
        private final List<SmbHandle> created = Collections.synchronizedList(new ArrayList<>());

        private ScanSession(NasSettingsEntity s, String source, String note, List<String> folders,
                            List<DiscoveredAudio> rootFiles, SmbHandle first, int maxHandles) {
            this.s = s; this.source = source; this.note = note; this.folders = folders;
            this.rootFiles = rootFiles; this.maxHandles = Math.max(1, maxHandles);
            if (first != null) { created.add(first); idle.add(first); }
        }

        public String source() { return source; }
        public String note() { return note; }
        /** Date folders, newest first. */
        public List<String> folders() { return folders; }
        public List<DiscoveredAudio> rootFiles() { return rootFiles; }

        public List<DiscoveredAudio> listFolder(String folder) throws IOException {
            if (!"NAS_SMB".equals(source)) {
                return discoverLocalAudioFiles(s, Set.of(folder));
            }
            SmbHandle h = borrow();
            boolean ok = false;
            try {
                String base = normalizeSmbPath(s.getBasePath());
                String path = base.isEmpty() ? folder : base + "\\" + folder;
                List<DiscoveredAudio> out = new ArrayList<>();
                collectSmbFilesRecursive(h.share, s, folder, path, out, 0);
                ok = true;
                return out;
            } catch (RuntimeException ex) {
                throw new IOException("Listing SMB du dossier '" + folder + "' échoué : " + describe(ex), ex);
            } finally {
                giveBack(h, ok);
            }
        }

        public Path download(DiscoveredAudio item) throws IOException {
            Path target = cacheTarget(item);
            if (isCached(target, item)) return target;
            if (!"NAS_SMB".equals(item.sourceType())) {
                Files.copy(item.localSourcePath(), target, StandardCopyOption.REPLACE_EXISTING);
                return target;
            }
            SmbHandle h;
            try {
                h = borrow();
            } catch (IOException ex) {
                throw new ServiceDownException("NAS", "NAS injoignable : " + describe(ex), ex);
            }
            boolean ok = false;
            try {
                copyFromShare(h.share, item, target);
                ok = true;
                return target;
            } catch (RuntimeException ex) {
                String why = describe(ex);
                if (isFileLevelError(why)) {
                    throw new IOException("Téléchargement SMB échoué : " + why, ex);
                }
                // connection dropped / timed out: the NAS is the problem, not this file
                throw new ServiceDownException("NAS", "Connexion NAS perdue : " + why, ex);
            } catch (IOException ex) {
                if (String.valueOf(ex.getMessage()).contains("No space left")) {
                    throw new ServiceDownException("Disque", "Disque du serveur plein (cache audio)", ex);
                }
                throw ex;
            } finally {
                giveBack(h, ok);
            }
        }

        private SmbHandle borrow() throws IOException {
            SmbHandle h = idle.poll();
            if (h != null) return h;
            synchronized (created) {
                if (created.size() < maxHandles) {
                    SmbHandle fresh = openShare(s);
                    created.add(fresh);
                    return fresh;
                }
            }
            try {
                return idle.take();
            } catch (InterruptedException ie) {
                Thread.currentThread().interrupt();
                throw new IOException("Scan interrompu", ie);
            }
        }

        /** A handle that failed at transport level is dropped; the next borrow opens a fresh one. */
        private void giveBack(SmbHandle h, boolean healthy) {
            boolean alive = healthy || (h.connection != null && h.connection.isConnected());
            if (alive) {
                idle.add(h);
            } else {
                created.remove(h);
                h.close();
            }
        }

        @Override
        public void close() {
            synchronized (created) {
                for (SmbHandle h : created) h.close();
                created.clear();
            }
            idle.clear();
        }
    }

    /**
     * Rebuilds where a stored recording lives on the NAS (or local mirror) from its remotePath,
     * so it can be downloaded again for a re-analysis.
     */
    public Optional<DiscoveredAudio> locate(com.kyntus.detectaud.model.AudioRecording r) {
        String remote = r.getRemotePath();
        if (remote == null) return Optional.empty();
        long size = r.getFileSizeBytes() != null ? r.getFileSizeBytes() : -1;
        Instant mtime = r.getFileLastModified() != null ? r.getFileLastModified() : Instant.now();
        if (remote.startsWith("smb://")) {
            // smb://host/share/a/b/file.mp3 -> a\b\file.mp3
            String rest = remote.substring("smb://".length());
            String[] parts = rest.split("/", 3);
            if (parts.length < 3) return Optional.empty();
            return Optional.of(new DiscoveredAudio(r.getFileName(), r.getDateFolder(), remote, "NAS_SMB",
                    size, mtime, parts[2].replace('/', '\\'), null));
        }
        if (remote.startsWith("local://audio_mails/")) {
            Path root = Paths.get(getSettings().getLocalFallbackDir()).toAbsolutePath().normalize();
            Path file = root.resolve(remote.substring("local://audio_mails/".length())).normalize();
            if (!file.startsWith(root)) return Optional.empty();
            return Optional.of(new DiscoveredAudio(r.getFileName(), r.getDateFolder(), remote, "LOCAL_MIRROR",
                    size, mtime, null, file));
        }
        return Optional.empty();
    }

    public ScanSession openScanSession(int parallelism) throws IOException {
        NasSettingsEntity s = getSettings();
        if ("SMB".equalsIgnoreCase(s.getMode())) {
            try {
                SmbHandle first = openShare(s);
                String base = normalizeSmbPath(s.getBasePath());
                List<String> folders = new ArrayList<>();
                List<DiscoveredAudio> rootFiles = new ArrayList<>();
                for (FileIdBothDirectoryInformation e : first.baseListing) {
                    String name = e.getFileName();
                    if (".".equals(name) || "..".equals(name)) continue;
                    if (EnumWithValue.EnumUtils.isSet(e.getFileAttributes(), FileAttributes.FILE_ATTRIBUTE_DIRECTORY)) {
                        folders.add(name);
                    } else if (isAudioFile(name)) {
                        String entryPath = base.isEmpty() ? name : base + "\\" + name;
                        Instant mtime = e.getChangeTime() != null ? e.getChangeTime().toInstant() : Instant.now();
                        rootFiles.add(new DiscoveredAudio(name, "ROOT",
                                String.format("smb://%s/%s/%s", s.getHost(), s.getShareName(), entryPath.replace('\\', '/')),
                                "NAS_SMB", e.getEndOfFile(), mtime, entryPath, null));
                    }
                }
                folders.sort(Comparator.reverseOrder());
                return new ScanSession(s, "NAS_SMB", "Scan SMB direct sur \\\\" + s.getHost() + "\\" + s.getShareName()
                        + " (" + first.strategy + ")", folders, rootFiles, first, parallelism);
            } catch (IOException ex) {
                log.warn("SMB scan session failed on {}: {}", s.getHost(), ex.getMessage());
                if (!s.isAutoFallbackLocal()) {
                    throw new IOException("Connexion SMB impossible vers \\\\" + s.getHost() + "\\" + s.getShareName() + " : " + ex.getMessage(), ex);
                }
                return new ScanSession(s, "LOCAL_MIRROR", "NAS SMB injoignable (" + ex.getMessage() + ") — scan exécuté sur le miroir local",
                        listLocalDateFolders(s), List.of(), null, parallelism);
            }
        }
        return new ScanSession(s, "LOCAL_MIRROR", "Scan exécuté sur le dossier local configuré",
                listLocalDateFolders(s), List.of(), null, parallelism);
    }

    private List<String> listSmbDateFolders(NasSettingsEntity s) throws IOException {
        List<String> folders = new ArrayList<>();
        try (SmbHandle h = openShare(s)) {
            for (FileIdBothDirectoryInformation info : h.baseListing) {
                String name = info.getFileName();
                if (".".equals(name) || "..".equals(name)) continue;
                boolean isDir = EnumWithValue.EnumUtils.isSet(
                        info.getFileAttributes(), FileAttributes.FILE_ATTRIBUTE_DIRECTORY
                );
                if (isDir) {
                    folders.add(name);
                }
            }
        }
        folders.sort(Comparator.reverseOrder());
        return folders;
    }

    private List<DiscoveredAudio> discoverSmbAudioFiles(NasSettingsEntity s, Set<String> filterDateFolders) throws IOException {
        List<DiscoveredAudio> discovered = new ArrayList<>();
        try (SmbHandle h = openShare(s)) {
            DiskShare share = h.share;
            String base = normalizeSmbPath(s.getBasePath());
            for (FileIdBothDirectoryInformation entry : h.baseListing) {
                String name = entry.getFileName();
                if (".".equals(name) || "..".equals(name)) continue;
                boolean isDir = EnumWithValue.EnumUtils.isSet(
                        entry.getFileAttributes(), FileAttributes.FILE_ATTRIBUTE_DIRECTORY
                );
                String entryPath = base.isEmpty() ? name : base + "\\" + name;

                if (isDir) {
                    if (filterDateFolders != null && !filterDateFolders.isEmpty() && !filterDateFolders.contains(name)) {
                        continue;
                    }
                    try {
                        collectSmbFilesRecursive(share, s, name, entryPath, discovered, 0);
                    } catch (Exception folderEx) {
                        log.warn("SMB [{}] : lecture du dossier '{}' échouée ({}), dossier ignoré pour ce scan.",
                                h.strategy, entryPath, describe(folderEx));
                    }
                } else if (isAudioFile(name) && (filterDateFolders == null || filterDateFolders.isEmpty())) {
                    Instant mtime = entry.getChangeTime() != null ? entry.getChangeTime().toInstant() : Instant.now();
                    String remoteUri = String.format("smb://%s/%s/%s", s.getHost(), s.getShareName(), entryPath.replace('\\', '/'));
                    discovered.add(new DiscoveredAudio(
                            name, "ROOT", remoteUri, "NAS_SMB",
                            entry.getEndOfFile(), mtime, entryPath, null
                    ));
                }
            }
        }
        return discovered;
    }

    private void collectSmbFilesRecursive(
            DiskShare share,
            NasSettingsEntity s,
            String topDateFolder,
            String currentSmbDir,
            List<DiscoveredAudio> out,
            int depth
    ) {
        if (depth > 4) return;
        for (FileIdBothDirectoryInformation item : share.list(currentSmbDir)) {
            String name = item.getFileName();
            if (".".equals(name) || "..".equals(name)) continue;
            boolean isDir = EnumWithValue.EnumUtils.isSet(
                    item.getFileAttributes(), FileAttributes.FILE_ATTRIBUTE_DIRECTORY
            );
            String childPath = currentSmbDir + "\\" + name;
            if (isDir) {
                collectSmbFilesRecursive(share, s, topDateFolder, childPath, out, depth + 1);
            } else if (isAudioFile(name)) {
                Instant mtime = item.getChangeTime() != null ? item.getChangeTime().toInstant() : Instant.now();
                String remoteUri = String.format("smb://%s/%s/%s", s.getHost(), s.getShareName(), childPath.replace('\\', '/'));
                out.add(new DiscoveredAudio(
                        name, topDateFolder, remoteUri, "NAS_SMB",
                        item.getEndOfFile(), mtime, childPath, null
                ));
            }
        }
    }

    private List<String> listLocalDateFolders(NasSettingsEntity s) {
        Path root = Paths.get(s.getLocalFallbackDir()).toAbsolutePath().normalize();
        if (!Files.isDirectory(root)) {
            return List.of();
        }
        try (Stream<Path> stream = Files.list(root)) {
            return stream
                    .filter(Files::isDirectory)
                    .map(p -> p.getFileName().toString())
                    .sorted(Comparator.reverseOrder())
                    .toList();
        } catch (IOException e) {
            return List.of();
        }
    }

    private List<DiscoveredAudio> discoverLocalAudioFiles(NasSettingsEntity s, Set<String> filterDateFolders) throws IOException {
        Path root = Paths.get(s.getLocalFallbackDir()).toAbsolutePath().normalize();
        Files.createDirectories(root);
        List<DiscoveredAudio> out = new ArrayList<>();

        try (Stream<Path> entries = Files.list(root)) {
            for (Path entry : entries.toList()) {
                String name = entry.getFileName().toString();
                if (Files.isDirectory(entry)) {
                    if (filterDateFolders != null && !filterDateFolders.isEmpty() && !filterDateFolders.contains(name)) {
                        continue;
                    }
                    try (Stream<Path> walk = Files.walk(entry, 4)) {
                        for (Path file : walk.filter(Files::isRegularFile).toList()) {
                            String fn = file.getFileName().toString();
                            if (isAudioFile(fn)) {
                                String rel = root.relativize(file).toString().replace('\\', '/');
                                out.add(new DiscoveredAudio(
                                        fn,
                                        name,
                                        "local://audio_mails/" + rel,
                                        "LOCAL_MIRROR",
                                        Files.size(file),
                                        Files.getLastModifiedTime(file).toInstant(),
                                        null,
                                        file
                                ));
                            }
                        }
                    }
                } else if (Files.isRegularFile(entry) && isAudioFile(name)
                        && (filterDateFolders == null || filterDateFolders.isEmpty())) {
                    out.add(new DiscoveredAudio(
                            name,
                            "ROOT",
                            "local://audio_mails/" + name,
                            "LOCAL_MIRROR",
                            Files.size(entry),
                            Files.getLastModifiedTime(entry).toInstant(),
                            null,
                            entry
                    ));
                }
            }
        }
        return out;
    }

    /** Error raised at a precise SMB stage with an actionable French message. */
    static final class SmbStageException extends IOException {
        final boolean networkIssue;
        boolean shareAccessDenied;
        boolean retryable;
        SmbStageException(String msg, boolean networkIssue, Throwable cause) {
            super(msg, cause);
            this.networkIssue = networkIssue;
        }
    }

    /**
     * Accepts "user", "DOMAINE\\user" or "user@domaine". An explicit domain field wins.
     */
    private AuthenticationContext buildAuth(NasSettingsEntity s) throws SmbStageException {
        String user = s.getUsername() == null ? "" : s.getUsername().trim();
        String domain = s.getDomain() == null ? "" : s.getDomain().trim();
        int bs = user.indexOf('\\');
        int at = user.indexOf('@');
        if (bs > 0) {
            if (domain.isEmpty()) domain = user.substring(0, bs);
            user = user.substring(bs + 1);
        } else if (at > 0) {
            if (domain.isEmpty()) domain = user.substring(at + 1);
            user = user.substring(0, at);
        }
        if (".".equals(domain)) domain = ""; // ".\\user" (compte local) non supporté en NTLM : domaine vide
        String pwd = s.getPassword() == null ? "" : s.getPassword();
        if (user.isEmpty()) {
            throw new SmbStageException("Aucun utilisateur SMB configuré (NAS_USERNAME).", false, null);
        }
        if (pwd.isEmpty()) {
            throw new SmbStageException("Mot de passe SMB vide pour '" + user
                    + "' : renseignez NAS_PASSWORD dans .env (ou via Paramètres) puis relancez le backend.", false, null);
        }
        return new AuthenticationContext(user, pwd.toCharArray(), domain);
    }

    private Connection connectChecked(SMBClient client, NasSettingsEntity s) throws SmbStageException {
        try {
            return client.connect(s.getHost(), s.getPort());
        } catch (Exception ex) {
            throw new SmbStageException("Hôte " + s.getHost() + ":" + s.getPort()
                    + " injoignable depuis le serveur Detectaud (VPN, DNS ou pare-feu port 445) : " + ex.getMessage(), true, ex);
        }
    }

    private Session authenticateChecked(Connection connection, AuthenticationContext auth, NasSettingsEntity s) throws SmbStageException {
        String who = (auth.getDomain() == null || auth.getDomain().isEmpty() ? "" : auth.getDomain() + "\\") + auth.getUsername();
        Session session;
        try {
            session = connection.authenticate(auth);
        } catch (SMBApiException ex) {
            NtStatus st = ex.getStatus();
            if (st == NtStatus.STATUS_ACCESS_DENIED) {
                // Serveurs exigeant le chiffrement : refus dès la session pour un client non chiffré
                SmbStageException e = new SmbStageException("Session refusée pour '" + who
                        + "' (ACCESS_DENIED : chiffrement SMB3 exigé ou compte non autorisé sur ce serveur)", false, ex);
                e.retryable = true;
                throw e;
            }
            throw new SmbStageException("Authentification refusée pour '" + who
                    + "' (mot de passe incorrect, compte verrouillé ou domaine manquant — essayez NAS_DOMAIN ou NAS_USERNAME=DOMAINE\\IA_Agent) : "
                    + ex.getMessage(), false, ex);
        } catch (Exception ex) {
            SmbStageException e = new SmbStageException("Le NAS ne répond pas pendant l'authentification de '" + who + "' ("
                    + describe(ex) + ")", false, ex);
            e.retryable = true;
            throw e;
        }
        if (session.getSessionContext().isGuest() || session.getSessionContext().isAnonymous()) {
            try { session.close(); } catch (Exception ignored) { }
            throw new SmbStageException("Le NAS n'a pas reconnu le compte '" + who
                    + "' et l'a connecté en invité/anonyme : identifiants ou domaine incorrects (NAS_DOMAIN / NAS_USERNAME=DOMAINE\\IA_Agent).", false, null);
        }
        return session;
    }

    private DiskShare connectShareChecked(Session session, NasSettingsEntity s) throws SmbStageException {
        String who = session.getAuthenticationContext().getUsername();
        try {
            return (DiskShare) session.connectShare(s.getShareName());
        } catch (SMBApiException ex) {
            NtStatus st = ex.getStatus();
            if (st == NtStatus.STATUS_ACCESS_DENIED) {
                SmbStageException denied = new SmbStageException("Connexion au NAS OK et compte '" + who + "' authentifié, mais ce compte n'a PAS les droits sur le partage \\\\"
                        + s.getHost() + "\\" + s.getShareName()
                        + " : demandez à l'admin NAS d'ajouter '" + who + "' en lecture sur ce partage (permissions de partage ET NTFS). [" + st + "]", false, ex);
                denied.shareAccessDenied = true;
                denied.retryable = true;
                throw denied;
            }
            if (st == NtStatus.STATUS_BAD_NETWORK_NAME) {
                throw new SmbStageException("Le partage '" + s.getShareName() + "' n'existe pas sur " + s.getHost()
                        + " (vérifier NAS_SHARE, sans sous-dossier). [" + st + "]", false, ex);
            }
            SmbStageException e = new SmbStageException("Échec ouverture du partage " + s.getShareName() + " : " + describe(ex), false, ex);
            e.retryable = true;
            throw e;
        } catch (Exception ex) {
            SmbStageException e = new SmbStageException("Échec ouverture du partage " + s.getShareName() + " : " + describe(ex), false, ex);
            e.retryable = true;
            throw e;
        }
    }

    /** Holds every SMB resource needed to work on the share; closes them in reverse order. */
    static final class SmbHandle implements AutoCloseable {
        final SMBClient client;
        final Connection connection;
        final Session session;
        final DiskShare share;
        final String strategy;
        final List<FileIdBothDirectoryInformation> baseListing;
        SmbHandle(SMBClient client, Connection connection, Session session, DiskShare share,
                  String strategy, List<FileIdBothDirectoryInformation> baseListing) {
            this.client = client; this.connection = connection; this.session = session; this.share = share;
            this.strategy = strategy; this.baseListing = baseListing;
        }
        @Override
        public void close() {
            for (AutoCloseable c : new AutoCloseable[]{share, session, connection, client}) {
                if (c == null) continue;
                try { c.close(); } catch (Exception ignored) { }
            }
        }
    }

    /**
     * Opens the configured share. Windows shares with "Chiffrer l'accès aux données" reject
     * unencrypted clients with STATUS_ACCESS_DENIED at tree-connect, so on that error we retry
     * once with SMB3 encryption before reporting a permissions problem.
     */
    /** One way of talking to the NAS: encryption on/off and an optional dialect cap. */
    private record SmbStrategy(String label, boolean encrypt, SMB2Dialect[] dialects) {}

    private static final List<SmbStrategy> STRATEGIES = List.of(
            new SmbStrategy("SMB standard", false, null),
            new SmbStrategy("SMB3 chiffré", true, null),
            new SmbStrategy("SMB 3.0.2 chiffré (AES-CCM)", true, new SMB2Dialect[]{SMB2Dialect.SMB_3_0_2, SMB2Dialect.SMB_3_0}),
            new SmbStrategy("SMB 2.1 (sans chiffrement)", false, new SMB2Dialect[]{SMB2Dialect.SMB_2_1, SMB2Dialect.SMB_2_0_2})
    );

    /**
     * Opens the configured share and proves it is usable by reading the base folder.
     * Tries several strategies: Windows shares with "Chiffrer l'accès aux données" reject
     * unencrypted clients (ACCESS_DENIED), and some servers hang on a given dialect/cipher
     * (TimeoutException). Credential errors stop immediately: retrying would only lock the account.
     */
    /** Last strategy that worked, tried first next time (avoids 4 attempts per downloaded file). */
    private volatile SmbStrategy preferredStrategy;

    private SmbHandle openShare(NasSettingsEntity s) throws SmbStageException {
        List<String> attempts = new ArrayList<>();
        SmbStageException last = null;
        List<SmbStrategy> order = new ArrayList<>(STRATEGIES);
        SmbStrategy preferred = preferredStrategy;
        if (preferred != null) { order.remove(preferred); order.add(0, preferred); }
        for (SmbStrategy st : order) {
            try {
                SmbHandle h = openShare(s, st);
                preferredStrategy = st;
                if (!attempts.isEmpty()) {
                    log.info("Connexion NAS OK via '{}' après échecs : {}", st.label(), attempts);
                }
                return h;
            } catch (SmbStageException ex) {
                if (!ex.retryable) throw ex;
                last = ex;
                attempts.add(st.label() + " → " + ex.getMessage());
                log.warn("Stratégie SMB '{}' échouée : {}", st.label(), ex.getMessage());
            }
        }
        throw new SmbStageException("Toutes les stratégies SMB ont échoué :\n - " + String.join("\n - ", attempts), false, last);
    }

    private SmbHandle openShare(NasSettingsEntity s, SmbStrategy st) throws SmbStageException {
        AuthenticationContext auth = buildAuth(s);
        SMBClient client = new SMBClient(buildSmbConfig(st));
        Connection connection = null;
        Session session = null;
        DiskShare share = null;
        try {
            connection = connectChecked(client, s);
            session = authenticateChecked(connection, auth, s);
            share = connectShareChecked(session, s);
            String base = normalizeSmbPath(s.getBasePath());
            List<FileIdBothDirectoryInformation> listing;
            long t0 = System.currentTimeMillis();
            try {
                if (!base.isEmpty() && !share.folderExists(base)) {
                    throw new SmbStageException("Partage ouvert mais le dossier '" + base + "' est introuvable dans "
                            + s.getShareName() + " (vérifier NAS_BASE_PATH).", false, null);
                }
                // Lecture réelle du dossier de base : prouve que la stratégie tient sur un gros listing
                listing = share.list(base);
            } catch (SmbStageException e) {
                throw e;
            } catch (Exception e) {
                SmbStageException ex = new SmbStageException("Partage ouvert, mais le listing de '" + base + "' a échoué après "
                        + (System.currentTimeMillis() - t0) + " ms (" + describe(e) + ")", false, e);
                ex.retryable = true;
                throw ex;
            }
            log.info("SMB [{}] : {} entrées listées dans '{}' en {} ms.", st.label(), listing.size(), base,
                    System.currentTimeMillis() - t0);
            return new SmbHandle(client, connection, session, share, st.label(), listing);
        } catch (SmbStageException ex) {
            new SmbHandle(client, connection, session, share, st.label(), null).close();
            throw ex;
        }
    }

    /** Unwraps smbj's nested Transport/Execution exceptions into a readable root cause. */
    /** Errors that concern one file (missing, locked, being written) rather than the connection. */
    static boolean isFileLevelError(String description) {
        if (description == null) return false;
        for (String status : new String[]{"STATUS_OBJECT_NAME_NOT_FOUND", "STATUS_OBJECT_PATH_NOT_FOUND",
                "STATUS_SHARING_VIOLATION", "STATUS_FILE_IS_A_DIRECTORY", "STATUS_DELETE_PENDING",
                "STATUS_END_OF_FILE", "STATUS_ACCESS_DENIED", "STATUS_FILE_CLOSED", "STATUS_NO_SUCH_FILE"}) {
            if (description.contains(status)) return true;
        }
        return false;
    }

    private static String describe(Throwable t) {
        Throwable root = t;
        while (root.getCause() != null && root.getCause() != root) root = root.getCause();
        String msg = root.getMessage();
        return root.getClass().getSimpleName() + (msg != null ? ": " + msg : "");
    }

    private SmbConfig buildSmbConfig(SmbStrategy st) {
        SmbConfig.Builder b = SmbConfig.builder()
                .withEncryptData(st.encrypt())
                .withTimeout(30, TimeUnit.SECONDS)
                .withSoTimeout(45, TimeUnit.SECONDS)
                .withMultiProtocolNegotiate(true)
                // Requêtes de 64 Ko = 1 seul crédit SMB : évite les "Timeout expired" quand le serveur
                // (ou le VPN) n'accorde pas assez de crédits pour les gros buffers par défaut (1 Mo).
                .withBufferSize(64 * 1024);
        if (st.dialects() != null) b.withDialects(st.dialects());
        return b.build();
    }

    public static boolean isAudioFile(String filename) {
        if (filename == null) return false;
        String lower = filename.toLowerCase(Locale.ROOT);
        for (String ext : AUDIO_EXTENSIONS) {
            if (lower.endsWith(ext)) return true;
        }
        return false;
    }

    private static String normalizeSmbPath(String raw) {
        if (raw == null) return "";
        String cleaned = raw.trim().replace('/', '\\');
        while (cleaned.startsWith("\\")) cleaned = cleaned.substring(1);
        while (cleaned.endsWith("\\")) cleaned = cleaned.substring(0, cleaned.length() - 1);
        return cleaned;
    }

    private static String sanitizeSegment(String s) {
        if (s == null || s.isBlank()) return "unknown";
        return s.replaceAll("[^A-Za-z0-9._-]", "_");
    }
}
