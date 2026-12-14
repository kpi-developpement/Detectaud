import type { AudioRecording } from "./types";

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

export function verdictTone(verdict: AudioRecording["verdict"]): VerdictTone {
  if (verdict === "FRAUD_ALERT") return "fraud";
  if (verdict === "SUSPECT_AI") return "suspect";
  if (verdict === "ERROR") return "error";
  if (verdict === "NO_SPEECH") return "silent";
  return "clean";
}

export function verdictLabel(verdict: AudioRecording["verdict"]): string {
  switch (verdict) {
    case "FRAUD_ALERT":
      return "Alerte";
    case "SUSPECT_AI":
      return "Suspect IA";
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
  const m = fileName.match(/^(\+?\d+)_(\+?\d+)_\d{4}-\d{2}-\d{2}-(\d{2})-(\d{2})-(\d{2})/);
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
