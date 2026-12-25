import SwiftUI

// Tax time: slips, claims, years filed and where to file. Shared by iPhone and Mac.
// The rules are src/programs/taxes.js via /api/taxes. Talli does not file a return.
struct TaxTime: Codable, Sendable {
    struct Year: Codable, Sendable, Identifiable {
        let year: String
        let filed: Bool
        var id: String { year }
    }
    struct Slip: Codable, Sendable, Identifiable {
        let id: String
        let name: String
        let why: String
    }
    struct Claim: Codable, Sendable, Identifiable {
        let id: String
        let name: String
        let link: String
        let why: String
    }
    struct Place: Codable, Sendable, Identifiable {
        let name: String
        let note: String
        let link: String
        var id: String { name }
    }
    struct Abroad: Codable, Sendable {
        let note: String
        let link: String
    }
    let year: Int
    let late: Bool
    let filed: Bool
    /// Every year ticked, even ones too old to show. Saving replaces the whole list.
    let filedYears: [String]
    let years: [Year]
    let slips: [Slip]
    let claims: [Claim]
    let fileWith: [Place]
    let us: Abroad
    /// Missing from a copy saved before estimates existed.
    let canEstimate: Bool?

    /// The list to save after this year is tapped.
    func toggling(_ y: Year) -> [String] {
        y.filed ? filedYears.filter { $0 != y.year } : filedYears + [y.year]
    }

    /// For pictures and UI tests. Nothing here is anyone's own.
    static let sample = TaxTime(
        year: 2025, late: false, filed: false, filedYears: ["2024"],
        years: [.init(year: "2025", filed: false), .init(year: "2024", filed: true), .init(year: "2023", filed: false)],
        slips: [.init(id: "t5007", name: "T5007", why: "From the ministry, for your assistance. It is not taxed, but it goes on your return.")],
        claims: [.init(id: "metc", name: "Medical costs", link: "https://www.canada.ca",
                       why: "Medical costs you paid yourself. Keep the receipts and claim them on line 33099.")],
        fileWith: [.init(name: "Free tax clinic", note: "A volunteer files it for you if your income is modest.", link: "https://www.canada.ca")],
        us: .init(note: "US citizen or green card holder? You may have to file with the IRS too, even while living in Canada.", link: "https://www.irs.gov"),
        canEstimate: true)
}

/// What the person types, as typed. The server reads the numbers and saves nothing.
struct TaxEstimateRequest: Codable, Sendable {
    let pay: String
    let other: String
    let cpp: String
    let ei: String
}

struct TaxEstimate: Codable, Sendable {
    struct Line: Codable, Sendable, Identifiable {
        let label: String
        let amount: Int
        var id: String { label }
    }
    let lines: [Line]
    let note: String
}

@MainActor
struct TaxesView: View {
    /// Saves the filed years when given a list, then returns the page either way.
    let fetch: (_ filedYears: [String]?) async throws -> TaxTime
    let estimate: (_ request: TaxEstimateRequest) async throws -> TaxEstimate

    @State private var data: TaxTime?
    @State private var failed = false
    @State private var saving = false
    @State private var pay = ""
    @State private var other = ""
    @State private var cpp = ""
    @State private var ei = ""
    @State private var result: TaxEstimate?
    @State private var estimateFailed = false

    var body: some View {
        VStack(alignment: .leading, spacing: 24) {
            if let data {
                page(data)
            } else if failed {
                Text("Couldn't load this. Check your connection and try again.").foregroundStyle(.secondary)
                Button("Try again") { Task { await send(nil) } }
            } else {
                ProgressView().frame(maxWidth: .infinity)
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .task { await send(nil) }
    }

    private func send(_ filedYears: [String]?) async {
        failed = false
        saving = filedYears != nil
        do { data = try await fetch(filedYears) } catch { failed = data == nil || filedYears != nil }
        saving = false
    }

    @ViewBuilder private func page(_ d: TaxTime) -> some View {
        VStack(alignment: .leading, spacing: 4) {
            Text("Your tax return for \(String(d.year))").font(.headline)
            Group {
                if d.filed {
                    Text("You marked it filed.")
                } else if d.late {
                    Text("It was due April 30. File it anyway: you can still get the credits you missed.")
                } else {
                    Text("Due April 30. File even with no income, because most benefits are worked out from it.")
                }
            }
            .font(.subheadline).foregroundStyle(.secondary)
        }
        .fixedSize(horizontal: false, vertical: true)

        section("Slips to have") {
            ForEach(d.slips) { row($0.name, $0.why) }
        }
        section("What to claim") {
            ForEach(d.claims) { row($0.name, $0.why, link: $0.link) }
        }
        if d.canEstimate == true { estimator }
        section("Years you have filed") {
            note("Tick each one. You can file up to 10 years back and collect credits you missed.")
            LazyVGrid(columns: [GridItem(.adaptive(minimum: 88), spacing: 8)], spacing: 8) {
                ForEach(d.years) { yearButton($0, d) }
            }
            if failed { note("Couldn't save. Check your connection and try again.") }
        }
        section("Where to file") {
            note("Talli does not file your return. These do.")
            ForEach(d.fileWith) { row($0.name, $0.note, link: $0.link) }
        }
        VStack(alignment: .leading, spacing: 4) {
            Text(d.us.note).font(.subheadline).foregroundStyle(.secondary)
            if let url = URL(string: d.us.link) { Link("Official page", destination: url).font(.subheadline.weight(.medium)) }
        }
        .fixedSize(horizontal: false, vertical: true)
    }

    private var estimator: some View {
        section("Estimate your federal tax") {
            note("Use the totals on your slips. Leave out your assistance: it is not taxed. Talli doesn't save these.")
            amountField("Pay before deductions (T4, box 14)", $pay)
            amountField("CPP taken off your pay (T4, box 16)", $cpp)
            amountField("EI taken off your pay (T4, box 18)", $ei)
            amountField("Other taxed income, like CPP or EI payments to you", $other)
            Button("Estimate") { Task { await runEstimate() } }
                .disabled(pay.isEmpty && other.isEmpty)
            if let result {
                ForEach(result.lines) { line in
                    HStack {
                        Text(LocalizedStringKey(line.label))
                        Spacer(minLength: 12)
                        Text(verbatim: "$" + line.amount.formatted()).fontWeight(.semibold).monospacedDigit()
                    }
                    .font(.subheadline)
                }
                note(LocalizedStringKey(result.note))
            } else if estimateFailed {
                note("Couldn't work it out. Check the numbers and your connection.")
            }
        }
    }

    private func amountField(_ title: LocalizedStringKey, _ text: Binding<String>) -> some View {
        VStack(alignment: .leading, spacing: 4) {
            note(title)
            TextField("$", text: text)
                #if os(iOS)
                .keyboardType(.decimalPad)
                #endif
                .textFieldStyle(.roundedBorder)
                .accessibilityLabel(Text(title))
        }
    }

    private func runEstimate() async {
        result = nil
        estimateFailed = false
        do { result = try await estimate(TaxEstimateRequest(pay: pay, other: other, cpp: cpp, ei: ei)) } catch { estimateFailed = true }
    }

    private func section<C: View>(_ title: LocalizedStringKey, @ViewBuilder _ content: () -> C) -> some View {
        VStack(alignment: .leading, spacing: 12) {
            Text(title).font(.headline)
            content()
        }
    }

    private func note(_ text: LocalizedStringKey) -> some View {
        Text(text).font(.subheadline).foregroundStyle(.secondary).fixedSize(horizontal: false, vertical: true)
    }

    private func row(_ name: String, _ why: String, link: String? = nil) -> some View {
        VStack(alignment: .leading, spacing: 4) {
            if let link, let url = URL(string: link) {
                Link(name, destination: url).font(.subheadline.weight(.medium))
            } else {
                Text(name).font(.subheadline.weight(.medium))
            }
            Text(why).font(.subheadline).foregroundStyle(.secondary)
        }
        .fixedSize(horizontal: false, vertical: true)
    }

    private func yearButton(_ y: TaxTime.Year, _ d: TaxTime) -> some View {
        Button { Task { await send(d.toggling(y)) } } label: {
            Label { Text(verbatim: y.year) } icon: { Image(systemName: y.filed ? "checkmark.circle.fill" : "circle") }
                .font(.subheadline.weight(.semibold))
                .foregroundStyle(y.filed ? Color.accentColor : Color.secondary)
                .frame(maxWidth: .infinity, minHeight: 48)
                .background(Capsule().fill(y.filed ? Color.accentColor.opacity(0.12) : Color.clear))
                .overlay(Capsule().strokeBorder(y.filed ? Color.accentColor : Color.secondary.opacity(0.25)))
                .contentShape(Capsule())
        }
        .buttonStyle(.plain)
        .disabled(saving)
        .accessibilityAddTraits(y.filed ? .isSelected : [])
    }
}
