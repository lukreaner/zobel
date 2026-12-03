package io.github.lukreaner.zobel.ai

import android.Manifest
import android.app.Activity
import android.content.Intent
import android.content.pm.PackageManager
import android.media.AudioFormat
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.os.ParcelFileDescriptor
import android.speech.ModelDownloadListener
import android.speech.RecognitionListener
import android.speech.RecognitionSupport
import android.speech.RecognitionSupportCallback
import android.speech.RecognizerIntent
import android.speech.SpeechRecognizer
import android.system.ErrnoException
import android.system.Os
import android.system.OsConstants
import android.util.Base64
import androidx.annotation.RequiresApi
import androidx.core.content.ContextCompat
import app.tauri.annotation.Command
import app.tauri.annotation.InvokeArg
import app.tauri.annotation.Permission
import app.tauri.annotation.TauriPlugin
import app.tauri.plugin.Invoke
import app.tauri.plugin.JSArray
import app.tauri.plugin.JSObject
import app.tauri.plugin.Plugin
import java.io.IOException
import java.util.concurrent.Executor
import kotlin.concurrent.thread

@InvokeArg
class LanguageArgs {
    /** A BCP 47 tag such as "de" or "de-DE". */
    var language: String = ""
}

@InvokeArg
class TranscribeArgs {
    var language: String = ""

    /** 16 kHz mono 16-bit little-endian PCM, base64. */
    var pcm: String = ""
}

private const val SAMPLE_RATE = 16_000
private const val BYTES_PER_SECOND = SAMPLE_RATE * 2

/** Linux's `fcntl` command for a pipe's size, which `OsConstants` does not name. */
private const val F_SETPIPE_SZ = 1031

/** The pipe's size: how much the next run may repeat (a page, an eighth of a second). */
private const val PIPE_SLACK = 4096

/** What is written to the pipe at once, a tenth of a second. */
private const val CHUNK = BYTES_PER_SECOND / 10

/** Runs of the recognizer for one message at most, should one keep ending early. */
private const val MAX_RUNS = 30

/**
 * The speech recognition Android itself offers (Zobel's "system" option, docs/zobel.md "AI").
 *
 * Android 13 lets an app hand the on-device recognizer audio of its own instead of the
 * microphone (`EXTRA_AUDIO_SOURCE`), and tell which languages it has installed. The
 * recognizer is the one the system ships, usually Google's (Android System Intelligence),
 * and runs on the device; nothing stays loaded between voice messages.
 *
 * Every SpeechRecognizer call has to happen on the main thread.
 */
@TauriPlugin(
    permissions = [
        Permission(strings = [Manifest.permission.RECORD_AUDIO], alias = "microphone"),
    ],
)
class ZobelAiPlugin(private val activity: Activity) : Plugin(activity) {
    private val main = Handler(Looper.getMainLooper())
    private val onMain = Executor { main.post(it) }
    private var session: Session? = null

    @Command
    fun systemStatus(invoke: Invoke) {
        val language = invoke.parseArgs(LanguageArgs::class.java).language
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) {
            invoke.resolve(unavailable("android_version"))
            return
        }
        main.post {
            if (!SpeechRecognizer.isOnDeviceRecognitionAvailable(activity)) {
                invoke.resolve(unavailable("no_service"))
                return@post
            }
            checkSupport(language) { invoke.resolve(it) }
        }
    }

    @Command
    fun systemDownload(invoke: Invoke) {
        val language = invoke.parseArgs(LanguageArgs::class.java).language
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) {
            invoke.reject("Android 13 or later is needed", "android_version")
            return
        }
        main.post { download(language, invoke) }
    }

    @Command
    fun systemTranscribe(invoke: Invoke) {
        val args = invoke.parseArgs(TranscribeArgs::class.java)
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) {
            invoke.reject("Android 13 or later is needed", "android_version")
            return
        }
        if (ContextCompat.checkSelfPermission(activity, Manifest.permission.RECORD_AUDIO) !=
            PackageManager.PERMISSION_GRANTED
        ) {
            invoke.reject("The speech recognizer needs the microphone permission", "permission")
            return
        }
        val pcm = try {
            Base64.decode(args.pcm, Base64.DEFAULT)
        } catch (error: IllegalArgumentException) {
            invoke.reject("The audio is not base64", "bad_audio")
            return
        }
        if (pcm.isEmpty()) {
            invoke.reject("The audio is empty", "bad_audio")
            return
        }
        main.post {
            // The recognizer wants the tag it has installed ("de-DE"), the app knows "de".
            installedTag(args.language) { tag -> transcribe(tag, pcm, invoke) }
        }
    }

    @Command
    fun systemCancel(invoke: Invoke) {
        main.post {
            session?.fail("Cancelled", "cancelled")
            invoke.resolve()
        }
    }

    private fun unavailable(reason: String) = JSObject().apply {
        put("status", "unavailable")
        put("reason", reason)
    }

    private fun intent(language: String) = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply {
        putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
        if (language.isNotEmpty()) putExtra(RecognizerIntent.EXTRA_LANGUAGE, language)
        putExtra(RecognizerIntent.EXTRA_PREFER_OFFLINE, true)
    }

    @RequiresApi(Build.VERSION_CODES.TIRAMISU)
    private fun checkSupport(language: String, done: (JSObject) -> Unit) {
        val recognizer = SpeechRecognizer.createOnDeviceSpeechRecognizer(activity)
        recognizer.checkRecognitionSupport(
            intent(language),
            onMain,
            object : RecognitionSupportCallback {
                override fun onSupportResult(support: RecognitionSupport) {
                    recognizer.destroy()
                    done(describe(language, support))
                }

                override fun onError(error: Int) {
                    recognizer.destroy()
                    done(unavailable("error_$error"))
                }
            },
        )
    }

    @RequiresApi(Build.VERSION_CODES.TIRAMISU)
    private fun installedTag(language: String, done: (String) -> Unit) {
        val recognizer = SpeechRecognizer.createOnDeviceSpeechRecognizer(activity)
        recognizer.checkRecognitionSupport(
            intent(language),
            onMain,
            object : RecognitionSupportCallback {
                override fun onSupportResult(support: RecognitionSupport) {
                    recognizer.destroy()
                    done(Languages.match(language, support.installedOnDeviceLanguages) ?: language)
                }

                override fun onError(error: Int) {
                    recognizer.destroy()
                    done(language)
                }
            },
        )
    }

    @RequiresApi(Build.VERSION_CODES.TIRAMISU)
    private fun describe(language: String, support: RecognitionSupport): JSObject {
        val installed = support.installedOnDeviceLanguages
        val result = JSObject()
        val (status, tag) = Languages.match(language, installed)?.let { "available" to it }
            ?: Languages.match(language, support.pendingOnDeviceLanguages)?.let { "downloading" to it }
            ?: Languages.match(language, support.supportedOnDeviceLanguages)?.let { "downloadable" to it }
            ?: ("unavailable" to null)
        result.put("status", status)
        if (tag != null) result.put("language", tag) else result.put("reason", "language")
        result.put("installed", JSArray(installed))
        return result
    }

    @RequiresApi(Build.VERSION_CODES.TIRAMISU)
    private fun download(language: String, invoke: Invoke) {
        val recognizer = SpeechRecognizer.createOnDeviceSpeechRecognizer(activity)
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
            // Android 13 starts the download and reports nothing back; the app asks again.
            recognizer.triggerModelDownload(intent(language))
            recognizer.destroy()
            invoke.resolve(JSObject().put("result", "started"))
            return
        }
        recognizer.triggerModelDownload(
            intent(language),
            onMain,
            object : ModelDownloadListener {
                override fun onProgress(completedPercent: Int) {}

                override fun onSuccess() {
                    recognizer.destroy()
                    invoke.resolve(JSObject().put("result", "done"))
                }

                override fun onScheduled() {
                    recognizer.destroy()
                    invoke.resolve(JSObject().put("result", "scheduled"))
                }

                override fun onError(error: Int) {
                    recognizer.destroy()
                    invoke.reject("The language could not be downloaded ($error)", "download")
                }
            },
        )
    }

    @RequiresApi(Build.VERSION_CODES.TIRAMISU)
    private fun transcribe(language: String, pcm: ByteArray, invoke: Invoke) {
        session?.fail("Another voice message took over", "cancelled")
        val current = Session(language, pcm, invoke)
        session = current
        current.start(0)
        // A recognizer that never answers must not hold the voice message forever.
        val seconds = pcm.size / BYTES_PER_SECOND
        main.postDelayed(current.timeout, (seconds * 3L + 30L) * 1000L)
    }

    /**
     * One voice message, in one or more runs of the recognizer. A run is meant to last the whole
     * message (`EXTRA_SEGMENTED_SESSION`), but recognizers that do not keep to it, and one that
     * loses the audio focus to a player, end at a pause. Then the next run starts where the
     * recognizer stopped reading, so the transcript does not stop in the middle.
     */
    private inner class Session(
        private val language: String,
        private val pcm: ByteArray,
        private val invoke: Invoke,
    ) {
        private val segments = mutableListOf<String>()
        private var finished = false
        private var run: Run? = null
        private var runs = 0
        val timeout = Runnable { fail("The speech recognizer did not answer", "timeout") }

        fun start(from: Int) {
            runs += 1
            val pipe = try {
                ParcelFileDescriptor.createPipe()
            } catch (error: IOException) {
                if (segments.isEmpty()) fail("No pipe for the audio", "internal") else succeed()
                return
            }
            val (read, write) = pipe
            val recognizer = SpeechRecognizer.createOnDeviceSpeechRecognizer(activity)
            val next = Run(this, recognizer, write, from)
            run = next
            recognizer.setRecognitionListener(next)
            recognizer.startListening(
                intent(language).apply {
                    putExtra(RecognizerIntent.EXTRA_AUDIO_SOURCE, read)
                    putExtra(RecognizerIntent.EXTRA_AUDIO_SOURCE_CHANNEL_COUNT, 1)
                    putExtra(RecognizerIntent.EXTRA_AUDIO_SOURCE_ENCODING, AudioFormat.ENCODING_PCM_16BIT)
                    putExtra(RecognizerIntent.EXTRA_AUDIO_SOURCE_SAMPLING_RATE, SAMPLE_RATE)
                    // One session over the whole message: results come in segments and the
                    // session ends when the audio does, not at the first pause.
                    putExtra(RecognizerIntent.EXTRA_SEGMENTED_SESSION, RecognizerIntent.EXTRA_AUDIO_SOURCE)
                    putExtra(RecognizerIntent.EXTRA_ENABLE_FORMATTING, RecognizerIntent.FORMATTING_OPTIMIZE_QUALITY)
                    putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, false)
                },
            )
            // The recognizer holds its own copy of the read end now.
            read.close()
            next.feed(pcm)
        }

        fun take(results: Bundle?) {
            results?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)
                ?.firstOrNull()
                ?.trim()
                ?.takeIf { it.isNotEmpty() }
                ?.let { segments.add(it) }
        }

        /** A run ended without an error: go on with what it did not read, or finish. */
        fun ended(ended: Run) {
            if (finished || ended !== run) return
            ended.close()
            thread(name = "zobel-ai-rest", isDaemon = true) {
                val readUpTo = ended.readUpTo()
                main.post {
                    if (finished || ended !== run) return@post
                    val rest = pcm.size - readUpTo
                    val moved = readUpTo > ended.from + PIPE_SLACK
                    if (rest >= BYTES_PER_SECOND && moved && runs < MAX_RUNS) start(readUpTo) else succeed()
                }
            }
        }

        fun succeed() {
            if (finished) return
            end()
            invoke.resolve(JSObject().put("text", segments.joinToString(" ").trim()))
        }

        fun fail(message: String, code: String) {
            if (finished) return
            run?.recognizer?.cancel()
            end()
            invoke.reject(message, code)
        }

        private fun end() {
            finished = true
            main.removeCallbacks(timeout)
            if (session === this) session = null
            run?.close()
        }
    }

    /** One run of the recognizer over the message from `from`, fed through a pipe. */
    private inner class Run(
        private val owner: Session,
        val recognizer: SpeechRecognizer,
        private val write: ParcelFileDescriptor,
        val from: Int,
    ) : RecognitionListener {
        @Volatile private var stopped = false
        @Volatile private var written = from
        private var writer: Thread? = null
        private var closed = false

        /**
         * Writes the audio without blocking, into a pipe kept small, so that what was written is
         * at most `PIPE_SLACK` ahead of what the recognizer read, and a run that ends can tell.
         */
        fun feed(pcm: ByteArray) {
            val fd = write.fileDescriptor
            try {
                Os.fcntlInt(fd, F_SETPIPE_SZ, PIPE_SLACK)
            } catch (_: ErrnoException) {
                // The default pipe holds more; the next run then repeats a little more.
            }
            try {
                Os.fcntlInt(fd, OsConstants.F_SETFL, OsConstants.O_NONBLOCK)
            } catch (_: ErrnoException) {
                // Blocking writes still work; stopping only waits for the recognizer to let go.
            }
            writer = thread(name = "zobel-ai-audio", isDaemon = true) {
                var offset = from
                while (offset < pcm.size && !stopped) {
                    try {
                        offset += Os.write(fd, pcm, offset, minOf(CHUNK, pcm.size - offset))
                        written = offset
                    } catch (error: ErrnoException) {
                        if (error.errno != OsConstants.EAGAIN) break
                        Thread.sleep(10)
                    } catch (_: IOException) {
                        break
                    }
                }
                try {
                    write.close()
                } catch (_: IOException) {
                }
            }
        }

        /** How far the recognizer read, once the writer has stopped: no further than written. */
        fun readUpTo(): Int {
            stopped = true
            writer?.join(2_000)
            return maxOf(from, written - PIPE_SLACK)
        }

        fun close() {
            if (closed) return
            closed = true
            stopped = true
            recognizer.destroy()
        }

        override fun onSegmentResults(segmentResults: Bundle) = owner.take(segmentResults)

        override fun onEndOfSegmentedSession() = owner.ended(this)

        override fun onResults(results: Bundle?) {
            owner.take(results)
            owner.ended(this)
        }

        override fun onError(error: Int) {
            when (error) {
                // Silence, or a pause: the run is over, perhaps before the message is.
                SpeechRecognizer.ERROR_NO_MATCH, SpeechRecognizer.ERROR_SPEECH_TIMEOUT -> owner.ended(this)
                SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS ->
                    owner.fail("The speech recognizer needs the microphone permission", "permission")
                SpeechRecognizer.ERROR_LANGUAGE_NOT_SUPPORTED, SpeechRecognizer.ERROR_LANGUAGE_UNAVAILABLE ->
                    owner.fail("The language is not installed for speech recognition", "language")
                SpeechRecognizer.ERROR_RECOGNIZER_BUSY ->
                    owner.fail("The speech recognizer is busy", "busy")
                else -> owner.fail("The speech recognizer failed ($error)", "recognizer")
            }
        }

        override fun onReadyForSpeech(params: Bundle?) {}
        override fun onBeginningOfSpeech() {}
        override fun onRmsChanged(rmsdB: Float) {}
        override fun onBufferReceived(buffer: ByteArray?) {}
        override fun onEndOfSpeech() {}
        override fun onPartialResults(partialResults: Bundle?) {}
        override fun onEvent(eventType: Int, params: Bundle?) {}
    }
}

/** Picks the recognizer's language for what the user chose. */
object Languages {
    /** Exact tag first, then any variant of the same language ("de" finds "de-DE"). */
    fun match(wanted: String, available: List<String>): String? {
        if (available.isEmpty()) return null
        if (wanted.isEmpty()) return null
        available.firstOrNull { it.equals(wanted, ignoreCase = true) }?.let { return it }
        val language = wanted.substringBefore('-').substringBefore('_').lowercase()
        return available.firstOrNull { it.substringBefore('-').substringBefore('_').lowercase() == language }
    }
}
