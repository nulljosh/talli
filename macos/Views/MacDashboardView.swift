import SwiftUI

/// Home, the same two cards as iPhone: what is coming and what it is made of, then what you can do.
@MainActor
struct MacDashboardView: View {
    @EnvironmentObject private var appState: MacAppState
    @State private var now = Date()
    /// The late-cheque card asks the same question as the payment row, so only one of them shows.
    @State private var askingAboutLateCheque = false

    var body: some View {
        MacPage(hills: true) {
            VStack(spacing: 16) {
                if appState.isOffline {
                    banner("wifi.slash", Text("Offline. Showing saved data."))
                } else if appState.isSyncStale, let date = appState.lastSyncDate {
                    banner("clock.arrow.circlepath", Text("Can't reach My Self Serve. Showing \(date.formatted(.dateTime.month(.wide).day()))."))
                }

                if appState.isFilingWindowOpen {
                    if appState.isCurrentMonthFiled {
                        banner("checkmark.circle.fill", Text("Report filed this month"), counted: true)
                    } else {
                        filingWindowBanner
                    }
                }

                if appState.asksAssistance {
                    AssistanceQuestion { await appState.setAssistance($0) }
                        .macCard(padding: 0)
                }

                paymentCard
                    .lateCheque(
                        fetch: { try await MacDemo.on ? MacDemo.missedPayment : MacAPIClient.shared.missedPayment() },
                        arrived: { await appState.setPaid(true, month: $0) },
                        showing: $askingAboutLateCheque
                    )
                more
            }
        }
        .onAppear { now = Date() }
    }

    // MARK: - The payment

    /// The amount, when it lands, and the benefits that add up to it.
    private var paymentCard: some View {
        VStack(alignment: .leading, spacing: 0) {
            VStack(alignment: .leading, spacing: 12) {
                Text("Next payment")
                    .font(.title3.weight(.medium))
                    .foregroundStyle(.secondary)

                HeroAmountView(
                    digits: appState.paymentAmountText.replacingOccurrences(of: ".00", with: "").replacingOccurrences(of: "$", with: ""),
                    width: 560,
                    maxHeight: 56,
                    alignment: .leading
                )

                HStack(alignment: .firstTextBaseline) {
                    Text(appState.parsedNextPaymentDate?.formatted(.dateTime.weekday(.wide).month(.wide).day()) ?? "--")
                    Spacer(minLength: 12)
                    countdown
                }
                .font(.title2)
            }
            .padding(20)

            if let income = appState.income {
                Divider().padding(.leading, 20)
                VStack(spacing: 12) {
                    amountRow(AssistanceKind.label(income.kind), income.pwdMonthly)
                    if income.cdbMonthly > 0 {
                        amountRow("Canada Disability Benefit", income.cdbMonthly)
                    }
                    // Only when it says something the big number does not
                    if abs(income.totalMonthly - (appState.parsedPaymentAmount ?? 0)) >= 0.01 {
                        amountRow("Total a month", income.totalMonthly)
                    }
                }
                .padding(.horizontal, 20)
                .padding(.vertical, 16)
            }
        }
        .macCard(padding: 0)
    }

    @ViewBuilder
    private var countdown: some View {
        if let days = appState.daysUntilPayment {
            Group {
                switch days {
                case 0: Text("Today")
                case 1: Text("Tomorrow")
                default: Text("in \(days) days")
                }
            }
            .fontWeight(.semibold)
            .foregroundStyle(Color.bcLink)
        }
    }

    private func amountRow(_ label: LocalizedStringKey, _ amount: Double) -> some View {
        HStack(alignment: .firstTextBaseline) {
            Text(label).foregroundStyle(.secondary)
            Spacer(minLength: 12)
            Text(appState.exactMoneyText(amount)).monospacedDigit()
        }
        .font(.title3)
        .accessibilityElement(children: .combine)
    }

    // MARK: - What you can do

    private var more: some View {
        VStack(spacing: 0) {
            if appState.isPaymentRowDue && !askingAboutLateCheque {
                receivedRow
                MacRowLine()
            }
            MacPageLink(title: "Paydays", symbol: "calendar") { paydays }
            if appState.income != nil {
                MacRowLine()
                MacPageLink(title: "Details", symbol: "list.bullet") { MacIncomeDetails() }
            }
        }
        .macCard(padding: 0)
    }

    /// Tick off this month's cheque, the way a reminder is ticked. Click again to undo.
    private var receivedRow: some View {
        Button {
            Task { await appState.setPaid(!appState.isPaid) }
        } label: {
            MacRow(
                title: Text("\(now.formatted(.dateTime.month(.wide))) payment"),
                symbol: appState.isPaid ? "checkmark.circle.fill" : "circle",
                counted: appState.isPaid
            ) {
                if appState.isPaid {
                    Text(appState.paidDateText ?? String(localized: "Paid")).foregroundStyle(.secondary)
                } else {
                    Text("Paid yet?").fontWeight(.semibold).foregroundStyle(Color.bcLink)
                }
            }
        }
        .buttonStyle(.plain)
        .accessibilityElement(children: .combine)
        .accessibilityAddTraits(appState.isPaid ? .isSelected : [])
        .accessibilityIdentifier("received")
    }

    private var paydays: some View {
        VStack(alignment: .leading, spacing: 16) {
            MacPaymentCalendarView(paymentDate: appState.parsedNextPaymentDate)
            Link(destination: ChequeCalendar.url) { Label("Add cheque days to your calendar", systemImage: "calendar.badge.plus") }
                .foregroundStyle(Color.bcLink)
            Divider()
            SupplementsView { try await MacDemo.on ? MacDemo.supplements : MacAPIClient.shared.supplements(save: $0) }
        }
        .macCard()
    }

    // MARK: - Banners

    private func banner(_ symbol: String, _ text: Text, counted: Bool = false) -> some View {
        HStack(spacing: 12) {
            Image(systemName: symbol)
                .symbolRenderingMode(counted ? .palette : .monochrome)
                .foregroundStyle(counted ? Color.talliGround : .secondary, SkyScene.gold)
            text
            Spacer(minLength: 0)
        }
        .font(.body)
        .padding(.vertical, 12)
        .padding(.horizontal, 16)
        .background(Color.macCard, in: RoundedRectangle(cornerRadius: 20, style: .continuous))
        .accessibilityElement(children: .combine)
    }

    private var filingWindowBanner: some View {
        HStack(spacing: 12) {
            Image(systemName: "exclamationmark.circle.fill").foregroundStyle(.orange)
            VStack(alignment: .leading, spacing: 4) {
                Text("Report window open").fontWeight(.semibold)
                Text("Closes the 5th").foregroundStyle(.secondary)
            }
            Spacer(minLength: 12)
            Button("Already filed") { Task { await appState.markMonthFiled() } }
        }
        .font(.body)
        .padding(.vertical, 12)
        .padding(.horizontal, 16)
        .background(Color.macCard, in: RoundedRectangle(cornerRadius: 20, style: .continuous))
    }
}

/// Home, Details: the year so far, work earnings, assets, the tax-time export and the income as rates. Same lines as iPhone.
@MainActor
private struct MacIncomeDetails: View {
    @EnvironmentObject private var appState: MacAppState

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            if let income = appState.income, let year = income.yearTotal, let left = income.yearRemaining, year > 0 {
                line("This year", appState.moneyText(year))
                Text("At today's rate: \(appState.moneyText(year - left)) in, \(appState.moneyText(left)) to come")
                    .font(.body).foregroundStyle(.secondary)
            }

            if let earnings = appState.earnings, let exemption = earnings.exemption, exemption > 0, let earned = earnings.earned, let y = earnings.year {
                EarningsLimitBar(year: y, earned: earned, exemption: exemption, over: earnings.over ?? 0)
            }

            if let assets = appState.assets, let counted = assets.counted, let limit = assets.limit, let left = assets.left {
                line("Assets", "\(appState.moneyText(counted)) of \(appState.moneyText(limit)), \(appState.moneyText(left)) left", over: assets.over ?? false)
                if let exempt = assets.exempt, exempt > 0 {
                    Text("RDSP \(appState.moneyText(exempt)) not counted").font(.body).foregroundStyle(.secondary)
                }
            }

            if let review = appState.yearReview, !review.items.isEmpty {
                // An estimate: Talli only sees the latest cheque, so past paydays are counted at today's rate
                line(review.complete ? "\(String(review.year)) in review, estimated" : "\(String(review.year)) so far, estimated", appState.moneyText(review.totals.all))
                Text("\(appState.moneyText(review.totals.benefits)) benefits, \(appState.moneyText(review.totals.credits)) credits, \(appState.moneyText(review.totals.earnings)) work earnings")
                    .font(.body).foregroundStyle(.secondary)
                ShareLink(item: review.csvFile()) {
                    Label("Export for tax time", systemImage: "square.and.arrow.up")
                }
                Text("Benefits are counted at today's rate. Use your tax slips for the real totals.")
                    .font(.body).foregroundStyle(.secondary)
            }

            ForEach(IncomeRates.list(monthly: appState.income?.totalMonthly), id: \.label) { line(LocalizedStringKey($0.label), $0.value) }

            if let comparison = IncomeRates.minimumWageText(monthly: appState.income?.totalMonthly) {
                Text(comparison).font(.body).foregroundStyle(.secondary).padding(.top, 4)
            }
        }
        .macCard()
    }

    private func line(_ label: LocalizedStringKey, _ value: String, over: Bool = false) -> some View {
        HStack(alignment: .firstTextBaseline) {
            Text(label).foregroundStyle(.secondary)
            Spacer(minLength: 12)
            Text(value).fontWeight(.semibold).foregroundStyle(over ? .red : .primary).multilineTextAlignment(.trailing).monospacedDigit()
        }
        .font(.title3)
        .accessibilityElement(children: .combine)
    }
}
