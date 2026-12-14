package com.kyntus.detectaud.config;

import com.kyntus.detectaud.model.KeywordRule;
import com.kyntus.detectaud.model.NasSettingsEntity;
import com.kyntus.detectaud.repository.KeywordRuleRepository;
import com.kyntus.detectaud.repository.NasSettingsRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.CommandLineRunner;
import org.springframework.stereotype.Component;

import java.text.Normalizer;
import java.util.List;
import java.util.Locale;

@Component
public class InitialDataSeeder implements CommandLineRunner {

    private static final Logger log = LoggerFactory.getLogger(InitialDataSeeder.class);

    public static final List<String> LISTE_1 = List.of(
            "Virement", "Argent", "Cash", "Commission", "Pourboire", "RIB",
            "Contrepartie", "Cadeau", "Arrange", "Arrangement", "Dépanne",
            "Faveur", "Geste", "Deal", "Discret", "Secret", "Efface",
            "Supprime", "WhatsApp", "Perso", "Privé", "Régale", "Réserve",
            "Facturation", "Facebook", "Tinder"
    );

    public static final List<String> LISTE_2 = List.of(
            "Dédommager", "Compenser", "Rétribuer", "Récompenser", "Liquide",
            "Recharge", "Ascenseur", "Gagnant", "Négocier", "Motiver", "Soigner",
            "Convenu", "Promis", "Habitué", "Raccroche", "Ailleurs", "Tracé",
            "Masqué", "Couvrir", "Balancer", "Coincer", "Virer", "Préviens",
            "Privilégie", "Exclusivité", "Indicatif", "Bip", "Pseudo",
            "Antidater", "Falsifier", "Simuler", "Réutiliser", "Photo", "Profil"
    );

    private final KeywordRuleRepository keywordRepo;
    private final NasSettingsRepository nasRepo;

    @Value("${detectaud.nas.mode:SMB}")
    private String nasMode;
    @Value("${detectaud.nas.host:nas.kyntus.fr}")
    private String nasHost;
    @Value("${detectaud.nas.port:445}")
    private int nasPort;
    @Value("${detectaud.nas.share:Enregistrement}")
    private String nasShare;
    @Value("${detectaud.nas.base-path:audio_mails}")
    private String nasBasePath;
    @Value("${detectaud.nas.domain:}")
    private String nasDomain;
    @Value("${detectaud.nas.username:IA_Agent}")
    private String nasUsername;
    @Value("${detectaud.nas.password:}")
    private String nasPassword;
    @Value("${detectaud.nas.local-fallback-dir:./data/nas-mirror/audio_mails}")
    private String localFallbackDir;
    @Value("${detectaud.nas.auto-fallback-local:true}")
    private boolean autoFallbackLocal;
    @Value("${detectaud.nas.daily-scan-enabled:true}")
    private boolean dailyScanEnabled;
    @Value("${detectaud.nas.daily-scan-time:02:00}")
    private String dailyScanTime;

    public InitialDataSeeder(KeywordRuleRepository keywordRepo, NasSettingsRepository nasRepo) {
        this.keywordRepo = keywordRepo;
        this.nasRepo = nasRepo;
    }

    public static String normalizeTerm(String input) {
        if (input == null) return "";
        String nfd = Normalizer.normalize(input.trim(), Normalizer.Form.NFD);
        return nfd.replaceAll("\\p{M}", "").toLowerCase(Locale.ROOT);
    }

    @Override
    public void run(String... args) {
        if (keywordRepo.count() == 0) {
            int inserted = 0;
            for (String term : LISTE_1) {
                String norm = normalizeTerm(term);
                if (!norm.isEmpty() && keywordRepo.findByNormalizedTerm(norm).isEmpty()) {
                    keywordRepo.save(new KeywordRule(term, norm, "LISTE_1", true));
                    inserted++;
                }
            }
            for (String term : LISTE_2) {
                String norm = normalizeTerm(term);
                if (!norm.isEmpty() && keywordRepo.findByNormalizedTerm(norm).isEmpty()) {
                    keywordRepo.save(new KeywordRule(term, norm, "LISTE_2", true));
                    inserted++;
                }
            }
            log.info("Seeded {} initial fraud keywords (LISTE_1 & LISTE_2 with equal alert weight).", inserted);
        }

        if (nasRepo.findById(1L).isEmpty()) {
            NasSettingsEntity s = new NasSettingsEntity();
            s.setId(1L);
            s.setMode(nasMode);
            s.setHost(nasHost);
            s.setPort(nasPort);
            s.setShareName(nasShare);
            s.setBasePath(nasBasePath);
            s.setDomain(nasDomain);
            s.setUsername(nasUsername);
            s.setPassword(nasPassword);
            s.setLocalFallbackDir(localFallbackDir);
            s.setAutoFallbackLocal(autoFallbackLocal);
            s.setDailyScanEnabled(dailyScanEnabled);
            s.setDailyScanTime(dailyScanTime);
            nasRepo.save(s);
            log.info("Initialized NAS configuration for \\\\{}\\{}\\{} (user={})",
                    nasHost, nasShare, nasBasePath, nasUsername);
        } else if (nasPassword != null && !nasPassword.isBlank()) {
            // .env est la source de vérité des identifiants NAS : resynchronise s'ils ont changé
            NasSettingsEntity existing = nasRepo.findById(1L).orElseThrow();
            String envDomain = nasDomain == null ? "" : nasDomain;
            boolean changed = !nasPassword.equals(existing.getPassword())
                    || !nasUsername.equals(existing.getUsername())
                    || !envDomain.equals(existing.getDomain() == null ? "" : existing.getDomain());
            if (changed) {
                existing.setUsername(nasUsername);
                existing.setDomain(envDomain);
                existing.setPassword(nasPassword);
                nasRepo.save(existing);
                log.info("Identifiants NAS resynchronisés depuis l'environnement (user={}, domain='{}').", nasUsername, envDomain);
            }
        }
    }
}
