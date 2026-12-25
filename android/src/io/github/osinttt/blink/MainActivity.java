package io.github.osinttt.blink;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.graphics.Color;
import android.net.Uri;
import android.os.Bundle;
import android.view.WindowInsets;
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
        r.setUserAgentString(r.getUserAgentString() + " BlinkAPK/1");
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
        charger(getIntent());
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        if (codeDe(intent) != null) charger(intent);
    }

    @Override
    protected void onResume() { super.onResume(); web.onResume(); }

    @Override
    protected void onPause() { web.onPause(); super.onPause(); }

    @Override
    protected void onDestroy() { web.destroy(); super.onDestroy(); }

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

    private void ouvrirAilleurs(Uri u) {
        String s = u.getScheme();
        if (!"https".equals(s) && !"ntfy".equals(s)) return;
        try {
            startActivity(new Intent(Intent.ACTION_VIEW, u));
        } catch (ActivityNotFoundException e) {
            if (!"ntfy".equals(s)) return;
            startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse("https://play.google.com/store/apps/details?id=io.heckel.ntfy")));
        }
    }
}
