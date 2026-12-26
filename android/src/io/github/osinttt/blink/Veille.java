package io.github.osinttt.blink;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.ConnectivityManager;
import android.net.Network;
import android.os.Build;
import android.os.IBinder;
import android.os.PowerManager;

import org.json.JSONException;
import org.json.JSONObject;

import java.io.BufferedReader;
import java.io.IOException;
import java.net.HttpURLConnection;

/**
 * Écoute les alertes du PC pendant une surveillance, et seulement pendant : une alerte, puis arrêt.
 * Une reprise après coupure relit les messages manqués ; elle ne renvoie jamais de commande.
 */
public class Veille extends Service {
    interface Retour { void envoye(int numero, boolean ok); }

    static volatile Retour retour;
    private static volatile boolean enMarche;

    private static final String CANAL_SUIVI = "suivi", CANAL_ALERTE = "alerte";
    private static final int ID_SUIVI = 1, ID_ALERTE = 2;
    private static final long MINUTE = 60000L, DUREE_MAX = 750 * MINUTE; // le PC s'arrête seul au bout de 12 h

    private final Object verrou = new Object();
    private int generation;
    private volatile HttpURLConnection connexion;
    private PowerManager.WakeLock eveil;
    private ConnectivityManager.NetworkCallback reseau;

    static void lancer(Context c, String alertes, String commandes, String commande, String nom, int numero) {
        c.startForegroundService(new Intent(c, Veille.class).putExtra("alertes", alertes)
                .putExtra("commandes", commandes).putExtra("commande", commande).putExtra("nom", nom).putExtra("numero", numero));
    }

    /** À l'ouverture de l'app : reprend une écoute que le téléphone aurait coupée. */
    static void reprendre(Context c) {
        if (!enMarche && memoire(c).contains("alertes")) c.startForegroundService(new Intent(c, Veille.class));
    }

    private static SharedPreferences memoire(Context c) { return c.getSharedPreferences("veille", MODE_PRIVATE); }

    @Override
    public IBinder onBind(Intent i) { return null; }

    @Override
    public void onCreate() {
        super.onCreate();
        enMarche = true;
        NotificationManager n = getSystemService(NotificationManager.class);
        n.createNotificationChannel(new NotificationChannel(CANAL_SUIVI, "Surveillance en cours", NotificationManager.IMPORTANCE_LOW));
        NotificationChannel a = new NotificationChannel(CANAL_ALERTE, "Alertes", NotificationManager.IMPORTANCE_HIGH);
        a.enableVibration(true);
        a.setVibrationPattern(new long[] {0, 400, 200, 400});
        a.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
        n.createNotificationChannel(a);
        eveil = getSystemService(PowerManager.class).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "blink:veille");
        eveil.setReferenceCounted(false);
        reseau = new ConnectivityManager.NetworkCallback() {
            private boolean premier = true;

            @Override
            public void onAvailable(Network r) {
                // Changement de réseau : l'ancienne connexion est morte, on n'attend pas qu'elle expire.
                if (!premier) couper();
                premier = false;
            }
        };
        getSystemService(ConnectivityManager.class).registerDefaultNetworkCallback(reseau);
    }

    @Override
    public int onStartCommand(Intent i, int drapeaux, int id) {
        SharedPreferences m = memoire(this);
        String commande = i == null ? null : i.getStringExtra("commande");
        try {
            startForeground(ID_SUIVI, commande == null
                    ? suivi(m.getString("texte", "Demande envoyée"), m.getString("nom", ""))
                    : suivi("Demande envoyée", i.getStringExtra("nom")));
        } catch (RuntimeException e) {
            stopSelf(); // Android refuse le démarrage en arrière-plan : l'écoute reprendra à l'ouverture de l'app.
            return START_NOT_STICKY;
        }
        if (commande == null && !m.contains("alertes")) {
            stopForeground(STOP_FOREGROUND_REMOVE);
            stopSelf();
            return START_NOT_STICKY;
        }
        // Une ancienne alerte encore affichée ferait croire que la nouvelle photo est déjà ouverte.
        if (commande != null) getSystemService(NotificationManager.class).cancel(ID_ALERTE);
        int g;
        synchronized (verrou) { g = ++generation; }
        couper();
        eveil.acquire(DUREE_MAX + 10 * MINUTE);
        new Thread(() -> {
            if (commande != null) {
                m.edit().clear().commit();
                long heure = Ntfy.poster(i.getStringExtra("commandes"), commande);
                Retour r = retour;
                if (r != null) r.envoye(i.getIntExtra("numero", 0), heure > 0);
                if (heure == 0) { finir(g, "Commande non envoyée, vérifie ta connexion"); return; }
                synchronized (verrou) {
                    if (g != generation) return;
                    m.edit().putString("alertes", i.getStringExtra("alertes")).putString("depuis", String.valueOf(heure))
                            .putString("nom", i.getStringExtra("nom"))
                            .putLong("debut", System.currentTimeMillis()).commit();
                }
            }
            ecouter(g, m);
        }, "veille").start();
        return START_STICKY;
    }

    private boolean actuelle(int g) { synchronized (verrou) { return g == generation; } }

    private void ecouter(int g, SharedPreferences m) {
        String canal = m.getString("alertes", "");
        if (!Ntfy.canalValide(canal)) { finir(g, null); return; }
        long delai = 2000;
        while (actuelle(g)) {
            if (depasse(g, m)) return;
            HttpURLConnection c = null;
            try {
                c = Ntfy.ouvrirFlux(canal, m.getString("depuis", "all"));
                connexion = c;
                try (BufferedReader r = Ntfy.lecteur(c)) {
                    for (String l; actuelle(g) && (l = r.readLine()) != null;) {
                        delai = 2000;
                        if (traiter(g, m, l) || depasse(g, m)) return;
                    }
                }
            } catch (IOException | RuntimeException e) {
                // coupure : on reprend depuis le dernier message reçu
            } finally {
                if (c != null) c.disconnect();
            }
            synchronized (verrou) {
                if (g != generation) return;
                try { verrou.wait(delai); } catch (InterruptedException e) { return; }
            }
            delai = Math.min(delai * 2, 30000);
        }
    }

    private boolean depasse(int g, SharedPreferences m) {
        long duree = System.currentTimeMillis() - m.getLong("debut", 0);
        if (duree > DUREE_MAX) { finir(g, "Plus de nouvelles du PC, arrêt"); return true; }
        if (duree > 5 * MINUTE && !m.getBoolean("repondu", false)) { finir(g, "Le PC ne répond pas"); return true; }
        return false;
    }

    /** Renvoie vrai quand la surveillance est finie. Le texte reçu est seulement affiché. */
    private boolean traiter(int g, SharedPreferences m, String ligne) {
        String texte, id;
        int priorite;
        try {
            JSONObject o = new JSONObject(ligne);
            if (!"message".equals(o.optString("event"))) return false;
            id = o.getString("id");
            texte = o.optString("message").trim();
            priorite = o.optInt("priority", 3);
        } catch (JSONException e) {
            return false;
        }
        if (texte.isEmpty() || !id.matches("[A-Za-z0-9]{1,32}")) return false;
        if (texte.length() > 80) texte = texte.substring(0, 80);
        synchronized (verrou) {
            if (g != generation) return true;
            m.edit().putString("depuis", id).commit();
        }
        if (texte.equals("Surveillance désactivée")) { finir(g, null); return true; }
        if (texte.equals("Aucune surveillance")) {
            // Peut répondre à une demande d'état envoyée juste avant la commande : sans effet au début.
            boolean perdue = m.getBoolean("activee", false) || System.currentTimeMillis() - m.getLong("debut", 0) > 3 * MINUTE;
            if (perdue) finir(g, "Surveillance interrompue sur le PC");
            return perdue;
        }
        if (priorite >= 3) { finir(g, texte); return true; }
        synchronized (verrou) {
            if (g != generation) return true;
            SharedPreferences.Editor e = m.edit().putBoolean("repondu", true).putString("texte", texte);
            if (texte.startsWith("Surveillance")) e.putBoolean("activee", true);
            e.commit();
            getSystemService(NotificationManager.class).notify(ID_SUIVI, suivi(texte, m.getString("nom", "")));
        }
        return false;
    }

    /** Une alerte au plus, puis tout est effacé. */
    private void finir(int g, String alerte) {
        synchronized (verrou) {
            if (g != generation) return;
            generation++;
            String nom = memoire(this).getString("nom", "");
            memoire(this).edit().clear().commit();
            if (alerte != null) {
                getSystemService(NotificationManager.class).notify(ID_ALERTE, nommee(CANAL_ALERTE, alerte, nom)
                        .setAutoCancel(true).setCategory(Notification.CATEGORY_MESSAGE).setShowWhen(true).build());
            }
            if (eveil.isHeld()) eveil.release();
            stopForeground(STOP_FOREGROUND_REMOVE);
            stopSelf();
        }
    }

    private void couper() {
        HttpURLConnection c = connexion;
        if (c != null) new Thread(c::disconnect).start();
        synchronized (verrou) { verrou.notifyAll(); }
    }

    /** Le pseudo vient de la page et reste sur le téléphone. Il disparaît de l'écran verrouillé si Android y masque le contenu. */
    private Notification.Builder nommee(String canal, String texte, String nom) {
        if (nom == null || nom.isEmpty()) return base(canal, texte);
        return base(canal, avecNom(texte, nom)).setVisibility(Notification.VISIBILITY_PRIVATE)
                .setPublicVersion(base(canal, texte).build());
    }

    private static String avecNom(String texte, String nom) { return nom == null || nom.isEmpty() ? texte : texte + " · " + nom; }

    private Notification suivi(String texte, String nom) {
        Notification.Builder b = nommee(CANAL_SUIVI, texte, nom).setOngoing(true).setOnlyAlertOnce(true);
        // Notification repliée, la barre prend la place du texte : il passe donc en titre.
        if (enAttente(texte)) b.setContentTitle(avecNom(texte, nom)).setContentText(null).setProgress(0, 0, true);
        if (Build.VERSION.SDK_INT >= 31) b.setForegroundServiceBehavior(Notification.FOREGROUND_SERVICE_IMMEDIATE);
        return b.build();
    }

    private static boolean enAttente(String texte) { return texte.startsWith("Demande") || texte.startsWith("Préparation"); }

    /** Mêmes couleurs que le voyant de la page (docs/style.css). */
    private static int couleur(String texte) {
        if (enAttente(texte)) return 0xFFF5B400;
        if (texte.startsWith("Surveillance activée") || texte.startsWith("Surveillance en cours")) return 0xFF12A150;
        if (texte.startsWith("Vu") || texte.startsWith("Déjà vu")) return 0xFF1769E0;
        return 0xFFD92D20;
    }

    private Notification.Builder base(String canal, String texte) {
        Intent ouvrir = new Intent(this, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        return new Notification.Builder(this, canal).setContentTitle("Blink").setContentText(texte)
                .setSmallIcon(getResources().getIdentifier("notification", "drawable", getPackageName()))
                .setColor(couleur(texte)).setVisibility(Notification.VISIBILITY_PUBLIC)
                .setContentIntent(PendingIntent.getActivity(this, 0, ouvrir, PendingIntent.FLAG_IMMUTABLE));
    }

    @Override
    public void onDestroy() {
        enMarche = false;
        synchronized (verrou) { generation++; }
        couper();
        getSystemService(ConnectivityManager.class).unregisterNetworkCallback(reseau);
        if (eveil.isHeld()) eveil.release();
        super.onDestroy();
    }
}
