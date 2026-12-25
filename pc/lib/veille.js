// Une seule photo à la fois. Une alerte, puis arrêt. Rien n'est écrit sur le disque.
const { photosEnvoyees, retrouver, lireStatut, situer } = require('./ecran');

class Veille {
  constructor({ telephone, publier, config, pause = (ms) => new Promise((r) => setTimeout(r, ms)), maintenant = Date.now, journal = () => {} }) {
    Object.assign(this, { telephone, publier, config, pause, maintenant, journal });
    this.active = null; // { code, etape }
    this.tache = Promise.resolve();
  }

  etat() {
    if (!this.active) return 'Aucune surveillance';
    return this.active.etape === 'surveillance' ? `${this.active.code} : surveillance en cours` : `${this.active.code} : préparation`;
  }

  async recevoir(commande) {
    if (commande.type === 'etat') return this.publier(this.etat(), 1);
    const precedente = this.active;
    if (precedente) {
      precedente.remplacee = commande.type === 'on';
      this.active = null;
      await this.tache;
    }
    if (commande.type === 'off') return this.publier('Surveillance désactivée', 2);
    const session = { code: commande.code, etape: 'preparation' };
    this.active = session;
    await this.publier(this.etat(), 1);
    if (this.active !== session) return undefined;
    this.tache = this.surveiller(session);
    return undefined;
  }

  async surveiller(session) {
    const encore = () => this.active === session;
    let fin;
    try {
      fin = await this.derouler(session, encore);
    } catch (e) {
      this.journal(`erreur ${e.name}`);
      fin = ['Erreur sur le PC, surveillance arrêtée', 4];
    }
    // Désactivation : le message est envoyé par recevoir().
    const annulee = !encore();
    if (!annulee) this.active = null;
    if (!annulee && fin) await this.publier(...fin);
    await this.telephone.ranger({ eteindre: !session.remplacee });
  }

  async derouler(session, encore) {
    const { telephone, config } = this;
    const { code } = session;
    const illisible = ['Statut illisible, Instagram a peut-être changé', 4];

    if (!(await telephone.allumer(encore))) return encore() ? ['Le téléphone virtuel ne démarre pas', 4] : null;
    const ouverture = await telephone.ouvrirConversation(config.conversations[code], encore);
    if (!encore()) return null;
    if (ouverture === 'connexion') return ['Connexion Instagram nécessaire sur le PC', 4];
    if (ouverture !== 'ok') return [`${code} : conversation introuvable`, 4];

    let cible = await this.viser();
    if (!cible) return [`${code} : aucune photo trouvée`, 3];

    const limite = this.maintenant() + config.delaiMaxHeures * 3600000;
    let echecs = 0;
    while (encore()) {
      const { statut, connexion } = await this.releve(cible);
      if (!encore()) return null;
      if (connexion) return ['Connexion Instagram nécessaire sur le PC', 4];
      if (statut === 'ouverte') {
        return session.etape === 'surveillance' ? [`${code} : photo ouverte`, 5] : [`${code} : photo déjà ouverte`, 3];
      }
      if (statut === 'attente') {
        echecs = 0;
        if (session.etape !== 'surveillance') {
          session.etape = 'surveillance';
          await this.publier(`${code} : surveillance activée`, 2);
        }
      } else if (++echecs >= 6) {
        return illisible;
      } else if (echecs === 3) {
        // L'app s'est peut-être fermée : on rouvre une fois la conversation, la photo visée reste la même.
        const r = await telephone.ouvrirConversation(config.conversations[code], encore);
        if (r === 'connexion') return ['Connexion Instagram nécessaire sur le PC', 4];
      }
      if (this.maintenant() >= limite) return [`${code} : délai dépassé, arrêt`, 3];
      await this.attendre(config.intervalleSecondes * 1000, encore);
    }
    return null;
  }

  async attendre(ms, encore) {
    for (let reste = ms; reste > 0 && encore(); reste -= 1000) await this.pause(Math.min(1000, reste));
  }

  // La dernière photo envoyée au moment de l'activation.
  async viser() {
    for (let i = 0; i < 6; i++) {
      const ecran = await this.telephone.lire();
      const photos = ecran ? photosEnvoyees(ecran) : [];
      if (photos.length) return photos.at(-1);
      if (ecran) await this.telephone.remonter();
      await this.pause(800);
    }
    return null;
  }

  async releve(cible) {
    for (let i = 0; i < 5; i++) {
      const ecran = await this.telephone.lire();
      if (!ecran) return { statut: 'illisible' };
      const lieu = situer(ecran);
      if (lieu === 'connexion') return { statut: 'illisible', connexion: true };
      if (lieu !== 'conversation') return { statut: 'illisible' };
      const visible = retrouver(cible, photosEnvoyees(ecran));
      if (visible) {
        const balaye = await this.telephone.lireStatuts(visible.y);
        const photo = balaye && retrouver(cible, photosEnvoyees(balaye));
        return { statut: photo ? lireStatut(photo.statut) : 'illisible' };
      }
      await this.telephone.remonter();
      await this.pause(800);
    }
    return { statut: 'illisible' };
  }
}

module.exports = { Veille };
