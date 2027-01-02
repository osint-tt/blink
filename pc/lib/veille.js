// Une seule photo à la fois. Une alerte, puis arrêt. Rien n'est écrit sur le disque.
const { photosEnvoyees, retrouver, retrouverBalayee, lireStatut, situer, masquer, decrire, estVide } = require('./ecran');

// « 15h32 », « 01h00 » : l'heure du PC.
const enHeure = (ms) => {
  const d = new Date(ms);
  return `${String(d.getHours()).padStart(2, '0')}h${String(d.getMinutes()).padStart(2, '0')}`;
};

class Veille {
  constructor({ telephone, publier, config, pause = (ms) => new Promise((r) => setTimeout(r, ms)), maintenant = Date.now, journal = () => {} }) {
    Object.assign(this, { telephone, publier, config, pause, maintenant, journal });
    this.active = null; // { pseudo, etape }
    this.tache = Promise.resolve();
  }

  etat() {
    if (!this.active) return 'Aucune surveillance';
    return this.active.etape === 'surveillance' ? 'Surveillance en cours' : 'Préparation';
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
    const session = { pseudo: commande.pseudo, etape: 'preparation' };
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
    const illisible = ['Statut illisible, Instagram a peut-être changé', 4];

    if (!(await telephone.allumer(encore))) return encore() ? ['Le téléphone virtuel ne démarre pas', 4] : null;
    this.journal('téléphone prêt');
    await telephone.attendreCalme(40000, encore);
    const ouverture = await telephone.ouvrirConversation(session.pseudo, encore);
    this.journal(`conversation ${ouverture.resultat}`);
    if (!encore()) return null;
    if (ouverture.resultat === 'connexion') return ['Connexion Instagram nécessaire sur le PC', 4];
    if (ouverture.resultat === 'illisible') return ['Écran illisible sur le PC, réessaie', 4];
    if (ouverture.resultat !== 'ok') return ['Conversation introuvable', 4];

    let cible = await this.viser(ouverture.ecran);
    for (let essai = 0; !cible && this.vide && essai < 2 && encore(); essai++) {
      this.journal('conversation vide, nouvel essai');
      await telephone.renouvelerReseau();
      const r = await telephone.ouvrirConversation(session.pseudo, encore);
      cible = r.resultat === 'ok' ? await this.viser(r.ecran) : null;
    }
    if (!encore()) return null;
    if (!cible && this.vide) return ['Instagram ne charge pas la conversation, réessaie', 4];
    if (!cible) return ['Rien à surveiller', 3];
    this.journal('photo repérée');
    let dejaVue = cible;

    const limite = this.maintenant() + config.delaiMaxHeures * 3600000;
    let echecs = 0;
    let verifications = 0;
    while (encore()) {
      const { statut, connexion } = await this.releve(cible, dejaVue);
      dejaVue = null;
      if (session.etape !== 'surveillance' || statut !== 'attente') this.journal(`statut ${statut}`);
      if (!encore()) return null;
      if (connexion) return ['Connexion Instagram nécessaire sur le PC', 4];
      if (statut === 'ouverte' && session.etape !== 'surveillance' && verifications < 1) {
        // Juste après l'ouverture, Instagram peut afficher d'anciens messages : on laisse arriver les nouveaux.
        verifications++;
        await this.attendre(6000, encore);
        cible = (await this.viser()) || cible;
        dejaVue = cible;
        continue;
      }
      if (statut === 'ouverte') {
        return session.etape === 'surveillance' ? [`Vu · ${enHeure(this.maintenant())}`, 5] : ['Déjà vu', 3];
      }
      if (statut === 'attente') {
        echecs = 0;
        if (session.etape !== 'surveillance') {
          session.etape = 'surveillance';
          await this.publier('Surveillance activée', 2);
        }
      } else if (++echecs >= 6) {
        return illisible;
      } else if (echecs === 3) {
        // L'app s'est peut-être fermée : on rouvre une fois la conversation, la photo visée reste la même.
        await telephone.renouvelerReseau();
        const r = await telephone.ouvrirConversation(session.pseudo, encore);
        if (r.resultat === 'connexion') return ['Connexion Instagram nécessaire sur le PC', 4];
      }
      if (this.maintenant() >= limite) return ['Délai dépassé, arrêt', 3];
      await this.attendre(config.intervalleSecondes * 1000, encore);
    }
    return null;
  }

  async attendre(ms, encore) {
    for (let reste = ms; reste > 0 && encore(); reste -= 1000) await this.pause(Math.min(1000, reste));
  }

  // La dernière photo envoyée au moment de l'activation.
  async viser(premierEcran) {
    let ecran;
    for (let i = 0; i < 9; i++) {
      ecran = (i === 0 && premierEcran) || await this.telephone.lire();
      const photos = ecran ? photosEnvoyees(ecran) : [];
      if (photos.length) return photos.at(-1);
      this.vide = Boolean(ecran) && estVide(ecran);
      if (this.vide && i >= 5) break;
      // Les premiers essais laissent la conversation se charger, les suivants remontent un peu.
      if (ecran && i >= 3 && !this.vide) await this.telephone.remonter();
      await this.pause(i < 3 ? 1500 : 800);
    }
    this.journal(`aucune photo : ${ecran ? decrire(ecran) : 'lecture ratée'}`);
    return null;
  }

  // `dejaVue` évite une lecture quand la photo vient d'être repérée.
  async releve(cible, dejaVue = null) {
    if (dejaVue) {
      const balaye = await this.telephone.lireStatuts(dejaVue.y);
      const photo = balaye && retrouver(cible, photosEnvoyees(balaye, true));
      if (photo && lireStatut(photo.statut) !== 'illisible') return { statut: lireStatut(photo.statut) };
    }
    let ecran;
    for (let i = 0; i < 5; i++) {
      ecran = await this.telephone.lire();
      if (!ecran) return { statut: 'illisible' };
      const lieu = situer(ecran);
      if (lieu === 'connexion') return { statut: 'illisible', connexion: true };
      if (lieu !== 'conversation') return { statut: 'illisible' };
      const avant = photosEnvoyees(ecran);
      const visible = retrouver(cible, avant);
      if (visible) {
        const balaye = await this.telephone.lireStatuts(visible.y);
        const photos = balaye ? photosEnvoyees(balaye, true) : [];
        const photo = retrouverBalayee(cible, visible, avant, photos);
        const statut = photo ? lireStatut(photo.statut) : 'illisible';
        if (statut === 'illisible') {
          this.journal(photo ? `forme du statut : « ${masquer(photo.statut)} »` : `photo perdue après balayage (${photos.length} visibles, lecture ${balaye ? 'ok' : 'ratée'})`);
          if (!cible.decrite) {
            cible.decrite = true; // une seule fois par surveillance
            this.journal(`avant : ${decrire(ecran)}`);
            if (balaye) this.journal(`balayé : ${decrire(balaye)}`);
          }
        }
        return { statut };
      }
      await this.telephone.remonter();
      await this.pause(800);
    }
    this.journal(`photo pas retrouvée : ${decrire(ecran)}`);
    return { statut: 'illisible' };
  }
}

module.exports = { Veille, enHeure };
