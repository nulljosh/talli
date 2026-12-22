import SwiftUI

private let whatsNewVersion = Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String ?? "1.0"
private let whatsNewBullets = [
    "Your monthly report, filled in from your money log. On PWD you report any month you earn, and Talli now reminds you",
    "What changed: rates and rules that moved, and what they do to your money. It is under Status, Money tools",
    "Supplements say when your dental money runs out",
    "Home asks once if you are on PWD or income assistance. Change it any time in Settings",
    "Talli no longer keeps your SIN, phone number or PIN, and signing out clears the rest",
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
