"use client";

import type { AudioRecording, OverviewStats } from "@/lib/types";
import FilterBar from "./FilterBar";
import ForensicInspector from "./ForensicInspector";
import MetricStrip from "./MetricStrip";
import RecordingList from "./RecordingList";
import styles from "./AuditView.module.css";

interface Props {
  overview: OverviewStats | null;
  recordings: AudioRecording[];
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
}

export default function AuditView(p: Props) {
  const selected = p.recordings.find((r) => r.id === p.selectedId) ?? null;
  return (
    <div className={styles.view}>
      <MetricStrip overview={p.overview} activeFilter={p.verdict} onFilter={p.onVerdict} />
      <FilterBar
        search={p.search}
        onSearch={p.onSearch}
        dateFolder={p.dateFolder}
        onDateFolder={p.onDateFolder}
        verdict={p.verdict}
        onVerdict={p.onVerdict}
        dateFolders={p.overview?.dateFolders ?? []}
      />
      <div className={styles.split}>
        <RecordingList recordings={p.recordings} selectedId={p.selectedId} onSelect={p.onSelect} onScan={p.onScan} />
        <ForensicInspector recording={selected} onUpdated={p.onUpdated} onNotify={p.onNotify} />
      </div>
    </div>
  );
}
