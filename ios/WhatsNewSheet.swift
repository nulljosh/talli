import SwiftUI

private let whatsNewVersion = Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String ?? "1.0"
private let whatsNewBullets = [
    "A simpler Home: your payment, what it is made of, and when it lands",
    "A bar in Details shows how much of your yearly earnings limit you have used",
    "Log money in and out under Status, Money in and out",
    "Expenses now come with your tax-time export",
]

@MainActor
struct WhatsNewSheet: View {
    @AppStorage("whats_new_seen_version") private var seenVersion = ""
    @State private var isPresented = false

    var body: some View {
        Color.clear
            .onAppear { isPresented = seenVersion != whatsNewVersion }
            // Swiping it away counts as seen too
            .sheet(isPresented: $isPresented, onDismiss: { seenVersion = whatsNewVersion }) {
                // Half height and scrolling, so the title and the button are always in view, at any text size.
                // It used to measure itself, and iOS 26 kept the first guess and cut the title off.
                ScrollView {
                    VStack(alignment: .leading, spacing: 16) {
                        Text("What's New in \(whatsNewVersion)")
                            .font(.title2.bold())
                            .accessibilityAddTraits(.isHeader)
                        ForEach(whatsNewBullets, id: \.self) { bullet in
                            HStack(alignment: .firstTextBaseline, spacing: 8) {
                                Text("•").accessibilityHidden(true)
                                Text(bullet)
                            }
                            .foregroundStyle(.secondary)
                        }
                    }
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .padding(.horizontal, 24)
                    .padding(.top, 32)
                    .padding(.bottom, 16)
                }
                .scrollBounceBehavior(.basedOnSize)
                .safeAreaInset(edge: .bottom, spacing: 0) {
                    Button("Got it") { isPresented = false }
                        .buttonStyle(SolidCapsuleStyle())
                        .padding(.horizontal, 24)
                        .padding(.vertical, 16)
                }
                .presentationDetents([.medium, .large])
                .presentationBackground(Color(.systemBackground))
            }
    }
}
