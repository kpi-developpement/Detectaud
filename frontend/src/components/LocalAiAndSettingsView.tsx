"use client";

import React, { useEffect, useState } from "react";
import { NasSettings } from "@/lib/types";
import {
  fetchAiStatus,
  fetchNasSettings,
  updateNasSettings,
} from "@/lib/api";

interface Props {
  annotatedCount: number;
  onSaved: () => Promise<void>;
  onNotify: (msg: string) => void;
}

export default function LocalAiAndSettingsView({
  annotatedCount,
  onSaved,
  onNotify,
}: Props) {
  const [form, setForm] = useState<NasSettings | null>(null);
  const [newPassword, setNewPassword] = useState("");
  const [aiStatus, setAiStatus] = useState<Record<string, unknown> | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    fetchNasSettings().then(setForm).catch(() => {});
    fetchAiStatus().then(setAiStatus).catch(() => {});
  }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form) return;
    setSaving(true);
    try {
      const payload: Partial<NasSettings> & { password?: string } = { ...form };
      if (newPassword.trim()) {
        payload.password = newPassword;
      }
      const updated = await updateNasSettings(payload);
      setForm(updated);
      setNewPassword("");
      await onSaved();
      onNotify("Paramètres NAS et planification quotidienne enregistrés.");
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "Erreur sauvegarde paramètres");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="two-col-grid">
      {/* Left: NAS SMB & Daily Cron Config */}
      <section className="panel">
        <div className="panel-header">
          <div>
            <h2 className="panel-title">Connexion NAS SMB &amp; Scan Quotidien</h2>
            <p className="panel-subtitle">
              Accès automatique à \\nas.kyntus.fr\Enregistrement\audio_mails
            </p>
          </div>
        </div>

        {form ? (
          <form onSubmit={handleSave} className="section-body">
            <div className="form-grid">
              <div className="field-group">
                <label className="field-label" htmlFor="nas-mode">
                  Mode de lecture
                </label>
                <select
                  id="nas-mode"
                  className="select-control"
                  value={form.mode}
                  onChange={(e) =>
                    setForm({ ...form, mode: e.target.value as "SMB" | "LOCAL" })
                  }
                >
                  <option value="SMB">SMB2/SMB3 Direct (Windows / Synology NAS)</option>
                  <option value="LOCAL">Dossier Local / Partage CIFS monté</option>
                </select>
              </div>

              <div className="field-group">
                <label className="field-label" htmlFor="nas-host">
                  Serveur NAS (Hôte / IP)
                </label>
                <input
                  id="nas-host"
                  type="text"
                  className="input-control mono"
                  value={form.host}
                  onChange={(e) => setForm({ ...form, host: e.target.value })}
                />
              </div>

              <div className="field-group">
                <label className="field-label" htmlFor="nas-share">
                  Partage (Share)
                </label>
                <input
                  id="nas-share"
                  type="text"
                  className="input-control mono"
                  value={form.shareName}
                  onChange={(e) => setForm({ ...form, shareName: e.target.value })}
                />
              </div>

              <div className="field-group">
                <label className="field-label" htmlFor="nas-basepath">
                  Sous-dossier des audios
                </label>
                <input
                  id="nas-basepath"
                  type="text"
                  className="input-control mono"
                  placeholder="audio_mails"
                  value={form.basePath}
                  onChange={(e) => setForm({ ...form, basePath: e.target.value })}
                />
              </div>

              <div className="field-group">
                <label className="field-label" htmlFor="nas-username">
                  Compte Utilisateur SMB
                </label>
                <input
                  id="nas-username"
                  type="text"
                  className="input-control mono"
                  value={form.username}
                  onChange={(e) => setForm({ ...form, username: e.target.value })}
                />
              </div>

              <div className="field-group">
                <label className="field-label" htmlFor="nas-password">
                  Mot de passe SMB ({form.hasPassword ? "configuré via .env" : "vide"})
                </label>
                <input
                  id="nas-password"
                  type="password"
                  className="input-control"
                  placeholder={
                    form.hasPassword
                      ? "•••••••••••• (laisser vide pour conserver)"
                      : "Saisir le mot de passe"
                  }
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                />
              </div>

              <div className="field-group">
                <label className="field-label" htmlFor="daily-scan-time">
                  Heure d&apos;exécution quotidienne (24h)
                </label>
                <input
                  id="daily-scan-time"
                  type="time"
                  className="input-control mono"
                  value={form.dailyScanTime}
                  onChange={(e) =>
                    setForm({ ...form, dailyScanTime: e.target.value })
                  }
                />
              </div>

              <div className="field-group" style={{ justifyContent: "center" }}>
                <label
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: "0.5rem",
                    cursor: "pointer",
                    marginTop: "1.2rem",
                    fontWeight: 600,
                  }}
                >
                  <input
                    id="daily-scan-enabled"
                    type="checkbox"
                    checked={form.dailyScanEnabled}
                    onChange={(e) =>
                      setForm({ ...form, dailyScanEnabled: e.target.checked })
                    }
                  />
                  Activer le scan automatique quotidien
                </label>
              </div>
            </div>

            <button
              id="btn-save-nas-settings"
              type="submit"
              className="btn btn-primary"
              disabled={saving}
            >
              {saving ? "Enregistrement..." : "Enregistrer la configuration"}
            </button>
          </form>
        ) : (
          <div className="section-body">Chargement des paramètres...</div>
        )}
      </section>

      {/* Right: 100% Local AI Lab & Custom CamemBERT Fine-Tuning */}
      <section className="panel">
        <div className="panel-header">
          <div>
            <h2 className="panel-title">
              Laboratoire IA 100% Locale (Zéro API Externe)
            </h2>
            <p className="panel-subtitle">
              Vos enregistrements vocaux restent intégralement sur votre serveur Kyntus
            </p>
          </div>
          <span
            className={`badge ${
              aiStatus?.reachable ? "badge-clean" : "badge-fraud"
            }`}
          >
            FastAPI IA : {aiStatus?.reachable ? "EN LIGNE" : "HORS LIGNE"}
          </span>
        </div>

        <div className="section-body">
          <div
            style={{
              background: "var(--bg-subtle)",
              padding: "0.95rem",
              borderRadius: "var(--radius-md)",
              display: "flex",
              flexDirection: "column",
              gap: "0.5rem",
            }}
          >
            <strong style={{ fontSize: "0.88rem" }}>
              Architecture IA en 3 couches embarquée dans FastAPI :
            </strong>
            <p style={{ fontSize: "0.82rem", color: "var(--ink-secondary)" }}>
              <strong>1. Transcription vocale locale :</strong>{" "}
              <span className="mono">faster-whisper</span> (modèle français exécuté
              en local sur CPU int8 ou GPU CUDA, avec filtre vocal VAD et horodatage).
            </p>
            <p style={{ fontSize: "0.82rem", color: "var(--ink-secondary)" }}>
              <strong>2. Détection linguistique française :</strong> Reconnaissance des
              60 mots-clés (Liste 1 &amp; Liste 2 à poids égal), variantes conjuguées
              (ex: <em>antidater → antidaté, efface → effacé</em>) et expressions codées
              sans mot-clé exact (ex: <em>« de la main à la main », « sur mon 06 »</em>).
            </p>
            <p style={{ fontSize: "0.82rem", color: "var(--ink-secondary)" }}>
              <strong>3. Modèle neuronal maison (CamemBERT / Ollama local) :</strong>{" "}
              Entraînez votre propre classifieur{" "}
              <span className="mono">almanach/camembert-base</span> directement sur vos
              appels qualifiés par vos auditeurs.
            </p>
          </div>

          <div
            style={{
              border: "1px solid var(--border-hairline)",
              borderRadius: "var(--radius-md)",
              padding: "0.95rem",
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: "1rem",
              flexWrap: "wrap",
            }}
          >
            <div>
              <div style={{ fontWeight: 700, fontSize: "0.9rem" }}>
                Dataset d&apos;entraînement Kyntus :{" "}
                <span className="mono">{annotatedCount}</span> appel(s) qualifié(s)
              </div>
              <div style={{ fontSize: "0.78rem", color: "var(--ink-secondary)" }}>
                Objectif recommandé : 200 à 500 appels annotés (« Confirmer Fraude » ou
                « Faux Positif ») pour fine-tuner CamemBERT.
              </div>
            </div>
            <a
              id="btn-export-jsonl"
              href="/api/dataset/export.jsonl"
              className="btn btn-secondary"
            >
              Exporter le dataset (.jsonl)
            </a>
          </div>

          <div>
            <div className="field-label" style={{ marginBottom: "0.35rem" }}>
              Commande pour entraîner votre modèle CamemBERT local :
            </div>
            <pre className="code-block">
{`pip install -r ai-service/requirements-training.txt
python ai-service/training/train_camembert_fraud.py \\
  --dataset ./kyntus_fraud_dataset.jsonl \\
  --output-dir ./ai-service/models/kyntus-fraud-camembert \\
  --epochs 4`}
            </pre>
          </div>
        </div>
      </section>
    </div>
  );
}
