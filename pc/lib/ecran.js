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
const parIds = (racine, ids) => aplatir(racine).find((n) => ids.includes(n.id));
const milieuY = (n) => (n.zone[1] + n.zone[3]) / 2;
const hacher = (t) => createHash('sha256').update(t).digest('base64').slice(0, 12);

function situer(racine) {
  const noeuds = aplatir(racine);
  if (noeuds.some((n) => L.ids.listeMessages.includes(n.id))) return 'conversation';
  if (noeuds.some((n) => L.connexion.test(n.texte) || L.connexion.test(n.desc))) return 'connexion';
  return 'autre';
}

// Le pseudo est présent dans l'en-tête (photo de profil) : on vérifie que c'est la bonne conversation.
function estAvec(racine, pseudo) {
  const liste = parIds(racine, L.ids.listeMessages);
  const mot = new RegExp(`(^|[^a-z0-9._])${pseudo.replace(/\./g, '\\.')}($|[^a-z0-9._])`, 'i');
  return Boolean(liste) && aplatir(racine).some((n) => n.zone[3] <= liste.zone[1] + 5 && mot.test(n.desc));
}

const contient = (zone, n) => {
  const x = (n.zone[0] + n.zone[2]) / 2;
  const y = milieuY(n);
  return x >= zone[0] && x <= zone[2] && y >= zone[1] && y <= zone[3];
};

// Photos envoyées visibles, de haut en bas. `dessus` décrit les messages précédents (hachés, en mémoire
// uniquement) : c'est ce qui permet de retrouver la même photo quand d'autres messages arrivent.
function photosEnvoyees(racine, balaye = false) {
  const liste = parIds(racine, L.ids.listeMessages);
  if (!liste) return [];
  const [gauche, , droite] = liste.zone;
  const largeur = droite - gauche;
  const noeuds = aplatir(liste);
  const bulles = noeuds.filter((n) => L.descriptionPhoto.test(n.desc));
  const estStatut = (n) => n.id === L.ids.statut || L.texteStatut.test(n.texte);
  // Balayés, les statuts apparaissent à droite des bulles, dans le dernier tiers de l'écran. Aucun message ne
  // commence là : la position suffit, quel que soit le format de la date.
  const aDroite = (n) => n.zone[0] >= gauche + largeur * 0.6;
  const statuts = noeuds.filter((n) => n.texte && aDroite(n) && (balaye || estStatut(n)));
  const contenus = noeuds.filter((n) => n.texte && !estStatut(n) && !(balaye && aDroite(n)));
  const empreintes = contenus.map((n) => hacher(n.texte));
  return contenus.flatMap((n, i) => {
    if (!L.motPhoto.test(n.texte)) return [];
    const bulle = bulles.find((b) => contient(b.zone, n));
    // Les bulles reçues restent dans la moitié gauche, que la conversation soit balayée ou non.
    if (!bulle || bulle.zone[2] < gauche + largeur * 0.5) return [];
    const statut = statuts.find((s) => Math.abs(milieuY(s) - milieuY(n)) < 30);
    // Le premier texte visible peut être coupé par le bord : on ne s'y fie pas.
    const dessus = empreintes.slice(Math.max(1, i - 6), i).reverse();
    return [{ y: Math.round(milieuY(n)), statut: statut?.texte || '', dessus }];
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

// Le balayage est horizontal : la photo garde sa hauteur. Sert quand un texte qui apparaît ou disparaît
// au balayage décale la comparaison des messages précédents. Le nombre de photos doit être resté le même.
function retrouverBalayee(cible, visible, avant, apres) {
  return retrouver(cible, apres)
    || (avant.length === apres.length && apres.find((p) => Math.abs(p.y - visible.y) <= 4)) || null;
}

function lireStatut(texte) {
  if (L.ouverte.test(texte)) return 'ouverte';
  if (L.enAttente.test(texte)) return 'attente';
  return 'illisible';
}

// Une conversation pas chargée ne montre que le nom et le pseudo de la personne.
function estVide(racine) {
  const liste = parIds(racine, L.ids.listeMessages);
  return Boolean(liste) && aplatir(liste).filter((n) => n.texte).length <= 2;
}

// Forme d'un texte sans son contenu, pour le journal : « Dec 12, 3:05 PM » devient « aaa 99, 9:99 aa ».
const masquer = (t) => t.slice(0, 30).replace(/\p{L}/gu, 'a').replace(/\p{N}/gu, '9');

// Pour comprendre une lecture ratée : positions des photos et des statuts, sans aucun texte de message.
function decrire(racine) {
  const liste = parIds(racine, L.ids.listeMessages);
  if (!liste) return situer(racine);
  const noeuds = aplatir(liste);
  const zones = (nom, filtre) => `${nom} ${noeuds.filter(filtre).slice(-6).map((n) => `[${n.zone}]`).join(' ') || 'aucun'}`;
  const debut = liste.zone[0] + (liste.zone[2] - liste.zone[0]) * 0.6;
  return [`${liste.id} [${liste.zone}]`, zones('mots', (n) => L.motPhoto.test(n.texte)), zones('bulles', (n) => L.descriptionPhoto.test(n.desc)),
    zones('statuts', (n) => n.id === L.ids.statut), zones('à droite', (n) => n.texte && n.zone[0] >= debut)].join(', ');
}

module.exports = { decrire, estVide, masquer, analyser, aplatir, situer, estAvec, photosEnvoyees, retrouver, retrouverBalayee, lireStatut };
