# Blink

Une alerte sur le téléphone quand une photo éphémère **que j'ai envoyée** sur Instagram est ouverte.

```
App Blink (téléphone) --> ntfy, canal COMMANDES --> PC : allume un téléphone Android virtuel
                                                       ouvre la conversation, lit le statut
App ntfy (téléphone)  <-- ntfy, canal ALERTES   <-- PC : « photo ouverte », puis arrêt
```

Pourquoi un téléphone virtuel : le site instagram.com n'affiche pas le statut « Ouverte ». L'app mobile, si.

## Limites voulues

Une seule photo à la fois, une alerte, puis arrêt. Lecture seule : Blink n'envoie aucun message et n'ouvre aucune photo. Pas d'API privée, pas de mot de passe, pas d'historique. Seuls des codes courts (`c1`, `c2`) passent par ntfy.

## Installation

Il faut Windows, [Node.js 20+](https://nodejs.org), Android Studio (émulateur et image Android 35 avec Play Store) et environ 10 Go libres.

1. **Téléphone virtuel.** Dans Android Studio, crée un appareil nommé `Blink`, 720 × 1280, densité 320, 2 Go de mémoire. Indique son dossier dans `dossierAvd` (voir `pc/config.exemple.json`).
2. **Instagram.** Dans ce téléphone virtuel, installe Instagram depuis le Play Store et connecte-toi toi-même.
3. **Configuration.** Dans le dossier du projet :
   ```powershell
   npm install
   node pc/configurer.js c1="Nom affiché dans la liste des messages"
   ```
   Le nom doit être exactement celui de la liste. Pour ajouter une conversation : `c2="Autre nom"`. Pour en retirer une : `c2=""`. Relance ensuite Blink et rescanne le code.
4. **Démarrage automatique** (sans droits administrateur) :
   ```powershell
   powershell -ExecutionPolicy Bypass -File pc\installer.ps1
   ```
5. **App du téléphone.** Installe [ntfy](https://play.google.com/store/apps/details?id=io.heckel.ntfy) et [l'APK Blink](https://github.com/osint-tt/blink/releases/latest/download/blink.apk). Ouvre `secrets/telephone.html` sur le PC, scanne le code, touche « Ouvrir dans Blink », puis « Enregistrer ». Touche enfin « Activer les alertes ».

L'APK affiche la page du dossier `docs/`, hébergée sur GitHub Pages : une modification envoyée sur GitHub apparaît dans l'app en quelques minutes, sans nouvel APK.

## Réglages

**Xiaomi**, pour l'app ntfy : Paramètres > Applications > ntfy, active « Démarrage automatique » et choisis « Aucune restriction » pour la batterie. Dans l'app de la montre, autorise les notifications de ntfy.

**Windows** : Paramètres > Système > Alimentation. L'écran peut s'éteindre, mais mets la veille sur « Jamais » quand le PC est branché.

## Désinstaller

```powershell
powershell -ExecutionPolicy Bypass -File pc\desinstaller.ps1 -Tout
```

Désinstalle ensuite les apps du téléphone et déconnecte l'appareil virtuel dans les réglages Instagram.

## Si Instagram change

Les identifiants et libellés lus à l'écran sont tous dans `pc/lib/libelles.js`. Tests : `npm test`.

## Limites connues

- Le PC doit être allumé, session ouverte. Le premier démarrage du téléphone virtuel prend environ une minute.
- Les messages de la conversation peuvent être marqués comme lus pendant la surveillance.
- Le téléphone virtuel utilise environ 3 Go de mémoire.
- Une mise à jour d'Instagram peut casser la lecture.
- Automatiser l'app peut enfreindre les règles d'Instagram : le risque de restriction du compte est réel.
