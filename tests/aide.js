// Fabrique des écrans d'exemple, sur le modèle relevé dans l'app Instagram. Textes inventés.
const noeud = (id, texte, zone, enfants = '', desc = '') =>
  `<node index="0" text="${texte}" resource-id="${id ? `com.instagram.android:id/${id}` : ''}" class="x" content-desc="${desc}" bounds="[${zone[0]},${zone[1]}][${zone[2]},${zone[3]}]"${enfants ? `>${enfants}</node>` : ' />'}`;

// messages : { texte } | { photo: 'envoyee'|'recue', statut }. `balaye` décale les bulles comme dans l'app.
function conversation(messages, { titre = 'Alex', balaye = false } = {}) {
  let y = 1100 - messages.length * 100;
  const dx = balaye ? 280 : 0;
  const items = messages.map((m) => {
    const haut = y; y += 100;
    const statut = balaye && m.statut ? noeud('message_status', m.statut, [440, haut + 21, 680, haut + 57]) : '';
    if (m.photo) {
      const [g, d] = m.photo === 'envoyee' ? [520, 704] : [112, 296];
      return noeud('message_content', '', [0, haut, 720, haut + 78],
        noeud('direct_visual_message_digest', 'Photo', [Math.max(0, g - dx), haut, Math.max(16, d - dx), haut + 78]) + statut);
    }
    return noeud('', '', [0, haut, 720, haut + 78], noeud('', m.texte, [112, haut, 400, haut + 78]) + statut);
  }).join('');
  return `<hierarchy>${noeud('thread_title', titre, [220, 70, 329, 106])}${noeud('message_list', '', [0, 160, 720, 1166], items)}</hierarchy>`;
}
const boite = (noms) => `<hierarchy>${noeud('inbox_refreshable_thread_list_recyclerview', '', [0, 200, 720, 1200],
  noms.map((n, i) => noeud('', n, [180, 300 + i * 100, 300, 334 + i * 100])).join(''))}</hierarchy>`;

module.exports = { conversation, boite, noeud };
