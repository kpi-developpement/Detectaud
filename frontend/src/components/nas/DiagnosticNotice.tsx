"use client";

import { motion } from "framer-motion";
import { DURATION, EASE_OUT } from "../animation/motionTokens";
import styles from "./DiagnosticNotice.module.css";

export default function DiagnosticNotice({ result }: { result: Record<string, unknown> }) {
  const ok = Boolean(result.smbReachable);
  return (
    <motion.div
      role="status"
      className={`${styles.notice} ${ok ? styles.ok : styles.ko}`}
      initial={{ opacity: 0, y: -6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: DURATION.base, ease: EASE_OUT }}
    >
      <span className={styles.icon} aria-hidden="true">
        {ok ? "✓" : "!"}
      </span>
      <div>
        <p className={styles.message}>{String(result.message || "")}</p>
        {result.smbError ? <pre className={styles.detail}>{String(result.smbError)}</pre> : null}
      </div>
    </motion.div>
  );
}
