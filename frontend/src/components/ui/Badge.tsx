import type { ReactNode } from "react";
import type { VerdictTone } from "@/lib/format";
import styles from "./Badge.module.css";

type Tone = VerdictTone | "neutral" | "gold";

interface Props {
  tone?: Tone;
  children: ReactNode;
  dot?: boolean;
  className?: string;
}

export default function Badge({ tone = "neutral", children, dot = false, className }: Props) {
  return (
    <span className={[styles.badge, styles[tone], className].filter(Boolean).join(" ")}>
      {dot && <span className={styles.dot} aria-hidden="true" />}
      {children}
    </span>
  );
}
