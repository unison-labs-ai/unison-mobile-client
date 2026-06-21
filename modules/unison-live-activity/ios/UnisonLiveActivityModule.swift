import ExpoModulesCore
import Foundation
import UIKit
import os

#if canImport(ActivityKit)
  import ActivityKit
#endif

// The JS ⇄ Swift bridge for the Dynamic Island Live Activity + the Action Button
// recording toggle. The React side (src/features/capture/live-activity.ts) drives
// the activity through start/update/end as the capture lifecycle moves; the Action
// Button / Stop-button intents flip shared state and post a Darwin notification,
// which this module relays into JS as `onRecordingCommand` while the app is alive.
public final class UnisonLiveActivityModule: Module {
  // Unified logging — filter in Console.app on `subsystem:com.unison.liveactivity`.
  // (NSLog is unreliable in release/TestFlight builds; os.Logger is not.)
  private static let log = Logger(subsystem: "com.unison.liveactivity", category: "module")

  // Held as `Any?` so the stored property itself needs no availability annotation;
  // every use is guarded and cast back to the concrete Activity type.
  private var activityRef: Any?
  private var pushTokenTask: Task<Void, Never>?
  private var darwinRegistered = false

  // Keeps the app alive while a capture finalizes after a background Stop (see the
  // background-task section below).
  private var finalizeTaskId: UIBackgroundTaskIdentifier = .invalid

  public func definition() -> ModuleDefinition {
    Name("UnisonLiveActivity")

    Events("onRecordingCommand", "onActivityPushToken")

    OnCreate {
      Self.log.notice("module created")
      self.registerDarwinObserver()
    }

    OnDestroy {
      self.unregisterDarwinObserver()
      self.pushTokenTask?.cancel()
      self.endFinalizeBackgroundTask()
    }

    // Whether the device can show Live Activities and the user hasn't disabled them.
    Function("isSupported") { () -> Bool in
      if #available(iOS 16.1, *) {
        return ActivityAuthorizationInfo().areActivitiesEnabled
      }
      return false
    }

    Function("getRecordingState") { () -> [String: Any] in
      [
        "isRecording": UnisonRecording.isRecording,
        "captureId": UnisonRecording.captureId as Any,
      ]
    }

    Function("setRecordingState") { (isRecording: Bool, captureId: String?) in
      UnisonRecording.setRecording(isRecording, captureId: captureId)
    }

    // Drains a command an intent left in shared state (the cold-start path, where
    // the Darwin notification fired before the JS runtime existed to hear it).
    Function("consumePendingCommand") { () -> String? in
      let command = UnisonRecording.consumePendingCommand()
      Self.log.notice("consumePendingCommand → \(command ?? "nil", privacy: .public)")
      return command
    }

    // Hold an OS background-task assertion across a capture finalize. A Stop tapped
    // from the Dynamic Island while the app is backgrounded stops the mic — which
    // tears down the `audio` background mode that was keeping the app alive — and the
    // finalize (transcript drain + submit) then races a suspension. JS brackets the
    // finalize with these so iOS grants the ~30s needed to finish.
    Function("beginBackgroundTask") {
      self.beginFinalizeBackgroundTask()
    }

    Function("endBackgroundTask") {
      self.endFinalizeBackgroundTask()
    }

    AsyncFunction("startActivity") { (startedAtMs: Double) in
      self.startActivity(startedAtMs: startedAtMs)
    }

    AsyncFunction("updateActivity") { (phase: String, deepLink: String?) in
      await self.updateActivity(phase: phase, deepLink: deepLink)
    }

    AsyncFunction("endActivity") { (immediate: Bool) in
      await self.endActivity(immediate: immediate)
    }
  }

  // MARK: - Activity lifecycle

  private func startActivity(startedAtMs: Double) {
    #if canImport(ActivityKit)
      guard #available(iOS 16.1, *) else {
        Self.log.notice("startActivity: iOS < 16.1")
        return
      }
      let enabled = ActivityAuthorizationInfo().areActivitiesEnabled
      Self.log.notice("startActivity called; activitiesEnabled=\(enabled, privacy: .public)")
      guard enabled else { return }

      // Never run two at once — reuse the existing handle if one is somehow live.
      if activityRef is Activity<RecordingActivityAttributes> {
        Self.log.notice("startActivity: one already running")
        return
      }

      let startedAt = Date(timeIntervalSince1970: startedAtMs / 1000)
      let state = RecordingActivityAttributes.ContentState(phase: .recording, startedAt: startedAt)

      do {
        // Local-only activity — v1 has no server push, and requesting a push token
        // here can fail on apps without full APNs setup and is unnecessary.
        let activity = try Activity.request(
          attributes: RecordingActivityAttributes(),
          content: .init(state: state, staleDate: nil)
        )
        activityRef = activity
        observePushToken(for: activity)
        Self.log.notice("activity started id=\(activity.id, privacy: .public)")
      } catch {
        Self.log.error("start failed: \(error.localizedDescription, privacy: .public)")
      }
    #endif
  }

  private func updateActivity(phase: String, deepLink: String?) async {
    #if canImport(ActivityKit)
      guard #available(iOS 16.1, *),
        let activity = activityRef as? Activity<RecordingActivityAttributes>
      else { return }

      let resolvedPhase = RecordingActivityAttributes.ContentState.Phase(rawValue: phase) ?? .recording
      let state = RecordingActivityAttributes.ContentState(
        phase: resolvedPhase,
        startedAt: activity.content.state.startedAt,
        deepLink: deepLink
      )
      await activity.update(.init(state: state, staleDate: nil))
    #endif
  }

  private func endActivity(immediate: Bool) async {
    #if canImport(ActivityKit)
      guard #available(iOS 16.1, *),
        let activity = activityRef as? Activity<RecordingActivityAttributes>
      else { return }

      // "sent" lingers a few minutes so the user can tap through to the session; a
      // cancel dismisses the Island immediately.
      let policy: ActivityUIDismissalPolicy = immediate ? .immediate : .after(.now + 240)
      await activity.end(nil, dismissalPolicy: policy)
      activityRef = nil
      pushTokenTask?.cancel()
      pushTokenTask = nil
    #endif
  }

  #if canImport(ActivityKit)
    @available(iOS 16.1, *)
    private func observePushToken(for activity: Activity<RecordingActivityAttributes>) {
      pushTokenTask?.cancel()
      pushTokenTask = Task { [weak self] in
        for await tokenData in activity.pushTokenUpdates {
          let token = tokenData.map { String(format: "%02x", $0) }.joined()
          self?.sendEvent("onActivityPushToken", ["token": token])
        }
      }
    }
  #endif

  // MARK: - Background task

  // All mutation of `finalizeTaskId` is funnelled onto the main queue so the begin,
  // the end, and UIKit's expiration handler can't race.
  private func beginFinalizeBackgroundTask() {
    DispatchQueue.main.async {
      self.clearFinalizeBackgroundTask()
      self.finalizeTaskId = UIApplication.shared.beginBackgroundTask(withName: "unison.capture.finalize") {
        [weak self] in
        self?.endFinalizeBackgroundTask()
      }
      Self.log.notice("finalize background task begun")
    }
  }

  private func endFinalizeBackgroundTask() {
    DispatchQueue.main.async {
      self.clearFinalizeBackgroundTask()
    }
  }

  private func clearFinalizeBackgroundTask() {
    guard finalizeTaskId != .invalid else { return }
    UIApplication.shared.endBackgroundTask(finalizeTaskId)
    finalizeTaskId = .invalid
    Self.log.notice("finalize background task ended")
  }

  // MARK: - Darwin command relay

  private func registerDarwinObserver() {
    guard !darwinRegistered else { return }
    darwinRegistered = true

    let observer = Unmanaged.passUnretained(self).toOpaque()
    CFNotificationCenterAddObserver(
      CFNotificationCenterGetDarwinNotifyCenter(),
      observer,
      { _, observer, _, _, _ in
        guard let observer else { return }
        let module = Unmanaged<UnisonLiveActivityModule>.fromOpaque(observer).takeUnretainedValue()
        module.handleDarwinCommand()
      },
      UnisonRecording.commandNotification as CFString,
      nil,
      .deliverImmediately
    )
  }

  private func unregisterDarwinObserver() {
    guard darwinRegistered else { return }
    darwinRegistered = false
    let observer = Unmanaged.passUnretained(self).toOpaque()
    CFNotificationCenterRemoveEveryObserver(
      CFNotificationCenterGetDarwinNotifyCenter(),
      observer
    )
  }

  private func handleDarwinCommand() {
    guard let command = UnisonRecording.consumePendingCommand() else { return }
    sendEvent("onRecordingCommand", ["command": command])
  }
}
