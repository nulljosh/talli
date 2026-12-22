import SwiftUI

@main
struct TalliMacApp: App {
    @StateObject private var appState = MacAppState()
    @AppStorage("app_theme") private var rawTheme = "system"
    /// UI tests pick light or dark through the environment; AppleInterfaceStyle does not reach SwiftUI.
    private var theme: String { ProcessInfo.processInfo.environment["UITEST_APPEARANCE"] ?? rawTheme }

    var body: some Scene {
        WindowGroup {
            MacContentView()
                .environmentObject(appState)
                .preferredColorScheme(theme == "dark" ? .dark : theme == "light" ? .light : nil)
                .frame(minWidth: 480, minHeight: 520)
                .onReceive(NotificationCenter.default.publisher(for: NSApplication.didBecomeActiveNotification)) { _ in Task { await appState.syncIfDue() } }
                .task {
                    await appState.bootstrap()
                    guard MacDemo.on, let size = MacDemo.size else { return }
                    try? await Task.sleep(for: .seconds(1)) // until SwiftUI has told the window its smallest size
                    if let w = NSApp.windows.first(where: \.canBecomeMain) { w.setContentSize(size == "wide" ? NSSize(width: 1280, height: 800) : w.contentMinSize) }
                }
        }
        .windowStyle(.titleBar)
        .windowToolbarStyle(.unified)
        .defaultSize(width: 800, height: 760)
        .windowResizability(.contentMinSize)

        MenuBarExtra("Talli", systemImage: "chart.bar.doc.horizontal") {
            MenuBarView()
                .environmentObject(appState)
        }
    }
}
