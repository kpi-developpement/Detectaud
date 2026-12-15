"use client";

import { useEffect, useState } from "react";
import type { NasSettings } from "@/lib/types";
import { fetchAiStatus, fetchNasSettings, purgeAudioCache, updateNasSettings } from "@/lib/api";
import Badge from "../ui/Badge";
import Button from "../ui/Button";
import { Field, Select, TextInput } from "../ui/Field";
import { Panel, PanelBody, PanelHeader } from "../ui/Panel";
import styles from "./SettingsView.module.css";

interface Props {
  annotatedCount: number;
  onSaved: () => Promise<void>;
  onNotify: (msg: string) => void;
}

const TARGET = 300;

export default function SettingsView({ annotatedCount, onSaved, onNotify }: Props) {
  const [form, setForm] = useState<NasSettings | null>(null);
  const [password, setPassword] = useState("");
  const [ai, setAi] = useState<Record<string, unknown> | null>(null);
  const [saving, setSaving] = useState(false);
  const [purging, setPurging] = useState(false);

  const purge = async () => {
    setPurging(true);
    try {
      const r = await purgeAudioCache();
      onNotify(
        `Cache audio : ${r.removedFiles ?? 0} fichier(s) supprimé(s), ${r.freedMb ?? 0} Mo libérés. Il reste ${r.cachedFiles ?? 0} fichier(s) (${r.cachedMb ?? 0} Mo).`
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "La purge du cache n'a pas abouti.");
    } finally {
      setPurging(false);
    }
  };

  useEffect(() => {
    fetchNasSettings().then(setForm).catch(() => {});
    fetchAiStatus().then(setAi).catch(() => {});
  }, []);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form) return;
    setSaving(true);
    try {
      const payload: Partial<NasSettings> & { password?: string } = { ...form };
      if (password.trim()) payload.password = password;
      setForm(await updateNasSettings(payload));
      setPassword("");
      await onSaved();
      onNotify("Paramètres enregistrés.");
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "Les paramètres n'ont pas été enregistrés.");
    } finally {
      setSaving(false);
    }
  };

  const set = <K extends keyof NasSettings>(k: K, v: NasSettings[K]) => form && setForm({ ...form, [k]: v });
  const progress = Math.min(1, annotatedCount / TARGET);
  const details = ai?.details as Record<string, unknown> | undefined;
  const whisper = details?.stt_engine as Record<string, unknown> | undefined;

  return (
    <div className={styles.grid}>
      <Panel data-reveal>
        <PanelHeader title="Connexion au NAS" subtitle="Où lire les enregistrements, et quand lancer le scan automatique." />
        {form ? (
          <form onSubmit={save}>
            <PanelBody>
              <div className={styles.form}>
                <Field label="Mode de lecture" htmlFor="nas-mode">
                  <Select id="nas-mode" value={form.mode} onChange={(e) => set("mode", e.target.value as "SMB" | "LOCAL")}>
                    <option value="SMB">Directement sur le NAS (SMB)</option>
                    <option value="LOCAL">Dossier local ou partage monté</option>
                  </Select>
                </Field>
                <Field label="Serveur" htmlFor="nas-host">
                  <TextInput id="nas-host" className="mono" value={form.host} onChange={(e) => set("host", e.target.value)} />
                </Field>
                <Field label="Partage" htmlFor="nas-share">
                  <TextInput id="nas-share" className="mono" value={form.shareName} onChange={(e) => set("shareName", e.target.value)} />
                </Field>
                <Field label="Dossier des audios" htmlFor="nas-basepath">
                  <TextInput id="nas-basepath" className="mono" value={form.basePath} onChange={(e) => set("basePath", e.target.value)} />
                </Field>
                <Field label="Utilisateur" htmlFor="nas-username">
                  <TextInput id="nas-username" className="mono" value={form.username} onChange={(e) => set("username", e.target.value)} />
                </Field>
                <Field label="Mot de passe" htmlFor="nas-password" hint={form.hasPassword ? "Laisser vide pour garder le mot de passe actuel." : "Aucun mot de passe enregistré."}>
                  <TextInput id="nas-password" type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} />
                </Field>
                {form.mode === "LOCAL" && (
                  <Field label="Dossier local" htmlFor="nas-local-dir" hint="Ex. //nas.kyntus.fr/Enregistrement/audio_mails sous Windows.">
                    <TextInput id="nas-local-dir" className="mono" value={form.localFallbackDir} onChange={(e) => set("localFallbackDir", e.target.value)} />
                  </Field>
                )}
                <Field label="Heure du scan quotidien" htmlFor="daily-scan-time">
                  <TextInput id="daily-scan-time" type="time" className="mono" value={form.dailyScanTime} onChange={(e) => set("dailyScanTime", e.target.value)} />
                </Field>
              </div>
              <label className={styles.toggle} htmlFor="daily-scan-enabled">
                <input id="daily-scan-enabled" type="checkbox" checked={form.dailyScanEnabled} onChange={(e) => set("dailyScanEnabled", e.target.checked)} />
                <span className={styles.switch} aria-hidden="true" />
                Scanner automatiquement chaque jour
              </label>
              <div>
                <Button id="btn-save-nas-settings" type="submit" variant="primary" loading={saving}>
                  Enregistrer
                </Button>
              </div>
            </PanelBody>
          </form>
        ) : (
          <PanelBody>
            <p className={styles.muted}>Chargement des paramètres…</p>
          </PanelBody>
        )}
      </Panel>

      <Panel data-reveal>
        <PanelHeader
          title="IA locale"
          subtitle="Tout tourne sur vos serveurs : aucun audio ne sort de Kyntus."
          actions={<Badge tone={ai?.reachable ? "clean" : "fraud"} dot>{ai?.reachable ? "Service IA en ligne" : "Service IA hors ligne"}</Badge>}
        />
        <PanelBody>
          {whisper && (
            <dl className={styles.specs}>
              <div>
                <dt>Modèle</dt>
                <dd className="mono">whisper {String(whisper.model_size ?? "?")}</dd>
              </div>
              <div>
                <dt>Matériel</dt>
                <dd className="mono">{String(whisper.device ?? "?")}</dd>
              </div>
              <div>
                <dt>En parallèle</dt>
                <dd className="mono">{String(whisper.num_workers ?? 1)} audios</dd>
              </div>
            </dl>
          )}

          <div className={styles.dataset}>
            <div className={styles.datasetHead}>
              <h3>Jeu d&apos;entraînement</h3>
              <span className="mono">
                {annotatedCount} / {TARGET}
              </span>
            </div>
            <div className={styles.meter} role="progressbar" aria-valuemin={0} aria-valuemax={TARGET} aria-valuenow={annotatedCount}>
              <span style={{ width: `${progress * 100}%` }} />
            </div>
            <p className={styles.muted}>Chaque appel confirmé ou marqué faux positif entraîne votre modèle CamemBERT. Visez 200 à 500 appels variés.</p>
            <div>
              <a id="btn-export-jsonl" href="/api/dataset/export.jsonl" className={styles.export}>
                Exporter le jeu (.jsonl)
              </a>
            </div>
          </div>

          <div>
            <p className={styles.codeLabel}>Entraîner le modèle sur ce jeu</p>
            <pre className={styles.code}>{`pip install -r ai-service/requirements-training.txt
python ai-service/training/train_camembert_fraud.py \\
  --dataset ./kyntus_fraud_dataset.jsonl \\
  --output-dir ./ai-service/models/kyntus-fraud-camembert \\
  --epochs 4`}</pre>
          </div>

          <div className={styles.dataset}>
            <div className={styles.datasetHead}>
              <h3>Cache audio local</h3>
            </div>
            <p className={styles.muted}>
              Les copies locales des appels sans anomalie sont purgées chaque nuit ; les alertes et appels qualifiés sont gardés. Un audio purgé est
              re-téléchargé depuis le NAS à la prochaine écoute.
            </p>
            <div>
              <Button id="btn-purge-cache" size="sm" loading={purging} onClick={purge}>
                Purger maintenant
              </Button>
            </div>
          </div>
        </PanelBody>
      </Panel>
    </div>
  );
}
