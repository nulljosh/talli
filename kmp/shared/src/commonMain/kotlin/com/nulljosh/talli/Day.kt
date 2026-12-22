package com.nulljosh.talli

/** A calendar day with no time zone, so a cheque date never slides to the day before. */
data class Day(val year: Int, val month: Int, val day: Int) : Comparable<Day> {
    /** Days since 1970-01-01 (Howard Hinnant's days_from_civil). */
    val number: Int
        get() {
            val y = if (month <= 2) year - 1 else year
            val era = y.floorDiv(400)
            val yearOfEra = y - era * 400
            val dayOfYear = (153 * (if (month > 2) month - 3 else month + 9) + 2) / 5 + day - 1
            return era * 146097 + yearOfEra * 365 + yearOfEra / 4 - yearOfEra / 100 + dayOfYear - 719468
        }

    /** "2026-12", how the server files a month. */
    val monthKey: String get() = "$year-${month.toString().padStart(2, '0')}"
    val monthName: String get() = MONTHS[month - 1]

    /** "Wednesday, December 23" */
    val long: String get() = "${WEEKDAYS[(number + 3).mod(7)]}, $monthName $day"

    /** "Dec 23" */
    val short: String get() = "${monthName.take(3)} $day"

    override fun compareTo(other: Day) = number.compareTo(other.number)

    companion object {
        private val MONTHS = listOf(
            "January", "February", "March", "April", "May", "June",
            "July", "August", "September", "October", "November", "December",
        )
        private val WEEKDAYS = listOf("Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday")
        private val ISO = Regex("""^(\d{4})-(\d{2})-(\d{2})""")
        private val WRITTEN = Regex("""^([A-Za-z]{3})[a-z]* (\d{1,2}), (\d{4})""")

        /** Reads "2026-12-23", with or without a time after it, and "Dec 23, 2026". */
        fun parse(raw: String?): Day? {
            val text = raw?.trim() ?: return null
            ISO.find(text)?.destructured?.let { (y, m, d) -> return of(y.toInt(), m.toInt(), d.toInt()) }
            WRITTEN.find(text)?.destructured?.let { (m, d, y) ->
                return of(y.toInt(), MONTHS.indexOfFirst { it.startsWith(m, ignoreCase = true) } + 1, d.toInt())
            }
            return null
        }

        private fun of(year: Int, month: Int, day: Int): Day? =
            if (month in 1..12 && day in 1..31) Day(year, month, day) else null
    }
}

/** "Today", "Tomorrow" or "in 5 days"; null once the day has passed. */
fun countdown(today: Day, to: Day?): String? {
    val days = (to ?: return null).number - today.number
    return when {
        days < 0 -> null
        days == 0 -> "Today"
        days == 1 -> "Tomorrow"
        else -> "in $days days"
    }
}

/** This month's cheque is worth asking about from the day before it is due. Same rule as isPaymentRowDue on iPhone. */
fun isPaymentRowDue(today: Day, next: Day?, paid: Boolean): Boolean {
    if (paid || next == null || next < today) return true
    return next.number - today.number <= 1 || next.monthKey != today.monthKey
}

/** The GST/HST credit lands on the 5th of January, April, July and October. */
fun nextGstCredit(today: Day): Day =
    listOf(today.year, today.year + 1).flatMap { y -> listOf(1, 4, 7, 10).map { Day(y, it, 5) } }.first { it > today }

/** "$1,550", or "$1,550.42" when there are cents. */
fun money(value: Double): String {
    val cents = kotlin.math.round(kotlin.math.abs(value) * 100).toLong()
    val whole = (cents / 100).toString().reversed().chunked(3).joinToString(",").reversed()
    val rest = (cents % 100).toInt()
    return (if (value < 0) "-$" else "$") + whole + if (rest == 0) "" else "." + rest.toString().padStart(2, '0')
}
