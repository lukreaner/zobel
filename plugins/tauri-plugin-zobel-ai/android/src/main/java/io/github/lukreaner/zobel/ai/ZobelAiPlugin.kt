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
        val pipe = try {
            ParcelFileDescriptor.createPipe()
        } catch (error: IOException) {
            invoke.reject("No pipe for the audio", "internal", error)
            return
        }
        val (read, write) = pipe
        val recognizer = SpeechRecognizer.createOnDeviceSpeechRecognizer(activity)
        val current = Session(recognizer, invoke)
        session = current
        recognizer.setRecognitionListener(current)
        val intent = intent(language).apply {
            putExtra(RecognizerIntent.EXTRA_AUDIO_SOURCE, read)
            putExtra(RecognizerIntent.EXTRA_AUDIO_SOURCE_CHANNEL_COUNT, 1)
            putExtra(RecognizerIntent.EXTRA_AUDIO_SOURCE_ENCODING, AudioFormat.ENCODING_PCM_16BIT)
            putExtra(RecognizerIntent.EXTRA_AUDIO_SOURCE_SAMPLING_RATE, SAMPLE_RATE)
            // One session over the whole message: results come in segments and the session
            // ends when the audio does, not at the first pause.
            putExtra(RecognizerIntent.EXTRA_SEGMENTED_SESSION, RecognizerIntent.EXTRA_AUDIO_SOURCE)
            putExtra(RecognizerIntent.EXTRA_ENABLE_FORMATTING, RecognizerIntent.FORMATTING_OPTIMIZE_QUALITY)
            putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, false)
        }
        recognizer.startListening(intent)
        // The recognizer holds its own copy of the read end now.
        read.close()
        thread(name = "zobel-ai-audio", isDaemon = true) {
            try {
                ParcelFileDescriptor.AutoCloseOutputStream(write).use { it.write(pcm) }
            } catch (_: IOException) {
                // The recognizer stopped reading: it reports why through the listener.
            }
        }
        // A recognizer that never answers must not hold the voice message forever.
        val seconds = pcm.size / BYTES_PER_SECOND
        main.postDelayed(current.timeout, (seconds * 3L + 30L) * 1000L)
    }

    private inner class Session(
        private val recognizer: SpeechRecognizer,
        private val invoke: Invoke,
    ) : RecognitionListener {
        private val segments = mutableListOf<String>()
        private var finished = false
        val timeout = Runnable { fail("The speech recognizer did not answer", "timeout") }

        private fun end() {
            finished = true
            main.removeCallbacks(timeout)
            if (session === this) session = null
            recognizer.destroy()
        }

        fun succeed() {
            if (finished) return
            end()
            invoke.resolve(JSObject().put("text", segments.joinToString(" ").trim()))
        }

        fun fail(message: String, code: String) {
            if (finished) return
            recognizer.cancel()
            end()
            invoke.reject(message, code)
        }

        private fun take(results: Bundle?) {
            results?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)
                ?.firstOrNull()
                ?.trim()
                ?.takeIf { it.isNotEmpty() }
                ?.let { segments.add(it) }
        }

        override fun onSegmentResults(segmentResults: Bundle) = take(segmentResults)

        override fun onEndOfSegmentedSession() = succeed()

        override fun onResults(results: Bundle?) {
            take(results)
            succeed()
        }

        override fun onError(error: Int) {
            when (error) {
                // Silence, or the end of the audio after the last words.
                SpeechRecognizer.ERROR_NO_MATCH, SpeechRecognizer.ERROR_SPEECH_TIMEOUT -> succeed()
                SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS ->
                    fail("The speech recognizer needs the microphone permission", "permission")
                SpeechRecognizer.ERROR_LANGUAGE_NOT_SUPPORTED, SpeechRecognizer.ERROR_LANGUAGE_UNAVAILABLE ->
                    fail("The language is not installed for speech recognition", "language")
                SpeechRecognizer.ERROR_RECOGNIZER_BUSY ->
                    fail("The speech recognizer is busy", "busy")
                else -> fail("The speech recognizer failed ($error)", "recognizer")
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
