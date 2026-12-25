package com.nulljosh.talli

import io.ktor.client.HttpClient
import io.ktor.client.plugins.HttpTimeout
import io.ktor.client.plugins.cookies.HttpCookies
import io.ktor.client.request.get
import io.ktor.client.request.header
import io.ktor.client.request.post
import io.ktor.client.request.setBody
import io.ktor.client.statement.HttpResponse
import io.ktor.client.statement.bodyAsText
import io.ktor.http.ContentType
import io.ktor.http.Url
import io.ktor.http.contentType
import kotlinx.coroutines.CancellationException
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json

open class TalliApiException(message: String) : Exception(message)
class SignedOutException : TalliApiException("Your sign-in ran out. Please sign in again.")

/** The same /api contract as ios/API/APIClient.swift. The session cookie the Worker sets is the sign-in. */
class TalliApi(
    store: SessionStore,
    private val baseUrl: String = "https://talli.jaybulb.com",
) {
    private val json = Json { ignoreUnknownKeys = true; isLenient = true }
    private val cookies = SavedCookies(Url(baseUrl).host, store)
    private val http = HttpClient {
        install(HttpCookies) { storage = cookies }
        install(HttpTimeout) {
            // /api/check waits on My Self Serve; the server gives up at 45s.
            requestTimeoutMillis = 60_000
            connectTimeoutMillis = 15_000
        }
    }

    @Serializable private data class LoginRequest(val username: String, val password: String)
    @Serializable private data class LoginResponse(val success: Boolean = false, val error: String? = null)
    @Serializable private data class ReadMessages(val readIds: List<String> = emptyList())
    @Serializable private data class PaidRequest(val paid: Boolean, val month: String)
    @Serializable private data class PaidMonths(val paidMonths: Map<String, String> = emptyMap())
    @Serializable private data class FiledRequest(val month: String, val filed: Boolean)
    @Serializable private data class PayDates(val dates: List<String> = emptyList())
    @Serializable private data class ProfileRequest(val status: String)

    /** [assistance] is "pwd", "income", or null until they say. Asked only once the server has answered. */
    @Serializable data class Reports(
        val reportMonths: Map<String, String> = emptyMap(),
        val pwdApproved: Boolean = true,
        val assistance: String? = null,
        val report: Report? = null,
    )

    /** Last month's report from the money log (src/programs/report.js). On PWD only a month with earnings needs one. */
    @Serializable data class Report(val coversName: String = "", val needed: Boolean = false, val total: Double = 0.0)

    @Serializable private data class Taxes(val canEstimate: Boolean = false)

    /** What the person types, as typed. The server reads the numbers and saves nothing. */
    @Serializable data class TaxEstimateRequest(val pay: String, val other: String, val cpp: String, val ei: String)

    @Serializable data class TaxLine(val label: String, val amount: Int)

    /** src/programs/taxes.js. No lines means [note] says why. */
    @Serializable data class TaxEstimate(val lines: List<TaxLine> = emptyList(), val note: String = "")

    /** Null when signed in, otherwise what to tell the person. Never tried twice: BCeID locks after a few misses. */
    suspend fun login(username: String, password: String): String? {
        val res = try {
            http.post("$baseUrl/api/login") {
                contentType(ContentType.Application.Json)
                header("Accept", "application/json")
                setBody(json.encodeToString(LoginRequest.serializer(), LoginRequest(username, password)))
            }
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            return OFFLINE
        }
        val answer = runCatching { json.decodeFromString(LoginResponse.serializer(), res.bodyAsText()) }.getOrNull()
            ?: return "Talli's server sent back something unexpected. Try again in a minute."
        return if (answer.success) null else answer.error ?: "That sign-in didn't work."
    }

    /** False only when the server says so. With no connection we stay signed in and say we're offline. */
    suspend fun isSignedIn(): Boolean = try {
        http.get("$baseUrl/api/session-check").status.value != 401
    } catch (e: CancellationException) {
        throw e
    } catch (e: Exception) {
        cookies.get(Url(baseUrl)).isNotEmpty()
    }

    suspend fun logout() {
        try {
            http.post("$baseUrl/api/logout")
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            // Signing out of this device still has to work with no connection.
        }
        cookies.clear()
    }

    suspend fun latest(): Dashboard = DashboardParser.parse(get("/api/mobile"))

    /** Reads My Self Serve again. False when it couldn't, so the app can say the numbers are older. */
    suspend fun sync(): Boolean = try {
        get("/api/check")
        true
    } catch (e: SignedOutException) {
        throw e
    } catch (e: TalliApiException) {
        false
    }

    suspend fun readMessages(): Set<String> =
        json.decodeFromString(ReadMessages.serializer(), get("/api/read-messages")).readIds.toSet()

    suspend fun markRead(ids: Set<String>): Set<String> =
        json.decodeFromString(ReadMessages.serializer(), post("/api/read-messages", json.encodeToString(ReadMessages.serializer(), ReadMessages(ids.toList())))).readIds.toSet()

    suspend fun paidMonths(): Map<String, String> =
        json.decodeFromString(PaidMonths.serializer(), get("/api/paid-status")).paidMonths

    suspend fun setPaid(month: String, paid: Boolean): Map<String, String> =
        json.decodeFromString(PaidMonths.serializer(), post("/api/paid-status", json.encodeToString(PaidRequest.serializer(), PaidRequest(paid, month)))).paidMonths

    suspend fun reports(): Reports = json.decodeFromString(Reports.serializer(), get("/api/report-status"))

    /** On PWD only a month with earnings needs a report; on income assistance every month does. */
    suspend fun setAssistance(kind: String) {
        post("/api/pwd-profile", json.encodeToString(ProfileRequest.serializer(), ProfileRequest(if (kind == "pwd") "approved" else "income")))
    }

    suspend fun setFiled(month: String, filed: Boolean): Map<String, String> =
        json.decodeFromString(Reports.serializer(), post("/api/report-status", json.encodeToString(FiledRequest.serializer(), FiledRequest(month, filed)))).reportMonths

    suspend fun payDates(): List<Day> =
        json.decodeFromString(PayDates.serializer(), get("/api/open/pay-dates")).dates.mapNotNull { Day.parse(it) }

    /** False when the server has no figures for the year people are filing. */
    suspend fun canEstimateTax(): Boolean = json.decodeFromString(Taxes.serializer(), get("/api/taxes")).canEstimate

    suspend fun estimateTax(request: TaxEstimateRequest): TaxEstimate = json.decodeFromString(
        TaxEstimate.serializer(),
        post(
            "/api/taxes/estimate",
            json.encodeToString(TaxEstimateRequest.serializer(), request),
            badInput = "Enter your income for the year in numbers. CPP and EI are only a small part of your pay.",
        ),
    )

    private suspend fun get(path: String): String = answer { http.get("$baseUrl$path") { header("Accept", "application/json") } }

    private suspend fun post(path: String, body: String, badInput: String? = null): String = answer(badInput) {
        http.post("$baseUrl$path") {
            contentType(ContentType.Application.Json)
            header("Accept", "application/json")
            setBody(body)
        }
    }

    private suspend fun answer(badInput: String? = null, call: suspend () -> HttpResponse): String {
        val res = try {
            call()
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            throw TalliApiException(OFFLINE)
        }
        return when (res.status.value) {
            in 200..299 -> res.bodyAsText()
            401 -> throw SignedOutException()
            429 -> throw TalliApiException("Too many tries. Wait 15 minutes and try again.")
            else -> throw TalliApiException(
                badInput.takeIf { res.status.value == 400 } ?: "Talli's server had a problem (${res.status.value}). Try again in a minute.",
            )
        }
    }

    private companion object {
        const val OFFLINE = "Can't reach Talli. Check your connection and try again."
    }
}
