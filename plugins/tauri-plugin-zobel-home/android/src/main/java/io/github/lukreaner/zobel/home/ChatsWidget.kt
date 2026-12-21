package io.github.lukreaner.zobel.home

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.BitmapShader
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.Shader
import android.os.Build
import android.text.format.DateFormat
import android.text.format.DateUtils
import android.view.View
import android.widget.RemoteViews
import android.widget.RemoteViewsService
import org.json.JSONObject
import java.util.Date

/** The chats on the home screen. The app fills them ([ZobelHomePlugin]), pushes keep them fresh. */
class ChatsWidget : AppWidgetProvider() {
    override fun onUpdate(context: Context, manager: AppWidgetManager, ids: IntArray) {
        for (id in ids) manager.updateAppWidget(id, views(context))
        refreshRows(manager, ids)
    }

    companion object {
        fun refresh(context: Context) {
            val manager = AppWidgetManager.getInstance(context) ?: return
            val ids = manager.getAppWidgetIds(ComponentName(context, ChatsWidget::class.java))
            if (ids.isNotEmpty()) refreshRows(manager, ids)
        }

        @Suppress("DEPRECATION") // Its successor needs Android 12 and sends every picture at once.
        private fun refreshRows(manager: AppWidgetManager, ids: IntArray) =
            manager.notifyAppWidgetViewDataChanged(ids, R.id.zobel_widget_list)

        @Suppress("DEPRECATION")
        private fun views(context: Context): RemoteViews {
            val views = RemoteViews(context.packageName, R.layout.zobel_widget_chats)
            views.setRemoteAdapter(
                R.id.zobel_widget_list,
                Intent(context, ChatsWidgetService::class.java),
            )
            views.setEmptyView(R.id.zobel_widget_list, R.id.zobel_widget_empty)
            val launch = launch(context)
            views.setOnClickPendingIntent(
                R.id.zobel_widget_empty,
                PendingIntent.getActivity(
                    context, 1, launch, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
                ),
            )
            // Mutable, as each row fills in its chat; the intent names our own activity.
            val mutable = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) PendingIntent.FLAG_MUTABLE else 0
            views.setPendingIntentTemplate(
                R.id.zobel_widget_list,
                PendingIntent.getActivity(context, 0, launch, PendingIntent.FLAG_UPDATE_CURRENT or mutable),
            )
            return views
        }

        private fun launch(context: Context): Intent =
            (context.packageManager.getLaunchIntentForPackage(context.packageName) ?: Intent())
                .setPackage(context.packageName)
                .setFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP)
    }
}

class ChatsWidgetService : RemoteViewsService() {
    override fun onGetViewFactory(intent: Intent): RemoteViewsFactory = Rows(applicationContext)

    private class Rows(private val context: Context) : RemoteViewsFactory {
        private val store = WidgetStore(context)
        private var chats: List<Chat> = emptyList()
        private var userId = ""

        override fun onCreate() = Unit
        override fun onDestroy() = Unit

        override fun onDataSetChanged() {
            chats = store.chats()
            userId = store.userId
        }

        override fun getCount(): Int = chats.size
        override fun getViewTypeCount(): Int = 1
        override fun getItemId(position: Int): Long = chats.getOrNull(position)?.roomId.hashCode().toLong()
        override fun hasStableIds(): Boolean = true
        override fun getLoadingView(): RemoteViews? = null

        override fun getViewAt(position: Int): RemoteViews {
            val row = RemoteViews(context.packageName, R.layout.zobel_widget_row)
            val chat = chats.getOrNull(position) ?: return row
            row.setTextViewText(R.id.zobel_widget_name, chat.name)
            row.setTextViewText(R.id.zobel_widget_said, chat.said)
            row.setViewVisibility(R.id.zobel_widget_said, if (chat.said.isEmpty()) View.GONE else View.VISIBLE)
            row.setTextViewText(R.id.zobel_widget_time, if (chat.time > 0) time(chat.time) else "")
            row.setTextViewText(R.id.zobel_widget_unread, if (chat.unread > 99) "99+" else chat.unread.toString())
            row.setViewVisibility(R.id.zobel_widget_unread, if (chat.unread > 0) View.VISIBLE else View.GONE)
            row.setImageViewBitmap(R.id.zobel_widget_picture, picture(chat))
            row.setOnClickFillInIntent(R.id.zobel_widget_row, open(userId, chat.roomId))
            return row
        }

        private fun time(at: Long): String = when {
            DateUtils.isToday(at) -> DateFormat.getTimeFormat(context).format(Date(at))
            System.currentTimeMillis() - at < 6 * DateUtils.DAY_IN_MILLIS ->
                DateUtils.formatDateTime(context, at, DateUtils.FORMAT_SHOW_WEEKDAY or DateUtils.FORMAT_ABBREV_WEEKDAY)
            else -> DateUtils.formatDateTime(context, at, DateUtils.FORMAT_NUMERIC_DATE or DateUtils.FORMAT_NO_YEAR)
        }

        private fun picture(chat: Chat): Bitmap {
            val size = (40 * context.resources.displayMetrics.density).toInt().coerceIn(40, 160)
            val round = Bitmap.createBitmap(size, size, Bitmap.Config.ARGB_8888)
            val canvas = Canvas(round)
            val paint = Paint(Paint.ANTI_ALIAS_FLAG or Paint.FILTER_BITMAP_FLAG)
            val half = size / 2f
            val image = store.picture(chat.avatar)?.takeIf { it.isFile }?.let { BitmapFactory.decodeFile(it.path) }
            if (image != null) {
                val scaled = Bitmap.createScaledBitmap(image, size, size, true)
                paint.shader = BitmapShader(scaled, Shader.TileMode.CLAMP, Shader.TileMode.CLAMP)
                canvas.drawCircle(half, half, half, paint)
                return round
            }
            paint.color = try {
                Color.parseColor(chat.color)
            } catch (_: IllegalArgumentException) {
                Color.rgb(0xB8, 0xA9, 0xF0)
            }
            canvas.drawCircle(half, half, half, paint)
            val letter = chat.name.firstOrNull { it.isLetterOrDigit() }?.uppercase() ?: "#"
            paint.color = Color.rgb(0x1F, 0x1A, 0x35)
            paint.textAlign = Paint.Align.CENTER
            paint.textSize = size * 0.45f
            canvas.drawText(letter, half, half - (paint.ascent() + paint.descent()) / 2, paint)
            return round
        }
    }

    companion object {
        /**
         * What a tapped notification of a message carries (`buildPushIntent` in the push plugin's
         * `PushNotifier.kt`), so the app opens the chat, in its account, the same way.
         */
        internal fun open(userId: String, roomId: String): Intent {
            val extra = JSONObject().put("room_id", roomId).put("user_id", userId).put("instance", "default")
            val source = JSONObject().put("id", 0).put("extra", extra).put("actionTypeId", "sable-message")
            return Intent()
                .putExtra("NotificationId", 0)
                .putExtra("NotificationUserAction", "tap")
                .putExtra("NotificationRepeating", true)
                .putExtra("LocalNotficationObject", source.toString())
        }
    }
}
