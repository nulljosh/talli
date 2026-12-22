import SwiftUI
import WidgetKit

// Draws the Mac widgets to pictures, on made-up numbers, with no window: ci-widgets <out folder>
// Built with the widget sources and run from a bundle that has their images; see ci-shots.sh.
@main
@MainActor
struct WidgetPictures {
    static let out = URL(fileURLWithPath: CommandLine.arguments[1])
    static let sizes: [(WidgetFamily, String, CGSize)] = [
        (.systemSmall, "small", CGSize(width: 170, height: 170)),
        (.systemMedium, "medium", CGSize(width: 364, height: 170)),
        (.systemLarge, "large", CGSize(width: 364, height: 382)),
    ]

    static func main() {
        let payment = MacPaymentEntry(date: .now, amount: "$1,750.00", nextDate: "Jan 20", daysUntil: 29, isPlaceholder: false)
        let benefits = MacBenefitsEntry(date: .now, paymentAmount: "$1,750.00", supportAmount: "$1,050.00", shelterAmount: "$500.00", monthlyIncome: "$1,750", lastUpdated: "5 min. ago", isPlaceholder: false)
        let messages = MacMessagesEntry(date: .now, unreadCount: 2, requestCount: 1, hasNotifications: true, isPlaceholder: false)
        for scheme in [ColorScheme.light, .dark] {
            for (family, name, size) in sizes {
                draw("payment-\(name)", size, scheme, MacPaymentWidgetView(entry: payment).layout(family)) { SkyScene(hills: 0.6) }
                draw("benefits-\(name)", size, scheme, MacBenefitsWidgetView(entry: benefits).layout(family)) { Color(nsColor: .windowBackgroundColor) }
                if family != .systemLarge { draw("messages-\(name)", size, scheme, MacMessagesWidgetView(entry: messages).layout(family)) { Color(nsColor: .windowBackgroundColor) } }
            }
        }
    }

    static func draw(_ name: String, _ size: CGSize, _ scheme: ColorScheme, _ view: some View, @ViewBuilder background: () -> some View) {
        let look = scheme == .dark ? "dark" : "light"
        let renderer = ImageRenderer(content: view
            .padding(16)
            .frame(width: size.width, height: size.height)
            .background(background())
            .clipShape(RoundedRectangle(cornerRadius: 20, style: .continuous))
            .environment(\.colorScheme, scheme))
        renderer.scale = 2
        var picture: CGImage?
        NSAppearance(named: scheme == .dark ? .darkAqua : .aqua)?.performAsCurrentDrawingAppearance { picture = renderer.cgImage }
        guard let picture, let png = NSBitmapImageRep(cgImage: picture).representation(using: .png, properties: [:]) else { print("QA FAIL widget \(name) \(look)"); return }
        try? png.write(to: out.appendingPathComponent("widget-\(name)-\(look).png"))
        print("QA PASS widget \(name) \(look)")
    }
}
