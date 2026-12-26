import SwiftUI
import UserNotifications

@MainActor
struct MacSettingsView: View {
    @AppStorage("app_theme") private var rawTheme = "system"
    @AppStorage("notifications_payday_enabled") private var paydayEnabled = true
    @AppStorage("notifications_reporting_window_enabled") private var reportingWindowEnabled = true
    @AppStorage("notifications_earnings_enabled") private var earningsEnabled = true
    @AppStorage("require_biometrics") private var requireBiometrics = false
    @EnvironmentObject private var appState: MacAppState

    var body: some View {
        MacPage {
            VStack(alignment: .leading, spacing: 24) {
                section("Account") {
                    HStack(spacing: 0) {
                        PictureButton().padding(.leading, 20)
                        row(Text(appState.username.isEmpty ? "Unknown" : appState.username), detail: "BC Self-Serve") {
                            Button("Sign Out") { Task { await appState.logout() } }
                        }
                    }
                    line
                    row(Text("Assistance"), detail: "On income assistance, report every month. On PWD, report any month you earn, or when something changes.") {
                        AssistancePicker(kind: appState.assistance) { await appState.setAssistance($0) }
                            .labelsHidden()
                            .fixedSize()
                    }
                }

                section("Notifications") {
                    toggle("Payday Reminder", $paydayEnabled, [PaydayNotificationScheduler.paydayId])
                    // People on PWD have no report, so there is nothing to remind them of.
                    if appState.assistance != .pwd {
                        line
                        toggle("Reporting Window Reminder", $reportingWindowEnabled, [PaydayNotificationScheduler.reportingWindowId, PaydayNotificationScheduler.reportNudgeId])
                    }
                    line
                    toggle("Earnings Limit Warning", $earningsEnabled, [PaydayNotificationScheduler.earningsId])
                }

                // Still shown while it is on, so it can be turned off with the lid closed.
                if MacAppState.hasTouchID || requireBiometrics {
                    section("Security") {
                        row(Text("Require Touch ID to sign in"), detail: "Off: Talli signs you back in on its own. On: it asks first.") {
                            Toggle("Require Touch ID to sign in", isOn: $requireBiometrics)
                                .labelsHidden()
                                .toggleStyle(.switch)
                                .tint(Color.bcDeep)
                        }
                    }
                }

                section("Appearance") {
                    AppearancePicker(rawTheme: $rawTheme).padding(20)
                }

                Text("Not affiliated with the Government of British Columbia.")
                    .font(.body)
                    .foregroundStyle(.secondary)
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

/// The picture beside the name. A click asks for another one, as on iPhone.
@MainActor
private struct PictureButton: View {
    @EnvironmentObject private var appState: MacAppState
    @State private var busy = false

    var body: some View {
        Button {
            busy = true
            Task { await appState.refreshPicture(next: true); busy = false }
        } label: {
            Group {
                if let data = appState.picture, let image = NSImage(data: data) {
                    Image(nsImage: image).resizable().scaledToFill()
                } else {
                    Circle().fill(Color.bcDeep.opacity(0.15))
                        .overlay { Text(appState.username.prefix(1).uppercased()).font(.title3.weight(.semibold)).foregroundStyle(Color.bcDeep) }
                }
            }
            .frame(width: 48, height: 48)
            .clipShape(Circle())
            .overlay { if busy { ProgressView().controlSize(.small) } }
        }
        .buttonStyle(.plain)
        .disabled(busy)
        .help("Change picture")
        .accessibilityLabel("Change picture")
    }
}

/// The same three tiles as iPhone's Settings, each a small Talli window in that look.
@MainActor
private struct AppearancePicker: View {
    @Binding var rawTheme: String
    private let options: [(id: String, name: LocalizedStringKey)] = [("light", "Light"), ("dark", "Dark"), ("system", "System")]

    var body: some View {
        HStack(spacing: 16) {
            ForEach(options, id: \.id) { id, name in
                let on = rawTheme == id
                Button { rawTheme = id } label: {
                    VStack(spacing: 8) {
                        preview(id)
                            .frame(height: 88)
                            .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
                            .overlay(RoundedRectangle(cornerRadius: 12, style: .continuous).strokeBorder(on ? Color.bcLink : Color.primary.opacity(0.12), lineWidth: on ? 3 : 1))
                        Text(name)
                            .font(.body.weight(on ? .semibold : .regular))
                            .foregroundStyle(on ? Color.bcLink : .secondary)
                    }
                    .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                .frame(maxWidth: .infinity)
                .accessibilityAddTraits(on ? .isSelected : [])
            }
        }
    }

    @ViewBuilder
    private func preview(_ id: String) -> some View {
        switch id {
        case "light": window(dark: false)
        case "dark": window(dark: true)
        default:
            window(dark: false).overlay {
                window(dark: true).mask {
                    GeometryReader { geo in
                        Path { p in
                            p.move(to: CGPoint(x: geo.size.width, y: 0))
                            p.addLine(to: CGPoint(x: geo.size.width, y: geo.size.height))
                            p.addLine(to: CGPoint(x: 0, y: geo.size.height))
                            p.closeSubpath()
                        }
                    }
                }
            }
        }
    }

    /// The payment card on the page's grey: the amount, a line under it, and two rows.
    private func window(dark: Bool) -> some View {
        let ink = dark ? Color.white : Color.black
        return ZStack {
            Color(white: dark ? 0.11 : 0.95)
            VStack(alignment: .leading, spacing: 6) {
                Capsule().fill(ink.opacity(0.85)).frame(width: 44, height: 10)
                Capsule().fill(ink.opacity(0.25)).frame(height: 5)
                Capsule().fill(ink.opacity(0.25)).frame(width: 64, height: 5)
            }
            .padding(10)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(Color(white: dark ? 0.18 : 1), in: RoundedRectangle(cornerRadius: 8, style: .continuous))
            .padding(12)
        }
        .accessibilityHidden(true)
    }
}
