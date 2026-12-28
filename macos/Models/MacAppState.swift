import Combine
import Foundation
import LocalAuthentication
import Network
import UserNotifications
import WidgetKit

/// ObservableObject (not @Observable) so the Mac app runs on macOS 13 Ventura.
@MainActor
final class MacAppState: ObservableObject {
    private enum Constants {
        static let dashboardCacheKey = "cached-dashboard-data"
        static let lastSyncKey = "last-sync-date"
        static let appGroup = "group.com.heyitsmejosh.tally"
    }

    @Published var isAuthenticated = false
    @Published var username = ""
    @Published var isLoading = false
    @Published var errorMessage: String?
    @Published var dashboard: MacDashboardData? {
        didSet {
            let shared = UserDefaults(suiteName: Constants.appGroup)
            if let total = dashboard?.income?.totalMonthly {
                shared?.set(total, forKey: "widget_income_total")
            } else if dashboard == nil {
                shared?.removeObject(forKey: "widget_income_total")
            }
        }
    }
    @Published var isOffline = false
    @Published var selectedSection: AppSection = .dashboard
    @Published var reportMonths: [String: String] = [:]
    @Published var pwdApproved: Bool = false
    /// Last month's report from the money log, and whether one is needed. On PWD only a month with work earnings needs one.
    @Published var report: ReportDraft?
    /// Nil until they answer the question on Home.
    @Published var assistance: AssistanceKind? = nil
    @Published var asksAssistance: Bool = MacDemo.on && UserDefaults.standard.bool(forKey: "demoAsk")
    @Published var paidMonths: [String: String] = [:]
    /// Read on any device: the server keeps the list.
    @Published var readMessageIds: Set<String> = []
    @Published var picture: Data?
    @Published var lastSyncDate: Date? = UserDefaults.standard.object(forKey: Constants.lastSyncKey) as? Date

    /// True once a week has gone by without a good read of the account.
    var isSyncStale: Bool {
        isAuthenticated && dashboard != nil && SyncRule.isOverdue(lastSync: lastSyncDate)
    }

    private var lastSyncTry: Date?

    /// Called whenever the app comes to the front, so the numbers are current without a click.
    func syncIfDue() async {
        guard isAuthenticated, !isOffline, !isLoading, SyncRule.isDue(lastTry: lastSyncTry) else { return }
        await refresh()
    }

    /// This year's earnings in the shape the limit warning needs, or nil when the server has not sent them.
    var earningsForWarning: (year: Int, earned: Double, exemption: Double)? {
        guard let e = earnings, let y = e.year, let earned = e.earned, let ex = e.exemption else { return nil }
        return (y, earned, ex)
    }

    private var currentMonthKey: String {
        let c = Calendar.current
        let now = Date()
        return String(format: "%04d-%02d", c.component(.year, from: now), c.component(.month, from: now))
    }

    /// Last month needs a report, and this month will. Nobody has said yet: remind them, as before.
    var filesReport: (now: Bool, next: Bool) {
        (assistance != .pwd || report?.needed == true, assistance != .pwd || report?.next == true)
    }

    var isCurrentMonthFiled: Bool { reportMonths[currentMonthKey] != nil }

    var isPaid: Bool { paidMonths[currentMonthKey] != nil }

    /// This month's cheque is worth asking about once it is due: tomorrow, today or already behind us. Same rule as iPhone.
    var isPaymentRowDue: Bool {
        guard !isPaid, let next = parsedNextPaymentDate, let days = daysUntilPayment else { return true }
        return days <= 1 || !Calendar.current.isDate(next, equalTo: Date(), toGranularity: .month)
    }

    var paidDateText: String? {
        paidMonths[currentMonthKey].flatMap(MacDateParsing.parse)?.formatted(.dateTime.month(.abbreviated).day())
    }

    var isFilingWindowOpen: Bool {
        // -demoReport YES: a report is due, whatever the date
        (MacDemo.on && UserDefaults.standard.bool(forKey: "demoReport"))
            || ((!pwdApproved || report?.needed == true) && Calendar.current.component(.day, from: Date()) <= 5)
    }

    var income: MacDashboardData.Income? {
        dashboard?.income
    }

    var earnings: MacDashboardData.Earnings? {
        dashboard?.earnings
    }

    var assets: MacDashboardData.Assets? {
        dashboard?.assets
    }

    var yearReview: MacDashboardData.YearReview? {
        dashboard?.yearReview
    }

    private let monitor = NWPathMonitor()
    private let monitorQueue = DispatchQueue(label: "com.jt.talli.mac.network")

    enum AppSection: String, CaseIterable, Identifiable {
        case dashboard = "Home"
        case benefits = "Status"
        case messages = "Messages"
        case settings = "Settings"

        var id: String { rawValue }

        var icon: String {
            switch self {
            case .dashboard: return "house"
            case .benefits: return "list.bullet.rectangle"
            case .messages: return "envelope"
            case .settings: return "gearshape"
            }
        }
    }

    init() {
        if MacDemo.on {
            isAuthenticated = !MacDemo.signedOut
            username = "your.username"
            dashboard = MacDemo.dashboard
            lastSyncDate = Date()
            reportMonths = UserDefaults.standard.bool(forKey: "demoReport") ? [:] : [currentMonthKey: "filed"]
            assistance = asksAssistance ? nil : .pwd
            if UserDefaults.standard.bool(forKey: "demoReport") { report = .sample }
            selectedSection = AppSection.allCases[min(MacDemo.tab, AppSection.allCases.count - 1)]
            Task { picture = try? await URLSession.shared.data(from: URL(string: "https://talli.jaybulb.com/avatars/07-front-counter.png")!).0 }
            return
        }
        startNetworkMonitoring()
        dashboard = loadCached()
    }

    deinit {
        monitor.cancel()
    }

    // MARK: - Computed

    var paymentAmountText: String {
        dashboard?.paymentAmount ?? "$0.00"
    }

    var parsedPaymentAmount: Double? {
        Double((dashboard?.paymentAmount ?? "").filter { $0.isNumber || $0 == "." })
    }

    /// A plain $, like the big number, even on a Mac set to another country.
    func moneyText(_ amount: Double) -> String {
        amount.formatted(.currency(code: "CAD").presentation(.narrow).precision(.fractionLength(0)))
    }

    /// Whole dollars stay whole; anything else keeps its cents, so the parts add up to the payment.
    func exactMoneyText(_ amount: Double) -> String {
        amount == amount.rounded() ? moneyText(amount) : amount.formatted(.currency(code: "CAD").presentation(.narrow).precision(.fractionLength(2)))
    }

    var statusMessages: [MacDashboardData.StatusMessage] {
        dashboard?.statusMessages ?? []
    }

    var nextPaymentDateText: String {
        guard let date = parsedNextPaymentDate else { return "--" }
        return date.formatted(date: .abbreviated, time: .omitted)
    }

    var countdownText: String {
        guard let date = parsedNextPaymentDate else { return "--" }
        let start = Calendar.current.startOfDay(for: Date())
        let end = Calendar.current.startOfDay(for: date)
        let days = Calendar.current.dateComponents([.day], from: start, to: end).day ?? 0
        if days < 0 { return "Payment date passed" }
        if days == 0 { return "Today" }
        if days == 1 { return "Tomorrow" }
        return "in \(days) days"
    }

    /// Nil when there is no date or it has passed.
    var daysUntilPayment: Int? {
        guard let date = parsedNextPaymentDate else { return nil }
        let start = Calendar.current.startOfDay(for: Date())
        let end = Calendar.current.startOfDay(for: date)
        let days = Calendar.current.dateComponents([.day], from: start, to: end).day ?? 0
        return days >= 0 ? days : nil
    }

    var parsedNextPaymentDate: Date? {
        guard let raw = dashboard?.nextPaymentDate, !raw.isEmpty else { return nil }
        return MacDateParsing.parse(raw)
    }

    // MARK: - Auth

    static var hasTouchID: Bool {
        LAContext().canEvaluatePolicy(.deviceOwnerAuthenticationWithBiometrics, error: nil)
    }

    func bootstrap() async {
        if MacDemo.on { return }
        if let credentials = MacKeychainHelper.loadCredentials() {
            // Fast path: check if server session is still alive (no BC Self-Serve roundtrip)
            if let sessionValid = try? await MacAPIClient.shared.sessionCheck(), sessionValid {
                isAuthenticated = true
                self.username = credentials.username
                try? await loadLatest()
                Task { await refresh() }
                Task { await refreshReportStatus() }
                return
            }
            // Slow path: full login against BC Self-Serve
            if UserDefaults.standard.bool(forKey: "require_biometrics") {
                do {
                    // Touch ID, or the Mac's password when the lid is closed.
                    try await LAContext().evaluatePolicy(.deviceOwnerAuthentication, localizedReason: "sign in to your account")
                } catch let error as LAError where error.code == .userCancel || error.code == .systemCancel || error.code == .appCancel {
                    return
                } catch {
                    errorMessage = error.localizedDescription
                    return
                }
            }
            await login(username: credentials.username, password: credentials.password, store: false)
        }
        // No saved login: the sign-in screen already says what to do, so no red error before a first try.
    }

    func login(username: String, password: String, store: Bool = true) async {
        isLoading = true
        errorMessage = nil
        defer { isLoading = false }

        do {
            let response = try await MacAPIClient.shared.login(username: username, password: password)
            guard response.success else {
                errorMessage = response.error ?? "Login failed. Check your credentials."
                return
            }
            isAuthenticated = true
            self.username = username
            if store {
                MacKeychainHelper.saveCredentials(username: username, password: password)
            }
            try await loadLatest()
            await updateWidgetToken()
            Task { await refresh() }
        } catch {
            errorMessage = error.localizedDescription
        }
    }

    func logout() async {
        try? await MacAPIClient.shared.logout()
        isAuthenticated = false
        clearPerson()
        MacKeychainHelper.clearCredentials()
        clearCookies()
        OfflineCache.clear()
        let shared = UserDefaults(suiteName: Constants.appGroup)
        ["api_token", "widget_sync_data", "widget_summary_mac"].forEach { shared?.removeObject(forKey: $0) }
        WidgetCenter.shared.reloadAllTimelines()
    }

    /// Signing out: nothing of one person's is left for whoever signs in next.
    private func clearPerson() {
        UserDefaults.standard.removeObject(forKey: Constants.dashboardCacheKey)
        UserDefaults.standard.removeObject(forKey: Constants.lastSyncKey)
        ProvinceView.keys.forEach { UserDefaults.standard.removeObject(forKey: $0) }
        try? FileManager.default.removeItem(at: VaultCrypto.openedFolder)
        UNUserNotificationCenter.current().removeAllPendingNotificationRequests()
        dashboard = nil   // takes the widget's total with it
        lastSyncDate = nil
        lastSyncTry = nil
        username = ""
        picture = nil
        paidMonths = [:]
        readMessageIds = []
        reportMonths = [:]
        pwdApproved = false
        report = nil
        assistance = nil
        asksAssistance = false
    }

    // MARK: - Data

    func refreshReportStatus() async {
        guard isAuthenticated else { return }
        if let status = try? await MacAPIClient.shared.getReportStatus() {
            reportMonths = status.months
            pwdApproved = status.pwdApproved
            report = status.report
            assistance = status.assistance
            asksAssistance = status.assistance == nil
        }
    }

    func setAssistance(_ kind: AssistanceKind) async {
        if !MacDemo.on {
            guard (try? await MacAPIClient.shared.setAssistance(kind)) != nil else { return }
        }
        assistance = kind
        asksAssistance = false
        pwdApproved = kind == .pwd
        guard !MacDemo.on else { return }
        // The amounts depend on it, so read them again.
        await refresh()
    }

    var unreadMessageCount: Int { Set(statusMessages.map(\.id)).subtracting(readMessageIds).count }

    func refreshReadMessages() async {
        guard isAuthenticated, !MacDemo.on, let read = try? await MacAPIClient.shared.readMessages() else { return }
        // Added to, never replaced: an old copy from the server must not bring the badge back.
        readMessageIds.formUnion(read)
    }

    /// Opening Messages reads everything, as on iPhone.
    func markAllMessagesRead() async {
        guard unreadMessageCount > 0 else { return }
        let ids = statusMessages.map(\.id)
        readMessageIds.formUnion(ids)
        guard isAuthenticated, !MacDemo.on else { return }
        try? await MacAPIClient.shared.markMessagesRead(ids)
    }

    /// `next` swaps it for another one, as a tap on it does on iPhone.
    func refreshPicture(next: Bool = false) async {
        guard isAuthenticated, !MacDemo.on, let data = try? await MacAPIClient.shared.picture(next: next) else { return }
        picture = data
    }

    func refreshPaidStatus() async {
        guard isAuthenticated, let months = try? await MacAPIClient.shared.paidMonths() else { return }
        paidMonths = months
    }

    /// Shows the change at once and puts it back if the server says no. Nil month means this month.
    func setPaid(_ paid: Bool, month: String? = nil) async {
        guard isAuthenticated else { return }
        let key = month ?? currentMonthKey
        let previous = paidMonths
        paidMonths[key] = paid ? ISO8601DateFormatter().string(from: Date()) : nil
        if MacDemo.on { return }
        do {
            paidMonths = try await MacAPIClient.shared.setPaid(paid, month: key)
            if paid { MissedPaymentReminders.cancel(month: key) }
        } catch {
            paidMonths = previous
        }
    }

    func markMonthFiled() async {
        let c = Calendar.current
        let now = Date()
        let key = String(format: "%04d-%02d", c.component(.year, from: now), c.component(.month, from: now))
        try? await MacAPIClient.shared.setReportStatus(month: key, filed: true)
        await refreshReportStatus()
        await PaydayNotificationScheduler.reschedule(nextPaymentDate: parsedNextPaymentDate, currentMonthFiled: isCurrentMonthFiled, filesReport: filesReport, earnings: earningsForWarning, lastIssued: dashboard?.lastIssued)
    }

    func updateWidgetToken() async {
        guard !MacDemo.on, isAuthenticated else { return }
        do {
            let token = try await MacAPIClient.shared.widgetToken()
            let shared = UserDefaults(suiteName: Constants.appGroup)
            shared?.set(token, forKey: "api_token")
            WidgetCenter.shared.reloadAllTimelines()
        } catch {
            // Non-critical
        }
    }

    func loadLatest() async throws {
        let data = try await MacAPIClient.shared.latest()
        dashboard = data
        cacheDashboard(data)
        syncToWidgets(data)
        if !MacDemo.on {
            await PaydayNotificationScheduler.requestAuthorizationIfNeeded()
            await PaydayNotificationScheduler.reschedule(nextPaymentDate: parsedNextPaymentDate, currentMonthFiled: isCurrentMonthFiled, filesReport: filesReport, earnings: earningsForWarning, lastIssued: dashboard?.lastIssued)
        }
    }

    func refresh() async {
        guard isAuthenticated, !MacDemo.on else { return }
        lastSyncTry = Date()
        isLoading = true
        defer { isLoading = false }

        do {
            let person = username
            async let dashTask = MacAPIClient.shared.check()
            async let reportTask: Void = refreshReportStatus()
            async let paidTask: Void = refreshPaidStatus()
            async let readTask: Void = refreshReadMessages()
            async let pictureTask: Void = refreshPicture()
            let fresh = try await dashTask
            _ = await (reportTask, paidTask, readTask, pictureTask)
            guard isAuthenticated, username == person else { return }   // signed out while this was loading
            dashboard = fresh.data
            cacheDashboard(fresh.data)
            syncToWidgets(fresh.data)
            if fresh.scrapeSucceeded { updateSyncDate() }
            errorMessage = nil
            await updateWidgetToken()
            if !MacDemo.on {
                await PaydayNotificationScheduler.requestAuthorizationIfNeeded()
                await PaydayNotificationScheduler.reschedule(nextPaymentDate: parsedNextPaymentDate, currentMonthFiled: isCurrentMonthFiled, filesReport: filesReport, earnings: earningsForWarning, lastIssued: dashboard?.lastIssued)
            }
        } catch {
            if dashboard != nil {
                errorMessage = "Offline. Showing cached data."
            } else {
                errorMessage = error.localizedDescription
            }
        }
    }

    // MARK: - Cache & Widget Sync

    private func cacheDashboard(_ value: MacDashboardData) {
        guard let data = try? JSONEncoder().encode(value) else { return }
        UserDefaults.standard.set(data, forKey: Constants.dashboardCacheKey)
    }

    /// Stamped only when the live scrape actually ran -- caching alone happens
    /// even on a wedged scrape, so stamping there reported stale data as fresh.
    private func updateSyncDate() {
        lastSyncDate = Date()
        UserDefaults.standard.set(lastSyncDate, forKey: Constants.lastSyncKey)
    }

    private func loadCached() -> MacDashboardData? {
        guard let data = UserDefaults.standard.data(forKey: Constants.dashboardCacheKey) else { return nil }
        return try? JSONDecoder().decode(MacDashboardData.self, from: data)
    }

    private func syncToWidgets(_ data: MacDashboardData) {
        guard let defaults = UserDefaults(suiteName: Constants.appGroup) else { return }
        // Write a lightweight summary for widgets
        let summary = WidgetSyncData(
            paymentTotal: data.paymentAmount,
            nextPaymentDate: data.nextPaymentDate,
            messageCount: data.statusMessages.count,
            lastUpdated: ISO8601DateFormatter().string(from: Date())
        )
        if let encoded = try? JSONEncoder().encode(summary) {
            defaults.set(encoded, forKey: "widget_sync_data")
        }
    }

    private func startNetworkMonitoring() {
        monitor.pathUpdateHandler = { [weak self] path in
            let offline = path.status != .satisfied
            Task { @MainActor [weak self] in self?.isOffline = offline }
        }
        monitor.start(queue: monitorQueue)
    }

    private func clearCookies() {
        HTTPCookieStorage.shared.cookies?.forEach { HTTPCookieStorage.shared.deleteCookie($0) }
    }
}

// MARK: - Widget Sync Model

struct WidgetSyncData: Codable {
    let paymentTotal: String?
    let nextPaymentDate: String?
    let messageCount: Int
    let lastUpdated: String
}
