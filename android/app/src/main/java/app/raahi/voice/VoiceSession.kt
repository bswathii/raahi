package app.raahi.voice

import android.content.Context
import kotlinx.coroutines.channels.BufferOverflow
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharedFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asSharedFlow
import kotlinx.coroutines.flow.asStateFlow
import org.json.JSONObject

/** One assistant turn's state, as shown by the ride screen's orb and status pill. */
enum class AgentState { Unknown, Idle, Listening, Thinking, Speaking, Silent }

/** [Action] lines show what Raahi did ("✓ SMS sent to Rahul") from the device itself. */
enum class Speaker { Rider, Raahi, Action }

data class TranscriptLine(
    val key: String,
    val speaker: Speaker,
    val text: String,
    val isFinal: Boolean,
    val interrupted: Boolean = false,
    val failed: Boolean = false,
)

/** A finished rider utterance for one turn (typed or recognized on the device). */
data class RiderTurn(val turnId: Long, val text: String)

enum class ConnectionState { Disconnected, Connecting, Connected, Reconnecting }

/** A voice-connection failure with a message fit to show the rider. */
class VoiceException(message: String) : IOException(message)

sealed interface VoiceEvent {
    /** The voice left while the rider was still in the ride. */
    data object AgentLeft : VoiceEvent

    /** Reconnecting gave up (network gone for too long, credentials rejected). */
    data class ConnectionFailed(val reason: Int) : VoiceEvent
}

/**
 * One ride's voice connection.
 *
 * The hosted live-voice backend was retired with the legacy stack; this build keeps the ride's
 * voice local: safety alerts and action confirmations speak through the phone's own TTS
 * ([SafetyAlarm] path), and the ride screen shows the voice-offline panel if the rider asks for
 * the live assistant. The public surface is kept so the ride flow, safety layer and UI compile
 * unchanged; every remote piece reports its honest disconnected state.
 */
class VoiceSession(@Suppress("unused") context: Context) {

    private val _agentState = MutableStateFlow(AgentState.Unknown)
    val agentState: StateFlow<AgentState> = _agentState.asStateFlow()

    private val _agentPresent = MutableStateFlow(false)
    val agentPresent: StateFlow<Boolean> = _agentPresent.asStateFlow()

    private val _familyPresent = MutableStateFlow(false)
    /** Family (Live Guardian) is on the line. No live channel in this build: always false. */
    val familyPresent: StateFlow<Boolean> = _familyPresent.asStateFlow()

    private val _connection = MutableStateFlow(ConnectionState.Disconnected)
    val connection: StateFlow<ConnectionState> = _connection.asStateFlow()

    private val _transcript = MutableStateFlow<List<TranscriptLine>>(emptyList())
    val transcript: StateFlow<List<TranscriptLine>> = _transcript.asStateFlow()

    private val _events = MutableSharedFlow<VoiceEvent>(
        extraBufferCapacity = 4,
        onBufferOverflow = BufferOverflow.DROP_OLDEST,
    )
    val events: SharedFlow<VoiceEvent> = _events.asSharedFlow()

    private val _latency = MutableSharedFlow<TurnLatency>(
        extraBufferCapacity = 8,
        onBufferOverflow = BufferOverflow.DROP_OLDEST,
    )
    /** Per-reply latency breakdown. No live turns in this build: nothing is emitted. */
    val latency: SharedFlow<TurnLatency> = _latency.asSharedFlow()

    private val _riderTurns = MutableSharedFlow<RiderTurn>(extraBufferCapacity = 8, onBufferOverflow = BufferOverflow.DROP_OLDEST)
    /** Final rider utterances (none in this build: no remote recognizer is attached). */
    val riderTurns: SharedFlow<RiderTurn> = _riderTurns.asSharedFlow()

    /** Requests the backend may send mid-ride (GPS fix, earnings, SMS result). None in this build. */
    val serverRequests: SharedFlow<JSONObject> = MutableSharedFlow()

    private val _riderSpeaking = MutableStateFlow(false)
    /** The rider is talking (local voice activity). Static false without a live recognizer. */
    val riderSpeaking: StateFlow<Boolean> = _riderSpeaking.asStateFlow()

    private val _riderLevel = MutableStateFlow(0f)
    /** Loudness of the rider's mic, 0..1 (the orb follows it). */
    val riderLevel: StateFlow<Float> = _riderLevel.asStateFlow()

    private val _agentLevel = MutableStateFlow(0f)
    /** Loudness of Raahi's voice, 0..1. */
    val agentLevel: StateFlow<Float> = _agentLevel.asStateFlow()

    private val _micMuted = MutableStateFlow(false)
    val micMuted: StateFlow<Boolean> = _micMuted.asStateFlow()

    /** Keep audio focus while the phone rings (an incoming call may be announced). */
    @Volatile
    var keepAudioWhileRinging: Boolean = false

    /** Minutes of voice per ride on the public demo server; 0 = no limit. Not enforced locally. */
    @Volatile
    var timeLimitMinutes: Int? = null

    /**
     * Joins the ride's voice channel. The live voice service is not part of this build, so every
     * attempt fails with a message the ride screen shows; the ride itself carries on.
     */
    suspend fun join(@Suppress("unused") credentials: Any) {
        throw VoiceException("Raahi's live voice isn't part of this build. Crash detection, SOS and order scan still work.")
    }

    /** Leaves the voice channel. Nothing is connected: nothing to release. */
    fun leave() {
        _connection.value = ConnectionState.Disconnected
        _agentPresent.value = false
        _agentState.value = AgentState.Unknown
    }

    fun clearTranscript() {
        _transcript.value = emptyList()
    }

    fun setMicMuted(muted: Boolean) {
        _micMuted.value = muted
    }

    /** Shows a device-side action line ("✓ SMS sent to Rahul") in the transcript. */
    fun showActionLine(text: String, failed: Boolean = false) {
        _transcript.value = _transcript.value + TranscriptLine(
            key = "action-${System.nanoTime()}",
            speaker = Speaker.Action,
            text = text,
            isFinal = true,
            failed = failed,
        )
    }

    /** The voice is gone mid-ride; safety carries on. No live channel: nothing to report. */
    fun reportAgentGone() {
        _connection.value = ConnectionState.Disconnected
        _agentPresent.value = false
    }

    /** A phone call started (true) or ended (false). No live audio session: nothing to duck. */
    fun setPhoneCallActive(@Suppress("unused") active: Boolean) = Unit

    private companion object {
        // Kept for the JSON-typed serverRequests flow above.
        const val TAG = "VoiceSession"
    }
}
