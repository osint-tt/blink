// Pilote du téléphone virtuel. Il ne sait que lire l'écran, défiler et ouvrir une conversation.
const { execFile, spawn } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const L = require('./libelles');
const { analyser, situer, estAvec } = require('./ecran');
const { PSEUDO } = require('./annuaire');

const pause = (ms) => new Promise((r) => setTimeout(r, ms));

class Telephone {
  constructor(config, journal = () => {}) {
    const sdk = config.sdkAndroid || process.env.ANDROID_HOME || path.join(process.env.LOCALAPPDATA || '', 'Android', 'Sdk');
    this.adbExe = path.join(sdk, 'platform-tools', 'adb.exe');
    this.emulateurExe = path.join(sdk, 'emulator', 'emulator.exe');
    this.config = config;
    this.serie = `emulator-${config.port}`;
    this.journal = journal;
    this.allumeParNous = false;
  }

  adb(args, delai = 25000) {
    return new Promise((ok, ko) => {
      execFile(this.adbExe, ['-s', this.serie, ...args], { timeout: delai, maxBuffer: 3e7, windowsHide: true, encoding: 'utf8' },
        (e, sortie) => (e ? ko(e) : ok(sortie)));
    });
  }
  shell(commande, delai) { return this.adb(['shell', commande], delai); }

  async pret() {
    try { return (await this.shell('getprop sys.boot_completed', 5000)).trim() === '1'; } catch { return false; }
  }

  async connecte() {
    try { return (await this.adb(['get-state'], 5000)).trim() === 'device'; } catch { return false; }
  }

  // Présent dans la liste d'adb, même bloqué (« offline », « authorizing »).
  present() {
    return new Promise((ok) => execFile(this.adbExe, ['devices'], { timeout: 5000, windowsHide: true, encoding: 'utf8' },
      (e, sortie) => ok(!e && sortie.includes(this.serie))));
  }

  lancer(aFroid) {
    const args = ['-avd', this.config.nomAvd, '-port', String(this.config.port), '-no-audio', '-no-boot-anim', '-no-metrics'];
    if (!this.config.fenetreVisible) args.push('-no-window');
    if (aFroid) args.push('-no-snapshot-load');
    // Journal du dernier démarrage, réécrit à chaque fois.
    const temporaire = path.join(this.config.dossierAvd, 'temporaire');
    fs.mkdirSync(temporaire, { recursive: true });
    const sortie = fs.openSync(path.join(__dirname, '..', 'emulateur.log'), 'w');
    spawn(this.emulateurExe, args, {
      detached: true, stdio: ['ignore', sortie, sortie], windowsHide: true,
      env: { ...process.env, ANDROID_AVD_HOME: this.config.dossierAvd, TEMP: temporaire, TMP: temporaire },
    }).on('error', () => {}).unref();
    fs.closeSync(sortie);
    this.allumeParNous = true;
  }

  async attendrePret(ms, continuer) {
    for (const fin = Date.now() + ms; Date.now() < fin && continuer();) {
      if (await this.pret()) return true;
      await pause(1000);
    }
    return false;
  }

  // Arrêt forcé, sans enregistrer l'état : sinon un état abîmé serait repris la fois suivante.
  async forcerArret() {
    const nom = /^[\w.-]+$/.test(this.config.nomAvd) ? this.config.nomAvd : 'Blink';
    const script = `Get-CimInstance Win32_Process | Where-Object { $_.Name -match '^(emulator|qemu-system)' -and $_.CommandLine -match '-avd "?${nom}"? ' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }`;
    await new Promise((ok) => execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], { timeout: 20000, windowsHide: true }, () => ok()));
    for (let n = 0; n < 15 && (await this.present()); n++) await pause(1000);
  }

  // Réveil rapide d'abord. S'il échoue, démarrage à froid, plus lent mais sûr.
  async allumer(continuer) {
    if (await this.pret()) return true;
    if (await this.present() && !(await this.attendrePret(10000, continuer))) await this.forcerArret();
    for (const aFroid of [false, true]) {
      if (!continuer()) return false;
      this.journal(aFroid ? 'réveil bloqué, démarrage à froid' : 'démarrage du téléphone virtuel');
      this.lancer(aFroid);
      if (await this.attendrePret(aFroid ? 200000 : 35000, continuer)) {
        await this.shell('settings put global window_animation_scale 0; settings put global transition_animation_scale 0; settings put global animator_duration_scale 0; settings put global hide_error_dialogs 1; svc power stayon true; input keyevent 224; wm dismiss-keyguard').catch(() => {});
        await this.renouvelerReseau();
        return true;
      }
      await this.forcerArret();
    }
    return false;
  }

  // Réveillé, le téléphone garde une vieille connexion : Instagram peut alors afficher une conversation vide
  // ou d'anciens messages. Couper puis rétablir le réseau règle le problème.
  async renouvelerReseau() {
    try {
      const r = await this.shell('cmd connectivity airplane-mode enable; sleep 1; cmd connectivity airplane-mode disable; for i in 1 2 3 4 5 6 7 8 9 10 11 12; do sleep 1; ip -o -4 addr show wlan0 | grep -q inet && nc -w 2 1.1.1.1 443 </dev/null && echo reseau-ok && break; done', 45000);
      this.journal(r.includes('reseau-ok') ? 'réseau renouvelé' : 'réseau absent');
    } catch {
      this.journal('réseau pas renouvelé');
      await this.shell('cmd connectivity airplane-mode disable').catch(() => {});
    }
  }

  // Ferme Instagram, puis le téléphone virtuel seulement si c'est nous qui l'avons allumé.
  async ranger({ eteindre = true } = {}) {
    if (this.allumeParNous && !(await this.attendrePret(20000, () => true))) {
      this.allumeParNous = false;
      await this.forcerArret();
      return;
    }
    try { await this.shell(`input keyevent 3; am force-stop ${L.paquet}`, 10000); } catch { /* déjà éteint */ }
    // L'état est enregistré à l'extinction : mieux vaut qu'il soit au repos.
    if (this.allumeParNous && eteindre) await this.attendreCalme(15000);
    if (!this.allumeParNous || !eteindre) return;
    this.allumeParNous = false;
    try { await this.adb(['emu', 'kill'], 15000); } catch { /* déjà éteint */ }
    // L'arrêt enregistre l'état du téléphone : on attend la fin pour ne pas le rallumer trop tôt.
    for (let i = 0; i < 30 && (await this.connecte()); i++) await pause(1000);
    await pause(2000);
  }

  async lire(essais = 4) {
    for (let i = 0; i < essais; i++) {
      const debut = Date.now();
      try {
        const xml = await this.shell('uiautomator dump /sdcard/blink.xml >/dev/null 2>&1 && cat /sdcard/blink.xml; rm -f /sdcard/blink.xml');
        if (xml.includes('<node')) return analyser(xml);
      } catch { /* écran en mouvement */ }
      this.journal(`lecture ratée en ${Math.round((Date.now() - debut) / 1000)} s`);
      await pause(700);
    }
    return null;
  }

  // Remonte dans la conversation. Geste vertical, au bord gauche, loin des bulles envoyées.
  remonter() { return this.shell('input swipe 60 450 60 850 400'); }

  // Balaie sur le côté et lit pendant que le doigt est posé : les statuts disparaissent quand on relâche.
  async lireStatuts(y) {
    try {
      await this.shell(`input motionevent DOWN 460 ${y}; for x in 420 380 340 300 260 220 180; do input motionevent MOVE $x ${y}; done`);
      return await this.lire(3);
    } catch { return null; } finally {
      await this.shell(`input motionevent UP 180 ${y}`).catch(() => {});
    }
  }

  // Renvoie { resultat, ecran } : 'ok', 'connexion', 'introuvable' ou 'illisible'.
  // Après un réveil, les services Google occupent parfois tout le processeur : on les laisse finir.
  async attendreCalme(ms, continuer = () => true) {
    const debut = Date.now();
    while (continuer() && Date.now() - debut < ms) {
      try {
        const [a, b] = (await this.shell('head -1 /proc/stat; sleep 1; head -1 /proc/stat', 10000)).trim().split('\n')
          .map((l) => l.trim().split(/\s+/).slice(1, 9).map(Number));
        const total = b.reduce((n, v, k) => n + v - a[k], 0);
        const repos = b[3] - a[3] + b[4] - a[4];
        if (total > 0 && repos / total > 0.5) break;
      } catch { /* trop occupé pour répondre */ }
      await pause(1000);
    }
    const duree = Math.round((Date.now() - debut) / 1000);
    if (duree > 5) this.journal(`attente du calme : ${duree} s`);
  }

  // « introuvable » seulement si l'écran a été lu et ne montre pas la conversation ; sinon « illisible ».
  async ouvrirConversation(pseudo, continuer) {
    if (!PSEUDO.test(pseudo)) return { resultat: 'introuvable' };
    const fin = Date.now() + 150000;
    let lus = 0;
    for (let essai = 0; essai < 3 && continuer() && Date.now() < fin; essai++) {
      if (essai) this.journal('conversation pas affichée, nouvel essai');
      await this.shell(`am force-stop ${L.paquet}; am start -W -a android.intent.action.VIEW -d '${L.lienConversation(pseudo)}' -p ${L.paquet}`, 40000).catch(() => {});
      for (let i = 0; i < 6 && continuer() && Date.now() < fin; i++) {
        const ecran = await this.lire();
        if (ecran) lus++;
        const lieu = ecran ? situer(ecran) : 'autre';
        if (lieu === 'connexion') return { resultat: 'connexion' };
        if (lieu === 'conversation' && estAvec(ecran, pseudo)) return { resultat: 'ok', ecran };
        await pause(1000);
      }
      if (lus >= 8) break;
      await this.attendreCalme(20000, continuer);
    }
    return { resultat: lus >= 4 ? 'introuvable' : 'illisible' };
  }
}

module.exports = { Telephone };
