"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  AudioRecording,
  KeywordRule,
  OverviewStats,
} from "@/lib/types";
import {
  fetchKeywords,
  fetchOverview,
  fetchRecordings,
  triggerNasScan,
  uploadAudioForAnalysis,
} from "@/lib/api";
import ForensicInspector from "@/components/ForensicInspector";
import KeywordsView from "@/components/KeywordsView";
import NasAndScansView from "@/components/NasAndScansView";
import LocalAiAndSettingsView from "@/components/LocalAiAndSettingsView";

type TabId = "audit" | "nas" | "keywords" | "settings";

export default function DetectaudHomePage() {
  const [activeTab, setActiveTab] = useState<TabId>("audit");
  const [overview, setOverview] = useState<OverviewStats | null>(null);
  const [recordings, setRecordings] = useState<AudioRecording[]>([]);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [keywords, setKeywords] = useState<KeywordRule[]>([]);

  // Filters
  const [verdictFilter, setVerdictFilter] = useState<string>("ALL");
  const [dateFolderFilter, setDateFolderFilter] = useState<string>("ALL");
  const [searchQuery, setSearchQuery] = useState<string>("");

  // UI states
  const [uploading, setUploading] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const notify = useCallback((msg: string) => {
    setToast(msg);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 5500);
    return () => clearTimeout(t);
  }, [toast]);

  const loadWorkspace = useCallback(async () => {
    try {
      const [ov, recs] = await Promise.all([
        fetchOverview(),
        fetchRecordings({
          filter: verdictFilter,
          dateFolder: dateFolderFilter,
          search: searchQuery,
        }),
      ]);
      setOverview(ov);
      setRecordings(recs);
      setSelectedId((prev) => {
        if (prev && recs.some((r) => r.id === prev)) return prev;
        return recs.length > 0 ? recs[0].id : null;
      });
    } catch {
      // backend may still be starting up
    }
  }, [verdictFilter, dateFolderFilter, searchQuery]);

  const loadKeywords = useCallback(async () => {
    try {
      const kws = await fetchKeywords();
      setKeywords(kws);
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    loadWorkspace();
    loadKeywords();
  }, [loadWorkspace, loadKeywords]);

  // Poll automatically every 2.5s while a NAS scan is running
  useEffect(() => {
    if (!overview?.scanRunning) return;
    const interval = setInterval(() => {
      loadWorkspace();
    }, 2500);
    return () => clearInterval(interval);
  }, [overview?.scanRunning, loadWorkspace]);

  const selectedRecording =
    recordings.find((r) => r.id === selectedId) || null;

  const handleQuickScan = async () => {
    try {
      await triggerNasScan("ALL", false);
      notify("Scan NAS lancé en arrière-plan...");
      await loadWorkspace();
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erreur lancement scan");
    }
  };

  const handleUploadChange = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setUploading(true);
    notify(`Transcription et analyse locale de « ${file.name} » en cours...`);
    try {
      const created = await uploadAudioForAnalysis(file);
      await loadWorkspace();
      setActiveTab("audit");
      setSelectedId(created.id);
      notify(
        created.fraudDetected
          ? `Alerte détectée sur « ${created.fileName} » (score ${created.riskScore}/100).`
          : `Analyse terminée pour « ${created.fileName} » : aucune fraude détectée.`
      );
    } catch (err) {
      notify(err instanceof Error ? err.message : "Échec de l'analyse audio");
    } finally {
      setUploading(false);
    }
  };

  const handleRecordingUpdated = (updated: AudioRecording) => {
    setRecordings((prev) =>
      prev.map((item) => (item.id === updated.id ? updated : item))
    );
    fetchOverview().then(setOverview).catch(() => {});
  };

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="brand-group">
          <div className="brand-mark" aria-hidden="true">
            DA
          </div>
          <div>
            <h1 className="brand-title">Detectaud — Contrôle Anti-Fraude Audio</h1>
            <div className="brand-subtitle">
              <span className="unc-pill">
                {overview?.nasUncPath ||
                  "\\\\nas.kyntus.fr\\Enregistrement\\audio_mails"}
              </span>
              <span>
                • Scan quotidien{" "}
                {overview?.dailyScanEnabled
                  ? `actif (${overview.dailyScanTime})`
                  : "en pause"}
              </span>
            </div>
          </div>
        </div>

        <nav className="nav-tabs" aria-label="Navigation principale">
          <button
            id="tab-audit"
            type="button"
            className={`nav-tab ${activeTab === "audit" ? "active" : ""}`}
            onClick={() => setActiveTab("audit")}
          >
            Surveillance &amp; Alertes
            {(overview?.fraudAlertsTotal ?? 0) > 0 && (
              <span className="tab-counter alert">
                {overview?.fraudAlertsTotal}
              </span>
            )}
          </button>

          <button
            id="tab-nas"
            type="button"
            className={`nav-tab ${activeTab === "nas" ? "active" : ""}`}
            onClick={() => setActiveTab("nas")}
          >
            Explorateur NAS &amp; Scans
          </button>

          <button
            id="tab-keywords"
            type="button"
            className={`nav-tab ${activeTab === "keywords" ? "active" : ""}`}
            onClick={() => setActiveTab("keywords")}
          >
            Mots-Clés (L1 &amp; L2)
            <span className="tab-counter">{keywords.length || 60}</span>
          </button>

          <button
            id="tab-settings"
            type="button"
            className={`nav-tab ${activeTab === "settings" ? "active" : ""}`}
            onClick={() => setActiveTab("settings")}
          >
            IA Locale &amp; Paramètres
          </button>
        </nav>

        <div className="topbar-actions">
          <input
            ref={fileInputRef}
            id="hidden-audio-upload"
            type="file"
            accept="audio/*,.wav,.mp3,.m4a,.ogg,.flac,.aac,.opus"
            style={{ display: "none" }}
            onChange={handleUploadChange}
          />
          <button
            id="btn-upload-audio"
            type="button"
            className="btn btn-secondary"
            disabled={uploading}
            onClick={() => fileInputRef.current?.click()}
          >
            {uploading ? "Transcription..." : "Analyser un audio"}
          </button>
          <button
            id="btn-trigger-scan"
            type="button"
            className="btn btn-primary"
            disabled={overview?.scanRunning}
            onClick={handleQuickScan}
          >
            {overview?.scanRunning ? "Scan en cours..." : "Scanner le NAS"}
          </button>
        </div>
      </header>

      {overview?.scanRunning && overview.latestScan && (
        <div className="scan-banner" role="status">
          <span>
            <strong>Scan NAS en cours :</strong>{" "}
            {overview.latestScan.message || "Analyse des fichiers audio..."}
          </span>
          <span className="mono">
            {overview.latestScan.newlyAnalyzed} analysé(s) •{" "}
            {overview.latestScan.fraudFound} alerte(s)
          </span>
        </div>
      )}

      {toast && (
        <div className="toast-bar" role="alert">
          <span>{toast}</span>
          <button
            id="btn-dismiss-toast"
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => setToast(null)}
          >
            Fermer
          </button>
        </div>
      )}

      <main className="workspace-container">
        {activeTab === "audit" && (
          <>
            {/* Interactive Metric Filter Strip */}
            <section className="metric-strip" aria-label="Indicateurs clés">
              <button
                id="metric-all"
                type="button"
                className={`metric-tile ${verdictFilter === "ALL" ? "selected" : ""}`}
                onClick={() => setVerdictFilter("ALL")}
              >
                <div className="metric-label">Appels Analysés</div>
                <div className="metric-value-row">
                  <span className="metric-value">
                    {overview?.totalRecordings ?? 0}
                  </span>
                  <span className="metric-sub">
                    {overview?.cleanRecordings ?? 0} conformes (RAS)
                  </span>
                </div>
              </button>

              <button
                id="metric-fraud"
                type="button"
                className={`metric-tile ${
                  verdictFilter === "FRAUD" ? "selected" : ""
                }`}
                onClick={() => setVerdictFilter("FRAUD")}
              >
                <div className="metric-label">Alertes Fraude Totales</div>
                <div className="metric-value-row">
                  <span className="metric-value fraud">
                    {overview?.fraudAlertsTotal ?? 0}
                  </span>
                  <span className="metric-sub">
                    {overview?.keywordAlerts ?? 0} par mots-clés L1/L2
                  </span>
                </div>
              </button>

              <button
                id="metric-suspect-ai"
                type="button"
                className={`metric-tile ${
                  verdictFilter === "SUSPECT_AI" ? "selected" : ""
                }`}
                onClick={() => setVerdictFilter("SUSPECT_AI")}
              >
                <div className="metric-label">Détections IA Contextuelle</div>
                <div className="metric-value-row">
                  <span className="metric-value suspect">
                    {overview?.suspectAiAlerts ?? 0}
                  </span>
                  <span className="metric-sub">Langage codé sans mot-clé</span>
                </div>
              </button>

              <button
                id="metric-pending-review"
                type="button"
                className={`metric-tile ${
                  verdictFilter === "PENDING_REVIEW" ? "selected" : ""
                }`}
                onClick={() => setVerdictFilter("PENDING_REVIEW")}
              >
                <div className="metric-label">Alertes à Qualifier</div>
                <div className="metric-value-row">
                  <span className="metric-value">
                    {overview?.pendingReview ?? 0}
                  </span>
                  <span className="metric-sub">
                    {overview?.annotatedDatasetCount ?? 0} qualifiés (dataset IA)
                  </span>
                </div>
              </button>
            </section>

            {/* Search & Filters */}
            <section className="filter-bar" aria-label="Filtres de recherche">
              <input
                id="search-recordings"
                type="search"
                className="input-control search-input"
                placeholder="Rechercher dans les transcriptions, noms de fichiers, mots-clés (ex: WhatsApp, virement, antidater)..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />

              <select
                id="filter-date-folder"
                className="select-control"
                value={dateFolderFilter}
                onChange={(e) => setDateFolderFilter(e.target.value)}
              >
                <option value="ALL">Tous les dossiers (YYYY-MM-DD)</option>
                {(overview?.dateFolders || []).map((df) => (
                  <option key={df} value={df}>
                    Dossier {df}
                  </option>
                ))}
              </select>

              <select
                id="filter-verdict"
                className="select-control"
                value={verdictFilter}
                onChange={(e) => setVerdictFilter(e.target.value)}
              >
                <option value="ALL">Tous les verdicts</option>
                <option value="FRAUD">Toutes les alertes (Mots-clés + IA)</option>
                <option value="KEYWORD_ALERT">Alertes Mots-Clés (Liste 1 &amp; 2)</option>
                <option value="SUSPECT_AI">Suspects IA Contextuelle uniquement</option>
                <option value="CLEAN">Conformes (RAS)</option>
                <option value="CONFIRMED_FRAUD">Fraudes confirmées</option>
                <option value="FALSE_POSITIVE">Faux positifs classés</option>
              </select>
            </section>

            {/* Master-Detail Forensic Workspace */}
            <div className="forensic-split">
              <section className="panel" aria-label="Liste des enregistrements">
                <div className="panel-header">
                  <div>
                    <h2 className="panel-title">
                      Enregistrements Audio ({recordings.length})
                    </h2>
                    <p className="panel-subtitle">
                      Triés par criticité et date d&apos;analyse
                    </p>
                  </div>
                </div>

                {recordings.length === 0 ? (
                  <div className="empty-state">
                    <strong>Aucun enregistrement dans cette vue</strong>
                    <p>
                      Cliquez sur « Scanner le NAS » ou « Analyser un audio » en haut à
                      droite pour lancer la transcription et la détection anti-fraude.
                    </p>
                  </div>
                ) : (
                  <div className="recordings-list">
                    {recordings.map((rec) => {
                      const isSelected = rec.id === selectedId;
                      const kwList = (rec.matchedKeywordsSummary || "")
                        .split(",")
                        .map((s) => s.trim())
                        .filter(Boolean);

                      return (
                        <button
                          key={rec.id}
                          id={`recording-row-${rec.id}`}
                          type="button"
                          className={`recording-row ${isSelected ? "active" : ""}`}
                          onClick={() => setSelectedId(rec.id)}
                        >
                          <div className="rec-top-line">
                            <span className="rec-filename">{rec.fileName}</span>
                            {rec.verdict === "FRAUD_ALERT" ? (
                              <span className="badge badge-fraud">
                                ALERTE • {rec.riskScore}
                              </span>
                            ) : rec.verdict === "SUSPECT_AI" ? (
                              <span className="badge badge-suspect">
                                SUSPECT IA • {rec.riskScore}
                              </span>
                            ) : rec.verdict === "ERROR" ? (
                              <span className="badge badge-fraud">ERREUR</span>
                            ) : (
                              <span className="badge badge-clean">RAS</span>
                            )}
                          </div>

                          <div className="rec-meta-line">
                            <span className="mono">{rec.dateFolder}</span>
                            {rec.durationSec ? (
                              <span>• {Math.round(rec.durationSec)}s</span>
                            ) : null}
                            {rec.matchedListe1Count + rec.matchedListe2Count > 0 && (
                              <span>
                                • L1: {rec.matchedListe1Count} | L2:{" "}
                                {rec.matchedListe2Count}
                              </span>
                            )}
                            {rec.reviewStatus === "CONFIRMED_FRAUD" && (
                              <span className="badge badge-fraud">
                                Confirmé
                              </span>
                            )}
                            {rec.reviewStatus === "FALSE_POSITIVE" && (
                              <span className="badge badge-clean">
                                Faux positif
                              </span>
                            )}
                          </div>

                          {kwList.length > 0 && (
                            <div className="kw-chip-row">
                              {kwList.slice(0, 6).map((kw) => (
                                <span key={kw} className="kw-chip">
                                  {kw}
                                </span>
                              ))}
                              {kwList.length > 6 && (
                                <span className="badge badge-neutral">
                                  +{kwList.length - 6}
                                </span>
                              )}
                            </div>
                          )}

                          {rec.transcript && (
                            <p
                              style={{
                                fontSize: "0.79rem",
                                color: "var(--ink-secondary)",
                                display: "-webkit-box",
                                WebkitLineClamp: 2,
                                WebkitBoxOrient: "vertical",
                                overflow: "hidden",
                              }}
                            >
                              {rec.transcript}
                            </p>
                          )}
                        </button>
                      );
                    })}
                  </div>
                )}
              </section>

              <ForensicInspector
                recording={selectedRecording}
                onUpdated={handleRecordingUpdated}
                onNotify={notify}
              />
            </div>
          </>
        )}

        {activeTab === "nas" && (
          <NasAndScansView
            uncPath={
              overview?.nasUncPath ||
              "\\\\nas.kyntus.fr\\Enregistrement\\audio_mails"
            }
            scanRunning={Boolean(overview?.scanRunning)}
            onScanStarted={loadWorkspace}
            onNotify={notify}
          />
        )}

        {activeTab === "keywords" && (
          <KeywordsView
            keywords={keywords}
            onRefresh={async () => {
              await Promise.all([loadKeywords(), loadWorkspace()]);
            }}
            onNotify={notify}
          />
        )}

        {activeTab === "settings" && (
          <LocalAiAndSettingsView
            annotatedCount={overview?.annotatedDatasetCount ?? 0}
            onSaved={loadWorkspace}
            onNotify={notify}
          />
        )}
      </main>
    </div>
  );
}
