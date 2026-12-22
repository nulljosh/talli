import SwiftUI

/// Which assistance someone is on. On PWD only a month with earnings needs a report; everyone else files every month. Shared with the Mac app.
enum AssistanceKind: String, Codable, Sendable, CaseIterable, Identifiable {
    case pwd, income

    var id: String { rawValue }

    /// The status the server keeps it as (src/programs/profiles.js).
    var status: String { self == .pwd ? "approved" : "income" }

    /// The provincial part of the payment, by its own name.
    static func label(_ kind: String?) -> LocalizedStringKey {
        kind == AssistanceKind.income.rawValue ? "Income assistance" : "Disability assistance"
    }
}

/// Asked once, on Home, until it is answered. The screen puts its own card behind it.
struct AssistanceQuestion: View {
    let answer: (AssistanceKind) async -> Void
    @State private var saving = false

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            VStack(alignment: .leading, spacing: 4) {
                Text("Do you have PWD status?")
                    .font(.headline)
                Text("Without it, there's a report to file every month. You can change this in Settings.")
                    .font(.subheadline)
                    .foregroundStyle(.secondary)
                    .fixedSize(horizontal: false, vertical: true)
            }
            // Side by side, or stacked when the text is large
            ViewThatFits(in: .horizontal) {
                HStack(spacing: 8) { buttons }
                VStack(alignment: .leading, spacing: 8) { buttons }
            }
            .disabled(saving)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(20)
    }

    @ViewBuilder private var buttons: some View {
        choice("Yes, I'm on PWD", .pwd)
        choice("No, income assistance", .income)
    }

    private func choice(_ title: LocalizedStringKey, _ kind: AssistanceKind) -> some View {
        Button(title) {
            saving = true
            Task { await answer(kind); saving = false }
        }
        .buttonStyle(.bordered)
        .controlSize(.large)
    }
}

/// The same answer, in Settings.
struct AssistancePicker: View {
    let kind: AssistanceKind?
    let answer: (AssistanceKind) async -> Void

    var body: some View {
        Picker("Assistance", selection: Binding(get: { kind }, set: { new in if let new { Task { await answer(new) } } })) {
            if kind == nil { Text("Not answered").tag(AssistanceKind?.none) }
            Text("PWD").tag(AssistanceKind?.some(.pwd))
            Text("Income assistance").tag(AssistanceKind?.some(.income))
        }
    }
}
