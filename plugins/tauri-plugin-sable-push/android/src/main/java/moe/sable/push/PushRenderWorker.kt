package moe.sable.push

import android.content.Context
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import android.os.Build
import androidx.work.BackoffPolicy
import androidx.work.Data
import androidx.work.Constraints
import androidx.work.NetworkType
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.OutOfQuotaPolicy
import androidx.work.WorkManager
import androidx.work.Worker
import androidx.work.WorkerParameters
import org.json.JSONObject
import java.io.File
import java.util.UUID
import java.util.concurrent.TimeUnit

// Capture the original login and dismissal state before any network call.
internal class RenderRetry(val revision: String, val receivedAt: Long, val user: String, val device: String)

class PushRenderWorker(context: Context, parameters: WorkerParameters) : Worker(context, parameters) {
    override fun doWork(): Result {
        val id = inputData.getString("payloadId") ?: return Result.failure()
        if (runCatching { UUID.fromString(id).toString() }.getOrNull() != id) return Result.failure()
        val file = File(applicationContext.noBackupFilesDir, "push-work/$id")
        val payload = runCatching { file.readText() }.getOrNull() ?: return Result.failure()
        val validation = runCatching { JSONObject(payload) }.getOrNull()
        if (validation?.has("ack_token") == true && validation.has("app_id") && !validation.has("notification")) {
            validation.put("operation", "activate")
            if (PushPayloadDecryptor.maintain(applicationContext, validation.toString())) {
                file.delete()
                return Result.success()
            }
            if (runAttemptCount < 3) return Result.retry()
            file.delete()
            return Result.failure()
        }
        // WorkManager may reschedule a stopped worker with the same input.
        if (isStopped) return retryLater()
        val context = applicationContext
        val attempt = runAttemptCount + inputData.getInt("previousAttempts", 0)
        val received = inputData.getLong("receivedAt", file.lastModified())
        val owner = inputData.getString("device")
        val user = MatrixPushPayload.parse(payload)?.optString("user_id").orEmpty()
        if (owner != null && PushPolicy(context).deviceIdFor(user) != owner) {
            PushDiagnostics.record(context, PushOutcome.WRONG_RECIPIENT)
            file.delete()
            return Result.success()
        }
        PushDiagnostics.record(context, if (attempt > 0) PushOutcome.RETRY_STARTED else PushOutcome.RENDER_STARTED)
        var pending = false
        val retry: ((RenderRetry) -> Unit)? = if (attempt < MAX_RETRIES) { _ -> pending = true } else null
        try {
            PushNotifier.showFromPush(context, payload, inputData.getString("revision"), received, retry)
        } catch (_: Exception) {
            PushDiagnostics.record(context, PushOutcome.RENDER_FAILED)
            if (isStopped || attempt < MAX_RETRIES) return retryLater()
            file.delete()
            return Result.failure()
        }
        if (isStopped || pending) return retryLater()
        file.delete()
        if (inputData.getInt("previousAttempts", 0) == 0) syncOnPush(payload)
        return Result.success()
    }

    private fun retryLater(): Result {
        PushDiagnostics.record(applicationContext, PushOutcome.RETRY_SCHEDULED)
        return Result.retry()
    }

    private fun syncOnPush(payload: String) {
        val notification = MatrixPushPayload.parse(payload) ?: return
        val policy = PushPolicy(applicationContext)
        val userId = notification.optString("user_id").ifEmpty { policy.soleAccount().orEmpty() }
        val roomId = notification.optString("room_id")
        val deviceId = policy.deviceIdFor(userId) ?: return
        if (roomId.isEmpty() || isStopped || !policy.syncOnPush || !policy.notificationsEnabled) return
        PushPayloadDecryptor.syncOnPush(
            applicationContext, userId, deviceId, roomId, notification.optString("event_id"), policy.syncOnPush,
        )
    }

    companion object {
        private const val MAX_RETRIES = 3

        internal fun validated(context: Context): Boolean {
            val manager = context.getSystemService(ConnectivityManager::class.java)
            return manager.getNetworkCapabilities(manager.activeNetwork)
                ?.hasCapability(NetworkCapabilities.NET_CAPABILITY_VALIDATED) == true
        }

        internal fun enqueue(context: Context, payload: String, retry: RenderRetry? = null) {
            val receivedAt = retry?.receivedAt ?: System.currentTimeMillis()
            val notification = MatrixPushPayload.parse(payload)
            if (retry == null && notification?.optJSONObject("counts")?.optInt("unread", -1) == 0) {
                PushNotifier.showFromPush(context, payload)
                return
            }
            val directory = File(context.noBackupFilesDir, "push-work").apply { mkdirs() }
            directory.listFiles()?.filter { System.currentTimeMillis() - it.lastModified() > 86_400_000L }?.forEach { it.delete() }
            val id = UUID.randomUUID().toString()
            val file = File(directory, id)
            val data = Data.Builder().putString("payloadId", id).putLong("receivedAt", receivedAt)
            val activation = notification?.has("ack_token") == true && notification.has("app_id")
            val request = OneTimeWorkRequestBuilder<PushRenderWorker>()
                .addTag(if (activation) "push-activation" else "push-render")
            if (!activation) {
                request.setBackoffCriteria(BackoffPolicy.EXPONENTIAL, if (retry == null) 10L else 20L, TimeUnit.SECONDS)
            }
            val needsFetch = notification != null && notification.optString("event_id").isNotEmpty() &&
                (notification.optString("type").isEmpty() || notification.optJSONObject("content") == null)
            if (activation || retry != null || needsFetch) {
                request.setConstraints(Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build())
            }
            if (!activation) notification?.let { notification ->
                val room = notification.optString("room_id")
                val policy = PushPolicy(context)
                val user = retry?.user ?: notification.optString("user_id").ifEmpty { policy.soleAccount().orEmpty() }
                if (room.isNotEmpty() && user.isNotEmpty()) {
                    val notificationId = PushNotifier.roomNotificationId(user, room)
                    request.addTag("push-room:$notificationId")
                    data.putString("revision", retry?.revision ?: PushNotificationGate.revision(context, notificationId, user))
                    (retry?.device ?: policy.deviceIdFor(user))?.let { device ->
                        notification.put("user_id", user)
                        data.putString("device", device)
                    }
                }
            }
            if (retry != null) {
                data.putInt("previousAttempts", 1)
                request.setInitialDelay(10, TimeUnit.SECONDS)
            }
            request.setInputData(data.build())
            if (retry == null && Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                request.setExpedited(OutOfQuotaPolicy.RUN_AS_NON_EXPEDITED_WORK_REQUEST)
            }
            try {
                val stored = if (activation || notification == null) payload else {
                    JSONObject().put("notification", notification).toString()
                }
                file.writeText(stored)
                val operation = WorkManager.getInstance(context).enqueue(request.build())
                // Embedded delivery runs on the distributor's executor. Its replay id is
                // acknowledged as soon as render returns, so wait for the durable handoff.
                if (retry != null) operation.result.get(5, TimeUnit.SECONDS)
            } catch (error: Exception) {
                if (error !is java.util.concurrent.TimeoutException) file.delete()
                throw IllegalStateException("Could not queue push work", error)
            }
        }
    }
}
