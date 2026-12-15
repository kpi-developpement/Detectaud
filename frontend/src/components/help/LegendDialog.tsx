"use client";

import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import Badge from "../ui/Badge";
import { HELP, type HelpKey } from "./glossary";
import styles from "./LegendDialog.module.css";

interface Props {
  open: boolean;
  onClose: () => void;
}

const ORDER: HelpKey[] = [
  "verdicts",
  "score",
  "reliability",
  "moments",
  "aiSignals",
  "discarded",
  "timeline",
  "transcript",
  "synthesis",
  "review",
  "reanalyze",
  "metrics",
  "live",
  "folders",
];

/** Full legend: every badge, number, colour and button of the app, explained. */
export default function LegendDialog({ open, onClose }: Props) {
  const closeBtn = useRef<HTMLButtonElement>(null);
  const lastFocus = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!open) return;
    lastFocus.current = document.activeElement as HTMLElement | null;
    closeBtn.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = prevOverflow;
      lastFocus.current?.focus();
    };
  }, [open, onClose]);

  if (!open || typeof document === "undefined") return null;

  return createPortal(
    <div className={styles.backdrop} onPointerDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={styles.dialog} role="dialog" aria-modal="true" aria-labelledby="legend-title">
        <header className={styles.head}>
          <h2 id="legend-title">Légende</h2>
          <p>Ce que veulent dire les couleurs, les chiffres et les boutons. Les petits boutons <span className={styles.i}>i</span> donnent la même explication à côté de chaque élément.</p>
          <button ref={closeBtn} type="button" className={styles.close} onClick={onClose} aria-label="Fermer la légende">
            ×
          </button>
        </header>

        <div className={styles.badges} aria-label="Verdicts">
          <Badge tone="fraud">Alerte</Badge>
          <Badge tone="suspect">Suspect IA</Badge>
          <Badge tone="suspect">À vérifier</Badge>
          <Badge tone="clean">RAS</Badge>
          <Badge tone="silent">Sans parole</Badge>
          <Badge tone="error">Erreur</Badge>
        </div>

        <div className={styles.grid}>
          {ORDER.map((k) => (
            <section key={k} className={styles.card}>
              <h3>{HELP[k].title}</h3>
              <div className={styles.body}>{HELP[k].body}</div>
            </section>
          ))}
        </div>
      </div>
    </div>,
    document.body
  );
}
