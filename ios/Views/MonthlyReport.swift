import SwiftUI

/// The monthly report for people on income assistance. They file it themselves in My Self Serve:
/// only they know what they earned, and Talli never needs their SIN or PIN. Shared with the Mac app.
enum MonthlyReport {
    static let url = URL(string: "https://myselfserve.gov.bc.ca/Auth/MonthlyReports")!
}

/// On Home from the 1st to the 5th until it is marked filed. The screen puts its own card behind it.
struct MonthlyReportCard: View {
    let filed: () async -> Void
    @State private var saving = false

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            VStack(alignment: .leading, spacing: 4) {
                Text("Your monthly report is due")
                    .font(.headline)
                Text("File it in My Self Serve by the 5th, or the next cheque can be held.")
                    .font(.subheadline)
                    .foregroundStyle(.secondary)
                    .fixedSize(horizontal: false, vertical: true)
            }
            ViewThatFits(in: .horizontal) {
                HStack(spacing: 8) { buttons }
                VStack(alignment: .leading, spacing: 8) { buttons }
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(20)
    }

    @ViewBuilder private var buttons: some View {
        Link("Open the report", destination: MonthlyReport.url)
            .buttonStyle(.bordered)
            .controlSize(.large)
        Button("I filed it") {
            saving = true
            Task { await filed(); saving = false }
        }
        .buttonStyle(.bordered)
        .controlSize(.large)
        .disabled(saving)
    }
}
