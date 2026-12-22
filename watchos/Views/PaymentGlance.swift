import SwiftUI

struct PaymentGlance: View {
    @State private var summary: TalliSummary?
    @State private var isLoading = true

    private var daysUntilPayment: Int? {
        guard let summary else { return nil }
        let formatter = DateFormatter()
        formatter.dateFormat = "yyyy-MM-dd"
        guard let payDate = formatter.date(from: summary.nextDate) else { return nil }
        let calendar = Calendar.current
        let start = calendar.startOfDay(for: Date())
        let end = calendar.startOfDay(for: payDate)
        return calendar.dateComponents([.day], from: start, to: end).day
    }

    private var isFilingWindow: Bool {
        summary != nil && !(summary?.pwdApproved ?? false) && Calendar.current.component(.day, from: Date()) <= 5
    }

    private var formattedDate: String {
        guard let summary else { return "--" }
        let formatter = DateFormatter()
        formatter.dateFormat = "yyyy-MM-dd"
        guard let date = formatter.date(from: summary.nextDate) else { return summary.nextDate }
        let display = DateFormatter()
        display.dateFormat = "MMM d"
        return display.string(from: date)
    }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 4) {
                if isFilingWindow {
                    Text("Report window open")
                        .font(.caption2.weight(.semibold))
                        .foregroundStyle(Color.bcAccent)
                }

                Text("Next payment")
                    .font(.caption)
                    .opacity(0.9)

                if isLoading {
                    ProgressView()
                        .frame(maxWidth: .infinity)
                } else if let summary {
                    Text(summary.paymentAmount.replacingOccurrences(of: ".00", with: ""))
                        .font(.system(.largeTitle, design: .rounded).bold())
                        .lineLimit(1)
                        .minimumScaleFactor(0.5)

                    if let days = daysUntilPayment {
                        Text(days == 0 ? "Today" : days == 1 ? "Tomorrow" : "in \(days) days")
                            .font(.headline)
                    }

                    Text(formattedDate)
                        .font(.subheadline)
                        .opacity(0.9)
                } else {
                    Text(WatchAPI.shared.apiToken.isEmpty ? "Open Talli on your iPhone to sign in" : "No data")
                        .font(.subheadline)
                }
            }
            .foregroundStyle(.white)
            .frame(maxWidth: .infinity, alignment: .leading)
            .padding(.horizontal, 8)
        }
        .containerBackground(for: .tabView) { SkyScene(hills: 0.55) }
        .onReceive(NotificationCenter.default.publisher(for: .talliTokenChanged)) { _ in
            Task { await loadData() }
        }
        .task {
            await loadData()
        }
    }

    private func loadData() async {
        if CommandLine.arguments.contains("UITEST_SNAPSHOT") {
            let day = Calendar.current.date(byAdding: .day, value: 29, to: Date())!.formatted(Date.ISO8601FormatStyle(timeZone: .current).year().month().day())
            summary = TalliSummary(paymentAmount: "$1,750.00", nextDate: day, messages: [])
            isLoading = false
            return
        }
        summary = WatchAPI.shared.cachedSummary()   // nil after a sign-out on the phone
        if summary != nil { isLoading = false }
        // No phone and no network: the date still comes from the published schedule, and a cached date
        // that has passed rolls forward to the next one. The amount stays the last one we saw.
        if let next = PaySchedule.next(), summary == nil || summary!.nextDate < next {
            summary = TalliSummary(paymentAmount: summary?.paymentAmount ?? "--", nextDate: next,
                                   messages: summary?.messages ?? [], pwdApproved: summary?.pwdApproved ?? false)
        }
        let token = WatchAPI.shared.apiToken
        guard !token.isEmpty else {
            isLoading = false
            return
        }
        do {
            summary = try await WatchAPI.shared.fetchSummary(token: token)
        } catch {
            // Keep cached data on failure
        }
        isLoading = false
    }
}

extension Color {
    static let bcBlue = Color(red: 0x5B/255, green: 0x9B/255, blue: 0xD5/255)
    static let bcAccent = Color(red: 0x8F/255, green: 0xC4/255, blue: 0xF2/255)
}
