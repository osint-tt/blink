'use strict';
// Temps de préparation des dernières surveillances : seulement des durées, jamais qui ni quand.
const MAX_DUREES = 20;

const enDuree = (secondes) => {
  const s = Math.max(0, Math.round(secondes));
  if (s < 60) return `${s} s`;
  return `${Math.floor(s / 60)} min${s % 60 ? ` ${String(s % 60).padStart(2, '0')}` : ''}`;
};

// De « Préparation » à « Surveillance activée » (ou « Déjà vu »). Un lancement raté ou annulé ne compte pas.
function extraireDurees(messages, apres = 0) {
  const durees = [];
  let jusqua = apres;
  let debut = null;
  for (const { time, message = '' } of messages) {
    if (time <= apres) continue;
    if (message === 'Préparation') { debut ??= time; continue; }
    if (debut !== null && /^(Surveillance activée|Déjà vu)/.test(message)) {
      durees.push(time - debut);
      jusqua = time;
    }
    debut = null; // y compris une nouvelle commande « on: »
  }
  return { durees, jusqua };
}

function graduer(max) {
  const pas = [15, 30, 60, 120, 300].find((p) => max / p <= 5) || Math.ceil(max / 300) * 60;
  const haut = Math.max(2, Math.ceil(max / pas)) * pas;
  return Array.from({ length: haut / pas + 1 }, (_, i) => i * pas);
}

function dessinerGraphique(svg, durees, choisie = -1) {
  const [L, H, gauche, sommet, bas] = [335, 170, 58, 10, 160];
  const graduations = graduer(Math.max(...durees));
  const y = (v) => bas - (v / graduations.at(-1)) * (bas - sommet);
  const place = (L - gauche) / MAX_DUREES;
  const creer = (nom, attributs, texte) => {
    const e = document.createElementNS('http://www.w3.org/2000/svg', nom);
    for (const [k, v] of Object.entries(attributs)) e.setAttribute(k, v);
    if (texte) e.textContent = texte;
    return e;
  };
  const moyenne = durees.reduce((a, b) => a + b, 0) / durees.length;
  svg.setAttribute('viewBox', `0 0 ${L} ${H}`);
  svg.setAttribute('aria-label', `Temps de préparation, du plus ancien au plus récent : ${durees.map(enDuree).join(', ')}. Moyenne : ${enDuree(moyenne)}.`);
  svg.replaceChildren(
    ...graduations.flatMap((g) => [
      creer('line', { class: 'graduation', x1: gauche, x2: L, y1: y(g), y2: y(g) }),
      creer('text', { x: gauche - 8, y: y(g) + 4, 'text-anchor': 'end' }, enDuree(g)),
    ]),
    ...durees.map((d, i) => {
      const x = gauche + i * place + 2;
      const l = place - 4;
      const h = Math.max(2, bas - y(d));
      const r = Math.min(4, h);
      return creer('path', {
        class: choisie >= 0 && i !== choisie ? 'barre pale' : 'barre',
        d: `M${x} ${bas}v${r - h}q0 ${-r} ${r} ${-r}h${l - 2 * r}q${r} 0 ${r} ${r}v${h - r}z`,
      });
    }),
    creer('line', { class: 'moyenne', x1: gauche, x2: L, y1: y(moyenne), y2: y(moyenne) }),
  );
  // Barre touchée, d'après la position horizontale : la colonne entière est sensible.
  svg.indice = (clientX) => {
    const zone = svg.getBoundingClientRect();
    const i = Math.floor((((clientX - zone.left) / zone.width) * L - gauche) / place);
    return i >= 0 && i < durees.length ? i : -1;
  };
  return moyenne;
}

if (typeof module !== 'undefined') module.exports = { extraireDurees, graduer, enDuree };
