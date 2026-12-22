import SwiftUI
import UserNotifications

@MainActor
struct MacSettingsView: View {
    @AppStorage("app_theme") private var rawTheme = "system"
    @AppStorage("notifications_payday_enabled") private var paydayEnabled = true
    @AppStorage("notifications_reporting_window_enabled") private var reportingWindowEnabled = true
    @AppStorage("notifications_earnings_enabled") private var earningsEnabled = true
    @EnvironmentObject private var appState: MacAppState

    var body: some View {
        MacPage {
            VStack(alignment: .leading, spacing: 24) {
                section("Account") {
                    row(Text(appState.username.isEmpty ? "Unknown" : appState.username), detail: "BC Self-Serve") {
                        Button("Sign Out") { Task { await appState.logout() } }
                    }
                }

                section("Notifications") {
                    toggle("Payday Reminder", $paydayEnabled, [PaydayNotificationScheduler.paydayId])
                    line
                    toggle("Reporting Window Reminder", $reportingWindowEnabled, [PaydayNotificationScheduler.reportingWindowId, PaydayNotificationScheduler.reportNudgeId])
                    line
                    toggle("Earnings Limit Warning", $earningsEnabled, [PaydayNotificationScheduler.earningsId])
                }

                section("Appearance") {
                    row(Text("Theme")) {
                        Picker("Theme", selection: $rawTheme) {
                            Text("Light").tag("light")
                            Text("Dark").tag("dark")
                            Text("System").tag("system")
                        }
                        .pickerStyle(.segmented)
                        .tint(Color.bcDeep)
                        .labelsHidden()
                        .fixedSize()
                    }
                }
            }
        }
    }

    private var line: some View { Divider().padding(.leading, 20) }

    private func section(_ title: LocalizedStringKey, @ViewBuilder rows: () -> some View) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            Text(title)
                .font(.title3.weight(.semibold))
                .padding(.leading, 20)
                .accessibilityAddTraits(.isHeader)
            VStack(spacing: 0) { rows() }
                .macCard(padding: 0)
        }
    }

    private func row(_ title: Text, detail: LocalizedStringKey? = nil, @ViewBuilder control: () -> some View) -> some View {
        HStack(spacing: 12) {
            VStack(alignment: .leading, spacing: 4) {
                title.font(.title3)
                if let detail { Text(detail).font(.body).foregroundStyle(.secondary) }
            }
            Spacer(minLength: 12)
            control()
        }
        .padding(.horizontal, 20)
        .padding(.vertical, detail == nil ? 0 : 12)
        .frame(minHeight: 48)
    }

    // Off takes effect now; back on waits for the next refresh's reschedule.
    private func toggle(_ title: LocalizedStringKey, _ on: Binding<Bool>, _ ids: [String]) -> some View {
        row(Text(title)) {
            Toggle(title, isOn: on)
                .labelsHidden()
                .toggleStyle(.switch)
                .tint(Color.bcDeep)
                .onChange(of: on.wrappedValue) { on in
                    if !on { UNUserNotificationCenter.current().removePendingNotificationRequests(withIdentifiers: ids) }
                }
        }
    }
}
