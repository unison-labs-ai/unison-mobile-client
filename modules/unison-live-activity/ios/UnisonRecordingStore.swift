import Foundation

// The single cross-process source of truth for "is a capture recording right now".
//
// Three readers/writers live in three different processes that cannot share heap:
//   • the React Native app (this Expo module) — writes on confirmed start/stop,
//   • the Action Button App Intents (RecordingIntents.swift, same app target),
//   • the Live Activity Stop button intent (widget extension target).
//
// They coordinate through an App Group `UserDefaults` (shared state) plus a Darwin
// notification (a zero-payload cross-process ping). An intent flips `pendingCommand`
// in the shared store and posts the Darwin notification; the live app observes it and
// drains the command into JS. On a cold start the app drains `pendingCommand` directly.
//
// NOTE: the widget extension duplicates the App-Group write + Darwin post it needs
// (UnisonWidgetStore in the widget target) — keep the group id + key strings in sync.
enum UnisonRecording {
  // Darwin notification name — posted by an intent, observed by the running app.
  static let commandNotification = "com.unison.recording.command"

  // The App Group id is injected into Info.plist per build variant by the
  // withUnisonLiveActivity config plugin (group.<bundleId>); fall back to deriving
  // it from the bundle id so the module still works if the key is ever missing.
  static var appGroupIdentifier: String {
    if let identifier = Bundle.main.object(forInfoDictionaryKey: "UnisonAppGroupIdentifier") as? String,
       !identifier.isEmpty {
      return identifier
    }
    let bundleId = Bundle.main.bundleIdentifier ?? "com.unison.mobilebrain"
    return "group.\(bundleId)"
  }

  static var defaults: UserDefaults? {
    UserDefaults(suiteName: appGroupIdentifier)
  }

  enum Key {
    static let isRecording = "unison.isRecording"
    static let captureId = "unison.captureId"
    static let pendingCommand = "unison.pendingCommand"
  }

  static var isRecording: Bool {
    defaults?.bool(forKey: Key.isRecording) ?? false
  }

  static var captureId: String? {
    defaults?.string(forKey: Key.captureId)
  }

  static func setRecording(_ isRecording: Bool, captureId: String?) {
    let store = defaults
    store?.set(isRecording, forKey: Key.isRecording)
    if let captureId {
      store?.set(captureId, forKey: Key.captureId)
    } else {
      store?.removeObject(forKey: Key.captureId)
    }
  }

  static func setPendingCommand(_ command: String?) {
    if let command {
      defaults?.set(command, forKey: Key.pendingCommand)
    } else {
      defaults?.removeObject(forKey: Key.pendingCommand)
    }
  }

  static func consumePendingCommand() -> String? {
    guard let command = defaults?.string(forKey: Key.pendingCommand), !command.isEmpty else {
      return nil
    }
    defaults?.removeObject(forKey: Key.pendingCommand)
    return command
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
