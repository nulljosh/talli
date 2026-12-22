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
    @ViewBuilder
    private var activeBenefits: some View {
        if let income = appState.income {
            VStack(alignment: .leading, spacing: 0) {
                Text("Active benefits")
                    .font(.title3.weight(.medium))
                    .foregroundStyle(.secondary)
                    .padding(.horizontal, 20)
                    .padding(.top, 20)
                    .padding(.bottom, 4)
                benefitRow(AssistanceKind.label(income.kind), "Monthly", appState.exactMoneyText(income.pwdMonthly))
                if income.cdbMonthly > 0 {
                    Divider().padding(.leading, 20)
                    benefitRow("Canada Disability Benefit", "Monthly", appState.exactMoneyText(income.cdbMonthly))
                }
            }
            .macCard(padding: 0)
        }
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
            Tool(title: "From your tax return", symbol: "percent", view: AnyView(taxReturn)),
            Tool(title: "Apply separately", symbol: "square.and.pencil", view: AnyView(applySeparately)),
        ]
    }

    private var taxReturn: some View {
        VStack(alignment: .leading, spacing: 16) {
            Text("File your taxes first. These are worked out from your return.").font(.title3).foregroundStyle(.secondary)
            ForEach(benefits, id: \.title) { benefitCard($0) }
        }
    }

    private var applySeparately: some View {
        VStack(spacing: 0) {
            ForEach(Array(applyRows.enumerated()), id: \.offset) { i, row in
                if i > 0 { Divider().padding(.leading, 20) }
                VStack(alignment: .leading, spacing: 4) {
                    Text(row.0).font(.system(.title3, weight: .semibold))
                    Text(row.1).font(.body).foregroundStyle(.secondary)
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                .padding(.vertical, 12)
                .padding(.horizontal, 20)
            }
        }
        .macCard(padding: 0)
    }

    private var tools: [Tool] {
        let api = MacAPIClient.shared
        return [
            Tool(title: "Money in and out", symbol: "list.bullet.rectangle", view: AnyView(MoneyLogView { try await api.moneyLog(save: $0) })),
            Tool(title: "Budget against paydays", symbol: "chart.bar", view: AnyView(BudgetView { try await api.budget(save: $0) })),
            Tool(title: "Benefit finder", symbol: "magnifyingglass", view: AnyView(BenefitFinderView { try await api.benefitFinder(answers: $0) })),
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

    private struct Benefit { let title: String; let kind: String; let rows: [(String, String)]; let note: String }

    private let benefits = [
        Benefit(title: "GST/HST Credit", kind: "Automatic", rows: [("Single", "$533/yr"), ("Couple", "$698/yr"), ("Per child", "+$184/yr")],
                note: "Paid every quarter. Up 25 percent for good from July 2026."),
        Benefit(title: "Canada Child Benefit", kind: "Automatic", rows: [("Under 6", "$7,997/yr"), ("6 to 17", "$6,748/yr"), ("Disability", "+$3,411/yr")],
                note: "Tax-free, paid monthly."),
        Benefit(title: "BC Family Benefit", kind: "Automatic", rows: [("First child", "$1,750/yr"), ("Second child", "$1,100/yr"), ("Single parent", "up to $500/yr")],
                note: "Comes with the Canada Child Benefit. Full amount under $29,526 income."),
        Benefit(title: "BC Renter's Tax Credit", kind: "Claim on return", rows: [("Maximum", "$400/yr"), ("Phases out from", "$64,764")],
                note: "You must have rented for 6 months or more."),
        Benefit(title: "Canada Workers Benefit", kind: "Claim on return", rows: [("Single", "$1,633/yr"), ("Family", "$2,813/yr"), ("Disability", "+$843/yr")],
                note: "Schedule 6. For working income over $3,000."),
        Benefit(title: "Canadian Dental Care Plan", kind: "Apply", rows: [("Under $70K", "Free"), ("$70K to $80K", "40% co-pay"), ("$80K to $90K", "60% co-pay")],
                note: "Apply through the CRA. Not if you have private dental."),
    ]

    private func benefitCard(_ b: Benefit) -> some View {
        VStack(alignment: .leading, spacing: 12) {
            HStack(alignment: .firstTextBaseline, spacing: 8) {
                Text(b.title).font(.system(.title2, weight: .semibold))
                Spacer(minLength: 8)
                Text(b.kind).font(.body).foregroundStyle(.secondary)
            }
            VStack(spacing: 8) {
                ForEach(b.rows, id: \.0) { row in
                    HStack {
                        Text(row.0).foregroundStyle(.secondary)
                        Spacer(minLength: 8)
                        Text(row.1).fontWeight(.medium)
                    }
                    .font(.title3)
                }
            }
            Text(b.note)
                .font(.body)
                .foregroundStyle(.secondary)
                .fixedSize(horizontal: false, vertical: true)
        }
        .macCard()
    }

    private let applyRows = [
        ("National Pharmacare", "Free diabetes, hormone and contraceptive medicine"),
        ("Fair PharmaCare", "Prescription coverage based on income"),
        ("SAFER", "Rent help for renters 60 and over"),
        ("RAP", "Rent help for families, about $700 a month on average"),
        ("BC Bus Pass", "Free on PWD, in place of the $52 a month supplement. $45 a year for low-income seniors"),
    ]
}
