const test = require('node:test');
const assert = require('node:assert/strict');
const { lireCommande, DejaVus } = require('../pc/lib/commandes');
const M = (message, time = 1000) => ({ event: 'message', id: 'x', time, message });
const lire = (t, maintenant = 1000, quand = 1000) => lireCommande(M(t, quand), ['c1', 'c2'], maintenant);

test('commandes valides', () => {
  assert.deepEqual(lire('on:c1'), { type: 'on', code: 'c1' });
  assert.deepEqual(lire(' off '), { type: 'off' });
  assert.deepEqual(lire('etat'), { type: 'etat' });
});
test('tout le reste est refusé', () => {
  for (const t of ['on:c3', 'on:', 'ON:c1', 'on:c1; calc', 'on:c1 && dir', '$(calc)', '', '__proto__']) assert.equal(lire(t), null, t);
  assert.equal(lireCommande({ event: 'keepalive' }, ['c1']), null);
  assert.equal(lireCommande({ event: 'message', message: 'off' }, ['c1']), null);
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
