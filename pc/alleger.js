// À lancer une fois, téléphone virtuel allumé : désactive les applis préinstallées inutiles à Blink,
// qui occupent le processeur à chaque réveil. Réversible avec « pm enable <paquet> ».
const path = require('node:path');
const { Telephone } = require('./lib/telephone');
const config = { ...require('./config.exemple.json'), ...require(path.join(__dirname, 'config.local.json')) };
const G = 'com.google.android.';
const PAQUETS = ['com.android.chrome', ...['apps.messaging', 'apps.wellbeing', 'googlequicksearchbox', 'youtube', 'apps.youtube.music',
  'apps.photos', 'apps.maps', 'gm', 'calendar', 'apps.docs', 'apps.tachyon', 'contacts', 'dialer', 'deskclock', 'videos',
  'projection.gearhead', 'apps.restore', 'feedback', 'printservice.recommendation', 'as', 'tts', 'apps.nbu.files',
  'apps.safetyhub', 'healthconnect.controller', 'adservices.api', 'apps.subscriptions.red', 'keep', 'marvin.talkback'].map((p) => G + p)];

(async () => {
  const t = new Telephone(config);
  if (!(await t.pret())) { console.error('Allume d\'abord le téléphone virtuel.'); process.exit(1); }
  const actifs = new Set((await t.shell('pm list packages -e')).split(/\s+/).map((l) => l.replace('package:', '')));
  const cibles = PAQUETS.filter((p) => actifs.has(p));
  if (cibles.length) await t.shell(cibles.map((p) => `pm disable-user --user 0 ${p}`).join('; '), 60000);
  console.log(`${cibles.length} applis désactivées.`);
})();
