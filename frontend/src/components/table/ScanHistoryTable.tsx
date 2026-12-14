import type { ScanJob } from "@/lib/types";
import Badge from "../ui/Badge";
import DataTable, { type Column } from "./DataTable";
import styles from "./ScanHistoryTable.module.css";

const dt = new Intl.DateTimeFormat("fr-FR", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });

function duration(job: ScanJob): string {
  if (!job.finishedAt) return "en cours";
  const s = Math.round((new Date(job.finishedAt).getTime() - new Date(job.startedAt).getTime()) / 1000);
  if (s < 60) return `${s} s`;
  const m = Math.floor(s / 60);
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60}`;
}

const columns: Column<ScanJob>[] = [
  { key: "when", header: "Lancé le", render: (j) => dt.format(new Date(j.startedAt)), width: "130px" },
  { key: "trigger", header: "Origine", render: (j) => (j.triggerType === "SCHEDULED_DAILY" ? "Automatique" : "Manuel") },
  { key: "target", header: "Cible", mono: true, render: (j) => (j.targetDateFolder === "ALL" ? "Tous" : j.targetDateFolder) },
  {
    key: "status",
    header: "Statut",
    render: (j) =>
      j.status === "COMPLETED" ? (
        <Badge tone="clean" dot>Terminé</Badge>
      ) : j.status === "FAILED" ? (
        <Badge tone="fraud" dot>Échec</Badge>
      ) : (
        <Badge tone="gold" dot>En cours</Badge>
      ),
  },
  { key: "found", header: "Trouvés", align: "right", mono: true, render: (j) => j.totalDiscovered.toLocaleString("fr-FR") },
  { key: "done", header: "Analysés", align: "right", mono: true, render: (j) => j.newlyAnalyzed.toLocaleString("fr-FR") },
  {
    key: "fraud",
    header: "Alertes",
    align: "right",
    mono: true,
    render: (j) => (j.fraudFound > 0 ? <span className={styles.fraud}>{j.fraudFound}</span> : "0"),
  },
  { key: "dur", header: "Durée", mono: true, render: duration },
  { key: "msg", header: "Détail", render: (j) => <span className={styles.message}>{j.message}</span> },
];

export default function ScanHistoryTable({ scans }: { scans: ScanJob[] }) {
  return (
    <DataTable
      caption="Historique des scans"
      columns={columns}
      rows={scans}
      rowKey={(j) => j.id}
      empty="Aucun scan pour l'instant. Lancez-en un depuis le calendrier ci-dessus."
    />
  );
}
