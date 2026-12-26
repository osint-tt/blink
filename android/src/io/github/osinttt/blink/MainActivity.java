package io.github.osinttt.blink;

import android.Manifest;
import android.app.Activity;
import android.app.NotificationManager;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.PowerManager;
import android.provider.Settings;
import android.webkit.JavascriptInterface;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;

/** Coquille : affiche la page hébergée. Une modification de la page n'exige donc pas de nouvel APK. */
public class MainActivity extends Activity {
    private static final String PAGE = "https://osint-tt.github.io/blink/";
    private WebView web;
    private boolean dejaDemande;
    private volatile String nom = "";

    @Override
    protected void onCreate(Bundle etat) {
        super.onCreate(etat);
        FrameLayout cadre = new FrameLayout(this);
        cadre.setBackgroundColor(Color.WHITE);
        web = new WebView(this);
        cadre.addView(web);
        cadre.setOnApplyWindowInsetsListener((v, i) -> {
            v.setPadding(i.getSystemWindowInsetLeft(), i.getSystemWindowInsetTop(),
                    i.getSystemWindowInsetRight(), i.getSystemWindowInsetBottom());
            return i.consumeSystemWindowInsets();
        });
        setContentView(cadre);

        WebSettings r = web.getSettings();
        r.setJavaScriptEnabled(true);
        r.setDomStorageEnabled(true);
        r.setAllowFileAccess(false);
        r.setAllowContentAccess(false);
        r.setCacheMode(WebSettings.LOAD_NO_CACHE);
        r.setUserAgentString(r.getUserAgentString() + " BlinkAPK/2");
        web.addJavascriptInterface(new Natif(), "BlinkNatif");
        web.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest q) {
                if (q.getUrl().toString().startsWith(PAGE)) return false;
                ouvrirAilleurs(q.getUrl());
                return true;
            }

            @Override
            public void onReceivedError(WebView v, WebResourceRequest q, WebResourceError e) {
                if (!q.isForMainFrame()) return;
                v.loadDataWithBaseURL(null, "<meta name=viewport content='width=device-width'><body style='font:20px sans-serif;padding:24px'>"
                        + "<h1>Blink</h1><p>Page inaccessible. V&eacute;rifie ta connexion.</p><p><a style='color:#000' href='" + PAGE + "'>R&eacute;essayer</a></p>",
                        "text/html", "utf-8", null);
            }
        });
        Veille.retour = this::repondre;
        charger(getIntent());
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        if (codeDe(intent) != null) charger(intent);
    }

    @Override
    protected void onResume() {
        super.onResume();
        web.onResume();
        web.evaluateJavascript("window.blinkAutorisations&&blinkAutorisations()", null);
        try { Veille.reprendre(this); } catch (RuntimeException e) { /* réessayé à la prochaine ouverture */ }
    }

    @Override
    protected void onPause() { web.onPause(); super.onPause(); }

    @Override
    protected void onDestroy() { Veille.retour = null; web.destroy(); super.onDestroy(); }

    private static String codeDe(Intent intent) {
        Uri u = intent == null ? null : intent.getData();
        String code = u == null || !"blink".equals(u.getScheme()) ? null : u.getLastPathSegment();
        return code != null && code.matches("[A-Za-z0-9_=-]{40,600}") ? code : null;
    }

    private void charger(Intent intent) {
        String code = codeDe(intent);
        // Le paramètre force un vrai rechargement : changer seulement la partie après # ne suffit pas.
        web.loadUrl(code == null ? PAGE : PAGE + "?n=" + System.currentTimeMillis() + "#code=" + code);
    }

    private void repondre(int numero, boolean ok) {
        runOnUiThread(() -> { if (!isDestroyed()) web.evaluateJavascript("blinkReponse(" + numero + "," + ok + ")", null); });
    }

    /** ntfy refuse les envois venant d'une page web : c'est l'app qui envoie, et qui écoute pendant une surveillance. */
    private final class Natif {
        @JavascriptInterface
        public void envoyer(String canal, String commande, int numero) {
            new Thread(() -> repondre(numero, Ntfy.poster(canal, commande) > 0)).start();
        }

        /** Permet à la page de proposer une mise à jour. À augmenter à chaque nouvel APK. */
        @JavascriptInterface
        public int version() { return 6; }

        /** Pseudo à afficher dans les notifications de la prochaine surveillance. Il ne quitte pas le téléphone. */
        @JavascriptInterface
        public void nommer(String pseudo) {
            nom = pseudo != null && pseudo.matches("[A-Za-z0-9._]{1,30}") ? pseudo : "";
        }

        /** Envoie la commande puis écoute les alertes jusqu'à la fin de la surveillance. */
        @JavascriptInterface
        public void surveiller(String alertes, String commandes, String commande, int numero) {
            boolean ok = Ntfy.canalValide(alertes) && Ntfy.canalValide(commandes) && Ntfy.commandeValide(commande);
            runOnUiThread(() -> {
                try {
                    if (!ok) throw new IllegalArgumentException();
                    Veille.lancer(MainActivity.this, alertes, commandes, commande, nom, numero);
                } catch (RuntimeException e) {
                    repondre(numero, false);
                }
            });
        }

        /** Ce qu'il reste à autoriser : "notifications", "batterie" ou "". */
        @JavascriptInterface
        public String manque() { return MainActivity.this.manque(); }

        @JavascriptInterface
        public boolean xiaomi() { return "xiaomi".equalsIgnoreCase(Build.MANUFACTURER); }

        @JavascriptInterface
        public void autoriser() { runOnUiThread(MainActivity.this::autoriser); }

        @JavascriptInterface
        public void demarrageAuto() {
            runOnUiThread(() -> {
                if (!essayer(new Intent().setClassName("com.miui.securitycenter", "com.miui.permcenter.autostart.AutoStartManagementActivity"))) {
                    essayer(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:" + getPackageName())));
                }
            });
        }
    }

    private String manque() {
        if (!getSystemService(NotificationManager.class).areNotificationsEnabled()) return "notifications";
        return getSystemService(PowerManager.class).isIgnoringBatteryOptimizations(getPackageName()) ? "" : "batterie";
    }

    private void autoriser() {
        String m = manque();
        if (m.equals("batterie")) {
            essayer(new Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, Uri.parse("package:" + getPackageName())));
        } else if (Build.VERSION.SDK_INT >= 33 && !m.isEmpty() && !dejaDemande) {
            dejaDemande = true;
            requestPermissions(new String[] {Manifest.permission.POST_NOTIFICATIONS}, 1);
        } else {
            essayer(new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, getPackageName()));
        }
    }

    @Override
    public void onRequestPermissionsResult(int code, String[] noms, int[] reponses) {
        web.evaluateJavascript("window.blinkAutorisations&&blinkAutorisations()", null);
    }

    private boolean essayer(Intent i) {
        try { startActivity(i); return true; } catch (ActivityNotFoundException | SecurityException e) { return false; }
    }

    private void ouvrirAilleurs(Uri u) {
        String s = u.getScheme();
        if ("https".equals(s)) essayer(new Intent(Intent.ACTION_VIEW, u));
    }
}
