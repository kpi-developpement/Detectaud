package com.kyntus.detectaud.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.kyntus.detectaud.model.KeywordRule;
import com.kyntus.detectaud.repository.KeywordRuleRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.io.FileSystemResource;
import org.springframework.http.*;
import org.springframework.stereotype.Service;
import org.springframework.util.LinkedMultiValueMap;
import org.springframework.util.MultiValueMap;
import org.springframework.web.client.RestTemplate;

import org.springframework.http.client.SimpleClientHttpRequestFactory;

import java.nio.file.Path;
import java.time.Duration;
import java.util.*;

@Service
public class AiClientService {

    private static final Logger log = LoggerFactory.getLogger(AiClientService.class);

    private final KeywordRuleRepository keywordRepo;
    private final ObjectMapper objectMapper;
    private final RestTemplate restTemplate;

    @Value("${detectaud.ai-service-url:http://localhost:8000}")
    private String aiServiceUrl;

    /**
     * Extra AI servers for transcription (comma separated). Each audio goes to the least busy one,
     * so adding a machine (or a GPU box) adds throughput without touching anything else.
     */
    @Value("${detectaud.ai-service-urls:}")
    private String extraAiServiceUrls;

    private volatile List<String> endpoints;
    private final Map<String, java.util.concurrent.atomic.AtomicInteger> inFlight = new java.util.concurrent.ConcurrentHashMap<>();

    /** Separate client for quick calls (status) so they never wait behind a long transcription. */
    private final RestTemplate quickTemplate;

    private volatile List<Map<String, Object>> cachedKeywords;
    private volatile long cachedKeywordsAt;

    public AiClientService(
            KeywordRuleRepository keywordRepo,
            ObjectMapper objectMapper,
            @Value("${detectaud.ai.connect-timeout-sec:5}") int connectTimeoutSec,
            @Value("${detectaud.ai.read-timeout-sec:900}") int readTimeoutSec
    ) {
        this.keywordRepo = keywordRepo;
        this.objectMapper = objectMapper;
        // A corrupted or endless audio must never block a scan worker forever
        SimpleClientHttpRequestFactory factory = new SimpleClientHttpRequestFactory();
        factory.setConnectTimeout(Duration.ofSeconds(connectTimeoutSec));
        factory.setReadTimeout(Duration.ofSeconds(readTimeoutSec));
        this.restTemplate = new RestTemplate(factory);
        SimpleClientHttpRequestFactory quick = new SimpleClientHttpRequestFactory();
        quick.setConnectTimeout(Duration.ofSeconds(3));
        quick.setReadTimeout(Duration.ofSeconds(10));
        this.quickTemplate = new RestTemplate(quick);
    }

    /** Active keywords, re-read from the database at most every 30 s (not once per audio). */
    private List<Map<String, Object>> keywordPayload() {
        long now = System.currentTimeMillis();
        List<Map<String, Object>> cached = cachedKeywords;
        if (cached != null && now - cachedKeywordsAt < 30_000) return cached;
        List<KeywordRule> activeRules = keywordRepo.findByActiveTrueOrderByListNameAscTermAsc();
        List<Map<String, Object>> kwPayload = new ArrayList<>(activeRules.size());
        for (KeywordRule rule : activeRules) {
            Map<String, Object> item = new LinkedHashMap<>();
            item.put("term", rule.getTerm());
            item.put("list_name", rule.getListName());
            item.put("active", true);
            kwPayload.add(item);
        }
        cachedKeywords = List.copyOf(kwPayload);
        cachedKeywordsAt = now;
        return cachedKeywords;
    }

    /** Call after editing keywords so the next analysis uses them immediately. */
    public void invalidateKeywords() {
        cachedKeywords = null;
    }

    /** Main URL first, then the extra ones, without duplicates or trailing slashes. */
    public List<String> transcriptionEndpoints() {
        List<String> eps = endpoints;
        if (eps != null) return eps;
        java.util.LinkedHashSet<String> set = new java.util.LinkedHashSet<>();
        set.add(aiServiceUrl.trim().replaceAll("/+$", ""));
        for (String u : (extraAiServiceUrls == null ? "" : extraAiServiceUrls).split("[,;\\s]+")) {
            if (!u.isBlank()) set.add(u.trim().replaceAll("/+$", ""));
        }
        endpoints = List.copyOf(set);
        return endpoints;
    }

    /** Endpoints ordered from least to most busy. */
    private List<String> endpointsByLoad() {
        List<String> eps = new ArrayList<>(transcriptionEndpoints());
        eps.sort(java.util.Comparator.comparingInt(e -> inFlight.computeIfAbsent(e, k -> new java.util.concurrent.atomic.AtomicInteger()).get()));
        return eps;
    }

    public JsonNode analyzeAudioFile(Path audioFilePath) throws Exception {
        List<String> candidates = endpointsByLoad();
        RuntimeException last = null;
        for (String base : candidates) {
            var counter = inFlight.computeIfAbsent(base, k -> new java.util.concurrent.atomic.AtomicInteger());
            counter.incrementAndGet();
            try {
                return analyzeAudioFileOn(base, audioFilePath);
            } catch (AiUnreachableException | ServiceDownException ex) {
                // server down or unable to work: try the next one, the audio is not lost
                last = ex;
                log.warn("{} — essai sur le serveur IA suivant", ex.getMessage());
            } finally {
                counter.decrementAndGet();
            }
        }
        if (last != null) {
            throw new ServiceDownException("IA", candidates.size() > 1
                    ? "Aucun serveur IA ne répond (" + candidates.size() + " essayés) : " + last.getMessage()
                    : last.getMessage(), last);
        }
        throw new IllegalStateException("Aucun service IA configuré.");
    }

    /** True when at least one transcription server answers its health check. */
    public boolean anyServerUp() {
        for (String base : transcriptionEndpoints()) {
            try {
                ResponseEntity<String> r = quickTemplate.getForEntity(base + "/health", String.class);
                if (r.getStatusCode().is2xxSuccessful()) return true;
            } catch (Exception ignored) {
                // next one
            }
        }
        return false;
    }

    /** HTTP answers that mean "the AI service cannot work right now" rather than "bad audio". */
    static boolean isServiceSideFailure(int status, String detail) {
        if (status == 502 || status == 503 || status == 504) return true;
        String d = detail == null ? "" : detail.toLowerCase(java.util.Locale.ROOT);
        return d.contains("indisponible") || d.contains("no space left") || d.contains("out of memory")
                || d.contains("cannot allocate memory") || d.contains("model is loading");
    }

    /** Network failure (not an analysis error): another AI server can take the audio. */
    static class AiUnreachableException extends IllegalStateException {
        AiUnreachableException(String msg, Throwable cause) {
            super(msg, cause);
        }
    }

    private JsonNode analyzeAudioFileOn(String base, Path audioFilePath) throws Exception {
        String keywordsJson = objectMapper.writeValueAsString(keywordPayload());

        HttpHeaders headers = new HttpHeaders();
        headers.setContentType(MediaType.MULTIPART_FORM_DATA);

        MultiValueMap<String, Object> body = new LinkedMultiValueMap<>();
        body.add("file", new FileSystemResource(audioFilePath.toFile()));
        body.add("keywords_json", keywordsJson);

        HttpEntity<MultiValueMap<String, Object>> requestEntity = new HttpEntity<>(body, headers);
        String endpoint = base + "/analyze-audio";

        ResponseEntity<String> response;
        try {
            response = restTemplate.postForEntity(endpoint, requestEntity, String.class);
        } catch (org.springframework.web.client.HttpStatusCodeException httpEx) {
            // Surface FastAPI's {"detail": "..."} instead of a generic "500 Internal Server Error"
            String detail = httpEx.getResponseBodyAsString();
            try {
                JsonNode n = objectMapper.readTree(detail);
                if (n.hasNonNull("detail")) detail = n.get("detail").asText();
            } catch (Exception ignored) {
                // body was not JSON
            }
            int code = httpEx.getStatusCode().value();
            if (isServiceSideFailure(code, detail)) {
                throw new ServiceDownException("IA", "Service IA hors service (" + code + ") : " + detail, httpEx);
            }
            throw new IllegalStateException("Service IA (" + code + ") : " + detail, httpEx);
        } catch (org.springframework.web.client.ResourceAccessException netEx) {
            if (netEx.getCause() instanceof java.net.SocketTimeoutException
                    && !(netEx.getCause() instanceof java.net.ConnectException)
                    && String.valueOf(netEx.getMessage()).contains("Read timed out")) {
                // the server took the audio but never answered: do not send it again elsewhere
                throw new IllegalStateException("Service IA " + base + " : pas de réponse (audio trop long ou bloqué)", netEx);
            }
            throw new AiUnreachableException("Service IA injoignable sur " + base + " : " + netEx.getMessage(), netEx);
        }
        if (!response.getStatusCode().is2xxSuccessful() || response.getBody() == null) {
            throw new IllegalStateException("FastAPI returned non-200 response: " + response.getStatusCode());
        }
        return objectMapper.readTree(response.getBody());
    }

    public JsonNode reAnalyzeTranscript(String transcript, String segmentsJson) throws Exception {
        List<Map<String, Object>> kwPayload = keywordPayload();

        Map<String, Object> req = new LinkedHashMap<>();
        req.put("transcript", transcript != null ? transcript : "");
        req.put("keywords", kwPayload);
        if (segmentsJson != null && !segmentsJson.isBlank()) {
            req.put("segments", objectMapper.readTree(segmentsJson));
        }

        HttpHeaders headers = new HttpHeaders();
        headers.setContentType(MediaType.APPLICATION_JSON);

        String endpoint = aiServiceUrl.replaceAll("/+$", "") + "/analyze-text";
        ResponseEntity<String> response = restTemplate.postForEntity(
                endpoint,
                new HttpEntity<>(objectMapper.writeValueAsString(req), headers),
                String.class
        );
        return objectMapper.readTree(response.getBody());
    }

    public Map<String, Object> fetchAiStatus() {
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("aiServiceUrl", aiServiceUrl);
        out.put("transcriptionServers", transcriptionEndpoints());
        try {
            String endpoint = aiServiceUrl.replaceAll("/+$", "") + "/models/status";
            ResponseEntity<Map> resp = quickTemplate.getForEntity(endpoint, Map.class);
            out.put("reachable", true);
            out.put("details", resp.getBody());
        } catch (Exception ex) {
            log.debug("AI service status check error: {}", ex.getMessage());
            out.put("reachable", false);
            out.put("error", ex.getMessage());
        }
        return out;
    }
}
