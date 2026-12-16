"use client";

import { useEffect, useState } from "react";
import type { KeywordRule } from "@/lib/types";
import styles from "./KeywordPill.module.css";

interface Props {
  kw: KeywordRule;
  onToggle: () => Promise<void>;
  onDelete: () => Promise<void>;
  /** Utilisateur non admin : le mot s'affiche sans bouton. */
  readOnly?: boolean;
}

/** One watched keyword. Click the word to pause/resume it; delete asks for a second click. */
export default function KeywordPill({ kw, onToggle, onDelete, readOnly = false }: Props) {
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!confirming) return;
    const t = setTimeout(() => setConfirming(false), 3000);
    return () => clearTimeout(t);
  }, [confirming]);

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    try {
      await fn();
    } finally {
      setBusy(false);
    }
  };

  if (readOnly) {
    return (
      <span className={`${styles.pill} ${kw.active ? "" : styles.paused}`} title={kw.active ? "Surveillé" : "En pause"}>
        <span className={styles.term}>{kw.term}</span>
      </span>
    );
  }

  return (
    <span className={`${styles.pill} ${kw.active ? "" : styles.paused}`}>
      <button
        id={`btn-toggle-kw-${kw.id}`}
        type="button"
        className={styles.term}
        disabled={busy}
        aria-pressed={kw.active}
        title={kw.active ? "Surveillé — cliquer pour mettre en pause" : "En pause — cliquer pour réactiver"}
        onClick={() => run(onToggle)}
      >
        {kw.term}
      </button>
      <button
        id={`btn-del-kw-${kw.id}`}
        type="button"
        className={`${styles.del} ${confirming ? styles.confirm : ""}`}
        disabled={busy}
        aria-label={confirming ? `Confirmer la suppression de « ${kw.term} »` : `Supprimer « ${kw.term} »`}
        onClick={() => (confirming ? run(onDelete) : setConfirming(true))}
      >
        {confirming ? "Supprimer" : "×"}
      </button>
    </span>
  );
}
