"use client";

import { useMemo, useState } from "react";
import type { FolderStat } from "@/lib/types";
import { DATE_FOLDER_RE, dayLabel } from "@/lib/format";
import CountUp from "../animation/CountUp";
import DataTable, { type Column } from "../table/DataTable";
import Button from "../ui/Button";
import { TextInput } from "../ui/Field";
import { Panel, PanelHeader } from "../ui/Panel";
import LiveScanPanel from "./LiveScanPanel";
import styles from "./FoldersView.module.css";

interface Props {
  stats: FolderStat[];
  /** Opens the Surveillance tab filtered on that folder. */
  onOpen: (folder: string, verdict?: string) => void;
  onGoToNas: () => void;
  scanRunning: boolean;
  onOpenRecording: (folder: string, id: number) => void;
}

const when = new Intl.DateTimeFormat("fr-FR", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });

function hours(sec: number): string {
  if (!sec) return "–";
  const m = Math.round(sec / 60);
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, "0")}`;
}

/** Every NAS folder that already has analyzed calls, with counts and a direct link to its calls. */
export default function FoldersView({ stats, onOpen, onGoToNas, scanRunning, onOpenRecording }: Props) {
  const [query, setQuery] = useState("");
  const [onlyAlerts, setOnlyAlerts] = useState(false);

  const rows = useMemo(
    () =>
      stats
        .filter((f) => f.dateFolder.includes(query.trim()))
        .filter((f) => !onlyAlerts || f.fraud + f.suspect > 0)
        .sort((a, b) => b.dateFolder.localeCompare(a.dateFolder)),
    [stats, query, onlyAlerts]
  );

  const totals = useMemo(
    () =>
      stats.reduce(
        (acc, f) => ({
          calls: acc.calls + f.total,
          fraud: acc.fraud + f.fraud,
          errors: acc.errors + f.errors,
          noSpeech: acc.noSpeech + f.noSpeech,
        }),
        { calls: 0, fraud: 0, errors: 0, noSpeech: 0 }
      ),
    [stats]
  );

  const columns: Column<FolderStat>[] = [
    {
      key: "folder",
      header: "Dossier",
      render: (f) => (
        <button type="button" className={styles.folder} onClick={() => onOpen(f.dateFolder)}>
          <span className="mono">{f.dateFolder}</span>
          {DATE_FOLDER_RE.test(f.dateFolder) && <span className={styles.day}>{dayLabel(f.dateFolder)}</span>}
        </button>
      ),
    },
    { key: "total", header: "Appels", align: "right", mono: true, render: (f) => f.total.toLocaleString("fr-FR") },
    {
      key: "speech",
      header: "Avec parole",
      align: "right",
      mono: true,
      render: (f) => Math.max(0, f.total - f.noSpeech - f.errors).toLocaleString("fr-FR"),
    },
    {
      key: "fraud",
      header: "Alertes",
      align: "right",
      mono: true,
      render: (f) =>
        f.fraud > 0 ? (
          <button type="button" className={styles.fraud} onClick={() => onOpen(f.dateFolder, "FRAUD")}>
            {f.fraud}
          </button>
        ) : (
          "0"
        ),
    },
    {
      key: "suspect",
      header: "Dont IA",
      align: "right",
      mono: true,
      render: (f) => (f.suspect > 0 ? <span className={styles.suspect}>{f.suspect}</span> : "0"),
    },
    { key: "silent", header: "Sans parole", align: "right", mono: true, render: (f) => f.noSpeech.toLocaleString("fr-FR") },
    {
      key: "errors",
      header: "Erreurs",
      align: "right",
      mono: true,
      render: (f) =>
        f.errors > 0 ? (
          <button type="button" className={styles.error} onClick={() => onOpen(f.dateFolder, "ERROR")}>
            {f.errors}
          </button>
        ) : (
          "0"
        ),
    },
    { key: "dur", header: "Durée audio", align: "right", mono: true, render: (f) => hours(f.totalDurationSec) },
    {
      key: "last",
      header: "Analysé le",
      mono: true,
      render: (f) => (f.lastAnalyzedAt ? when.format(new Date(f.lastAnalyzedAt)) : "–"),
    },
    {
      key: "open",
      header: <span className="visually-hidden">Action</span>,
      align: "right",
      render: (f) => (
        <Button size="sm" onClick={() => onOpen(f.dateFolder)}>
          Voir les appels
        </Button>
      ),
    },
  ];

  return (
    <div className={styles.view}>
      <LiveScanPanel scanRunning={scanRunning} onOpenRecording={onOpenRecording} />
      <section className={styles.summary} aria-label="Résumé" data-reveal>
        <div>
          <span className={styles.label}>Dossiers analysés</span>
          <CountUp value={stats.length} className={styles.value} />
        </div>
        <div>
          <span className={styles.label}>Appels</span>
          <CountUp value={totals.calls} className={styles.value} />
        </div>
        <div>
          <span className={styles.label}>Alertes</span>
          <CountUp value={totals.fraud} className={`${styles.value} ${styles.fraudValue}`} />
        </div>
        <div>
          <span className={styles.label}>Sans parole</span>
          <CountUp value={totals.noSpeech} className={styles.value} />
        </div>
        <div>
          <span className={styles.label}>Erreurs</span>
          <CountUp value={totals.errors} className={styles.value} />
        </div>
      </section>

      <Panel data-reveal>
        <PanelHeader
          title="Dossiers analysés"
          subtitle="Chaque jour du NAS déjà traité. Cliquez un dossier pour ouvrir ses appels."
          actions={
            <div className={styles.tools}>
              <label htmlFor="folders-search" className="visually-hidden">
                Rechercher un dossier
              </label>
              <TextInput
                id="folders-search"
                type="search"
                placeholder="2025-04, 2026-12-01…"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                className={styles.search}
              />
              <label className={styles.check}>
                <input type="checkbox" checked={onlyAlerts} onChange={(e) => setOnlyAlerts(e.target.checked)} />
                Avec alertes seulement
              </label>
            </div>
          }
        />
        <DataTable
          caption="Dossiers analysés"
          columns={columns}
          rows={rows}
          rowKey={(f) => f.dateFolder}
          empty={
            stats.length === 0 ? (
              <span>
                Aucun dossier analysé pour l&apos;instant.{" "}
                <button type="button" className={styles.link} onClick={onGoToNas}>
                  Choisir un jour à scanner
                </button>
              </span>
            ) : (
              "Aucun dossier ne correspond."
            )
          }
        />
      </Panel>
    </div>
  );
}
