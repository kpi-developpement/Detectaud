"use client";

import { useMemo } from "react";
import { DATE_FOLDER_RE, monthLabel } from "@/lib/format";
import styles from "./FolderCalendar.module.css";

interface Props {
  folders: string[];
  analyzed: Set<string>;
  selected: string | null;
  onSelect: (folder: string) => void;
}

const WEEKDAYS = ["L", "M", "M", "J", "V", "S", "D"];
const WEEKDAY_NAMES = ["lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi", "dimanche"];

/** NAS date folders laid out as month calendars, newest month first. */
export default function FolderCalendar({ folders, analyzed, selected, onSelect }: Props) {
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
        return { key, days, daysInMonth, offset, count: days.size };
      });
  }, [folders]);

  const others = useMemo(() => folders.filter((f) => !DATE_FOLDER_RE.test(f)), [folders]);

  return (
    <div className={styles.wrap}>
      <div className={styles.grid}>
        {months.map((mo) => (
          <section key={mo.key} className={styles.month} aria-label={monthLabel(mo.key)}>
            <header className={styles.monthHead}>
              <h3>{monthLabel(mo.key)}</h3>
              <span>{mo.count} jours</span>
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
                const isDone = analyzed.has(folder);
                const wd = WEEKDAY_NAMES[(mo.offset + i) % 7];
                return (
                  <button
                    key={day}
                    id={`folder-${folder}`}
                    type="button"
                    className={`${styles.day} ${isSel ? styles.selected : ""} ${isDone ? styles.done : ""}`}
                    aria-pressed={isSel}
                    aria-label={`${wd} ${day} ${monthLabel(mo.key)}${isDone ? ", déjà analysé" : ""}`}
                    onClick={() => onSelect(folder)}
                  >
                    {day}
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
