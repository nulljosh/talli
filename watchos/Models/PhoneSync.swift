import Foundation
import WatchConnectivity

extension Notification.Name {
    static let talliTokenChanged = Notification.Name("talliTokenChanged")
}

/// Receives the signed-in account's token from the iPhone app. An empty one means they signed out there.
final class PhoneSync: NSObject, WCSessionDelegate, @unchecked Sendable {
    static let shared = PhoneSync()

    func start() {
        guard WCSession.isSupported() else { return }
        WCSession.default.delegate = self
        WCSession.default.activate()
    }

    func session(_ session: WCSession, activationDidCompleteWith state: WCSessionActivationState, error: Error?) {
        apply(session.receivedApplicationContext)
    }

    func session(_ session: WCSession, didReceiveApplicationContext context: [String: Any]) {
        apply(context)
    }

#if os(iOS)
    // Only for the simulator test, which builds this file for iPhone to check the handoff.
    func sessionDidBecomeInactive(_ session: WCSession) {}
    func sessionDidDeactivate(_ session: WCSession) {}
#endif

    private func apply(_ context: [String: Any]) {
        guard let token = context["api_token"] as? String,
              token != WatchAPI.shared.apiToken else { return }
        WatchAPI.shared.apiToken = token
        DispatchQueue.main.async {
            NotificationCenter.default.post(name: .talliTokenChanged, object: nil)
        }
    }
}
