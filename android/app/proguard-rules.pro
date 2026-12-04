-keepattributes JavascriptInterface
-keepclassmembers class com.jcb80.jellyblitz.MainActivity$RadamBillingBridge {
    @android.webkit.JavascriptInterface <methods>;
}
-keep class com.android.billingclient.** { *; }
