import SwiftUI

/// The monthly report. People file it themselves in My Self Serve: only they know what they earned, and Talli
/// never needs their SIN or PIN. Shared with the Mac app.
enum MonthlyReport {
    static let url = URL(string: "https://myselfserve.gov.bc.ca/Auth/MonthlyReports")!
    static let money = FloatingPointFormatStyle<Double>.Currency(code: "CAD").presentation(.narrow)
}

/// Last month's report, filled in from the money log by src/programs/report.js.
/// Everyone on income assistance has one each month. On PWD there is one after a month with work earnings.
struct ReportDraft: Codable, Sendable {
    struct Line: Codable, Sendable { let label: String; let amount: Double }
    struct Entry: Codable, Sendable { let date: String; let amount: Double; let note: String? }
    let covers: String
    let coversName: String
    let needed: Bool
    /// Whether this month will need one too, for next month's reminders.
    let next: Bool
    let total: Double
    let earned: [Entry]
    let lines: [Line]
    let why: String
    let check: [String]
    let source: String

    /// For pictures and UI tests. Nothing here is anyone's own.
    static let sample = ReportDraft(
        covers: "2026-12", coversName: "December", needed: true, next: false, total: 420.5,
        earned: [.init(date: "2026-12-05", amount: 240, note: "Cafe shift"), .init(date: "2026-12-19", amount: 180.5, note: "Cafe shift")],
        lines: [.init(label: "Your net employment income", amount: 420.5)],
        why: "You logged work earnings in December. On PWD you report any month you earn.",
        check: ["Enter what you were paid after tax, CPP, EI and union dues.",
                "Add any other money you got, like EI, support, a pension or a gift.",
                "Say if your rent, address, work, school or household changed.",
                "Attach your pay stubs."],
        source: "https://www2.gov.bc.ca")
}

/// On Home from the 1st to the 5th until it is marked filed. The screen puts its own card behind it.
struct MonthlyReportCard: View {
    var draft: ReportDraft?
    let filed: () async -> Void
    @State private var saving = false

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            VStack(alignment: .leading, spacing: 4) {
                Text("Your monthly report is due")
                    .font(.headline)
                Text("File it in My Self Serve by the 5th, or the next cheque can be held.")
                    .font(.subheadline)
                    .foregroundStyle(.secondary)
                    .fixedSize(horizontal: false, vertical: true)
            }
            if let draft, draft.total > 0 {
                Text("Net employment income for \(draft.coversName): \(Text(draft.total.formatted(MonthlyReport.money)).bold())")
                    .font(.subheadline)
                    .fixedSize(horizontal: false, vertical: true)
            }
            ViewThatFits(in: .horizontal) {
                HStack(spacing: 8) { buttons }
                VStack(alignment: .leading, spacing: 8) { buttons }
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(20)
    }

    @ViewBuilder private var buttons: some View {
        Link("Open the report", destination: MonthlyReport.url)
            .buttonStyle(.bordered)
            .controlSize(.large)
        Button("I filed it") {
            saving = true
            Task { await filed(); saving = false }
        }
        .buttonStyle(.bordered)
        .controlSize(.large)
        .disabled(saving)
    }
}

/// Status, Money tools, Monthly report: what to enter, what it is made of, and what to check first.
@MainActor
struct MonthlyReportView: View {
    let fetch: () async throws -> ReportDraft

    @State private var draft: ReportDraft?
    @State private var failed = false

    var body: some View {
        VStack(alignment: .leading, spacing: 24) {
            if let draft {
                content(draft)
            } else if failed {
                Text("Couldn't load this. Check your connection and try again.").foregroundStyle(.secondary)
                Button("Try again") { Task { await load() } }
            } else {
                ProgressView().frame(maxWidth: .infinity)
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .task { await load() }
    }

    private func load() async {
        failed = false
        do { draft = try await fetch() } catch { failed = draft == nil }
    }

    @ViewBuilder private func content(_ d: ReportDraft) -> some View {
        VStack(alignment: .leading, spacing: 4) {
            Text("Your report for \(d.coversName)").font(.headline)
            Text(LocalizedStringKey(d.why)).font(.subheadline).foregroundStyle(.secondary)
        }
        .fixedSize(horizontal: false, vertical: true)
        VStack(spacing: 8) {
            ForEach(d.lines, id: \.label) { row(Text(LocalizedStringKey($0.label)), $0.amount).font(.body.weight(.semibold)) }
            ForEach(Array(d.earned.enumerated()), id: \.offset) { _, e in
                row(Text(verbatim: [ChangesView.day(e.date), e.note ?? ""].filter { !$0.isEmpty }.joined(separator: ", ")), e.amount)
                    .font(.subheadline).foregroundStyle(.secondary)
            }
        }
        VStack(alignment: .leading, spacing: 8) {
            Text("Before you send it").font(.headline)
            ForEach(d.check, id: \.self) { Text(LocalizedStringKey($0)).font(.subheadline).foregroundStyle(.secondary) }
        }
        .fixedSize(horizontal: false, vertical: true)
        VStack(alignment: .leading, spacing: 16) {
            Link("Open the report", destination: MonthlyReport.url).buttonStyle(.bordered).controlSize(.large)
            if let url = URL(string: d.source) { Link("Official page", destination: url).font(.subheadline.weight(.medium)) }
        }
    }

    private func row(_ name: Text, _ amount: Double) -> some View {
        HStack(alignment: .firstTextBaseline, spacing: 16) {
            name
            Spacer(minLength: 0)
            Text(amount.formatted(MonthlyReport.money)).monospacedDigit()
        }
        .accessibilityElement(children: .combine)
    }
}
