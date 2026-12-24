import SwiftUI

@MainActor
struct MacBenefitsView: View {
    @EnvironmentObject private var appState: MacAppState

    var body: some View {
        MacPage {
            VStack(alignment: .leading, spacing: 16) {
                activeBenefits
                group(pages)
            }
        }
    }

    // MARK: - Pieces

    /// What this person gets, from the server's numbers (deriveIncome), so it matches the web and iPhone.
    private var activeBenefits: some View {
        VStack(alignment: .leading, spacing: 0) {
            Text("Active benefits")
                .font(.title3.weight(.medium))
                .foregroundStyle(.secondary)
                .padding(.horizontal, 20)
                .padding(.top, 20)
                .padding(.bottom, 4)
            if let income = appState.income {
                benefitRow(AssistanceKind.label(income.kind), "Monthly", appState.exactMoneyText(income.pwdMonthly))
                Divider().padding(.leading, 20)
                if income.cdbMonthly > 0 {
                    benefitRow("Canada Disability Benefit", "Monthly", appState.exactMoneyText(income.cdbMonthly))
                    Divider().padding(.leading, 20)
                }
            }
            benefitRow("Groceries and Essentials Benefit", "Next date. It was the GST credit", CRADates.nextGSTPaymentText)
        }
        .macCard(padding: 0)
    }

    private func benefitRow(_ title: LocalizedStringKey, _ when: LocalizedStringKey, _ amount: String) -> some View {
        HStack(spacing: 12) {
            VStack(alignment: .leading, spacing: 4) {
                Text(title).font(.title3)
                Text(when).font(.body).foregroundStyle(.secondary)
            }
            Spacer(minLength: 12)
            Text(amount).font(.title3.weight(.semibold)).monospacedDigit()
        }
        .padding(.horizontal, 20)
        .padding(.vertical, 12)
        .accessibilityElement(children: .combine)
    }

    // Tools open as rows in an inset grouped list, never nested folds. Each pushes its own page.
    private struct Tool { let title: LocalizedStringKey; let symbol: String; let view: AnyView }

    /// Status is the amounts and these rows, so it fits the window without scrolling.
    private var pages: [Tool] {
        [
            Tool(title: "Money tools", symbol: "dollarsign.circle", view: AnyView(group(tools))),
            Tool(title: "Help and papers", symbol: "doc.text", view: AnyView(group(papers))),
        ]
    }

    private var tools: [Tool] {
        let api = MacAPIClient.shared
        return [
            Tool(title: "Money in and out", symbol: "list.bullet.rectangle", view: AnyView(MoneyLogView { try await api.moneyLog(save: $0) })),
            Tool(title: "Monthly report", symbol: "calendar.badge.checkmark", view: AnyView(MonthlyReportView { try await MacDemo.on ? .sample : api.monthlyReport() })),
            Tool(title: "Taxes", symbol: "percent", view: AnyView(TaxesView(fetch: { try await MacDemo.on ? .sample : api.taxes(filedYears: $0) }, estimate: { try await api.taxEstimate($0) }))),
            Tool(title: "Budget against paydays", symbol: "chart.bar", view: AnyView(BudgetView { try await api.budget(save: $0) })),
            Tool(title: "Benefit finder", symbol: "magnifyingglass", view: AnyView(BenefitFinderView { try await api.benefitFinder(answers: $0) })),
            Tool(title: "What changed", symbol: "arrow.up.arrow.down", view: AnyView(ChangesView { try await MacDemo.on ? .sample : api.changes() })),
            Tool(title: "RDSP grants and bonds", symbol: "banknote", view: AnyView(RdspTrackerView { try await api.rdspTracker(patch: $0) })),
            Tool(title: "What if I take a job", symbol: "briefcase", view: AnyView(WhatIfView { try await api.whatIf($0) })),
            Tool(title: "My household and rent", symbol: "house", view: AnyView(HouseholdView { try await api.household(save: $0) })),
        ]
    }

    private var papers: [Tool] {
        let api = MacAPIClient.shared
        return [
            Tool(title: "Turning 65 or moving out of BC", symbol: "calendar", view: AnyView(LifeChangeView { try await api.lifeChange(save: $0) })),
            Tool(title: "Reconsideration helper", symbol: "arrow.uturn.backward", view: AnyView(ReconsiderationView { try await api.reconsideration(received: $0) })),
            Tool(title: "Service requests", symbol: "tray", view: AnyView(ServiceRequestsView { try await api.serviceRequests() })),
            Tool(title: "Document vault", symbol: "lock", view: AnyView(VaultView(api: api.vault))),
            Tool(title: "Trusted helper", symbol: "person.2", view: AnyView(TrustedHelperView(api: api.trustedHelpers))),
        ]
    }

    private func group(_ items: [Tool]) -> some View {
        VStack(spacing: 0) {
            ForEach(Array(items.enumerated()), id: \.offset) { i, tool in
                if i > 0 { MacRowLine() }
                MacPageLink(title: tool.title, symbol: tool.symbol) { tool.view }
            }
        }
        .macCard(padding: 0)
    }
}
