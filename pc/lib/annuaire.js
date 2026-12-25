// Liste des contacts, gardée sur le PC. Dehors, une personne n'est désignée que par un identifiant illisible.
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');

const PSEUDO = /^[a-z0-9._]{1,30}$/;
const TAILLE_MORCEAU = 3000; // ntfy limite un message à 4096 octets

const deriver = (cle, texte) => crypto.createHmac('sha256', Buffer.from(cle, 'base64url')).update(texte).digest();
const identifiant = (cle, pseudo) => deriver(cle, `id:${pseudo}`).toString('hex').slice(0, 16);

// Export officiel d'Instagram au format JSON : seuls les abonnés et les abonnements sont lus.
function lireExport(dossier) {
  const lire = (nom) => JSON.parse(fs.readFileSync(path.join(dossier, nom), 'utf8'));
  const fichiers = fs.readdirSync(dossier);
  const entrees = [
    ...fichiers.filter((n) => /^followers_\d+\.json$/.test(n)).flatMap(lire),
    ...(fichiers.includes('following.json') ? lire('following.json').relationships_following : []),
  ];
  const pseudos = entrees.map((e) => (e.string_list_data?.[0]?.value || e.title || '').trim().toLowerCase());
  return [...new Set(pseudos.filter((p) => PSEUDO.test(p)))].sort();
}

// Liste compressée puis chiffrée (AES-256-GCM) : ntfy ne voit que du contenu illisible.
function chiffrer(cle, pseudos) {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', deriver(cle, 'liste'), iv);
  const donnees = Buffer.concat([iv, c.update(zlib.gzipSync(pseudos.join('\n'))), c.final(), c.getAuthTag()]).toString('base64');
  const lot = crypto.randomBytes(6).toString('hex');
  const n = Math.ceil(donnees.length / TAILLE_MORCEAU);
  return Array.from({ length: n }, (_, i) =>
    JSON.stringify({ lot, i, n, d: donnees.slice(i * TAILLE_MORCEAU, (i + 1) * TAILLE_MORCEAU) }));
}

module.exports = { PSEUDO, identifiant, lireExport, chiffrer, deriver };
