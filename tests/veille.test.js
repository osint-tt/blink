const test = require('node:test');
const assert = require('node:assert/strict');
const { Veille, enHeure } = require('../pc/lib/veille');
const { analyser } = require('../pc/lib/ecran');
const { conversation, noeud } = require('./aide');
const T = (texte) => ({ texte });
const P = (statut) => ({ photo: 'envoyee', statut });
const fil = (statut, suite = []) => [T('z'), T('a'), T('b'), P(statut), ...suite];

const VIDE = [T("Alex"), T("alex.test")]; // conversation pas chargée : nom et pseudo seulement

// Chaque élément de `scenes` est une liste de messages, 'connexion' ou null ; la dernière scène se répète.
function monter(scenes, { ouverture = 'ok', demarre = true, apresTour = () => {} } = {}) {
  let i = 0; let t = 0;
  const ouvertes = []; const messages = []; const rangements = [];
  const scene = () => scenes[Math.min(i, scenes.length - 1)];
  const rendre = (balaye) => {
    const s = scene();
    if (s === null) return null;
    return analyser(s === 'connexion' ? noeud('', 'Log in', [0, 0, 9, 9]) : conversation(s, { balaye }));
  };
  const veille = new Veille({
    config: { delaiMaxHeures: 12, intervalleSecondes: 10 },
    publier: async (m, p) => { messages.push(m.replace(/^Vu · \d\dh\d\d$/, 'Vu · heure')); return p; },
    maintenant: () => t,
    pause: async (ms) => { t += ms; await new Promise(setImmediate); },
    telephone: {
      allumer: async () => demarre,
      attendreCalme: async () => {},
      renouvelerReseau: async () => { if (scene() === VIDE) { i++; } },
      ouvrirConversation: async (p) => { ouvertes.push(p); return { resultat: ouverture, ecran: ouverture === 'ok' ? rendre(false) : undefined }; },
      lire: async () => rendre(false),
      lireStatuts: async () => { const r = rendre(true); i++; await apresTour(i, veille); return r; },
      remonter: async () => {},
      ranger: async (o) => { rangements.push(o); },
    },
  });
  return { veille, ouvertes, messages, rangements, lancer: async (c = { type: 'on', pseudo: 'alex.test' }) => { await veille.recevoir(c); await veille.tache; } };
}

test('photo ouverte pendant la surveillance : une seule alerte, puis arrêt', async () => {
  const b = monter([fil('11:11 PM'), fil('11:11 PM'), fil('Opened')]);
  await b.lancer();
  assert.deepEqual(b.messages, ['Préparation', 'Surveillance activée', 'Vu · heure']);
  assert.equal(b.veille.etat(), 'Aucune surveillance');
  assert.equal(b.rangements.length, 1);
  assert.ok(!b.messages.join().includes('alex'), 'aucun pseudo dans les alertes');
});
test('photo déjà ouverte', async () => {
  const b = monter([fil('Opened')]);
  await b.lancer();
  assert.deepEqual(b.messages.slice(1), ['Déjà vu']);
});
test('la nouvelle photo arrive après l’ouverture de la conversation', async () => {
  const ancien = [T('z'), T('a'), T('b'), P('Opened')];
  const b = monter([ancien, [...ancien, T('c'), P('11:20 PM')], [...ancien, T('c'), P('Opened')]]);
  await b.lancer();
  assert.deepEqual(b.messages.slice(1), ['Surveillance activée', 'Vu · heure']);
});
test('nouveaux messages pendant la surveillance', async () => {
  const b = monter([fil('11:11 PM'), fil('11:11 PM', [T('c'), P('11:15 PM')]), fil('Opened', [T('c'), P('11:15 PM')])]);
  await b.lancer();
  assert.equal(b.messages.at(-1), 'Vu · heure');
});
test('aucune photo', async () => {
  const b = monter([[T('z'), T('a'), T('b')]]);
  await b.lancer();
  assert.equal(b.messages.at(-1), 'Rien à surveiller');
});
test('délai dépassé', async () => {
  const b = monter([fil('11:11 PM')]);
  await b.lancer();
  assert.equal(b.messages.at(-1), 'Délai dépassé, arrêt');
});
test('une lecture ratée est tolérée, six à la suite non', async () => {
  const a = monter([fil('11:11 PM'), fil(''), fil('11:11 PM'), fil('Opened')]);
  await a.lancer();
  assert.equal(a.messages.at(-1), 'Vu · heure');
  const b = monter([fil('11:11 PM'), fil('???')]);
  await b.lancer();
  assert.equal(b.messages.at(-1), 'Statut illisible, Instagram a peut-être changé');
});
test('session Instagram déconnectée, au départ ou en cours', async () => {
  const a = monter([fil()], { ouverture: 'connexion' });
  await a.lancer();
  const b = monter([fil('11:11 PM'), 'connexion']);
  await b.lancer();
  for (const x of [a, b]) assert.equal(x.messages.at(-1), 'Connexion Instagram nécessaire sur le PC');
});
test('téléphone virtuel en panne et conversation introuvable', async () => {
  const a = monter([fil()], { demarre: false });
  await a.lancer();
  assert.equal(a.messages.at(-1), 'Le téléphone virtuel ne démarre pas');
  const b = monter([fil()], { ouverture: 'introuvable' });
  await b.lancer();
  assert.equal(b.messages.at(-1), 'Conversation introuvable');
  const c = monter([fil()], { ouverture: 'illisible' });
  await c.lancer();
  assert.equal(c.messages.at(-1), 'Écran illisible sur le PC, réessaie');
});
test('désactivation : un seul message, pas d’alerte ensuite', async () => {
  let off;
  const b = monter([fil('11:11 PM')], { apresTour: (i, v) => { if (i === 3) off = v.recevoir({ type: 'off' }); } });
  await b.lancer(); await off;
  assert.deepEqual(b.messages.slice(1), ['Surveillance activée', 'Surveillance désactivée']);
  assert.deepEqual(b.rangements, [{ eteindre: true }]);
});
test('une nouvelle activation remplace la précédente sans éteindre le téléphone', async () => {
  let suite;
  const b = monter([fil('11:11 PM'), fil('11:11 PM'), fil('11:11 PM'), fil('Opened')],
    { apresTour: (i, v) => { if (i === 2) suite = v.recevoir({ type: 'on', pseudo: 'sam.test' }); } });
  await b.lancer(); await suite; await b.veille.tache;
  assert.equal(b.messages.at(-1), 'Vu · heure');
  assert.deepEqual(b.ouvertes, ['alex.test', 'sam.test']);
  assert.equal(b.rangements[0].eteindre, false);
});
test('etat répond sans rien changer', async () => {
  const b = monter([fil()]);
  await b.veille.recevoir({ type: 'etat' });
  assert.deepEqual(b.messages, ['Aucune surveillance']);
});

test('conversation vide au départ : Blink la rouvre, puis surveille', async () => {
  const b = monter([VIDE, fil('11:11 PM'), fil('Opened')]);
  await b.lancer();
  assert.deepEqual(b.messages.slice(1), ['Surveillance activée', 'Vu · heure']);
  assert.equal(b.ouvertes.length, 2);
});
test('conversation toujours vide : message clair après deux reprises', async () => {
  const b = monter([VIDE, VIDE, VIDE]);
  await b.lancer();
  assert.equal(b.messages.at(-1), 'Instagram ne charge pas la conversation, réessaie');
  assert.equal(b.ouvertes.length, 3);
});

test('heure de l’alerte : toujours deux chiffres', () => {
  assert.equal(enHeure(new Date(2027, 0, 2, 1, 0)), '01h00');
  assert.equal(enHeure(new Date(2027, 0, 2, 15, 32)), '15h32');
  assert.equal(enHeure(new Date(2027, 0, 2, 0, 5)), '00h05');
});
