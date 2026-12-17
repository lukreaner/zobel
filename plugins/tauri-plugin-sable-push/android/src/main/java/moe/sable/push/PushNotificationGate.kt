package moe.sable.push

import android.content.Context
import java.util.UUID

internal object PushNotificationGate {
    private fun preferences(context: Context) =
        context.getSharedPreferences("push-dismissals", Context.MODE_PRIVATE)

    @Synchronized
    fun revision(context: Context, id: Int, userId: String = ""): String {
        val preferences = preferences(context)
        val account = preferences.getString("account:$userId", "")
        return "$account${preferences.getString("all", "")}:${preferences.getString(id.toString(), "")}"
    }

    @Synchronized
    fun post(context: Context, id: Int, revision: String, userId: String = "", action: () -> Unit) {
        if (revision(context, id, userId) == revision) action()
        else PushDiagnostics.record(context, PushOutcome.SUPERSEDED)
    }

    @Synchronized
    fun dismissAccount(context: Context, userId: String, action: () -> Unit) {
        // The account may have queued pushes even when no room is visible yet.
        preferences(context).edit().putString("account:$userId", UUID.randomUUID().toString()).apply()
        action()
    }

    @Synchronized
    fun dismiss(context: Context, id: Int?, action: () -> Unit) {
        val editor = preferences(context).edit()
        if (id == null) editor.clear()
        editor.putString(id?.toString() ?: "all", UUID.randomUUID().toString()).apply()
        action()
    }
}
