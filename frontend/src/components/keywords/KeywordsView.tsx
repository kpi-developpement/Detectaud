"use client";

import { useEffect, useMemo, useState } from "react";
import type { KeywordRule } from "@/lib/types";
import { addKeyword, bulkAddKeywords, deleteKeyword, fetchReEvaluationStatus, reEvaluateHistory, toggleKeyword } from "@/lib/api";
import type { ReEvaluationStatus } from "@/lib/types";
import Button from "../ui/Button";
import { Field, Select, TextArea, TextInput } from "../ui/Field";
import { Panel, PanelBody, PanelHeader } from "../ui/Panel";
import KeywordPill from "./KeywordPill";
import styles from "./KeywordsView.module.css";

type ListName = "LISTE_1" | "LISTE_2";

interface Props {
  keywords: KeywordRule[];
  onRefresh: () => Promise<void>;
  onNotify: (msg: string) => void;
  /** Seul l'admin ajoute, met en pause ou supprime des mots-clés. */
  canEdit: boolean;
}

export default function KeywordsView({ keywords, onRefresh, onNotify, canEdit }: Props) {
  const [query, setQuery] = useState("");
  const [term, setTerm] = useState("");
  const [target, setTarget] = useState<ListName>("LISTE_1");
  const [bulk, setBulk] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [reeval, setReeval] = useState<ReEvaluationStatus | null>(null);

  // Background re-scoring: poll its progress while it runs (also picks up one started elsewhere)
  useEffect(() => {
    let alive = true;
    let timer: ReturnType<typeof setTimeout>;
    const tick = async () => {
      try {
        const st = await fetchReEvaluationStatus();
        if (!alive) return;
        setReeval((prev) => {
          if (prev?.running && !st.running) {
            onNotify(`Ré-évaluation terminée : ${st.done ?? 0} appel(s) re-scoré(s)${st.failed ? `, ${st.failed} en échec` : ""}.`);
            onRefresh();
          }
          return st;
        });
        if (st.running) timer = setTimeout(tick, 1500);
      } catch {
        // status unavailable: stop polling
      }
    };
    if (reeval?.running || reeval === null) tick();
    return () => {
      alive = false;
      clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reeval?.running]);

  const lists = useMemo(() => {
    const q = query.trim().toLowerCase();
    const f = (l: ListName) => keywords.filter((k) => k.listName === l && (!q || k.term.toLowerCase().includes(q)));
    return { LISTE_1: f("LISTE_1"), LISTE_2: f("LISTE_2") };
  }, [keywords, query]);

  const listName = (l: ListName) => (l === "LISTE_1" ? "Liste 1" : "Liste 2");

  const wrap = async (key: string, fn: () => Promise<void>, fallback: string) => {
    setBusy(key);
    try {
      await fn();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : fallback);
    } finally {
      setBusy(null);
    }
  };

  const addOne = (e: React.FormEvent) => {
    e.preventDefault();
    const t = term.trim();
    if (!t) return;
    wrap(
      "add",
      async () => {
        await addKeyword(t, target);
        setTerm("");
        await onRefresh();
        onNotify(`« ${t} » ajouté à la ${listName(target)}.`);
      },
      "Le mot-clé n'a pas été ajouté."
    );
  };

  const addBulk = () =>
    wrap(
      "bulk",
      async () => {
        const res = await bulkAddKeywords(bulk, target);
        setBulk("");
        await onRefresh();
        onNotify(`${res.added} mot(s)-clé(s) importé(s), ${res.skipped} doublon(s) ignoré(s).`);
      },
      "L'import n'a pas abouti."
    );

  const reEvaluate = () =>
    wrap(
      "reeval",
      async () => {
        const st = await reEvaluateHistory();
        setReeval(st);
        onNotify(`Ré-évaluation lancée sur ${(st.total ?? 0).toLocaleString("fr-FR")} appel(s), en arrière-plan.`);
      },
      "La ré-évaluation n'a pas abouti."
    );

  return (
    <div className={canEdit ? styles.grid : undefined}>
      {canEdit && (
      <Panel data-reveal>
        <PanelHeader title="Ajouter des mots-clés" subtitle="Les deux listes ont le même poids : une seule occurrence déclenche une alerte." />
        <PanelBody>
          <form onSubmit={addOne} className={styles.form}>
            <Field label="Liste" htmlFor="kw-target-list">
              <Select id="kw-target-list" value={target} onChange={(e) => setTarget(e.target.value as ListName)}>
                <option value="LISTE_1">Liste 1 ({keywords.filter((k) => k.listName === "LISTE_1").length} mots)</option>
                <option value="LISTE_2">Liste 2 ({keywords.filter((k) => k.listName === "LISTE_2").length} mots)</option>
              </Select>
            </Field>
            <Field label="Mot ou expression" htmlFor="kw-single-input" hint="Les pluriels et conjugaisons sont reconnus automatiquement.">
              <div className={styles.inline}>
                <TextInput id="kw-single-input" placeholder="Ex. sous la table" value={term} onChange={(e) => setTerm(e.target.value)} />
                <Button id="btn-add-keyword" type="submit" variant="primary" loading={busy === "add"} disabled={!term.trim()}>
                  Ajouter
                </Button>
              </div>
            </Field>
          </form>

          <div className={styles.divider} />

          <Field label="Import en lot" htmlFor="kw-bulk-textarea" hint="Un mot par ligne, ou séparés par des virgules.">
            <TextArea id="kw-bulk-textarea" rows={5} placeholder={"Espèces\nRevolut\nLydia"} value={bulk} onChange={(e) => setBulk(e.target.value)} />
          </Field>
          <div>
            <Button id="btn-bulk-import-keywords" loading={busy === "bulk"} disabled={!bulk.trim()} onClick={addBulk}>
              Importer dans la {listName(target)}
            </Button>
          </div>

          <div className={styles.callout}>
            <h3>Appliquer aux anciens appels</h3>
            <p>Relit toutes les transcriptions déjà en base avec le dictionnaire actuel, sans re-transcrire l&apos;audio.</p>
            <div>
              <Button
                id="btn-reevaluate-history"
                variant="primary"
                size="sm"
                loading={busy === "reeval"}
                disabled={Boolean(reeval?.running)}
                onClick={reEvaluate}
              >
                {reeval?.running ? "Ré-évaluation en cours" : "Ré-évaluer l'historique"}
              </Button>
            </div>
            {reeval?.running && (
              <div className={styles.progress} role="progressbar" aria-valuemin={0} aria-valuemax={reeval.total ?? 0} aria-valuenow={reeval.done ?? 0}>
                <span style={{ width: `${reeval.total ? Math.min(100, ((reeval.done ?? 0) / reeval.total) * 100) : 0}%` }} />
                <small className="mono">
                  {(reeval.done ?? 0).toLocaleString("fr-FR")} / {(reeval.total ?? 0).toLocaleString("fr-FR")}
                </small>
              </div>
            )}
          </div>
        </PanelBody>
      </Panel>
      )}

      <Panel data-reveal>
        <PanelHeader
          title={`${keywords.length} mots surveillés`}
          subtitle={
            canEdit
              ? "Cliquez sur un mot pour le mettre en pause. Détection insensible aux accents."
              : "Consultation seule : seul l'administrateur peut ajouter, mettre en pause ou supprimer des mots-clés."
          }
          actions={
            <TextInput
              id="kw-filter-search"
              type="search"
              aria-label="Filtrer les mots-clés"
              placeholder="Filtrer…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              className={styles.filter}
            />
          }
        />
        <PanelBody>
          {(["LISTE_1", "LISTE_2"] as ListName[]).map((l) => (
            <section key={l} className={styles.list}>
              <h3>
                {listName(l)} <span>{lists[l].length}</span>
              </h3>
              {lists[l].length === 0 ? (
                <p className={styles.none}>{query ? "Aucun mot ne correspond au filtre." : canEdit ? "Liste vide : ajoutez un premier mot à gauche." : "Liste vide."}</p>
              ) : (
                <div className={styles.pills}>
                  {lists[l].map((kw) => (
                    <KeywordPill
                      key={kw.id}
                      kw={kw}
                      readOnly={!canEdit}
                      onToggle={async () => {
                        await toggleKeyword(kw.id, !kw.active);
                        await onRefresh();
                      }}
                      onDelete={async () => {
                        await deleteKeyword(kw.id);
                        await onRefresh();
                        onNotify(`« ${kw.term} » supprimé.`);
                      }}
                    />
                  ))}
                </div>
              )}
            </section>
          ))}
        </PanelBody>
      </Panel>
    </div>
  );
}
