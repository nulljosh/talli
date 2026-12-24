import SwiftUI

@MainActor
struct BenefitsView: View {
    @Environment(AppState.self) private var appState

    var body: some View {
        // Fits one screen without scrolling: what you get, then two rows. The eleven tools live one page in.
        List {
            Section("Active benefits") {
                if let income = appState.income {
                    benefitRow(AssistanceKind.label(income.kind), appState.moneyText(income.pwdMonthly), "Monthly")
                    if income.cdbMonthly > 0 {
                        benefitRow("Canada Disability Benefit", appState.moneyText(income.cdbMonthly), "Monthly")
                    }
                }
                benefitRow("Groceries and Essentials Benefit", CRADates.nextGSTPaymentText, "Next date. It was the GST credit")
            }

            Section {
                group("Money tools", "dollarsign.circle") { moneyTools }
                group("Help and papers", "doc.text") { papers }
            }
        }
        .listStyle(.insetGrouped)
        .navigationBarTitleDisplayMode(.inline)
    }

    @ViewBuilder private var moneyTools: some View {
        tool("Money in and out") { MoneyLogView { try await APIClient.shared.moneyLog(save: $0) } }
        tool("Monthly report") { MonthlyReportView { try await AppState.isSnapshot ? .sample : APIClient.shared.monthlyReport() } }
        tool("Taxes") { TaxesView(fetch: { try await AppState.isSnapshot ? .sample : APIClient.shared.taxes(filedYears: $0) }, estimate: { try await APIClient.shared.taxEstimate($0) }) }
        tool("Budget against paydays") { BudgetView { try await APIClient.shared.budget(save: $0) } }
        tool("Benefit finder") { BenefitFinderView { try await APIClient.shared.benefitFinder(answers: $0) } }
        tool("What changed") { ChangesView { try await AppState.isSnapshot ? .sample : APIClient.shared.changes() } }
        tool("RDSP grants and bonds") { RdspTrackerView { try await APIClient.shared.rdspTracker(patch: $0) } }
        tool("What if I take a job") { WhatIfView { try await APIClient.shared.whatIf($0) } }
        tool("My household and rent") { HouseholdView { try await APIClient.shared.household(save: $0) } }
    }

    @ViewBuilder private var papers: some View {
        tool("Turning 65 or moving out of BC") { LifeChangeView { try await APIClient.shared.lifeChange(save: $0) } }
        tool("Reconsideration helper") { ReconsiderationView { try await APIClient.shared.reconsideration(received: $0) } }
        tool("Service requests") { ServiceRequestsView { try await APIClient.shared.serviceRequests() } }
        tool("Document vault") { VaultView(api: APIClient.shared.vault) }
        tool("Trusted helper") { TrustedHelperView(api: APIClient.shared.trustedHelpers) }
    }

    /// One row on Status that opens a plain list of tools.
    private func group(_ title: String, _ symbol: String, @ViewBuilder tools: @escaping () -> some View) -> some View {
        NavigationLink {
            List { tools() }
                .listStyle(.insetGrouped)
                .navigationTitle(LocalizedStringKey(title))
                .navigationBarTitleDisplayMode(.inline)
        } label: {
            Label(LocalizedStringKey(title), systemImage: symbol).padding(.vertical, 4)
        }
    }

    /// A tool opens on its own page, padded on the 8 point grid.
    private func tool(_ title: String, @ViewBuilder content: @escaping () -> some View) -> some View {
        NavigationLink(LocalizedStringKey(title)) {
            ScrollView { content().padding(20) }
                .navigationTitle(LocalizedStringKey(title))
                .navigationBarTitleDisplayMode(.inline)
        }
    }

    private func benefitRow(_ title: LocalizedStringKey, _ amount: String, _ how: String) -> some View {
        HStack {
            VStack(alignment: .leading, spacing: 2) {
                Text(title).font(.subheadline.weight(.medium))
                Text(LocalizedStringKey(how)).font(.caption).foregroundStyle(.secondary)
            }
            Spacer()
            Text(LocalizedStringKey(amount)).font(.subheadline.weight(.semibold))
        }
    }
}
