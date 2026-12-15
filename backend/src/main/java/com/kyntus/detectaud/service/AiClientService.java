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

    public JsonNode analyzeAudioFile(Path audioFilePath) throws Exception {
        String keywordsJson = objectMapper.writeValueAsString(keywordPayload());

        HttpHeaders headers = new HttpHeaders();
        headers.setContentType(MediaType.MULTIPART_FORM_DATA);

        MultiValueMap<String, Object> body = new LinkedMultiValueMap<>();
        body.add("file", new FileSystemResource(audioFilePath.toFile()));
        body.add("keywords_json", keywordsJson);

        HttpEntity<MultiValueMap<String, Object>> requestEntity = new HttpEntity<>(body, headers);
        String endpoint = aiServiceUrl.replaceAll("/+$", "") + "/analyze-audio";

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
            throw new IllegalStateException("Service IA (" + httpEx.getStatusCode().value() + ") : " + detail, httpEx);
        } catch (org.springframework.web.client.ResourceAccessException netEx) {
            throw new IllegalStateException("Service IA injoignable sur " + aiServiceUrl + " : " + netEx.getMessage(), netEx);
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
