// Fabrique des écrans d'exemple, sur le modèle relevé dans l'app Instagram. Textes inventés.
const noeud = (id, texte, zone, enfants = '', desc = '') =>
  `<node index="0" text="${texte}" resource-id="${id ? `com.instagram.android:id/${id}` : ''}" class="x" content-desc="${desc}" bounds="[${zone[0]},${zone[1]}][${zone[2]},${zone[3]}]"${enfants ? `>${enfants}</node>` : ' />'}`;

// messages : { texte } | { photo: 'envoyee'|'recue', statut }. `balaye` décale les bulles comme dans l'app.
// VARIANTE=compose produit la seconde présentation d'Instagram, sans identifiants sur les messages.
const COMPOSE = process.env.VARIANTE === 'compose';
function conversation(messages, { titre = 'Alex', balaye = false } = {}) {
  let y = 1100 - messages.length * 100;
  const dx = balaye ? 280 : 0;
  const items = messages.map((m) => {
    const haut = y; y += 100;
    const statut = balaye && m.statut ? noeud(COMPOSE ? '' : 'message_status', m.statut, [480, haut + 21, 580, haut + 57]) : '';
    if (m.photo) {
      const [g, d] = m.photo === 'envoyee' ? [520, 704] : [112, 296];
      const zone = [Math.max(0, g - dx), haut, Math.max(16, d - dx), haut + 78];
      const desc = m.photo === 'envoyee' ? 'moi sent a photo' : 'autre sent a photo';
      if (COMPOSE) return noeud('', '', zone, '', desc) + noeud('', 'Photo', [zone[0], haut + 20, zone[2], haut + 58]) + statut;
      return noeud('message_content', '', [0, haut, 720, haut + 78],
        noeud('message_content_visual_bubble_container', '', zone, noeud('direct_visual_message_digest', 'Photo', zone), desc) + statut);
    }
    const [g, d] = m.moi ? [600 - dx, 704 - dx] : [Math.max(0, 112 - dx), Math.max(16, 400 - dx)];
    return noeud('', '', [0, haut, 720, haut + 78], noeud('', m.texte, [g, haut, d, haut + 78]) + statut);
  }).join('');
  const ids = COMPOSE ? ['header_title', 'direct_thread_lazy_column_host'] : ['thread_title', 'message_list'];
  return `<hierarchy>${noeud(ids[0], titre, [220, 70, 329, 106])}${noeud(ids[1], '', [0, 160, 720, 1166], items)}</hierarchy>`;
}
const boite = (noms) => `<hierarchy>${noeud('direct_inbox_action_bar', '', [0, 200, 720, 1200],
  noms.map((n, i) => noeud('', n, [180, 300 + i * 100, 300, 334 + i * 100])).join(''))}</hierarchy>`;

module.exports = { conversation, boite, noeud };
