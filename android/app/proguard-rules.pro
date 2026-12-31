# Keep WebView @JavascriptInterface bridges (e.g. AndroidVoiceBridge) intact under R8 minification
-keepattributes JavascriptInterface
-keepclassmembers class * {
    @android.webkit.JavascriptInterface <methods>;
}
