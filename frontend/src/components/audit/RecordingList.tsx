"use client";

import { motion } from "framer-motion";
import type { AudioRecording, KeywordMatch, SemanticSignal } from "@/lib/types";
import { keywordList, parseCallName, safeJsonParse, verdictLabel, verdictTone } from "@/lib/format";
import Badge from "../ui/Badge";
import EmptyState from "../ui/EmptyState";
import { Panel, PanelHeader } from "../ui/Panel";
import styles from "./RecordingList.module.css";

interface Props {
  recordings: AudioRecording[];
  selectedId: number | null;
  onSelect: (id: number) => void;
  onScan: () => void;
}

/** One line telling the auditor why the call was flagged, quoting what was said. */
function reasonOf(rec: AudioRecording): { label: string; quote?: string } | null {
  if (rec.verdict === "ERROR") return { label: "Échec", quote: rec.aiExplanation?.replace(/^Erreur lors de l'analyse audio : /, "") || undefined };
  if (rec.verdict === "NO_SPEECH") return null;
  const matches = safeJsonParse<KeywordMatch[]>(rec.matchesJson, []);
  if (matches.length) {
    const m = matches.find((x) => x.list_name === "LISTE_1") ?? matches[0];
    return { label: `« ${m.keyword} »`, quote: m.context_snippet || m.matched_text };
  }
  const signals = safeJsonParse<SemanticSignal[]>(rec.semanticSignalsJson, []);
  if (signals.length) {
    const s = [...signals].sort((a, b) => b.confidence - a.confidence)[0];
    return { label: s.label, quote: s.excerpt };
  }
  return null;
}

export default function RecordingList({ recordings, selectedId, onSelect, onScan }: Props) {
  return (
    <Panel className={styles.panel} aria-label="Enregistrements" data-reveal>
      <PanelHeader title="Enregistrements" subtitle={`${recordings.length.toLocaleString("fr-FR")} dans cette vue, les plus à risque en premier`} />
      {recordings.length === 0 ? (
        <EmptyState
          title="Aucun appel dans cette vue"
          action={
            <button type="button" className={styles.linkBtn} onClick={onScan}>
              Scanner le NAS
            </button>
          }
        >
          Changez les filtres, ou lancez un scan pour transcrire les nouveaux enregistrements.
        </EmptyState>
      ) : (
        <ul className={styles.list}>
          {recordings.map((rec) => {
            const active = rec.id === selectedId;
            const tone = verdictTone(rec.verdict);
            const kws = keywordList(rec.matchedKeywordsSummary);
            const call = parseCallName(rec.fileName);
            const reason = tone === "fraud" || tone === "suspect" || tone === "error" ? reasonOf(rec) : null;
            return (
              <li key={rec.id}>
                <button
                  id={`recording-row-${rec.id}`}
                  type="button"
                  className={`${styles.row} ${active ? styles.active : ""}`}
                  aria-current={active ? "true" : undefined}
                  onClick={() => onSelect(rec.id)}
                >
                  {active && <motion.span layoutId="rec-selection" className={styles.selection} transition={{ type: "spring", stiffness: 500, damping: 40 }} />}
                  <span className={`${styles.score} ${styles[tone]}`} aria-label={`Score de risque ${rec.riskScore}`}>
                    {tone === "error" ? "!" : tone === "silent" ? "–" : rec.riskScore}
                  </span>
                  <span className={styles.main}>
                    <span className={styles.topLine}>
                      {call.from ? (
                        <span className={`${styles.call} mono`}>
                          {call.from}
                          <span className={styles.arrow} aria-hidden="true">
                            ›
                          </span>
                          {call.to}
                        </span>
                      ) : (
                        <span className={styles.call}>{rec.fileName}</span>
                      )}
                      <Badge tone={tone}>{verdictLabel(rec.verdict)}</Badge>
                    </span>
                    <span className={`${styles.meta} mono`}>
                      {rec.dateFolder}
                      {call.time && ` ${call.time}`}
                      {rec.durationSec ? ` · ${Math.round(rec.durationSec)} s` : ""}
                      {rec.reviewStatus === "CONFIRMED_FRAUD" && <span className={styles.reviewFraud}>Confirmé</span>}
                      {rec.reviewStatus === "FALSE_POSITIVE" && <span className={styles.reviewOk}>Faux positif</span>}
                    </span>
                    {kws.length > 0 && (
                      <span className={styles.kws}>
                        {kws.slice(0, 4).map((k) => (
                          <span key={k} className={styles.kw}>
                            {k}
                          </span>
                        ))}
                        {kws.length > 4 && <span className={styles.more}>+{kws.length - 4}</span>}
                      </span>
                    )}
                    {reason ? (
                      <span className={`${styles.reason} ${styles[`reason_${tone}`] ?? ""}`}>
                        <strong>{reason.label}</strong>
                        {reason.quote && <span className={styles.reasonQuote}>{reason.quote}</span>}
                      </span>
                    ) : tone === "silent" ? (
                      <span className={styles.excerpt}>Sonnerie ou silence : aucune parole détectée.</span>
                    ) : (
                      rec.transcript && <span className={styles.excerpt}>{rec.transcript}</span>
                    )}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </Panel>
  );
}
