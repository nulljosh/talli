package com.nulljosh.talli

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import kotlinx.coroutines.CoroutineScope

/** Everything the screens show. */
class AppModel(
    private val platform: Platform,
    /** Lives as long as the app, so leaving a page never cuts off what it started. */
    val scope: CoroutineScope,
) {
    private val api = TalliApi(platform.store, platform.server)

    var starting by mutableStateOf(true); private set
    var signedIn by mutableStateOf(false); private set
    var busy by mutableStateOf(false); private set
    var notice by mutableStateOf<String?>(null); private set
    var dashboard by mutableStateOf<Dashboard?>(null); private set
    var readIds by mutableStateOf(emptySet<String>()); private set
    var paidMonths by mutableStateOf(emptyMap<String, String>()); private set
    var reports by mutableStateOf<TalliApi.Reports?>(null); private set
    var payDates by mutableStateOf(emptyList<Day>()); private set
    var canEstimateTax by mutableStateOf(false); private set

    val version get() = platform.version
    val today get() = platform.today()
    val next get() = Day.parse(dashboard?.nextDate)
    val isPaid get() = today.monthKey in paidMonths
    val unread get() = dashboard?.messages.orEmpty().count { it.id !in readIds }

    /** Open to file in the first five days of the month, for people who have to. */
    val isReportDue get() = reports?.let { (!it.pwdApproved || it.report?.needed == true) && today.day <= 5 && today.monthKey !in it.reportMonths } ?: false

    /** Ask which assistance they are on, once the server has said it does not know. */
    val asksAssistance get() = reports?.let { it.assistance == null } ?: false

    suspend fun start() {
        signedIn = api.isSignedIn()
        starting = false
        if (signedIn) load()
    }

    suspend fun signIn(username: String, password: String) {
        busy = true
        notice = api.login(username, password)
        busy = false
        if (notice != null) return
        signedIn = true
        refresh()
    }

    suspend fun signOut() {
        api.logout()
        forget(null)
    }

    /** What the server has now. */
    suspend fun load() = working { fetch() }

    /** Reads My Self Serve again, then shows it. */
    suspend fun refresh() = working {
        val fresh = api.sync()
        fetch()
        if (!fresh) notice = "Couldn't reach My Self Serve just now. These are the last numbers we have."
    }

    suspend fun setPaid(paid: Boolean) = quietly { paidMonths = api.setPaid(today.monthKey, paid) }

    suspend fun setFiled() = quietly { reports = reports?.copy(reportMonths = api.setFiled(today.monthKey, true)) }

    suspend fun setAssistance(kind: String) = quietly {
        api.setAssistance(kind)
        // The amounts depend on it, so read them again.
        fetch()
    }

    suspend fun open(message: StatusMessage) {
        if (message.id in readIds) return
        readIds = readIds + message.id
        quietly { readIds = api.markRead(readIds) }
    }

    /** A failure comes back as the note, so the page says it where the answer would be. */
    suspend fun estimateTax(request: TalliApi.TaxEstimateRequest): TalliApi.TaxEstimate = try {
        api.estimateTax(request)
    } catch (e: SignedOutException) {
        forget(e.message)
        TalliApi.TaxEstimate()
    } catch (e: TalliApiException) {
        TalliApi.TaxEstimate(note = e.message.orEmpty())
    }

    private suspend fun fetch() {
        dashboard = api.latest()
        // Any of these can fail on its own without hiding the payment.
        extra { paidMonths = api.paidMonths() }
        extra { readIds = api.readMessages() }
        extra { reports = api.reports() }
        extra { payDates = api.payDates() }
        extra { canEstimateTax = api.canEstimateTax() }
    }

    private suspend fun extra(step: suspend () -> Unit) = try {
        step()
    } catch (e: SignedOutException) {
        throw e
    } catch (e: TalliApiException) {
        // Keep what we had.
    }

    private suspend fun working(step: suspend () -> Unit) {
        busy = true
        notice = null
        quietly(step)
        busy = false
    }

    private suspend fun quietly(step: suspend () -> Unit) = try {
        step()
    } catch (e: SignedOutException) {
        forget(e.message)
    } catch (e: TalliApiException) {
        notice = e.message
    }

    private fun forget(why: String?) {
        signedIn = false
        dashboard = null
        readIds = emptySet()
        paidMonths = emptyMap()
        reports = null
        canEstimateTax = false
        notice = why
    }
}
