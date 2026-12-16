"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { AudioRecording, FolderStat, KeywordRule, OverviewStats, RecordingSort, RecordingSummary } from "@/lib/types";
import {
  cancelScan,
  fetchFolderStats,
  fetchKeywords,
  fetchOverview,
  fetchRecording,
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
import UserMenu, { type AppUser } from "../auth/UserMenu";
import NasView from "../nas/NasView";
import SettingsView from "../settings/SettingsView";
import Button from "../ui/Button";
import styles from "./DetectaudApp.module.css";
import LegendDialog from "../help/LegendDialog";

// WebGL only on the client, loaded after the UI
const InteractiveBackground = dynamic(() => import("../background/InteractiveBackground"), { ssr: false });

const PAGE_SIZE = 50;

/** Keeps a list row in sync after the full recording changed (review, re-analysis). */
function toSummary(r: AudioRecording, prev?: RecordingSummary): RecordingSummary {
  return {
    ...(prev as RecordingSummary),
    id: r.id,
    fileName: r.fileName,
    dateFolder: r.dateFolder,
    durationSec: r.durationSec,
    verdict: r.verdict,
    fraudDetected: r.fraudDetected,
    riskScore: r.riskScore,
    matchedKeywordsSummary: r.matchedKeywordsSummary,
    alertSummary: r.alertSummary ?? null,
    reviewStatus: r.reviewStatus,
    analyzedAt: r.analyzedAt,
    callerNumber: r.callerNumber ?? null,
    calleeNumber: r.calleeNumber ?? null,
    callStartedAt: r.callStartedAt ?? null,
    transcriptConfidence: r.transcriptConfidence ?? null,
    llmReview: r.llmReview ?? null,
    potentialFalsePositiveHint: r.potentialFalsePositiveHint,
    sourceType: r.sourceType,
    excerpt: r.transcript ? r.transcript.slice(0, 220) : prev?.excerpt ?? null,
  };
}

const DEFAULT_UNC = "\\\\nas.kyntus.fr\\Enregistrement\\audio_mails";

export default function DetectaudApp({ user }: { user: AppUser }) {
  const [tab, setTab] = useState<TabId>("audit");
  const [legendOpen, setLegendOpen] = useState(false);
  const closeLegend = useCallback(() => setLegendOpen(false), []);
  const [overview, setOverview] = useState<OverviewStats | null>(null);
  const [recordings, setRecordings] = useState<RecordingSummary[]>([]);
  const [total, setTotal] = useState(0);
  const [loadingMore, setLoadingMore] = useState(false);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [detail, setDetail] = useState<AudioRecording | null>(null);
  const loadedCount = useRef(PAGE_SIZE);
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

  const query = useMemo(
    () => ({ filter: verdict, dateFolder, search, sort, hideNoSpeech: hideNoSpeech && verdict !== "NO_SPEECH" }),
    [verdict, dateFolder, search, sort, hideNoSpeech]
  );

  /**
   * Reloads counters and the list. `keepLoaded` re-fetches as many rows as are already shown
   * (live refresh during a scan) instead of resetting to the first page.
   */
  const loadWorkspace = useCallback(
    async (keepLoaded = false) => {
      try {
        const size = keepLoaded ? Math.min(200, Math.max(PAGE_SIZE, loadedCount.current)) : PAGE_SIZE;
        const [ov, pageData, stats] = await Promise.all([
          fetchOverview(),
          fetchRecordings({ ...query, page: 0, size }),
          fetchFolderStats().catch(() => [] as FolderStat[]),
        ]);
        setOverview(ov);
        setRecordings(pageData.items);
        setTotal(pageData.total);
        loadedCount.current = pageData.items.length;
        setFolderStats(stats);
        // A live refresh never changes the open call (it may just have moved down the list)
        setSelectedId((prev) =>
          prev && (keepLoaded || pageData.items.some((r) => r.id === prev)) ? prev : pageData.items[0]?.id ?? null
        );
      } catch {
        // backend may still be starting
      }
    },
    [query]
  );

  const loadMore = useCallback(async () => {
    if (loadingMore || recordings.length >= total) return;
    setLoadingMore(true);
    try {
      // offset-based: page index computed from the rows already shown
      const size = PAGE_SIZE;
      const page = Math.floor(recordings.length / size);
      const data = await fetchRecordings({ ...query, page, size });
      setRecordings((prev) => {
        const seen = new Set(prev.map((r) => r.id));
        const next = [...prev, ...data.items.filter((r) => !seen.has(r.id))];
        loadedCount.current = next.length;
        return next;
      });
      setTotal(data.total);
    } catch {
      // ignore, the button stays available
    } finally {
      setLoadingMore(false);
    }
  }, [loadingMore, recordings.length, total, query]);

  // Full detail (transcript, evidence) only for the opened call
  useEffect(() => {
    // A stale detail is ignored by id below, so nothing to reset when the selection is cleared
    if (selectedId == null) return;
    const ctrl = new AbortController();
    fetchRecording(selectedId, ctrl.signal)
      .then(setDetail)
      .catch(() => {});
    return () => ctrl.abort();
  }, [selectedId]);

  const isAdmin = user.role === "admin";

  const loadKeywords = useCallback(async () => {
    // La liste des mots-clés est réservée à l'admin
    if (!isAdmin) return;
    try {
      setKeywords(await fetchKeywords());
    } catch {
      // ignore
    }
  }, [isAdmin]);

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
    const t = setInterval(() => loadWorkspace(true), 4000);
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

  const stopScan = async () => {
    try {
      await cancelScan();
      notify("Arrêt demandé : les appels déjà en cours se terminent, puis le scan s'arrête.");
      await loadWorkspace(true);
    } catch (err) {
      notify(err instanceof Error ? err.message : "Le scan n'a pas pu être arrêté.");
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
    setRecordings((prev) => prev.map((r) => (r.id === updated.id ? toSummary(updated, r) : r)));
    setDetail((d) => (d && d.id === updated.id ? updated : d));
    fetchOverview().then(setOverview).catch(() => {});
    fetchFolderStats().then(setFolderStats).catch(() => {});
  };

  const scanning = Boolean(overview?.scanRunning);

  const tabs: TabDef[] = [
    { id: "audit", label: "Surveillance", count: (overview?.fraudAlertsTotal ?? 0) + (overview?.toReviewAlerts ?? 0), alert: true },
    { id: "folders", label: scanning ? "Suivi · en direct" : "Dossiers analysés", count: folderStats.length },
    { id: "nas", label: "NAS et scans" },
    ...(isAdmin ? [{ id: "keywords" as const, label: "Mots-clés", count: keywords.length }] : []),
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
              <Button id="btn-legend" variant="ghost" onClick={() => setLegendOpen(true)} aria-haspopup="dialog">
                Légende
              </Button>
              <ThemeToggle theme={theme} onToggle={toggleTheme} />
              <Button id="btn-upload-audio" loading={uploading} onClick={() => fileInput.current?.click()}>
                Analyser un fichier
              </Button>
              {scanning ? (
                <Button id="btn-cancel-scan" variant="danger" onClick={stopScan}>
                  Arrêter le scan
                </Button>
              ) : (
                <Button id="btn-trigger-scan" variant="primary" onClick={scanAll}>
                  Scanner le NAS
                </Button>
              )}
              <UserMenu user={user} />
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
                total={total}
                onLoadMore={loadMore}
                loadingMore={loadingMore}
                detail={detail && detail.id === selectedId ? detail : null}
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
                onChanged={() => loadWorkspace()}
                onNotify={notify}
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
                onScanStarted={() => loadWorkspace()}
                onOpenDay={openDay}
                onNotify={notify}
              />
            )}
            {tab === "keywords" && isAdmin && (
              <KeywordsView
                keywords={keywords}
                canEdit
                onRefresh={async () => {
                  await Promise.all([loadKeywords(), loadWorkspace()]);
                }}
                onNotify={notify}
              />
            )}
            {tab === "settings" && <SettingsView annotatedCount={overview?.annotatedDatasetCount ?? 0} onSaved={() => loadWorkspace()} onNotify={notify} />}
          </FadeSwap>
        </main>
      </PageReveal>
      <Toast message={toast} onClose={() => setToast(null)} />
      <LegendDialog open={legendOpen} onClose={closeLegend} />
    </>
  );
}
