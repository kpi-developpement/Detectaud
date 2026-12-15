package com.kyntus.detectaud.controller;

import com.kyntus.detectaud.config.InitialDataSeeder;
import com.kyntus.detectaud.model.KeywordRule;
import com.kyntus.detectaud.repository.KeywordRuleRepository;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.*;

@RestController
@RequestMapping("/api/keywords")
public class KeywordController {

    private final KeywordRuleRepository keywordRepo;
    private final com.kyntus.detectaud.service.AiClientService aiClient;

    public KeywordController(KeywordRuleRepository keywordRepo, com.kyntus.detectaud.service.AiClientService aiClient) {
        this.aiClient = aiClient;
        this.keywordRepo = keywordRepo;
    }

    @GetMapping
    public List<KeywordRule> listAll() {
        return keywordRepo.findAllByOrderByListNameAscTermAsc();
    }

    @PostMapping
    public ResponseEntity<?> createKeyword(@RequestBody Map<String, Object> body) {
        String term = body.get("term") != null ? String.valueOf(body.get("term")).trim() : "";
        String listName = body.get("listName") != null ? String.valueOf(body.get("listName")).trim().toUpperCase(Locale.ROOT) : "LISTE_1";
        if (term.isEmpty()) {
            return ResponseEntity.badRequest().body(Map.of("error", "Le mot-clé ne peut pas être vide."));
        }
        if (!Set.of("LISTE_1", "LISTE_2").contains(listName)) {
            listName = "LISTE_1";
        }
        String norm = InitialDataSeeder.normalizeTerm(term);
        if (keywordRepo.findByNormalizedTerm(norm).isPresent()) {
            return ResponseEntity.status(409).body(Map.of("error", "Ce mot-clé existe déjà dans le dictionnaire."));
        }
        KeywordRule saved = keywordRepo.save(new KeywordRule(term, norm, listName, true));
        aiClient.invalidateKeywords();
        return ResponseEntity.ok(saved);
    }

    @PostMapping("/bulk")
    public ResponseEntity<?> bulkAddKeywords(@RequestBody Map<String, Object> body) {
        String rawText = body.get("termsText") != null ? String.valueOf(body.get("termsText")) : "";
        String listName = body.get("listName") != null ? String.valueOf(body.get("listName")).trim().toUpperCase(Locale.ROOT) : "LISTE_1";
        if (!Set.of("LISTE_1", "LISTE_2").contains(listName)) {
            listName = "LISTE_1";
        }
        String[] tokens = rawText.split("[\\r\\n,;]+");
        int added = 0;
        int skipped = 0;
        for (String tok : tokens) {
            String clean = tok.trim();
            if (clean.isEmpty()) continue;
            String norm = InitialDataSeeder.normalizeTerm(clean);
            if (!norm.isEmpty() && keywordRepo.findByNormalizedTerm(norm).isEmpty()) {
                keywordRepo.save(new KeywordRule(clean, norm, listName, true));
                aiClient.invalidateKeywords();
                added++;
            } else {
                skipped++;
            }
        }
        return ResponseEntity.ok(Map.of("added", added, "skipped", skipped));
    }

    @PatchMapping("/{id}")
    public ResponseEntity<?> updateKeyword(@PathVariable Long id, @RequestBody Map<String, Object> body) {
        Optional<KeywordRule> opt = keywordRepo.findById(id);
        if (opt.isEmpty()) {
            return ResponseEntity.notFound().build();
        }
        KeywordRule rule = opt.get();
        if (body.containsKey("active")) {
            rule.setActive(Boolean.parseBoolean(String.valueOf(body.get("active"))));
        }
        if (body.containsKey("listName")) {
            String ln = String.valueOf(body.get("listName")).toUpperCase(Locale.ROOT);
            if (Set.of("LISTE_1", "LISTE_2").contains(ln)) {
                rule.setListName(ln);
            }
        }
        aiClient.invalidateKeywords();
        return ResponseEntity.ok(keywordRepo.save(rule));
    }

    @DeleteMapping("/{id}")
    public ResponseEntity<?> deleteKeyword(@PathVariable Long id) {
        if (!keywordRepo.existsById(id)) {
            return ResponseEntity.notFound().build();
        }
        keywordRepo.deleteById(id);
        aiClient.invalidateKeywords();
        return ResponseEntity.ok(Map.of("deleted", true));
    }
}
