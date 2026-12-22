import WidgetKit
import SwiftUI

struct MacMessagesWidget: Widget {
    let kind = "MacMessagesWidget"

    var body: some WidgetConfiguration {
        StaticConfiguration(kind: kind, provider: MacMessagesProvider()) { entry in
            MacMessagesWidgetView(entry: entry).widgetBackground()
        }
        .configurationDisplayName("Messages")
        .description("Unread messages and service requests from BC Self-Serve.")
        .supportedFamilies([.systemSmall, .systemMedium])
    }
}

struct MacMessagesWidgetView: View {
    @Environment(\.widgetFamily) var family
    let entry: MacMessagesEntry

    var body: some View { layout(family) }

    @ViewBuilder func layout(_ family: WidgetFamily) -> some View {
        switch family {
        case .systemSmall:
            smallView
        case .systemMedium:
            mediumView
        default:
            smallView
        }
    }

    // MARK: - Small

    private var smallView: some View {
        VStack(alignment: .leading, spacing: 6) {
            HStack {
                Image(systemName: "envelope.fill")
                    .foregroundStyle(Color.talliAccent)
                Text("Messages")
                    .font(.caption.bold())
                    .foregroundStyle(.secondary)
            }

            Spacer()

            HStack(alignment: .firstTextBaseline, spacing: 2) {
                Text("\(entry.unreadCount)")
                    .font(.system(size: 36, weight: .bold, design: .rounded).monospacedDigit())
                    .foregroundStyle(entry.unreadCount > 0 ? Color.talliAccent : .secondary)
                Text("msgs")
                    .font(.caption)
                    .foregroundStyle(.secondary)
            }

            if entry.hasNotifications {
                HStack(spacing: 4) {
                    Circle()
                        .fill(Color.talliAccent)
                        .frame(width: 6, height: 6)
                    Text("New notification")
                        .font(.system(size: 10))
                        .foregroundStyle(.secondary)
                }
            }

            Spacer()
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .redacted(reason: entry.isPlaceholder ? .placeholder : [])
    }

    // MARK: - Medium

    private var mediumView: some View {
        HStack {
            VStack(alignment: .leading, spacing: 6) {
                HStack {
                    Image(systemName: "envelope.fill")
                        .foregroundStyle(Color.talliAccent)
                    Text("Messages")
                        .font(.caption.bold())
                        .foregroundStyle(.secondary)
                    Spacer()
                    Text(entry.date, style: .time)
                        .font(.system(size: 9))
                        .foregroundStyle(.secondary)
                }

                Spacer()

                countItem("Messages", entry.unreadCount, icon: "envelope.fill")
                countItem("Requests", entry.requestCount, icon: "doc.text.fill")

                if entry.hasNotifications {
                    HStack(spacing: 4) {
                        Circle()
                            .fill(Color.talliAccent)
                            .frame(width: 6, height: 6)
                        Text("You have a new notification")
                            .font(.system(size: 10))
                            .foregroundStyle(.secondary)
                    }
                }

                Spacer()
            }

            Spacer()

            VStack(spacing: 4) {
                let total = entry.unreadCount + entry.requestCount
                Text("\(total)")
                    .font(.system(size: 44, weight: .bold, design: .rounded).monospacedDigit())
                    .foregroundStyle(total > 0 ? Color.talliAccent : .secondary)
                Text("total items")
                    .font(.caption)
                    .foregroundStyle(.secondary)
            }
            .frame(width: 90)
        }
        .redacted(reason: entry.isPlaceholder ? .placeholder : [])
    }

    // MARK: - Helpers

    private func countItem(_ label: String, _ count: Int, icon: String) -> some View {
        HStack(spacing: 6) {
            Image(systemName: icon)
                .font(.system(size: 10))
                .foregroundStyle(Color.talliAccent)
            Text(label)
                .font(.system(size: 11, weight: .semibold))
                .foregroundStyle(.secondary)
            Text("\(count)")
                .font(.caption.bold().monospacedDigit())
        }
    }
}

// MARK: - Colour

extension Color {
    /// The one accent: brand blue on dark, its deep shade on light, so text in it reads at 4.5:1 either way.
    static let talliAccent = Color(nsColor: NSColor(name: nil) {
        $0.bestMatch(from: [.aqua, .darkAqua]) == .darkAqua
            ? NSColor(srgbRed: 0x5B / 255, green: 0x9B / 255, blue: 0xD5 / 255, alpha: 1)
            : NSColor(srgbRed: 0x2F / 255, green: 0x6F / 255, blue: 0xB0 / 255, alpha: 1)
    })
}

private extension View {
    /// macOS 14 wants a container background; macOS 13 draws its own (the app runs on Ventura too).
    @ViewBuilder func widgetBackground() -> some View {
        if #available(macOS 14.0, *) { containerBackground(.fill.tertiary, for: .widget) } else { padding() }
    }
}
