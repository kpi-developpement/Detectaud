"use client";

import type { AudioRecording, OverviewStats, RecordingSort, RecordingSummary } from "@/lib/types";
import Button from "../ui/Button";
import FilterBar from "./FilterBar";
import ForensicInspector from "./ForensicInspector";
import MetricStrip from "./MetricStrip";
import RecordingList from "./RecordingList";
import styles from "./AuditView.module.css";

interface Props {
  overview: OverviewStats | null;
  recordings: RecordingSummary[];
  total: number;
  onLoadMore: () => void;
  loadingMore: boolean;
  /** Full record of the selected call (null while loading). */
  detail: AudioRecording | null;
  selectedId: number | null;
  onSelect: (id: number) => void;
  verdict: string;
  onVerdict: (v: string) => void;
  dateFolder: string;
  onDateFolder: (v: string) => void;
  search: string;
  onSearch: (v: string) => void;
  onUpdated: (r: AudioRecording) => void;
  onNotify: (msg: string) => void;
  onScan: () => void;
  sort: RecordingSort;
  onSort: (v: RecordingSort) => void;
  hideNoSpeech: boolean;
  onHideNoSpeech: (v: boolean) => void;
  onRetryErrors: () => void;
  scanRunning: boolean;
}

export default function AuditView(p: Props) {
  const errors = p.overview?.errorRecordings ?? 0;
  return (
    <div className={styles.view}>
      <MetricStrip overview={p.overview} activeFilter={p.verdict} onFilter={p.onVerdict} />
      {errors > 0 && (
        <div className={styles.retry} role="status" data-reveal>
          <p>
            <strong>
              {errors.toLocaleString("fr-FR")} appel{errors > 1 ? "s" : ""} en erreur
            </strong>{" "}
            : l&apos;analyse n&apos;a pas abouti (service IA arrêté, audio illisible…). Une fois la cause corrigée, relancez-les.
          </p>
          <div className={styles.retryActions}>
            <Button size="sm" variant="ghost" onClick={() => p.onVerdict("ERROR")}>
              Voir les erreurs
            </Button>
            <Button id="btn-retry-errors" size="sm" variant="primary" disabled={p.scanRunning} onClick={p.onRetryErrors}>
              Relancer les erreurs
            </Button>
          </div>
        </div>
      )}
      <FilterBar
        search={p.search}
        onSearch={p.onSearch}
        dateFolder={p.dateFolder}
        onDateFolder={p.onDateFolder}
        verdict={p.verdict}
        onVerdict={p.onVerdict}
        dateFolders={p.overview?.dateFolders ?? []}
        sort={p.sort}
        onSort={p.onSort}
        hideNoSpeech={p.hideNoSpeech}
        onHideNoSpeech={p.onHideNoSpeech}
      />
      <div className={styles.split}>
        <RecordingList
          recordings={p.recordings}
          total={p.total}
          onLoadMore={p.onLoadMore}
          loadingMore={p.loadingMore}
          selectedId={p.selectedId}
          onSelect={p.onSelect}
          onScan={p.onScan}
        />
        <ForensicInspector
          recording={p.detail}
          loading={p.selectedId != null && p.detail == null}
          onUpdated={p.onUpdated}
          onNotify={p.onNotify}
        />
      </div>
    </div>
  );
}
