import Foundation

#if canImport(ActivityKit)
  import ActivityKit

  // The Live Activity's shape. The static `ActivityAttributes` are fixed for the
  // life of the activity; `ContentState` is what we push updates to as the capture
  // moves recording → processing → sent.
  //
  // IMPORTANT: this struct is intentionally duplicated, byte-for-byte, in the widget
  // extension target (../../targets/widget/RecordingActivityAttributes.swift). Live
  // Activities require the SAME attributes type in both the app (which calls
  // `Activity.request`) and the widget (which renders it). Keep the two in sync.
  @available(iOS 16.1, *)
  public struct RecordingActivityAttributes: ActivityAttributes {
    public struct ContentState: Codable, Hashable {
      public enum Phase: String, Codable, Hashable {
        case recording
        case processing
        case sent
      }

      public var phase: Phase
      // When recording began — drives the live `Text(timerInterval:)` count-up in the
      // Island with no per-second push (the system renders the ticking locally).
      public var startedAt: Date
      // Set only in the `sent` phase: tapping the Island opens this URL
      // (unison://captures/<id>) which the app resolves to the session.
      public var deepLink: String?

      public init(phase: Phase, startedAt: Date, deepLink: String? = nil) {
        self.phase = phase
        self.startedAt = startedAt
        self.deepLink = deepLink
      }
    }

    public init() {}
  }
#endif
