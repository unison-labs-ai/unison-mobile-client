import AppIntents
import Foundation
import os

// App Intents for the Action Button / Shortcuts / Siri. These MUST live in the main
// app target — App Shortcuts compiled into a CocoaPods/static-framework target (where
// the Expo module's Swift lives) are skipped by the App Intents metadata extractor, so
// they never surface in Settings → Action Button or the Shortcuts app. The config
// plugin (plugins/withUnisonLiveActivity.cjs) copies this file into the app target.
//
// The JS-facing Live Activity bridge stays in the Expo module pod; these intents only
// flip shared App-Group state and ping the running app via a Darwin notification, so
// they carry a small self-contained store — the SAME group id, keys, and notification
// name as the pod store (UnisonRecordingStore.swift) and the widget store
// (UnisonWidgetStore.swift). Keep all three in sync.

enum UnisonIntentStore {
  static let commandNotification = "com.unison.recording.command"

  static let log = Logger(subsystem: "com.unison.liveactivity", category: "intents")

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

  static var isRecording: Bool {
    defaults?.bool(forKey: "unison.isRecording") ?? false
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

// The Action Button's primary action: one press toggles recording. Start must reach
// the foreground (so capture + the Live Activity begin reliably); stop stays in the
// background (the audio session keeps the app alive), so only start opens the app.
@available(iOS 16.0, *)
struct ToggleRecordingIntent: AppIntent {
  static var title: LocalizedStringResource = "Start or stop a Unison note"
  static var description = IntentDescription("Toggle a hands-free Unison voice note.")
  static var openAppWhenRun: Bool = true

  @MainActor
  func perform() async throws -> some IntentResult {
    let command = UnisonIntentStore.isRecording ? "stop" : "start"
    UnisonIntentStore.log.notice("toggle perform → \(command, privacy: .public)")
    UnisonIntentStore.setPendingCommand(command)
    UnisonIntentStore.postCommandNotification()
    return .result()
  }
}

@available(iOS 16.0, *)
struct StartRecordingIntent: AppIntent {
  static var title: LocalizedStringResource = "Start a Unison note"
  static var description = IntentDescription("Begin a hands-free Unison voice note.")
  static var openAppWhenRun: Bool = true

  @MainActor
  func perform() async throws -> some IntentResult {
    UnisonIntentStore.setPendingCommand("start")
    UnisonIntentStore.postCommandNotification()
    return .result()
  }
}

@available(iOS 16.0, *)
struct StopRecordingIntent: AppIntent {
  static var title: LocalizedStringResource = "Stop the Unison note"
  static var description = IntentDescription("Finish the current Unison voice note.")
  static var openAppWhenRun: Bool = false

  @MainActor
  func perform() async throws -> some IntentResult {
    UnisonIntentStore.setPendingCommand("stop")
    UnisonIntentStore.postCommandNotification()
    return .result()
  }
}

@available(iOS 16.0, *)
struct UnisonShortcuts: AppShortcutsProvider {
  static var appShortcuts: [AppShortcut] {
    AppShortcut(
      intent: ToggleRecordingIntent(),
      phrases: [
        "Take a \(.applicationName) note",
        "Start a \(.applicationName) note",
        "New \(.applicationName) note",
      ],
      shortTitle: "Voice note",
      systemImageName: "mic.fill"
    )
  }
}
