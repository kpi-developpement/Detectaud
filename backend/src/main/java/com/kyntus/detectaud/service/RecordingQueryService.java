package com.kyntus.detectaud.service;

import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Service;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;

/**
 * Paged, filtered and sorted listing done entirely in PostgreSQL. Rows are light summaries:
 * the transcript, segments and evidence JSON are only loaded when one call is opened.
 */
@Service
public class RecordingQueryService {

    public record Query(String filter, String dateFolder, String search, boolean hideNoSpeech,
                        String sort, int page, int size) {}

    private static final String COLUMNS = """
            id, file_name, date_folder, duration_sec, verdict, fraud_detected, risk_score,
            matched_keywords_summary, alert_summary, review_status, analyzed_at, caller_number,
            callee_number, call_started_at, transcript_confidence, llm_review,
            potential_false_positive_hint, source_type, LEFT(transcript, 220) AS excerpt
            """;

    private final NamedParameterJdbcTemplate jdbc;

    public RecordingQueryService(NamedParameterJdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    public Map<String, Object> list(Query q) {
        int size = Math.max(1, Math.min(200, q.size()));
        int page = Math.max(0, q.page());
        MapSqlParameterSource p = new MapSqlParameterSource();
        StringBuilder where = new StringBuilder(" WHERE 1=1");

        String f = q.filter() == null || q.filter().isBlank() ? "ALL" : q.filter().toUpperCase(Locale.ROOT);
        if (q.dateFolder() != null && !q.dateFolder().isBlank() && !"ALL".equalsIgnoreCase(q.dateFolder())) {
            where.append(" AND date_folder = :dateFolder");
            p.addValue("dateFolder", q.dateFolder());
        }
        if (q.hideNoSpeech() && !"NO_SPEECH".equals(f)) where.append(" AND verdict <> 'NO_SPEECH'");
        switch (f) {
            case "FRAUD" -> where.append(" AND fraud_detected = true");
            case "KEYWORD_ALERT" -> where.append(" AND verdict = 'FRAUD_ALERT'");
            case "SUSPECT_AI", "TO_REVIEW", "CLEAN", "NO_SPEECH", "ERROR" -> {
                where.append(" AND verdict = :verdict");
                p.addValue("verdict", f);
            }
            case "PENDING_REVIEW" -> where.append(" AND (fraud_detected = true OR verdict = 'TO_REVIEW') AND review_status = 'PENDING'");
            case "CONFIRMED_FRAUD", "FALSE_POSITIVE", "TRANSCRIPTION_ERROR" -> {
                where.append(" AND review_status = :review");
                p.addValue("review", f);
            }
            default -> { }
        }

        String search = q.search() == null ? "" : q.search().trim();
        if (!search.isEmpty()) {
            String digits = search.replaceAll("[\\s.+-]", "");
            if (digits.matches("\\d{4,}")) {
                // A phone number (or part of it)
                where.append(" AND (caller_number LIKE :num OR callee_number LIKE :num OR file_name LIKE :num)");
                p.addValue("num", "%" + digits + "%");
            } else {
                // French full-text search on the transcript (GIN index), plus names/keywords
                where.append(" AND (to_tsvector('french', coalesce(transcript, '')) @@ plainto_tsquery('french', :q)"
                        + " OR file_name ILIKE :like OR matched_keywords_summary ILIKE :like OR date_folder LIKE :like)");
                p.addValue("q", search);
                p.addValue("like", "%" + search.replace("%", "\\%").replace("_", "\\_") + "%");
            }
        }

        String order = switch (q.sort() == null ? "risk" : q.sort().toLowerCase(Locale.ROOT)) {
            case "recent" -> " ORDER BY date_folder DESC, call_started_at DESC NULLS LAST, file_name DESC, id DESC";
            case "oldest" -> " ORDER BY date_folder ASC, call_started_at ASC NULLS LAST, file_name ASC, id ASC";
            case "duration" -> " ORDER BY duration_sec DESC NULLS LAST, id DESC";
            default -> " ORDER BY fraud_detected DESC, risk_score DESC, analyzed_at DESC, id DESC";
        };

        Long total = jdbc.queryForObject("SELECT COUNT(*) FROM audio_recordings" + where, p, Long.class);
        p.addValue("limit", size);
        p.addValue("offset", (long) page * size);
        List<Map<String, Object>> items = jdbc.query(
                "SELECT " + COLUMNS + " FROM audio_recordings" + where + order + " LIMIT :limit OFFSET :offset",
                p, (rs, i) -> row(rs));

        Map<String, Object> out = new LinkedHashMap<>();
        out.put("items", items);
        out.put("total", total == null ? 0 : total);
        out.put("page", page);
        out.put("size", size);
        return out;
    }

    private static Map<String, Object> row(ResultSet rs) throws SQLException {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("id", rs.getLong("id"));
        m.put("fileName", rs.getString("file_name"));
        m.put("dateFolder", rs.getString("date_folder"));
        m.put("durationSec", rs.getObject("duration_sec"));
        m.put("verdict", rs.getString("verdict"));
        m.put("fraudDetected", rs.getBoolean("fraud_detected"));
        m.put("riskScore", rs.getInt("risk_score"));
        m.put("matchedKeywordsSummary", rs.getString("matched_keywords_summary"));
        m.put("alertSummary", rs.getString("alert_summary"));
        m.put("reviewStatus", rs.getString("review_status"));
        m.put("analyzedAt", iso(rs.getTimestamp("analyzed_at")));
        m.put("callerNumber", rs.getString("caller_number"));
        m.put("calleeNumber", rs.getString("callee_number"));
        m.put("callStartedAt", iso(rs.getTimestamp("call_started_at")));
        m.put("transcriptConfidence", rs.getObject("transcript_confidence"));
        m.put("llmReview", rs.getString("llm_review"));
        m.put("potentialFalsePositiveHint", rs.getBoolean("potential_false_positive_hint"));
        m.put("sourceType", rs.getString("source_type"));
        m.put("excerpt", rs.getString("excerpt"));
        return m;
    }

    private static String iso(Timestamp t) {
        return t == null ? null : t.toInstant().toString();
    }

    /** Every dashboard counter in one table scan instead of ten COUNT queries. */
    public Map<String, Long> overviewCounts() {
        String sql = """
                SELECT COUNT(*) AS total,
                  COUNT(*) FILTER (WHERE fraud_detected) AS fraud,
                  COUNT(*) FILTER (WHERE verdict = 'FRAUD_ALERT') AS keyword_alerts,
                  COUNT(*) FILTER (WHERE verdict = 'SUSPECT_AI') AS suspect_ai,
                  COUNT(*) FILTER (WHERE verdict = 'TO_REVIEW') AS to_review,
                  COUNT(*) FILTER (WHERE verdict = 'CLEAN') AS clean,
                  COUNT(*) FILTER (WHERE verdict = 'ERROR') AS errors,
                  COUNT(*) FILTER (WHERE verdict = 'NO_SPEECH') AS no_speech,
                  COUNT(*) FILTER (WHERE (fraud_detected OR verdict = 'TO_REVIEW') AND review_status = 'PENDING') AS pending_review,
                  COUNT(*) FILTER (WHERE review_status = 'CONFIRMED_FRAUD') AS confirmed,
                  COUNT(*) FILTER (WHERE review_status = 'FALSE_POSITIVE') AS false_positive,
                  COUNT(*) FILTER (WHERE review_status = 'TRANSCRIPTION_ERROR') AS transcription_error
                FROM audio_recordings
                """;
        return jdbc.queryForObject(sql, new MapSqlParameterSource(), (rs, i) -> {
            Map<String, Long> m = new LinkedHashMap<>();
            for (String c : List.of("total", "fraud", "keyword_alerts", "suspect_ai", "to_review", "clean", "errors",
                    "no_speech", "pending_review", "confirmed", "false_positive", "transcription_error")) {
                m.put(c, rs.getLong(c));
            }
            return m;
        });
    }

    /** Recording ids still holding a cached audio file, purge candidates first. */
    public List<Object[]> cachedFilesForPurge(int cleanDays, int alertDays) {
        MapSqlParameterSource p = new MapSqlParameterSource()
                .addValue("cleanDays", cleanDays)
                .addValue("alertDays", alertDays);
        String sql = """
                SELECT id, local_cache_path, COALESCE(file_size_bytes, 0) AS size,
                  CASE WHEN review_status <> 'PENDING' OR fraud_detected OR verdict = 'TO_REVIEW' THEN 1 ELSE 0 END AS keep_priority,
                  CASE
                    WHEN (review_status = 'PENDING' AND NOT fraud_detected AND verdict <> 'TO_REVIEW')
                         AND :cleanDays > 0 AND analyzed_at < now() - make_interval(days => :cleanDays) THEN true
                    WHEN (review_status <> 'PENDING' OR fraud_detected OR verdict = 'TO_REVIEW')
                         AND :alertDays > 0 AND analyzed_at < now() - make_interval(days => :alertDays) THEN true
                    ELSE false END AS expired
                FROM audio_recordings
                WHERE local_cache_path IS NOT NULL AND source_type <> 'MANUAL_UPLOAD'
                ORDER BY keep_priority ASC, analyzed_at ASC
                """;
        List<Object[]> out = new ArrayList<>();
        jdbc.query(sql, p, rs -> {
            out.add(new Object[]{rs.getLong("id"), rs.getString("local_cache_path"), rs.getLong("size"),
                    rs.getInt("keep_priority"), rs.getBoolean("expired")});
        });
        return out;
    }

    public void clearCachePath(long id) {
        jdbc.update("UPDATE audio_recordings SET local_cache_path = NULL WHERE id = :id", new MapSqlParameterSource("id", id));
    }
}
