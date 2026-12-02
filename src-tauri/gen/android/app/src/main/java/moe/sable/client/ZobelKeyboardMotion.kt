package moe.sable.client

import android.app.Activity
import android.graphics.Insets
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.util.Log
import android.view.View
import android.view.ViewGroup
import android.view.WindowInsets
import android.view.WindowInsetsAnimation
import android.webkit.JavascriptInterface
import android.webkit.WebView
import androidx.annotation.Keep
import androidx.annotation.RequiresApi
import java.util.Locale

/**
 * Zobel: lets the page move with the keyboard instead of jumping when it opens or closes.
 *
 * The edge-to-edge plugin makes room for the keyboard by padding the view the WebView sits in,
 * and it does so the moment the keyboard starts to move. The WebView is then shorter at once,
 * while the keyboard takes a quarter of a second to arrive: the text field jumps up and waits
 * above a gap. Going down, the field jumps behind a keyboard that is still there.
 *
 * Here the page is told how the keyboard is going to move (from where to where, how long, and
 * the system's own curve as samples), so `src/lib/zobel/motion/keyboard-ride.ts` can move what
 * belongs with it along the same path. For the way up, the WebView is kept at its full height
 * until the keyboard has arrived, with a bottom margin that takes back the plugin's padding;
 * otherwise there would be nothing to draw on where the field comes from.
 *
 * All of it only runs while the page has asked for it (`__zobelKeyboardNative.setEnabled`), and
 * a keyboard that does not report an end lets go of the WebView by itself.
 */
object ZobelKeyboardMotion {
    private const val TAG = "ZobelKeyboard"
    private const val SAMPLES = 24

    /** Longer than any keyboard takes; after this the WebView is let go whatever happened. */
    private const val HOLD_LIMIT_MS = 1200L

    private val main = Handler(Looper.getMainLooper())

    @Volatile private var enabled = false
    private var held = 0
    private var shownHeight = 0
    private var moving = false
    private var release: Runnable? = null

    fun install(activity: Activity, webView: WebView) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.R) return
        runCatching { Api30.install(activity.window.decorView, webView) }.onFailure {
            Log.w(TAG, "Could not follow the keyboard", it)
        }
    }

    @Keep
    private class Bridge(private val webView: WebView) {
        @JavascriptInterface
        fun setEnabled(on: Boolean) {
            enabled = on
            if (!on) main.post { hold(webView, 0) }
        }
    }

    /** Keeps the WebView `pixels` taller than the room its parent leaves it. */
    private fun hold(webView: WebView, pixels: Int) {
        release?.let(main::removeCallbacks)
        release = null
        val params = webView.layoutParams as? ViewGroup.MarginLayoutParams ?: return
        if (pixels > 0) {
            (webView.parent as? ViewGroup)?.clipToPadding = false
            val letGo = Runnable {
                release = null
                moving = false
                hold(webView, 0)
            }
            release = letGo
            main.postDelayed(letGo, HOLD_LIMIT_MS)
        }
        if (held == pixels && params.bottomMargin == -pixels) return
        held = pixels
        params.bottomMargin = -pixels
        webView.layoutParams = params
    }

    private fun tell(webView: WebView, script: String) {
        webView.evaluateJavascript("(function(){try{$script}catch(_){}})()", null)
    }

    @RequiresApi(Build.VERSION_CODES.R)
    private object Api30 {
        fun install(root: View, webView: WebView) {
            val density = webView.resources.displayMetrics.density
            webView.addJavascriptInterface(Bridge(webView), "__zobelKeyboardNative")

            // From WebView 139 on, the WebView shrinks its visual viewport for any keyboard
            // inset it is handed and pans the whole page to keep the field in sight. The
            // plugin already makes room for a keyboard by padding the WebView's parent, so the
            // WebView never has to; while the WebView is held under a rising keyboard (below),
            // it would pan the page on top of what keyboard-ride.ts does, and snap back once
            // the keyboard is up. So the keyboard is taken out of the insets the WebView sees.
            webView.setOnApplyWindowInsetsListener { view, insets ->
                view.onApplyWindowInsets(
                    WindowInsets.Builder(insets).setInsets(WindowInsets.Type.ime(), Insets.NONE).build(),
                )
            }

            fun keyboard(insets: WindowInsets?): Int {
                if (insets == null || !insets.isVisible(WindowInsets.Type.ime())) return 0
                return insets.getInsets(WindowInsets.Type.ime()).bottom
            }

            // Runs before the plugin's own listener further down pads for the keyboard: while a
            // keyboard is on its way up, the WebView keeps the height it has.
            root.setOnApplyWindowInsetsListener { view, insets ->
                val height = keyboard(insets)
                if (enabled && moving && height > shownHeight) hold(webView, height - shownHeight)
                else if (!moving || height <= shownHeight) hold(webView, 0)
                view.onApplyWindowInsets(insets)
            }

            root.setWindowInsetsAnimationCallback(
                object : WindowInsetsAnimation.Callback(DISPATCH_MODE_CONTINUE_ON_SUBTREE) {
                    override fun onPrepare(animation: WindowInsetsAnimation) {
                        if (animation.typeMask and WindowInsets.Type.ime() == 0) return
                        moving = true
                        if (enabled) tell(webView, "window.__zobelKeyboard&&window.__zobelKeyboard.prepare()")
                    }

                    override fun onStart(
                        animation: WindowInsetsAnimation,
                        bounds: WindowInsetsAnimation.Bounds,
                    ): WindowInsetsAnimation.Bounds {
                        if (animation.typeMask and WindowInsets.Type.ime() == 0) return bounds
                        val from = shownHeight
                        val to = keyboard(root.rootWindowInsets)
                        if (!enabled) return bounds
                        val curve = animation.interpolator
                        val duration = if (curve == null) 0L else animation.durationMillis.coerceAtLeast(0L)
                        val samples = (0..SAMPLES).joinToString(",") { step ->
                            val at = step.toFloat() / SAMPLES
                            String.format(Locale.US, "%.4f", curve?.getInterpolation(at) ?: at)
                        }
                        tell(
                            webView,
                            String.format(
                                Locale.US,
                                "window.__zobelKeyboard&&window.__zobelKeyboard.start(%.2f,%.2f,%d,[%s],%s)",
                                from / density,
                                to / density,
                                duration,
                                samples,
                                if (held > 0) "true" else "false",
                            ),
                        )
                        return bounds
                    }

                    override fun onProgress(
                        insets: WindowInsets,
                        running: MutableList<WindowInsetsAnimation>,
                    ): WindowInsets = insets

                    override fun onEnd(animation: WindowInsetsAnimation) {
                        if (animation.typeMask and WindowInsets.Type.ime() == 0) return
                        moving = false
                        shownHeight = keyboard(root.rootWindowInsets)
                        hold(webView, 0)
                        if (enabled) tell(webView, "window.__zobelKeyboard&&window.__zobelKeyboard.end()")
                    }
                },
            )
        }
    }
}
