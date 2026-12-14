"use client";

import React, { useEffect, useState } from "react";
import { ScanJob } from "@/lib/types";
import {
  fetchNasFolders,
  fetchScans,
  testNasConnection,
  triggerNasScan,
} from "@/lib/api";

interface Props {
  uncPath: string;
  scanRunning: boolean;
  onScanStarted: () => void;
  onNotify: (msg: string) => void;
}

export default function NasAndScansView({
  uncPath,
  scanRunning,
  onScanStarted,
  onNotify,
}: Props) {
  const [foldersInfo, setFoldersInfo] = useState<{
    source: string;
    folders: string[];
    error?: string;
  }>({ source: "...", folders: [] });
  const [scans, setScans] = useState<ScanJob[]>([]);
  const [diagResult, setDiagResult] = useState<Record<string, unknown> | null>(
    null
  );
  const [testing, setTesting] = useState(false);

  const loadData = async () => {
    try {
      const [f, s] = await Promise.all([fetchNasFolders(), fetchScans()]);
      setFoldersInfo(f);
      setScans(s);
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    loadData();
  }, [scanRunning]);

  const handleTestSmb = async () => {
    setTesting(true);
    try {
      const res = await testNasConnection();
      setDiagResult(res);
      onNotify(String(res.message || "Diagnostic NAS exécuté."));
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "Erreur test NAS");
    } finally {
      setTesting(false);
    }
  };

  const handleScanFolder = async (folder: string, force = false) => {
    try {
      await triggerNasScan(folder, force);
      onScanStarted();
      onNotify(
        folder === "ALL"
          ? "Scan complet lancé sur tous les dossiers."
          : `Scan lancé sur le dossier ${folder}.`
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "Impossible de lancer le scan");
    }
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "1.15rem" }}>
      {/* SMB Diagnostic & Date Folders Browser */}
      <section className="panel">
        <div className="panel-header">
          <div>
            <h2 className="panel-title">
              Explorateur Réseau NAS — <span className="mono">{uncPath}</span>
            </h2>
            <p className="panel-subtitle">
              Source active détectée : <strong>{foldersInfo.source}</strong> •{" "}
              {foldersInfo.folders.length} sous-dossier(s) datés (YYYY-MM-DD)
            </p>
          </div>
          <div style={{ display: "flex", gap: "0.55rem", flexWrap: "wrap" }}>
            <button
              id="btn-test-nas-smb"
              type="button"
              className="btn btn-secondary"
              disabled={testing}
              onClick={handleTestSmb}
            >
              {testing ? "Test en cours..." : "Tester la connexion SMB"}
            </button>
            <button
              id="btn-scan-all-folders"
              type="button"
              className="btn btn-primary"
              disabled={scanRunning}
              onClick={() => handleScanFolder("ALL", false)}
            >
              Scanner tous les nouveaux audios
            </button>
          </div>
        </div>

        <div className="section-body">
          {diagResult && (
            <div
              style={{
                padding: "0.85rem 1rem",
                borderRadius: "var(--radius-sm)",
                background: diagResult.smbReachable
                  ? "var(--clean-bg)"
                  : "var(--suspect-bg)",
                border: `1px solid ${
                  diagResult.smbReachable
                    ? "var(--clean-border)"
                    : "var(--suspect-border)"
                }`,
                fontSize: "0.83rem",
              }}
            >
              <strong>Résultat Diagnostic :</strong>{" "}
              {String(diagResult.message || "")}
              {diagResult.smbError ? (
                <div className="mono" style={{ fontSize: "0.75rem", marginTop: "4px" }}>
                  Détail technique SMB : {String(diagResult.smbError)}
                </div>
              ) : null}
            </div>
          )}

          {foldersInfo.folders.length > 0 ? (
            <div className="folder-grid">
              {foldersInfo.folders.map((folder) => (
                <div key={folder} className="folder-item">
                  <div>
                    <div className="mono" style={{ fontWeight: 700 }}>
                      {folder}
                    </div>
                    <div style={{ fontSize: "0.73rem", color: "var(--ink-secondary)" }}>
                      Dossier d&apos;enregistrements
                    </div>
                  </div>
                  <button
                    id={`btn-scan-folder-${folder}`}
                    type="button"
                    className="btn btn-secondary btn-sm"
                    disabled={scanRunning}
                    onClick={() => handleScanFolder(folder, false)}
                  >
                    Scanner
                  </button>
                </div>
              ))}
            </div>
          ) : (
            <div className="empty-state" style={{ padding: "1.5rem" }}>
              <p>
                Aucun sous-dossier daté visible actuellement sur cette source. Vous
                pouvez aussi uploader un fichier audio directement depuis la barre
                supérieure.
              </p>
            </div>
          )}
        </div>
      </section>

      {/* Scan Jobs History */}
      <section className="panel">
        <div className="panel-header">
          <div>
            <h2 className="panel-title">Historique des Scans Quotidiens &amp; Manuels</h2>
            <p className="panel-subtitle">
              Les fichiers déjà transcrits sont automatiquement ignorés lors des passages suivants
            </p>
          </div>
        </div>
        <div style={{ overflowX: "auto" }}>
          <table className="data-table">
            <thead>
              <tr>
                <th>ID</th>
                <th>Déclencheur</th>
                <th>Cible</th>
                <th>Source</th>
                <th>Statut</th>
                <th>Découverts</th>
                <th>Analysés</th>
                <th>Alertes Fraude</th>
                <th>Détail</th>
              </tr>
            </thead>
            <tbody>
              {scans.length === 0 ? (
                <tr>
                  <td colSpan={9} style={{ textAlign: "center", padding: "1.5rem", color: "var(--ink-secondary)" }}>
                    Aucun scan exécuté pour le moment.
                  </td>
                </tr>
              ) : (
                scans.map((job) => (
                  <tr key={job.id}>
                    <td className="mono">#{job.id}</td>
                    <td>
                      {job.triggerType === "SCHEDULED_DAILY"
                        ? "Automatique Quotidien"
                        : "Manuel"}
                    </td>
                    <td className="mono">{job.targetDateFolder}</td>
                    <td className="mono">{job.sourceUsed || "-"}</td>
                    <td>
                      <span
                        className={`badge ${
                          job.status === "COMPLETED"
                            ? "badge-clean"
                            : job.status === "FAILED"
                            ? "badge-fraud"
                            : "badge-suspect"
                        }`}
                      >
                        {job.status}
                      </span>
                    </td>
                    <td className="mono">{job.totalDiscovered}</td>
                    <td className="mono">{job.newlyAnalyzed}</td>
                    <td className="mono">
                      {job.fraudFound > 0 ? (
                        <span className="badge badge-fraud">{job.fraudFound}</span>
                      ) : (
                        "0"
                      )}
                    </td>
                    <td style={{ fontSize: "0.78rem", color: "var(--ink-secondary)" }}>
                      {job.message}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
