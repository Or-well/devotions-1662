package io.github.orwell.devotions1662

import android.graphics.Color
import android.os.Bundle
import android.view.WindowManager
import android.webkit.JavascriptInterface
import android.webkit.WebView
import androidx.activity.OnBackPressedCallback
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsControllerCompat

class MainActivity : TauriActivity() {
  private var webViewRef: WebView? = null

  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    WindowCompat.setDecorFitsSystemWindows(window, false)

    // Route Android gesture/hardware Back button into the WebView stack handler
    onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
      override fun handleOnBackPressed() {
        val wv = webViewRef
        if (wv != null) {
          wv.evaluateJavascript("window.__DEVOTIONS_ON_BACK__ ? window.__DEVOTIONS_ON_BACK__() : 'EXIT'") { res ->
            if (res == "\"EXIT\"" || res == "null") {
              finish()
            }
          }
        } else {
          finish()
        }
      }
    })
  }

  override fun onWebViewCreate(webView: WebView) {
    super.onWebViewCreate(webView)
    webViewRef = webView
    webView.addJavascriptInterface(AndroidBridge(), "DevotionsAndroid")
  }

  override fun onPause() {
    super.onPause()
    // Automatically release KEEP_SCREEN_ON when backgrounded (Section 7.2.5)
    window.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
  }

  inner class AndroidBridge {
    @JavascriptInterface
    fun setKeepScreenOn(enabled: Boolean) {
      runOnUiThread {
        if (enabled) {
          window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        } else {
          window.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        }
      }
    }

    @JavascriptInterface
    fun syncSystemBars(bgHex: String, darkIcons: Boolean) {
      runOnUiThread {
        try {
          val color = Color.parseColor(bgHex)
          window.statusBarColor = color
          window.navigationBarColor = color
          val controller = WindowInsetsControllerCompat(window, window.decorView)
          controller.isAppearanceLightStatusBars = darkIcons
          controller.isAppearanceLightNavigationBars = darkIcons
        } catch (_: Throwable) {
        }
      }
    }
  }
}
