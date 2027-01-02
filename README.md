# Blink

Une alerte sur le téléphone quand une photo éphémère **que j'ai envoyée** sur Instagram est ouverte.

```
App Blink (téléphone) --> ntfy, canal COMMANDES --> PC : allume un téléphone Android virtuel
                                                       ouvre la conversation, lit le statut
App Blink (téléphone) <-- ntfy, canal ALERTES   <-- PC : « Vu · 15h32 », puis arrêt
```

Pourquoi un téléphone virtuel : le site instagram.com n'affiche pas le statut « Ouverte ». L'app mobile, si.

## Limites voulues

Une seule photo à la fois, une alerte, puis arrêt. Lecture seule : Blink n'envoie aucun message et n'ouvre aucune photo. Pas d'API privée, pas de mot de passe, pas d'historique des ouvertures : le téléphone garde seulement les 20 dernières durées de préparation, sans nom ni date. Aucun pseudo en clair ne passe par ntfy : une personne y est désignée par un identifiant illisible, et la liste de contacts envoyée au téléphone est chiffrée (AES-256).

## Installation

Il faut Windows, [Node.js 20+](https://nodejs.org), Android Studio (émulateur et image Android 35 avec Play Store) et environ 10 Go libres.

1. **Téléphone virtuel.** Dans Android Studio, crée un appareil nommé `Blink`, 720 × 1280, densité 320, 2 Go de mémoire. Indique son dossier dans `dossierAvd` (voir `pc/config.exemple.json`).
2. **Instagram.** Dans ce téléphone virtuel, installe Instagram depuis le Play Store et connecte-toi toi-même. Après l'étape 3, lance une fois `node pc/alleger.js`, téléphone virtuel allumé : il désactive les applis préinstallées qui le ralentissent.
3. **Contacts.** Sur Instagram, demande l'export de tes informations au format **JSON**, partie « Abonnés et abonnements ». Puis, dans le dossier du projet :
   ```powershell
   npm install
   node pc/configurer.js "C:\chemin\vers\followers_and_following"
   ```
   Pour mettre la liste à jour plus tard : relance cette commande avec un nouvel export, redémarre Blink, puis touche « Mettre à jour les contacts » dans l'app.
4. **Démarrage automatique** (sans droits administrateur) :
   ```powershell
   powershell -ExecutionPolicy Bypass -File pc\installer.ps1
   ```
5. **App du téléphone.** Installe [l'APK Blink](https://github.com/osint-tt/blink/releases/latest/download/blink.apk). Ouvre `secrets/telephone.html` sur le PC, scanne le code, touche « Ouvrir dans Blink », puis « Enregistrer ». Touche enfin « Autoriser les notifications », puis « Autoriser en arrière-plan ». L'app ntfy n'est pas nécessaire : Blink reçoit lui-même les alertes, le site ntfy.sh ne sert que de relais.

L'APK affiche la page du dossier `docs/`, hébergée sur GitHub Pages : une modification envoyée sur GitHub apparaît dans l'app en quelques minutes, sans nouvel APK.

## Utilisation

Envoie la photo, ouvre Blink, cherche la personne ou choisis un favori, puis touche « Surveiller ». Les notifications affichent le pseudo surveillé. Il est ajouté par le téléphone : ntfy ne transporte que « Vu · 15h32 ».

Pendant la surveillance, une notification discrète reste affichée : c'est elle qui permet à Android de garder Blink à l'écoute, même app fermée ou écran éteint. Elle disparaît avec l'alerte. Après une coupure de réseau, Blink récupère l'alerte manquée.

## Réglages

**Xiaomi** : dans Blink, touche « Démarrage automatique (Xiaomi) » et active Blink. Dans Paramètres > Applications > Blink, choisis « Aucune restriction » pour la batterie et autorise les notifications flottantes et sur l'écran de verrouillage. Dans l'app de la montre, autorise les notifications de Blink.

Un arrêt forcé (Paramètres > Applications > Forcer l'arrêt) coupe l'écoute : l'alerte n'arrive alors qu'à la réouverture de Blink.

**Windows** : Paramètres > Système > Alimentation. L'écran peut s'éteindre, mais mets la veille sur « Jamais » quand le PC est branché.

## Désinstaller

```powershell
powershell -ExecutionPolicy Bypass -File pc\desinstaller.ps1 -Tout
```

Désinstalle ensuite les apps du téléphone et déconnecte l'appareil virtuel dans les réglages Instagram.

## Si Instagram change

Les identifiants et libellés lus à l'écran sont tous dans `pc/lib/libelles.js`. Tests : `npm test`.

Pour redémarrer Blink : lance `pc\desinstaller.ps1`, puis `pc\installer.ps1`.

## Limites connues

- Le PC doit être allumé, session ouverte. Le tout premier démarrage du téléphone virtuel prend environ une minute, les suivants quelques secondes.
- Les messages de la conversation peuvent être marqués comme lus pendant la surveillance.
- Le téléphone virtuel utilise environ 3 Go de mémoire.
- Une mise à jour d'Instagram peut casser la lecture.
- Automatiser l'app peut enfreindre les règles d'Instagram : le risque de restriction du compte est réel.
