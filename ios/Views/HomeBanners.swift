import SwiftUI

// The thin banners above the Home amount: offline, stale sync, the reporting window and a filed report.

@MainActor
struct OfflineBanner: View {
    var body: some View {
        HStack {
            Text("Offline").font(.caption.weight(.semibold))
            Spacer()
            Text("Showing last saved data").font(.caption).foregroundStyle(.secondary)
        }
        .padding(12)
        .background(.ultraThinMaterial, in: RoundedRectangle(cornerRadius: 20, style: .continuous))
    }
}

@MainActor
struct StaleSyncBanner: View {
    @Environment(AppState.self) private var appState

    var body: some View {
        HStack {
            VStack(alignment: .leading, spacing: 2) {
                Text("Can't reach My Self Serve").font(.subheadline.weight(.semibold))
                if let date = appState.lastSyncDate {
                    Text("Showing \(date.formatted(.dateTime.month(.wide).day()))").font(.caption).foregroundStyle(.secondary)
                }
            }
            Spacer()
            Button("Try again") { Task { await appState.refreshDashboard() } }
                .font(.subheadline.weight(.semibold))
                .frame(minHeight: 44)
        }
        .padding(12)
        .background(.ultraThinMaterial, in: RoundedRectangle(cornerRadius: 20, style: .continuous))
    }
}

@MainActor
struct ReportFiledBanner: View {
    var body: some View {
        HStack(spacing: 10) {
            Image(systemName: "checkmark.circle.fill")
                .symbolRenderingMode(.palette)
                .foregroundStyle(Color.talliGround, SkyScene.gold)
            Text("Report filed this month")
                .font(.subheadline)
            Spacer()
        }
        .padding(16)
        .background(Color(.secondarySystemGroupedBackground), in: RoundedRectangle(cornerRadius: 20, style: .continuous))
    }
}

#Preview {
    ContentView()
        .environment(AppState())
}
