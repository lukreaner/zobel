package moe.sable.push

import android.app.ActivityManager
import android.app.NotificationManager
import android.content.Context
import androidx.core.app.NotificationCompat
import androidx.work.Data
import androidx.work.ListenableWorker.Result
import androidx.work.WorkerParameters
import io.mockk.every
import io.mockk.mockk
import io.mockk.mockkObject
import io.mockk.unmockkObject
import io.mockk.verify
import org.json.JSONObject
import org.junit.After
import org.junit.Assert.*
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import java.io.File
import java.util.UUID

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
class PushRecoveryTest {
    private val context: Context get() = RuntimeEnvironment.getApplication()
    private val manager get() = context.getSystemService(NotificationManager::class.java)
    private val user = "@me:test"
    private val room = "!a:test"
    private val id get() = PushNotifier.roomNotificationId(user, room)
    private val route = """{"user_id":"@me:test","room_id":"!a:test","event_id":"one"}"""
    private val message = """{"type":"m.room.message","content":{"body":"private"}}"""

    private fun push(event: String, target: String = room) = JSONObject(message)
        .put("user_id", user).put("room_id", target).put("event_id", event).toString()

    @Before
    fun setup() {
        PushPolicy(context).accounts = mapOf(user to "PHONE")
        mockkObject(PushPayloadDecryptor)
        every { PushPayloadDecryptor.media(any(), any(), any(), any(), any(), any(), any(), any()) } returns null
        every { PushPayloadDecryptor.syncOnPush(any(), any(), any(), any(), any(), any()) } returns Unit
    }

    @After
    fun cleanup() = unmockkObject(PushPayloadDecryptor)

    private fun queued(payload: String) = File(context.noBackupFilesDir, "push-work/${UUID.randomUUID()}").apply {
        parentFile!!.mkdirs()
        writeText(payload)
    }

    private fun worker(file: File, attempt: Int = 0, revision: String = PushNotificationGate.revision(context, id)): PushRenderWorker {
        val params = mockk<WorkerParameters>(relaxed = true)
        every { params.inputData } returns Data.Builder()
            .putString("payloadId", file.name).putString("revision", revision).build()
        every { params.runAttemptCount } returns attempt
        return PushRenderWorker(context, params)
    }

    private fun messages() = manager.activeNotifications.firstOrNull { it.id == id }?.let {
        NotificationCompat.MessagingStyle.extractMessagingStyleFromNotification(it.notification)?.messages
    }.orEmpty()

    @Test
    fun stoppedWorkerKeepsThePayloadForRescheduling() {
        val file = queued(push("one"))
        val stopped = worker(file)
        stopped.stop(0)
        stopped.doWork()
        assertTrue(file.exists())
        assertEquals(Result.success(), worker(file, 1).doWork())
        assertEquals(1, messages().size)
        assertFalse(file.exists())
    }

    @Test
    fun failedLookupIsRetriedBeforeAnyReceiptOrFallback() {
        val file = queued(route)
        every { PushPayloadDecryptor.fetch(any(), any(), any(), any(), any()) } returns
            PushDecryptResult.Failure(PushOutcome.DECRYPT_FAILED) andThen PushDecryptResult.Success(message)
        assertEquals(Result.retry(), worker(file).doWork())
        assertTrue(file.exists())
        assertTrue(messages().isEmpty())
        assertEquals(Result.success(), worker(file, 1).doWork())
        assertFalse(file.exists())
        assertEquals(1, messages().size)
    }

    @Test
    fun aLateReadResultCannotCancelANewerPushOrInvalidateAnInFlightOne() {
        PushNotifier.showFromPush(context, push("old"))
        val revision = PushNotificationGate.revision(context, id)
        every { PushPayloadDecryptor.readRooms(any(), any(), any(), any(), any()) } answers {
            PushNotifier.showFromPush(context, push("new"))
            listOf(room)
        }
        PushNotifier.showFromPush(context, push("other", "!b:test"))
        assertEquals(2, messages().size)
        assertEquals(revision, PushNotificationGate.revision(context, id))
    }

    @Test
    fun androidProcessImportanceDoesNotProveAnInAppBannerCanBeShown() {
        PushPolicy(context).inAppBanners = true
        val process = ActivityManager.RunningAppProcessInfo().apply {
            pid = android.os.Process.myPid()
            importance = ActivityManager.RunningAppProcessInfo.IMPORTANCE_FOREGROUND
        }
        shadowOf(context.getSystemService(ActivityManager::class.java)).setProcesses(listOf(process))
        PushNotifier.showFromPush(context, push("one"))
        assertEquals(1, messages().size)
    }

    @Test
    fun blockedNotificationDoesNotPoisonReplayDetection() {
        shadowOf(manager).setNotificationsEnabled(false)
        PushNotifier.showFromPush(context, push("one"))
        assertTrue(messages().isEmpty())
        assertFalse(context.getSharedPreferences("notification-receipts", Context.MODE_PRIVATE).contains("sequence"))
        assertFalse(NotificationReceipts.shouldDrop(context, id, "one"))
        shadowOf(manager).setNotificationsEnabled(true)
        PushNotifier.showFromPush(context, push("one"))
        assertEquals(1, messages().size)
    }

    @Test
    fun sixActivityChecksOnlySuppressWhileAnotherDeviceIsActive() {
        PushPolicy(context).quietWhenActiveElsewhere = true
        every { PushPayloadDecryptor.activeElsewhere(any(), user, "PHONE", room) } returns true
        repeat(6) { PushNotifier.showFromPush(context, push("quiet-$it")) }
        assertTrue(messages().isEmpty())
        verify(exactly = 6) { PushPayloadDecryptor.activeElsewhere(any(), user, "PHONE", room) }
        every { PushPayloadDecryptor.activeElsewhere(any(), user, "PHONE", room) } returns false
        PushNotifier.showFromPush(context, push("later"))
        assertEquals(1, messages().size)
    }

    @Test
    fun foregroundBannersStopSuppressingAfterPause() {
        PushPolicy(context).inAppBanners = true
        PushNotifier.activityResumed(true)
        try {
            PushNotifier.showFromPush(context, push("foreground"))
            assertTrue(messages().isEmpty())
        } finally {
            PushNotifier.activityResumed(false)
        }
        PushNotifier.showFromPush(context, push("background"))
        assertEquals(1, messages().size)
    }

    @Test
    fun anAccountReadDuringBackoffStopsTheRetryEvenWithoutAVisibleNotification() {
        val file = queued(route)
        val revision = PushNotificationGate.revision(context, id, user)
        every { PushPayloadDecryptor.fetch(any(), any(), any(), any(), any()) } returns
            PushDecryptResult.Failure(PushOutcome.DECRYPT_FAILED)
        assertEquals(Result.retry(), worker(file, 0, revision).doWork())
        PushNotifier.showFromPush(context, """{"user_id":"@me:test","counts":{"unread":0}}""")
        assertEquals(Result.success(), worker(file, 1, revision).doWork())
        verify(exactly = 1) { PushPayloadDecryptor.fetch(any(), any(), any(), any(), any()) }
        assertTrue(messages().isEmpty())
        assertFalse(file.exists())
    }

    @Test
    fun unvalidatedNetworkDefersMissingKeyAndRetryRespectsHiddenThreadContent() {
        val file = queued(JSONObject(push("thread")).put("type", "m.room.encrypted").toString())
        val clear = """{"type":"m.room.message","content":{"body":"secret","m.relates_to":{"rel_type":"m.thread"}}}"""
        every { PushPayloadDecryptor.decryptLocally(any(), any(), any(), any(), any()) } returns
            PushDecryptResult.NeedsKey(quietly = true) andThen PushDecryptResult.Success(clear)
        val connectivity = context.getSystemService(android.net.ConnectivityManager::class.java)
        shadowOf(connectivity).setActiveNetworkInfo(null)
        assertEquals(Result.retry(), worker(file).doWork())
        verify(exactly = 0) { PushPayloadDecryptor.decrypt(any(), any(), any(), any(), any()) }
        assertTrue(messages().isEmpty())
        assertEquals(Result.success(), worker(file, 1).doWork())
        assertEquals("New message", messages().single().text.toString())
        assertFalse(PushDiagnostics.history(context).toString().contains("secret"))
    }

    @Test
    fun aFilteredEventIsTerminalAndUnknownRulesNeverProduceAnAlert() {
        every { PushPayloadDecryptor.fetch(any(), any(), any(), any(), any()) } returns
            PushDecryptResult.Discard andThen PushDecryptResult.DiscardUnevaluated
        assertEquals(Result.success(), worker(queued(route)).doWork())
        val file = queued(route)
        repeat(3) { assertEquals(Result.retry(), worker(file, it).doWork()) }
        assertEquals(Result.success(), worker(file, 3).doWork())
        assertFalse(file.exists())
        assertTrue(messages().isEmpty())
    }

    @Test
    fun overlappingLookupsOnlyAppendOneMessageForEachEvent() {
        val gate = java.util.concurrent.CyclicBarrier(3)
        every { PushPayloadDecryptor.fetch(any(), any(), any(), any(), any()) } answers {
            gate.await(10, java.util.concurrent.TimeUnit.SECONDS)
            PushDecryptResult.Success(message)
        }
        val executor = java.util.concurrent.Executors.newFixedThreadPool(3)
        try {
            listOf("one", "one", "two").map { event ->
                executor.submit { PushNotifier.showFromPush(context, route.replace("one", event)) }
            }.forEach { it.get(20, java.util.concurrent.TimeUnit.SECONDS) }
        } finally {
            executor.shutdownNow()
        }
        assertEquals(2, messages().size)
        assertEquals(setOf("one", "two"), messages().map { it.extras.getString(ConversationHistory.EVENT_KEY) }.toSet())
    }

    @Test
    fun theEmbeddedDistributorHandsAnUnavailableEventToNetworkConstrainedWork() {
        mockkObject(androidx.work.WorkManager.Companion)
        try {
            val work = mockk<androidx.work.WorkManager>()
            every { androidx.work.WorkManager.getInstance(any()) } returns work
            val request = io.mockk.slot<androidx.work.WorkRequest>()
            every { work.enqueue(capture(request)) } returns mockk(relaxed = true)
            every { PushPayloadDecryptor.fetch(any(), any(), any(), any(), any()) } returns
                PushDecryptResult.Failure(PushOutcome.DECRYPT_FAILED)
            SablePushDelegate().render(context, route, true)
            val spec = request.captured.workSpec
            assertEquals(androidx.work.NetworkType.CONNECTED, spec.constraints.requiredNetworkType)
            assertEquals(androidx.work.BackoffPolicy.EXPONENTIAL, spec.backoffPolicy)
            assertEquals(10_000L, spec.initialDelay)
            assertTrue(messages().isEmpty())
            PushPolicy(context).accounts = mapOf(user to "OTHER")
            val params = mockk<WorkerParameters>(relaxed = true)
            every { params.inputData } returns spec.input
            assertEquals(Result.success(), PushRenderWorker(context, params).doWork())
            verify(exactly = 1) { PushPayloadDecryptor.fetch(any(), any(), any(), any(), any()) }
            assertTrue(messages().isEmpty())
        } finally {
            unmockkObject(androidx.work.WorkManager.Companion)
        }
    }

    @Test
    fun blockedMessagesChannelIsReportedWithoutRecordingAReceipt() {
        manager.createNotificationChannel(android.app.NotificationChannel(
            "messages.v2", "Messages", NotificationManager.IMPORTANCE_NONE,
        ))
        PushNotifier.showFromPush(context, push("one"))
        assertTrue(messages().isEmpty())
        assertFalse(NotificationReceipts.shouldDrop(context, id, "one"))
        assertEquals("CHANNEL_BLOCKED", PushDiagnostics.drain(context).lastOutcome)
    }

    @Test
    fun aFailingRenderDoesNotBlockOtherWorkOrRetryForever() {
        val file = queued(route)
        every { PushPayloadDecryptor.fetch(any(), any(), any(), any(), any()) } throws IllegalStateException()
        assertEquals(Result.retry(), worker(file).doWork())
        assertEquals(Result.success(), worker(queued(push("other"))).doWork())
        assertEquals(1, messages().size)
        assertEquals(Result.failure(), worker(file, 3).doWork())
        assertFalse(file.exists())
    }
}
