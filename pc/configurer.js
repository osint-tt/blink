// Usage : node pc/configurer.js c1="Nom affiché" c2="Autre nom"
// Crée ou met à jour config.local.json, puis la page contenant le code à scanner avec le téléphone.
const fs = require('node:fs');
const path = require('node:path');
const { randomBytes } = require('node:crypto');
const qrcode = require('qrcode-generator');

const FICHIER = path.join(__dirname, 'config.local.json');
const SECRETS = path.join(__dirname, '..', 'secrets');
const PAGE = 'https://osint-tt.github.io/blink/';

const config = fs.existsSync(FICHIER) ? JSON.parse(fs.readFileSync(FICHIER, 'utf8')) : {};
config.canalCommandes ||= randomBytes(24).toString('hex');
config.canalAlertes ||= randomBytes(24).toString('hex');
config.conversations ||= {};
for (const arg of process.argv.slice(2)) {
  const m = arg.match(/^(c\d{1,2})=(.*)$/s);
  if (!m) { console.error(`Argument refusé : ${arg}. Exemple : c1="Nom affiché"`); process.exit(1); }
  if (m[2].trim()) config.conversations[m[1]] = m[2].trim();
  else delete config.conversations[m[1]];
}
const codes = Object.keys(config.conversations).sort((a, b) => a.slice(1) - b.slice(1));
if (!codes.length) { console.error('Ajoute au moins une conversation : node pc/configurer.js c1="Nom affiché"'); process.exit(1); }
fs.writeFileSync(FICHIER, JSON.stringify(config, null, 2));

// Seuls les canaux et les codes courts partent sur le téléphone, jamais les noms.
const code = Buffer.from(JSON.stringify({ c: config.canalCommandes, a: config.canalAlertes, l: codes })).toString('base64url');
const qr = qrcode(0, 'M');
qr.addData(`${PAGE}#code=${code}`);
qr.make();
fs.mkdirSync(SECRETS, { recursive: true });
const sortie = path.join(SECRETS, 'telephone.html');
fs.writeFileSync(sortie, `<!doctype html><html lang="fr"><meta charset="utf-8"><title>Blink : code du téléphone</title>
<body style="font:18px system-ui;max-width:560px;margin:40px auto;padding:0 20px;color:#000;background:#fff">
<h1>Relier le téléphone</h1><p>Scanne ce code avec l'appareil photo du téléphone. Ne le partage pas : il permet de commander Blink.</p>
${qr.createSvgTag({ cellSize: 6, margin: 24, scalable: false })}
<p>Ou copie ce texte dans l'app :</p><p style="font:14px monospace;overflow-wrap:anywhere">${code}</p></body></html>`);
console.log(`Conversations : ${codes.join(', ')}\nCode du téléphone : ${sortie}`);
