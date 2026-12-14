package com.kyntus.detectaud.repository;

import com.kyntus.detectaud.model.KeywordRule;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;

public interface KeywordRuleRepository extends JpaRepository<KeywordRule, Long> {
    Optional<KeywordRule> findByNormalizedTerm(String normalizedTerm);
    List<KeywordRule> findByActiveTrueOrderByListNameAscTermAsc();
    List<KeywordRule> findAllByOrderByListNameAscTermAsc();
    long countByListName(String listName);
}
