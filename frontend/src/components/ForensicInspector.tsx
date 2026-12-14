"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  AudioRecording,
  KeywordMatch,
  SemanticSignal,
  TranscriptSegment,
} from "@/lib/types";
import { updateReviewStatus } from "@/lib/api";

interface Props {
  recording: AudioRecording | null;
  onUpdated: (updated: AudioRecording) => void;
  onNotify: (msg: string) => void;
}

function formatTime(sec: number): string {
  const s = Math.max(0, Math.floor(sec || 0));
  const mm = String(Math.floor(s / 60)).padStart(2, "0");
  const ss = String(s % 60).padStart(2, "0");
  return `${mm}:${ss}`;
}

function safeJsonParse<T>(raw: string | null, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function highlightSegmentText(
  text: string,
  matchedTokens: string[]
): React.ReactNode {
  if (!matchedTokens.length || !text) return text;
  const escaped = Array.from(new Set(matchedTokens.map((t) => t.trim()).filter(Boolean)))
    .sort((a, b) => b.length - a.length)
    .map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  if (!escaped.length) return text;

  const regex = new RegExp(`(\\b(?:${escaped.join("|")})\\b)`, "gi");
  const parts = text.split(regex);
  return parts.map((part, idx) =>
    idx % 2 === 1 ? (
      <mark key={idx} className="hl-keyword">
        {part}
      </mark>
    ) : (
      <React.Fragment key={idx}>{part}</React.Fragment>
    )
  );
}

export default function ForensicInspector({
  recording,
  onUpdated,
  onNotify,
}: Props) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [note, setNote] = useState("");
  const [savingReview, setSavingReview] = useState(false);

  useEffect(() => {
    setNote(recording?.reviewerNote || "");
  }, [recording?.id, recording?.reviewerNote]);

  const matches = useMemo<KeywordMatch[]>(
    () => safeJsonParse<KeywordMatch[]>(recording?.matchesJson ?? null, []),
    [recording?.matchesJson]
  );

  const segments = useMemo<TranscriptSegment[]>(
    () => safeJsonParse<TranscriptSegment[]>(recording?.segmentsJson ?? null, []),
    [recording?.segmentsJson]
  );

  const semanticSignals = useMemo<SemanticSignal[]>(
    () =>
      safeJsonParse<SemanticSignal[]>(
        recording?.semanticSignalsJson ?? null,
        []
      ),
    [recording?.semanticSignalsJson]
  );

  const matchedRawTokens = useMemo(
    () => matches.map((m) => m.matched_text),
    [matches]
  );

  const seekAndPlay = (sec: number) => {
    const el = audioRef.current;
    if (!el) return;
    el.currentTime = Math.max(0, sec);
    el.play().catch(() => {});
  };

  const submitReview = async (
    status: "CONFIRMED_FRAUD" | "FALSE_POSITIVE" | "PENDING"
  ) => {
    if (!recording) return;
    setSavingReview(true);
    try {
      const updated = await updateReviewStatus(recording.id, status, note);
      onUpdated(updated);
      const label =
        status === "CONFIRMED_FRAUD"
          ? "Fraude confirmée (ajoutée au dataset IA)"
          : status === "FALSE_POSITIVE"
          ? "Classé comme faux positif / légitime (ajouté au dataset IA)"
          : "Statut remis en attente";
      onNotify(label);
    } catch (e) {
      onNotify(e instanceof Error ? e.message : "Erreur sauvegarde qualification");
    } finally {
      setSavingReview(false);
    }
  };

  if (!recording) {
    return (
      <aside className="panel inspector-pane" aria-label="Inspecteur audio">
        <div className="empty-state">
          <strong>Sélectionnez un enregistrement audio</strong>
          <p>
            Cliquez sur un appel dans la liste pour écouter l&apos;audio, consulter la
            transcription horodatée et inspecter les alertes détectées.
          </p>
        </div>
      </aside>
    );
  }

  return (
    <aside className="panel inspector-pane" aria-label="Inspecteur audio détaillé">
      <div className="panel-header">
        <div>
          <h2 className="panel-title">{recording.fileName}</h2>
          <p className="panel-subtitle mono">
            Dossier {recording.dateFolder} • Durée{" "}
            {recording.durationSec ? formatTime(recording.durationSec) : "--:--"} •{" "}
            {recording.sourceType}
          </p>
        </div>
        {recording.verdict === "FRAUD_ALERT" ? (
          <span className="badge badge-fraud">
            ALERTE FRAUDE • {recording.riskScore}/100
          </span>
        ) : recording.verdict === "SUSPECT_AI" ? (
          <span className="badge badge-suspect">
            SUSPECT IA • {recording.riskScore}/100
          </span>
        ) : recording.verdict === "ERROR" ? (
          <span className="badge badge-fraud">ERREUR D&apos;ANALYSE</span>
        ) : (
          <span className="badge badge-clean">RAS • {recording.riskScore}/100</span>
        )}
      </div>

      <div className="inspector-body">
        {/* Audio Player + Clickable Timestamp Keyword Markers */}
        <div className="audio-box">
          <div className="rec-top-line">
            <span className="field-label">
              Lecteur Audio &amp; Repères Temporels
            </span>
            <span className="mono" style={{ fontSize: "0.73rem", color: "var(--ink-secondary)" }}>
              {recording.remotePath}
            </span>
          </div>
          <audio
            id="forensic-audio-player"
            key={recording.id}
            ref={audioRef}
            controls
            preload="metadata"
            className="audio-player"
            src={`/api/recordings/${recording.id}/audio`}
          />
          {matches.length > 0 && (
            <div>
              <div
                style={{
                  fontSize: "0.75rem",
                  color: "var(--ink-secondary)",
                  marginBottom: "0.35rem",
                }}
              >
                Cliquez sur une occurrence pour écouter le passage exact :
              </div>
              <div className="kw-chip-row">
                {matches.map((m, idx) => (
                  <button
                    key={`${m.keyword}-${idx}`}
                    id={`jump-kw-${idx}`}
                    type="button"
                    className="kw-chip clickable"
                    onClick={() => seekAndPlay(m.timestamp_sec)}
                    title={`Aller à ${formatTime(m.timestamp_sec)} — « ${m.context_snippet} »`}
                  >
                    <span className="mono">[{formatTime(m.timestamp_sec)}]</span>
                    <span>{m.keyword}</span>
                    <span className="kw-list-tag">
                      ({m.list_name === "LISTE_1" ? "L1" : "L2"})
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Local AI Contextual Analysis */}
        <div
          className={`ai-explain-box ${
            recording.verdict === "FRAUD_ALERT"
              ? "alert"
              : recording.verdict === "SUSPECT_AI"
              ? "suspect"
              : ""
          }`}
        >
          <div className="rec-top-line">
            <strong style={{ fontSize: "0.84rem" }}>
              Analyse IA Locale ({recording.engineUsed || "local-hybrid-fr-v1"})
            </strong>
            <span className="mono" style={{ fontSize: "0.76rem" }}>
              Score contextuel : {recording.semanticScore}/100
            </span>
          </div>
          <p style={{ fontSize: "0.85rem", lineHeight: 1.5 }}>
            {recording.aiExplanation ||
              "Aucune explication générée pour cet enregistrement."}
          </p>
          {semanticSignals.length > 0 && (
            <div style={{ display: "flex", flexDirection: "column", gap: "0.3rem", marginTop: "0.2rem" }}>
              {semanticSignals.map((sig, i) => (
                <button
                  key={i}
                  id={`jump-signal-${i}`}
                  type="button"
                  onClick={() => seekAndPlay(sig.timestamp_sec)}
                  className="kw-chip clickable"
                  style={{ justifyContent: "space-between", width: "100%", textAlign: "left" }}
                >
                  <span>
                    [{formatTime(sig.timestamp_sec)}] {sig.label}
                  </span>
                  <span className="mono">{Math.round(sig.confidence * 100)}%</span>
                </button>
              ))}
            </div>
          )}
          {recording.potentialFalsePositiveHint && (
            <div className="fp-hint">
              Indice IA : Mot-clé unique détecté dans un contexte technique ou administratif
              standard. Écoutez le segment avant validation.
            </div>
          )}
        </div>

        {/* Interactive Timestamped Transcript */}
        <div>
          <div className="rec-top-line" style={{ marginBottom: "0.5rem" }}>
            <strong style={{ fontSize: "0.86rem" }}>
              Transcription Française Horodatée (faster-whisper local)
            </strong>
            <span style={{ fontSize: "0.75rem", color: "var(--ink-secondary)" }}>
              {segments.length} segment(s)
            </span>
          </div>

          {segments.length > 0 ? (
            <div className="transcript-segments">
              {segments.map((seg, idx) => (
                <button
                  key={idx}
                  id={`transcript-seg-${idx}`}
                  type="button"
                  className="segment-item"
                  onClick={() => seekAndPlay(seg.start_sec)}
                >
                  <span className="segment-time">
                    {formatTime(seg.start_sec)}
                  </span>
                  <span className="segment-text">
                    {highlightSegmentText(seg.text, matchedRawTokens)}
                  </span>
                </button>
              ))}
            </div>
          ) : (
            <div
              style={{
                padding: "0.85rem",
                background: "var(--bg-canvas)",
                border: "1px solid var(--border-hairline)",
                borderRadius: "var(--radius-sm)",
                fontSize: "0.86rem",
              }}
            >
              {recording.transcript
                ? highlightSegmentText(recording.transcript, matchedRawTokens)
                : "Aucun texte transcrit (audio silencieux ou en erreur)."}
            </div>
          )}
        </div>

        {/* Human-in-the-loop Qualification for Custom CamemBERT Training */}
        <div className="review-box">
          <div className="rec-top-line">
            <strong style={{ fontSize: "0.85rem" }}>
              Qualification Auditeur (Alimente votre modèle IA CamemBERT)
            </strong>
            <span className="badge badge-neutral">
              Statut :{" "}
              {recording.reviewStatus === "CONFIRMED_FRAUD"
                ? "Fraude confirmée"
                : recording.reviewStatus === "FALSE_POSITIVE"
                ? "Faux positif (Légitime)"
                : "À vérifier"}
            </span>
          </div>
          <textarea
            id="auditor-review-note"
            rows={2}
            className="textarea-control"
            placeholder="Note d'audit interne (optionnel : motif, matricule, référence dossier...)"
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
          <div className="review-actions">
            <button
              id="btn-confirm-fraud"
              type="button"
              className="btn btn-danger-soft"
              disabled={savingReview}
              onClick={() => submitReview("CONFIRMED_FRAUD")}
            >
              Confirmer la Fraude
            </button>
            <button
              id="btn-mark-legitimate"
              type="button"
              className="btn btn-success-soft"
              disabled={savingReview}
              onClick={() => submitReview("FALSE_POSITIVE")}
            >
              Faux Positif (Appel Légitime)
            </button>
            {recording.reviewStatus !== "PENDING" && (
              <button
                id="btn-reset-review"
                type="button"
                className="btn btn-secondary btn-sm"
                disabled={savingReview}
                onClick={() => submitReview("PENDING")}
              >
                Réinitialiser
              </button>
            )}
          </div>
        </div>
      </div>
    </aside>
  );
}
