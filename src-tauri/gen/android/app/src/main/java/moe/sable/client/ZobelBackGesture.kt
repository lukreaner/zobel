package moe.sable.client

import android.webkit.WebView
import androidx.activity.BackEventCompat
import java.util.Locale

/**
 * Zobel: tells the page about a back gesture while it is still under way (Android 14 and later).
 *
 * The app only heard of a back gesture once it was over, so whatever it closed vanished or slid
 * away on its own after the finger had long let go. With the finger's place handed on as it
 * moves, `src/lib/zobel/motion/back-gesture.ts` lets what is on top follow it: the chat over the
 * list, a thread, a page of the settings, a sheet. The gesture's end still goes the way it always
 * has, through `handleOnBackPressed` in `MainActivity`.
 */
object ZobelBackGesture {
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

    fun started(webView: WebView, event: BackEventCompat) = tell(webView, "start(${place(webView, event)})")

    fun progressed(webView: WebView, event: BackEventCompat) = tell(webView, "move(${place(webView, event)})")

    fun cancelled(webView: WebView) = tell(webView, "cancel()")
}
