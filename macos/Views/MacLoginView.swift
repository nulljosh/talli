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

    var body: some View {
        VStack(spacing: 24) {
            Spacer()

            VStack(spacing: 8) {
                Image(nsImage: NSApp.applicationIconImage)
                    .resizable()
                    .frame(width: 96, height: 96)
                    .accessibilityHidden(true)
                Text("Talli")
                    .font(.largeTitle.bold())
                Text("Sign in to see what you're owed")
                    .font(.title3)
                    .foregroundStyle(.secondary)
            }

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
            .frame(width: 280)

            if let error = appState.errorMessage {
                Text(error)
                    .font(.body)
                    .foregroundStyle(.red)
                    .multilineTextAlignment(.center)
                    .frame(maxWidth: 280)
            }

            VStack(spacing: 8) {
                Button("Federal benefits, no account needed") { showFederal = true }
                Button("Alberta or Ontario? See your rules") { showProvince = true }
            }
            .buttonStyle(.plain)
            .font(.body)
            .foregroundStyle(Color.bcLink)

            Spacer()
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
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
}
