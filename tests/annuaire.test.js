const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { webcrypto } = require('node:crypto');
const { identifiant, lireExport, chiffrer } = require('../pc/lib/annuaire');
const CLE = Buffer.alloc(32, 7).toString('base64url');

test('lit les abonnés et abonnements, sans doublon ni pseudo invalide', () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'blink-'));
  const ab = (value) => ({ title: '', string_list_data: [{ value }] });
  fs.writeFileSync(path.join(d, 'followers_1.json'), JSON.stringify([ab('Alex.Test'), ab('sam_1')]));
  fs.writeFileSync(path.join(d, 'followers_2.json'), JSON.stringify([ab('zoe'), ab("x'; reboot")]));
  fs.writeFileSync(path.join(d, 'following.json'), JSON.stringify({ relationships_following: [{ title: 'sam_1', string_list_data: [{}] }, { title: 'max', string_list_data: [{}] }] }));
  fs.writeFileSync(path.join(d, 'blocked_profiles.json'), '{}');
  assert.deepEqual(lireExport(d), ['alex.test', 'max', 'sam_1', 'zoe']);
  fs.rmSync(d, { recursive: true });
});

test('identifiant stable, sans rapport visible avec le pseudo', () => {
  assert.match(identifiant(CLE, 'alex.test'), /^[0-9a-f]{16}$/);
  assert.equal(identifiant(CLE, 'alex.test'), identifiant(CLE, 'alex.test'));
  assert.notEqual(identifiant(CLE, 'alex.test'), identifiant(Buffer.alloc(32, 8).toString('base64url'), 'alex.test'));
});

test('le téléphone déchiffre la liste et calcule le même identifiant', async () => {
  global.crypto ??= webcrypto;
  const { dechiffrer, calculerIdentifiant } = require('../docs/coffre.js');
  const liste = Array.from({ length: 1500 }, (_, i) => 'contact.numero_' + i * 7919);
  const morceaux = chiffrer(CLE, liste);
  assert.ok(morceaux.length > 1 && morceaux.every((m) => m.length < 4096 && !m.includes('contact')));
  const recus = morceaux.map((m) => JSON.parse(m)).reverse();
  assert.deepEqual(await dechiffrer(CLE, recus), liste);
  assert.equal(await calculerIdentifiant(CLE, 'alex.test'), identifiant(CLE, 'alex.test'));
  await assert.rejects(dechiffrer(Buffer.alloc(32, 9).toString('base64url'), recus));
});
