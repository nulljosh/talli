import UIKit
import UserNotifications

@MainActor
final class NotificationActions: NSObject {
    static let shared = NotificationActions()

    private override init() {
        super.init()
    }

    func userNotificationCenter(
        _ center: UNUserNotificationCenter,
        didReceive response: UNNotificationResponse,
        withCompletionHandler completionHandler: @escaping () -> Void
    ) {
        guard response.actionIdentifier == "FILE_REPORT" else {
            completionHandler()
            return
        }

        UIApplication.shared.open(MonthlyReport.url)
        completionHandler()
    }

    func userNotificationCenter(
        _ center: UNUserNotificationCenter,
        willPresent notification: UNNotification,
        withCompletionHandler completionHandler: @escaping (UNNotificationPresentationOptions) -> Void
    ) {
        completionHandler([.banner, .sound])
    }
}

// The conformance sits in an extension so Xcode 15 (Swift 5.9, no @preconcurrency here) builds too.
#if compiler(>=6.0)
extension NotificationActions: @preconcurrency UNUserNotificationCenterDelegate {}
#else
extension NotificationActions: UNUserNotificationCenterDelegate {}
#endif
