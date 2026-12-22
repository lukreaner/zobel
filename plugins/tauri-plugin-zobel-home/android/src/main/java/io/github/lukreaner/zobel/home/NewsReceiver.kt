package io.github.lukreaner.zobel.home

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent

/** What the push plugin tells of while the app is closed (`ZobelWidgetNews.kt` there). */
class NewsReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val store = WidgetStore(context)
        val user = intent.getStringExtra("user").orEmpty()
        val room = intent.getStringExtra("room")
        val changed = if (room == null) {
            store.allRead(user)
        } else {
            store.arrived(
                user, room,
                intent.getStringExtra("name").orEmpty(),
                intent.getStringExtra("said").orEmpty(),
                intent.getLongExtra("time", System.currentTimeMillis()),
            )
        }
        if (changed) ChatsWidget.refresh(context)
    }
}
