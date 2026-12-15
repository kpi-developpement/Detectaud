package com.kyntus.detectaud.repository;

import com.kyntus.detectaud.model.ScanJob;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;

public interface ScanJobRepository extends JpaRepository<ScanJob, Long> {
    List<ScanJob> findTop20ByOrderByStartedAtDesc();
    boolean existsByStatus(String status);
    List<ScanJob> findByStatus(String status);
}
