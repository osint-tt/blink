'use strict';
const NTFY = 'https://ntfy.sh';
const SANS_REPONSE_MS = 120000;
const MAX_RESULTATS = 8;
const DERNIERE_VERSION = 8; // numéro du dernier APK publié (2.4)
const $ = (id) => document.getElementById(id);
const natif = window.BlinkNatif;
// Depuis l'APK 2.0, l'app écoute elle-même les alertes. Avant, c'est l'app ntfy.
const alertesIntegrees = typeof natif?.surveiller === 'function';

// Tout reste sur ce téléphone : code, contacts, favoris et dernière personne choisie.
const memoire = {
  lire(cle, defaut) { try { return JSON.parse(localStorage.getItem(`blink-${cle}`)) ?? defaut; } catch { return defaut; } },
  ecrire(cle, v) { localStorage.setItem(`blink-${cle}`, JSON.stringify(v)); },
};

function decoderCode(code) {
  try {
    const { c, a, d, k } = JSON.parse(atob(code.trim().replace(/-/g, '+').replace(/_/g, '/')));
    const canaux = [c, a, d];
    if (!canaux.every((x) => /^[\w-]{32,64}$/.test(x)) || new Set(canaux).size !== 3 || !/^[\w-]{43}$/.test(k)) return null;
    return { c, a, d, k };
  } catch { return null; }
}

let config = memoire.lire('config', null);
if (config && !config.k) config = null; // code d'une ancienne version
let contacts = memoire.lire('contacts', []);
let favoris = memoire.lire('favoris', []);
let choisi = null;
let flux = null;
let attente = null;

/* État : une couleur par situation, toujours doublée par le texte */
const VOYANTS = [
  [/…$/, 'attente'],
  [/^Préparation/, 'preparation'],
  [/^Surveillance (activée|en cours)/, 'active'],
  [/^(Vu|Déjà vu)/, 'vu'],
];
/* Chronomètre des étapes. Gardé sur le téléphone pour survivre à la fermeture de l'app, effacé à la fin. */
const duree = (ms) => enDuree(ms / 1000);
let tictac = null;
function compter(debut) {
  const s = Math.max(0, Math.floor((Date.now() - debut) / 1000));
  $('chrono').textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}
function chronometrer(texte) {
  clearInterval(tictac);
  $('chrono').className = '';
  $('chrono').textContent = '';
  const c = memoire.lire('chrono', {});
  const maintenant = Date.now();
  let debut = null;
  let bilan = false;
  if (/^Demande envoyée/.test(texte)) {
    debut = maintenant;
    memoire.ecrire('chrono', { demande: debut });
  } else if (/…$/.test(texte)) debut = maintenant;
  else if (/^Préparation/.test(texte)) {
    if (c.demande && !c.preparation) memoire.ecrire('chrono', { ...c, preparation: maintenant });
    debut = c.preparation || (c.demande ? maintenant : null);
  } else if (/^(Le PC ne répond pas|Commande non envoyée)/.test(texte)) return; // l'étape continue peut-être
  else if (/^Aucune surveillance/.test(texte) && !c.preparation) return; // réponse partie avant la demande
  else if (/^Surveillance activée/.test(texte) && c.preparation) {
    c.fin ||= maintenant;
    memoire.ecrire('chrono', c);
    bilan = true;
  } else {
    // Fin manquée pendant que l'app était fermée : mieux vaut ne rien afficher qu'une durée fausse.
    const enCours = /^Surveillance en cours/.test(texte);
    bilan = enCours ? Boolean(c.fin) : Boolean(c.preparation && !c.fin && !/^(Aucune surveillance|Surveillance désactivée)/.test(texte));
    c.fin ||= maintenant;
    if (!enCours || !bilan) memoire.ecrire('chrono', {});
  }
  if (debut) {
    compter(debut);
    tictac = setInterval(compter, 1000, debut);
  } else if (bilan) {
    $('chrono').className = 'bilan';
    $('chrono').textContent = `Demande ${duree(c.preparation - c.demande)} · Préparation ${duree(c.fin - c.preparation)}`;
  }
}

function afficher(texte, quand = new Date()) {
  chronometrer(texte);
  $('etat').className = VOYANTS.find(([motif]) => motif.test(texte))?.[1] || 'arret';
  $('titre').textContent = texte.replace(/…$/, ''); // les points animés viennent du style
  const cible = memoire.lire('cible', '');
  const heure = quand ? quand.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }) : '';
  const concerne = cible && !/^(Aucune surveillance|Contact du PC|Surveillance désactivée)/.test(texte);
  $('detail').textContent = [concerne ? cible : '', /^Vu · /.test(texte) ? '' : heure].filter(Boolean).join(' · ');
}

/* Envoi : ntfy refuse les envois venant d'une page web, c'est donc l'app Android qui envoie. */
const envois = new Map();
let numeroEnvoi = 0;
window.blinkReponse = (numero, ok) => { envois.get(numero)?.(ok); envois.delete(numero); };
const poster = (commande) => new Promise((fini) => {
  envois.set(++numeroEnvoi, fini);
  if (alertesIntegrees && commande.startsWith('on:')) {
    natif.nommer?.(memoire.lire('cible', '')); // depuis l'APK 2.1 ; reste sur le téléphone
    natif.surveiller(config.a, config.c, commande, numeroEnvoi);
  } else natif.envoyer(config.c, commande, numeroEnvoi);
});

let demande = 0;
async function envoyer(commande, texte) {
  const moi = ++demande;
  clearTimeout(attente);
  afficher(texte, null);
  const ok = await poster(commande);
  if (moi !== demande) return;
  if (!ok) { demande++; afficher('Commande non envoyée. Vérifie ta connexion.'); return; }
  // On ne se fie qu'à la réponse du PC, jamais au simple envoi.
  attente = setTimeout(() => afficher('Le PC ne répond pas'), SANS_REPONSE_MS);
}

/* Temps de préparation. Le relais garde l'heure des messages 12 h : on retrouve aussi ce qui s'est passé app fermée. */
let barre = -1;
function tracer() {
  const { valeurs = [] } = memoire.lire('durees', {});
  $('graphique').toggleAttribute('hidden', !valeurs.length);
  $('sansDuree').hidden = Boolean(valeurs.length);
  $('legende').hidden = !valeurs.length;
  if (!valeurs.length) return;
  $('moyenne').textContent = `moyenne ${enDuree(dessinerGraphique($('graphique'), valeurs, barre))}`;
  $('valeur').textContent = barre < 0 ? `dernière ${enDuree(valeurs.at(-1))}` : enDuree(valeurs[barre]);
}

async function mesurer() {
  try {
    const r = await fetch(`${NTFY}/${config.a},${config.c}/json?poll=1&since=${memoire.lire('durees', {}).jusqua || '12h'}`);
    if (!r.ok) return;
    const messages = (await r.text()).split('\n').filter(Boolean).map((l) => JSON.parse(l)).filter((m) => m.event === 'message')
      // Dans la même seconde, la commande précède la réponse.
      .sort((x, y) => x.time - y.time || (y.topic === config.c) - (x.topic === config.c));
    const connu = memoire.lire('durees', {});
    const { durees, jusqua } = extraireDurees(messages.filter((m) => m.topic === config.a || /^on:/.test(m.message)), connu.jusqua);
    if (!durees.length) return;
    barre = -1;
    memoire.ecrire('durees', { jusqua, valeurs: [...(connu.valeurs || []), ...durees].slice(-MAX_DUREES) });
    tracer();
  } catch { /* hors ligne : ce sera pour la prochaine fois */ }
}

/* Réception */
let lots = new Map();
async function recevoirMorceau(texte) {
  let m;
  try { m = JSON.parse(texte); } catch { return; }
  if (!m || typeof m.d !== 'string' || !(m.n >= 1 && m.n <= 50)) return;
  const lot = lots.get(m.lot) || new Map();
  lots.set(m.lot, lot.set(m.i, m));
  if (lot.size < m.n) return;
  lots = new Map();
  try {
    contacts = await dechiffrer(config.k, [...lot.values()]);
    memoire.ecrire('contacts', contacts);
    dessiner();
  } catch { $('vide').textContent = 'Liste illisible. Rescanne le code du PC.'; }
}

function ecouter() {
  flux?.close();
  flux = new EventSource(`${NTFY}/${config.a},${config.d}/sse`);
  flux.onmessage = (evt) => {
    let m;
    try { m = JSON.parse(evt.data); } catch { return; }
    if (m.event !== 'message' || typeof m.message !== 'string') return;
    if (m.topic === config.d) { recevoirMorceau(m.message); return; }
    demande++;
    clearTimeout(attente);
    afficher(m.message, new Date(m.time * 1000));
    if (/^(Surveillance activée|Déjà vu)/.test(m.message)) setTimeout(mesurer, 1500);
  };
}

async function demanderListe() {
  $('vide').textContent = 'Demande de la liste au PC…';
  if (!(await poster('liste'))) $('vide').textContent = 'Demande non envoyée. Vérifie ta connexion.';
}

/* Recherche et favoris */
const simplifier = (t) => t.toLowerCase().replace(/[^a-z0-9]/g, '');

function chercher(texte) {
  const brut = texte.trim().toLowerCase().replace(/^@/, '');
  const q = simplifier(brut);
  if (!q) return [];
  const rang = (p) => (p === brut ? 0 : simplifier(p).startsWith(q) ? 1 : 2);
  return contacts.filter((p) => simplifier(p).includes(q)).sort((a, b) => rang(a) - rang(b) || a.length - b.length);
}

function choisir(pseudo) {
  choisi = pseudo;
  $('choix').hidden = !pseudo;
  if (!pseudo) return;
  $('lancer').textContent = `Surveiller ${pseudo}`;
  $('recherche').blur();
  scrollTo(0, 0);
}

function basculerFavori(pseudo) {
  favoris = favoris.includes(pseudo) ? favoris.filter((p) => p !== pseudo) : [...favoris, pseudo];
  memoire.ecrire('favoris', favoris);
  dessiner();
}

function ligne(pseudo) {
  const li = document.createElement('li');
  const nom = document.createElement('button');
  nom.type = 'button';
  nom.className = 'nom';
  nom.textContent = pseudo;
  nom.addEventListener('click', () => choisir(pseudo));
  const etoile = document.createElement('button');
  const favori = favoris.includes(pseudo);
  etoile.type = 'button';
  etoile.className = 'etoile';
  etoile.textContent = favori ? '★' : '☆';
  etoile.setAttribute('aria-label', favori ? `Retirer ${pseudo} des favoris` : `Ajouter ${pseudo} aux favoris`);
  etoile.addEventListener('click', () => basculerFavori(pseudo));
  li.append(nom, etoile);
  return li;
}

function dessiner() {
  const texte = $('recherche').value;
  const recherche = Boolean(texte.trim());
  const trouves = recherche ? chercher(texte) : favoris;
  $('titreListe').textContent = recherche ? 'Résultats' : 'Favoris';
  $('liste').replaceChildren(...(recherche ? trouves.slice(0, MAX_RESULTATS) : trouves).map(ligne));
  $('vide').textContent = !contacts.length ? 'Liste de contacts pas encore reçue du PC.'
    : recherche && !trouves.length ? 'Aucun contact ne correspond.'
    : recherche && trouves.length > MAX_RESULTATS ? `${trouves.length - MAX_RESULTATS} autres résultats : précise ta recherche.`
    : !recherche && !favoris.length ? 'Cherche quelqu’un, puis touche ☆ pour le garder ici.' : '';
}

/* Autorisations Android, redemandées tant qu'il en manque */
const AUTORISATIONS = { notifications: 'Autoriser les notifications', batterie: 'Autoriser en arrière-plan' };
window.blinkAutorisations = () => {
  const manque = alertesIntegrees ? natif.manque() : '';
  $('autoriser').hidden = !AUTORISATIONS[manque];
  $('autoriser').textContent = AUTORISATIONS[manque] || '';
};

/* Écrans */
function ouvrirControle() {
  $('installation').hidden = true;
  $('controle').hidden = false;
  $('alertes').href = `ntfy://ntfy.sh/${config.a}`;
  $('alertes').hidden = alertesIntegrees;
  $('nouvelle').hidden = natif?.version?.() >= DERNIERE_VERSION;
  $('demarrage').hidden = !(alertesIntegrees && natif.xiaomi());
  blinkAutorisations();
  dessiner();
  tracer();
  mesurer();
  ecouter();
  envoyer('etat', 'Contact du PC…');
  // Laisse au flux le temps de s'ouvrir, pour ne manquer aucun morceau.
  if (!contacts.length) setTimeout(demanderListe, 2000);
}

function ouvrirInstallation(code = '') {
  flux?.close();
  clearTimeout(attente);
  $('controle').hidden = true;
  $('installation').hidden = false;
  $('code').value = code;
  $('erreur').textContent = '';
  $('formulaire').hidden = !natif;
  $('versApp').hidden = Boolean(natif);
  $('ouvrirApp').hidden = !code;
  $('sansCode').hidden = Boolean(code);
  if (code) $('ouvrirApp').href = `intent://config/${encodeURIComponent(code)}#Intent;scheme=blink;package=io.github.osinttt.blink;end`;
}

$('formulaire').addEventListener('submit', (e) => {
  e.preventDefault();
  const c = decoderCode($('code').value);
  if (!c) { $('erreur').textContent = 'Code incorrect. Recopie-le en entier depuis le PC.'; return; }
  config = c;
  contacts = [];
  memoire.ecrire('config', c);
  memoire.ecrire('contacts', contacts);
  ouvrirControle();
});
$('recherche').addEventListener('input', dessiner);
$('lancer').addEventListener('click', async () => {
  const pseudo = choisi;
  if (!pseudo) return;
  choisir(null);
  $('recherche').value = '';
  dessiner();
  memoire.ecrire('cible', pseudo);
  envoyer(`on:${await calculerIdentifiant(config.k, pseudo)}`, 'Demande envoyée…');
});
$('graphique').addEventListener('click', (e) => {
  const i = $('graphique').indice(e.clientX);
  barre = i === barre ? -1 : i;
  tracer();
});
$('annuler').addEventListener('click', () => choisir(null));
$('off').addEventListener('click', () => envoyer('off', 'Désactivation demandée…'));
$('actualiser').addEventListener('click', () => { ecouter(); envoyer('etat', 'Contact du PC…'); });
$('autoriser').addEventListener('click', () => natif.autoriser());
$('demarrage').addEventListener('click', () => natif.demarrageAuto());
$('majListe').addEventListener('click', demanderListe);
$('reglages').addEventListener('click', () => ouvrirInstallation());
document.addEventListener('visibilitychange', () => {
  if (!config || $('controle').hidden) return;
  if (document.hidden) flux?.close();
  else { ecouter(); mesurer(); envoyer('etat', 'Contact du PC…'); }
});

const recu = new URLSearchParams(location.hash.slice(1)).get('code');
if (location.hash) history.replaceState(null, '', location.pathname);
if (recu) ouvrirInstallation(recu);
else if (config && natif) ouvrirControle();
else ouvrirInstallation();
