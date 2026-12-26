package io.github.osinttt.blink;

import org.json.JSONException;
import org.json.JSONObject;

import java.io.BufferedReader;
import java.io.IOException;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;

/** Échanges avec ntfy.sh. Format des canaux et des commandes limité ici, liste fixe côté PC. */
final class Ntfy {
    private static final String SERVEUR = "https://ntfy.sh/";

    private Ntfy() { }

    static boolean canalValide(String c) { return c != null && c.matches("[A-Za-z0-9_-]{32,64}"); }

    static boolean commandeValide(String c) { return c != null && c.matches("[a-z]{2,10}(:[0-9a-f]{1,32})?"); }

    /** Renvoie l'heure du serveur à l'envoi, en secondes, ou 0 en cas d'échec. */
    static long poster(String canal, String commande) {
        if (!canalValide(canal) || !commandeValide(commande)) return 0;
        HttpURLConnection c = null;
        try {
            c = (HttpURLConnection) new URL(SERVEUR + canal).openConnection();
            c.setConnectTimeout(10000);
            c.setReadTimeout(10000);
            c.setRequestMethod("POST");
            c.setDoOutput(true);
            try (OutputStream s = c.getOutputStream()) { s.write(commande.getBytes(StandardCharsets.UTF_8)); }
            if (c.getResponseCode() != 200) return 0;
            try (BufferedReader r = lecteur(c)) { return new JSONObject(r.readLine()).getLong("time"); }
        } catch (IOException | JSONException | RuntimeException e) {
            return 0;
        } finally {
            if (c != null) c.disconnect();
        }
    }

    /** Flux continu. ntfy envoie un signal toutes les 45 s : sans rien pendant 90 s, la connexion est morte. */
    static HttpURLConnection ouvrirFlux(String canal, String depuis) throws IOException {
        HttpURLConnection c = (HttpURLConnection) new URL(SERVEUR + canal + "/json?since=" + depuis).openConnection();
        c.setConnectTimeout(15000);
        c.setReadTimeout(90000);
        return c;
    }

    static BufferedReader lecteur(HttpURLConnection c) throws IOException {
        return new BufferedReader(new InputStreamReader(c.getInputStream(), StandardCharsets.UTF_8));
    }
}
