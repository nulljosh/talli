package com.nulljosh.talli

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.toggleable
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ExitToApp
import androidx.compose.material.icons.automirrored.filled.List
import androidx.compose.material.icons.filled.Check
import androidx.compose.material.icons.filled.DateRange
import androidx.compose.material.icons.filled.Email
import androidx.compose.material.icons.filled.Info
import androidx.compose.material.icons.filled.Lock
import androidx.compose.material3.Button
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalUriHandler
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.launch

private const val SELF_SERVE = "https://myselfserve.gov.bc.ca"
private const val REPORT = "$SELF_SERVE/Auth/MonthlyReports"
private const val SITE = "https://talli.jaybulb.com"
private const val CALENDAR = "https://calendar.google.com/calendar/render?cid=webcal://talli.jaybulb.com/api/open/pay-dates.ics"

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun HomePage(model: AppModel, open: (Inside) -> Unit) {
    val scope = model.scope
    val web = LocalUriHandler.current
    PullToRefreshBox(isRefreshing = model.busy, onRefresh = { scope.launch { model.refresh() } }) {
        Page {
            model.notice?.let { Card { Text(it, style = MaterialTheme.typography.bodyMedium, modifier = Modifier.padding(20.dp)) } }
            if (model.isReportDue) {
                Card {
                    Column(Modifier.padding(20.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                        Text("Your monthly report is due", style = MaterialTheme.typography.titleMedium)
                        Text(
                            "File it in My Self Serve by the 5th, or the next cheque can be held.",
                            style = MaterialTheme.typography.bodyMedium,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                        model.reports?.report?.takeIf { it.total > 0 }?.let {
                            Text("Net employment income for ${it.coversName}: ${money(it.total)}", style = MaterialTheme.typography.bodyMedium)
                        }
                        FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            SmallButton("Open the report") { web.openUri(REPORT) }
                            SmallButton("I filed it") { scope.launch { model.setFiled() } }
                        }
                    }
                }
            }
            if (model.asksAssistance) {
                Card {
                    Column(Modifier.padding(20.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                        Text("Do you have PWD status?", style = MaterialTheme.typography.titleMedium)
                        Text(
                            "Without it, there's a report to file every month. You can change this in Settings.",
                            style = MaterialTheme.typography.bodyMedium,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                        FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            SmallButton("Yes, I'm on PWD") { scope.launch { model.setAssistance("pwd") } }
                            SmallButton("No, income assistance") { scope.launch { model.setAssistance("income") } }
                        }
                    }
                }
            }
            PaymentCard(model)
            Card {
                if (isPaymentRowDue(model.today, model.next, model.isPaid)) {
                    PaidRow(model) { scope.launch { model.setPaid(it) } }
                    Line(52)
                }
                RowButton(Icons.Filled.DateRange, "Paydays") { open(Inside.Paydays) }
                Line(52)
                RowButton(Icons.AutoMirrored.Filled.List, "Details") { open(Inside.Details) }
            }
        }
    }
}

private fun assistanceName(income: Income) = if (income.kind == "income") "Income assistance" else "Disability assistance"

/** The amount, when it lands, and the benefits that add up to it. */
@Composable
private fun PaymentCard(model: AppModel) = Card {
    val amount = model.dashboard?.paymentAmount?.removePrefix("$")?.removeSuffix(".00")
    val quiet = MaterialTheme.colorScheme.onSurfaceVariant
    Column(Modifier.padding(20.dp)) {
        Text("Next payment", style = MaterialTheme.typography.titleSmall, color = quiet)
        Text(
            buildAnnotatedString {
                withStyle(SpanStyle(fontSize = 28.sp, color = quiet)) { append("$") }
                append(amount ?: "--")
            },
            fontSize = 56.sp,
            lineHeight = 64.sp,
            fontWeight = FontWeight.Bold,
            maxLines = 1,
            modifier = Modifier.semantics { contentDescription = if (amount == null) "No amount yet" else "$$amount" },
        )
        Row(Modifier.fillMaxWidth().padding(top = 4.dp), horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            Text(model.next?.long ?: "No date yet", style = MaterialTheme.typography.bodyLarge, modifier = Modifier.weight(1f))
            countdown(model.today, model.next)?.let {
                Text(it, style = MaterialTheme.typography.titleMedium, color = MaterialTheme.colorScheme.primary)
            }
        }
    }
    model.dashboard?.income?.let { income ->
        Line()
        Column(Modifier.padding(horizontal = 20.dp, vertical = 16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            Part(assistanceName(income), income.pwdMonthly)
            if (income.cdbMonthly > 0) Part("Canada Disability Benefit", income.cdbMonthly)
        }
    }
}

@Composable
private fun Part(label: String, amount: Double) = Row(Modifier.fillMaxWidth().semantics(mergeDescendants = true) {}, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
    Text(label, style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.weight(1f))
    Text(money(amount), style = MaterialTheme.typography.bodyMedium)
}

/** Tick off this month's cheque. A gold mark means it has been counted. */
@Composable
private fun PaidRow(model: AppModel, onChange: (Boolean) -> Unit) {
    val paid = model.isPaid
    Row(
        Modifier.fillMaxWidth().toggleable(paid, role = Role.Checkbox, onValueChange = onChange)
            .semantics { stateDescription = if (paid) "Paid" else "Not paid yet" }
            .heightIn(min = 56.dp).padding(horizontal = 16.dp, vertical = 8.dp),
        horizontalArrangement = Arrangement.spacedBy(12.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        val ring = if (paid) Modifier.background(Gold, CircleShape) else Modifier.border(2.dp, MaterialTheme.colorScheme.primary, CircleShape)
        Box(Modifier.size(24.dp).then(ring), contentAlignment = Alignment.Center) {
            if (paid) Icon(Icons.Filled.Check, contentDescription = null, tint = Color(0xFF1D1D1F), modifier = Modifier.size(16.dp))
        }
        Text("${model.today.monthName} payment", style = MaterialTheme.typography.bodyLarge, modifier = Modifier.weight(1f))
        Text(
            if (paid) "Paid" else "Paid yet?",
            style = MaterialTheme.typography.titleMedium,
            color = if (paid) MaterialTheme.colorScheme.onSurfaceVariant else MaterialTheme.colorScheme.primary,
        )
    }
}

@Composable
fun PaydaysPage(model: AppModel) = Page {
    val web = LocalUriHandler.current
    val coming = model.payDates.filter { it >= model.today }.take(12)
    if (coming.isEmpty()) {
        Text("No cheque dates yet. Pull down on Home to try again.", color = MaterialTheme.colorScheme.onSurfaceVariant)
    } else {
        Card {
            coming.forEachIndexed { i, day ->
                if (i > 0) Line()
                Fact(day.long, countdown(model.today, day).orEmpty(), day.year.takeIf { it != model.today.year }?.toString())
            }
        }
        Card { RowButton(Icons.Filled.DateRange, "Add them to Google Calendar") { web.openUri(CALENDAR) } }
    }
}

@Composable
fun DetailsPage(model: AppModel) = Page {
    val income = model.dashboard?.income
    if (income == null) {
        Text("Nothing to add up yet.", color = MaterialTheme.colorScheme.onSurfaceVariant)
    } else {
        Card {
            Fact("A month", money(income.totalMonthly))
            Line()
            Fact("A year", money(income.totalMonthly * 12), "At today's rate")
            Line()
            Fact("A week", money(income.totalMonthly * 12 / 52))
        }
    }
}

/** A rough federal estimate from the slips. The server does the maths; nothing is saved, and Talli files nothing. */
@Composable
fun TaxPage(model: AppModel) = Box(Modifier.imePadding()) {
    var pay by remember { mutableStateOf("") }
    var other by remember { mutableStateOf("") }
    var cpp by remember { mutableStateOf("") }
    var ei by remember { mutableStateOf("") }
    var result by remember { mutableStateOf<TalliApi.TaxEstimate?>(null) }
    val ready = pay.isNotBlank() || other.isNotBlank()
    fun estimate() {
        if (ready) model.scope.launch { result = model.estimateTax(TalliApi.TaxEstimateRequest(pay, other, cpp, ei)) }
    }
    Page {
        val quiet = MaterialTheme.colorScheme.onSurfaceVariant
        Text("Use the totals on your slips. Leave out your assistance: it is not taxed. Talli doesn't save these.", color = quiet)
        AmountField("Pay before deductions", "T4, box 14", pay, ::estimate) { pay = it; result = null }
        AmountField("CPP taken off your pay", "T4, box 16", cpp, ::estimate) { cpp = it; result = null }
        AmountField("EI taken off your pay", "T4, box 18", ei, ::estimate) { ei = it; result = null }
        AmountField("Other taxed income", "Like CPP or EI payments to you", other, ::estimate) { other = it; result = null }
        Button(
            onClick = ::estimate,
            enabled = ready,
            modifier = Modifier.fillMaxWidth().heightIn(min = 48.dp),
        ) { Text("Estimate") }
        result?.let { answer ->
            if (answer.lines.isNotEmpty()) {
                Card {
                    answer.lines.forEachIndexed { i, line ->
                        if (i > 0) Line()
                        Fact(line.label, money(line.amount.toDouble()))
                    }
                }
            }
            Text(answer.note, style = MaterialTheme.typography.bodyMedium, color = quiet, modifier = Modifier.semantics { liveRegion = LiveRegionMode.Polite })
        }
    }
}

/** The keypad covers the button, so its Done key (Enter on a computer) puts the keypad away and works out the estimate too. */
@Composable
private fun AmountField(label: String, detail: String, value: String, onDone: () -> Unit, onChange: (String) -> Unit) = OutlinedTextField(
    value = value,
    onValueChange = onChange,
    label = { Text(label) },
    supportingText = { Text(detail) },
    prefix = { Text("$") },
    singleLine = true,
    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal, imeAction = ImeAction.Done),
    keyboardActions = KeyboardActions(onDone = { defaultKeyboardAction(ImeAction.Done); onDone() }),
    modifier = Modifier.fillMaxWidth(),
)

@Composable
fun StatusPage(model: AppModel, open: (Inside) -> Unit) = Page {
    val web = LocalUriHandler.current
    Heading("Active benefits")
    Card {
        model.dashboard?.income?.let { income ->
            Fact(assistanceName(income), money(income.pwdMonthly), "Monthly")
            Line()
            if (income.cdbMonthly > 0) {
                Fact("Canada Disability Benefit", money(income.cdbMonthly), "Monthly")
                Line()
            }
        }
        Fact("GST/HST credit", nextGstCredit(model.today).short, "Every three months, on its own")
    }
    if (model.canEstimateTax) {
        Heading("Taxes")
        Card { RowButton(Icons.Filled.Info, "Estimate your federal tax") { open(Inside.Tax) } }
    }
    Heading("On the website for now")
    Card {
        RowButton(Icons.AutoMirrored.Filled.List, "Benefit finder, budget and other tools") { web.openUri(SITE) }
        Line(52)
        RowButton(Icons.Filled.Info, "My Self Serve") { web.openUri(SELF_SERVE) }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun MessagesPage(model: AppModel) {
    val scope = model.scope
    var open by remember { mutableStateOf<String?>(null) }
    val messages = model.dashboard?.messages.orEmpty()
    PullToRefreshBox(isRefreshing = model.busy, onRefresh = { scope.launch { model.refresh() } }, modifier = Modifier.fillMaxSize()) {
        Page {
            if (messages.isEmpty()) {
                Text("No messages from BC.", color = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.padding(20.dp))
                return@Page
            }
            Card {
                messages.forEachIndexed { i, message ->
                    if (i > 0) Line(40)
                    val unread = message.id !in model.readIds
                    Row(
                        Modifier.fillMaxWidth()
                            .clickable {
                                open = if (open == message.id) null else message.id
                                scope.launch { model.open(message) }
                            }
                            .semantics { if (unread) stateDescription = "Unread" }
                            .padding(16.dp),
                        horizontalArrangement = Arrangement.spacedBy(12.dp),
                    ) {
                        Box(Modifier.padding(top = 8.dp).size(8.dp).background(if (unread) MaterialTheme.colorScheme.primary else Color.Transparent, CircleShape))
                        Column(Modifier.weight(1f)) {
                            Text(
                                message.text,
                                style = MaterialTheme.typography.bodyLarge,
                                fontWeight = if (unread) FontWeight.SemiBold else FontWeight.Normal,
                                maxLines = if (open == message.id) Int.MAX_VALUE else 2,
                            )
                            val sent = message.timestamp?.let { Day.parse(it)?.long ?: it }
                            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                if (sent != null) Text(sent, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                                if (message.actionRequired) Text("Needs an answer", style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.error)
                            }
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun Choice(title: String, detail: String, chosen: Boolean, onChoose: () -> Unit) = Row(
    Modifier.fillMaxWidth().selectable(chosen, role = Role.RadioButton, onClick = onChoose).heightIn(min = 56.dp).padding(horizontal = 20.dp, vertical = 8.dp),
    verticalAlignment = Alignment.CenterVertically,
) {
    Column(Modifier.weight(1f)) {
        Text(title, style = MaterialTheme.typography.bodyLarge)
        Text(detail, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
    }
    if (chosen) Icon(Icons.Filled.Check, contentDescription = null, tint = MaterialTheme.colorScheme.primary)
}

@Composable
fun SettingsPage(model: AppModel) = Page {
    val scope = model.scope
    val web = LocalUriHandler.current
    Heading("Assistance")
    Card {
        val kind = model.reports?.assistance
        Choice("PWD", "Report any month you earn, or when something changes", kind == "pwd") { scope.launch { model.setAssistance("pwd") } }
        Line()
        Choice("Income assistance", "A report to file every month", kind == "income") { scope.launch { model.setAssistance("income") } }
    }
    Card {
        RowButton(Icons.Filled.Lock, "Privacy") { web.openUri("$SITE/privacy") }
        Line(52)
        RowButton(Icons.Filled.Email, "Get help") { web.openUri("mailto:info@jaybulb.com") }
    }
    Card { RowButton(Icons.AutoMirrored.Filled.ExitToApp, "Sign out", tint = MaterialTheme.colorScheme.error) { scope.launch { model.signOut() } } }
    Spacer(Modifier.size(0.dp))
    Text("Talli ${model.version}. Not part of the BC government.", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.padding(horizontal = 20.dp))
}
