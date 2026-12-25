const fs = require('node:fs');
const net = require('node:net');
const path = require('node:path');
const { lireCommande, DejaVus } = require('./lib/commandes');
const { publier, ecouter } = require('./lib/ntfy');
const { Telephone } = require('./lib/telephone');
const { identifiant, chiffrer } = require('./lib/annuaire');
const { Veille } = require('./lib/veille');

const FICHIER_CONFIG = path.join(__dirname, 'config.local.json');
const FICHIER_ETAT = path.join(__dirname, 'etat.local.json');
const FICHIER_JOURNAL = path.join(__dirname, 'blink.log');

const journal = (t) => {
  const ligne = `${new Date().toISOString()} ${t}\n`;
  process.stdout.write(ligne);
  try {
    if (fs.existsSync(FICHIER_JOURNAL) && fs.statSync(FICHIER_JOURNAL).size > 200000) fs.truncateSync(FICHIER_JOURNAL);
    fs.appendFileSync(FICHIER_JOURNAL, ligne);
  } catch { /* le journal n'est pas indispensable */ }
};

function lireConfig() {
  const modele = JSON.parse(fs.readFileSync(path.join(__dirname, 'config.exemple.json'), 'utf8'));
  const c = { ...modele, ...JSON.parse(fs.readFileSync(FICHIER_CONFIG, 'utf8')) };
  if (![c.canalCommandes, c.canalAlertes, c.canalDonnees].every((x) => /^[\w-]{32,64}$/.test(x)) || !/^[\w-]{43}$/.test(c.cle)) {
    throw new Error('Configuration incomplète : lance configurer.js');
  }
  return c;
}

function demarrer() {
  const config = lireConfig();
  const pseudos = JSON.parse(fs.readFileSync(path.join(__dirname, 'contacts.local.json'), 'utf8'));
  const annuaire = new Map(pseudos.map((p) => [identifiant(config.cle, p), p]));
  const vus = new DejaVus((() => { try { return JSON.parse(fs.readFileSync(FICHIER_ETAT, 'utf8')).vus; } catch { return []; } })());
  const envoyer = (message, priorite) => publier(config.canalAlertes, message, priorite);
  const veille = new Veille({ telephone: new Telephone(config, journal), publier: envoyer, config, journal });
  let file = Promise.resolve();
  journal('Blink démarré');
  ecouter(config.canalCommandes, (m) => {
    if (!vus.nouveau(m.id)) return;
    fs.writeFileSync(FICHIER_ETAT, JSON.stringify({ vus: vus.ids }));
    const commande = lireCommande(m, annuaire);
    if (!commande) return journal('message ignoré');
    journal(`commande ${commande.type}`);
    const traiter = commande.type === 'liste'
      ? async () => { for (const morceau of chiffrer(config.cle, pseudos)) await publier(config.canalDonnees, morceau, 1); }
      : () => veille.recevoir(commande);
    file = file.then(traiter).catch((e) => journal(`erreur ${e.name}`));
  }, { journal });
}

// Un seul exemplaire à la fois.
const verrou = net.createServer();
verrou.on('error', () => { console.log('Blink tourne déjà.'); process.exit(0); });
verrou.listen('\\\\.\\pipe\\blink-pc', () => {
  try { demarrer(); } catch (e) { journal(e.message); process.exit(1); }
});
