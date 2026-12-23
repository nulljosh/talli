import SwiftUI

// Alberta and Ontario at a glance, shared by iPhone and Mac. Everything comes from the
// public /api/open/provinces (data/provinces/*.json via src/programs/provinces.js), so a
// person outside BC sees their next cheque, the earnings rule and when to report, with no account.
struct ProvinceList: Codable, Sendable {
    struct Report: Codable, Sendable { let dueDay: Int?; let text: String; let source: String }
    struct Province: Codable, Sendable, Identifiable {
        var id: String { code }
        let code: String
        let name: String
        let program: String
        let monthlySingle: Double
        let monthlyNote: String?
        let rule: String
        let earningsNote: String?
        let extra: String?
        let report: Report?
        let nextPayDate: String?
        let payments: String?
        let apply: String
        let confidence: String
    }
    let provinces: [Province]
}

@MainActor
struct ProvinceView: View {
    let fetch: () async throws -> ProvinceList

    // AISH and ODSP accounts can't be read, so the amount is the one the person types. It stays on this device.
    static let codeKey = "province_code"
    static let abChequeKey = "province_cheque_ab"
    static let onChequeKey = "province_cheque_on"
    static let keys = [codeKey, abChequeKey, onChequeKey]

    @State private var list: [ProvinceList.Province] = []
    @AppStorage(ProvinceView.codeKey) private var code = "ab"
    @AppStorage(ProvinceView.abChequeKey) private var abCheque = ""
    @AppStorage(ProvinceView.onChequeKey) private var onCheque = ""
    @State private var failed = false

    /// Someone typed a cheque here before, so this is their Home and the sign-in screen opens it.
    static var hasCheque: Bool {
        [abChequeKey, onChequeKey].contains { amount(UserDefaults.standard.string(forKey: $0) ?? "") != nil }
    }

    var body: some View {
        Group {
            if let p = list.first(where: { $0.code == code }) {
                VStack(alignment: .leading, spacing: 16) {
                    Picker("Province", selection: $code) {
                        ForEach(list) { Text($0.name).tag($0.code) }
                    }
                    .pickerStyle(.segmented)
                    Text(p.program).font(.headline)
                    cheque
                    VStack(alignment: .leading, spacing: 4) {
                        section("NEXT CHEQUE", p.nextPayDate.map(Self.day) ?? "Not published yet")
                        if let days = p.nextPayDate.flatMap({ Self.daysUntil($0) }) { countdown(days) }
                    }
                    section("MONTHLY, SINGLE", "$\(Int(p.monthlySingle).formatted())", note: p.monthlyNote)
                    section("EARNINGS", p.rule, note: [p.earningsNote, p.extra].compactMap { $0 }.joined(separator: " "))
                    if let r = p.report { section("REPORTING", r.text) }
                    HStack(spacing: 16) {
                        if let pay = p.payments, let url = URL(string: pay) { Link("Payment dates", destination: url) }
                        if let url = URL(string: p.apply) { Link("How to apply", destination: url) }
                    }
                    .font(.footnote)
                    Text("Source: \(p.confidence)").font(.caption2).foregroundStyle(.secondary)
                }
                .frame(maxWidth: .infinity, alignment: .leading)
            } else if failed {
                Text("Could not load province rules.").font(.footnote).foregroundStyle(.secondary)
            } else {
                ProgressView().frame(maxWidth: .infinity)
            }
        }
        .task {
            do { list = try await fetch().provinces.filter { $0.code != "bc" } } catch { failed = true }
        }
    }

    private var cheque: some View {
        let typed = code == "on" ? $onCheque : $abCheque
        return VStack(alignment: .leading, spacing: 12) {
            Text("YOUR CHEQUE").font(.caption.weight(.semibold)).foregroundStyle(.secondary)
            if let amount = Self.amount(typed.wrappedValue) {
                HeroAmountView(digits: Self.digits(amount), width: 320, maxHeight: 72, alignment: .leading)
            }
            TextField("Amount you get each month", text: typed)
                #if os(iOS)
                .keyboardType(.decimalPad)
                #endif
                .textFieldStyle(.plain)
                .padding(.horizontal, 20)
                .frame(minHeight: 48)
                .background(Color.secondary.opacity(0.12), in: Capsule())
            Text("Talli can't read this account, so type the amount. It stays on this device.")
                .font(.footnote).foregroundStyle(.secondary)
        }
    }

    private func countdown(_ days: Int) -> some View {
        Group {
            switch days {
            case 0: Text("Today")
            case 1: Text("Tomorrow")
            default: Text("in \(days) days")
            }
        }
        .font(.body.weight(.semibold))
    }

    private func section(_ label: String, _ value: String, note: String? = nil) -> some View {
        VStack(alignment: .leading, spacing: 4) {
            Text(label).font(.caption.weight(.semibold)).foregroundStyle(.secondary)
            Text(value).font(.body)
            if let note, !note.isEmpty { Text(note).font(.footnote).foregroundStyle(.secondary) }
        }
    }

    /// "2026-10-27" to "Tuesday, October 27", read as a calendar day with no time zone shift.
    static func day(_ iso: String) -> String {
        guard let d = date(iso) else { return iso }
        return d.formatted(.dateTime.weekday(.wide).month(.wide).day())
    }

    private static func date(_ iso: String) -> Date? {
        let f = DateFormatter()
        f.calendar = Calendar(identifier: .gregorian)
        f.locale = Locale(identifier: "en_US_POSIX")
        f.dateFormat = "yyyy-MM-dd"
        return f.date(from: iso)
    }

    /// Whole days to a pay date: 0 on the day, nil once it has passed (an offline copy can be old).
    static func daysUntil(_ iso: String, from now: Date = Date()) -> Int? {
        let cal = Calendar.current
        guard let d = date(iso), let days = cal.dateComponents([.day], from: cal.startOfDay(for: now), to: d).day, days >= 0 else { return nil }
        return days
    }

    /// "1,940", "$1940.50" and "1940,50" (a French keypad) as dollars. Nil when there is no amount.
    static func amount(_ typed: String) -> Double? {
        let plain = typed.compactMap { (c: Character) -> String? in
            if let n = c.wholeNumberValue { return "\(n)" }
            return ",.٫٬".contains(c) ? "." : nil
        }.joined()
        let parts = plain.split(separator: ".").map(String.init)
        guard let last = parts.last else { return nil }
        // One or two figures after the last mark are cents; three are thousands.
        let hasCents = parts.count > 1 && last.count < 3
        guard let value = Double(hasCents ? parts.dropLast().joined() + "." + last : parts.joined()), value > 0 else { return nil }
        return value
    }

    private static func digits(_ amount: Double) -> String {
        amount.formatted(.number.precision(.fractionLength(amount == amount.rounded() ? 0 : 2)))
    }
}
