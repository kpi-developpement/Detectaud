package com.kyntus.detectaud.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.kyntus.detectaud.model.AudioRecording;

import java.time.LocalDateTime;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.LinkedHashSet;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Derives the light, indexed fields of a recording (call metadata, one-line alert summary,
 * keyword summary) so that lists and analytics never have to parse the heavy JSON columns.
 */
public final class RecordingEnricher {

    /** "0189459954_0661898204_2026-12-01-17-17-37_kpitelecom.mp3", "_33658400067_0176..." */
    private static final Pattern CALL_NAME = Pattern.compile(
            "^_?(\\+?\\d{2,15})_(\\+?\\d{2,15})_(\\d{4}-\\d{2}-\\d{2}-\\d{2}-\\d{2}-\\d{2})");
    private static final DateTimeFormatter CALL_TS = DateTimeFormatter.ofPattern("yyyy-MM-dd-HH-mm-ss");

    private RecordingEnricher() {
    }

    public static void parseCallMetadata(AudioRecording rec, ZoneId zone) {
        if (rec.getFileName() == null) return;
        Matcher m = CALL_NAME.matcher(rec.getFileName());
        if (!m.find()) return;
        rec.setCallerNumber(m.group(1));
        rec.setCalleeNumber(m.group(2));
        try {
            rec.setCallStartedAt(LocalDateTime.parse(m.group(3), CALL_TS).atZone(zone).toInstant());
        } catch (Exception ignored) {
            // malformed timestamp: keep numbers only
        }
    }

    /** True for occurrences that count towards the risk (not set aside as benign or misheard). */
    public static boolean counts(JsonNode match) {
        String a = match.path("assessment").asText("SUSPECT");
        return "SUSPECT".equals(a) || "LOW_CONFIDENCE".equals(a);
    }

    public static String keywordSummary(JsonNode matches) {
        Set<String> distinct = new LinkedHashSet<>();
        if (matches != null && matches.isArray()) {
            for (JsonNode m : matches) {
                String kw = m.path("keyword").asText("");
                if (!kw.isBlank() && counts(m)) distinct.add(kw);
            }
        }
        return String.join(", ", distinct);
    }

    /** "« Cash » 01:12 — tu me donnes cinquante euros en cash…" or the strongest AI signal. */
    public static String alertSummary(String verdict, JsonNode matches, JsonNode signals, String explanation) {
        if ("ERROR".equals(verdict)) {
            String e = explanation == null ? "" : explanation.replaceFirst("^Erreur lors de l'analyse audio : ", "");
            return truncate("Échec : " + e, 480);
        }
        if ("NO_SPEECH".equals(verdict) || "CLEAN".equals(verdict)) return null;
        JsonNode best = null;
        double bestScore = -1;
        if (matches != null && matches.isArray()) {
            for (JsonNode m : matches) {
                if (!counts(m)) continue;
                double tier = switch (m.path("tier").asText("MEDIUM")) {
                    case "STRONG" -> 3;
                    case "AMBIGUOUS" -> 1;
                    default -> 2;
                };
                double score = tier * m.path("weight").asDouble(1.0);
                if (score > bestScore) {
                    bestScore = score;
                    best = m;
                }
            }
        }
        if (best != null) {
            String ctx = best.path("context_snippet").asText(best.path("matched_text").asText(""));
            String unsure = "LOW_CONFIDENCE".equals(best.path("assessment").asText()) ? " (incertain)" : "";
            return truncate("« " + best.path("keyword").asText() + " »" + unsure + " " + clock(best.path("timestamp_sec").asDouble())
                    + " — " + ctx.replaceAll("^… ", ""), 480);
        }
        if (signals != null && signals.isArray() && !signals.isEmpty()) {
            JsonNode s = signals.get(0);
            for (JsonNode x : signals) if (x.path("confidence").asDouble() > s.path("confidence").asDouble()) s = x;
            return truncate(s.path("label").asText() + " " + clock(s.path("timestamp_sec").asDouble()) + " — "
                    + s.path("excerpt").asText(""), 480);
        }
        return null;
    }

    public static void refreshDerived(AudioRecording rec, ObjectMapper mapper) {
        try {
            JsonNode matches = rec.getMatchesJson() == null ? null : mapper.readTree(rec.getMatchesJson());
            JsonNode signals = rec.getSemanticSignalsJson() == null ? null : mapper.readTree(rec.getSemanticSignalsJson());
            rec.setAlertSummary(alertSummary(rec.getVerdict(), matches, signals, rec.getAiExplanation()));
        } catch (Exception ignored) {
            // malformed legacy JSON: leave the summary empty
        }
    }

    private static String clock(double sec) {
        int s = (int) Math.max(0, Math.round(sec));
        return String.format("%02d:%02d", s / 60, s % 60);
    }

    private static String truncate(String s, int max) {
        return s.length() <= max ? s : s.substring(0, max - 1) + "…";
    }
}
