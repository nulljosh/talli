import SwiftUI

struct ContentView: View {
    var body: some View {
        TabView {
            PaymentGlance()
            MessagesView()
        }
        .tabViewStyle(.verticalPage)
    }
}
