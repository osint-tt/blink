// Usage : node pc/configurer.js "dossier followers_and_following de l'export Instagram"
// Importe les contacts, puis crée la page contenant le code à scanner avec le téléphone.
const fs = require('node:fs');
const path = require('node:path');
const { randomBytes } = require('node:crypto');
const qrcode = require('qrcode-generator');
const { lireExport } = require('./lib/annuaire');

const FICHIER = path.join(__dirname, 'config.local.json');
const CONTACTS = path.join(__dirname, 'contacts.local.json');
const SECRETS = path.join(__dirname, '..', 'secrets');
const PAGE = 'https://osint-tt.github.io/blink/';

const config = fs.existsSync(FICHIER) ? JSON.parse(fs.readFileSync(FICHIER, 'utf8')) : {};
delete config.conversations;
for (const canal of ['canalCommandes', 'canalAlertes', 'canalDonnees']) config[canal] ||= randomBytes(20).toString('hex');
config.cle ||= randomBytes(32).toString('base64url');
fs.writeFileSync(FICHIER, JSON.stringify(config, null, 2));

const dossier = process.argv[2];
if (dossier) {
  const pseudos = lireExport(dossier);
  if (!pseudos.length) { console.error('Aucun contact trouvé dans ce dossier.'); process.exit(1); }
  fs.writeFileSync(CONTACTS, JSON.stringify(pseudos));
  console.log(`${pseudos.length} contacts importés.`);
} else if (!fs.existsSync(CONTACTS)) {
  console.error('Indique le dossier followers_and_following de ton export Instagram.');
  process.exit(1);
}

const code = Buffer.from(JSON.stringify({
  c: config.canalCommandes, a: config.canalAlertes, d: config.canalDonnees, k: config.cle,
})).toString('base64url');
const qr = qrcode(0, 'M');
qr.addData(`${PAGE}#code=${code}`);
qr.make();
fs.mkdirSync(SECRETS, { recursive: true });
const sortie = path.join(SECRETS, 'telephone.html');
fs.writeFileSync(sortie, `<!doctype html><html lang="fr"><meta charset="utf-8"><title>Blink : code du téléphone</title>
<body style="font:18px system-ui;max-width:640px;margin:40px auto;padding:0 20px;color:#000;background:#fff">
<h1>Relier le téléphone</h1><p>Scanne ce code avec l'appareil photo du téléphone. Ne le partage pas : il permet de commander Blink et de lire ta liste de contacts.</p>
${qr.createSvgTag({ cellSize: 6, margin: 24, scalable: false })}
<p>Ou copie ce texte dans l'app :</p><p style="font:14px monospace;overflow-wrap:anywhere">${code}</p></body></html>`);
console.log(`Code du téléphone : ${sortie}`);
