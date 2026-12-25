// Tout ce qui dépend de l'app Instagram est ici. Si Instagram change, c'est le seul fichier à corriger.
module.exports = {
  paquet: 'com.instagram.android',
  lienMessagerie: 'instagram://direct-inbox',
  ids: {
    boite: 'inbox_refreshable_thread_list_recyclerview',
    titreConversation: 'thread_title',
    listeMessages: 'message_list',
    photo: 'direct_visual_message_digest',
    statut: 'message_status',
  },
  // Statuts affichés à côté de la photo quand on balaie la conversation sur le côté.
  ouverte: /^(opened|replayed|screenshot|ouverte?|relue?|revue?|capture)/i,
  // Une photo pas encore ouverte affiche son heure d'envoi, parfois précédée du jour.
  enAttente: /(\d{1,2}\s?[:h]\s?\d{2})|^(sent|delivered|sending|envoyée?|distribuée?|envoi)/i,
  connexion: /^(log in|log into instagram|se connecter|connexion|create new account|créer un compte)$/i,
};
