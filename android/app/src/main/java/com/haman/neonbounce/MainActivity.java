package com.haman.neonbounce;

import android.annotation.SuppressLint;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import androidx.activity.OnBackPressedCallback;
import androidx.annotation.NonNull;
import androidx.appcompat.app.AppCompatActivity;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import androidx.webkit.WebViewAssetLoader;
import androidx.webkit.WebViewClientCompat;
import com.android.billingclient.api.AcknowledgePurchaseParams;
import com.android.billingclient.api.BillingClient;
import com.android.billingclient.api.BillingClientStateListener;
import com.android.billingclient.api.BillingFlowParams;
import com.android.billingclient.api.BillingResult;
import com.android.billingclient.api.ConsumeParams;
import com.android.billingclient.api.PendingPurchasesParams;
import com.android.billingclient.api.ProductDetails;
import com.android.billingclient.api.Purchase;
import com.android.billingclient.api.PurchasesUpdatedListener;
import com.android.billingclient.api.QueryProductDetailsParams;
import com.android.billingclient.api.QueryPurchasesParams;
import com.google.android.gms.ads.AdRequest;
import com.google.android.gms.ads.AdSize;
import com.google.android.gms.ads.AdView;
import com.google.android.gms.ads.MobileAds;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

public class MainActivity extends AppCompatActivity implements PurchasesUpdatedListener {
    private WebView webView;
    private FrameLayout bannerContainer;
    private AdView bannerAdView;
    private BillingClient billingClient;
    private final Map<String, ProductDetails> livePlayProducts = new HashMap<>();
    private String pendingSku = null;

    private static final List<String> ALL_SKUS = Arrays.asList(
        "nb_remove_ads_forever",
        "nb_concert_stage_pack",
        "nb_season_pass_s1",
        "nb_vip_pass_forever",
        "nb_emergency_pack_1200",
        "nb_gems_200",
        "nb_gems_750",
        "nb_gems_2000",
        "nb_gems_5000"
    );

    private static final Set<String> CONSUMABLE_SKUS = new HashSet<>(Arrays.asList(
        "nb_emergency_pack_1200",
        "nb_gems_200",
        "nb_gems_750",
        "nb_gems_2000",
        "nb_gems_5000"
    ));

    public class AndroidBillingBridge {
        @JavascriptInterface
        public boolean hasLiveProduct(String sku) {
            synchronized (livePlayProducts) {
                return billingClient != null && billingClient.isReady() && livePlayProducts.containsKey(sku);
            }
        }

        @JavascriptInterface
        public boolean launchPlayPurchase(String sku) {
            final ProductDetails details;
            synchronized (livePlayProducts) {
                details = livePlayProducts.get(sku);
            }
            if (billingClient == null || !billingClient.isReady() || details == null) {
                return false;
            }
            pendingSku = sku;
            runOnUiThread(() -> {
                BillingFlowParams.ProductDetailsParams pdp =
                    BillingFlowParams.ProductDetailsParams.newBuilder()
                        .setProductDetails(details)
                        .build();
                BillingFlowParams flowParams =
                    BillingFlowParams.newBuilder()
                        .setProductDetailsParamsList(Collections.singletonList(pdp))
                        .build();
                BillingResult res = billingClient.launchBillingFlow(MainActivity.this, flowParams);
                if (res.getResponseCode() != BillingClient.BillingResponseCode.OK) {
                    notifyJsBillingResult(sku, false);
                }
            });
            return true;
        }
    }

    public class AndroidAdsBridge {
        @JavascriptInterface
        public void setBannerVisible(boolean visible) {
            runOnUiThread(() -> {
                if (bannerContainer != null) {
                    bannerContainer.setVisibility(visible ? View.VISIBLE : View.GONE);
                }
            });
        }
    }

    @SuppressLint("SetJavaScriptEnabled")
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            WindowManager.LayoutParams lp = getWindow().getAttributes();
            lp.layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
            getWindow().setAttributes(lp);
        }

        LinearLayout rootLayout = new LinearLayout(this);
        rootLayout.setOrientation(LinearLayout.VERTICAL);
        rootLayout.setBackgroundColor(Color.parseColor("#040714"));

        webView = new WebView(this);
        webView.setBackgroundColor(Color.parseColor("#040714"));
        webView.setOverScrollMode(View.OVER_SCROLL_NEVER);
        webView.setLayerType(View.LAYER_TYPE_HARDWARE, null);

        LinearLayout.LayoutParams webParams = new LinearLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT,
            0,
            1.0f
        );
        rootLayout.addView(webView, webParams);

        bannerContainer = new FrameLayout(this);
        bannerContainer.setBackgroundColor(Color.parseColor("#040714"));
        bannerContainer.setVisibility(View.VISIBLE);
        LinearLayout.LayoutParams adParams = new LinearLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT,
            ViewGroup.LayoutParams.WRAP_CONTENT
        );
        rootLayout.addView(bannerContainer, adParams);

        WebSettings ws = webView.getSettings();
        ws.setJavaScriptEnabled(true);
        ws.setDomStorageEnabled(true);
        ws.setDatabaseEnabled(true);
        ws.setMediaPlaybackRequiresUserGesture(false);
        ws.setAllowFileAccess(false);
        ws.setAllowContentAccess(false);
        ws.setSupportZoom(false);
        ws.setBuiltInZoomControls(false);
        ws.setDisplayZoomControls(false);

        final WebViewAssetLoader assetLoader = new WebViewAssetLoader.Builder()
            .addPathHandler("/", new WebViewAssetLoader.AssetsPathHandler(this))
            .build();

        webView.setWebViewClient(new WebViewClientCompat() {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                Uri url = request.getUrl();
                if (url != null && "appassets.androidplatform.net".equals(url.getHost())) {
                    String path = url.getPath();
                    if (path == null || path.isEmpty() || "/".equals(path)) {
                        url = Uri.parse("https://appassets.androidplatform.net/index.html");
                    }
                    return assetLoader.shouldInterceptRequest(url);
                }
                return super.shouldInterceptRequest(view, request);
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                super.onPageFinished(view, url);
                restoreOwnedPurchases();
            }
        });
        webView.setWebChromeClient(new WebChromeClient());
        webView.addJavascriptInterface(new AndroidBillingBridge(), "AndroidBilling");
        webView.addJavascriptInterface(new AndroidAdsBridge(), "AndroidAds");

        setContentView(rootLayout);
        applyImmersiveFullscreen();
        initAdMobBanner();
        initBillingClient();

        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                if (webView != null && webView.canGoBack()) {
                    webView.goBack();
                } else {
                    setEnabled(false);
                    getOnBackPressedDispatcher().onBackPressed();
                }
            }
        });

        webView.loadUrl("https://appassets.androidplatform.net/index.html");
    }

    private void initAdMobBanner() {
        try {
            MobileAds.initialize(this, initializationStatus -> {});
            bannerAdView = new AdView(this);
            bannerAdView.setAdSize(AdSize.BANNER);
            bannerAdView.setAdUnitId(getString(R.string.admob_banner_unit_id));
            FrameLayout.LayoutParams lp = new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT,
                ViewGroup.LayoutParams.WRAP_CONTENT,
                Gravity.CENTER_HORIZONTAL
            );
            bannerContainer.addView(bannerAdView, lp);
            bannerAdView.loadAd(new AdRequest.Builder().build());
        } catch (Exception ignored) {
            if (bannerContainer != null) bannerContainer.setVisibility(View.GONE);
        }
    }

    private void initBillingClient() {
        billingClient = BillingClient.newBuilder(this)
            .setListener(this)
            .enablePendingPurchases(
                PendingPurchasesParams.newBuilder().enableOneTimeProducts().build()
            )
            .enableAutoServiceReconnection()
            .build();

        billingClient.startConnection(new BillingClientStateListener() {
            @Override
            public void onBillingSetupFinished(@NonNull BillingResult billingResult) {
                if (billingResult.getResponseCode() == BillingClient.BillingResponseCode.OK) {
                    queryStoreProducts();
                    restoreOwnedPurchases();
                }
            }

            @Override
            public void onBillingServiceDisconnected() {
            }
        });
    }

    private void queryStoreProducts() {
        if (billingClient == null || !billingClient.isReady()) return;
        List<QueryProductDetailsParams.Product> productList = new ArrayList<>();
        for (String sku : ALL_SKUS) {
            productList.add(
                QueryProductDetailsParams.Product.newBuilder()
                    .setProductId(sku)
                    .setProductType(BillingClient.ProductType.INAPP)
                    .build()
            );
        }
        QueryProductDetailsParams params = QueryProductDetailsParams.newBuilder()
            .setProductList(productList)
            .build();
        billingClient.queryProductDetailsAsync(params, (result, queryResult) -> {
            List<ProductDetails> detailsList = queryResult != null ? queryResult.getProductDetailsList() : null;
            if (result.getResponseCode() == BillingClient.BillingResponseCode.OK && detailsList != null) {
                synchronized (livePlayProducts) {
                    livePlayProducts.clear();
                    for (ProductDetails d : detailsList) {
                        livePlayProducts.put(d.getProductId(), d);
                    }
                }
            }
        });
    }

    private void restoreOwnedPurchases() {
        if (billingClient == null || !billingClient.isReady()) return;
        billingClient.queryPurchasesAsync(
            QueryPurchasesParams.newBuilder().setProductType(BillingClient.ProductType.INAPP).build(),
            (result, purchases) -> {
                if (result.getResponseCode() == BillingClient.BillingResponseCode.OK && purchases != null) {
                    for (Purchase p : purchases) {
                        if (p.getPurchaseState() == Purchase.PurchaseState.PURCHASED) {
                            handleVerifiedPurchase(p, true);
                        }
                    }
                }
            }
        );
    }

    @Override
    public void onPurchasesUpdated(@NonNull BillingResult billingResult, List<Purchase> purchases) {
        if (billingResult.getResponseCode() == BillingClient.BillingResponseCode.OK && purchases != null) {
            for (Purchase p : purchases) {
                if (p.getPurchaseState() == Purchase.PurchaseState.PURCHASED) {
                    handleVerifiedPurchase(p, false);
                }
            }
        } else if (pendingSku != null) {
            String failedSku = pendingSku;
            pendingSku = null;
            notifyJsBillingResult(failedSku, false);
        }
    }

    private void handleVerifiedPurchase(Purchase purchase, boolean isRestore) {
        if (billingClient == null) return;
        for (String sku : purchase.getProducts()) {
            if (CONSUMABLE_SKUS.contains(sku)) {
                ConsumeParams cp = ConsumeParams.newBuilder()
                    .setPurchaseToken(purchase.getPurchaseToken())
                    .build();
                billingClient.consumeAsync(cp, (res, token) -> notifyJsBillingResult(sku, true, isRestore));
            } else if (!purchase.isAcknowledged()) {
                AcknowledgePurchaseParams ap = AcknowledgePurchaseParams.newBuilder()
                    .setPurchaseToken(purchase.getPurchaseToken())
                    .build();
                billingClient.acknowledgePurchase(ap, res -> notifyJsBillingResult(sku, true, isRestore));
            } else {
                notifyJsBillingResult(sku, true, isRestore);
            }
        }
    }

    private void notifyJsBillingResult(final String sku, final boolean ok) {
        notifyJsBillingResult(sku, ok, false);
    }

    private void notifyJsBillingResult(final String sku, final boolean ok, final boolean isRestore) {
        final String safeSku = sku.replace("'", "");
        final String eventName = isRestore ? "pulse-billing-restore" : "pulse-billing-result";
        if (sku.equals(pendingSku)) pendingSku = null;
        runOnUiThread(() -> {
            if (webView != null) {
                webView.evaluateJavascript(
                    "window.dispatchEvent(new CustomEvent('" + eventName + "', { detail: { sku: '" + safeSku + "', ok: " + ok + " } }));",
                    null
                );
            }
        });
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (bannerAdView != null) bannerAdView.resume();
        if (webView != null) webView.onResume();
        applyImmersiveFullscreen();
    }

    @Override
    protected void onPause() {
        if (bannerAdView != null) bannerAdView.pause();
        if (webView != null) webView.onPause();
        super.onPause();
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) applyImmersiveFullscreen();
    }

    private void applyImmersiveFullscreen() {
        WindowCompat.setDecorFitsSystemWindows(getWindow(), false);
        View decor = getWindow().getDecorView();
        WindowInsetsControllerCompat controller = WindowCompat.getInsetsController(getWindow(), decor);
        if (controller != null) {
            controller.hide(WindowInsetsCompat.Type.statusBars() | WindowInsetsCompat.Type.navigationBars());
            controller.setSystemBarsBehavior(WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
        }
    }

    @Override
    protected void onDestroy() {
        if (bannerAdView != null) {
            bannerAdView.destroy();
            bannerAdView = null;
        }
        if (billingClient != null) {
            try { billingClient.endConnection(); } catch (Exception ignored) {}
        }
        if (webView != null) {
            webView.destroy();
            webView = null;
        }
        super.onDestroy();
    }
}
