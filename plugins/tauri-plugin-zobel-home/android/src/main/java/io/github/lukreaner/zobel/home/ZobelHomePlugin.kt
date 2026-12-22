package io.github.lukreaner.zobel.home

import android.app.Activity
import android.content.ActivityNotFoundException
import android.content.Intent
import android.provider.CalendarContract
import android.util.Base64
import app.tauri.annotation.Command
import app.tauri.annotation.InvokeArg
import app.tauri.annotation.TauriPlugin
import app.tauri.plugin.Invoke
import app.tauri.plugin.JSArray
import app.tauri.plugin.JSObject
import app.tauri.plugin.Plugin
import java.io.IOException
import java.util.TimeZone

@InvokeArg
class ChatArgs {
    var roomId: String = ""
    var name: String = ""
    var said: String = ""
    var time: Long = 0
    var unread: Int = 0
    var avatar: String = ""
    var color: String = ""
}

@InvokeArg
class WidgetArgs {
    var userId: String = ""
    var show: String = ""
    var previews: Boolean = true
    var chats: List<ChatArgs> = emptyList()
}

@InvokeArg
class AvatarArgs {
    var key: String = ""

    /** A PNG or JPEG, base64. */
    var image: String = ""
}

@InvokeArg
class AppointmentArgs {
    var title: String = ""
    var description: String = ""
    var start: Long = 0
    var end: Long = 0
    var allDay: Boolean = false
}

/** Zobel outside the app: the widget on the home screen and the calendar (docs/zobel.md). */
@TauriPlugin
class ZobelHomePlugin(private val activity: Activity) : Plugin(activity) {
    /** Takes the chats to show and answers with the pictures it does not have yet. */
    @Command
    fun updateWidget(invoke: Invoke) {
        val args = invoke.parseArgs(WidgetArgs::class.java)
        val store = WidgetStore(activity)
        val chats = args.chats.take(WidgetStore.LIMIT).map {
            Chat(it.roomId, it.name, it.said, it.time, it.unread, it.avatar, it.color)
        }
        store.write(args.userId, args.show, args.previews, chats)
        ChatsWidget.refresh(activity)
        val missing = JSArray()
        chats.map { it.avatar }.distinct()
            .filter { key -> store.picture(key)?.isFile == false }
            .forEach { missing.put(it) }
        invoke.resolve(JSObject().apply { put("missing", missing) })
    }

    @Command
    fun putAvatar(invoke: Invoke) {
        val args = invoke.parseArgs(AvatarArgs::class.java)
        val file = WidgetStore(activity).picture(args.key)
        if (file == null) {
            invoke.reject("Not the key of a picture", "key")
            return
        }
        try {
            file.writeBytes(Base64.decode(args.image, Base64.DEFAULT))
        } catch (error: IllegalArgumentException) {
            invoke.reject("The picture is not base64", "image", error)
            return
        } catch (error: IOException) {
            invoke.reject("The picture could not be kept", "storage", error)
            return
        }
        ChatsWidget.refresh(activity)
        invoke.resolve()
    }

    /** Opens the calendar's own form, filled in. Saving it, or not, is up to the reader. */
    @Command
    fun insertAppointment(invoke: Invoke) {
        val args = invoke.parseArgs(AppointmentArgs::class.java)
        // The calendar counts whole days in UTC.
        val shift = { time: Long -> if (args.allDay) time + TimeZone.getDefault().getOffset(time) else time }
        val intent = Intent(Intent.ACTION_INSERT)
            .setData(CalendarContract.Events.CONTENT_URI)
            .putExtra(CalendarContract.Events.TITLE, args.title)
            .putExtra(CalendarContract.Events.DESCRIPTION, args.description)
            .putExtra(CalendarContract.EXTRA_EVENT_BEGIN_TIME, shift(args.start))
            .putExtra(CalendarContract.EXTRA_EVENT_END_TIME, shift(args.end))
            .putExtra(CalendarContract.EXTRA_EVENT_ALL_DAY, args.allDay)
        try {
            activity.startActivity(intent)
            invoke.resolve()
        } catch (error: ActivityNotFoundException) {
            invoke.reject("No calendar app", "no_calendar", error)
        }
    }
}
