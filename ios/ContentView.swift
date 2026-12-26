import SwiftUI
import UIKit

@MainActor
struct ContentView: View {
    @Environment(AppState.self) private var appState
    @State private var showSplash = true

    var body: some View {
        Group {
            if appState.isAuthenticated {
                AuthenticatedTabShell()
            } else {
                NavigationStack { LoginScreen() }
            }
        }
        .overlay {
            if showSplash {
                SplashView()
                    .transition(.opacity)
            }
        }
        .task {
            try? await Task.sleep(for: .milliseconds(800))
            withAnimation(.easeOut(duration: 0.4)) {
                showSplash = false
            }
        }
        .task {
            await appState.bootstrap()
        }
    }
}

@MainActor
private struct AuthenticatedTabShell: View {
    @Environment(AppState.self) private var appState

    var body: some View {
        @Bindable var appState = appState
        TabView(selection: $appState.selectedTabIndex) {
            // Each tab owns its NavigationStack: one stack around the TabView hides every toolbar item inside it.
            NavigationStack { DashboardScreen() }
                .tabItem { Label("Home", systemImage: "house.fill") }
                .tag(0)
            NavigationStack { StatusView() }
                .tabItem { Label("Status", systemImage: "list.bullet.clipboard.fill") }
                .tag(1)
            NavigationStack { MessagesView() }
                .tabItem { Label("Messages", systemImage: "message.fill") }
                .tag(2)
                .badge(appState.unreadMessageCount)
            NavigationStack { SettingsView() }
                .tabItem { Label("Settings", systemImage: "gearshape.fill") }
                .tag(3)
        }
        .onChange(of: appState.selectedTabIndex) { _, newTab in
            UIImpactFeedbackGenerator(style: .light).impactOccurred()
            // Every tab stays alive inside this TabView, so onAppear only ever
            // fires once -- opening Messages has to refetch explicitly or the
            // list keeps showing whatever was loaded at launch.
            if newTab == 2 {
                Task { await appState.refreshDashboard() }
            }
        }
        .tint(Color.talliBlue)
    }
}

@MainActor
private struct LoginScreen: View {
    @Environment(AppState.self) private var appState
    @State private var username = ""
    @State private var password = ""
    @State private var showFederal = false
    @State private var showProvince = false

    var body: some View {
        // Scrolls instead of clipping at large text sizes; the spacers still centre it.
        GeometryReader { geo in
            ScrollView {
                VStack(spacing: 20) {
                    Spacer(minLength: 0)

                    VStack(spacing: 8) {
                        Image("LaunchIcon")
                            .resizable()
                            .scaledToFit()
                            .frame(width: 88, height: 88)
                            .padding(.bottom, 8)
                            .accessibilityHidden(true)
                        Text("See your next cheque.")
                            .font(.largeTitle.bold())
                        Text("Sign in with your BCeID.")
                            .font(.body)
                    }
                    .multilineTextAlignment(.center)
                    .fixedSize(horizontal: false, vertical: true)
                    .foregroundStyle(.white)

                    // The landing's card, standing in the hills
                    VStack(spacing: 16) {
                        VStack(alignment: .leading, spacing: 12) {
                            VStack(alignment: .leading, spacing: 6) {
                                Text("BCEID USERNAME")
                                    .sectionLabel()
                                TextField("your.username", text: $username)
                                    .textInputAutocapitalization(.never)
                                    .autocorrectionDisabled()
                                    .minimumScaleFactor(0.5)
                                    .padding(.horizontal, 20)
                                    .frame(minHeight: 48)
                                    .background(Color(.tertiarySystemGroupedBackground), in: Capsule())
                            }

                            VStack(alignment: .leading, spacing: 6) {
                                Text("PASSWORD")
                                    .sectionLabel()
                                SecureField("••••••••", text: $password)
                                    .minimumScaleFactor(0.5)
                                    .padding(.horizontal, 20)
                                    .frame(minHeight: 48)
                                    .background(Color(.tertiarySystemGroupedBackground), in: Capsule())
                            }
                        }

                        Button {
                            Task { await appState.login(username: username, password: password) }
                        } label: {
                            HStack(spacing: 8) {
                                if appState.isLoading { ProgressView().tint(.white) }
                                Text("Sign In")
                            }
                        }
                        .buttonStyle(SolidCapsuleStyle())
                        .disabled(username.isEmpty || password.isEmpty || appState.isLoading)

                        if let error = appState.errorMessage {
                            Text(error)
                                .font(.caption)
                                .foregroundStyle(.red)
                                .multilineTextAlignment(.center)
                                .fixedSize(horizontal: false, vertical: true)
                        }

                        VStack(spacing: 0) {
                            Button { showFederal = true } label: {
                                Text("Federal benefits, no account needed")
                                    .font(.footnote)
                                    .frame(minHeight: 44)
                                    .contentShape(Rectangle())
                            }
                            .tint(Color.talliLink)
                            Button { showProvince = true } label: {
                                Text("Alberta or Ontario? See your rules")
                                    .font(.footnote)
                                    .frame(minHeight: 44)
                                    .contentShape(Rectangle())
                            }
                            .tint(Color.talliLink)
                        }

                        // Said where the BCeID is asked for, so nobody takes Talli for the government's own app.
                        Text("Not affiliated with the Government of British Columbia.")
                            .font(.caption)
                            .foregroundStyle(.secondary)
                            .multilineTextAlignment(.center)
                            .fixedSize(horizontal: false, vertical: true)
                    }
                    .padding(20)
                    .frame(maxWidth: 440)
                    .background(Color(.secondarySystemGroupedBackground), in: RoundedRectangle(cornerRadius: 28, style: .continuous))

                    Spacer(minLength: 0)
                    Spacer(minLength: 0)
                }
                .padding(20)
                .frame(maxWidth: .infinity, minHeight: geo.size.height)
            }
            .scrollBounceBehavior(.basedOnSize)
        }
        .background(SkyScene().ignoresSafeArea())
        .toolbar(.hidden, for: .navigationBar)
        // A saved sign-in means BC, and Home is on its way
        .onAppear { if ProvinceView.hasCheque, KeychainHelper.loadCredentials() == nil { showProvince = true } }
        .sheet(isPresented: $showFederal) {
            NavigationStack {
                ScrollView { BenefitFinderView { try await APIClient.shared.federalFinder(answers: $0) }.padding(20) }
                    .navigationTitle("Federal benefits")
                    .navigationBarTitleDisplayMode(.inline)
                    .toolbar { Button("Done") { showFederal = false } }
            }
        }
        .sheet(isPresented: $showProvince) {
            NavigationStack {
                ScrollView { ProvinceView { try await APIClient.shared.provinces() }.padding(20) }
                    .navigationTitle("Outside BC")
                    .navigationBarTitleDisplayMode(.inline)
                    .toolbar { Button("Done") { showProvince = false } }
            }
        }
    }
}

@MainActor
private struct TimelineCard: View {
    let title: String
    let steps: [(label: String, date: String, done: Bool)]

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            Text(title)
                .font(.system(.caption2, weight: .semibold))
                .ltrTracking(1.5)
                .foregroundStyle(.secondary)

            ForEach(steps, id: \.label) { step in
                HStack(alignment: .top, spacing: 12) {
                    Circle()
                        .fill(step.done ? Color.primary : Color.secondary.opacity(0.3))
                        .frame(width: 10, height: 10)
                        .padding(.top, 4)

                    VStack(alignment: .leading, spacing: 2) {
                        Text(step.label)
                            .font(.subheadline.weight(.medium))
                        Text(step.date)
                            .font(.caption)
                            .foregroundStyle(.secondary)
                    }
                }
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding()
        .background(RoundedRectangle(cornerRadius: 20, style: .continuous).fill(Color(.secondarySystemGroupedBackground)))
    }
}

@MainActor
private struct DashboardScreen: View {
    @Environment(AppState.self) private var appState
    @State private var now = Date()
    /// The screen's content size, for the hero amount.
    @State private var viewport: CGSize = .zero
    /// The rows' icon column grows with the text.
    @ScaledMetric(relativeTo: .body) private var iconWidth: CGFloat = 24
    /// The late-cheque card asks the same question as the payment row, so only one of them shows.
    @State private var askingAboutLateCheque = false

    var body: some View {
        GeometryReader { geo in
        ScrollView {
            VStack(spacing: 16) {
                if appState.isOffline {
                    OfflineBanner()
                } else if appState.isSyncStale {
                    StaleSyncBanner()
                }

                if isFilingWindowOpen {
                    MonthlyReportCard(draft: appState.report) { await appState.markMonthFiled() }
                        .tint(Color.talliLink)
                        .background(RoundedRectangle(cornerRadius: 20, style: .continuous).fill(Color(.secondarySystemGroupedBackground)))
                }

                if isFiledThisWindow {
                    ReportFiledBanner()
                }

                if appState.asksAssistance {
                    AssistanceQuestion { await appState.setAssistance($0) }
                        .tint(Color.talliLink)
                        .background(RoundedRectangle(cornerRadius: 20, style: .continuous).fill(Color(.secondarySystemGroupedBackground)))
                }

                // Two cards: what is coming and what it is made of, then what you can do.
                paymentCard
                    .lateCheque(
                        fetch: { try await APIClient.shared.missedPayment() },
                        arrived: { await appState.markPaid(month: $0) },
                        showing: $askingAboutLateCheque
                    )
                more
            }
            .padding(.horizontal, 20)
            .padding(.top, 8)
            .padding(.bottom, 24)
        }
        // grouped background so the white cards read as cards in light mode, with the icon's hills at the foot
        .background(alignment: .bottom) {
            Color(.systemGroupedBackground)
                .overlay(alignment: .bottom) {
                    Hills(width: geo.size.width, height: max(300, geo.size.width * 0.35))
                }
                .ignoresSafeArea()
        }
        .onAppear { viewport = geo.size }
        .onChange(of: geo.size) { _, size in viewport = size }
        }
        .refreshable { await appState.refreshDashboard() }
        .task {
            now = Date()
            await appState.loadDashboardIfNeeded()
        }
        // no title: the tab bar already says Home, and the number is the headline
        .navigationBarTitleDisplayMode(.inline)
    }

    private var isFilingWindowOpen: Bool {
        // -demoReport YES: a report is due, whatever the date
        (AppState.isSnapshot && UserDefaults.standard.bool(forKey: "demoReport"))
            || ((!appState.pwdApproved || appState.report?.needed == true) && Calendar.current.component(.day, from: now) <= 5 && !appState.isCurrentMonthFiled)
    }

    private var isFiledThisWindow: Bool {
        (!appState.pwdApproved || appState.report?.needed == true) && Calendar.current.component(.day, from: now) <= 5 && appState.isCurrentMonthFiled
    }

    /// The amount, when it lands, and the benefits that add up to it.
    private var paymentCard: some View {
        VStack(alignment: .leading, spacing: 0) {
            VStack(alignment: .leading, spacing: 12) {
                Text("Next payment")
                    .font(.subheadline.weight(.medium))
                    .foregroundStyle(.secondary)

                HeroAmountView(
                    digits: appState.paymentAmountText.replacingOccurrences(of: ".00", with: "").replacingOccurrences(of: "$", with: ""),
                    width: max(0, viewport.width - 80) + 2 * HeroAmountView.inset,
                    maxHeight: viewport.height * 0.2,
                    alignment: .leading
                )

                // Side by side, or stacked when the text is large
                ViewThatFits(in: .horizontal) {
                    HStack(alignment: .firstTextBaseline) { paydayText; Spacer(minLength: 12); countdown }
                    VStack(alignment: .leading, spacing: 4) { paydayText; countdown }
                }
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
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(RoundedRectangle(cornerRadius: 20, style: .continuous).fill(Color(.secondarySystemGroupedBackground)))
    }

    private var paydayText: some View {
        Text(appState.parsedNextPaymentDate?.formatted(.dateTime.weekday(.wide).month(.wide).day()) ?? "--")
            .font(.body)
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
            .font(.body.weight(.semibold))
            .foregroundStyle(Color.talliLink)
        }
    }

    private func amountRow(_ label: LocalizedStringKey, _ amount: Double) -> some View {
        HStack(alignment: .firstTextBaseline) {
            Text(label).foregroundStyle(.secondary)
            Spacer(minLength: 12)
            Text(appState.exactMoneyText(amount)).monospacedDigit()
        }
        .font(.subheadline)
        .accessibilityElement(children: .combine)
    }

    /// Home fits one screen: the payment, then these rows. The calendar and the
    /// breakdown are one page in, the same as the groups on Status.
    private var more: some View {
        VStack(spacing: 0) {
            if appState.isPaymentRowDue && !askingAboutLateCheque {
                receivedRow
                Divider().padding(.leading, iconWidth + 28)
            }
            page("Paydays", "calendar") { dateCard }
            if appState.income != nil {
                Divider().padding(.leading, iconWidth + 28)
                page("Details", "list.bullet") { incomeBreakdown }
            }
        }
        .background(RoundedRectangle(cornerRadius: 20, style: .continuous).fill(Color(.secondarySystemGroupedBackground)))
    }

    private func page(_ title: LocalizedStringKey, _ symbol: String, @ViewBuilder content: @escaping () -> some View) -> some View {
        NavigationLink {
            ScrollView { content().padding(20) }
                .background(Color(.systemGroupedBackground))
                .navigationTitle(title)
                .navigationBarTitleDisplayMode(.inline)
        } label: {
            HStack(spacing: 12) {
                Image(systemName: symbol)
                    .foregroundStyle(Color.talliBlue)
                    .frame(width: iconWidth)
                Text(title)
                Spacer()
                Image(systemName: "chevron.right")
                    .font(.footnote.weight(.semibold))
                    .foregroundStyle(.tertiary)
                    .accessibilityHidden(true)
            }
            .padding(.horizontal, 16)
            .padding(.vertical, 8)
            .frame(minHeight: 52)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
    }

    @ViewBuilder
    private var incomeBreakdown: some View {
        if appState.income != nil {
            VStack(alignment: .leading, spacing: 12) {
                if let income = appState.income, let year = income.yearTotal, let left = income.yearRemaining, let n = income.paymentsLeft, year > 0 {
                    HStack {
                        Text("This year").foregroundStyle(.secondary)
                        Spacer()
                        Text("\(appState.moneyText(year)) at today's rate: \(appState.moneyText(year - left)) in, \(appState.moneyText(left)) to come").fontWeight(.semibold)
                    }
                    .font(.footnote)
                }

                if let earnings = appState.earnings, let exemption = earnings.exemption, exemption > 0, let earned = earnings.earned, let y = earnings.year {
                    EarningsLimitBar(year: y, earned: earned, exemption: exemption, over: earnings.over ?? 0)
                }

                if let assets = appState.assets, let counted = assets.counted, let limit = assets.limit, let left = assets.left {
                    let isOver = assets.over ?? false
                    HStack {
                        Text("Assets").foregroundStyle(.secondary)
                        Spacer()
                        Text("\(appState.moneyText(counted)) of \(appState.moneyText(limit)), \(appState.moneyText(left)) left").fontWeight(.semibold).foregroundStyle(isOver ? .red : .primary)
                    }
                    .font(.footnote)
                    if let exempt = assets.exempt, exempt > 0 {
                        Text("RDSP \(appState.moneyText(exempt)) not counted").font(.caption).foregroundStyle(.secondary)
                    }
                }

                if let review = appState.yearReview, !review.items.isEmpty {
                    HStack {
                        Text("\(String(review.year)) in review\(review.complete ? "" : " so far"), estimated").foregroundStyle(.secondary)
                        Spacer()
                        Text(appState.moneyText(review.totals.all)).fontWeight(.semibold)
                    }
                    .font(.footnote)
                    Text("\(appState.moneyText(review.totals.benefits)) benefits, \(appState.moneyText(review.totals.credits)) credits, \(appState.moneyText(review.totals.earnings)) work earnings\((review.totals.expenses ?? 0) > 0 ? ", \(appState.moneyText(review.totals.expenses ?? 0)) spent" : "")")
                        .font(.caption).foregroundStyle(.secondary)
                    ShareLink(item: review.csvFile()) {
                        Label("Export for tax time", systemImage: "square.and.arrow.up")
                    }
                    .font(.footnote)
                    Text("Benefits are counted at today's rate. Use your tax slips for the real totals.")
                        .font(.caption).foregroundStyle(.secondary)
                }

                ForEach(appState.incomeRates, id: \.label) { rate in
                    HStack {
                        Text(rate.label).foregroundStyle(.secondary)
                        Spacer()
                        Text(rate.value).fontWeight(.semibold)
                    }
                    .font(.footnote)
                }
                if let comparison = appState.minimumWageComparisonText {
                    Text(comparison)
                        .font(.footnote)
                        .foregroundStyle(.secondary)
                        .padding(.top, 4)
                }
            }
            .font(.subheadline.weight(.medium))
            .tint(.primary)
            .frame(maxWidth: .infinity, alignment: .leading)
            .padding(16)
            .background(RoundedRectangle(cornerRadius: 20, style: .continuous).fill(Color(.secondarySystemGroupedBackground)))
        }
    }

    /// Tick off this month's cheque, the way a reminder is ticked. Tap again to undo.
    private var receivedRow: some View {
        Button {
            Task { await appState.togglePaid() }
        } label: {
            HStack(spacing: 12) {
                Image(systemName: appState.isPaid ? "checkmark.circle.fill" : "circle")
                    .font(.title3)
                    .symbolRenderingMode(.palette)
                    .foregroundStyle(appState.isPaid ? Color.talliGround : Color.talliBlue, SkyScene.gold)
                    .frame(width: iconWidth)
                    .contentTransition(.symbolEffect(.replace))
                ViewThatFits(in: .horizontal) {
                    HStack(spacing: 0) {
                        receivedLabel
                        Spacer(minLength: 12)
                        receivedStatus
                    }
                    VStack(alignment: .leading, spacing: 4) {
                        receivedLabel
                        receivedStatus
                    }
                    .frame(maxWidth: .infinity, alignment: .leading)
                }
            }
            .padding(.horizontal, 16)
            .padding(.vertical, 8)
            .frame(minHeight: 52)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityElement(children: .combine)
        .accessibilityAddTraits(appState.isPaid ? .isSelected : [])
    }

    private var receivedLabel: some View {
        Text("\(now.formatted(.dateTime.month(.wide))) payment")
    }

    @ViewBuilder
    private var receivedStatus: some View {
        if appState.isPaid {
            Text(appState.paidDateText ?? String(localized: "Paid")).foregroundStyle(.secondary)
        } else {
            Text("Paid yet?").fontWeight(.semibold).foregroundStyle(Color.talliLink)
        }
    }

    private var dateCard: some View {
        VStack(alignment: .leading, spacing: 16) {
            PaymentCalendarView(paymentDate: appState.parsedNextPaymentDate, today: now)
            Link(destination: ChequeCalendar.url) { Label("Add cheque days to your calendar", systemImage: "calendar.badge.plus") }
                .frame(minHeight: 44)
            Divider()
            SupplementsView { try await APIClient.shared.supplements(save: $0) }
        }
        .padding(16)
        .background(RoundedRectangle(cornerRadius: 20, style: .continuous)
            .fill(Color(.secondarySystemGroupedBackground)))
    }

}

/// The one solid button, 48 points tall like the landing's. Glass adds its own padding and looks grey on a white card.
struct SolidCapsuleStyle: ButtonStyle {
    @Environment(\.isEnabled) private var isEnabled

    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .fontWeight(.semibold)
            .foregroundStyle(.white)
            .frame(maxWidth: .infinity, minHeight: 48)
            .background(Color.talliBlueDeep, in: Capsule())
            .contentShape(Capsule())
            .opacity(isEnabled ? (configuration.isPressed ? 0.8 : 1) : 0.4)
    }
}
