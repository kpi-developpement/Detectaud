r"""
Génère un jeu d'appels vocaux français réalistes (.mp3 / .wav) dans `data/nas-mirror/audio_mails/YYYY-MM-DD/`
reproduisant exactement l'arborescence `\\nas.kyntus.fr\Enregistrement\audio_mails\YYYY-MM-DD\`
pour tester de bout en bout la transcription locale Whisper + détection de fraude (Liste 1, Liste 2 et IA contextuelle).
"""

import os
from gtts import gTTS

BASE_DIR = os.path.join(
    os.path.dirname(os.path.dirname(os.path.abspath(__file__))),
    "data",
    "nas-mirror",
    "audio_mails",
)

SAMPLE_CALLS = [
    (
        "2025-06-30",
        "appel_tech_4091_arrangement_whatsapp.mp3",
        "Bonjour monsieur, écoute la ligne est enregistrée ici. Raccroche et écris-moi sur mon WhatsApp perso, "
        "on fait un petit arrangement en cash ou par virement et j'efface la trace sur le dossier.",
    ),
    (
        "2025-06-30",
        "appel_client_4098_intervention_standard.mp3",
        "Bonjour madame, je vous confirme le passage du technicien demain matin à neuf heures pour vérifier "
        "votre boîtier fibre optique et rétablir la connexion internet. Bonne journée à vous.",
    ),
    (
        "2025-07-03",
        "appel_dispatch_5120_falsification_dossier.mp3",
        "Écoute on a convenu d'un geste discret, tu vas antidater le bon d'intervention et supprimer l'ancien "
        "rapport, comme promis je vais te dédommager en liquide dès demain.",
    ),
    (
        "2025-07-03",
        "appel_code_5144_sans_mot_cle_exact.mp3",
        "Écoute, appelle-moi sur mon zéro six, pas sur cette ligne. On règle ça de la main à la main "
        "sans facture, quatre-vingts euros et je valide ton dossier tout de suite.",
    ),
    (
        "2025-07-04",
        "appel_support_5201_admin_facturation.mp3",
        "Bonjour monsieur, votre demande technique est résolue. Le service facturation vous transmettra "
        "votre facture mensuelle habituelle sur votre espace client.",
    ),
]


def main() -> None:
    for date_folder, filename, speech_text in SAMPLE_CALLS:
        folder_path = os.path.join(BASE_DIR, date_folder)
        os.makedirs(folder_path, exist_ok=True)
        out_path = os.path.join(folder_path, filename)
        if not os.path.exists(out_path):
            tts = gTTS(text=speech_text, lang="fr", slow=False)
            tts.save(out_path)
            print(f"[GENERATED] {date_folder}/{filename}")
        else:
            print(f"[EXISTS]    {date_folder}/{filename}")


if __name__ == "__main__":
    main()
