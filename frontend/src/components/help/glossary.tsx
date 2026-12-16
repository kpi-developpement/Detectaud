/**
 * Every explanation shown by the "i" buttons and the Légende dialog, in one place,
 * so the wording stays the same everywhere.
 */
import type { ReactNode } from "react";

export interface HelpEntry {
  title: string;
  body: ReactNode;
}

export const HELP = {
  score: {
    title: "Score de risque (0 à 100)",
    body: (
      <>
        <p>Plus le chiffre est haut, plus l&apos;appel ressemble à une fraude.</p>
        <ul>
          <li><b>70 et plus</b> : « Alerte » ou « Suspect IA ».</li>
          <li><b>40 à 69</b> : « À vérifier » : signal faible, ou mot suspect mal entendu.</li>
          <li><b>Moins de 40</b> : « RAS », rien à signaler.</li>
        </ul>
        <p>Un mot détecté avec une transcription incertaine compte moins dans le score.</p>
      </>
    ),
  },
  verdicts: {
    title: "Verdicts",
    body: (
      <ul>
        <li><b>Alerte</b> : un ou plusieurs mots-clés de fraude clairement prononcés.</li>
        <li><b>Suspect IA</b> : pas de mot-clé exact, mais une formulation typique de fraude (ex. proposition d&apos;argent contre une intervention).</li>
        <li><b>À vérifier</b> : signal faible ou mot suspect peu sûr. À écouter avant de décider.</li>
        <li><b>RAS</b> : rien à signaler.</li>
        <li><b>Sans parole</b> : sonnerie, messagerie vide ou silence. Pas transcrit.</li>
        <li><b>Erreur</b> : l&apos;analyse de ce fichier a échoué (audio illisible, fichier verrouillé…). Bouton « Ré-analyser », ou « Relancer les erreurs » pour tous.</li>
      </ul>
    ),
  },
  reliability: {
    title: "Fiabilité de la transcription",
    body: (
      <>
        <p>Le pourcentage est la certitude moyenne de Whisper sur chaque mot qu&apos;il a écrit.</p>
        <ul>
          <li><b>Fiable</b> (80 % et plus) : le texte correspond presque mot pour mot à l&apos;audio.</li>
          <li><b>Moyenne</b> (60 à 79 %) : quelques mots peuvent être faux.</li>
          <li><b>Faible</b> (moins de 60 %) : son mauvais, accent ou bruit. Des mots sont sûrement mal écrits : écoutez l&apos;audio avant de croire le texte.</li>
        </ul>
        <p>Les mots métier souvent mal entendus sont corrigés automatiquement (ex. « Ufi » → wifi, « Quintos » → Kyntus).</p>
        <p>Ex. « Transcription faible · 56 % » sur un appel « À vérifier » : la détection vient peut-être d&apos;un mot mal entendu.</p>
      </>
    ),
  },
  moments: {
    title: "Moments suspects",
    body: (
      <>
        <p>Les passages qui ont fait monter le score. Les détections à moins de 15 s d&apos;écart sont regroupées en un seul moment. Cliquez pour écouter le passage.</p>
        <ul>
          <li><b>Étiquette rouge</b> : mot-clé de la liste 1 (fraude directe).</li>
          <li><b>Étiquette dorée</b> : mot-clé de la liste 2 (indice).</li>
          <li><b>« IA · … »</b> (violet) : l&apos;IA a reconnu une tournure suspecte sans mot-clé exact. Le texte dit quel type de fraude elle soupçonne.</li>
          <li><b>×2, ×3</b> : le mot revient plusieurs fois dans le passage (compté une seule fois).</li>
          <li><b>incertain</b> : le mot a peut-être été mal entendu. Il compte moins dans le score.</li>
          <li><b>« entendu X, proche de Y »</b> : Whisper n&apos;était pas sûr du mot X, qui se prononce comme le mot-clé Y. Signalé faiblement : écoutez le passage.</li>
        </ul>
      </>
    ),
  },
  aiSignals: {
    title: "Signaux « IA · … »",
    body: (
      <>
        <p>L&apos;IA reconnaît des tournures de fraude même sans mot-clé, par exemple :</p>
        <ul>
          <li><b>Proposition chiffrée contre intervention ou validation</b> : un montant (ex. « 50 euros ») suivi de « valide », « dossier », « tout de suite »… dans la même phrase.</li>
          <li><b>Paiement hors circuit officiel</b> : « en espèces », « main à la main », « sans facture »…</li>
          <li><b>Migration vers ligne personnelle</b> : on propose de continuer sur un numéro perso, hors enregistrement.</li>
          <li><b>Dissimulation ou manipulation de dossier</b> : effacer, modifier, ne pas laisser de trace.</li>
          <li><b>Arrangement ou contrepartie implicite</b> : « on s&apos;arrange », « tu me rends service »…</li>
        </ul>
        <p>Ce sont des tournures repérées dans le texte : si la transcription est faible, vérifiez à l&apos;écoute que la phrase a bien été dite.</p>
        <p>Le pourcentage dans l&apos;info-bulle de l&apos;étiquette est la confiance de l&apos;IA.</p>
      </>
    ),
  },
  discarded: {
    title: "Détections écartées",
    body: (
      <>
        <p>Des mots-clés ont été entendus, mais le moteur les a jugés sans danger. Ils ne comptent pas dans le score :</p>
        <ul>
          <li><b>Contexte métier normal</b> : ex. « photo de la PTO », « facturation » dans une discussion technique.</li>
          <li><b>Probablement mal transcrit</b> : ex. « Facebook » à la place de « Freebox ».</li>
        </ul>
        <p>Ouvrez la liste pour vérifier si vous n&apos;êtes pas d&apos;accord.</p>
      </>
    ),
  },
  transcript: {
    title: "Transcription",
    body: (
      <ul>
        <li><b>Ligne surlignée</b> : le passage en cours de lecture. Il suit l&apos;audio seulement pendant la lecture ; si vous faites défiler à la main, il vous laisse lire 10 s.</li>
        <li><b>Mot surligné en rouge</b> : mot-clé détecté.</li>
        <li><b>Mot souligné en pointillés</b> : mot incertain (peut-être mal entendu). Survolez pour voir le %.</li>
        <li>Cliquez sur une ligne pour écouter à partir de ce moment.</li>
      </ul>
    ),
  },
  timeline: {
    title: "Marqueurs du lecteur",
    body: (
      <ul>
        <li><b>Losange doré</b> : mot-clé détecté.</li>
        <li><b>Losange violet</b> : signal IA (tournure suspecte).</li>
        <li><b>Losange vide (contour seul)</b> : détection incertaine.</li>
        <li>Plusieurs détections proches sont regroupées en un seul marqueur avec un chiffre.</li>
        <li>Cliquez sur un marqueur pour aller au passage.</li>
      </ul>
    ),
  },
  synthesis: {
    title: "Synthèse",
    body: (
      <>
        <p>Résumé en une phrase de ce qui a été trouvé et pourquoi le score est à ce niveau.</p>
        <p><b>« Second avis IA »</b> : si un LLM local est activé, il relit les appels signalés et donne son avis (fraude, légitime ou erreur de transcription).</p>
      </>
    ),
  },
  review: {
    title: "Qualification",
    body: (
      <>
        <p>Votre décision après écoute. Elle sert de jeu d&apos;entraînement pour améliorer le modèle.</p>
        <ul>
          <li><b>Confirmer la fraude</b> : c&apos;est bien une fraude.</li>
          <li><b>Faux positif</b> : le texte est juste, mais la conversation est normale.</li>
          <li><b>Erreur de transcription</b> : l&apos;alerte vient d&apos;un mot mal écrit par Whisper. Exclu de l&apos;entraînement.</li>
          <li><b>Retirer</b> : repasse l&apos;appel en « À qualifier ».</li>
        </ul>
      </>
    ),
  },
  reanalyze: {
    title: "Ré-analyser",
    body: <p>Re-télécharge l&apos;audio, refait la transcription et le scoring avec le moteur actuel. Utile après une erreur ou une mise à jour du moteur.</p>,
  },
  metrics: {
    title: "Compteurs du haut",
    body: (
      <>
        <p>Chaque compteur est aussi un filtre : cliquez dessus pour n&apos;afficher que ces appels.</p>
        <ul>
          <li><b>Appels analysés</b> : tous les appels traités.</li>
          <li><b>Alertes fraude</b> : verdict « Alerte » ou « Suspect IA ».</li>
          <li><b>À vérifier</b> : signal faible à écouter.</li>
          <li><b>Signalés par l&apos;IA</b> : formulation suspecte sans mot-clé.</li>
          <li><b>À qualifier</b> : appels signalés sur lesquels personne n&apos;a encore décidé.</li>
        </ul>
      </>
    ),
  },
  live: {
    title: "Suivi en direct",
    body: (
      <ul>
        <li><b>Analysés</b> : appels terminés / appels trouvés à traiter dans ce scan.</li>
        <li><b>Débit</b> : appels terminés par minute depuis le début du scan.</li>
        <li><b>Restant</b> : temps estimé avant la fin, au débit actuel.</li>
        <li><b>En cours maintenant</b> : appels en train d&apos;être transcrits ; le chiffre à droite = secondes depuis le début.</li>
        <li><b>Derniers résultats</b> : le badge est le verdict, le chiffre à droite est le score de risque.</li>
        <li><b>En pause</b> : le service IA ou le NAS ne répond plus. Le scan attend et réessaie tout seul, sans compter d&apos;erreurs ; il s&apos;arrête après 30 min de panne et les appels restants sont repris au scan suivant.</li>
      </ul>
    ),
  },
  folders: {
    title: "Dossiers analysés",
    body: (
      <ul>
        <li>Un dossier = une journée d&apos;enregistrements sur le NAS.</li>
        <li><b>Ré-analyser</b> : refait tous les appels du dossier.</li>
        <li><b>Vider</b> : efface les résultats (jamais les audios du NAS). Les appels déjà qualifiés peuvent être gardés.</li>
      </ul>
    ),
  },
} satisfies Record<string, HelpEntry>;

export type HelpKey = keyof typeof HELP;
