import SwiftUI

@MainActor
struct MacLoginView: View {
    @EnvironmentObject private var appState: MacAppState
    @State private var username = ""
    @State private var password = ""
    @State private var showFederal = false
    @State private var showProvince = false

    private var canSignIn: Bool { !username.isEmpty && !password.isEmpty && !appState.isLoading }

    private func signIn() {
        guard canSignIn else { return }
        Task { await appState.login(username: username, password: password) }
    }

    /// The landing's hero: the icon and one line in the sky, the fields in one card standing in the hills.
    var body: some View {
        GeometryReader { geo in
            ScrollView {
                VStack(spacing: 24) {
                    VStack(spacing: 8) {
                        Image(nsImage: NSApp.applicationIconImage)
                            .resizable()
                            .frame(width: 96, height: 96)
                            .accessibilityHidden(true)
                        Text("See your next cheque.")
                            .font(.largeTitle.bold())
                        Text("Sign in with your BCeID.")
                            .font(.title3)
                    }
                    .foregroundStyle(.white)
                    .multilineTextAlignment(.center)

                    card
                }
                .padding(20)
                .padding(.bottom, 24) // a little above the middle, so the hills show under the card
                .frame(maxWidth: .infinity, minHeight: geo.size.height)
            }
        }
        .background { SkyScene(hills: 0.45).ignoresSafeArea() }
        .modifier(SkyTitleBar())
        .sheet(isPresented: $showFederal) {
            NavigationStack {
                ScrollView { BenefitFinderView { try await MacAPIClient.shared.federalFinder(answers: $0) }.frame(maxWidth: 680).padding(24) }
                    .navigationTitle("Federal benefits")
                    .toolbar { Button("Done") { showFederal = false } }
            }
            .frame(minWidth: 520, minHeight: 600)
        }
        .sheet(isPresented: $showProvince) {
            NavigationStack {
                ScrollView { ProvinceView { try await MacAPIClient.shared.provinces() }.frame(maxWidth: 680).padding(24) }
                    .navigationTitle("Outside BC")
                    .toolbar { Button("Done") { showProvince = false } }
            }
            .frame(minWidth: 520, minHeight: 600)
        }
    }

    private var card: some View {
        VStack(spacing: 16) {
            VStack(spacing: 12) {
                TextField("Username", text: $username)
                SecureField("Password", text: $password)
                    .onSubmit { signIn() }
                Button(action: signIn) {
                    HStack(spacing: 8) {
                        if appState.isLoading { ProgressView().controlSize(.small) }
                        Text("Sign In").fontWeight(.semibold)
                    }
                    .frame(maxWidth: .infinity)
                }
                .buttonStyle(.borderedProminent)
                .tint(Color.bcDeep)
                .disabled(!canSignIn)
            }
            .textFieldStyle(.roundedBorder)
            .controlSize(.large)

            if let error = appState.errorMessage {
                Text(error)
                    .foregroundStyle(.red)
                    .multilineTextAlignment(.center)
                    .fixedSize(horizontal: false, vertical: true)
            }

            VStack(spacing: 8) {
                Button("Federal benefits, no account needed") { showFederal = true }
                Button("Alberta or Ontario? See your rules") { showProvince = true }
            }
            .buttonStyle(.plain)
            .foregroundStyle(Color.bcLink)
        }
        .macCard()
        .frame(width: 320)
    }
}

/// The sky runs up behind the title bar, with no dark title on it.
private struct SkyTitleBar: ViewModifier {
    @ViewBuilder func body(content: Content) -> some View {
        let clear = content.toolbarBackground(.hidden, for: .windowToolbar)
        #if compiler(>=6.0)
        if #available(macOS 15.0, *) { clear.toolbar(removing: .title) } else { clear.navigationTitle(Text(verbatim: "")) }
        #else // Xcode 15 (macOS 13) builds
        clear.navigationTitle(Text(verbatim: ""))
        #endif
    }
}
