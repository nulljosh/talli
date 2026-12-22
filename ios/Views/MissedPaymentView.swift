import SwiftUI
import UserNotifications

// Missed-payment alert, shared by iPhone and Mac. The cheque date, the likely
// cause and the script come from src/programs/missed.js via /api/missed-payment.
struct MissedPayment: Codable, Sendable {
    struct Missed: Codable, Sendable {
        let due: String
        let month: String
        let daysLate: Int
        let cause: String?
        let steps: [String]
        let say: String
        let phone: String
        let link: String
    }
    struct Watch: Codable, Sendable {
        let date: String
        let month: String
        let fireOn: String
    }
    let missed: Missed?
    let watch: [Watch]
}

private let isoDay: DateFormatter = {
    let f = DateFormatter()
    f.locale = Locale(identifier: "en_US_POSIX")
    f.dateFormat = "yyyy-MM-dd"
    return f
}()

/// 10am the day after each of the next two cheques, asking whether it arrived.
/// Marking the cheque received cancels that month's reminder.
enum MissedPaymentReminders {
    private static let prefix = "talli.missed."

    static func schedule(_ watch: [MissedPayment.Watch], now: Date = Date()) async {
        let center = UNUserNotificationCenter.current()
        let pending = await center.pendingNotificationRequests()
        center.removePendingNotificationRequests(withIdentifiers: pending.map(\.identifier).filter { $0.hasPrefix(prefix) })
        guard await center.notificationSettings().authorizationStatus == .authorized else { return }
        for w in watch {
            guard let day = isoDay.date(from: w.fireOn) else { continue }
            var parts = Calendar.current.dateComponents([.year, .month, .day], from: day)
            parts.hour = 10
            guard let fire = Calendar.current.date(from: parts), fire > now else { continue }
            let content = UNMutableNotificationContent()
            content.title = "Has your cheque arrived?"
            content.body = "It was due yesterday and is not marked received. Open Talli for what to say if it is missing."
            content.sound = .default
            let trigger = UNCalendarNotificationTrigger(dateMatching: Calendar.current.dateComponents([.year, .month, .day, .hour, .minute], from: fire), repeats: false)
            try? await center.add(UNNotificationRequest(identifier: prefix + w.month, content: content, trigger: trigger))
        }
    }

    static func cancel(month: String) {
        UNUserNotificationCenter.current().removePendingNotificationRequests(withIdentifiers: [prefix + month])
    }
}

/// Puts the late-cheque card above a view, 16 points apart. The view carries the .task: an empty view never appears, so a
/// card that waits for its own data on its own would never load it.
@MainActor
private struct LateCheque: ViewModifier {
    let fetch: () async throws -> MissedPayment
    /// Marks the cheque for this month key (YYYY-MM) as received.
    let arrived: (_ month: String) async -> Void
    /// True while the card is up, so Home can drop its own "Paid yet?".
    let showing: Binding<Bool>

    @State private var data: MissedPayment?
    @State private var open = false

    func body(content: Content) -> some View {
        VStack(spacing: 16) {
            if let m = data?.missed { card(m) }
            content
        }
        .task { await load() }
    }

    private func load() async {
        guard let d = try? await fetch() else { return }
        data = d
        showing.wrappedValue = d.missed != nil
        await MissedPaymentReminders.schedule(d.watch)
    }

    /// The deep Talli blue, written out because the Mac app has its own theme file.
    private let action = Color(red: 47 / 255, green: 111 / 255, blue: 176 / 255)

    /// The same card as the payment below it: actions are blue, and nothing is orange (it read as beige).
    private var cardFill: Color {
        #if canImport(UIKit)
        Color(.secondarySystemGroupedBackground)
        #else
        Color(nsColor: .controlBackgroundColor)
        #endif
    }

    private func card(_ m: MissedPayment.Missed) -> some View {
        let due = isoDay.date(from: m.due)?.formatted(.dateTime.month(.wide).day()) ?? m.due
        return VStack(alignment: .leading, spacing: 10) {
            Text("Has your cheque arrived?").font(.headline)
            Text("It was due \(due)\(m.daysLate > 1 ? ", \(m.daysLate) days ago" : ""). You have not marked it received.").font(.footnote)
            HStack {
                Button("It arrived") {
                    Task {
                        await arrived(m.month)
                        MissedPaymentReminders.cancel(month: m.month)
                        await load()
                    }
                }
                .buttonStyle(.borderedProminent).tint(action)
                Button(open ? "Hide" : "Still missing") { withAnimation(.easeOut(duration: 0.2)) { open.toggle() } }
                    .buttonStyle(.bordered)
            }
            if open {
                VStack(alignment: .leading, spacing: 8) {
                    if let cause = m.cause {
                        Text(cause).font(.footnote)
                            .padding(10)
                            .frame(maxWidth: .infinity, alignment: .leading)
                            .background(RoundedRectangle(cornerRadius: 8, style: .continuous).fill(Color.secondary.opacity(0.12)))
                    }
                    ForEach(Array(m.steps.enumerated()), id: \.offset) { i, s in
                        Text("\(i + 1). \(s)").font(.footnote).foregroundStyle(.secondary)
                    }
                    VStack(alignment: .leading, spacing: 4) {
                        Text("WHAT TO SAY").font(.system(.caption2, weight: .bold)).foregroundStyle(.secondary).ltrTracking(1)
                        Text(m.say).font(.footnote).textSelection(.enabled)
                    }
                    .padding(10)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .background(RoundedRectangle(cornerRadius: 8, style: .continuous).strokeBorder(Color.secondary.opacity(0.25)))
                    HStack {
                        if let tel = URL(string: "tel:" + m.phone.filter { !$0.isWhitespace }) { Link("Call \(m.phone)", destination: tel).buttonStyle(.borderedProminent).tint(action) }
                        if let url = URL(string: m.link) { Link("My Self Serve", destination: url).buttonStyle(.bordered) }
                    }
                    .font(.footnote)
                }
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(20)
        .background(RoundedRectangle(cornerRadius: 20, style: .continuous).fill(cardFill))
    }
}

extension View {
    func lateCheque(fetch: @escaping () async throws -> MissedPayment, arrived: @escaping (_ month: String) async -> Void, showing: Binding<Bool>) -> some View {
        modifier(LateCheque(fetch: fetch, arrived: arrived, showing: showing))
    }
}

/// The old way in, for iPhone Home until it uses `.lateCheque` on its payment card.
@MainActor
struct MissedPaymentView: View {
    let fetch: () async throws -> MissedPayment
    let arrived: (_ month: String) async -> Void
    var showing: Binding<Bool> = .constant(false)

    var body: some View { EmptyView().lateCheque(fetch: fetch, arrived: arrived, showing: showing) }
}
