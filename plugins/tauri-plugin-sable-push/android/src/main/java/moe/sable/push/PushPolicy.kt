package moe.sable.push

import android.content.Context
import org.json.JSONObject

internal class PushPolicy(context: Context) {
    private val prefs = context.getSharedPreferences("sable-push", Context.MODE_PRIVATE)

    var notificationsEnabled: Boolean
        get() = prefs.getBoolean("enabled", true)
        set(value) = prefs.edit().putBoolean("enabled", value).apply()

    var showNames: Boolean
        get() = prefs.getBoolean("show-names", true)
        set(value) = prefs.edit().putBoolean("show-names", value).apply()

    var showContent: Boolean
        get() = prefs.getBoolean("show-content", false)
        set(value) = prefs.edit().putBoolean("show-content", value).apply()

    var showEncryptedContent: Boolean
        get() = prefs.getBoolean("show-encrypted", false)
        set(value) = prefs.edit().putBoolean("show-encrypted", value).apply()

    var notificationSounds: Boolean
        get() = prefs.getBoolean("sounds", true)
        set(value) = prefs.edit().putBoolean("sounds", value).apply()

    var mutedRoomTags: Set<String>
        get() = prefs.getStringSet("muted-room-tags", emptySet()).orEmpty()
        set(value) = prefs.edit().putStringSet("muted-room-tags", value).apply()

    var notifyOnce: Boolean
        get() = prefs.getBoolean("notify-once", true)
        set(value) = prefs.edit().putBoolean("notify-once", value).apply()

    var clearOnRead: Boolean
        get() = prefs.getBoolean("clear-on-read", true)
        set(value) = prefs.edit().putBoolean("clear-on-read", value).apply()

    var privateReceipts: Boolean
        get() = prefs.getBoolean("private-receipts", false)
        set(value) = prefs.edit().putBoolean("private-receipts", value).apply()

    var quietWhenActiveElsewhere: Boolean
        get() = prefs.getBoolean("quiet-when-active-elsewhere", false)
        set(value) = prefs.edit().putBoolean("quiet-when-active-elsewhere", value).apply()

    var inAppBanners: Boolean
        get() = prefs.getBoolean("in-app-banners", false)
        set(value) = prefs.edit().putBoolean("in-app-banners", value).apply()

    var syncOnPush: Boolean
        get() = prefs.getBoolean("sync-on-push", false)
        set(value) = prefs.edit().putBoolean("sync-on-push", value).apply()

    var accounts: Map<String, String>
        get() = runCatching {
            val stored = JSONObject(prefs.getString("accounts", "{}") ?: "{}")
            stored.keys().asSequence()
                .associateWith { stored.optString(it) }
                .filterValues { it.isNotEmpty() }
        }.getOrDefault(emptyMap())
        set(value) {
            val editor = prefs.edit().putString("accounts", JSONObject(value).toString())
            for (owner in accounts.keys - value.keys) {
                editor.remove("quiet:$owner").remove("quiet-calls:$owner")
            }
            editor.apply()
        }

    fun setQuietRules(owner: String, rules: String) {
        if (owner.isBlank()) return
        val count = runCatching { JSONObject(rules).getJSONArray("rules").length() }.getOrNull() ?: return
        val editor = prefs.edit()
        if (count == 0) editor.remove("quiet:$owner").remove("quiet-calls:$owner")
        else editor.putString("quiet:$owner", rules)
        editor.apply()
    }

    // Called inside PushNotificationGate.post, which serializes concurrent deliveries.
    fun quiet(notification: JSONObject, direct: Boolean, call: JSONObject? = null): Boolean {
        val owner = notification.optString("user_id")
        val data = prefs.getString("quiet:$owner", null) ?: return false
        return runCatching {
            ZobelQuiet.muted(JSONObject(data), notification, direct, call) { rule, sender, event, now ->
                val key = "quiet-calls:$owner"
                val history = JSONObject(prefs.getString(key, "{}") ?: "{}")
                val blocked = ZobelQuiet.repeatBlocked(history, rule, sender, event, now)
                prefs.edit().putString(key, history.toString()).apply()
                blocked
            }
        }.getOrDefault(false)
    }

    fun deviceIdFor(userId: String): String? = if (userId.isEmpty()) null else accounts[userId]

    fun knowsAnyAccount(): Boolean = accounts.isNotEmpty()

    fun soleAccount(): String? = accounts.keys.singleOrNull()
}
