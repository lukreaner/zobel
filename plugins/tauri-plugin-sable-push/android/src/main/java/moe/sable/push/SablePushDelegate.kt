package moe.sable.push

import android.content.Context
import app.tauri.notification.PushDelegate

class SablePushDelegate : PushDelegate {
    override fun isActivation(payload: String): Boolean =
        MatrixPushPayload.parse(payload)?.optString("ack_token")?.isNotEmpty() == true

    override fun render(context: Context, payload: String, encrypted: Boolean) {
        val received = System.currentTimeMillis()
        val body = if (encrypted) payload else MatrixPushPayload.routingOnly(payload)
        PushDiagnostics.record(context, PushOutcome.RECEIVED)
        PushDiagnostics.record(context, PushOutcome.RENDER_STARTED)
        PushNotifier.showFromPush(context, body, receivedAt = received) { retry ->
            PushRenderWorker.enqueue(context, body, retry)
            PushDiagnostics.record(context, PushOutcome.RETRY_SCHEDULED)
        }
    }

    override fun schedule(context: Context, payload: String, encrypted: Boolean) {
        PushDiagnostics.record(context, PushOutcome.RECEIVED)
        PushRenderWorker.enqueue(context, if (encrypted) payload else MatrixPushPayload.routingOnly(payload))
    }

    override fun endpointChanged(context: Context, endpoint: String, p256dh: String?, auth: String?) =
        PushRegistrationWorker.enqueue(context, null, endpoint, p256dh, auth)

    override fun endpointChanged(context: Context, instance: String, endpoint: String, p256dh: String?, auth: String?) =
        PushRegistrationWorker.enqueue(context, instance, endpoint, p256dh, auth)

    override fun record(context: Context, outcome: String) {
        PushOutcome.entries.firstOrNull { it.name == outcome }?.let { PushDiagnostics.record(context, it) }
    }
}
