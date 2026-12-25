// Pilote du téléphone virtuel. Il ne sait que lire l'écran, défiler et ouvrir une conversation.
const { execFile, spawn } = require('node:child_process');
const path = require('node:path');
const L = require('./libelles');
const { analyser, situer, lignesNommees, titreOuvert, normaliser } = require('./ecran');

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

  async allumer(continuer) {
    if (await this.pret()) return true;
    this.journal('démarrage du téléphone virtuel');
    const args = ['-avd', this.config.nomAvd, '-port', String(this.config.port), '-no-audio', '-no-boot-anim', '-no-metrics'];
    if (!this.config.fenetreVisible) args.push('-no-window');
    spawn(this.emulateurExe, args, {
      detached: true, stdio: 'ignore', windowsHide: true,
      env: { ...process.env, ANDROID_AVD_HOME: this.config.dossierAvd },
    }).on('error', () => {}).unref();
    this.allumeParNous = true;
    for (const fin = Date.now() + 240000; Date.now() < fin && continuer();) {
      if (await this.pret()) {
        await this.shell('settings put global window_animation_scale 0; settings put global transition_animation_scale 0; settings put global animator_duration_scale 0; settings put global hide_error_dialogs 1; svc power stayon true; input keyevent 224; wm dismiss-keyguard').catch(() => {});
        return true;
      }
      await pause(2000);
    }
    return false;
  }

  // Ferme Instagram, puis le téléphone virtuel seulement si c'est nous qui l'avons allumé.
  async ranger({ eteindre = true } = {}) {
    try { await this.shell(`input keyevent 3; am force-stop ${L.paquet}`, 10000); } catch { /* déjà éteint */ }
    if (!this.allumeParNous || !eteindre) return;
    this.allumeParNous = false;
    try { await this.adb(['emu', 'kill'], 15000); } catch { /* déjà éteint */ }
    // L'arrêt enregistre l'état du téléphone : on attend la fin pour ne pas le rallumer trop tôt.
    for (let i = 0; i < 30 && (await this.connecte()); i++) await pause(1000);
    await pause(2000);
  }

  async lire(essais = 4) {
    for (let i = 0; i < essais; i++) {
      try {
        const xml = await this.shell('uiautomator dump /sdcard/blink.xml >/dev/null 2>&1 && cat /sdcard/blink.xml; rm -f /sdcard/blink.xml');
        if (xml.includes('<node')) return analyser(xml);
      } catch { /* écran en mouvement */ }
      await pause(700);
    }
    return null;
  }

  toucher(n) { return this.shell(`input tap ${(n.zone[0] + n.zone[2]) >> 1} ${(n.zone[1] + n.zone[3]) >> 1}`); }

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

  // Renvoie 'ok', 'connexion' ou 'introuvable'. N'ouvre rien s'il y a deux conversations du même nom.
  async ouvrirConversation(titre, continuer) {
    await this.shell(`am force-stop ${L.paquet}; am start -W -a android.intent.action.VIEW -d '${L.lienMessagerie}' -p ${L.paquet}`, 40000).catch(() => {});
    let defilements = 0;
    for (let i = 0; i < 14 && continuer(); i++) {
      const ecran = await this.lire();
      const lieu = ecran ? situer(ecran) : 'autre';
      if (lieu === 'connexion') return 'connexion';
      if (lieu === 'conversation') return normaliser(titreOuvert(ecran)) === normaliser(titre) ? 'ok' : 'introuvable';
      if (lieu === 'boite') {
        const lignes = lignesNommees(ecran, titre);
        if (lignes.length > 1) return 'introuvable';
        if (lignes.length === 1) await this.toucher(lignes[0]);
        else if (defilements++ < 4) await this.shell('input swipe 60 1050 60 450 300');
        else return 'introuvable';
      }
      await pause(1500);
    }
    return 'introuvable';
  }
}

module.exports = { Telephone };
