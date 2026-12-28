package moe.sable.push

import org.json.JSONArray
import org.json.JSONObject
import java.security.MessageDigest
import java.util.Calendar

/** Mirrors notifications/quiet.ts while the app is suspended or stopped. */
internal object ZobelQuiet {
    const val MENTION = "moe.sable.mention"
    private const val REPEAT_MS = 180_000L

    private fun JSONArray?.containsString(value: String): Boolean =
        this != null && (0 until length()).any { optString(it) == value }

    fun mentions(event: JSONObject, owner: String): Boolean {
        if (event.optBoolean(MENTION)) return true
        val mentions = event.optJSONObject("content")?.optJSONObject("m.mentions")
        if (mentions?.optBoolean("room") == true || mentions?.optJSONArray("user_ids").containsString(owner)) return true
        val devices = event.optJSONArray("devices") ?: return false
        return (0 until devices.length()).any {
            devices.optJSONObject(it)?.optJSONObject("tweaks")?.optBoolean("highlight") == true
        }
    }

    private fun scheduled(profile: JSONObject, now: Calendar): Boolean {
        if (!profile.optBoolean("scheduled")) return false
        val days = profile.optJSONArray("days") ?: return false
        val today = now.get(Calendar.DAY_OF_WEEK) - Calendar.SUNDAY
        val time = now.get(Calendar.HOUR_OF_DAY).toString().padStart(2, '0') + ":" +
            now.get(Calendar.MINUTE).toString().padStart(2, '0')
        // End is exclusive. Equal endpoints denote a 24-hour interval
        // beginning on the selected weekday, even across a clock change.
        val from = profile.getString("from")
        val until = profile.getString("until")
        val day = when {
            from < until -> if (time >= from && time < until) today else return false
            time >= from -> today
            time < until -> (today + 6) % 7
            else -> return false
        }
        return (0 until days.length()).any { days.optInt(it, -1) == day }
    }

    private fun active(data: JSONObject, now: Calendar): JSONObject? {
        val rules = data.optJSONArray("rules") ?: return null
        val override = data.optJSONObject("override")?.takeIf { it.optLong("until") > now.timeInMillis }
        if (override != null && override.optString("id").isEmpty()) return null
        for (i in 0 until rules.length()) {
            val rule = rules.optJSONObject(i) ?: continue
            if (override != null) {
                if (rule.optString("id") == override.optString("id")) return rule
            } else if (scheduled(rule.getJSONObject("profile"), now)) return rule
        }
        return null
    }

    fun muted(
        data: JSONObject,
        notification: JSONObject,
        direct: Boolean,
        call: JSONObject? = null,
        now: Calendar = Calendar.getInstance(),
        repeatBlocked: (String, String, String, Long) -> Boolean,
    ): Boolean {
        val rule = active(data, now) ?: return false
        val profile = rule.getJSONObject("profile")
        val room = notification.optString("room_id")
        if (rule.optJSONArray("allowed").containsString(room)) return false
        if (rule.optBoolean("targeted") && !rule.optJSONArray("blocked").containsString(room)) return false
        if (profile.optBoolean("direct") && direct) return false
        if (call == null) return !profile.optBoolean("mentions") || !mentions(notification, notification.optString("user_id"))
        if (profile.optBoolean("calls")) return false
        if (!profile.optBoolean("repeat")) return true
        val sender = call.optString("sender").ifEmpty { notification.optString("sender") }
        val event = call.optString("event_id").ifEmpty { notification.optString("event_id") }
        if (sender.isBlank() || event.isBlank()) return true
        return repeatBlocked(rule.getString("id"), sender, event, now.timeInMillis)
    }

    private fun fingerprint(value: String) =
        java.math.BigInteger(1, MessageDigest.getInstance("SHA-256").digest(value.toByteArray())).toString(16)

    // One small ledger per owner. Keep only fingerprints, so an app process
    // restart cannot turn the next call into the first or a retry into a ring.
    fun repeatBlocked(history: JSONObject, rule: String, sender: String, event: String, now: Long): Boolean {
        val caller = fingerprint("$rule\u0000$sender")
        val key = fingerprint(event)
        var repeat = false
        for (id in history.keys().asSequence().toList()) {
            val entry = history.optJSONObject(id)
            if (entry == null || now - entry.optLong("at") !in 0L..REPEAT_MS) {
                history.remove(id)
            } else if (entry.optString("caller") == caller) {
                if (id == key) return entry.optBoolean("blocked")
                repeat = true
            }
        }
        if (history.length() >= 64) {
            history.keys().asSequence().minByOrNull { history.getJSONObject(it).optLong("at") }?.let { history.remove(it) }
        }
        history.put(key, JSONObject().put("at", now).put("caller", caller).put("blocked", !repeat))
        return !repeat
    }
}
