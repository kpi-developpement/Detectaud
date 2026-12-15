"use client";

import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import styles from "./InfoTip.module.css";

interface Props {
  /** Short title shown in bold at the top of the bubble. */
  title: string;
  children: ReactNode;
  /** Accessible name of the "i" button (defaults to "Explication : <title>"). */
  label?: string;
  className?: string;
}

const WIDTH = 320;
const GAP = 8;

/**
 * Small "i" button: a click opens an explanation bubble next to it.
 * The bubble is rendered in <body> so scrolling panels never clip it.
 * Closes on outside click, Escape, scroll or resize.
 */
export default function InfoTip({ title, children, label, className }: Props) {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<{ top: number; left: number; above: boolean } | null>(null);
  const btn = useRef<HTMLButtonElement>(null);
  const bubble = useRef<HTMLDivElement>(null);
  const id = useId();

  const place = useCallback(() => {
    const b = btn.current?.getBoundingClientRect();
    if (!b) return;
    const h = bubble.current?.offsetHeight ?? 160;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const left = Math.min(Math.max(GAP, b.left + b.width / 2 - WIDTH / 2), vw - WIDTH - GAP);
    const above = b.bottom + GAP + h > vh && b.top - GAP - h > 0;
    setPos({ top: above ? b.top - GAP - h : b.bottom + GAP, left, above });
  }, []);

  useLayoutEffect(() => {
    if (open) place();
  }, [open, place]);

  useEffect(() => {
    if (!open) return;
    const close = () => setOpen(false);
    const onDown = (e: PointerEvent) => {
      const t = e.target as Node;
      if (!btn.current?.contains(t) && !bubble.current?.contains(t)) close();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        close();
        btn.current?.focus();
      }
    };
    const onScroll = (e: Event) => {
      if (bubble.current?.contains(e.target as Node)) return;
      close();
    };
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    window.addEventListener("scroll", onScroll, true);
    window.addEventListener("resize", close);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("scroll", onScroll, true);
      window.removeEventListener("resize", close);
    };
  }, [open]);

  return (
    <>
      <button
        ref={btn}
        type="button"
        className={`${styles.trigger} ${open ? styles.on : ""} ${className ?? ""}`}
        aria-label={label ?? `Explication : ${title}`}
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        onClick={(e) => {
          // never trigger the clickable row / card the button sits in
          // (and never toggle a <details> when placed in its <summary>)
          e.stopPropagation();
          e.preventDefault();
          setOpen((v) => !v);
        }}
      >
        i
      </button>
      {open &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            ref={bubble}
            id={id}
            role="dialog"
            aria-label={title}
            className={styles.bubble}
            style={{ top: pos?.top ?? -9999, left: pos?.left ?? -9999, width: WIDTH }}
          >
            <strong className={styles.title}>{title}</strong>
            <div className={styles.body}>{children}</div>
          </div>,
          document.body
        )}
    </>
  );
}
