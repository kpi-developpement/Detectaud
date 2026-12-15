import {
  AudioRecording,
  FolderStat,
  LiveScan,
  RecordingSort,
  KeywordRule,
  NasSettings,
  OverviewStats,
  ReEvaluationStatus,
  RecordingPage,
  ReviewStatus,
  ScanJob,
} from "./types";

async function handleJson<T>(res: Response): Promise<T> {
  if (!res.ok) {
    let errMsg = `HTTP ${res.status}`;
    try {
      const body = await res.json();
      if (body?.error) errMsg = body.error;
    } catch {
      // ignore
    }
    throw new Error(errMsg);
  }
  return res.json() as Promise<T>;
}

export async function fetchOverview(): Promise<OverviewStats> {
  const res = await fetch("/api/overview", { cache: "no-store" });
  return handleJson<OverviewStats>(res);
}

export async function fetchRecordings(params: {
  filter?: string;
  dateFolder?: string;
  search?: string;
  hideNoSpeech?: boolean;
  sort?: RecordingSort;
  page?: number;
  size?: number;
}, signal?: AbortSignal): Promise<RecordingPage> {
  const qs = new URLSearchParams();
  if (params.filter && params.filter !== "ALL") qs.set("filter", params.filter);
  if (params.dateFolder && params.dateFolder !== "ALL")
    qs.set("dateFolder", params.dateFolder);
  if (params.search?.trim()) qs.set("search", params.search.trim());
  if (params.hideNoSpeech) qs.set("hideNoSpeech", "true");
  if (params.sort && params.sort !== "risk") qs.set("sort", params.sort);
  qs.set("page", String(params.page ?? 0));
  qs.set("size", String(params.size ?? 50));
  const res = await fetch(`/api/recordings?${qs.toString()}`, { cache: "no-store", signal });
  return handleJson<RecordingPage>(res);
}

/** Full recording (transcript, segments, evidence) — loaded only when a call is opened. */
export async function fetchRecording(id: number, signal?: AbortSignal): Promise<AudioRecording> {
  const res = await fetch(`/api/recordings/${id}`, { cache: "no-store", signal });
  return handleJson<AudioRecording>(res);
}

export async function cancelScan(): Promise<void> {
  const res = await fetch("/api/scans/cancel", { method: "POST" });
  await handleJson(res);
}

export async function purgeAudioCache(): Promise<Record<string, unknown>> {
  const res = await fetch("/api/cache/purge", { method: "POST" });
  return handleJson(res);
}

export async function fetchFolderStats(): Promise<FolderStat[]> {
  const res = await fetch("/api/recordings/folder-stats", { cache: "no-store" });
  return handleJson<FolderStat[]>(res);
}

export async function fetchLiveScan(): Promise<LiveScan> {
  const res = await fetch("/api/scans/live", { cache: "no-store" });
  return handleJson<LiveScan>(res);
}

export async function reanalyzeRecording(id: number): Promise<AudioRecording> {
  const res = await fetch(`/api/recordings/${id}/reanalyze`, { method: "POST" });
  return handleJson<AudioRecording>(res);
}

/** Re-queues every recording whose last analysis ended in ERROR. */
export function retryFailedAnalyses(): Promise<ScanJob> {
  return triggerNasScan("RETRY_ERRORS", true);
}

export async function triggerNasScan(
  targetDateFolder = "ALL",
  forceReanalyze = false
): Promise<ScanJob> {
  const res = await fetch("/api/scans/trigger", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ targetDateFolder, forceReanalyze }),
  });
  return handleJson<ScanJob>(res);
}

export async function fetchScans(): Promise<ScanJob[]> {
  const res = await fetch("/api/scans", { cache: "no-store" });
  return handleJson<ScanJob[]>(res);
}

export async function uploadAudioForAnalysis(
  file: File,
  dateFolder?: string
): Promise<AudioRecording> {
  const formData = new FormData();
  formData.append("file", file);
  if (dateFolder) formData.append("dateFolder", dateFolder);
  const res = await fetch("/api/recordings/upload", {
    method: "POST",
    body: formData,
  });
  return handleJson<AudioRecording>(res);
}

export async function updateReviewStatus(
  id: number,
  reviewStatus: ReviewStatus,
  reviewerNote?: string
): Promise<AudioRecording> {
  const res = await fetch(`/api/recordings/${id}/review`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ reviewStatus, reviewerNote: reviewerNote ?? "" }),
  });
  return handleJson<AudioRecording>(res);
}

/** Starts the background re-scoring of stored transcripts (no new transcription). */
export async function reEvaluateHistory(): Promise<ReEvaluationStatus> {
  const res = await fetch("/api/recordings/re-evaluate", { method: "POST" });
  return handleJson(res);
}

export async function fetchReEvaluationStatus(): Promise<ReEvaluationStatus> {
  const res = await fetch("/api/recordings/re-evaluate/status", { cache: "no-store" });
  return handleJson(res);
}

export async function fetchKeywords(): Promise<KeywordRule[]> {
  const res = await fetch("/api/keywords", { cache: "no-store" });
  return handleJson<KeywordRule[]>(res);
}

export async function addKeyword(
  term: string,
  listName: "LISTE_1" | "LISTE_2"
): Promise<KeywordRule> {
  const res = await fetch("/api/keywords", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ term, listName }),
  });
  return handleJson<KeywordRule>(res);
}

export async function bulkAddKeywords(
  termsText: string,
  listName: "LISTE_1" | "LISTE_2"
): Promise<{ added: number; skipped: number }> {
  const res = await fetch("/api/keywords/bulk", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ termsText, listName }),
  });
  return handleJson(res);
}

export async function toggleKeyword(
  id: number,
  active: boolean
): Promise<KeywordRule> {
  const res = await fetch(`/api/keywords/${id}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ active }),
  });
  return handleJson<KeywordRule>(res);
}

export async function deleteKeyword(id: number): Promise<void> {
  const res = await fetch(`/api/keywords/${id}`, { method: "DELETE" });
  await handleJson(res);
}

export async function fetchNasSettings(): Promise<NasSettings> {
  const res = await fetch("/api/nas/settings", { cache: "no-store" });
  return handleJson<NasSettings>(res);
}

export async function updateNasSettings(
  payload: Partial<NasSettings> & { password?: string }
): Promise<NasSettings> {
  const res = await fetch("/api/nas/settings", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  return handleJson<NasSettings>(res);
}

export async function testNasConnection(): Promise<Record<string, unknown>> {
  const res = await fetch("/api/nas/test", { method: "POST" });
  return handleJson(res);
}

export async function fetchNasFolders(): Promise<{
  source: string;
  folders: string[];
  error?: string;
}> {
  const res = await fetch("/api/nas/folders", { cache: "no-store" });
  return handleJson(res);
}

export async function fetchAiStatus(): Promise<Record<string, unknown>> {
  const res = await fetch("/api/ai/status", { cache: "no-store" });
  return handleJson(res);
}

export interface ClearResult {
  deletedRecordings: number;
  deletedCacheFiles: number;
  deletedScanJobs: number;
  keptRecordings: number;
}

/** Deletes analysis results (folders, or everything); the audio stays on the NAS. */
export async function clearRecordings(opts: { folders?: string[]; all?: boolean; keepQualified: boolean }): Promise<ClearResult> {
  const res = await fetch("/api/recordings/clear", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(opts),
  });
  return handleJson<ClearResult>(res);
}
