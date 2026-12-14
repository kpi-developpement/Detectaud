# Composants Detectaud

Chaque composant vit dans son propre fichier, avec son style à côté (`*.module.css`).
Les couleurs, rayons, espacements et polices sont des variables dans `src/app/globals.css`.

| Dossier | Rôle | Fichiers |
|---|---|---|
| `background/` | Fond interactif three.js (champ d'ondes sonores, suit la souris, s'agite pendant un scan) | `InteractiveBackground.tsx` (canvas), `WaveField.tsx` (géométrie + shaders GLSL) |
| `animation/` | Animations réutilisables | `PageReveal.tsx` (entrée GSAP au chargement), `CountUp.tsx` (compteurs GSAP), `FadeSwap.tsx` (transition Framer Motion), `motionTokens.ts`, `useReducedMotion.ts` |
| `layout/` | Cadre de l'app | `Topbar.tsx`, `NavTabs.tsx` (soulignement animé), `ScanProgress.tsx` (barre de scan, débit, temps restant), `Toast.tsx` |
| `ui/` | Briques de base | `Button.tsx`, `Badge.tsx`, `Panel.tsx`, `Field.tsx` (input, select, textarea), `EmptyState.tsx` |
| `table/` | Tableaux | `DataTable.tsx` (générique), `ScanHistoryTable.tsx` |
| `audit/` | Onglet Surveillance | `AuditView.tsx`, `MetricStrip.tsx`, `FilterBar.tsx`, `RecordingList.tsx`, `ForensicInspector.tsx`, `AudioTimeline.tsx` (lecteur avec repères) |
| `nas/` | Onglet NAS et scans | `NasView.tsx`, `FolderCalendar.tsx` (dossiers par mois), `DiagnosticNotice.tsx` |
| `keywords/` | Onglet Mots-clés | `KeywordsView.tsx`, `KeywordPill.tsx` |
| `settings/` | Onglet IA et paramètres | `SettingsView.tsx` |
| `app/` | Assemblage et état global | `DetectaudApp.tsx` |

Bibliothèques : `three` + `@react-three/fiber` (fond), `gsap` (entrée et compteurs), `framer-motion` (transitions et indicateurs).
Toutes les animations respectent `prefers-reduced-motion`.
