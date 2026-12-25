// Tout ce qui dépend de l'app Instagram est ici. Si Instagram change, c'est le seul fichier à corriger.
module.exports = {
  paquet: 'com.instagram.android',
  lienMessagerie: 'instagram://direct-inbox',
  // Instagram a deux présentations de la conversation : d'où deux identifiants par repère.
  ids: {
    boite: ['direct_inbox_action_bar'],
    titreConversation: ['thread_title', 'header_title'],
    listeMessages: ['message_list', 'direct_thread_lazy_column_host'],
    statut: 'message_status',
  },
  // Une photo éphémère : le mot seul, dans une bulle décrite comme « X sent a photo ».
  motPhoto: /^(photo|video|vidéo)$/i,
  descriptionPhoto: /(sent|envoyé).*\b(photo|video|vidéo)/i,
  // Statuts affichés à côté de la photo quand on balaie la conversation sur le côté.
  ouverte: /^(opened|replayed|screenshot|ouverte?|relue?|revue?|capture)/i,
  // Textes de statut ou d'heure, à ne pas confondre avec le contenu des messages.
  texteStatut: /^((opened|replayed|screenshot|ouverte?|relue?|revue?|sent|delivered|sending|envoyée?|distribuée?|envoi|seen|vue?)\b.{0,16}|\D{0,14}\d{1,2}\s?[:h]\s?\d{2}(\s?[ap]\.?m\.?)?)$/i,
  // Une photo pas encore ouverte affiche son heure d'envoi, parfois précédée du jour.
  enAttente: /(\d{1,2}\s?[:h]\s?\d{2})|^(sent|delivered|sending|envoyée?|distribuée?|envoi)/i,
  connexion: /^(log in|log into instagram|se connecter|connexion|create new account|créer un compte)$/i,
};
