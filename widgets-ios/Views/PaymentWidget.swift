import WidgetKit
import SwiftUI

struct PaymentWidget: Widget {
    let kind = "PaymentWidget"

    var body: some WidgetConfiguration {
        StaticConfiguration(kind: kind, provider: PaymentProvider()) { entry in
            PaymentWidgetView(entry: entry)
                .containerBackground(for: .widget) { SkyScene(hills: 0.6) }
        }
        .configurationDisplayName("Next Payment")
        .description("Countdown to your next payment.")
        .supportedFamilies([.systemSmall, .systemMedium, .systemLarge, .accessoryCircular, .accessoryRectangular, .accessoryInline])
    }
}

struct PaymentWidgetView: View {
    @Environment(\.widgetFamily) var family
    let entry: PaymentEntry

    var body: some View {
        switch family {
        case .accessoryCircular:
            accessoryCircularView
        case .accessoryRectangular:
            accessoryRectangularView
        case .accessoryInline:
            accessoryInlineView
        case .systemLarge:
            scene(amount: 64)
        case .systemMedium:
            scene(amount: 44)
        default:
            scene(amount: 30)
        }
    }

    // MARK: - Lock Screen

    private var accessoryCircularView: some View {
        VStack(spacing: 2) {
            Image(systemName: "dollarsign.circle")
                .font(.caption)
            Text("\(entry.daysUntil)")
                .font(.title2.bold().monospacedDigit())
            Text("days")
                .font(.system(size: 8))
        }
    }

    private var accessoryRectangularView: some View {
        VStack(alignment: .leading, spacing: 2) {
            Text("Next payment").font(.caption2).foregroundStyle(.secondary)
            Text(entry.amount).font(.title3.weight(.semibold).monospacedDigit())
            Text("\(entry.nextDate), \(entry.daysUntil)d").font(.caption2)
        }
    }

    private var accessoryInlineView: some View {
        HStack(spacing: 4) {
            Image(systemName: "calendar")
            Text("\(entry.nextDate), \(entry.daysUntil)d")
        }
    }

    // MARK: - Home Screen

    /// The amount in the sky, the day on the ground: the app's Home in one square.
    private func scene(amount size: CGFloat) -> some View {
        VStack(alignment: .leading, spacing: 2) {
            Text("Next payment")
                .font(.caption.weight(.medium))
                .opacity(0.9)
            Text(entry.amount.replacingOccurrences(of: ".00", with: ""))
                .font(.system(size: size, weight: .bold, design: .rounded).monospacedDigit())
                .lineLimit(1)
                .minimumScaleFactor(0.5)

            Spacer(minLength: 0)

            ViewThatFits(in: .horizontal) {
                HStack(alignment: .firstTextBaseline) { day; Spacer(minLength: 8); countdown }
                VStack(alignment: .leading, spacing: 0) { countdown; day }
            }
        }
        .foregroundStyle(.white)
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
        .redacted(reason: entry.isPlaceholder ? .placeholder : [])
        .accessibilityElement(children: .combine)
    }

    private var day: some View {
        Text(entry.nextDate).font(.subheadline)
    }

    private var countdown: some View {
        Group {
            switch entry.daysUntil {
            case ...0: Text("Today")
            case 1: Text("Tomorrow")
            default: Text("in \(entry.daysUntil) days")
            }
        }
        .font(.subheadline.weight(.semibold))
    }
}
