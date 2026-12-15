"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import type { AudioRecording, KeywordMatch, SemanticSignal, TranscriptSegment } from "@/lib/types";
import { reanalyzeRecording, updateReviewStatus } from "@/lib/api";
import {
  REVIEW_LABEL,
  callParties,
  confidenceLevel,
  formatTime,
  isRetained,
  safeJsonParse,
  verdictLabel,
  verdictTone,
} from "@/lib/format";
import Help from "../help/Help";
import { HELP } from "../help/glossary";
import InfoTip from "../ui/InfoTip";
import FadeSwap from "../animation/FadeSwap";
import Badge from "../ui/Badge";
import Button from "../ui/Button";
import EmptyState from "../ui/EmptyState";
import { TextArea } from "../ui/Field";
import { Panel } from "../ui/Panel";
import AudioTimeline, { type AudioTimelineHandle, type TimelineMarker } from "./AudioTimeline";
import styles from "./ForensicInspector.module.css";

interface Props {
  recording: AudioRecording | null;
  loading?: boolean;
  onUpdated: (updated: AudioRecording) => void;
  onNotify: (msg: string) => void;
}

/** Below this word probability a word is shown as uncertain in the transcript. */
const LOW_WORD_P = 0.55;
/** Detections closer than this are one suspicious moment. */
const MOMENT_GAP_SEC = 15;
/** Moments listed before "show more", so the transcript stays close. */
const MOMENTS_SHOWN = 4;
/** After a manual scroll in the transcript, auto-follow waits this long. */
const FOLLOW_PAUSE_MS = 10_000;

interface Evidence {
  t: number;
  kind: "kw" | "ai";
  label: string;
  list?: string;
  context: string;
  token?: string;
  confidence?: number | null;
  uncertain: boolean;
  occurrences: number;
}

interface Moment {
  start: number;
  items: Evidence[];
  context: string;
  tokens: string[];
}

const fold = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "");

function highlight(text: string, tokens: string[]): React.ReactNode {
  const escaped = Array.from(new Set(tokens.map((t) => t.trim()).filter(Boolean)))
    .sort((a, b) => b.length - a.length)
    .map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  if (!text || !escaped.length) return text;
  const parts = text.split(new RegExp(`(\\b(?:${escaped.join("|")})\\b)`, "gi"));
  return parts.map((p, i) => (i % 2 ? <mark key={i}>{p}</mark> : <React.Fragment key={i}>{p}</React.Fragment>));
}

/** Retained detections grouped into moments: one entry per keyword per moment, no duplicates. */
function buildMoments(matches: KeywordMatch[], signals: SemanticSignal[]): Moment[] {
  const items: Evidence[] = [
    ...matches
      .filter((m) => isRetained(m.assessment))
      .map<Evidence>((m) => ({
        t: m.timestamp_sec,
        kind: "kw",
        label: m.keyword,
        list: m.list_name,
        context: (m.context_snippet || m.matched_text || "").replace(/^…\s*/, ""),
        token: m.matched_text,
        confidence: m.confidence,
        uncertain: m.assessment === "LOW_CONFIDENCE",
        occurrences: Math.max(1, m.occurrences ?? 1),
      })),
    ...signals.map<Evidence>((s) => ({
      t: s.timestamp_sec,
      kind: "ai",
      label: s.label,
      context: s.excerpt || "",
      confidence: s.confidence,
      uncertain: false,
      occurrences: 1,
    })),
  ].sort((a, b) => a.t - b.t);

  const moments: Moment[] = [];
  for (const it of items) {
    const last = moments[moments.length - 1];
    if (last && it.t - last.items[last.items.length - 1].t <= MOMENT_GAP_SEC) {
      const dup = last.items.find((x) => x.kind === it.kind && fold(x.label) === fold(it.label));
      if (dup) {
        dup.occurrences += it.occurrences;
        dup.uncertain = dup.uncertain && it.uncertain;
      } else {
        last.items.push(it);
      }
    } else {
      moments.push({ start: it.t, items: [it], context: "", tokens: [] });
    }
  }
  for (const m of moments) {
    m.context = m.items.reduce((best, x) => (x.context.length > best.length ? x.context : best), "");
    m.tokens = m.items.map((x) => x.token || "").filter(Boolean);
  }
  return moments;
}

const LLM_LABEL: Record<string, { text: string; tone: "fraud" | "clean" | "neutral" }> = {
  FRAUD: { text: "Second avis IA : fraude probable", tone: "fraud" },
  LEGIT: { text: "Second avis IA : conversation légitime", tone: "clean" },
  TRANSCRIPTION_ERROR: { text: "Second avis IA : erreur de transcription probable", tone: "neutral" },
};

export default function ForensicInspector({ recording, loading, onUpdated, onNotify }: Props) {
  const player = useRef<AudioTimelineHandle>(null);
  const transcriptBox = useRef<HTMLOListElement>(null);
  const [note, setNote] = useState("");
  const [noteOpen, setNoteOpen] = useState(false);
  const [saving, setSaving] = useState<string | null>(null);
  const [time, setTime] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [reanalyzing, setReanalyzing] = useState(false);
  const [allMoments, setAllMoments] = useState(false);

  useEffect(() => {
    setNote(recording?.reviewerNote || "");
    setNoteOpen(Boolean(recording?.reviewerNote));
    setAllMoments(false);
    setPlaying(false);
    setTime(0);
  }, [recording?.id, recording?.reviewerNote]);

  const matches = useMemo(() => safeJsonParse<KeywordMatch[]>(recording?.matchesJson, []), [recording?.matchesJson]);
  const segments = useMemo(() => safeJsonParse<TranscriptSegment[]>(recording?.segmentsJson, []), [recording?.segmentsJson]);
  const signals = useMemo(() => safeJsonParse<SemanticSignal[]>(recording?.semanticSignalsJson, []), [recording?.semanticSignalsJson]);
  const moments = useMemo(() => buildMoments(matches, signals), [matches, signals]);
  const discarded = useMemo(() => {
    const seen = new Set<string>();
    return matches
      .filter((m) => !isRetained(m.assessment))
      .filter((m) => {
        const k = `${fold(m.keyword)}@${Math.round(m.timestamp_sec / MOMENT_GAP_SEC)}`;
        if (seen.has(k)) return false;
        seen.add(k);
        return true;
      });
  }, [matches]);
  const tokens = useMemo(
    () => matches.filter((m) => isRetained(m.assessment)).map((m) => m.matched_text),
    [matches]
  );
  const foldedTokens = useMemo(() => new Set(tokens.flatMap((t) => t.split(/\s+/)).map(fold).filter(Boolean)), [tokens]);
  const markers = useMemo<TimelineMarker[]>(
    () =>
      moments.flatMap((mo) =>
        mo.items.map((it) => ({ t: it.t, label: it.label, kind: it.kind === "ai" ? "ai" : it.uncertain ? "weak" : "kw" }))
      ),
    [moments]
  );
  const currentSeg = segments.findIndex((s) => time >= s.start_sec && time < s.end_sec);

  // Last time the auditor scrolled the transcript by hand: auto-follow pauses for a while
  const manualScrollAt = useRef(0);

  // Keeps the spoken passage visible inside the transcript box (without scrolling the page),
  // only while the audio plays and the auditor is not reading elsewhere
  useEffect(() => {
    const box = transcriptBox.current;
    if (!box || currentSeg < 0 || !playing) return;
    if (Date.now() - manualScrollAt.current < FOLLOW_PAUSE_MS) return;
    const el = box.children[currentSeg] as HTMLElement | undefined;
    if (!el) return;
    // Positions measured on screen: the list is position:relative, so offsetTop values
    // are relative to it and subtracting the list's own offset sent the box back to the top.
    const boxRect = box.getBoundingClientRect();
    const r = el.getBoundingClientRect();
    if (r.top < boxRect.top || r.bottom > boxRect.bottom) {
      const top = r.top - boxRect.top + box.scrollTop;
      box.scrollTo({ top: Math.max(0, top - box.clientHeight / 3), behavior: "smooth" });
    }
  }, [currentSeg, playing]);

  const submit = async (status: "CONFIRMED_FRAUD" | "FALSE_POSITIVE" | "TRANSCRIPTION_ERROR" | "PENDING") => {
    if (!recording) return;
    setSaving(status);
    try {
      const updated = await updateReviewStatus(recording.id, status, note);
      onUpdated(updated);
      onNotify(
        status === "CONFIRMED_FRAUD"
          ? "Fraude confirmée. L'appel rejoint le jeu d'entraînement."
          : status === "FALSE_POSITIVE"
          ? "Faux positif enregistré. L'appel rejoint le jeu d'entraînement."
          : status === "TRANSCRIPTION_ERROR"
          ? "Erreur de transcription notée : l'appel est exclu du jeu d'entraînement."
          : "Qualification retirée."
      );
    } catch (e) {
      onNotify(e instanceof Error ? e.message : "La qualification n'a pas été enregistrée. Réessayez.");
    } finally {
      setSaving(null);
    }
  };

  const reanalyze = async () => {
    if (!recording) return;
    setReanalyzing(true);
    onNotify("Ré-analyse en cours : transcription et détection…");
    try {
      const updated = await reanalyzeRecording(recording.id);
      onUpdated(updated);
      onNotify(
        updated.verdict === "ERROR"
          ? "La ré-analyse a encore échoué : voir le détail dans l'inspecteur."
          : `Ré-analyse terminée : ${verdictLabel(updated.verdict)}${updated.verdict === "NO_SPEECH" ? "" : `, score ${updated.riskScore}/100`}.`
      );
    } catch (e) {
      onNotify(e instanceof Error ? e.message : "La ré-analyse a échoué.");
    } finally {
      setReanalyzing(false);
    }
  };

  if (!recording) {
    return (
      <Panel as="aside" className={styles.panel} aria-label="Inspecteur" aria-busy={loading || undefined} data-reveal>
        <EmptyState title={loading ? "Ouverture de l'appel…" : "Choisissez un appel"}>
          {loading
            ? "Chargement de la transcription et des détections."
            : "Sélectionnez un enregistrement dans la liste pour l'écouter, lire la transcription et le qualifier."}
        </EmptyState>
      </Panel>
    );
  }

  const tone = verdictTone(recording.verdict);
  const call = callParties(recording);
  const reliability = confidenceLevel(recording.transcriptConfidence);
  const llm = recording.llmReview ? LLM_LABEL[recording.llmReview] : null;
  const hasSpeech = tone !== "silent" && tone !== "error";
  const reviewTone =
    recording.reviewStatus === "CONFIRMED_FRAUD" ? "fraud" : recording.reviewStatus === "FALSE_POSITIVE" ? "clean" : "neutral";

  return (
    <Panel as="aside" className={styles.panel} aria-label="Inspecteur de l'appel" data-reveal>
      <FadeSwap swapKey={recording.id} className={styles.swap}>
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
              {call.time && ` à ${call.time}`} · {recording.durationSec ? formatTime(recording.durationSec) : "--:--"}
              {recording.speechSec ? ` (parole ${formatTime(recording.speechSec)})` : ""} · {recording.fileName}
            </p>
          </div>
          <div className={styles.headSide}>
            <div className={`${styles.risk} ${styles[tone]}`} aria-label={`Score ${recording.riskScore} sur 100, ${verdictLabel(recording.verdict)}`}>
              <span className={styles.riskValue}>{hasSpeech ? recording.riskScore : "–"}</span>
              <span className={styles.riskText}>
                <span className={styles.riskLabel}>{verdictLabel(recording.verdict)}</span>
                {reliability && hasSpeech && (
                  <span className={`${styles.reliability} ${styles[`rel_${reliability.tone}`]}`} title="Probabilité moyenne des mots transcrits">
                    Transcription {reliability.label.toLowerCase()} · {Math.round((recording.transcriptConfidence ?? 0) * 100)} %
                  </span>
                )}
              </span>
            </div>
            <span className={styles.riskHelp}>
              <InfoTip title="Score, verdict et fiabilité">
                {HELP.score.body}
                <p><b>{HELP.verdicts.title}</b></p>
                {HELP.verdicts.body}
                {reliability && hasSpeech && (
                  <>
                    <p><b>{HELP.reliability.title}</b></p>
                    {HELP.reliability.body}
                  </>
                )}
              </InfoTip>
            </span>
            <Button id="btn-reanalyze" size="sm" variant={tone === "error" ? "primary" : "ghost"} loading={reanalyzing} onClick={reanalyze}>
              Ré-analyser
            </Button>
          </div>
        </header>

        <div className={styles.body}>
          <AudioTimeline ref={player} src={`/api/recordings/${recording.id}/audio`} duration={recording.durationSec} markers={markers} onTime={setTime} onPlayingChange={setPlaying} />

          {tone === "error" && (
            <section className={styles.errorBox} role="alert">
              <h3>L&apos;analyse de cet appel a échoué</h3>
              <p className="mono">{recording.aiExplanation || "Erreur inconnue."}</p>
              <p>Corrigez la cause (service IA arrêté, audio illisible…) puis cliquez sur « Ré-analyser ».</p>
            </section>
          )}

          {tone === "silent" && (
            <section className={styles.silentBox}>
              <h3>Aucune parole dans cet appel</h3>
              <p>Sonnerie, messagerie vide ou silence. Rien à auditer ; si vous pensez que c&apos;est une erreur, relancez l&apos;analyse.</p>
            </section>
          )}

          {hasSpeech && (
            <section className={`${styles.synthesis} ${styles[`syn_${tone}`] ?? ""}`} aria-label="Synthèse">
              <span className={styles.synHelp}>
                <Help k="synthesis" />
              </span>
              <p className={styles.synText}>{recording.aiExplanation || "Pas d'explication pour cet appel."}</p>
              {(llm || recording.potentialFalsePositiveHint) && (
                <div className={styles.synTags}>
                  {llm && <Badge tone={llm.tone}>{llm.text}</Badge>}
                  {recording.potentialFalsePositiveHint && <Badge tone="neutral">Faux positif possible : écoutez le passage</Badge>}
                </div>
              )}
            </section>
          )}

          {moments.length > 0 && (
            <section aria-label="Moments suspects">
              <div className={styles.sectionHead}>
                <h3>
                  Moments suspects <Help k="moments" />
                  {moments.some((mo) => mo.items.some((it) => it.kind === "ai")) && <Help k="aiSignals" />}
                </h3>
                <span>
                  {moments.length} passage{moments.length > 1 ? "s" : ""}
                </span>
              </div>
              <ol className={styles.moments}>
                {(allMoments ? moments : moments.slice(0, MOMENTS_SHOWN)).map((mo, i) => (
                  <li key={i}>
                    <button type="button" className={styles.moment} onClick={() => player.current?.seek(Math.max(0, mo.start - 2))}>
                      <span className={`${styles.momentTime} mono`}>{formatTime(mo.start)}</span>
                      <span className={styles.momentBody}>
                        <span className={styles.chips}>
                          {mo.items.map((it, j) => (
                            <span
                              key={j}
                              className={`${styles.chip} ${it.kind === "ai" ? styles.chipAi : it.list === "LISTE_1" ? styles.chipL1 : styles.chipL2} ${
                                it.uncertain ? styles.chipUncertain : ""
                              }`}
                              title={
                                it.kind === "ai"
                                  ? `Signal IA · ${Math.round((it.confidence ?? 0) * 100)} %`
                                  : `${it.list === "LISTE_1" ? "Liste 1" : "Liste 2"}${
                                      it.confidence != null ? ` · confiance de transcription ${Math.round(it.confidence * 100)} %` : ""
                                    }`
                              }
                            >
                              {it.kind === "ai" ? "IA · " : ""}
                              {it.label}
                              {it.occurrences > 1 && <span className={styles.times}>×{it.occurrences}</span>}
                              {it.uncertain && <span className={styles.unsure}>incertain</span>}
                            </span>
                          ))}
                        </span>
                        {mo.context && <q className={styles.quote}>{highlight(mo.context, mo.tokens)}</q>}
                      </span>
                    </button>
                  </li>
                ))}
              </ol>
              {moments.length > MOMENTS_SHOWN && (
                <button type="button" className={styles.more} onClick={() => setAllMoments((v) => !v)} aria-expanded={allMoments}>
                  {allMoments ? "Afficher moins" : `Voir les ${moments.length - MOMENTS_SHOWN} autres passages`}
                </button>
              )}
            </section>
          )}

          {discarded.length > 0 && (
            <details className={styles.discarded}>
              <summary>
                {discarded.length} détection{discarded.length > 1 ? "s" : ""} écartée{discarded.length > 1 ? "s" : ""} automatiquement
                <Help k="discarded" />
              </summary>
              <ul>
                {discarded.map((m, i) => (
                  <li key={i}>
                    <button type="button" onClick={() => player.current?.seek(Math.max(0, m.timestamp_sec - 2))}>
                      <span className="mono">{formatTime(m.timestamp_sec)}</span>
                      <strong>« {m.matched_text || m.keyword} »</strong>
                      <span>
                        {m.reason ||
                          (m.assessment === "LIKELY_MISHEARD" ? "probablement mal transcrit" : "contexte métier normal")}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </details>
          )}

          {hasSpeech && (
            <section className={styles.transcript}>
              <div className={styles.sectionHead}>
                <h3>
                  Transcription <Help k="transcript" />
                </h3>
                <span>
                  {segments.length} passage{segments.length > 1 ? "s" : ""}
                  {segments.some((s) => s.words?.length) && " · mots incertains soulignés"}
                </span>
              </div>
              {segments.length > 0 ? (
                <ol
                  ref={transcriptBox}
                  className={styles.segments}
                  onWheel={() => (manualScrollAt.current = Date.now())}
                  onTouchMove={() => (manualScrollAt.current = Date.now())}
                  onKeyDown={() => (manualScrollAt.current = Date.now())}
                  onPointerDown={(e) => {
                    // dragging the scrollbar
                    if (e.target === e.currentTarget) manualScrollAt.current = Date.now();
                  }}
                >
                  {segments.map((seg, i) => (
                    <li key={i}>
                      <button
                        id={`transcript-seg-${i}`}
                        type="button"
                        className={`${styles.segment} ${i === currentSeg ? styles.current : ""}`}
                        onClick={() => {
                          manualScrollAt.current = 0; // clicking a passage resumes following
                          player.current?.seek(seg.start_sec);
                        }}
                      >
                        <span className={`${styles.segTime} mono`}>{formatTime(seg.start_sec)}</span>
                        <span className={styles.segText}>
                          {seg.words?.length
                            ? seg.words.map((w, j) => {
                                const hit = foldedTokens.has(fold(w.w));
                                const low = w.p < LOW_WORD_P;
                                const cls = [hit ? styles.hit : "", low ? styles.low : ""].filter(Boolean).join(" ");
                                return (
                                  <React.Fragment key={j}>
                                    {j > 0 && " "}
                                    {cls ? (
                                      <span className={cls} title={low ? `Mot incertain (${Math.round(w.p * 100)} %)` : undefined}>
                                        {w.w.trim()}
                                      </span>
                                    ) : (
                                      w.w.trim()
                                    )}
                                  </React.Fragment>
                                );
                              })
                            : highlight(seg.text, tokens)}
                        </span>
                      </button>
                    </li>
                  ))}
                </ol>
              ) : (
                <p className={styles.plain}>{recording.transcript ? highlight(recording.transcript, tokens) : "Aucun texte."}</p>
              )}
            </section>
          )}
        </div>

        <footer className={styles.review} aria-label="Qualification">
          {noteOpen && (
            <TextArea
              id="auditor-review-note"
              rows={2}
              className={styles.note}
              placeholder="Note d'audit (optionnel) : motif, matricule, référence du dossier"
              aria-label="Note d'audit"
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
          )}
          <div className={styles.reviewBar}>
            <Badge tone={reviewTone}>{REVIEW_LABEL[recording.reviewStatus] ?? "À qualifier"}</Badge>
            <Help k="review" />
            <button type="button" className={styles.noteToggle} onClick={() => setNoteOpen((v) => !v)} aria-expanded={noteOpen}>
              {noteOpen ? "Masquer la note" : note ? "Note ✎" : "Ajouter une note"}
            </button>
            <div className={styles.reviewActions}>
              {recording.reviewStatus !== "PENDING" && (
                <Button variant="ghost" size="sm" disabled={!!saving} onClick={() => submit("PENDING")}>
                  Retirer
                </Button>
              )}
              <Button
                id="btn-mark-transcription-error"
                size="sm"
                variant="secondary"
                loading={saving === "TRANSCRIPTION_ERROR"}
                disabled={!!saving}
                onClick={() => submit("TRANSCRIPTION_ERROR")}
                title="La détection vient d'un mot mal transcrit : exclu du jeu d'entraînement"
              >
                Erreur de transcription
              </Button>
              <Button id="btn-mark-legitimate" size="sm" variant="success" loading={saving === "FALSE_POSITIVE"} disabled={!!saving} onClick={() => submit("FALSE_POSITIVE")}>
                Faux positif
              </Button>
              <Button id="btn-confirm-fraud" size="sm" variant="danger" loading={saving === "CONFIRMED_FRAUD"} disabled={!!saving} onClick={() => submit("CONFIRMED_FRAUD")}>
                Confirmer la fraude
              </Button>
            </div>
          </div>
        </footer>
      </FadeSwap>
    </Panel>
  );
}
