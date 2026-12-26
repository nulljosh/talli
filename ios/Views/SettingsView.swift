import SwiftUI
import UserNotifications
import LocalAuthentication

@MainActor
struct SettingsView: View {
    @Environment(AppState.self) private var appState
    @AppStorage("app_theme") private var rawTheme = "system"
    @AppStorage("notifications_payday_enabled") private var paydayNotificationsEnabled = true
    @AppStorage("notifications_reporting_window_enabled") private var reportingWindowNotificationsEnabled = true
    @AppStorage("notifications_earnings_enabled") private var earningsNotificationsEnabled = true
    @AppStorage("require_biometrics") private var requireBiometrics = false
    @State private var isGeneratingAvatar = false

    // Turning one off takes effect now; turning it back on waits for the next
    // reschedule, which runs on every data refresh.
    private func cancelReminder(_ id: String) {
        UNUserNotificationCenter.current().removePendingNotificationRequests(withIdentifiers: [id])
    }

    var body: some View {
        List {
            Section {
                HStack(spacing: 14) {
                    avatarButton
                    VStack(alignment: .leading, spacing: 2) {
                        Text(appState.username ?? "-")
                            .font(.body.weight(.semibold))
                        Text("BC Self-Serve")
                            .font(.caption)
                            .foregroundStyle(.secondary)
                    }
                }
                .padding(.vertical, 4)
            }

            Section {
                AssistancePicker(kind: appState.assistance) { await appState.setAssistance($0) }
            } footer: {
                Text("On income assistance, report every month. On PWD, report any month you earn, or when something changes.")
            }

            Section("Notifications") {
                Toggle("Payday Reminder", isOn: $paydayNotificationsEnabled)
                    .onChange(of: paydayNotificationsEnabled) { _, on in
                        if !on { cancelReminder(PaydayNotificationScheduler.paydayId) }
                    }
                // People on PWD have no report, so there is nothing to remind them of.
                if appState.assistance != .pwd {
                    Toggle("Reporting Window Reminder", isOn: $reportingWindowNotificationsEnabled)
                        .onChange(of: reportingWindowNotificationsEnabled) { _, on in
                            if !on { cancelReminder(PaydayNotificationScheduler.reportingWindowId); cancelReminder(PaydayNotificationScheduler.reportNudgeId) }
                        }
                }
                Toggle("Earnings Limit Warning", isOn: $earningsNotificationsEnabled)
                    .onChange(of: earningsNotificationsEnabled) { _, on in
                        if !on { cancelReminder(PaydayNotificationScheduler.earningsId) }
                    }
            }

            if appState.biometricBiometryType() != .none {
                Section {
                    Toggle(appState.biometricBiometryType() == .touchID ? "Require Touch ID to sign in" : "Require Face ID to sign in", isOn: $requireBiometrics)
                } footer: {
                    Text("Off: Talli signs you back in on its own. On: it asks first.")
                }
            }

            Section("Appearance") {
                AppearancePicker(rawTheme: $rawTheme)
                    .listRowInsets(EdgeInsets(top: 12, leading: 16, bottom: 12, trailing: 16))
            }

            Section {
                Button(role: .destructive) {
                    Task { await appState.logout() }
                } label: {
                    Text("Log Out")
                }
            } footer: {
                Text("Not affiliated with the Government of British Columbia.")
            }
        }
        .scrollDismissesKeyboard(.interactively)
        // Clear the FloatingTabBar capsule, same inset MessagesView uses.
        .safeAreaInset(edge: .bottom) { Color.clear.frame(height: 90) }
    }

    private var avatarButton: some View {
        VStack(spacing: 6) {
            Button {
                guard !isGeneratingAvatar else { return }
                isGeneratingAvatar = true
                Task { @MainActor in
                    await Task.yield()
                    await appState.regenerateAvatar()
                    isGeneratingAvatar = false
                }
            } label: {
                ZStack {
                    AvatarView(size: 56)
                    if isGeneratingAvatar {
                        Circle()
                            .fill(.black.opacity(0.4))
                            .frame(width: 56, height: 56)
                        ProgressView().tint(.white)
                    }
                }
            }
            .buttonStyle(.plain)
            Text("Change picture")
                .font(.caption2)
                .foregroundStyle(.secondary)
        }
    }
}

@MainActor
private struct AppearancePicker: View {
    @Binding var rawTheme: String
    private let options = [("light", "Light"), ("dark", "Dark"), ("system", "System")]

    var body: some View {
        HStack(spacing: 12) {
            ForEach(options, id: \.0) { id, label in
                Button { rawTheme = id } label: {
                    VStack(spacing: 8) {
                        themePreview(id)
                            .frame(height: 56)
                            .clipShape(RoundedRectangle(cornerRadius: 10, style: .continuous))
                            .overlay(
                                RoundedRectangle(cornerRadius: 10, style: .continuous)
                                    .stroke(rawTheme == id ? Color.accentColor : Color.primary.opacity(0.12), lineWidth: 2)
                            )
                        Text(label)
                            .font(.caption.weight(.medium))
                            .foregroundStyle(rawTheme == id ? AnyShapeStyle(Color.accentColor) : AnyShapeStyle(.secondary))
                    }
                }
                .buttonStyle(.plain)
                .frame(maxWidth: .infinity)
            }
        }
    }

    @ViewBuilder
    private func themePreview(_ id: String) -> some View {
        switch id {
        case "light":
            RoundedRectangle(cornerRadius: 10, style: .continuous).fill(Color(white: 0.92))
        case "dark":
            RoundedRectangle(cornerRadius: 10, style: .continuous).fill(Color(white: 0.12))
        default:
            GeometryReader { geo in
                ZStack {
                    Color(white: 0.92)
                    Path { p in
                        p.move(to: CGPoint(x: geo.size.width, y: 0))
                        p.addLine(to: CGPoint(x: geo.size.width, y: geo.size.height))
                        p.addLine(to: CGPoint(x: 0, y: geo.size.height))
                        p.closeSubpath()
                    }.fill(Color(white: 0.12))
                }
            }
        }
    }
}

#Preview {
    NavigationStack {
        SettingsView()
            .environment(AppState())
    }
}
