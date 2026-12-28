package moe.sable.push

import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import java.util.Calendar

class ZobelQuietTest {
    private val profile = JSONObject("""{
      "scheduled": true, "from": "22:00", "until": "06:00", "days": [6],
      "direct": false, "mentions": false, "repeat": false, "calls": false
    }""")
    private val rule = JSONObject().put("id", "night").put("profile", profile)
    private val rules = JSONArray().put(rule)
    private val data = JSONObject().put("rules", rules)
    private val event = JSONObject().put("user_id", "@me:test").put("room_id", "!room:test")
    private val history = JSONObject()

    private fun at(day: Int, hour: Int, minute: Int = 0): Calendar = Calendar.getInstance().apply {
        clear()
        set(2026, Calendar.DECEMBER, day, hour, minute)
    }

    private fun muted(time: Calendar = at(26, 22), direct: Boolean = false, call: JSONObject? = null) =
        ZobelQuiet.muted(data, event, direct, call, time) { id, sender, event, now ->
            ZobelQuiet.repeatBlocked(history, id, sender, event, now)
        }

    @Test
    fun saturdayCrossesSundayBoundary() {
        assertFalse(muted(at(26, 21, 59)))
        assertTrue(muted(at(26, 22)))
        assertTrue(muted(at(27, 5, 59)))
        assertFalse(muted(at(27, 6)))
        assertFalse(muted(at(28, 1)))
    }

    @Test
    fun equalTimesMeanOneWholeDayFromThatTime() {
        profile.put("until", "22:00")
        assertFalse(muted(at(26, 21)))
        assertTrue(muted(at(26, 22)))
        assertTrue(muted(at(27, 21, 59)))
        assertFalse(muted(at(27, 22)))
    }

    @Test
    fun sameDayAndManualPrecedence() {
        profile.put("from", "12:00").put("until", "13:00")
        val noon = at(26, 12)
        val later = at(26, 13)
        assertTrue(muted(noon))
        assertFalse(muted(later))
        val next = JSONObject(rule.toString()).put("id", "next").put("targeted", true)
        rules.put(next)
        assertTrue(muted(noon))
        val override = JSONObject().put("id", "").put("until", later.timeInMillis)
        data.put("override", override)
        assertFalse(muted(noon))
        override.put("id", "next")
        assertFalse(muted(noon))
        profile.put("scheduled", false)
        override.put("id", "night")
        assertTrue(muted(noon))
        assertFalse(muted(later))
        profile.put("scheduled", true)
        override.put("id", "").put("until", noon.timeInMillis)
        assertTrue(muted(noon))
    }

    @Test
    fun targetedNetworkCanResolveToZeroRoomsAndExceptionsWin() {
        rule.put("targeted", true)
        assertFalse(muted())
        rule.put("blocked", JSONArray().put("!room:test"))
        assertTrue(muted())
        rule.put("allowed", JSONArray().put("!room:test"))
        assertFalse(muted())
    }

    @Test
    fun mentionsAndDirectChatsBypassOnlyWhenEnabled() {
        event.put("moe.sable.noisy", true)
        assertTrue(muted(direct = true))
        profile.put("mentions", true).put("direct", true)
        assertFalse(muted(direct = true))
        assertTrue(muted())
        event.put("content", JSONObject("""{"m.mentions":{"user_ids":["@other:test"]}}"""))
        assertTrue(muted())
        event.put("content", JSONObject("""{"m.mentions":{"user_ids":["@me:test"]}}"""))
        assertFalse(muted())
        event.remove("content")
        event.put(ZobelQuiet.MENTION, true)
        assertFalse(muted())
        event.remove(ZobelQuiet.MENTION)
        event.put("devices", JSONArray("""[{"tweaks":{"highlight":true}}]"""))
        assertFalse(muted())
    }

    @Test
    fun onlyAnotherCallFromTheSameSenderWithinThreeMinutesRings() {
        profile.put("repeat", true)
        val call = JSONObject().put("sender", "@alice:test").put("event_id", "one")
        assertTrue(muted(call = call))
        assertTrue(muted(call = call))
        assertTrue(muted(call = call.put("sender", "@bob:test").put("event_id", "two")))
        assertFalse(muted(at(26, 22, 3), call = call.put("sender", "@alice:test").put("event_id", "three")))
        assertTrue(muted(at(26, 22, 3), call = call.put("event_id", "one")))
        assertTrue(muted(at(26, 22, 7), call = call.put("event_id", "four")))
        assertTrue(muted(at(26, 22, 8), call = call.put("sender", "")))
        profile.put("calls", true)
        assertFalse(muted(call = call))
    }
}
