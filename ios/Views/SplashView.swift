import SwiftUI

@MainActor
struct SplashView: View {
    @ScaledMetric(relativeTo: .largeTitle) private var titleSize: CGFloat = 44

    var body: some View {
        VStack(spacing: 20) {
            // Sized against the container rather than a fixed 88pt so the mark
            // actually fills the screen instead of floating in the middle third.
            Image("LaunchIcon")
                .resizable()
                .scaledToFit()
                .containerRelativeFrame(.horizontal) { width, _ in width * 0.42 }

            Text("Talli")
                .font(.system(size: titleSize, weight: .bold))

            Text("Your benefits. No bureaucracy.")
                .font(.body)
                .multilineTextAlignment(.center)
                .containerRelativeFrame(.horizontal) { width, _ in width * 0.8 }
        }
        .foregroundStyle(.white)
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .background(SkyScene().ignoresSafeArea())
    }
}

#Preview {
    SplashView()
}
