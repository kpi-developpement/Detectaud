"use client";

import { useMemo, useState } from "react";
import { clearRecordings, triggerNasScan } from "@/lib/api";
import type { FolderStat } from "@/lib/types";
import { DATE_FOLDER_RE, dayLabel } from "@/lib/format";
import CountUp from "../animation/CountUp";
import DataTable, { type Column } from "../table/DataTable";
import Button from "../ui/Button";
import { TextInput } from "../ui/Field";
import { Panel, PanelHeader } from "../ui/Panel";
import LiveScanPanel from "./LiveScanPanel";
import styles from "./FoldersView.module.css";
import Help from "../help/Help";

interface Props {
  stats: FolderStat[];
  /** Opens the Surveillance tab filtered on that folder. */
  onOpen: (folder: string, verdict?: string) => void;
  onGoToNas: () => void;
  scanRunning: boolean;
  onOpenRecording: (folder: string, id: number) => void;
  /** Reloads counters and folders after a cleanup or a rescan. */
  onChanged: () => Promise<void> | void;
  onNotify: (msg: string) => void;
}

/** What the confirmation bar is about to clear: some folders, or everything. */
type Pending = { folders: string[]; all: boolean } | null;

const when = new Intl.DateTimeFormat("fr-FR", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });

function hours(sec: number): string {
  if (!sec) return "–";
  const m = Math.round(sec / 60);
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, "0")}`;
}

/** Every NAS folder that already has analyzed calls, with counts and a direct link to its calls. */
export default function FoldersView({ stats, onOpen, onGoToNas, scanRunning, onOpenRecording, onChanged, onNotify }: Props) {
  const [query, setQuery] = useState("");
  const [onlyAlerts, setOnlyAlerts] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [pending, setPending] = useState<Pending>(null);
  const [keepQualified, setKeepQualified] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);

  const toggle = (folder: string) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(folder)) next.delete(folder);
      else next.add(folder);
      return next;
    });

  const rescan = async (folder: string) => {
    setBusy(`scan:${folder}`);
    try {
      await triggerNasScan(folder, true);
      onNotify(`Nouvelle analyse de ${folder} lancée : tous ses appels sont re-transcrits.`);
      await onChanged();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "Le scan n'a pas pu démarrer.");
    } finally {
      setBusy(null);
    }
  };

  const runClear = async (thenScan: boolean) => {
    if (!pending) return;
    setBusy("clear");
    try {
      const r = await clearRecordings({ folders: pending.folders, all: pending.all, keepQualified });
      setSelected(new Set());
      const what = pending.all ? "tous les dossiers" : pending.folders.length === 1 ? pending.folders[0] : `${pending.folders.length} dossiers`;
      let msg = `${r.deletedRecordings.toLocaleString("fr-FR")} appel(s) supprimé(s) de ${what}`;
      if (r.keptRecordings > 0) msg += `, ${r.keptRecordings} appel(s) qualifié(s) gardé(s)`;
      if (thenScan) {
        await triggerNasScan(pending.all ? "ALL" : pending.folders[0], false);
        msg += ". Nouveau scan lancé.";
      } else {
        msg += ". Les audios restent sur le NAS : relancez un scan quand vous voulez.";
      }
      setPending(null);
      onNotify(msg);
      await onChanged();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "Le nettoyage n'a pas abouti.");
    } finally {
      setBusy(null);
    }
  };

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

  const pendingCalls = pending
    ? stats.filter((f) => pending.all || pending.folders.includes(f.dateFolder)).reduce((n, f) => n + f.total, 0)
    : 0;
  const allVisibleSelected = rows.length > 0 && rows.every((f) => selected.has(f.dateFolder));

  const columns: Column<FolderStat>[] = [
    {
      key: "select",
      header: (
        <input
          type="checkbox"
          aria-label="Tout sélectionner"
          className={styles.box}
          checked={allVisibleSelected}
          onChange={() => setSelected(allVisibleSelected ? new Set() : new Set(rows.map((f) => f.dateFolder)))}
        />
      ),
      render: (f) => (
        <input
          type="checkbox"
          aria-label={`Sélectionner ${f.dateFolder}`}
          className={styles.box}
          checked={selected.has(f.dateFolder)}
          onChange={() => toggle(f.dateFolder)}
        />
      ),
    },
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
        <span className={styles.rowActions}>
          <Button size="sm" onClick={() => onOpen(f.dateFolder)}>
            Voir les appels
          </Button>
          <Button
            size="sm"
            variant="ghost"
            disabled={scanRunning || !!busy}
            loading={busy === `scan:${f.dateFolder}`}
            onClick={() => rescan(f.dateFolder)}
            title="Re-transcrit et ré-analyse tous les appels de ce dossier"
          >
            Ré-analyser
          </Button>
          <Button
            size="sm"
            variant="ghost"
            className={styles.danger}
            disabled={scanRunning || !!busy}
            onClick={() => setPending({ folders: [f.dateFolder], all: false })}
            title="Supprimer les résultats de ce dossier"
          >
            Vider
          </Button>
        </span>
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
          title={
            <>
              Dossiers analysés <Help k="folders" />
            </>
          }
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
              {selected.size > 0 && (
                <Button
                  size="sm"
                  className={styles.danger}
                  disabled={scanRunning || !!busy}
                  onClick={() => setPending({ folders: Array.from(selected), all: false })}
                >
                  Vider la sélection ({selected.size})
                </Button>
              )}
              <Button
                size="sm"
                variant="ghost"
                className={styles.danger}
                disabled={scanRunning || !!busy || stats.length === 0}
                onClick={() => setPending({ folders: [], all: true })}
              >
                Tout vider
              </Button>
            </div>
          }
        />
        {scanRunning && (selected.size > 0 || pending) && (
          <p className={styles.notice}>Un scan est en cours : arrêtez-le avant de vider ou ré-analyser des dossiers.</p>
        )}
        {pending && (
          <div className={styles.confirm} role="alertdialog" aria-labelledby="clear-title">
            <div className={styles.confirmText}>
              <strong id="clear-title">
                {pending.all
                  ? "Vider tous les résultats d'analyse ?"
                  : pending.folders.length === 1
                  ? `Vider le dossier ${pending.folders[0]} ?`
                  : `Vider ${pending.folders.length} dossiers ?`}
              </strong>
              <span>
                {pendingCalls.toLocaleString("fr-FR")} appel(s) analysé(s) seront supprimés de Detectaud (transcriptions, scores, cache audio).
                Les enregistrements restent sur le NAS : un nouveau scan les ré-analyse.
                {pending.all && " L'historique des scans est aussi effacé si vous ne gardez pas les appels qualifiés."}
              </span>
              <label className={styles.check}>
                <input type="checkbox" checked={keepQualified} onChange={(e) => setKeepQualified(e.target.checked)} />
                Garder les appels déjà qualifiés (fraude confirmée, faux positif, erreur de transcription) : ils forment le jeu d&apos;entraînement
              </label>
            </div>
            <div className={styles.confirmActions}>
              <Button size="sm" variant="ghost" disabled={busy === "clear"} onClick={() => setPending(null)}>
                Annuler
              </Button>
              {(pending.all || pending.folders.length === 1) && (
                <Button size="sm" disabled={busy === "clear"} onClick={() => runClear(true)}>
                  Vider et rescanner
                </Button>
              )}
              <Button size="sm" variant="danger" loading={busy === "clear"} onClick={() => runClear(false)}>
                Vider
              </Button>
            </div>
          </div>
        )}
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
