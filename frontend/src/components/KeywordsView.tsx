"use client";

import React, { useMemo, useState } from "react";
import { KeywordRule } from "@/lib/types";
import {
  addKeyword,
  bulkAddKeywords,
  deleteKeyword,
  reEvaluateHistory,
  toggleKeyword,
} from "@/lib/api";

interface Props {
  keywords: KeywordRule[];
  onRefresh: () => Promise<void>;
  onNotify: (msg: string) => void;
}

export default function KeywordsView({ keywords, onRefresh, onNotify }: Props) {
  const [listFilter, setListFilter] = useState<"ALL" | "LISTE_1" | "LISTE_2">("ALL");
  const [query, setQuery] = useState("");
  const [newTerm, setNewTerm] = useState("");
  const [targetList, setTargetList] = useState<"LISTE_1" | "LISTE_2">("LISTE_1");
  const [bulkText, setBulkText] = useState("");
  const [busy, setBusy] = useState(false);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return keywords.filter((k) => {
      if (listFilter !== "ALL" && k.listName !== listFilter) return false;
      if (q && !k.term.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [keywords, listFilter, query]);

  const countL1 = useMemo(
    () => keywords.filter((k) => k.listName === "LISTE_1").length,
    [keywords]
  );
  const countL2 = useMemo(
    () => keywords.filter((k) => k.listName === "LISTE_2").length,
    [keywords]
  );

  const handleAddSingle = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTerm.trim()) return;
    setBusy(true);
    try {
      await addKeyword(newTerm.trim(), targetList);
      setNewTerm("");
      await onRefresh();
      onNotify(`Mot-clé « ${newTerm.trim()} » ajouté dans ${targetList.replace("_", " ")}.`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "Erreur ajout mot-clé");
    } finally {
      setBusy(false);
    }
  };

  const handleBulkAdd = async () => {
    if (!bulkText.trim()) return;
    setBusy(true);
    try {
      const res = await bulkAddKeywords(bulkText, targetList);
      setBulkText("");
      await onRefresh();
      onNotify(
        `${res.added} mot(s)-clé(s) importé(s), ${res.skipped} doublon(s) ignoré(s).`
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "Erreur import en masse");
    } finally {
      setBusy(false);
    }
  };

  const handleReEvaluate = async () => {
    setBusy(true);
    try {
      const res = await reEvaluateHistory();
      await onRefresh();
      onNotify(res.message);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "Erreur ré-évaluation");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="two-col-grid">
      {/* Left column: Add / Upgrade Keywords */}
      <section className="panel">
        <div className="panel-header">
          <div>
            <h2 className="panel-title">Enrichir le Dictionnaire</h2>
            <p className="panel-subtitle">
              LISTE 1 et LISTE 2 ont le même poids : alerte immédiate dès la 1ère occurrence
            </p>
          </div>
        </div>

        <div className="section-body">
          <form onSubmit={handleAddSingle} style={{ display: "flex", flexDirection: "column", gap: "0.75rem" }}>
            <div className="field-group">
              <label className="field-label" htmlFor="kw-target-list">
                Liste de destination
              </label>
              <select
                id="kw-target-list"
                className="select-control"
                value={targetList}
                onChange={(e) => setTargetList(e.target.value as "LISTE_1" | "LISTE_2")}
              >
                <option value="LISTE_1">LISTE 1 ({countL1} mots)</option>
                <option value="LISTE_2">LISTE 2 ({countL2} mots)</option>
              </select>
            </div>

            <div className="field-group">
              <label className="field-label" htmlFor="kw-single-input">
                Nouveau mot-clé ou expression
              </label>
              <div style={{ display: "flex", gap: "0.5rem" }}>
                <input
                  id="kw-single-input"
                  type="text"
                  className="input-control"
                  style={{ flex: 1 }}
                  placeholder="Ex: Espèces, Sous la table, PayPal..."
                  value={newTerm}
                  onChange={(e) => setNewTerm(e.target.value)}
                />
                <button
                  id="btn-add-keyword"
                  type="submit"
                  className="btn btn-primary"
                  disabled={busy || !newTerm.trim()}
                >
                  Ajouter
                </button>
              </div>
            </div>
          </form>

          <hr style={{ border: "none", borderTop: "1px solid var(--border-hairline)" }} />

          <div className="field-group">
            <label className="field-label" htmlFor="kw-bulk-textarea">
              Import rapide (un mot par ligne ou séparés par virgule)
            </label>
            <textarea
              id="kw-bulk-textarea"
              rows={5}
              className="textarea-control"
              placeholder={"Collez ici une liste de nouveaux mots-clés...\nEspèces\nRevolut\nLydia"}
              value={bulkText}
              onChange={(e) => setBulkText(e.target.value)}
            />
            <button
              id="btn-bulk-import-keywords"
              type="button"
              className="btn btn-secondary"
              style={{ marginTop: "0.4rem" }}
              disabled={busy || !bulkText.trim()}
              onClick={handleBulkAdd}
            >
              Importer dans {targetList.replace("_", " ")}
            </button>
          </div>

          <hr style={{ border: "none", borderTop: "1px solid var(--border-hairline)" }} />

          <div
            style={{
              background: "var(--bg-subtle)",
              padding: "0.85rem",
              borderRadius: "var(--radius-sm)",
              display: "flex",
              flexDirection: "column",
              gap: "0.55rem",
            }}
          >
            <strong style={{ fontSize: "0.83rem" }}>
              Appliquer les nouveaux mots-clés aux anciens appels
            </strong>
            <p style={{ fontSize: "0.78rem", color: "var(--ink-secondary)" }}>
              Ré-analyse instantanément toutes les transcriptions déjà enregistrées en base
              sans avoir à re-transcrire les fichiers audio du NAS.
            </p>
            <button
              id="btn-reevaluate-history"
              type="button"
              className="btn btn-primary btn-sm"
              disabled={busy}
              onClick={handleReEvaluate}
            >
              Ré-évaluer tout l&apos;historique
            </button>
          </div>
        </div>
      </section>

      {/* Right column: Active Dictionary */}
      <section className="panel">
        <div className="panel-header">
          <div>
            <h2 className="panel-title">
              Mots-Clés Surveillés ({keywords.length} au total)
            </h2>
            <p className="panel-subtitle">
              Détection insensible aux accents + pluriels et conjugaisons françaises
            </p>
          </div>
          <div style={{ display: "flex", gap: "0.5rem", flexWrap: "wrap" }}>
            <select
              id="kw-filter-list"
              className="select-control"
              value={listFilter}
              onChange={(e) =>
                setListFilter(e.target.value as "ALL" | "LISTE_1" | "LISTE_2")
              }
            >
              <option value="ALL">Toutes ({keywords.length})</option>
              <option value="LISTE_1">LISTE 1 ({countL1})</option>
              <option value="LISTE_2">LISTE 2 ({countL2})</option>
            </select>
            <input
              id="kw-filter-search"
              type="search"
              className="input-control"
              placeholder="Filtrer un mot..."
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>
        </div>

        <div className="section-body">
          <div className="keywords-grid">
            {filtered.map((kw) => (
              <div
                key={kw.id}
                className={`keyword-card ${kw.active ? "" : "inactive"}`}
              >
                <div>
                  <div style={{ fontWeight: 600, fontSize: "0.86rem" }}>
                    {kw.term}
                  </div>
                  <span
                    className="mono"
                    style={{ fontSize: "0.69rem", color: "var(--ink-secondary)" }}
                  >
                    {kw.listName.replace("_", " ")} • Poids égal
                  </span>
                </div>
                <div style={{ display: "flex", alignItems: "center", gap: "0.35rem" }}>
                  <button
                    id={`btn-toggle-kw-${kw.id}`}
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={async () => {
                      await toggleKeyword(kw.id, !kw.active);
                      await onRefresh();
                    }}
                  >
                    {kw.active ? "Actif" : "Off"}
                  </button>
                  <button
                    id={`btn-del-kw-${kw.id}`}
                    type="button"
                    className="btn btn-danger-soft btn-sm"
                    title="Supprimer"
                    onClick={async () => {
                      await deleteKeyword(kw.id);
                      await onRefresh();
                      onNotify(`Mot-clé « ${kw.term} » supprimé.`);
                    }}
                  >
                    ×
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
}
