export interface TranscriptSegment {
  start_sec: number;
  end_sec: number;
  text: string;
}

export interface KeywordMatch {
  keyword: string;
  matched_text: string;
  list_name: "LISTE_1" | "LISTE_2" | string;
  match_type: "EXACT" | "INFLECTION" | string;
  timestamp_sec: number;
  end_timestamp_sec: number;
  context_snippet: string;
}

export interface SemanticSignal {
  category: string;
  label: string;
  confidence: number;
  excerpt: string;
  timestamp_sec: number;
}

export interface AudioRecording {
  id: number;
  fileName: string;
  dateFolder: string;
  remotePath: string;
  localCachePath: string | null;
  sourceType: "NAS_SMB" | "LOCAL_MIRROR" | "MANUAL_UPLOAD" | string;
  fileSizeBytes: number | null;
  fileLastModified: string | null;
  durationSec: number | null;
  transcript: string | null;
  segmentsJson: string | null;
  verdict: "FRAUD_ALERT" | "SUSPECT_AI" | "CLEAN" | "NO_SPEECH" | "ERROR" | string;
  fraudDetected: boolean;
  riskScore: number;
  semanticScore: number;
  matchedListe1Count: number;
  matchedListe2Count: number;
  matchedKeywordsSummary: string | null;
  matchesJson: string | null;
  semanticCategoriesJson: string | null;
  semanticSignalsJson: string | null;
  aiExplanation: string | null;
  potentialFalsePositiveHint: boolean;
  engineUsed: string | null;
  reviewStatus: "PENDING" | "CONFIRMED_FRAUD" | "FALSE_POSITIVE" | string;
  reviewerNote: string | null;
  reviewedAt: string | null;
  analyzedAt: string;
}

export interface ScanJob {
  id: number;
  triggerType: "SCHEDULED_DAILY" | "MANUAL" | string;
  targetDateFolder: string;
  sourceUsed: string | null;
  status: "RUNNING" | "COMPLETED" | "FAILED" | string;
  totalDiscovered: number;
  newlyAnalyzed: number;
  skippedExisting: number;
  fraudFound: number;
  message: string | null;
  startedAt: string;
  finishedAt: string | null;
}

export interface OverviewStats {
  totalRecordings: number;
  fraudAlertsTotal: number;
  keywordAlerts: number;
  suspectAiAlerts: number;
  cleanRecordings: number;
  errorRecordings: number;
  noSpeechRecordings: number;
  pendingReview: number;
  confirmedFraud: number;
  falsePositives: number;
  annotatedDatasetCount: number;
  keywordsListe1: number;
  keywordsListe2: number;
  dateFolders: string[];
  scanRunning: boolean;
  latestScan: ScanJob | null;
  nasUncPath: string;
  dailyScanEnabled: boolean;
  dailyScanTime: string;
}

export interface KeywordRule {
  id: number;
  term: string;
  normalizedTerm: string;
  listName: "LISTE_1" | "LISTE_2";
  active: boolean;
  createdAt: string;
}

export interface NasSettings {
  mode: "SMB" | "LOCAL";
  host: string;
  port: number;
  shareName: string;
  basePath: string;
  domain: string;
  username: string;
  hasPassword: boolean;
  passwordMasked: string;
  localFallbackDir: string;
  autoFallbackLocal: boolean;
  dailyScanEnabled: boolean;
  dailyScanTime: string;
  lastAutoScanDate: string | null;
}

export interface FolderStat {
  dateFolder: string;
  total: number;
  fraud: number;
  errors: number;
  noSpeech: number;
  suspect: number;
  totalDurationSec: number;
  lastAnalyzedAt: string | null;
}

export type RecordingSort = "risk" | "recent" | "oldest" | "duration";

export interface LiveFolderProgress {
  dateFolder: string;
  found: number;
  skipped: number;
  analyzed: number;
  fraud: number;
  noSpeech: number;
  errors: number;
  listed: boolean;
}

export interface LiveScan {
  running: boolean;
  jobId: number | null;
  startedAt: string | null;
  currentFolder: string | null;
  inFlight: { fileName: string; dateFolder: string; sizeBytes: number; startedAt: string }[];
  folders: LiveFolderProgress[];
  recent: {
    id: number | null;
    fileName: string;
    dateFolder: string;
    verdict: string;
    riskScore: number;
    durationSec: number | null;
    tookMs: number;
    at: string;
  }[];
}
