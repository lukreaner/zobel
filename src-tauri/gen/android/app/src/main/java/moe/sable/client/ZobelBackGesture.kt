package moe.sable.client

import android.os.Handler
import android.os.Looper
import android.webkit.JavascriptInterface
import android.webkit.WebView
import androidx.activity.BackEventCompat
import androidx.activity.ComponentActivity
import androidx.activity.OnBackPressedCallback
import androidx.annotation.Keep
import java.lang.ref.WeakReference
import java.util.Locale

/**
 * Zobel: tells the page about a back gesture while it is still under way (Android 14 and later).
 *
 * The app only heard of a back gesture once it was over, so whatever it closed vanished or slid
 * away on its own after the finger had long let go. With the finger's place handed on as it
 * moves, `src/lib/zobel/motion/back-gesture.ts` lets what is on top follow it: the chat over the
 * list, a thread, a page of the settings.
 *
 * Android tells a gesture to the callback that was registered last. Tauri and the WebView's
 * wrapper register callbacks of their own, and in which order depends on how the app starts, so
 * the one in `MainActivity` cannot count on being asked. This one is registered when the page
 * says it is ready, which is after all of them. Its end does what `MainActivity`'s does: it asks
 * the page, and puts the app in the background if the page has nowhere to go back to.
 */
object ZobelBackGesture {
    private val main = Handler(Looper.getMainLooper())

    /** The activity the callback is registered for. A callback goes with its activity. */
    private var registeredFor: WeakReference<ComponentActivity>? = null

    private var registeredCallback: WeakReference<OnBackPressedCallback>? = null

    // Both callbacks must yield to Android when the page is already at home.
    fun setEnabled(activity: ComponentActivity, enabled: Boolean) {
        if (registeredFor?.get() === activity) registeredCallback?.get()?.isEnabled = enabled
    }

    fun install(activity: ComponentActivity, webView: WebView) {
        webView.addJavascriptInterface(Bridge(activity, webView), "__zobelBackNative")
    }

    @Keep
    private class Bridge(private val activity: ComponentActivity, private val webView: WebView) {
        @JavascriptInterface
        fun ready() {
            main.post { register(activity, webView) }
        }
    }

    private fun register(activity: ComponentActivity, webView: WebView) {
        if (registeredFor?.get() === activity) return
        registeredFor = WeakReference(activity)
        activity.onBackPressedDispatcher.addCallback(
            activity,
            object : OnBackPressedCallback((activity as? MainActivity)?.handlesWebBack ?: true) {
                override fun handleOnBackStarted(backEvent: BackEventCompat) =
                    tell(webView, "start(${place(webView, backEvent)})")

                override fun handleOnBackProgressed(backEvent: BackEventCompat) =
                    tell(webView, "move(${place(webView, backEvent)})")

                override fun handleOnBackCancelled() = tell(webView, "cancel()")

                override fun handleOnBackPressed() {
                    webView.evaluateJavascript(
                        "(typeof window.__sableAndroidBack === 'function' && window.__sableAndroidBack() === true)",
                    ) { consumed ->
                        if (consumed != "true") activity.moveTaskToBack(true)
                    }
                }
            }.also { registeredCallback = WeakReference(it) },
        )
    }

    private fun tell(webView: WebView, call: String) {
        webView.evaluateJavascript(
            "(function(){try{window.__zobelBack&&window.__zobelBack.$call}catch(_){}})()",
            null,
        )
    }

    private fun place(webView: WebView, event: BackEventCompat): String {
        val density = webView.resources.displayMetrics.density
        return String.format(
            Locale.US,
            "%d,%.2f,%.2f,%.4f",
            if (event.swipeEdge == BackEventCompat.EDGE_RIGHT) 1 else 0,
            event.touchX / density,
            event.touchY / density,
            event.progress,
        )
    }
}
