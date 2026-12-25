'use strict';
const NTFY = 'https://ntfy.sh';
const CLE = 'blink-config';
const SANS_REPONSE_MS = 120000;
const $ = (id) => document.getElementById(id);
const natif = window.BlinkNatif;


// Le code contient les deux canaux et les codes courts. Il reste sur ce téléphone.
function decoder(code) {
  try {
    const c = JSON.parse(atob(code.trim().replace(/-/g, '+').replace(/_/g, '/')));
    const canal = /^[\w-]{32,64}$/;
    if (!canal.test(c.c) || !canal.test(c.a) || c.c === c.a) return null;
    if (!Array.isArray(c.l) || !c.l.length || !c.l.every((x) => /^c\d{1,2}$/.test(x))) return null;
    return { c: c.c, a: c.a, l: c.l };
  } catch { return null; }
}

let config = null;
let flux = null;
let attente = null;

function afficher(texte, quand = new Date()) {
  $('etat').textContent = texte;
  $('heure').textContent = quand ? quand.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }) : '';
}

function recevoir(evt) {
  let m;
  try { m = JSON.parse(evt.data); } catch { return; }
  if (m.event !== 'message' || typeof m.message !== 'string') return;
  clearTimeout(attente);
  afficher(m.message, new Date(m.time * 1000));
}

function ecouter() {
  flux?.close();
  flux = new EventSource(`${NTFY}/${config.a}/sse`);
  flux.onmessage = recevoir;
}

// ntfy refuse les envois venant d'une page web : c'est l'app Android qui envoie la commande.
const envois = new Map();
window.blinkReponse = (numero, ok) => { envois.get(numero)?.(ok); envois.delete(numero); };
let numeroEnvoi = 0;
const poster = (commande) => new Promise((fini) => {
  envois.set(++numeroEnvoi, fini);
  natif.envoyer(config.c, commande, numeroEnvoi);
});

async function envoyer(commande, texte) {
  clearTimeout(attente);
  afficher(texte, null);
  if (!(await poster(commande))) {
    afficher('Commande non envoyée. Vérifie ta connexion.');
    return;
  }
  // On ne se fie qu'à la réponse du PC, jamais au simple envoi.
  clearTimeout(attente);
  if ($('etat').textContent === texte) attente = setTimeout(() => afficher('Le PC ne répond pas'), SANS_REPONSE_MS);
}

function ouvrirControle() {
  $('installation').hidden = true;
  $('controle').hidden = false;
  $('conversations').replaceChildren(...config.l.map((code) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = `Surveiller ${code}`;
    b.addEventListener('click', () => envoyer(`on:${code}`, `${code} : demande envoyée…`));
    return b;
  }));
  $('alertes').href = `ntfy://ntfy.sh/${config.a}`;
  ecouter();
  envoyer('etat', 'Contact du PC…');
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
  const c = decoder($('code').value);
  if (!c) { $('erreur').textContent = 'Code incorrect. Recopie-le en entier depuis le PC.'; return; }
  localStorage.setItem(CLE, JSON.stringify(c));
  config = c;
  ouvrirControle();
});
$('off').addEventListener('click', () => envoyer('off', 'Désactivation demandée…'));
$('actualiser').addEventListener('click', () => { ecouter(); envoyer('etat', 'Contact du PC…'); });
$('reglages').addEventListener('click', () => ouvrirInstallation());
document.addEventListener('visibilitychange', () => {
  if (!config || $('controle').hidden) return;
  if (document.hidden) flux?.close();
  else { ecouter(); envoyer('etat', 'Contact du PC…'); }
});

const recu = new URLSearchParams(location.hash.slice(1)).get('code');
if (location.hash) history.replaceState(null, '', location.pathname);
try { config = JSON.parse(localStorage.getItem(CLE)); } catch { config = null; }
if (recu) ouvrirInstallation(recu);
else if (config && natif) ouvrirControle();
else ouvrirInstallation();
