// Lecture de l'arbre d'écran Android (uiautomator). Aucune donnée n'est conservée sur le disque.
const { createHash } = require('node:crypto');
const L = require('./libelles');

const decoder = (v) =>
  v.replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');

function analyser(xml) {
  const racine = { id: '', texte: '', desc: '', zone: [0, 0, 0, 0], enfants: [] };
  const pile = [racine];
  for (const m of xml.matchAll(/<node\b((?:\s+[\w-]+="[^"]*")*)\s*(\/?)>|<\/node>/g)) {
    if (m[0] === '</node>') { if (pile.length > 1) pile.pop(); continue; }
    const attrs = {};
    for (const a of m[1].matchAll(/([\w-]+)="([^"]*)"/g)) attrs[a[1]] = a[2];
    const noeud = {
      id: (attrs['resource-id'] || '').replace(/^.*\//, ''),
      texte: decoder(attrs.text || '').trim(),
      desc: decoder(attrs['content-desc'] || '').trim(),
      zone: (attrs.bounds || '').match(/-?\d+/g)?.map(Number) || [0, 0, 0, 0],
      enfants: [],
    };
    pile.at(-1).enfants.push(noeud);
    if (!m[2]) pile.push(noeud);
  }
  return racine;
}

const aplatir = (n) => [n, ...n.enfants.flatMap(aplatir)];
const parId = (racine, id) => aplatir(racine).filter((n) => n.id === id);
const milieuY = (n) => (n.zone[1] + n.zone[3]) / 2;
const hacher = (t) => createHash('sha256').update(t).digest('base64').slice(0, 12);

function situer(racine) {
  const noeuds = aplatir(racine);
  if (noeuds.some((n) => n.id === L.ids.listeMessages)) return 'conversation';
  if (noeuds.some((n) => n.id === L.ids.boite)) return 'boite';
  if (noeuds.some((n) => L.connexion.test(n.texte) || L.connexion.test(n.desc))) return 'connexion';
  return 'autre';
}

const normaliser = (t) => t.normalize('NFC').trim().toLowerCase();
const lignesNommees = (racine, titre) => aplatir(racine).filter((n) => normaliser(n.texte) === normaliser(titre));
const titreOuvert = (racine) => parId(racine, L.ids.titreConversation)[0]?.texte || '';

// Photos envoyées visibles, de haut en bas. `dessus` décrit les messages précédents (hachés, en mémoire
// uniquement) : c'est ce qui permet de retrouver la même photo quand d'autres messages arrivent.
function photosEnvoyees(racine) {
  const liste = parId(racine, L.ids.listeMessages)[0];
  if (!liste) return [];
  const droite = liste.zone[2];
  const statuts = parId(racine, L.ids.statut);
  const contenus = liste.enfants.map((e) =>
    hacher(aplatir(e).filter((n) => n.id !== L.ids.statut).map((n) => n.texte).filter(Boolean).join('\n')));
  return liste.enfants.flatMap((e, i) => {
    const photo = aplatir(e).find((n) => n.id === L.ids.photo);
    // Les bulles reçues restent dans la moitié gauche, que la conversation soit balayée ou non.
    if (!photo || photo.zone[2] < droite * 0.5) return [];
    const statut = statuts.find((s) => Math.abs(milieuY(s) - milieuY(photo)) < 30);
    // Le premier élément visible peut être coupé par le bord : on ne s'y fie pas.
    const dessus = contenus.slice(Math.max(1, i - 6), i).reverse();
    return [{ y: Math.round(milieuY(photo)), statut: statut?.texte || '', dessus }];
  });
}

// Part des messages précédents identiques. Une réaction ajoutée à l'un d'eux ne fait pas perdre la photo.
const ressemblance = (cible, p) => {
  const n = Math.min(cible.dessus.length, p.dessus.length);
  if (!n) return null;
  let egaux = 0;
  for (let i = 0; i < n; i++) if (cible.dessus[i] === p.dessus[i]) egaux++;
  return egaux / n;
};

function retrouver(cible, photos) {
  let meilleure = null;
  let score = 0;
  for (const p of photos) {
    const r = ressemblance(cible, p);
    if (r !== null && r >= 0.5 && r > score) { meilleure = p; score = r; }
  }
  return meilleure || photos.find((p) => ressemblance(cible, p) === null) || null;
}

function lireStatut(texte) {
  if (L.ouverte.test(texte)) return 'ouverte';
  if (L.enAttente.test(texte)) return 'attente';
  return 'illisible';
}

module.exports = { analyser, aplatir, situer, lignesNommees, titreOuvert, photosEnvoyees, retrouver, lireStatut, normaliser };
