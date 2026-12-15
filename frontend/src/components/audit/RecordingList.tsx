"use client";

import { motion } from "framer-motion";
import { useEffect, useRef } from "react";
import type { RecordingSummary } from "@/lib/types";
import { callParties, confidenceLevel, keywordList, verdictLabel, verdictTone } from "@/lib/format";
import Badge from "../ui/Badge";
import EmptyState from "../ui/EmptyState";
import { Panel, PanelHeader } from "../ui/Panel";
import styles from "./RecordingList.module.css";
import { HELP } from "../help/glossary";
import InfoTip from "../ui/InfoTip";

interface Props {
  recordings: RecordingSummary[];
  total: number;
  onLoadMore: () => void;
  loadingMore: boolean;
  selectedId: number | null;
  onSelect: (id: number) => void;
  onScan: () => void;
}

/** "« Cash » 00:03 — on paie en liquide" → label + quote (summary computed by the backend). */
function reasonOf(rec: RecordingSummary): { label: string; quote?: string } | null {
  const s = rec.alertSummary?.trim();
  if (!s) return null;
  if (s.startsWith("Échec")) return { label: "Échec", quote: s.replace(/^Échec\s*:\s*/, "") || undefined };
  const i = s.indexOf(" — ");
  return i < 0 ? { label: s } : { label: s.slice(0, i), quote: s.slice(i + 3) };
}

export default function RecordingList({ recordings, total, onLoadMore, loadingMore, selectedId, onSelect, onScan }: Props) {
  const sentinel = useRef<HTMLLIElement>(null);
  const hasMore = recordings.length < total;

  // Infinite scroll: next page when the end of the list becomes visible
  useEffect(() => {
    const el = sentinel.current;
    if (!el || !hasMore) return;
    const io = new IntersectionObserver((entries) => entries.some((e) => e.isIntersecting) && onLoadMore(), { rootMargin: "240px" });
    io.observe(el);
    return () => io.disconnect();
  }, [hasMore, onLoadMore]);

  return (
    <Panel className={styles.panel} aria-label="Enregistrements" data-reveal>
      <PanelHeader
        title={
          <>
            Enregistrements{" "}
            <InfoTip title="Verdicts et score">
              {HELP.verdicts.body}
              <p><b>{HELP.score.title}</b></p>
              {HELP.score.body}
              <p><b>« transcription moyenne / faible »</b> sous un appel : la fiabilité du texte (voir la légende).</p>
            </InfoTip>
          </>
        }
        subtitle={
          total > 0
            ? `${recordings.length.toLocaleString("fr-FR")} affichés sur ${total.toLocaleString("fr-FR")}`
            : "Aucun résultat pour ces filtres"
        }
      />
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
            const call = callParties(rec);
            const reason = tone === "fraud" || tone === "suspect" || tone === "error" ? reasonOf(rec) : null;
            const reliability = tone === "fraud" || tone === "suspect" ? confidenceLevel(rec.transcriptConfidence) : null;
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
                      {reliability && reliability.tone !== "clean" && (
                        <span className={styles[`rel_${reliability.tone}`]} title="Fiabilité de la transcription">
                          transcription {reliability.label.toLowerCase()}
                        </span>
                      )}
                      {rec.reviewStatus === "CONFIRMED_FRAUD" && <span className={styles.reviewFraud}>Confirmé</span>}
                      {rec.reviewStatus === "FALSE_POSITIVE" && <span className={styles.reviewOk}>Faux positif</span>}
                      {rec.reviewStatus === "TRANSCRIPTION_ERROR" && <span className={styles.reviewMuted}>Erreur de transcription</span>}
                    </span>
                    {reason ? (
                      <span className={`${styles.reason} ${styles[`reason_${tone}`] ?? ""}`}>
                        <strong>{reason.label}</strong>
                        {reason.quote && <span className={styles.reasonQuote}>{reason.quote}</span>}
                      </span>
                    ) : kws.length > 0 ? (
                      <span className={styles.kws}>
                        {kws.slice(0, 4).map((k) => (
                          <span key={k} className={styles.kw}>
                            {k}
                          </span>
                        ))}
                        {kws.length > 4 && <span className={styles.more}>+{kws.length - 4}</span>}
                      </span>
                    ) : tone === "silent" ? (
                      <span className={styles.excerpt}>Sonnerie ou silence : aucune parole détectée.</span>
                    ) : (
                      rec.excerpt && <span className={styles.excerpt}>{rec.excerpt}</span>
                    )}
                  </span>
                </button>
              </li>
            );
          })}
          {hasMore && (
            <li ref={sentinel} className={styles.more_row}>
              <button type="button" className={styles.loadMore} onClick={onLoadMore} disabled={loadingMore}>
                {loadingMore ? "Chargement…" : `Afficher plus (${(total - recordings.length).toLocaleString("fr-FR")} restants)`}
              </button>
            </li>
          )}
        </ul>
      )}
    </Panel>
  );
}
