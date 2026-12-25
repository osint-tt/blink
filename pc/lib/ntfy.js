const SERVEUR = 'https://ntfy.sh';
const pause = (ms) => new Promise((r) => setTimeout(r, ms));

async function publier(canal, message, priorite = 3) {
  for (let essai = 0; ; essai++) {
    try {
      const r = await fetch(SERVEUR, {
        method: 'POST',
        body: JSON.stringify({ topic: canal, title: 'Blink', message, priority: priorite }),
        signal: AbortSignal.timeout(15000),
      });
      if (r.ok) return true;
      if (r.status < 500 && r.status !== 429) return false;
    } catch { /* coupure réseau : on réessaie */ }
    if (essai >= 8) return false;
    await pause(Math.min(60000, 2000 * 2 ** essai));
  }
}

// Flux continu. ntfy envoie un signal toutes les 45 s : sans rien pendant 2 min, la connexion est morte.
async function ecouter(canal, surMessage, { journal = () => {}, continuer = () => true } = {}) {
  let depuis = '10m';
  let delai = 2000;
  while (continuer()) {
    const controle = new AbortController();
    let garde;
    const relancer = () => { clearTimeout(garde); garde = setTimeout(() => controle.abort(), 120000); };
    try {
      relancer();
      const r = await fetch(`${SERVEUR}/${canal}/json?since=${depuis}`, { signal: controle.signal });
      if (!r.ok) throw new Error(`ntfy ${r.status}`);
      journal('écoute active');
      const decodeur = new TextDecoder();
      let reste = '';
      for await (const morceau of r.body) {
        relancer();
        delai = 2000;
        reste += decodeur.decode(morceau, { stream: true });
        const lignes = reste.split('\n');
        reste = lignes.pop();
        for (const ligne of lignes) {
          let m;
          try { m = JSON.parse(ligne); } catch { continue; }
          if (m.event === 'message') { depuis = m.id; surMessage(m); }
        }
      }
    } catch (e) {
      journal(`connexion perdue (${e.name})`);
    } finally {
      clearTimeout(garde);
      controle.abort();
    }
    await pause(delai);
    delai = Math.min(delai * 2, 60000);
  }
}

module.exports = { publier, ecouter };
