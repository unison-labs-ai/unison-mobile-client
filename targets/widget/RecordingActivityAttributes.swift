import Foundation

#if canImport(ActivityKit)
  import ActivityKit

  // DUPLICATE of modules/unison-live-activity/ios/RecordingActivityAttributes.swift.
  // A Live Activity needs the identical attributes type compiled into BOTH the app
  // (which calls Activity.request/update) and this widget extension (which renders
  // it). Keep the two byte-for-byte in sync.
  @available(iOS 16.1, *)
  public struct RecordingActivityAttributes: ActivityAttributes {
    public struct ContentState: Codable, Hashable {
      public enum Phase: String, Codable, Hashable {
        case recording
        case processing
        case sent
      }

      public var phase: Phase
      public var startedAt: Date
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
