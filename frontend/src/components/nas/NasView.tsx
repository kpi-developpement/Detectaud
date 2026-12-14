"use client";

import { AnimatePresence, motion } from "framer-motion";
import { useCallback, useEffect, useMemo, useState } from "react";
import type { ScanJob } from "@/lib/types";
import { fetchNasFolders, fetchScans, testNasConnection, triggerNasScan } from "@/lib/api";
import { DATE_FOLDER_RE, dayLabel } from "@/lib/format";
import { DURATION, EASE_OUT } from "../animation/motionTokens";
import ScanHistoryTable from "../table/ScanHistoryTable";
import Button from "../ui/Button";
import EmptyState from "../ui/EmptyState";
import { Panel, PanelBody, PanelHeader } from "../ui/Panel";
import DiagnosticNotice from "./DiagnosticNotice";
import FolderCalendar from "./FolderCalendar";
import styles from "./NasView.module.css";

interface Props {
  uncPath: string;
  scanRunning: boolean;
  analyzedFolders: string[];
  onScanStarted: () => void;
  onNotify: (msg: string) => void;
}

const SOURCE_LABEL: Record<string, string> = {
  NAS_SMB: "NAS en direct",
  LOCAL_MIRROR: "Copie locale",
  NAS_SMB_ERROR: "NAS injoignable",
};

export default function NasView({ uncPath, scanRunning, analyzedFolders, onScanStarted, onNotify }: Props) {
  const [info, setInfo] = useState<{ source: string; folders: string[]; error?: string } | null>(null);
  const [scans, setScans] = useState<ScanJob[]>([]);
  const [diag, setDiag] = useState<Record<string, unknown> | null>(null);
  const [testing, setTesting] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const [f, s] = await Promise.all([fetchNasFolders(), fetchScans()]);
      setInfo(f);
      setScans(s);
    } catch {
      // backend starting
    }
  }, []);

  useEffect(() => {
    load();
  }, [load, scanRunning]);

  useEffect(() => {
    if (!scanRunning) return;
    const t = setInterval(() => fetchScans().then(setScans).catch(() => {}), 3000);
    return () => clearInterval(t);
  }, [scanRunning]);

  const analyzed = useMemo(() => new Set(analyzedFolders), [analyzedFolders]);

  const test = async () => {
    setTesting(true);
    try {
      const res = await testNasConnection();
      setDiag(res);
      load();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "Le test de connexion n'a pas abouti.");
    } finally {
      setTesting(false);
    }
  };

  const scan = async (folder: string, force = false) => {
    try {
      await triggerNasScan(folder, force);
      onScanStarted();
      onNotify(folder === "ALL" ? "Scan lancé sur tous les nouveaux audios." : `Scan lancé sur ${folder}.`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "Le scan n'a pas pu démarrer.");
    }
  };

  const folders = info?.folders ?? [];

  return (
    <div className={styles.view}>
      <Panel data-reveal>
        <PanelHeader
          title="Dossiers du NAS"
          subtitle={
            <>
              <span className="mono">{uncPath}</span>
              {info && (
                <>
                  {" "}— {SOURCE_LABEL[info.source] ?? info.source}, {folders.length.toLocaleString("fr-FR")} dossiers
                </>
              )}
            </>
          }
          actions={
            <>
              <Button id="btn-test-nas-smb" loading={testing} onClick={test}>
                Tester la connexion
              </Button>
              <Button id="btn-scan-all-folders" variant="primary" disabled={scanRunning} onClick={() => scan("ALL")}>
                Scanner les nouveaux audios
              </Button>
            </>
          }
        />
        <PanelBody>
          {diag && <DiagnosticNotice result={diag} />}
          {folders.length > 0 ? (
            <>
              <p className={styles.legend}>
                Choisissez un jour pour le scanner. <span className={styles.legendDot} aria-hidden="true" /> déjà analysé.
              </p>
              <FolderCalendar folders={folders} analyzed={analyzed} selected={selected} onSelect={setSelected} />
            </>
          ) : (
            <EmptyState
              title={info ? "Aucun dossier visible" : "Lecture du NAS…"}
              action={info ? <Button onClick={test}>Tester la connexion</Button> : undefined}
            >
              {info ? "Vérifiez la connexion au NAS. Vous pouvez aussi analyser un fichier audio depuis la barre du haut." : undefined}
            </EmptyState>
          )}
        </PanelBody>

        <AnimatePresence>
          {selected && (
            <motion.div
              className={styles.actionBar}
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 12 }}
              transition={{ duration: DURATION.base, ease: EASE_OUT }}
            >
              <div>
                <p className={styles.actionTitle}>{DATE_FOLDER_RE.test(selected) ? dayLabel(selected) : selected}</p>
                <p className={styles.actionSub}>
                  {analyzed.has(selected) ? "Des appels de ce jour sont déjà analysés : seuls les nouveaux seront traités." : "Aucun appel de ce jour n'est encore analysé."}
                </p>
              </div>
              <div className={styles.actionButtons}>
                <Button variant="ghost" size="sm" onClick={() => setSelected(null)}>
                  Annuler
                </Button>
                <Button size="sm" disabled={scanRunning} onClick={() => scan(selected, true)}>
                  Tout ré-analyser
                </Button>
                <Button id={`btn-scan-folder-${selected}`} variant="primary" size="sm" disabled={scanRunning} onClick={() => scan(selected)}>
                  Scanner ce jour
                </Button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </Panel>

      <Panel data-reveal>
        <PanelHeader title="Historique des scans" subtitle="Les appels déjà analysés sont ignorés à chaque passage." />
        <ScanHistoryTable scans={scans} />
      </Panel>
    </div>
  );
}
