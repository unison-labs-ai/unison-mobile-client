import AppIntents
import Foundation

// The Stop button rendered inside the Live Activity / Dynamic Island. Conforming to
// `LiveActivityIntent` (iOS 17+) is what lets it be wired to a SwiftUI Button(intent:)
// and run from the activity without launching the app — it just flips the shared
// command and pings the (background-alive) app, exactly like the Action Button's stop.
@available(iOS 17.0, *)
struct StopRecordingLiveActivityIntent: LiveActivityIntent {
  static var title: LocalizedStringResource = "Stop recording"
  static var description = IntentDescription("Stop the current Unison voice note.")

  func perform() async throws -> some IntentResult {
    UnisonWidgetStore.setPendingCommand("stop")
    UnisonWidgetStore.postCommandNotification()
    return .result()
  }
}
