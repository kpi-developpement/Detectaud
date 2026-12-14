"use client";

import { AnimatePresence, motion } from "framer-motion";
import { useEffect, useState } from "react";
import type { ScanJob } from "@/lib/types";
import { DURATION, EASE_OUT } from "../animation/motionTokens";
import styles from "./ScanProgress.module.css";

interface Props {
  job: ScanJob | null;
  running: boolean;
}

function formatEta(sec: number): string {
  if (!isFinite(sec) || sec <= 0) return "—";
  const h = Math.floor(sec / 3600);
  const m = Math.round((sec % 3600) / 60);
  if (h > 0) return `${h} h ${String(m).padStart(2, "0")}`;
  return m > 0 ? `${m} min` : "< 1 min";
}

/** Live scan strip: progress, throughput (audios/min) and remaining time. */
export default function ScanProgress({ job, running }: Props) {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (!running) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [running]);

  const show = running && job;
  const todo = job ? Math.max(0, job.totalDiscovered - job.skippedExisting) : 0;
  const done = job?.newlyAnalyzed ?? 0;
  const ratio = todo > 0 ? Math.min(1, done / todo) : 0;
  const elapsedMin = job ? Math.max(1 / 60, (now - new Date(job.startedAt).getTime()) / 60000) : 0;
  const perMin = done / elapsedMin;
  const eta = perMin > 0 ? ((todo - done) / perMin) * 60 : NaN;

  return (
    <AnimatePresence>
      {show && (
        <motion.div
          className={styles.strip}
          role="status"
          aria-live="polite"
          initial={{ opacity: 0, height: 0 }}
          animate={{ opacity: 1, height: "auto" }}
          exit={{ opacity: 0, height: 0 }}
          transition={{ duration: DURATION.base, ease: EASE_OUT }}
        >
          <div className={styles.inner}>
            <div className={styles.text}>
              <span className={styles.pulse} aria-hidden="true" />
              <span className={styles.message}>{job!.message || "Scan du NAS en cours"}</span>
            </div>
            <dl className={styles.stats}>
              <div>
                <dt>Analysés</dt>
                <dd className="mono">
                  {done.toLocaleString("fr-FR")} / {todo.toLocaleString("fr-FR")}
                </dd>
              </div>
              <div>
                <dt>Débit</dt>
                <dd className="mono">{perMin.toFixed(1)} / min</dd>
              </div>
              <div>
                <dt>Restant</dt>
                <dd className="mono">{formatEta(eta)}</dd>
              </div>
              <div>
                <dt>Alertes</dt>
                <dd className={`mono ${job!.fraudFound > 0 ? styles.fraud : ""}`}>{job!.fraudFound}</dd>
              </div>
            </dl>
          </div>
          <div className={styles.track}>
            <motion.div
              className={`${styles.bar} ${todo === 0 ? styles.indeterminate : ""}`}
              animate={{ width: todo === 0 ? "30%" : `${Math.max(2, ratio * 100)}%` }}
              transition={{ duration: 0.6, ease: EASE_OUT }}
            />
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
