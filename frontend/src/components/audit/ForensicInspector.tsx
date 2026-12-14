"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import type { AudioRecording, KeywordMatch, SemanticSignal, TranscriptSegment } from "@/lib/types";
import { updateReviewStatus } from "@/lib/api";
import { formatTime, parseCallName, safeJsonParse, verdictLabel, verdictTone } from "@/lib/format";
import FadeSwap from "../animation/FadeSwap";
import Badge from "../ui/Badge";
import Button from "../ui/Button";
import EmptyState from "../ui/EmptyState";
import { Field, TextArea } from "../ui/Field";
import { Panel } from "../ui/Panel";
import AudioTimeline, { type AudioTimelineHandle } from "./AudioTimeline";
import styles from "./ForensicInspector.module.css";

interface Props {
  recording: AudioRecording | null;
  onUpdated: (updated: AudioRecording) => void;
  onNotify: (msg: string) => void;
}

function highlight(text: string, tokens: string[]): React.ReactNode {
  const escaped = Array.from(new Set(tokens.map((t) => t.trim()).filter(Boolean)))
    .sort((a, b) => b.length - a.length)
    .map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  if (!text || !escaped.length) return text;
  const parts = text.split(new RegExp(`(\\b(?:${escaped.join("|")})\\b)`, "gi"));
  return parts.map((p, i) => (i % 2 ? <mark key={i}>{p}</mark> : <React.Fragment key={i}>{p}</React.Fragment>));
}

const REVIEW_LABEL: Record<string, string> = {
  CONFIRMED_FRAUD: "Fraude confirmée",
  FALSE_POSITIVE: "Faux positif",
  PENDING: "À qualifier",
};

export default function ForensicInspector({ recording, onUpdated, onNotify }: Props) {
  const player = useRef<AudioTimelineHandle>(null);
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState<string | null>(null);
  const [time, setTime] = useState(0);

  useEffect(() => {
    setNote(recording?.reviewerNote || "");
    setTime(0);
  }, [recording?.id, recording?.reviewerNote]);

  const matches = useMemo(() => safeJsonParse<KeywordMatch[]>(recording?.matchesJson, []), [recording?.matchesJson]);
  const segments = useMemo(() => safeJsonParse<TranscriptSegment[]>(recording?.segmentsJson, []), [recording?.segmentsJson]);
  const signals = useMemo(() => safeJsonParse<SemanticSignal[]>(recording?.semanticSignalsJson, []), [recording?.semanticSignalsJson]);
  const tokens = useMemo(() => matches.map((m) => m.matched_text), [matches]);

  const submit = async (status: "CONFIRMED_FRAUD" | "FALSE_POSITIVE" | "PENDING") => {
    if (!recording) return;
    setSaving(status);
    try {
      const updated = await updateReviewStatus(recording.id, status, note);
      onUpdated(updated);
      onNotify(
        status === "CONFIRMED_FRAUD"
          ? "Fraude confirmée. L'appel rejoint le jeu d'entraînement."
          : status === "FALSE_POSITIVE"
          ? "Marqué faux positif. L'appel rejoint le jeu d'entraînement."
          : "Qualification retirée."
      );
    } catch (e) {
      onNotify(e instanceof Error ? e.message : "La qualification n'a pas été enregistrée. Réessayez.");
    } finally {
      setSaving(null);
    }
  };

  if (!recording) {
    return (
      <Panel as="aside" className={styles.panel} aria-label="Inspecteur" data-reveal>
        <EmptyState title="Choisissez un appel">
          Sélectionnez un enregistrement dans la liste pour l&apos;écouter, lire la transcription et le qualifier.
        </EmptyState>
      </Panel>
    );
  }

  const tone = verdictTone(recording.verdict);
  const call = parseCallName(recording.fileName);

  return (
    <Panel as="aside" className={styles.panel} aria-label="Inspecteur de l'appel" data-reveal>
      <FadeSwap swapKey={recording.id}>
        <header className={styles.head}>
          <div className={styles.headText}>
            <h2 className={styles.title}>
              {call.from ? (
                <>
                  <span className="mono">{call.from}</span>
                  <span className={styles.arrow} aria-hidden="true">
                    ›
                  </span>
                  <span className="mono">{call.to}</span>
                </>
              ) : (
                recording.fileName
              )}
            </h2>
            <p className={`${styles.meta} mono`} title={recording.remotePath}>
              {recording.dateFolder}
              {call.time && ` à ${call.time}`} · {recording.durationSec ? formatTime(recording.durationSec) : "--:--"} · {recording.fileName}
            </p>
          </div>
          <div className={`${styles.risk} ${styles[tone]}`}>
            <span className={styles.riskValue}>{recording.riskScore}</span>
            <span className={styles.riskLabel}>{verdictLabel(recording.verdict)}</span>
          </div>
        </header>

        <div className={styles.body}>
          <AudioTimeline
            ref={player}
            src={`/api/recordings/${recording.id}/audio`}
            duration={recording.durationSec}
            matches={matches}
            signals={signals}
            onTime={setTime}
          />

          {matches.length > 0 && (
            <div className={styles.chips}>
              {matches.map((m, i) => (
                <button key={`${m.keyword}-${i}`} type="button" className={styles.chip} onClick={() => player.current?.seek(m.timestamp_sec)}>
                  <span className="mono">{formatTime(m.timestamp_sec)}</span>
                  {m.keyword}
                  <span className={styles.chipList}>{m.list_name === "LISTE_1" ? "L1" : "L2"}</span>
                </button>
              ))}
            </div>
          )}

          <section className={`${styles.ai} ${styles[`ai_${tone}`] ?? ""}`}>
            <div className={styles.sectionHead}>
              <h3>Lecture de l&apos;IA</h3>
              <span className="mono">contexte {recording.semanticScore}/100</span>
            </div>
            <p className={styles.aiText}>{recording.aiExplanation || "Pas d'explication pour cet appel."}</p>
            {signals.length > 0 && (
              <ul className={styles.signals}>
                {signals.map((s, i) => (
                  <li key={i}>
                    <button type="button" onClick={() => player.current?.seek(s.timestamp_sec)}>
                      <span className="mono">{formatTime(s.timestamp_sec)}</span>
                      <span className={styles.signalLabel}>{s.label}</span>
                      <span className={styles.confidence}>
                        <span style={{ width: `${Math.round(s.confidence * 100)}%` }} />
                      </span>
                      <span className="mono">{Math.round(s.confidence * 100)} %</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {recording.potentialFalsePositiveHint && (
              <p className={styles.hint}>Un seul mot-clé, dans un contexte qui semble technique ou administratif. Écoutez le passage avant de trancher.</p>
            )}
          </section>

          <section>
            <div className={styles.sectionHead}>
              <h3>Transcription</h3>
              <span>{segments.length} passages</span>
            </div>
            {segments.length > 0 ? (
              <ol className={styles.segments}>
                {segments.map((seg, i) => {
                  const current = time >= seg.start_sec && time < seg.end_sec;
                  return (
                    <li key={i}>
                      <button
                        id={`transcript-seg-${i}`}
                        type="button"
                        className={`${styles.segment} ${current ? styles.current : ""}`}
                        onClick={() => player.current?.seek(seg.start_sec)}
                      >
                        <span className={`${styles.segTime} mono`}>{formatTime(seg.start_sec)}</span>
                        <span className={styles.segText}>{highlight(seg.text, tokens)}</span>
                      </button>
                    </li>
                  );
                })}
              </ol>
            ) : (
              <p className={styles.plain}>{recording.transcript ? highlight(recording.transcript, tokens) : "Aucun texte : l'audio est silencieux ou l'analyse a échoué."}</p>
            )}
          </section>

          <section className={styles.review}>
            <div className={styles.sectionHead}>
              <h3>Qualification</h3>
              <Badge tone={recording.reviewStatus === "CONFIRMED_FRAUD" ? "fraud" : recording.reviewStatus === "FALSE_POSITIVE" ? "clean" : "neutral"}>
                {REVIEW_LABEL[recording.reviewStatus] ?? "À qualifier"}
              </Badge>
            </div>
            <Field label="Note d'audit" htmlFor="auditor-review-note" hint="Optionnel : motif, matricule, référence du dossier.">
              <TextArea id="auditor-review-note" rows={2} value={note} onChange={(e) => setNote(e.target.value)} />
            </Field>
            <div className={styles.reviewActions}>
              <Button id="btn-confirm-fraud" variant="danger" loading={saving === "CONFIRMED_FRAUD"} disabled={!!saving} onClick={() => submit("CONFIRMED_FRAUD")}>
                Confirmer la fraude
              </Button>
              <Button id="btn-mark-legitimate" variant="success" loading={saving === "FALSE_POSITIVE"} disabled={!!saving} onClick={() => submit("FALSE_POSITIVE")}>
                Marquer faux positif
              </Button>
              {recording.reviewStatus !== "PENDING" && (
                <Button variant="ghost" size="sm" disabled={!!saving} onClick={() => submit("PENDING")}>
                  Retirer la qualification
                </Button>
              )}
            </div>
          </section>
        </div>
      </FadeSwap>
    </Panel>
  );
}
