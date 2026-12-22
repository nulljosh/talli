import Foundation

/// A monthly income framed as rates, matching the web dashboard's list. Shared by iPhone and Mac.
enum IncomeRates {
    /// BC minimum wage, indexed every June 1. Update the constant, nothing else.
    private static let bcMinimumWage = 17.85
    private static let fullTimeHoursPerMonth = 40.0 * 52 / 12

    static func list(monthly total: Double?) -> [(label: String, value: String)] {
        guard let total, total > 0 else { return [] }
        let money: (Double) -> String = { $0.formatted(.currency(code: "CAD").presentation(.narrow).precision(.fractionLength(2))) }
        return [
            ("per day", money(total / 30)),
            ("per hour, every hour", money(total / 30 / 24)),
            ("per waking hour (16h/day)", money(total / 30 / 16)),
            ("per hour at a 40h week", money(total / fullTimeHoursPerMonth)),
        ]
    }

    /// "53% of BC minimum wage" line under the rates; nil without income.
    static func minimumWageText(monthly total: Double?) -> String? {
        guard let total, total > 0 else { return nil }
        let pct = Int((total / fullTimeHoursPerMonth / bcMinimumWage * 100).rounded())
        return "\(pct)% of BC minimum wage ($\(bcMinimumWage.formatted(.number.precision(.fractionLength(2))))/hour) on a full-time schedule"
    }
}
