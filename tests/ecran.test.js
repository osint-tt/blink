const test = require('node:test');
const assert = require('node:assert/strict');
const { analyser, situer, estAvec, photosEnvoyees, retrouver, retrouverBalayee, lireStatut, decrire } = require('../pc/lib/ecran');
const { conversation, noeud } = require('./aide');
const lire = (m, o) => photosEnvoyees(analyser(conversation(m, o)));
const T = (texte) => ({ texte });
const P = (statut, photo = 'envoyee') => ({ photo, statut });

test('statuts anglais et français', () => {
  for (const s of ['Opened', 'Replayed', 'Ouverte', 'ouvert', 'Relue']) assert.equal(lireStatut(s), 'ouverte', s);
  for (const s of ['11:11 PM', '23:11', 'Yesterday 9:05 AM', 'Hier 21:05', 'Sent', 'Delivered']) assert.equal(lireStatut(s), 'attente', s);
  for (const s of ['', 'xyz']) assert.equal(lireStatut(s), 'illisible', s);
});

test('le statut est associé à la bonne photo', () => {
  const p = lire([T('a'), T('b'), P('Opened'), P('11:11 PM')], { balaye: true });
  assert.deepEqual(p.map((x) => x.statut), ['Opened', '11:11 PM']);
});

test('les photos reçues sont ignorées, balayées ou non', () => {
  for (const balaye of [false, true]) assert.equal(lire([T('a'), P('Opened', 'recue'), T('b')], { balaye }).length, 0);
});

test('la même photo est retrouvée après de nouveaux messages et une nouvelle photo', () => {
  const avant = [T('zéro'), T('a'), T('b'), P('11:11 PM')];
  const cible = lire(avant).at(-1);
  const apres = lire([...avant.slice(0, 3), P('Opened'), T('c'), T('d'), P('11:20 PM')], { balaye: true });
  assert.equal(retrouver(cible, apres).statut, 'Opened');
});

test('photos à la suite : la dernière reste la cible', () => {
  const cible = lire([T('z'), T('a'), P(), P(), P()]).at(-1);
  const apres = lire([T('z'), T('a'), P('Opened'), P('Opened'), P('11:11 PM'), P('11:12 PM')], { balaye: true });
  assert.equal(retrouver(cible, apres), apres[2]);
});

test('une réaction ajoutée plus haut ne fait pas perdre la photo', () => {
  const cible = lire([T('z'), T('a'), T('b'), T('c'), P()]).at(-1);
  const apres = lire([T('z'), T('a'), T('b ❤'), T('c'), P('Opened')], { balaye: true });
  assert.equal(retrouver(cible, apres).statut, 'Opened');
});

test('photo sortie de l’écran : pas de confusion avec une autre', () => {
  const cible = lire([T('z'), T('a'), T('b'), P()]).at(-1);
  assert.equal(retrouver(cible, lire([T('m'), T('n'), T('o'), T('p'), P('Opened')], { balaye: true })), null);
});

test('reconnaît la conversation et la page de connexion', () => {
  assert.equal(situer(analyser(conversation([T('a')]))), 'conversation');
  assert.equal(situer(analyser(noeud('', 'Log in', [0, 0, 9, 9]))), 'connexion');
  assert.equal(situer(analyser(noeud('', 'Autre', [0, 0, 9, 9]))), 'autre');
});

test('vérifie le pseudo exact de la conversation ouverte', () => {
  const e = analyser(conversation([T('sam.test')], { pseudo: 'alex.test' }));
  assert.equal(estAvec(e, 'alex.test'), true);
  for (const p of ['alex', 'alex.tes', 'alexxtest', 'lex.test', 'sam.test']) assert.equal(estAvec(e, p), false, p);
});

test('un message qui ressemble à un statut ou à une photo ne trompe pas la lecture', () => {
  const fil = (statut) => [T('z'), T('a'), { texte: 'ok', moi: true }, { texte: 'Opened', moi: true }, P(statut), T('Photo')];
  const cible = lire(fil('11:11 PM')).at(-1);
  const apres = lire(fil('11:11 PM'), { balaye: true });
  assert.equal(apres.length, 1);
  assert.equal(retrouver(cible, apres).statut, '11:11 PM');
});

test('des messages plus anciens, datés autrement, ne font pas perdre la photo', () => {
  for (const date of ['Dec 12, 3:05 PM', '12/12/26, 3:05 PM', '12 déc. à 15:05', 'Format inconnu']) {
    const fil = (statut) => [...['z', 'a', 'b', 'c'].map((texte) => ({ texte, moi: true, statut: date })), P(statut)];
    const cible = lire(fil('3:05 PM')).at(-1);
    for (const statut of ['3:05 PM', 'Opened']) {
      const apres = photosEnvoyees(analyser(conversation(fil(statut), { balaye: true })), true);
      assert.equal(retrouver(cible, apres)?.statut, statut, date);
    }
  }
});

test('une photo ancienne affiche sa date complète', () => {
  const fil = [T('z'), T('a'), T('b'), P('Dec 12, 3:05 PM')];
  const apres = photosEnvoyees(analyser(conversation(fil, { balaye: true })), true);
  assert.equal(lireStatut(retrouver(lire(fil).at(-1), apres).statut), 'attente');
});

test('la description pour le journal ne contient aucun texte de message', () => {
  const d = decrire(analyser(conversation([T('secret'), { texte: 'privé', moi: true }, P('Opened')], { balaye: true })));
  assert.match(d, /mots \[240,\d+,424,\d+\]/);
  assert.doesNotMatch(d, /secret|privé|Alex|alex|moi/);
});

test('un texte qui disparaît au balayage ne fait pas perdre la photo', () => {
  const y = (l, v) => l.map((p) => ({ ...p, y: v }));
  const avant = y(lire([T('z'), T('a'), T('b'), T('c'), T('d'), P()]), 936);
  const cible = avant.at(-1);
  for (const statut of ['8:11 PM', 'Opened']) {
    const apres = y(lire([T('z'), T('a'), T('b'), T('c'), P(statut)], { balaye: true }), 936);
    assert.equal(retrouver(cible, apres), null);
    assert.equal(retrouverBalayee(cible, cible, avant, apres).statut, statut);
    assert.equal(retrouverBalayee(cible, cible, avant, y(apres, 800)), null); // autre hauteur
    assert.equal(retrouverBalayee(cible, cible, avant, [...apres, ...apres]), null); // nouvelle photo
  }
});
