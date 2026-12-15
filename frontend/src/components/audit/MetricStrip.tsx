"use client";

import type { OverviewStats } from "@/lib/types";
import CountUp from "../animation/CountUp";
import styles from "./MetricStrip.module.css";

interface Props {
  overview: OverviewStats | null;
  activeFilter: string;
  onFilter: (filter: string) => void;
}

/** Key counters that double as verdict filters. */
export default function MetricStrip({ overview, activeFilter, onFilter }: Props) {
  const items = [
    {
      id: "ALL",
      label: "Appels analysés",
      value: overview?.totalRecordings ?? 0,
      sub: `${(overview?.cleanRecordings ?? 0).toLocaleString("fr-FR")} sans anomalie · ${(overview?.noSpeechRecordings ?? 0).toLocaleString("fr-FR")} sans parole`,
      tone: "",
    },
    {
      id: "FRAUD",
      label: "Alertes fraude",
      value: overview?.fraudAlertsTotal ?? 0,
      sub: `${overview?.keywordAlerts ?? 0} déclenchées par mots-clés`,
      tone: styles.fraud,
    },
    {
      id: "TO_REVIEW",
      label: "À vérifier",
      value: overview?.toReviewAlerts ?? 0,
      sub: "Signal faible ou transcription incertaine",
      tone: styles.suspect,
    },
    {
      id: "SUSPECT_AI",
      label: "Signalés par l'IA",
      value: overview?.suspectAiAlerts ?? 0,
      sub: "Langage codé, sans mot-clé exact",
      tone: styles.suspect,
    },
    {
      id: "PENDING_REVIEW",
      label: "À qualifier",
      value: overview?.pendingReview ?? 0,
      sub: `${overview?.annotatedDatasetCount ?? 0} déjà qualifiés`,
      tone: styles.gold,
    },
  ];

  return (
    <section className={styles.strip} aria-label="Indicateurs et filtres" data-reveal>
      {items.map((it) => {
        const active = activeFilter === it.id;
        return (
          <button
            key={it.id}
            id={`metric-${it.id.toLowerCase()}`}
            type="button"
            aria-pressed={active}
            className={`${styles.item} ${active ? styles.active : ""}`}
            onClick={() => onFilter(it.id)}
          >
            <span className={styles.label}>{it.label}</span>
            <CountUp value={it.value} className={`${styles.value} ${it.tone}`} />
            <span className={styles.sub}>{it.sub}</span>
          </button>
        );
      })}
    </section>
  );
}
