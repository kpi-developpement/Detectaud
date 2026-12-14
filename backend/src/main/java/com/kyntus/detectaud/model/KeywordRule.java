package com.kyntus.detectaud.model;

import jakarta.persistence.*;
import java.time.Instant;

@Entity
@Table(name = "keyword_rules", indexes = {
        @Index(name = "idx_keyword_list", columnList = "listName"),
        @Index(name = "idx_keyword_active", columnList = "active")
})
public class KeywordRule {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(nullable = false, length = 120)
    private String term;

    @Column(nullable = false, unique = true, length = 120)
    private String normalizedTerm;

    @Column(nullable = false, length = 32)
    private String listName; // LISTE_1 or LISTE_2 (equal alert weight)

    @Column(nullable = false)
    private boolean active = true;

    @Column(nullable = false)
    private Instant createdAt = Instant.now();

    public KeywordRule() {
    }

    public KeywordRule(String term, String normalizedTerm, String listName, boolean active) {
        this.term = term;
        this.normalizedTerm = normalizedTerm;
        this.listName = listName;
        this.active = active;
        this.createdAt = Instant.now();
    }

    public Long getId() {
        return id;
    }

    public void setId(Long id) {
        this.id = id;
    }

    public String getTerm() {
        return term;
    }

    public void setTerm(String term) {
        this.term = term;
    }

    public String getNormalizedTerm() {
        return normalizedTerm;
    }

    public void setNormalizedTerm(String normalizedTerm) {
        this.normalizedTerm = normalizedTerm;
    }

    public String getListName() {
        return listName;
    }

    public void setListName(String listName) {
        this.listName = listName;
    }

    public boolean isActive() {
        return active;
    }

    public void setActive(boolean active) {
        this.active = active;
    }

    public Instant getCreatedAt() {
        return createdAt;
    }

    public void setCreatedAt(Instant createdAt) {
        this.createdAt = createdAt;
    }
}
