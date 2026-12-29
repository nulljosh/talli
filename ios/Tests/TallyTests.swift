import UserNotifications
import WatchConnectivity
import XCTest
@testable import Talli

// MARK: - DateParsing

final class DateParsingTests: XCTestCase {
    func testISO8601() {
        XCTAssertNotNil(DateParsing.parse("2026-05-15T10:30:00Z"))
    }

    func testISO8601WithMillis() {
        XCTAssertNotNil(DateParsing.parse("2026-05-15T10:30:00.000Z"))
    }

    func testDateTimeSpaceSeparated() {
        XCTAssertNotNil(DateParsing.parse("2026-05-15 10:30:00"))
    }

    func testDateOnly() {
        XCTAssertNotNil(DateParsing.parse("2026-05-15"))
    }

    func testMonthDayYear() {
        XCTAssertNotNil(DateParsing.parse("May 15, 2026"))
    }

    func testEmptyString() {
        XCTAssertNil(DateParsing.parse(""))
    }

    func testGarbage() {
        XCTAssertNil(DateParsing.parse("not-a-date"))
    }

    func testFutureDate() throws {
        let date = try XCTUnwrap(DateParsing.parse("2099-01-01"))
        XCTAssertGreaterThan(date, Date())
    }

    func testPastDate() throws {
        let date = try XCTUnwrap(DateParsing.parse("2020-01-01"))
        XCTAssertLessThan(date, Date())
    }

    func testRoundtripDateOnly() throws {
        let raw = "2026-06-15"
        let date = try XCTUnwrap(DateParsing.parse(raw))
        let components = Calendar.current.dateComponents([.year, .month, .day], from: date)
        XCTAssertEqual(components.year, 2026)
        XCTAssertEqual(components.month, 6)
        XCTAssertEqual(components.day, 15)
    }
}

// MARK: - DashboardData decoding

final class DashboardDataDecodingTests: XCTestCase {
    private func decode(_ json: String) throws -> DashboardData {
        try JSONDecoder().decode(DashboardData.self, from: Data(json.utf8))
    }

    func testStringMessages() throws {
        let data = try decode("""
        {"payment_amount":"$1,000.00","next_date":"2026-06-15","messages":["Hello","World"]}
        """)
        XCTAssertEqual(data.statusMessages.count, 2)
        XCTAssertEqual(data.statusMessages[0].text, "Hello")
        XCTAssertEqual(data.statusMessages[1].text, "World")
    }

    func testObjectMessages() throws {
        let data = try decode("""
        {"payment_amount":"$1,000.00","next_date":"2026-06-15","messages":[
            {"id":"abc","subject":"Notice","body":"Your payment","date":"2026-05-01"}
        ]}
        """)
        XCTAssertEqual(data.statusMessages.count, 1)
        XCTAssertEqual(data.statusMessages[0].id, "abc")
        XCTAssertTrue(data.statusMessages[0].text.contains("Notice"))
        XCTAssertTrue(data.statusMessages[0].text.contains("Your payment"))
        XCTAssertEqual(data.statusMessages[0].timestamp, "2026-05-01")
    }

    func testMalformedBlockKeepsAmountAndDate() throws {
        // 4.0 regression: earnings.over came as a Bool and the whole dashboard decoded to "--"
        let data = try decode("""
        {"payment_amount":"$1,260","next_date":"2026-10-21","messages":[],
         "earnings":{"year":2026,"earned":0,"exemption":16200,"left":16200,"over":false}}
        """)
        XCTAssertEqual(data.paymentAmount, "$1,260")
        XCTAssertEqual(data.nextPaymentDate, "2026-10-21")
    }

    func testServerShapeMessages() throws {
        // /api/mobile sends {id, text, timestamp} — regression: these decoded to empty text and were filtered out
        let data = try decode("""
        {"payment_amount":"$1,000.00","next_date":"2026-06-15","messages":[
            {"id":"h1","text":"Your cheque has been issued","timestamp":"2026-06-20"}
        ]}
        """)
        XCTAssertEqual(data.statusMessages.count, 1)
        XCTAssertEqual(data.statusMessages[0].text, "Your cheque has been issued")
        XCTAssertEqual(data.statusMessages[0].timestamp, "2026-06-20")
    }

    func testObjectMessageMissingSubject() throws {
        let data = try decode("""
        {"payment_amount":"$1,000.00","next_date":"2026-06-15","messages":[
            {"id":"abc","body":"Body only","date":"2026-05-01"}
        ]}
        """)
        XCTAssertEqual(data.statusMessages.count, 1)
        XCTAssertEqual(data.statusMessages[0].text, "Body only")
    }

    func testObjectMessageMissingBody() throws {
        let data = try decode("""
        {"payment_amount":"$1,000.00","next_date":"2026-06-15","messages":[
            {"id":"abc","subject":"Subject only"}
        ]}
        """)
        XCTAssertEqual(data.statusMessages.count, 1)
        XCTAssertEqual(data.statusMessages[0].text, "Subject only")
    }

    func testObjectMessageBothNilFiltered() throws {
        let data = try decode("""
        {"payment_amount":"$1,000.00","next_date":"2026-06-15","messages":[
            {"id":"abc"}
        ]}
        """)
        XCTAssertEqual(data.statusMessages.count, 0)
    }

    func testMissingMessagesKey() throws {
        let data = try decode("""
        {"payment_amount":"$500.00","next_date":"2026-06-15"}
        """)
        XCTAssertEqual(data.statusMessages.count, 0)
    }

    func testEmptyMessagesArray() throws {
        let data = try decode("""
        {"payment_amount":"$500.00","next_date":"2026-06-15","messages":[]}
        """)
        XCTAssertEqual(data.statusMessages.count, 0)
    }

    func testNilPaymentAmount() throws {
        let data = try decode("""
        {"next_date":"2026-06-15","messages":[]}
        """)
        XCTAssertNil(data.paymentAmount)
    }

    func testNilNextDate() throws {
        let data = try decode("""
        {"payment_amount":"$1,000.00","messages":[]}
        """)
        XCTAssertNil(data.nextPaymentDate)
    }

    func testObjectMessageIdFallsBackToUUID() throws {
        let data = try decode("""
        {"messages":[{"subject":"No ID"}]}
        """)
        XCTAssertEqual(data.statusMessages.count, 1)
        XCTAssertFalse(data.statusMessages[0].id.isEmpty)
    }
}

// MARK: - AppState computed properties

@MainActor
final class AppStateComputedTests: XCTestCase {
    private var state: AppState!

    override func setUp() async throws {
        state = AppState()
    }

    // paymentAmountText

    func testPaymentAmountTextNoDashboard() {
        XCTAssertEqual(state.paymentAmountText, "--")
    }

    func testPaymentAmountTextNilValue() {
        state.dashboard = DashboardData(paymentAmount: nil, nextPaymentDate: nil, statusMessages: [])
        XCTAssertEqual(state.paymentAmountText, "--")
    }

    func testPaymentAmountTextPresent() {
        state.dashboard = DashboardData(paymentAmount: "$1,000.00", nextPaymentDate: nil, statusMessages: [])
        XCTAssertEqual(state.paymentAmountText, "$1,000.00")
    }

    // parsedPaymentAmount

    func testParsedPaymentAmountNil() {
        XCTAssertNil(state.parsedPaymentAmount)
    }

    func testParsedPaymentAmountDollarSign() {
        state.dashboard = DashboardData(paymentAmount: "$1,234.56", nextPaymentDate: nil, statusMessages: [])
        XCTAssertEqual(state.parsedPaymentAmount!, 1234.56, accuracy: 0.001)
    }

    func testParsedPaymentAmountNoSymbol() {
        state.dashboard = DashboardData(paymentAmount: "999.00", nextPaymentDate: nil, statusMessages: [])
        XCTAssertEqual(state.parsedPaymentAmount!, 999.0, accuracy: 0.001)
    }

    func testParsedPaymentAmountGarbage() {
        state.dashboard = DashboardData(paymentAmount: "N/A", nextPaymentDate: nil, statusMessages: [])
        XCTAssertNil(state.parsedPaymentAmount)
    }

    // countdownText

    func testCountdownTextNoDashboard() {
        XCTAssertEqual(state.countdownText, "--")
    }

    func testCountdownTextToday() {
        let formatter = DateFormatter()
        formatter.dateFormat = "yyyy-MM-dd"
        let todayStr = formatter.string(from: Calendar.current.startOfDay(for: Date()))
        state.dashboard = DashboardData(paymentAmount: nil, nextPaymentDate: todayStr, statusMessages: [])
        XCTAssertEqual(state.countdownText, "Today")
    }

    func testCountdownTextPast() {
        state.dashboard = DashboardData(paymentAmount: nil, nextPaymentDate: "2020-01-01", statusMessages: [])
        XCTAssertEqual(state.countdownText, "Payment date passed")
    }

    func testCountdownTextFuture() {
        state.dashboard = DashboardData(paymentAmount: nil, nextPaymentDate: "2099-01-01", statusMessages: [])
        let text = state.countdownText
        XCTAssertTrue(text.hasSuffix("days") || text.hasSuffix("day"), "Expected 'N day(s)', got \(text)")
    }

    func testCountdownTextSingleDay() {
        let tomorrow = Calendar.current.date(byAdding: .day, value: 1, to: Calendar.current.startOfDay(for: Date()))!
        let formatter = DateFormatter()
        formatter.dateFormat = "yyyy-MM-dd"
        state.dashboard = DashboardData(paymentAmount: nil, nextPaymentDate: formatter.string(from: tomorrow), statusMessages: [])
        XCTAssertEqual(state.countdownText, "Tomorrow")
    }

    // daysUntilPayment

    func testDaysUntilPaymentNil() {
        XCTAssertNil(state.daysUntilPayment)
    }

    func testDaysUntilPaymentPast() {
        state.dashboard = DashboardData(paymentAmount: nil, nextPaymentDate: "2020-01-01", statusMessages: [])
        XCTAssertNil(state.daysUntilPayment)
    }

    func testDaysUntilPaymentToday() {
        let formatter = DateFormatter()
        formatter.dateFormat = "yyyy-MM-dd"
        let todayStr = formatter.string(from: Calendar.current.startOfDay(for: Date()))
        state.dashboard = DashboardData(paymentAmount: nil, nextPaymentDate: todayStr, statusMessages: [])
        XCTAssertEqual(state.daysUntilPayment, 0) // Home says "Today"
    }

    func testDaysUntilPaymentFuture() {
        let future = Calendar.current.date(byAdding: .day, value: 7, to: Date())!
        let formatter = DateFormatter()
        formatter.dateFormat = "yyyy-MM-dd"
        state.dashboard = DashboardData(paymentAmount: nil, nextPaymentDate: formatter.string(from: future), statusMessages: [])
        XCTAssertEqual(state.daysUntilPayment, 7)
    }

    // unreadMessageCount

    func testUnreadCountNoDashboard() {
        XCTAssertEqual(state.unreadMessageCount, 0)
    }

    func testUnreadCountAllUnread() {
        let msgs = [
            DashboardData.StatusMessage(id: "a", text: "A"),
            DashboardData.StatusMessage(id: "b", text: "B"),
        ]
        state.dashboard = DashboardData(paymentAmount: nil, nextPaymentDate: nil, statusMessages: msgs)
        state.readMessageIds = []
        XCTAssertEqual(state.unreadMessageCount, 2)
    }

    func testUnreadCountPartialRead() {
        let msgs = [
            DashboardData.StatusMessage(id: "a", text: "A"),
            DashboardData.StatusMessage(id: "b", text: "B"),
            DashboardData.StatusMessage(id: "c", text: "C"),
        ]
        state.dashboard = DashboardData(paymentAmount: nil, nextPaymentDate: nil, statusMessages: msgs)
        state.readMessageIds = ["a", "c"]
        XCTAssertEqual(state.unreadMessageCount, 1)
    }

    func testUnreadCountAllRead() {
        let msgs = [DashboardData.StatusMessage(id: "a", text: "A")]
        state.dashboard = DashboardData(paymentAmount: nil, nextPaymentDate: nil, statusMessages: msgs)
        state.readMessageIds = ["a"]
        XCTAssertEqual(state.unreadMessageCount, 0)
    }

    func testUnreadCountStaleReadIds() {
        // readMessageIds has IDs not in current messages — should not inflate count
        let msgs = [DashboardData.StatusMessage(id: "current", text: "New")]
        state.dashboard = DashboardData(paymentAmount: nil, nextPaymentDate: nil, statusMessages: msgs)
        state.readMessageIds = ["stale-id-1", "stale-id-2"]
        XCTAssertEqual(state.unreadMessageCount, 1)
    }

    // isPaid / paidDateText

    func testIsPaidNilStatus() {
        state.paidStatus = nil
        XCTAssertFalse(state.isPaid)
    }

    private var currentMonthKey: String {
        let c = Calendar.current; let now = Date()
        return String(format: "%04d-%02d", c.component(.year, from: now), c.component(.month, from: now))
    }

    func testIsPaidTrue() {
        state.paidStatus = PaidStatus(paidMonths: [currentMonthKey: "2026-05-15"])
        XCTAssertTrue(state.isPaid)
    }

    func testPaidDateTextEmptyValue() {
        state.paidStatus = PaidStatus(paidMonths: [currentMonthKey: ""])
        XCTAssertNil(state.paidDateText)
    }

    func testPaidDateTextParsed() {
        state.paidStatus = PaidStatus(paidMonths: [currentMonthKey: "2026-05-15"])
        XCTAssertNotNil(state.paidDateText)
    }
}

// MARK: - APIClientError descriptions

final class APIClientErrorTests: XCTestCase {
    func testUnauthorized() {
        XCTAssertEqual(APIClientError.unauthorized.errorDescription, "Session expired. Please sign in again.")
    }

    func testRateLimited() {
        XCTAssertEqual(APIClientError.rateLimited.errorDescription, "Too many sign-in attempts. Wait 15 minutes and try again.")
    }

    func testServerError() {
        XCTAssertEqual(APIClientError.serverError(503).errorDescription, "Server error (503).")
        XCTAssertEqual(APIClientError.serverError(500).errorDescription, "Server error (500).")
    }

    func testInvalidResponse() {
        XCTAssertEqual(APIClientError.invalidResponse.errorDescription, "Invalid response from server.")
    }
}

// MARK: - LoginResponse decoding

final class LoginResponseTests: XCTestCase {
    func testSuccessTrue() throws {
        let json = #"{"success":true}"#
        let r = try JSONDecoder().decode(LoginResponse.self, from: Data(json.utf8))
        XCTAssertTrue(r.success)
        XCTAssertNil(r.error)
    }

    func testSuccessFalseWithError() throws {
        let json = #"{"success":false,"error":"Invalid credentials"}"#
        let r = try JSONDecoder().decode(LoginResponse.self, from: Data(json.utf8))
        XCTAssertFalse(r.success)
        XCTAssertEqual(r.error, "Invalid credentials")
    }
}

final class SupplementRowsTests: XCTestCase {
    @MainActor func testOneRowPerSupplement() {
        let e = { (id: String, date: String) in
            Supplements.Event(id: id, name: id, date: date, amount: 52, kind: "cheque", remindOn: date, remind: true)
        }
        let rows = SupplementsView.nextOfEach([e("transport", "2026-10-21"), e("transport", "2026-11-25"), e("diet", "2026-11-25"), e("transport", "2026-12-16")])
        XCTAssertEqual(rows.map(\.key), ["transport2026-10-21", "diet2026-11-25"])
    }
}

// MARK: - Home payment row

@MainActor
final class HomePaymentTests: XCTestCase {
    private func state(payday offset: Int) -> AppState {
        let state = AppState()
        let date = Calendar.current.date(byAdding: .day, value: offset, to: Date())!
        state.dashboard = DashboardData(
            paymentAmount: "$1,735.50",
            nextPaymentDate: date.formatted(Date.ISO8601FormatStyle(timeZone: .current).year().month().day()),
            statusMessages: []
        )
        state.paidStatus = nil
        return state
    }

    func testPaydayItselfCountsAsToday() {
        XCTAssertEqual(state(payday: 0).daysUntilPayment, 0)
        XCTAssertNil(state(payday: -1).daysUntilPayment)
    }

    func testAsksOnlyOnceTheChequeIsDue() {
        XCTAssertTrue(state(payday: 0).isPaymentRowDue)
        XCTAssertTrue(state(payday: 1).isPaymentRowDue)
        // 31 days out is always next month, so this month's cheque is behind us
        XCTAssertTrue(state(payday: 31).isPaymentRowDue)
    }

    func testCentsAreKept() {
        let state = state(payday: 5)
        XCTAssertTrue(state.exactMoneyText(1535.5).hasSuffix("1,535.50"))
        XCTAssertTrue(state.exactMoneyText(200).hasSuffix("200"))
    }
}

final class SyncRuleTests: XCTestCase {
    private let now = Date(timeIntervalSince1970: 1_800_000_000)

    func testReadsAgainAfterAnHourAndNotBefore() {
        XCTAssertTrue(SyncRule.isDue(lastTry: nil, now: now))
        XCTAssertFalse(SyncRule.isDue(lastTry: now.addingTimeInterval(-3599), now: now))
        XCTAssertTrue(SyncRule.isDue(lastTry: now.addingTimeInterval(-3600), now: now))
    }

    func testAClockSetBackDoesNotStopTheSync() {
        XCTAssertTrue(SyncRule.isDue(lastTry: now.addingTimeInterval(86_400), now: now))
    }

    func testHomeStaysQuietForAWeek() {
        XCTAssertFalse(SyncRule.isOverdue(lastSync: nil, now: now))
        XCTAssertFalse(SyncRule.isOverdue(lastSync: now.addingTimeInterval(-7 * 86_400), now: now))
        XCTAssertTrue(SyncRule.isOverdue(lastSync: now.addingTimeInterval(-7 * 86_400 - 1), now: now))
    }
}

// MARK: - Alberta and Ontario Home

@MainActor
final class ProvinceHomeTests: XCTestCase {
    func testReadsTheTypedAmount() {
        XCTAssertEqual(ProvinceView.amount("1940"), 1940)
        XCTAssertEqual(ProvinceView.amount("$1,940"), 1940)
        XCTAssertEqual(ProvinceView.amount("1,436.50"), 1436.5)
        XCTAssertEqual(ProvinceView.amount("1436,50"), 1436.5)
        XCTAssertEqual(ProvinceView.amount("1940."), 1940)
        for empty in ["", "0", ".", "abc"] { XCTAssertNil(ProvinceView.amount(empty), empty) }
    }

    func testCountsDaysToTheCheque() throws {
        let now = try XCTUnwrap(Calendar.current.date(from: DateComponents(year: 2026, month: 10, day: 27, hour: 15)))
        XCTAssertEqual(ProvinceView.daysUntil("2026-10-27", from: now), 0)
        XCTAssertEqual(ProvinceView.daysUntil("2026-10-30", from: now), 3)
        XCTAssertNil(ProvinceView.daysUntil("2026-10-26", from: now))
    }
}

// MARK: - Taxes

final class TaxTimeTests: XCTestCase {
    /// Saving replaces the whole list, so a year too old to show must stay in it.
    func testTappingAYearKeepsTheOthers() throws {
        let json = """
        {"year":2025,"due":"2026-04-30","late":true,"filed":false,"filedYears":["2010","2024"],
         "years":[{"year":"2025","filed":false},{"year":"2024","filed":true}],
         "slips":[{"id":"t4","name":"T4","why":"w"}],
         "claims":[{"id":"dtc","name":"n","link":"https://www.canada.ca","why":"w"}],
         "fileWith":[{"name":"n","note":"n","link":"https://www.canada.ca"}],
         "us":{"note":"n","link":"https://www.irs.gov"}}
        """
        let d = try JSONDecoder().decode(TaxTime.self, from: Data(json.utf8))
        XCTAssertEqual(d.toggling(d.years[0]), ["2010", "2024", "2025"])
        XCTAssertEqual(d.toggling(d.years[1]), ["2010"])
    }
}

// MARK: - Reminders

final class ReminderDayTests: XCTestCase {
    private let calendar = Calendar.current

    /// The 20th of next month, so every reminder is still ahead whatever day the test runs.
    private func the20th() throws -> Date {
        let nextMonth = try XCTUnwrap(calendar.date(byAdding: .month, value: 1, to: Date()))
        var parts = calendar.dateComponents([.year, .month], from: nextMonth)
        parts.day = 20
        return try XCTUnwrap(calendar.date(from: parts))
    }

    /// Asks iOS itself when the reminder will go off.
    private func assertGoesOff(_ fireDate: Date?, day: Int, monthsAfter: Int, _ now: Date, line: UInt = #line) throws {
        let next = try XCTUnwrap(PaydayNotificationScheduler.trigger(for: XCTUnwrap(fireDate, line: line)).nextTriggerDate(), line: line)
        let month = try XCTUnwrap(calendar.date(byAdding: .month, value: monthsAfter, to: now))
        XCTAssertTrue(calendar.isDate(next, equalTo: month, toGranularity: .month), "\(next)", line: line)
        let parts = calendar.dateComponents([.day, .hour, .minute], from: next)
        XCTAssertEqual([parts.day, parts.hour, parts.minute], [day, 9, 0], line: line)
    }

    func testPaydayReminderGoesOffTheDayBefore() throws {
        let now = try the20th()
        let payday = try XCTUnwrap(calendar.date(byAdding: .day, value: 5, to: now))
        try assertGoesOff(PaydayNotificationScheduler.paydayReminderFireDate(paymentDate: payday, from: now), day: 24, monthsAfter: 0, now)
    }

    func testReportRemindersGoOffOnTheFirstAndFourth() throws {
        let now = try the20th()
        try assertGoesOff(PaydayNotificationScheduler.nextReportingWindowFireDate(from: now), day: 1, monthsAfter: 1, now)
        try assertGoesOff(PaydayNotificationScheduler.reportNudgeFireDate(from: now, currentMonthFiled: false), day: 4, monthsAfter: 1, now)
    }

    /// The reminder brings people in on the 1st. That visit must set next month's, not one already past.
    func testOpeningTalliOnTheFirstSetsNextMonthsReminder() throws {
        var parts = calendar.dateComponents([.year, .month], from: try the20th())
        parts.day = 1
        parts.hour = 14
        let now = try XCTUnwrap(calendar.date(from: parts))
        try assertGoesOff(PaydayNotificationScheduler.nextReportingWindowFireDate(from: now), day: 1, monthsAfter: 1, now)
    }

    func testSupplementAndLateChequeRemindersKeepTheServersDay() throws {
        func parts(_ date: Date?) throws -> [Int?] {
            let p = calendar.dateComponents([.year, .month, .day, .hour, .minute], from: try XCTUnwrap(date))
            return [p.year, p.month, p.day, p.hour, p.minute]
        }
        XCTAssertEqual(try parts(SupplementReminders.fireDate(on: "2026-10-20")), [2026, 10, 20, 9, 0])
        XCTAssertEqual(try parts(MissedPaymentReminders.fireDate(on: "2026-10-22")), [2026, 10, 22, 10, 0])
        XCTAssertNil(SupplementReminders.fireDate(on: ""))
        XCTAssertNil(MissedPaymentReminders.fireDate(on: ""))
    }
}

// MARK: - Locked papers

final class VaultCryptoTests: XCTestCase {
    private let salt = Data(0..<16)
    private let text = Data("Talli vault test".utf8)

    /// The same bytes as tools/vault-vector.json, locked by the web code.
    func testOpensAPaperLockedOnTheWeb() throws {
        let hex = Array("016465666768696a6b6c6d6e6fde81e3eed52b8e04f4b569c50776cfacffb8b4ba83628885fb4ed3f59565e09b")
        let sealed = Data(try stride(from: 0, to: hex.count, by: 2).map { try XCTUnwrap(UInt8(String(hex[$0...$0 + 1]), radix: 16)) })
        let key = try VaultCrypto.deriveKey(passphrase: "correct horse battery staple", salt: salt)
        XCTAssertEqual(try VaultCrypto.open(sealed, key: key), text)
    }

    func testOnlyTheRightPassphraseOpensIt() throws {
        let key = try VaultCrypto.deriveKey(passphrase: "caf\u{e9}", salt: salt)
        let sealed = try VaultCrypto.seal(text, key: key)
        XCTAssertNil(sealed.range(of: text), "the paper can be read without the passphrase")
        // The same word with its accent typed the other way
        XCTAssertEqual(try VaultCrypto.open(sealed, key: VaultCrypto.deriveKey(passphrase: "cafe\u{301}", salt: salt)), text)
        XCTAssertThrowsError(try VaultCrypto.open(sealed, key: VaultCrypto.deriveKey(passphrase: "cafe", salt: salt)))
    }

    func testAChangedPaperDoesNotOpen() throws {
        let key = try VaultCrypto.deriveKey(passphrase: "correct horse battery staple", salt: salt)
        var sealed = try VaultCrypto.seal(text, key: key)
        sealed[sealed.count - 1] ^= 1
        XCTAssertThrowsError(try VaultCrypto.open(sealed, key: key))
    }
}

// MARK: - Watch handoff

/// Gives the Watch's code what the iPhone sends. The radio link between them needs real devices.
final class WatchHandoffTests: XCTestCase {
    private func receive(_ token: String) {
        PhoneSync.shared.session(WCSession.default, didReceiveApplicationContext: ["api_token": token])
    }

    func testTheWatchFollowsThePhoneInAndOut() {
        let cache = "cache_summary"
        receive("first")
        XCTAssertEqual(WatchAPI.shared.apiToken, "first")

        UserDefaults.standard.set(Data([1]), forKey: cache)
        receive("first")
        XCTAssertNotNil(UserDefaults.standard.data(forKey: cache), "the same person keeps their amounts")

        receive("") // signed out on the iPhone
        XCTAssertEqual(WatchAPI.shared.apiToken, "")
        XCTAssertNil(UserDefaults.standard.data(forKey: cache), "the last person's amounts are still there")
    }
}

// MARK: - Signing out

@MainActor
final class SignOutTests: XCTestCase {
    /// On a shared phone, the next person must not see the last one's payments.
    func testNothingOfThePersonIsLeft() {
        let state = AppState()
        let keys = [AppState.Constants.dashboardCacheKey, AppState.Constants.lastSyncKey] + ProvinceView.keys
        keys.forEach { UserDefaults.standard.set("x", forKey: $0) }
        state.saveAvatarData(Data([1]))
        state.lastSyncDate = Date()
        state.reportMonths = ["2026-12": "filed"]
        state.readMessageIds = ["1"]
        state.assistance = .pwd
        state.pwdApproved = true

        state.clearPerson()

        keys.forEach { XCTAssertNil(UserDefaults.standard.object(forKey: $0), $0) }
        XCTAssertNil(state.dashboard)
        XCTAssertNil(state.avatarImageData)
        XCTAssertNil(AppState().avatarImageData, "the picture is still on disk")
        XCTAssertNil(state.lastSyncDate)
        XCTAssertNil(state.paidStatus)
        XCTAssertNil(state.assistance)
        XCTAssertTrue(state.reportMonths.isEmpty)
        XCTAssertTrue(state.readMessageIds.isEmpty)
        XCTAssertFalse(state.pwdApproved)
    }

    /// A paper opened from the vault is written unlocked so it can be shared.
    func testOpenedPapersAreGone() throws {
        let paper = VaultCrypto.openedFolder.appendingPathComponent("1/letter.pdf")
        try FileManager.default.createDirectory(at: paper.deletingLastPathComponent(), withIntermediateDirectories: true)
        try Data([1]).write(to: paper)

        AppState().clearPerson()

        XCTAssertFalse(FileManager.default.fileExists(atPath: paper.path), "an unlocked paper is still on disk")
    }
}
