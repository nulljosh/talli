import WidgetKit
import SwiftUI

struct MacPaymentWidget: Widget {
    let kind = "MacPaymentWidget"

    var body: some WidgetConfiguration {
        StaticConfiguration(kind: kind, provider: MacPaymentProvider()) { entry in
            MacPaymentWidgetView(entry: entry).skyBackground()
        }
        .configurationDisplayName("Next Payment")
        .description("Countdown to your next payment.")
        .supportedFamilies([.systemSmall, .systemMedium, .systemLarge])
    }
}

/// The amount in the sky, the day on the ground: the app's Home in one square. The same widget as iPhone's.
struct MacPaymentWidgetView: View {
    @Environment(\.widgetFamily) var family
    let entry: MacPaymentEntry

    var body: some View { layout(family) }

    func layout(_ family: WidgetFamily) -> some View {
        let amountSize: CGFloat = family == .systemLarge ? 64 : family == .systemMedium ? 44 : 30
        return VStack(alignment: .leading, spacing: 2) {
            Text("Next payment")
                .font(.body.weight(.medium))
                .opacity(0.9)
            Text(entry.amount.replacingOccurrences(of: ".00", with: ""))
                .font(.system(size: amountSize, weight: .bold, design: .rounded).monospacedDigit())
                .lineLimit(1)
                .minimumScaleFactor(0.5)

            Spacer(minLength: 0)

            ViewThatFits(in: .horizontal) {
                HStack(alignment: .firstTextBaseline) { day; Spacer(minLength: 8); countdown }
                VStack(alignment: .leading, spacing: 0) { countdown; day }
            }
            .font(.title3)
        }
        .foregroundStyle(.white)
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
        .redacted(reason: entry.isPlaceholder ? .placeholder : [])
        .accessibilityElement(children: .combine)
    }

    private var day: some View { Text(entry.nextDate) }

    /// Nothing when next year's paydays are not out yet; the date shows "--" then.
    @ViewBuilder private var countdown: some View {
        if entry.nextDate != "--" {
            Group {
                switch entry.daysUntil {
                case ...0: Text("Today")
                case 1: Text("Tomorrow")
                default: Text("in \(entry.daysUntil) days")
                }
            }
            .fontWeight(.semibold)
        }
    }
}

private extension View {
    /// macOS 14 wants a container background; macOS 13 draws its own (the app runs on Ventura too).
    @ViewBuilder func skyBackground() -> some View {
        if #available(macOS 14.0, *) {
            containerBackground(for: .widget) { SkyScene(hills: 0.6) }
        } else {
            padding().background(SkyScene(hills: 0.6))
        }
    }
}
