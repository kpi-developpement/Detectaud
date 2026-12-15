"use client";

import { useEffect, useRef, type ReactNode } from "react";
import NavTabs, { type TabDef, type TabId } from "./NavTabs";
import styles from "./Topbar.module.css";

interface Props {
  uncPath: string;
  scheduleLabel: string;
  tabs: TabDef[];
  activeTab: TabId;
  onTabChange: (id: TabId) => void;
  actions: ReactNode;
  /** Rendered under the tabs, inside the sticky header (e.g. scan progress). */
  children?: ReactNode;
}

export default function Topbar({ uncPath, scheduleLabel, tabs, activeTab, onTabChange, actions, children }: Props) {
  const ref = useRef<HTMLElement>(null);

  // Exposes the sticky header height so workspaces can size to the remaining viewport
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const apply = () => document.documentElement.style.setProperty("--topbar-h", `${Math.round(el.getBoundingClientRect().height)}px`);
    apply();
    const ro = new ResizeObserver(apply);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  return (
    <header ref={ref} className={styles.topbar} data-reveal>
      <div className={styles.row}>
        <div className={styles.brand}>
          <span className={styles.mark} aria-hidden="true">
            <svg viewBox="0 0 24 24" width="18" height="18">
              <path d="M3 12h2l2-6 3 12 3-9 2 6 2-3h4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </span>
          <div className={styles.brandText}>
            <span className={styles.wordmark}>Detectaud</span>
            <span className={styles.meta}>
              <span className="mono">{uncPath}</span>
              <span className={styles.sep} aria-hidden="true" />
              {scheduleLabel}
            </span>
          </div>
        </div>
        <div className={styles.actions}>{actions}</div>
      </div>
      <NavTabs tabs={tabs} active={activeTab} onChange={onTabChange} />
      {children}
    </header>
  );
}
