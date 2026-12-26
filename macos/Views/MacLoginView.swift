import SwiftUI

@MainActor
struct MacLoginView: View {
    @EnvironmentObject private var appState: MacAppState
    @State private var username = ""
    @State private var password = ""
    @FocusState private var focus: Field?
    @State private var showFederal = false
    @State private var showProvince = false

    private enum Field { case username, password }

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
                        // Our own copy: asking macOS to draw the icon can freeze the page.
                        Image("LaunchIcon")
                            .resizable()
                            .scaledToFit()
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
        // A saved sign-in means BC, and Home is on its way
        .onAppear { if ProvinceView.hasCheque, MacKeychainHelper.loadCredentials() == nil { showProvince = true } }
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

    /// Filled, because the system's outline is all but invisible on a white card. It draws its own focus ring.
    private func field(_ content: some View, _ which: Field) -> some View {
        let shape = RoundedRectangle(cornerRadius: 12, style: .continuous)
        return content
            .textFieldStyle(.plain)
            .focused($focus, equals: which)
            .padding(.horizontal, 12)
            .frame(height: 36)
            .background(Color.macPage, in: shape)
            .overlay { shape.strokeBorder(Color.bcPrimary, lineWidth: 2).opacity(focus == which ? 1 : 0) }
            .contentShape(shape)
            .onTapGesture { focus = which }
    }

    private var card: some View {
        VStack(spacing: 16) {
            VStack(spacing: 12) {
                field(TextField("Username", text: $username), .username)
                field(SecureField("Password", text: $password).onSubmit { signIn() }, .password)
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

            // Said where the BCeID is asked for, so nobody takes Talli for the government's own app.
            Text("Not affiliated with the Government of British Columbia.")
                .font(.caption)
                .foregroundStyle(.secondary)
                .multilineTextAlignment(.center)
                .fixedSize(horizontal: false, vertical: true)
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
