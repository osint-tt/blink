const test = require('node:test');
const assert = require('node:assert/strict');
const { lireCommande, DejaVus } = require('../pc/lib/commandes');
const annuaire = new Map([['0123456789abcdef', 'alex.test']]);
const M = (message, time = 1000) => ({ event: 'message', id: 'x', time, message });
const lire = (t, maintenant = 1000, quand = 1000) => lireCommande(M(t, quand), annuaire, maintenant);

test('commandes valides', () => {
  assert.deepEqual(lire('on:0123456789abcdef'), { type: 'on', pseudo: 'alex.test' });
  assert.deepEqual(lire(' off '), { type: 'off' });
  assert.deepEqual(lire('liste'), { type: 'liste' });
  assert.deepEqual(lire('etat'), { type: 'etat' });
});
test('tout le reste est refusé', () => {
  for (const t of ['on:ffffffffffffffff', 'on:', 'on:alex.test', 'ON:0123456789abcdef', 'on:0123456789abcdef; calc', 'on:0123456789abcdef && dir', '$(calc)', '', '__proto__']) assert.equal(lire(t), null, t);
  assert.equal(lireCommande({ event: 'keepalive' }, annuaire), null);
  assert.equal(lireCommande({ event: 'message', message: 'off' }, annuaire), null);
});
test('commandes de plus de 10 minutes ignorées', () => {
  assert.ok(lire('off', 1600, 1000));
  assert.equal(lire('off', 1601, 1000), null);
});
test('doublons ignorés, mémoire bornée', () => {
  const v = new DejaVus([], 3);
  assert.equal(v.nouveau('a'), true);
  assert.equal(v.nouveau('a'), false);
  for (const i of ['b', 'c', 'd']) v.nouveau(i);
  assert.equal(v.ids.length, 3);
  assert.equal(new DejaVus(v.ids).nouveau('d'), false);
});
