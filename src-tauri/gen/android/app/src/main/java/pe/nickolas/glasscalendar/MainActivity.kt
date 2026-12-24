package pe.nickolas.glasscalendar

import android.Manifest
import android.content.Intent
import android.os.Build
import android.os.Bundle
import android.provider.Settings
import android.view.View
import android.webkit.JavascriptInterface
import android.webkit.WebView
import androidx.activity.OnBackPressedCallback
import androidx.activity.enableEdgeToEdge
import androidx.core.app.NotificationManagerCompat
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat

/** El otro lado de esto está en src/phone.ts. */
class MainActivity : TauriActivity() {
  @Volatile private var insets = "0,0"
  private var web: WebView? = null

  override fun onCreate(savedInstanceState: Bundle?) {
    enableEdgeToEdge()
    super.onCreate(savedInstanceState)
    if (Build.VERSION.SDK_INT >= 29) window.isNavigationBarContrastEnforced = false

    // El fondo llega hasta los bordes; la app recibe cuánto ocupan la hora y los botones. El teclado sí empuja la pantalla.
    ViewCompat.setOnApplyWindowInsetsListener(findViewById<View>(android.R.id.content)) { view, all ->
      val bars = all.getInsets(WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout())
      val keyboard = all.getInsets(WindowInsetsCompat.Type.ime()).bottom
      view.setPadding(bars.left, 0, bars.right, keyboard)
      val px = resources.displayMetrics.density
      insets = "${bars.top / px},${if (keyboard > 0) 0f else bars.bottom / px}"
      web?.evaluateJavascript("window.glassInsets?.('$insets')", null)
      WindowInsetsCompat.CONSUMED
    }

    onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
      override fun handleOnBackPressed() {
        val page = web ?: return leave()
        page.evaluateJavascript("window.glassBack?.()") { if (it != "true") leave() }
      }
    })
  }

  /** Al volver del permiso o de los ajustes de Android, la pantalla se entera. */
  override fun onResume() {
    super.onResume()
    web?.evaluateJavascript("window.glassNotify?.()", null)
  }

  /** Android solo deja preguntar un par de veces; después el permiso se cambia en sus ajustes. */
  private fun mayAsk() = Build.VERSION.SDK_INT >= 33 &&
    (shouldShowRequestPermissionRationale(Manifest.permission.POST_NOTIFICATIONS) || !getPreferences(MODE_PRIVATE).getBoolean("asked", false))

  /** Sale sin cerrar la app, así al volver abre al instante. */
  private fun leave() { moveTaskToBack(true) }

  override fun onWebViewCreate(webView: WebView) {
    web = webView
    webView.addJavascriptInterface(Bridge(), "Glass")
  }

  inner class Bridge {
    @JavascriptInterface fun insets(): String = insets

    /** Con tema oscuro, la hora y la batería van en blanco. */
    @JavascriptInterface fun bars(dark: Boolean) = runOnUiThread {
      WindowCompat.getInsetsController(window, window.decorView).run {
        isAppearanceLightStatusBars = !dark
        isAppearanceLightNavigationBars = !dark
      }
    }

    @JavascriptInterface fun remind(plan: String) = Reminders.set(this@MainActivity, plan)

    @JavascriptInterface fun notifyState(): String =
      if (NotificationManagerCompat.from(this@MainActivity).areNotificationsEnabled()) "on" else if (mayAsk()) "ask" else "off"

    @JavascriptInterface fun askNotify() = runOnUiThread {
      if (mayAsk()) {
        getPreferences(MODE_PRIVATE).edit().putBoolean("asked", true).apply()
        requestPermissions(arrayOf(Manifest.permission.POST_NOTIFICATIONS), 1)
      } else startActivity(
        if (Build.VERSION.SDK_INT >= 26) Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, packageName)
        else Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, android.net.Uri.parse("package:$packageName")),
      )
    }

    @JavascriptInterface fun tryNotify() = Reminders.show(this@MainActivity, 1, "Así te avisaré 💙", "Los recordatorios están funcionando.")

    @JavascriptInterface fun share(text: String) = runOnUiThread {
      startActivity(Intent.createChooser(Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, text), null))
    }
  }
}
