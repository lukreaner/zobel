package moe.sable.push

import android.app.Notification
import android.app.NotificationManager
import android.content.Context
import android.os.Build
import android.service.notification.StatusBarNotification
import android.util.Log

internal object AlertLog {
    private const val TAG = "SableAlert"

    fun submit(context: Context, channel: String, id: Int, notification: Notification): Boolean {
        val manager = context.getSystemService(NotificationManager::class.java)
        val blocked = when {
            !manager.areNotificationsEnabled() -> PushOutcome.NOTIFICATIONS_BLOCKED
            Build.VERSION.SDK_INT >= Build.VERSION_CODES.O &&
                manager.getNotificationChannel(channel)?.importance == NotificationManager.IMPORTANCE_NONE ->
                PushOutcome.CHANNEL_BLOCKED
            else -> null
        }
        if (blocked != null) {
            PushDiagnostics.record(context, blocked)
            return false
        }
        return try {
            manager.notify(id, notification)
            true
        } catch (_: SecurityException) {
            PushDiagnostics.record(context, PushOutcome.NOTIFICATIONS_BLOCKED)
            false
        }
    }

    fun posted(
        context: Context,
        path: String,
        trace: PushTrace,
        notification: Notification,
        quiet: List<String>,
        facts: List<String> = emptyList(),
    ) {
        val manager = context.getSystemService(NotificationManager::class.java)
        val modern = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
        val channel = if (modern) manager.getNotificationChannel(notification.channelId) else null
        val detail = listOf(
            "path=$path",
            "quiet=${quiet.joinToString(",").ifEmpty { "none" }}",
            "onlyAlertOnce=${notification.flags and Notification.FLAG_ONLY_ALERT_ONCE != 0}",
            "groupAlert=${if (modern) notification.groupAlertBehavior else null}",
            "channel=${channel?.id}",
            "importance=${channel?.importance}",
            "sound=${channel?.sound != null}",
            "vibrate=${channel?.shouldVibrate()}",
            "dnd=${manager.currentInterruptionFilter}",
            "enabled=${manager.areNotificationsEnabled()}",
        ).plus(facts).joinToString(" ")
        write(context, PushOutcome.POSTED, trace, detail)
    }

    fun skipped(context: Context, path: String, trace: PushTrace, reason: String) {
        write(context, PushOutcome.REPLAY_DROPPED, trace, "path=$path skipped=$reason")
    }

    fun dismissal(context: Context, outcome: PushOutcome, shown: StatusBarNotification) {
        val extras = shown.notification.extras
        val trace = PushTrace(
            extras.getString(ConversationHistory.ACCOUNT_KEY).orEmpty(),
            extras.getString(ConversationHistory.ROOM_KEY).orEmpty(),
            "",
        )
        write(context, outcome, trace, "dismissal")
    }

    private fun write(context: Context, outcome: PushOutcome, trace: PushTrace, detail: String) {
        Log.i(TAG, "${outcome.name} $detail")
        PushDiagnostics.record(context, outcome, trace, detail)
    }
}
