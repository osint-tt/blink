// Une commande est comparée à une liste fixe. Son contenu n'est jamais exécuté.
const AGE_MAX_S = 10 * 60;

// `annuaire` associe chaque identifiant connu à un pseudo.
function lireCommande(message, annuaire, maintenantS = Date.now() / 1000) {
  if (!message || message.event !== 'message' || typeof message.message !== 'string') return null;
  if (!(maintenantS - message.time <= AGE_MAX_S)) return null;
  const texte = message.message.trim();
  if (texte === 'off' || texte === 'etat' || texte === 'liste') return { type: texte };
  const pseudo = /^on:[0-9a-f]{16}$/.test(texte) ? annuaire.get(texte.slice(3)) : undefined;
  return pseudo ? { type: 'on', pseudo } : null;
}

// Mémoire des identifiants déjà traités, bornée.
class DejaVus {
  constructor(ids = [], max = 100) { this.ids = ids.slice(-max); this.max = max; }
  nouveau(id) {
    if (!id || this.ids.includes(id)) return false;
    this.ids = [...this.ids, id].slice(-this.max);
    return true;
  }
}

module.exports = { lireCommande, DejaVus, AGE_MAX_S };
