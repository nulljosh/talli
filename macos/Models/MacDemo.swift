import Foundation

/// Made-up numbers for pictures and UI tests. On when UITEST_SNAPSHOT is set in the environment, so nothing real is ever
/// shown or fetched. An environment flag, not a launch argument: AppKit reads a bare argument as a file to open.
/// These come in pairs, which AppKit leaves alone:
///   -demoDays 29      days until the next payment (1 unless you say)
///   -demoTab 2        the tab to open on, 0 to 3
///   -demoLate YES     last month's cheque has not turned up
///   -demoSignedOut YES
///   -demoSize min     the window at its smallest, or "wide" for 1280 by 800, less if the screen is shorter
enum MacDemo {
    static let on = ProcessInfo.processInfo.environment["UITEST_SNAPSHOT"] != nil
    static var tab: Int { UserDefaults.standard.integer(forKey: "demoTab") }
    static var late: Bool { UserDefaults.standard.bool(forKey: "demoLate") }
    static var signedOut: Bool { UserDefaults.standard.bool(forKey: "demoSignedOut") }
    static var size: String? { UserDefaults.standard.string(forKey: "demoSize") }

    /// Days from today, so a picture never shows a payday that has passed.
    private static func day(_ offset: Int) -> String {
        let d = Calendar.current.date(byAdding: .day, value: offset, to: Date())!
        return d.formatted(Date.ISO8601FormatStyle(timeZone: .current).year().month().day())
    }

    static var dashboard: MacDashboardData {
        let days = UserDefaults.standard.object(forKey: "demoDays") == nil ? 1 : UserDefaults.standard.integer(forKey: "demoDays")
        return MacDashboardData(
            paymentAmount: "$1,750.00",
            nextPaymentDate: day(days),
            statusMessages: [
                .init(text: "Your monthly report has been received.", timestamp: day(-1), kind: "received"),
                .init(text: "PWD application resubmitted.", timestamp: day(-12), kind: "general")
            ],
            income: .init(pwdMonthly: 1550, cdbMonthly: 200, totalMonthly: 1750, yearTotal: 21000, yearRemaining: 1750, paymentsLeft: 1),
            earnings: .init(year: Calendar.current.component(.year, from: Date()), earned: 2900, exemption: 16200, left: 13300, over: 0),
            yearReview: .init(year: Calendar.current.component(.year, from: Date()), complete: false, items: [.init(date: day(-30), what: "Disability assistance", amount: 1550)],
                              totals: .init(benefits: 19250, credits: 600, earnings: 2900, all: 22750))
        )
    }

    static var supplements: Supplements {
        .init(profile: .init(items: [:]), derived: .init(
            items: [],
            upcoming: [.init(id: "diet", name: "Diet supplement", date: day(29), amount: 40, kind: "cheque", remindOn: day(28), remind: true)],
            monthly: 40
        ))
    }

    static var missedPayment: MissedPayment {
        guard late else { return .init(missed: nil, watch: []) }
        return .init(missed: .init(
            due: day(-3), month: String(day(-3).prefix(7)), daysLate: 3, cause: nil,
            steps: ["Check your bank account for a deposit.", "Call and ask if the cheque was issued."],
            say: "My cheque was due three days ago and has not arrived. Can you tell me if it was issued?",
            phone: "1-866-866-0800", link: "https://myselfserve.gov.bc.ca"
        ), watch: [])
    }
}
