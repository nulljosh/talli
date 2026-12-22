import SwiftUI

// One accent, the same Talli blue the web uses (#5B9BD5), and the same cool greys as iPhone's grouped pages.
extension Color {
    static let bcPrimary = Color(nsColor: NSColor(hex: 0x5B9BD5))
    /// Brand blue for fills under white text (4.5:1).
    static let bcDeep = Color(nsColor: NSColor(hex: 0x2F6FB0))
    /// Blue text: deep on light, brand on dark, so it reads at 4.5:1 either way.
    static let bcLink = Color(nsColor: NSColor(light: 0x2F6FB0, dark: 0x5B9BD5))
    /// The check on gold.
    static let talliGround = Color(nsColor: NSColor(hex: 0x0A2850))
    static let macPage = Color(nsColor: NSColor(light: 0xF2F2F7, dark: 0x1C1C1E))
    static let macCard = Color(nsColor: NSColor(light: 0xFFFFFF, dark: 0x2C2C2E))
}

private extension NSColor {
    convenience init(hex: Int) {
        self.init(srgbRed: CGFloat(hex >> 16 & 0xFF) / 255, green: CGFloat(hex >> 8 & 0xFF) / 255, blue: CGFloat(hex & 0xFF) / 255, alpha: 1)
    }

    convenience init(light: Int, dark: Int) {
        self.init(name: nil) { NSColor(hex: $0.bestMatch(from: [.aqua, .darkAqua]) == .darkAqua ? dark : light) }
    }
}

/// The small text styles are 10 and 11 points on a Mac, too small to read across a desk. The pages shared with iPhone use
/// them for real content, so inside this app they are a size up. Swift picks these over SwiftUI's own.
extension Font {
    static let subheadline = Font.system(size: 13)
    static let footnote = Font.system(size: 12)
    static let caption = Font.system(size: 11)
}

/// Every page: one centred column on the grouped grey, the same width on every tab. Home stands in the icon's hills.
@MainActor
struct MacPage<Content: View>: View {
    var hills = false
    @ViewBuilder let content: Content

    /// Ventura doesn't pass the tab bar's inset through the navigation stack, so the last row would stay under the bar.
    private var underBar: CGFloat { if #available(macOS 14, *) { 0 } else { 72 } }

    var body: some View {
        ScrollView {
            content
                .frame(maxWidth: 600)
                .padding(.horizontal, 20)
                .padding(.vertical, 24)
                .padding(.bottom, underBar)
                .frame(maxWidth: .infinity)
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .top)
        .background {
            Color.macPage
                .overlay {
                    if hills {
                        GeometryReader { geo in
                            Hills(width: geo.size.width, height: max(220, geo.size.width * 0.35))
                                .frame(maxHeight: .infinity, alignment: .bottom)
                        }
                    }
                }
                .ignoresSafeArea()
        }
    }
}

/// One row in a card: a symbol, what it is, and what is on the right. The same height on every tab.
@MainActor
struct MacRow<Trailing: View>: View {
    let title: Text
    let symbol: String
    /// Ticked off: a dark check on gold.
    var counted = false
    @ViewBuilder let trailing: Trailing

    var body: some View {
        HStack(spacing: 12) {
            Image(systemName: symbol)
                .font(.title2)
                .symbolRenderingMode(counted ? .palette : .monochrome)
                .foregroundStyle(counted ? Color.talliGround : .bcPrimary, SkyScene.gold)
                .frame(width: 24)
                .accessibilityHidden(true)
            title
            Spacer(minLength: 12)
            trailing
        }
        .font(.title3)
        .padding(.horizontal, 20)
        .frame(minHeight: 48)
        .contentShape(Rectangle())
    }
}

/// The line between two rows. It starts where the titles do.
struct MacRowLine: View {
    var body: some View { Divider().padding(.leading, 56) }
}

/// A row that opens a page.
@MainActor
struct MacPageLink<Page: View>: View {
    let title: LocalizedStringKey
    let symbol: String
    @ViewBuilder let page: Page

    var body: some View {
        NavigationLink {
            MacPage { page }.navigationTitle(title)
        } label: {
            MacRow(title: Text(title), symbol: symbol) {
                Image(systemName: "chevron.right")
                    .font(.body.weight(.semibold))
                    .foregroundStyle(.tertiary)
                    .accessibilityHidden(true)
            }
        }
        .buttonStyle(.plain)
    }
}

extension View {
    /// A solid card, one radius (20) everywhere, no edge and no shadow.
    func macCard(padding: CGFloat = 20) -> some View {
        frame(maxWidth: .infinity, alignment: .leading)
            .padding(padding)
            .background(Color.macCard, in: RoundedRectangle(cornerRadius: 20, style: .continuous))
    }
}
