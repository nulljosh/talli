package com.nulljosh.talli

import io.ktor.http.Cookie
import io.ktor.http.Url
import io.ktor.http.encodeCookieValue
import io.ktor.http.parseServerSetCookieHeader
import kotlinx.coroutines.test.runTest
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNull
import kotlin.test.assertTrue

class DayTest {
    @Test
    fun countsDaysAcrossYearsAndLeapDays() {
        assertEquals(0, Day(1970, 1, 1).number)
        assertEquals(1, Day(2027, 1, 1).number - Day(2026, 12, 31).number)
        assertEquals(2, Day(2028, 3, 1).number - Day(2028, 2, 28).number)
        assertEquals("Wednesday, December 23", Day(2026, 12, 23).long)
    }

    @Test
    fun readsEveryDateTheServerSends() {
        val day = Day(2026, 12, 23)
        assertEquals(day, Day.parse("2026-12-23"))
        assertEquals(day, Day.parse("2026-12-23T08:00:00.000Z"))
        assertEquals(day, Day.parse("Dec 23, 2026"))
        assertNull(Day.parse("soon"))
        assertNull(Day.parse(null))
    }

    @Test
    fun saysHowLongIsLeft() {
        val today = Day(2026, 12, 22)
        assertEquals("Today", countdown(today, today))
        assertEquals("Tomorrow", countdown(today, Day(2026, 12, 23)))
        assertEquals("in 29 days", countdown(today, Day(2027, 1, 20)))
        assertNull(countdown(today, Day(2026, 12, 21)))
    }

    @Test
    fun asksAboutTheChequeOnlyOnceItIsDue() {
        assertFalse(isPaymentRowDue(Day(2026, 12, 1), Day(2026, 12, 16), paid = false))
        assertTrue(isPaymentRowDue(Day(2026, 12, 15), Day(2026, 12, 16), paid = false))
        assertTrue(isPaymentRowDue(Day(2026, 12, 22), Day(2027, 1, 20), paid = false))
        assertTrue(isPaymentRowDue(Day(2026, 12, 1), Day(2026, 12, 16), paid = true))
    }

    @Test
    fun writesMoneyTheWayPeopleDo() {
        assertEquals("$1,550", money(1550.0))
        assertEquals("$1,483.42", money(1483.42))
        assertEquals("$0.05", money(0.05))
        assertEquals("$1,234,567", money(1234567.0))
    }

    @Test
    fun nextGstCreditRollsIntoTheNewYear() {
        assertEquals(Day(2027, 1, 5), nextGstCredit(Day(2026, 12, 22)))
        assertEquals(Day(2026, 4, 5), nextGstCredit(Day(2026, 1, 5)))
    }

    @Test
    fun signInSurvivesARestartAndOnlyGoesToTalli() = runTest {
        var disk: String? = null
        val store = object : SessionStore {
            override fun load() = disk
            override fun save(value: String?) { disk = value }
        }
        val home = Url("https://talli.jaybulb.com")
        SavedCookies(home.host, store).addCookie(home, Cookie("talli_auth", "a.b=c"))
        val next = SavedCookies(home.host, store)
        assertEquals("a.b=c", next.get(home).single().value)
        assertTrue(next.get(Url("https://example.com")).isEmpty())
        next.clear()
        assertNull(disk)
    }

    @Test
    fun sendsTheSignInBackExactlyAsItCame() = runTest {
        val home = Url("https://talli.jaybulb.com")
        val cookies = SavedCookies(home.host, object : SessionStore {
            override fun load(): String? = null
            override fun save(value: String?) = Unit
        })
        cookies.addCookie(home, parseServerSetCookieHeader("talli_auth=a.b%3Dc%2B1; Path=/; Max-Age=7200; HttpOnly"))
        val sent = cookies.get(home).single()
        assertEquals("a.b%3Dc%2B1", encodeCookieValue(sent.value, sent.encoding))
    }
}
