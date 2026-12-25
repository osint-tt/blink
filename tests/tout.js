// Lance les tests dans les deux présentations d'Instagram.
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const fichiers = fs.readdirSync(__dirname).filter((n) => n.endsWith('.test.js')).map((n) => path.join(__dirname, n));
let echec = 0;
for (const VARIANTE of ['classique', 'compose']) {
  console.log('Présentation ' + VARIANTE);
  echec |= spawnSync(process.execPath, ['--test', ...fichiers], { stdio: 'inherit', env: { ...process.env, VARIANTE } }).status;
}
process.exit(echec ? 1 : 0);
