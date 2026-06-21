import Foundation

// The widget extension's minimal slice of the shared recording state — just what the
// Stop button needs to ask the app to finish recording. Mirrors the app-side
// UnisonRecording store (modules/unison-live-activity/ios/UnisonRecordingStore.swift);
// keep the group id, key, and notification name in sync.
enum UnisonWidgetStore {
  static let commandNotification = "com.unison.recording.command"

  static var appGroupIdentifier: String {
    if let identifier = Bundle.main.object(forInfoDictionaryKey: "UnisonAppGroupIdentifier") as? String,
       !identifier.isEmpty {
      return identifier
    }
    return "group.com.unison.mobilebrain"
  }

  static var defaults: UserDefaults? {
    UserDefaults(suiteName: appGroupIdentifier)
  }

  static func setPendingCommand(_ command: String) {
    defaults?.set(command, forKey: "unison.pendingCommand")
  }

  static func postCommandNotification() {
    CFNotificationCenterPostNotification(
      CFNotificationCenterGetDarwinNotifyCenter(),
      CFNotificationName(commandNotification as CFString),
      nil,
      nil,
      true
    )
  }
}
