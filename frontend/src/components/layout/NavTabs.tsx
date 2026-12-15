"use client";

import { motion } from "framer-motion";
import styles from "./NavTabs.module.css";

export type TabId = "audit" | "folders" | "nas" | "keywords" | "settings";

export interface TabDef {
  id: TabId;
  label: string;
  count?: number;
  alert?: boolean;
}

interface Props {
  tabs: TabDef[];
  active: TabId;
  onChange: (id: TabId) => void;
}

/** Main navigation. The champagne underline glides to the active tab (Framer Motion layoutId). */
export default function NavTabs({ tabs, active, onChange }: Props) {
  return (
    <nav className={styles.nav} aria-label="Navigation principale">
      {tabs.map((t) => {
        const isActive = t.id === active;
        return (
          <button
            key={t.id}
            id={`tab-${t.id}`}
            type="button"
            className={`${styles.tab} ${isActive ? styles.active : ""}`}
            aria-current={isActive ? "page" : undefined}
            onClick={() => onChange(t.id)}
          >
            <span>{t.label}</span>
            {typeof t.count === "number" && t.count > 0 && (
              <span className={`${styles.count} ${t.alert ? styles.alert : ""}`}>{t.count}</span>
            )}
            {isActive && (
              <motion.span
                layoutId="nav-underline"
                className={styles.underline}
                transition={{ type: "spring", stiffness: 420, damping: 36 }}
              />
            )}
          </button>
        );
      })}
    </nav>
  );
}
