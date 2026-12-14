"use client";

import { useMemo } from "react";
import type { FolderStat } from "@/lib/types";
import { DATE_FOLDER_RE, monthLabel } from "@/lib/format";
import styles from "./FolderCalendar.module.css";

interface Props {
  folders: string[];
  stats: Map<string, FolderStat>;
  selected: string | null;
  onSelect: (folder: string) => void;
}

const WEEKDAYS = ["L", "M", "M", "J", "V", "S", "D"];
const WEEKDAY_NAMES = ["lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi", "dimanche"];

/** NAS date folders laid out as month calendars, newest month first. */
export default function FolderCalendar({ folders, stats, selected, onSelect }: Props) {
  const months = useMemo(() => {
    const byMonth = new Map<string, Set<number>>();
    for (const f of folders) {
      if (!DATE_FOLDER_RE.test(f)) continue;
      const key = f.slice(0, 7);
      if (!byMonth.has(key)) byMonth.set(key, new Set());
      byMonth.get(key)!.add(Number(f.slice(8, 10)));
    }
    return Array.from(byMonth.entries())
      .sort((a, b) => b[0].localeCompare(a[0]))
      .map(([key, days]) => {
        const [y, m] = key.split("-").map(Number);
        const daysInMonth = new Date(y, m, 0).getDate();
        const offset = (new Date(y, m - 1, 1).getDay() + 6) % 7; // Monday first
        let done = 0;
        days.forEach((d) => {
          if ((stats.get(`${key}-${String(d).padStart(2, "0")}`)?.total ?? 0) > 0) done++;
        });
        return { key, days, daysInMonth, offset, count: days.size, done };
      });
  }, [folders, stats]);

  const others = useMemo(() => folders.filter((f) => !DATE_FOLDER_RE.test(f)), [folders]);

  return (
    <div className={styles.wrap}>
      <div className={styles.grid}>
        {months.map((mo) => (
          <section key={mo.key} className={styles.month} aria-label={monthLabel(mo.key)}>
            <header className={styles.monthHead}>
              <h3>{monthLabel(mo.key)}</h3>
              <span>
                {mo.done}/{mo.count} analysés
              </span>
            </header>
            <div className={styles.days} role="grid">
              {WEEKDAYS.map((d, i) => (
                <span key={i} className={styles.weekday} aria-hidden="true">
                  {d}
                </span>
              ))}
              {Array.from({ length: mo.offset }).map((_, i) => (
                <span key={`o${i}`} />
              ))}
              {Array.from({ length: mo.daysInMonth }).map((_, i) => {
                const day = i + 1;
                const folder = `${mo.key}-${String(day).padStart(2, "0")}`;
                if (!mo.days.has(day)) {
                  return (
                    <span key={day} className={styles.off} aria-hidden="true">
                      {day}
                    </span>
                  );
                }
                const isSel = selected === folder;
                const st = stats.get(folder);
                const isDone = (st?.total ?? 0) > 0;
                const wd = WEEKDAY_NAMES[(mo.offset + i) % 7];
                const state = !isDone ? styles.fresh : st!.errors > 0 ? styles.hasError : st!.fraud > 0 ? styles.hasFraud : styles.done;
                const desc = isDone
                  ? `${st!.total} appels analysés${st!.fraud ? `, ${st!.fraud} alertes` : ""}${st!.errors ? `, ${st!.errors} erreurs` : ""}`
                  : "pas encore analysé";
                return (
                  <button
                    key={day}
                    id={`folder-${folder}`}
                    type="button"
                    className={`${styles.day} ${state} ${isSel ? styles.selected : ""}`}
                    aria-pressed={isSel}
                    title={`${folder} : ${desc}`}
                    aria-label={`${wd} ${day} ${monthLabel(mo.key)}, ${desc}`}
                    onClick={() => onSelect(folder)}
                  >
                    {day}
                    {isDone && st!.fraud > 0 && <span className={styles.fraudCount}>{st!.fraud > 99 ? "99+" : st!.fraud}</span>}
                  </button>
                );
              })}
            </div>
          </section>
        ))}
      </div>
      {others.length > 0 && (
        <div className={styles.others}>
          <h3>Autres dossiers</h3>
          <div className={styles.otherList}>
            {others.map((f) => (
              <button key={f} type="button" className={`${styles.other} ${selected === f ? styles.selected : ""}`} onClick={() => onSelect(f)}>
                {f}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
