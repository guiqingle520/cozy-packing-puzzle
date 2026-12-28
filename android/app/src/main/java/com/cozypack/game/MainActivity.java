package com.cozypack.game;

import android.os.Bundle;
import android.webkit.WebView;
import androidx.activity.EdgeToEdge;
import androidx.activity.OnBackPressedCallback;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    private OnBackPressedCallback backCallback;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        registerPlugin(CozyUpdatePlugin.class);
        registerPlugin(CozyBackupPlugin.class);
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);

        backCallback = new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                WebView webView = getBridge() != null ? getBridge().getWebView() : null;
                if (webView != null) {
                    webView.evaluateJavascript(
                        "(function(){ try { return (window.__cozyHandleBack && window.__cozyHandleBack()) ? 'handled' : 'exit'; } catch(e) { return 'exit'; } })()",
                        result -> {
                            if (isFinishing() || isDestroyed()) {
                                return;
                            }
                            if (result == null || !result.contains("handled")) {
                                setEnabled(false);
                                getOnBackPressedDispatcher().onBackPressed();
                            }
                        }
                    );
                } else {
                    setEnabled(false);
                    getOnBackPressedDispatcher().onBackPressed();
                }
            }
        };
        getOnBackPressedDispatcher().addCallback(this, backCallback);
    }

    @Override
    public void onResume() {
        super.onResume();
        if (backCallback != null) {
            backCallback.setEnabled(true);
        }
    }
}
