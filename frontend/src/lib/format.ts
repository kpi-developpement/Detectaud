import type { MatchAssessment, Verdict } from "./types";

export function formatTime(sec: number): string {
  const s = Math.max(0, Math.floor(sec || 0));
  return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
}

export function safeJsonParse<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export type VerdictTone = "fraud" | "suspect" | "clean" | "error" | "silent";

export function verdictTone(verdict: Verdict): VerdictTone {
  if (verdict === "FRAUD_ALERT") return "fraud";
  if (verdict === "SUSPECT_AI" || verdict === "TO_REVIEW") return "suspect";
  if (verdict === "ERROR") return "error";
  if (verdict === "NO_SPEECH") return "silent";
  return "clean";
}

export function verdictLabel(verdict: Verdict): string {
  switch (verdict) {
    case "FRAUD_ALERT":
      return "Alerte";
    case "SUSPECT_AI":
      return "Suspect IA";
    case "TO_REVIEW":
      return "À vérifier";
    case "ERROR":
      return "Erreur";
    case "NO_SPEECH":
      return "Sans parole";
    default:
      return "RAS";
  }
}

export function keywordList(summary: string | null): string[] {
  return (summary || "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}

/** Splits a recording file name like 0185786612_0605639006_2025-04-14-10-23-41_x.mp3 */
export function parseCallName(fileName: string): { from?: string; to?: string; time?: string } {
  const m = fileName.match(/^_?(\+?\d+)_(\+?\d+)_\d{4}-\d{2}-\d{2}-(\d{2})-(\d{2})-(\d{2})/);
  if (!m) return {};
  return { from: m[1], to: m[2], time: `${m[3]}:${m[4]}` };
}

const MONTHS = new Intl.DateTimeFormat("fr-FR", { month: "long", year: "numeric" });
const DAY_LONG = new Intl.DateTimeFormat("fr-FR", { weekday: "long", day: "numeric", month: "long", year: "numeric" });

export function monthLabel(yyyyMm: string): string {
  const [y, m] = yyyyMm.split("-").map(Number);
  const label = MONTHS.format(new Date(y, m - 1, 1));
  return label.charAt(0).toUpperCase() + label.slice(1);
}

export function dayLabel(yyyyMmDd: string): string {
  const [y, m, d] = yyyyMmDd.split("-").map(Number);
  return DAY_LONG.format(new Date(y, m - 1, d));
}

export const DATE_FOLDER_RE = /^\d{4}-\d{2}-\d{2}$/;

export const REVIEW_LABEL: Record<string, string> = {
  CONFIRMED_FRAUD: "Fraude confirmée",
  FALSE_POSITIVE: "Faux positif",
  TRANSCRIPTION_ERROR: "Erreur de transcription",
  PENDING: "À qualifier",
};

/** Detections that count toward the score (older analyses have no assessment). */
export function isRetained(assessment: MatchAssessment | string | undefined): boolean {
  return !assessment || assessment === "SUSPECT" || assessment === "LOW_CONFIDENCE";
}

/** "Fiable / Moyenne / Faible" from a 0..1 mean word probability. */
export function confidenceLevel(p: number | null | undefined): { label: string; tone: "clean" | "suspect" | "fraud" } | null {
  if (p == null || !isFinite(p) || p <= 0) return null;
  if (p >= 0.8) return { label: "Fiable", tone: "clean" };
  if (p >= 0.6) return { label: "Moyenne", tone: "suspect" };
  return { label: "Faible", tone: "fraud" };
}

export function callParties(r: { fileName: string; callerNumber?: string | null; calleeNumber?: string | null }) {
  const parsed = parseCallName(r.fileName);
  return { from: r.callerNumber || parsed.from, to: r.calleeNumber || parsed.to, time: parsed.time };
}
