import SwiftUI

@MainActor
struct StatusView: View {
    @Environment(AppState.self) private var appState

    var body: some View {
        BenefitsView()
            .toolbar {
                if appState.assistance == .income {
                    ToolbarItem(placement: .topBarTrailing) {
                        Link("Report", destination: MonthlyReport.url)
                    }
                }
            }
    }
}
