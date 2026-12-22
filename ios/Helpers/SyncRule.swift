import Foundation

/// When the apps read My Self Serve by themselves, and when a missed read is worth mentioning. Shared by iPhone and Mac.
enum SyncRule {
    /// Coming back to the app reads the account again, but at most once an hour.
    static func isDue(lastTry: Date?, now: Date = Date()) -> Bool {
        guard let lastTry else { return true }
        return now.timeIntervalSince(lastTry) >= 3600 || lastTry > now
    }

    /// Home stays quiet about a missed read until a week has gone by without a good one.
    static func isOverdue(lastSync: Date?, now: Date = Date()) -> Bool {
        guard let lastSync else { return false }
        return now.timeIntervalSince(lastSync) > 7 * 86_400
    }
}

/// BC cheque days as a calendar that keeps itself up to date (src/calendar.js). No account, nothing personal in it.
enum ChequeCalendar {
    static let url = URL(string: "webcal://talli.jaybulb.com/api/open/pay-dates.ics")!
}
