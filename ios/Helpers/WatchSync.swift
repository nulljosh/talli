import Foundation
import WatchConnectivity

/// Hands the signed-in account's widget token to the paired Watch, so the Watch
/// reads this account's summary instead of needing its own sign-in.
final class WatchSync: NSObject, WCSessionDelegate, @unchecked Sendable {
    static let shared = WatchSync()
    private var lastToken: String?

    func send(token: String) {
        guard WCSession.isSupported() else { return }
        lastToken = token
        let session = WCSession.default
        if session.activationState == .activated {
            handOver(session)
        } else {
            session.delegate = self
            session.activate()
        }
    }

    private func handOver(_ session: WCSession) {
        guard session.activationState == .activated, let token = lastToken else { return }
        try? session.updateApplicationContext(["api_token": token])
    }

    func session(_ session: WCSession, activationDidCompleteWith state: WCSessionActivationState, error: Error?) {
        handOver(session)
    }

    /// Sending fails while the Watch app is not installed, so send again once it is.
    func sessionWatchStateDidChange(_ session: WCSession) { handOver(session) }

    func sessionDidBecomeInactive(_ session: WCSession) {}
    func sessionDidDeactivate(_ session: WCSession) { session.activate() }
}
