export interface TranscriptWord {
  /** word */
  w: string;
  /** start / end (seconds) */
  s: number;
  e: number;
  /** transcription probability 0..1 */
  p: number;
}

export interface TranscriptSegment {
  start_sec: number;
  end_sec: number;
  text: string;
  words?: TranscriptWord[];
}

export type MatchAssessment = "SUSPECT" | "LOW_CONFIDENCE" | "BENIGN_CONTEXT" | "LIKELY_MISHEARD";

export interface KeywordMatch {
  keyword: string;
  matched_text: string;
  list_name: "LISTE_1" | "LISTE_2" | string;
  match_type: "EXACT" | "INFLECTION" | string;
  timestamp_sec: number;
  end_timestamp_sec: number;
  context_snippet: string;
  /** Engine v2 (absent on older analyses) */
  confidence?: number | null;
  tier?: "STRONG" | "MEDIUM" | "AMBIGUOUS" | string;
  assessment?: MatchAssessment | string;
  reason?: string | null;
  weight?: number;
  occurrences?: number;
  moment_id?: number | null;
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
  verdict: Verdict;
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
  reviewStatus: ReviewStatus;
  reviewerNote: string | null;
  reviewedAt: string | null;
  analyzedAt: string;
  callerNumber?: string | null;
  calleeNumber?: string | null;
  callStartedAt?: string | null;
  transcriptConfidence?: number | null;
  speechSec?: number | null;
  alertSummary?: string | null;
  llmReview?: string | null;
}

export type Verdict = "FRAUD_ALERT" | "SUSPECT_AI" | "TO_REVIEW" | "CLEAN" | "NO_SPEECH" | "ERROR" | string;
export type ReviewStatus = "PENDING" | "CONFIRMED_FRAUD" | "FALSE_POSITIVE" | "TRANSCRIPTION_ERROR" | string;

/** Light row returned by the paged list (no transcript / JSON evidence). */
export interface RecordingSummary {
  id: number;
  fileName: string;
  dateFolder: string;
  durationSec: number | null;
  verdict: Verdict;
  fraudDetected: boolean;
  riskScore: number;
  matchedKeywordsSummary: string | null;
  alertSummary: string | null;
  reviewStatus: ReviewStatus;
  analyzedAt: string;
  callerNumber: string | null;
  calleeNumber: string | null;
  callStartedAt: string | null;
  transcriptConfidence: number | null;
  llmReview: string | null;
  potentialFalsePositiveHint: boolean;
  sourceType: string;
  excerpt: string | null;
}

export interface RecordingPage {
  items: RecordingSummary[];
  total: number;
  page: number;
  size: number;
}

export interface ReEvaluationStatus {
  running?: boolean;
  total?: number;
  done?: number;
  failed?: number;
  startedAt?: string;
  finishedAt?: string;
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
  toReviewAlerts?: number;
  transcriptionErrors?: number;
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
  /** Set while the scan waits for the AI service / NAS to come back. */
  paused?: string | null;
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
