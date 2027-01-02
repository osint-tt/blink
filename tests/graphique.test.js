const test = require('node:test');
const assert = require('node:assert/strict');
const { extraireDurees, graduer, enDuree } = require('../docs/graphique');
const M = (...l) => l.map(([time, message]) => ({ time, message }));

test('durées de préparation, « Déjà vu » compris', () => {
  const r = extraireDurees(M([100, 'on:x'], [101, 'Préparation'], [119, 'Surveillance activée'], [500, 'Vu · 15h32'],
    [600, 'on:x'], [601, 'Préparation'], [630, 'Préparation'], [661, 'Déjà vu']));
  assert.deepEqual(r, { durees: [18, 60], jusqua: 661 });
});
test('les lancements ratés, annulés ou remplacés ne comptent pas', () => {
  const r = extraireDurees(M([1, 'Préparation'], [90, 'Statut illisible, Instagram a peut-être changé'], [100, 'Préparation'], [110, 'Surveillance désactivée'],
    [200, 'Préparation'], [220, 'on:y'], [221, 'Préparation'], [240, 'Surveillance activée'], [300, 'Préparation'], [310, 'Rien à surveiller']));
  assert.deepEqual(r, { durees: [19], jusqua: 240 });
});
test('rien n’est compté deux fois, une préparation en cours est reprise plus tard', () => {
  const debut = M([1, 'Préparation'], [20, 'Surveillance activée'], [50, 'Préparation']);
  const un = extraireDurees(debut);
  assert.deepEqual(un, { durees: [19], jusqua: 20 });
  assert.deepEqual(extraireDurees([...debut, ...M([75, 'Surveillance activée'])], un.jusqua), { durees: [25], jusqua: 75 });
});
test('échelle et durées lisibles', () => {
  assert.deepEqual(graduer(41), [0, 15, 30, 45]);
  assert.deepEqual(graduer(70), [0, 15, 30, 45, 60, 75]);
  assert.deepEqual(graduer(8), [0, 15, 30]);
  assert.ok(graduer(4000).length <= 7);
  assert.deepEqual([0, 18, 60, 68, 90].map(enDuree), ['0 s', '18 s', '1 min', '1 min 08', '1 min 30']);
});
