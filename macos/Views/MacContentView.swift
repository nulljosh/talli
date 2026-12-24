import SwiftUI

@MainActor
struct MacContentView: View {
    @EnvironmentObject private var appState: MacAppState

    var body: some View {
        Group {
            if appState.isAuthenticated {
                AuthenticatedShell()
            } else {
                MacLoginView()
            }
        }
    }
}

@MainActor
private struct AuthenticatedShell: View {
    @EnvironmentObject private var appState: MacAppState
    /// Goes up on every tab click, so a tab always opens at its first page.
    @State private var visit = 0
    /// "Open messages" (Siri, Spotlight, Shortcuts) leaves the tab for us here.
    @AppStorage("pending-tab") private var pendingTab = 0

    private func openPendingTab() {
        let sections = MacAppState.AppSection.allCases
        guard pendingTab > 0, pendingTab < sections.count else { return }
        appState.selectedSection = sections[pendingTab]
        visit += 1
        pendingTab = 0
    }

    var body: some View {
        // A floating glass nav bar, the same four tabs as the web and iPhone. Cmd-1 to 4 switch.
        // It sits outside the stack, so it stays when a row opens a page.
        NavigationStack {
            detailView
                .frame(maxWidth: .infinity, maxHeight: .infinity)
        }
        .id(visit)
        .safeAreaInset(edge: .bottom, spacing: 0) { navBar }
        .onAppear { openPendingTab() }
        .onChange(of: pendingTab) { _ in openPendingTab() }
        .toolbar {
            ToolbarItem(placement: .automatic) {
                Button {
                    Task { await appState.refresh() }
                } label: {
                    Image(systemName: "arrow.clockwise")
                }
                .disabled(appState.isLoading)
                .help("Refresh dashboard")
            }
        }
        .overlay(alignment: .top) {
            if let error = appState.errorMessage {
                ErrorBanner(message: error) {
                    appState.errorMessage = nil
                }
                .padding(.top, 8)
            }
        }
    }

    private var navBar: some View {
        HStack(spacing: 4) {
            ForEach(Array(MacAppState.AppSection.allCases.enumerated()), id: \.element) { i, section in
                let on = appState.selectedSection == section
                Button {
                    appState.selectedSection = section
                    visit += 1
                } label: {
                    Label(LocalizedStringKey(section.rawValue), systemImage: section.icon)
                        .font(.body.weight(on ? .semibold : .regular))
                        .foregroundStyle(on ? Color.bcLink : .secondary)
                        .overlay(alignment: .topTrailing) {
                            if section == .messages, appState.unreadMessageCount > 0 {
                                Text("\(appState.unreadMessageCount)")
                                    .font(.caption2.weight(.bold)).monospacedDigit()
                                    .foregroundStyle(.white)
                                    .padding(.horizontal, 4)
                                    .frame(minWidth: 16, minHeight: 16)
                                    .background(.red, in: Capsule())
                                    .offset(x: 12, y: -8)
                                    .accessibilityLabel("\(appState.unreadMessageCount) unread")
                            }
                        }
                        .padding(.horizontal, 16)
                        .frame(height: 40)
                        .background(on ? Color.bcPrimary.opacity(0.12) : .clear, in: Capsule())
                        .contentShape(Capsule())
                }
                .buttonStyle(.plain)
                .accessibilityAddTraits(on ? .isSelected : [])
                .keyboardShortcut(KeyEquivalent(Character(String(i + 1))), modifiers: .command)
            }
        }
        .padding(4)
        .liquidGlass(in: Capsule(), fallback: .thickMaterial)
        .overlay { Capsule().strokeBorder(Color.primary.opacity(0.12)) } // over a card of the same grey it had no edge
        .shadow(color: .black.opacity(0.12), radius: 16, y: 6)
        .padding(.bottom, 16)
    }

    @ViewBuilder
    private var detailView: some View {
        switch appState.selectedSection {
        case .dashboard:
            MacDashboardView()
        case .benefits:
            MacBenefitsView()
        case .messages:
            MacMessagesView()
        case .settings:
            MacSettingsView()
        }
    }
}

@MainActor
private struct ErrorBanner: View {
    let message: String
    let onDismiss: () -> Void

    var body: some View {
        HStack(spacing: 12) {
            Image(systemName: "exclamationmark.triangle.fill")
                .foregroundStyle(.red)
            Text(message)
                .font(.caption)
                .lineLimit(2)
            Spacer(minLength: 8)
            Button("Dismiss", action: onDismiss)
                .font(.caption.weight(.semibold))
        }
        .padding(.horizontal, 16)
        .padding(.vertical, 12)
        .liquidGlass(in: Capsule(), fallback: .ultraThinMaterial)
        .padding(.horizontal)
        .shadow(radius: 8, y: 2)
    }
}
