import SwiftUI

// The place in the icon: a sky with the North Shore hills at the foot. Dawn in light mode, night in dark.
// Shared by the app, its widgets and the Watch (see project.yml); the hills live in Scene.xcassets.
// Text on it is white, and sits on the dark top or on the ground, never on the bright band between.
struct SkyScene: View {
    @Environment(\.colorScheme) private var scheme
    /// How much of the height the hills take.
    var hills: CGFloat = 0.34

    var body: some View {
        GeometryReader { geo in
            LinearGradient(stops: scheme == .dark ? Self.night : Self.dawn, startPoint: .top, endPoint: .bottom)
                .overlay(alignment: .bottom) { Hills(width: geo.size.width, height: geo.size.height * hills) }
        }
        .accessibilityHidden(true)
    }

    private static let dawn: [Gradient.Stop] = [.init(color: rgb(0x1A4C9C), location: 0), .init(color: rgb(0x2F74C8), location: 0.5), .init(color: rgb(0x8FC4F2), location: 0.8)]
    private static let night: [Gradient.Stop] = [.init(color: rgb(0x050E22), location: 0), .init(color: rgb(0x0F2C5E), location: 0.5), .init(color: rgb(0x1F4A8C), location: 0.8)]

    /// Gold means counted: a cheque that landed, the part of a limit already used. Never a button.
    static let gold = rgb(0xFFBC2F)

    private static func rgb(_ hex: Int) -> Color {
        Color(red: Double(hex >> 16) / 255, green: Double(hex >> 8 & 0xFF) / 255, blue: Double(hex & 0xFF) / 255)
    }
}

/// Only the hills, clear above, to stand at the foot of a screen that keeps its own background.
struct Hills: View {
    let width: CGFloat
    let height: CGFloat

    var body: some View {
        Image("HomeHills")
            .resizable()
            .scaledToFill()
            .frame(width: width, height: height, alignment: .bottom)
            .clipped()
            .accessibilityHidden(true)
    }
}
