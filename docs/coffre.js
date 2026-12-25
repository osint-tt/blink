'use strict';
// Chiffrement côté téléphone. La clé vient du code scanné et ne quitte jamais l'appareil.
const versOctets = (b64) => Uint8Array.from(atob(b64.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));

async function deriver(cle, texte) {
  const k = await crypto.subtle.importKey('raw', versOctets(cle), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return new Uint8Array(await crypto.subtle.sign('HMAC', k, new TextEncoder().encode(texte)));
}

async function calculerIdentifiant(cle, pseudo) {
  const o = await deriver(cle, `id:${pseudo}`);
  return [...o.slice(0, 8)].map((x) => x.toString(16).padStart(2, '0')).join('');
}

async function dechiffrer(cle, morceaux) {
  const tout = versOctets([...morceaux].sort((a, b) => a.i - b.i).map((m) => m.d).join(''));
  const k = await crypto.subtle.importKey('raw', await deriver(cle, 'liste'), 'AES-GCM', false, ['decrypt']);
  const clair = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: tout.slice(0, 12) }, k, tout.slice(12));
  const flux = new Blob([clair]).stream().pipeThrough(new DecompressionStream('gzip'));
  return (await new Response(flux).text()).split('\n').filter((p) => /^[a-z0-9._]{1,30}$/.test(p));
}

if (typeof module !== 'undefined') module.exports = { dechiffrer, calculerIdentifiant };
