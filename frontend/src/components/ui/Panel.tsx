import type { HTMLAttributes, ReactNode } from "react";
import styles from "./Panel.module.css";

interface PanelProps extends HTMLAttributes<HTMLElement> {
  as?: "section" | "aside" | "div";
}

export function Panel({ as: Tag = "section", className, children, ...rest }: PanelProps) {
  return (
    <Tag className={[styles.panel, className].filter(Boolean).join(" ")} {...rest}>
      {children}
    </Tag>
  );
}

interface HeaderProps {
  title: ReactNode;
  subtitle?: ReactNode;
  actions?: ReactNode;
}

export function PanelHeader({ title, subtitle, actions }: HeaderProps) {
  return (
    <header className={styles.header}>
      <div className={styles.headings}>
        <h2 className={styles.title}>{title}</h2>
        {subtitle && <p className={styles.subtitle}>{subtitle}</p>}
      </div>
      {actions && <div className={styles.actions}>{actions}</div>}
    </header>
  );
}

export function PanelBody({ className, children }: { className?: string; children: ReactNode }) {
  return <div className={[styles.body, className].filter(Boolean).join(" ")}>{children}</div>;
}
