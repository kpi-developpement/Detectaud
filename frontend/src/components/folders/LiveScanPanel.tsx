"use client";

import { AnimatePresence, motion } from "framer-motion";
import { useEffect, useState } from "react";
import type { LiveScan } from "@/lib/types";
import { fetchLiveScan } from "@/lib/api";
import { parseCallName, verdictLabel, verdictTone } from "@/lib/format";
import Badge from "../ui/Badge";
import { Panel, PanelHeader } from "../ui/Panel";
import styles from "./LiveScanPanel.module.css";
import Help from "../help/Help";

interface Props {
  scanRunning: boolean;
  onOpenRecording: (folder: string, id: number) => void;
}

function since(iso: string, now: number): string {
  const s = Math.max(0, Math.round((now - new Date(iso).getTime()) / 1000));
  return s < 60 ? `${s} s` : `${Math.floor(s / 60)} min ${String(s % 60).padStart(2, "0")}`;
}

function callLabel(fileName: string): string {
  const c = parseCallName(fileName);
  return c.from ? `${c.from} › ${c.to}${c.time ? ` · ${c.time}` : ""}` : fileName;
}

/** Live view of the running scan: files being analyzed now, progress per folder, latest results. */
export default function LiveScanPanel({ scanRunning, onOpenRecording }: Props) {
  const [live, setLive] = useState<LiveScan | null>(null);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    let stop = false;
    const tick = async () => {
      try {
        const data = await fetchLiveScan();
        if (!stop) setLive(data);
      } catch {
        // backend restarting
      }
      if (!stop) setNow(Date.now());
    };
    tick();
    if (!scanRunning) return () => {
      stop = true;
    };
    const t = setInterval(tick, 2000);
    return () => {
      stop = true;
      clearInterval(t);
    };
  }, [scanRunning]);

  if (!live || (!live.running && live.recent.length === 0)) return null;

  return (
    <Panel data-reveal>
      <PanelHeader
        title={
          <>
            {live.running ? "Analyse en direct" : "Dernier scan"} <Help k="live" />
          </>
        }
        subtitle={
          live.running
            ? `${live.inFlight.length} appel(s) en cours d'analyse${live.currentFolder ? ` · dossier ${live.currentFolder}` : ""}`
            : "Le scan est terminé. Résultats des derniers appels traités."
        }
        actions={live.running ? (live.paused ? <Badge tone="error" dot>En pause</Badge> : <Badge tone="gold" dot>En cours</Badge>) : undefined}
      />
      {live.running && live.paused && (
        <p className={styles.paused} role="status">
          <strong>Scan en pause.</strong> {live.paused} Aucun appel n&apos;est compté en erreur pendant la panne : le scan reprend tout seul.
        </p>
      )}
      <div className={styles.grid}>
        <section aria-label="Appels en cours">
          <h3 className={styles.h}>En cours maintenant</h3>
          {live.inFlight.length === 0 ? (
            <p className={styles.muted}>{live.running ? "Lecture du dossier sur le NAS…" : "Aucun appel en cours."}</p>
          ) : (
            <ul className={styles.list}>
              <AnimatePresence initial={false}>
                {live.inFlight.map((f) => (
                  <motion.li
                    key={f.fileName}
                    layout
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0 }}
                    className={styles.row}
                  >
                    <span className={styles.pulse} aria-hidden="true" />
                    <span className={styles.main}>
                      <span className="mono">{callLabel(f.fileName)}</span>
                      <span className={styles.sub}>
                        {f.dateFolder} · {Math.round(f.sizeBytes / 1024)} Ko
                      </span>
                    </span>
                    <span className={`${styles.time} mono`}>{since(f.startedAt, now)}</span>
                  </motion.li>
                ))}
              </AnimatePresence>
            </ul>
          )}

          <h3 className={styles.h}>Progression par dossier</h3>
          <ul className={styles.folders}>
            {live.folders.map((f) => {
              const todo = Math.max(0, f.found - f.skipped);
              const done = f.analyzed + f.errors;
              const pct = todo ? Math.round((done / todo) * 100) : f.listed ? 100 : 0;
              return (
                <li key={f.dateFolder}>
                  <div className={styles.folderHead}>
                    <span className="mono">{f.dateFolder}</span>
                    <span className={styles.sub}>
                      {done}/{todo} analysés
                      {f.skipped ? ` · ${f.skipped} déjà faits` : ""}
                      {f.fraud ? ` · ` : ""}
                      {f.fraud ? <strong className={styles.fraud}>{f.fraud} alerte(s)</strong> : null}
                      {f.noSpeech ? ` · ${f.noSpeech} sans parole` : ""}
                      {f.errors ? ` · ${f.errors} erreur(s)` : ""}
                    </span>
                  </div>
                  <div className={styles.bar} role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label={`Dossier ${f.dateFolder}`}>
                    <span style={{ width: `${pct}%` }} />
                  </div>
                </li>
              );
            })}
          </ul>
        </section>

        <section aria-label="Derniers résultats">
          <h3 className={styles.h}>Derniers résultats</h3>
          {live.recent.length === 0 ? (
            <p className={styles.muted}>Les résultats apparaîtront ici.</p>
          ) : (
            <ul className={styles.list}>
              <AnimatePresence initial={false}>
                {live.recent.map((r) => (
                  <motion.li key={`${r.fileName}-${r.at}`} layout initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}>
                    <button
                      type="button"
                      className={styles.row}
                      disabled={r.id == null}
                      onClick={() => r.id != null && onOpenRecording(r.dateFolder, r.id)}
                    >
                      <Badge tone={verdictTone(r.verdict)}>{verdictLabel(r.verdict)}</Badge>
                      <span className={styles.main}>
                        <span className="mono">{callLabel(r.fileName)}</span>
                        <span className={styles.sub}>
                          {r.dateFolder}
                          {r.durationSec ? ` · ${Math.round(r.durationSec)} s d'audio` : ""} · analysé en {(r.tookMs / 1000).toFixed(1)} s
                        </span>
                      </span>
                      {r.verdict !== "NO_SPEECH" && r.verdict !== "ERROR" && <span className={`${styles.time} mono`}>{r.riskScore}</span>}
                    </button>
                  </motion.li>
                ))}
              </AnimatePresence>
            </ul>
          )}
        </section>
      </div>
    </Panel>
  );
}
