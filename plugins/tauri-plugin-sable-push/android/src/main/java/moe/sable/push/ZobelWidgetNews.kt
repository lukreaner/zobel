package moe.sable.push

import android.content.Context
import android.content.Intent

/**
 * Zobel: tells the widget on the home screen (`tauri-plugin-zobel-home`) of what a push brought
 * while the app is closed. A broadcast to a class by name, as neither plugin is built with the
 * other; without it, nobody hears it.
 */
internal object ZobelWidgetNews {
    private const val RECEIVER = "io.github.lukreaner.zobel.home.NewsReceiver"

    fun message(context: Context, userId: String, roomId: String, name: String, said: String, time: Long) =
        send(context, userId) {
            putExtra("room", roomId).putExtra("name", name).putExtra("said", said).putExtra("time", time)
        }

    fun allRead(context: Context, userId: String) = send(context, userId) { this }

    private fun send(context: Context, userId: String, fill: Intent.() -> Intent) {
        context.sendBroadcast(Intent().setClassName(context, RECEIVER).putExtra("user", userId).fill())
    }
}
