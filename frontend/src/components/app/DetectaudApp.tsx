"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useRef, useState } from "react";
import type { AudioRecording, FolderStat, KeywordRule, OverviewStats, RecordingSort } from "@/lib/types";
import {
  fetchFolderStats,
  fetchKeywords,
  fetchOverview,
  fetchRecordings,
  retryFailedAnalyses,
  triggerNasScan,
  uploadAudioForAnalysis,
} from "@/lib/api";
import { useTheme } from "@/lib/theme";
import FadeSwap from "../animation/FadeSwap";
import PageReveal from "../animation/PageReveal";
import AuditView from "../audit/AuditView";
import FoldersView from "../folders/FoldersView";
import KeywordsView from "../keywords/KeywordsView";
import type { TabDef, TabId } from "../layout/NavTabs";
import ScanProgress from "../layout/ScanProgress";
import Toast from "../layout/Toast";
import ThemeToggle from "../layout/ThemeToggle";
import Topbar from "../layout/Topbar";
import NasView from "../nas/NasView";
import SettingsView from "../settings/SettingsView";
import Button from "../ui/Button";
import styles from "./DetectaudApp.module.css";

// WebGL only on the client, loaded after the UI
const InteractiveBackground = dynamic(() => import("../background/InteractiveBackground"), { ssr: false });

const DEFAULT_UNC = "\\\\nas.kyntus.fr\\Enregistrement\\audio_mails";

export default function DetectaudApp() {
  const [tab, setTab] = useState<TabId>("audit");
  const [overview, setOverview] = useState<OverviewStats | null>(null);
  const [recordings, setRecordings] = useState<AudioRecording[]>([]);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [keywords, setKeywords] = useState<KeywordRule[]>([]);
  const [verdict, setVerdict] = useState("ALL");
  const [dateFolder, setDateFolder] = useState("ALL");
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState<RecordingSort>("risk");
  const [hideNoSpeech, setHideNoSpeech] = useState(true);
  const [folderStats, setFolderStats] = useState<FolderStat[]>([]);
  const [theme, toggleTheme] = useTheme();
  const [uploading, setUploading] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  const notify = useCallback((msg: string) => setToast(msg), []);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 5500);
    return () => clearTimeout(t);
  }, [toast]);

  const loadWorkspace = useCallback(async () => {
    try {
      const [ov, recs, stats] = await Promise.all([
        fetchOverview(),
        fetchRecordings({ filter: verdict, dateFolder, search, sort, hideNoSpeech: hideNoSpeech && verdict !== "NO_SPEECH" }),
        fetchFolderStats().catch(() => [] as FolderStat[]),
      ]);
      setOverview(ov);
      setRecordings(recs);
      setFolderStats(stats);
      setSelectedId((prev) => (prev && recs.some((r) => r.id === prev) ? prev : recs[0]?.id ?? null));
    } catch {
      // backend may still be starting
    }
  }, [verdict, dateFolder, search, sort, hideNoSpeech]);

  const loadKeywords = useCallback(async () => {
    try {
      setKeywords(await fetchKeywords());
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    const t = setTimeout(loadWorkspace, search ? 250 : 0);
    return () => clearTimeout(t);
  }, [loadWorkspace, search]);

  useEffect(() => {
    loadKeywords();
  }, [loadKeywords]);

  // Live refresh while a scan runs
  useEffect(() => {
    if (!overview?.scanRunning) return;
    const t = setInterval(loadWorkspace, 2500);
    return () => clearInterval(t);
  }, [overview?.scanRunning, loadWorkspace]);

  const scanAll = async () => {
    try {
      await triggerNasScan("ALL", false);
      notify("Scan lancé. Les appels apparaissent au fur et à mesure.");
      await loadWorkspace();
    } catch (err) {
      notify(err instanceof Error ? err.message : "Le scan n'a pas pu démarrer.");
    }
  };

  const retryErrors = async () => {
    try {
      await retryFailedAnalyses();
      notify("Relance des analyses en erreur lancée.");
      await loadWorkspace();
    } catch (err) {
      notify(err instanceof Error ? err.message : "La relance n'a pas pu démarrer.");
    }
  };

  const openDay = (folder: string, v = "ALL") => {
    setDateFolder(folder);
    setVerdict(v);
    setSelectedId(null);
    setTab("audit");
  };

  const onUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setUploading(true);
    notify(`Transcription de « ${file.name} »…`);
    try {
      const created = await uploadAudioForAnalysis(file);
      await loadWorkspace();
      setTab("audit");
      setSelectedId(created.id);
      notify(
        created.fraudDetected
          ? `Alerte sur « ${created.fileName} » : score ${created.riskScore}/100.`
          : `« ${created.fileName} » analysé : aucune anomalie.`
      );
    } catch (err) {
      notify(err instanceof Error ? err.message : "L'analyse du fichier a échoué.");
    } finally {
      setUploading(false);
    }
  };

  const onUpdated = (updated: AudioRecording) => {
    setRecordings((prev) => prev.map((r) => (r.id === updated.id ? updated : r)));
    fetchOverview().then(setOverview).catch(() => {});
    fetchFolderStats().then(setFolderStats).catch(() => {});
  };

  const scanning = Boolean(overview?.scanRunning);

  const tabs: TabDef[] = [
    { id: "audit", label: "Surveillance", count: overview?.fraudAlertsTotal ?? 0, alert: true },
    { id: "folders", label: scanning ? "Suivi · en direct" : "Dossiers analysés", count: folderStats.length },
    { id: "nas", label: "NAS et scans" },
    { id: "keywords", label: "Mots-clés", count: keywords.length },
    { id: "settings", label: "IA et paramètres" },
  ];

  return (
    <>
      <InteractiveBackground energy={scanning ? 1 : 0} theme={theme} />
      <PageReveal className={styles.shell}>
        <Topbar
          uncPath={overview?.nasUncPath || DEFAULT_UNC}
          scheduleLabel={overview?.dailyScanEnabled === false ? "Scan quotidien en pause" : `Scan quotidien à ${overview?.dailyScanTime ?? "02:00"}`}
          tabs={tabs}
          activeTab={tab}
          onTabChange={setTab}
          actions={
            <>
              <input
                ref={fileInput}
                id="hidden-audio-upload"
                type="file"
                accept="audio/*,.wav,.mp3,.m4a,.ogg,.flac,.aac,.opus"
                hidden
                onChange={onUpload}
              />
              <ThemeToggle theme={theme} onToggle={toggleTheme} />
              <Button id="btn-upload-audio" loading={uploading} onClick={() => fileInput.current?.click()}>
                Analyser un fichier
              </Button>
              <Button id="btn-trigger-scan" variant="primary" disabled={scanning} onClick={scanAll}>
                {scanning ? "Scan en cours" : "Scanner le NAS"}
              </Button>
            </>
          }
        >
          <ScanProgress job={overview?.latestScan ?? null} running={scanning} />
        </Topbar>

        <main className={styles.main}>
          <FadeSwap swapKey={tab}>
            {tab === "audit" && (
              <AuditView
                overview={overview}
                recordings={recordings}
                selectedId={selectedId}
                onSelect={setSelectedId}
                verdict={verdict}
                onVerdict={setVerdict}
                dateFolder={dateFolder}
                onDateFolder={setDateFolder}
                search={search}
                onSearch={setSearch}
                onUpdated={onUpdated}
                onNotify={notify}
                onScan={scanAll}
                sort={sort}
                onSort={setSort}
                hideNoSpeech={hideNoSpeech}
                onHideNoSpeech={setHideNoSpeech}
                onRetryErrors={retryErrors}
                scanRunning={scanning}
              />
            )}
            {tab === "folders" && <FoldersView
                stats={folderStats}
                onOpen={openDay}
                onGoToNas={() => setTab("nas")}
                scanRunning={scanning}
                onOpenRecording={(folder, id) => {
                  openDay(folder);
                  setSelectedId(id);
                }}
              />}
            {tab === "nas" && (
              <NasView
                uncPath={overview?.nasUncPath || DEFAULT_UNC}
                scanRunning={scanning}
                folderStats={folderStats}
                onScanStarted={loadWorkspace}
                onOpenDay={openDay}
                onNotify={notify}
              />
            )}
            {tab === "keywords" && (
              <KeywordsView
                keywords={keywords}
                onRefresh={async () => {
                  await Promise.all([loadKeywords(), loadWorkspace()]);
                }}
                onNotify={notify}
              />
            )}
            {tab === "settings" && <SettingsView annotatedCount={overview?.annotatedDatasetCount ?? 0} onSaved={loadWorkspace} onNotify={notify} />}
          </FadeSwap>
        </main>
      </PageReveal>
      <Toast message={toast} onClose={() => setToast(null)} />
    </>
  );
}
