package io.github.lukreaner.zobel.home

import android.content.Context
import org.json.JSONArray
import org.json.JSONException
import org.json.JSONObject
import java.io.File

/** One row of the widget. */
internal data class Chat(
    val roomId: String,
    val name: String,
    val said: String,
    val time: Long,
    val unread: Int,
    /** The key of a picture in [WidgetStore.picture], or empty for the name's first letter. */
    val avatar: String,
    val color: String,
) {
    fun json(): JSONObject = JSONObject()
        .put("roomId", roomId).put("name", name).put("said", said).put("time", time)
        .put("unread", unread).put("avatar", avatar).put("color", color)

    companion object {
        fun of(json: JSONObject) = Chat(
            json.optString("roomId"), json.optString("name"), json.optString("said"),
            json.optLong("time"), json.optInt("unread"), json.optString("avatar"), json.optString("color"),
        )
    }
}

/**
 * What the widget shows, as the app wrote it last and as messages that arrived since changed it.
 * Private to the app, like its notifications' history.
 */
internal class WidgetStore(private val context: Context) {
    private val stored = context.getSharedPreferences("zobel-widget", Context.MODE_PRIVATE)

    val userId: String get() = stored.getString("user", null).orEmpty()

    /** Whether rows may say what was written ([write]). */
    private val previews: Boolean get() = stored.getBoolean("previews", true)

    /** Which chats the reader chose: the newest, those with unread messages or the favourites. */
    private val show: String get() = stored.getString("show", null).orEmpty()

    fun chats(): List<Chat> = try {
        val rows = JSONArray(stored.getString("chats", "[]"))
        List(rows.length()) { Chat.of(rows.getJSONObject(it)) }
    } catch (_: JSONException) {
        emptyList()
    }

    fun write(user: String, show: String, previews: Boolean, chats: List<Chat>) {
        stored.edit()
            .putString("user", user)
            .putString("show", show)
            .putBoolean("previews", previews)
            .putString("chats", encoded(chats))
            .apply()
        val used = chats.map { it.avatar }.toSet()
        pictures().listFiles()?.filter { it.name !in used }?.forEach { it.delete() }
    }

    /** A message that came while the app was closed. False when it changes nothing here. */
    @Synchronized
    fun arrived(user: String, roomId: String, name: String, said: String, time: Long): Boolean {
        if (user != userId || roomId.isEmpty()) return false
        val chats = chats()
        val before = chats.find { it.roomId == roomId }
        // A favourite stays where it is, and a chat that is none does not become one.
        if (before == null && show == "favourites") return false
        val now = (before ?: Chat(roomId, name, "", 0, 0, "", ""))
            .copy(said = if (previews) said else "", time = time, unread = (before?.unread ?: 0) + 1)
        val next = if (show == "favourites") {
            chats.map { if (it.roomId == roomId) now else it }
        } else {
            listOf(now) + chats.filter { it.roomId != roomId }.take(LIMIT - 1)
        }
        stored.edit().putString("chats", encoded(next)).apply()
        return true
    }

    /** Everything was read on another device. */
    @Synchronized
    fun allRead(user: String): Boolean {
        val chats = chats()
        if (user != userId || chats.none { it.unread > 0 }) return false
        val next = if (show == "unread") emptyList() else chats.map { it.copy(unread = 0) }
        stored.edit().putString("chats", encoded(next)).apply()
        return true
    }

    fun picture(key: String): File? =
        key.takeIf { KEY.matches(it) }?.let { File(pictures(), it) }

    private fun pictures(): File = File(context.filesDir, "zobel-widget").apply { mkdirs() }

    private fun encoded(chats: List<Chat>): String =
        JSONArray().apply { chats.forEach { put(it.json()) } }.toString()

    companion object {
        const val LIMIT = 20

        /** Keys are hashes the app makes: a file name and nothing else. */
        private val KEY = Regex("[a-z0-9]{1,64}")
    }
}
