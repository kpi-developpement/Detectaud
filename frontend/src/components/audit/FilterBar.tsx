"use client";

import type { RecordingSort } from "@/lib/types";
import { Select, TextInput } from "../ui/Field";
import styles from "./FilterBar.module.css";

interface Props {
  search: string;
  onSearch: (v: string) => void;
  dateFolder: string;
  onDateFolder: (v: string) => void;
  verdict: string;
  onVerdict: (v: string) => void;
  dateFolders: string[];
  sort: RecordingSort;
  onSort: (v: RecordingSort) => void;
  hideNoSpeech: boolean;
  onHideNoSpeech: (v: boolean) => void;
}

export default function FilterBar({ search, onSearch, dateFolder, onDateFolder, verdict, onVerdict, dateFolders, sort, onSort, hideNoSpeech, onHideNoSpeech }: Props) {
  return (
    <section className={styles.bar} aria-label="Filtres" data-reveal>
      <label htmlFor="search-recordings" className="visually-hidden">
        Rechercher
      </label>
      <div className={styles.search}>
        <svg viewBox="0 0 20 20" width="16" height="16" aria-hidden="true" className={styles.icon}>
          <circle cx="9" cy="9" r="6" fill="none" stroke="currentColor" strokeWidth="1.6" />
          <path d="M13.5 13.5L17 17" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
        </svg>
        <TextInput
          id="search-recordings"
          type="search"
          className={styles.searchInput}
          placeholder="Rechercher dans les transcriptions, un numéro ou un fichier…"
          value={search}
          onChange={(e) => onSearch(e.target.value)}
        />
      </div>
      <label htmlFor="filter-date-folder" className="visually-hidden">
        Dossier
      </label>
      <Select id="filter-date-folder" className={styles.select} value={dateFolder} onChange={(e) => onDateFolder(e.target.value)}>
        <option value="ALL">Tous les jours</option>
        {dateFolders.map((df) => (
          <option key={df} value={df}>
            {df}
          </option>
        ))}
      </Select>
      <label htmlFor="filter-verdict" className="visually-hidden">
        Verdict
      </label>
      <Select id="filter-verdict" className={styles.select} value={verdict} onChange={(e) => onVerdict(e.target.value)}>
        <option value="ALL">Tous les verdicts</option>
        <optgroup label="Verdict">
          <option value="FRAUD">Toutes les alertes</option>
          <option value="KEYWORD_ALERT">Alertes mots-clés</option>
          <option value="SUSPECT_AI">Signalés par l&apos;IA</option>
          <option value="TO_REVIEW">À vérifier (signal faible)</option>
          <option value="CLEAN">Sans anomalie</option>
          <option value="NO_SPEECH">Sans parole (sonnerie, silence)</option>
          <option value="ERROR">Analyses en erreur</option>
        </optgroup>
        <optgroup label="Qualification">
          <option value="PENDING_REVIEW">À qualifier</option>
          <option value="CONFIRMED_FRAUD">Fraudes confirmées</option>
          <option value="FALSE_POSITIVE">Faux positifs</option>
          <option value="TRANSCRIPTION_ERROR">Erreurs de transcription</option>
        </optgroup>
      </Select>
      <label htmlFor="sort-recordings" className="visually-hidden">
        Trier
      </label>
      <Select id="sort-recordings" className={styles.select} value={sort} onChange={(e) => onSort(e.target.value as RecordingSort)}>
        <option value="risk">Plus à risque d&apos;abord</option>
        <option value="recent">Plus récents d&apos;abord</option>
        <option value="oldest">Plus anciens d&apos;abord</option>
        <option value="duration">Plus longs d&apos;abord</option>
      </Select>
      <label className={styles.toggle}>
        <input
          id="toggle-hide-no-speech"
          type="checkbox"
          checked={hideNoSpeech}
          disabled={verdict === "NO_SPEECH"}
          onChange={(e) => onHideNoSpeech(e.target.checked)}
        />
        <span className={styles.switch} aria-hidden="true" />
        Masquer les appels sans parole
      </label>
    </section>
  );
}
