import SwiftUI
import WidgetKit

#if canImport(ActivityKit)
  import ActivityKit

  // The Dynamic Island + Lock Screen presentation of an in-flight Unison capture.
  //
  // The recording animation is deliberately a LOCAL, looping SwiftUI animation (a
  // pulsing red dot) — not a live audio meter. ActivityKit throttles content pushes,
  // so a faithful real-time waveform isn't possible; the looping pulse + the native
  // `Text(timerInterval:)` count-up give the "it's listening" read with zero updates.
  @available(iOS 16.2, *)
  struct RecordingLiveActivity: Widget {
    var body: some WidgetConfiguration {
      ActivityConfiguration(for: RecordingActivityAttributes.self) { context in
        RecordingLockScreenView(state: context.state)
          .activityBackgroundTint(Color.black.opacity(0.55))
          .activitySystemActionForegroundColor(Color.white)
      } dynamicIsland: { context in
        DynamicIsland {
          DynamicIslandExpandedRegion(.leading) {
            RecordingDot(phase: context.state.phase)
              .padding(.leading, 4)
          }
          DynamicIslandExpandedRegion(.trailing) {
            PhaseTimer(state: context.state)
              .font(.system(.title3, design: .rounded).monospacedDigit())
              .foregroundStyle(.white)
              .padding(.trailing, 4)
          }
          DynamicIslandExpandedRegion(.center) {
            Text(title(for: context.state.phase))
              .font(.system(.caption, design: .rounded).weight(.medium))
              .foregroundStyle(.white.opacity(0.85))
          }
          DynamicIslandExpandedRegion(.bottom) {
            ExpandedBottom(state: context.state)
          }
        } compactLeading: {
          RecordingDot(phase: context.state.phase)
        } compactTrailing: {
          PhaseTimer(state: context.state)
            .font(.system(.caption2, design: .rounded).monospacedDigit())
            .foregroundStyle(.white)
            .frame(maxWidth: 44)
        } minimal: {
          RecordingDot(phase: context.state.phase)
        }
        .widgetURL(deepLink(for: context.state))
        .keylineTint(Color.red)
      }
    }

    private func title(for phase: RecordingActivityAttributes.ContentState.Phase) -> String {
      switch phase {
      case .recording: return "Recording"
      case .processing: return "Saving…"
      case .sent: return "Recording sent"
      }
    }

    private func deepLink(for state: RecordingActivityAttributes.ContentState) -> URL? {
      guard state.phase == .sent, let link = state.deepLink else { return nil }
      return URL(string: link)
    }
  }

  // The lock-screen / banner presentation (also the fallback on phones with no
  // Dynamic Island).
  @available(iOS 16.2, *)
  struct RecordingLockScreenView: View {
    let state: RecordingActivityAttributes.ContentState

    var body: some View {
      HStack(spacing: 12) {
        RecordingDot(phase: state.phase)
          .frame(width: 22, height: 22)
        VStack(alignment: .leading, spacing: 2) {
          Text(headline)
            .font(.system(.subheadline, design: .rounded).weight(.semibold))
            .foregroundStyle(.white)
          Text(subline)
            .font(.system(.caption, design: .rounded))
            .foregroundStyle(.white.opacity(0.7))
        }
        Spacer()
        trailing
      }
      .padding(.horizontal, 16)
      .padding(.vertical, 12)
    }

    private var headline: String {
      switch state.phase {
      case .recording: return "Unison is listening"
      case .processing: return "Saving your note"
      case .sent: return "Recording sent"
      }
    }

    private var subline: String {
      switch state.phase {
      case .recording: return "Tap Stop when you're done"
      case .processing: return "Transcribing…"
      case .sent: return "Tap to view"
      }
    }

    @ViewBuilder private var trailing: some View {
      switch state.phase {
      case .recording:
        PhaseTimer(state: state)
          .font(.system(.title3, design: .rounded).monospacedDigit())
          .foregroundStyle(.white)
        if #available(iOS 17.0, *) {
          StopButton()
        }
      case .processing:
        ProgressView().tint(.white)
      case .sent:
        Image(systemName: "checkmark.circle.fill")
          .font(.title2)
          .foregroundStyle(.green)
      }
    }
  }

  // The expanded Dynamic Island bottom row: Stop while recording, a check when sent.
  @available(iOS 16.2, *)
  struct ExpandedBottom: View {
    let state: RecordingActivityAttributes.ContentState

    var body: some View {
      switch state.phase {
      case .recording:
        if #available(iOS 17.0, *) {
          StopButton().padding(.top, 4)
        } else {
          Text("Open Unison to stop")
            .font(.caption)
            .foregroundStyle(.white.opacity(0.7))
        }
      case .processing:
        HStack(spacing: 8) {
          ProgressView().tint(.white)
          Text("Transcribing…")
            .font(.system(.caption, design: .rounded))
            .foregroundStyle(.white.opacity(0.8))
        }
      case .sent:
        HStack(spacing: 6) {
          Image(systemName: "checkmark.circle.fill").foregroundStyle(.green)
          Text("Recording sent · Tap to view")
            .font(.system(.caption, design: .rounded).weight(.medium))
            .foregroundStyle(.white)
        }
        .padding(.top, 4)
      }
    }
  }

  @available(iOS 17.0, *)
  struct StopButton: View {
    var body: some View {
      Button(intent: StopRecordingLiveActivityIntent()) {
        HStack(spacing: 6) {
          Image(systemName: "stop.fill")
          Text("Stop")
        }
        .font(.system(.subheadline, design: .rounded).weight(.semibold))
        .foregroundStyle(.white)
        .padding(.horizontal, 14)
        .padding(.vertical, 6)
        .background(Color.red, in: Capsule())
      }
      .buttonStyle(.plain)
    }
  }

  // The looping record indicator. Recording → a red dot that breathes; processing →
  // a muted amber dot; sent → a green check. Pure local animation, no data updates.
  @available(iOS 16.2, *)
  struct RecordingDot: View {
    let phase: RecordingActivityAttributes.ContentState.Phase
    @State private var pulse = false

    var body: some View {
      Group {
        switch phase {
        case .recording:
          Circle()
            .fill(Color.red)
            .scaleEffect(pulse ? 1.0 : 0.72)
            .opacity(pulse ? 1.0 : 0.55)
            .onAppear {
              withAnimation(.easeInOut(duration: 0.85).repeatForever(autoreverses: true)) {
                pulse = true
              }
            }
        case .processing:
          Circle().fill(Color.orange.opacity(0.9))
        case .sent:
          Image(systemName: "checkmark.circle.fill")
            .resizable()
            .scaledToFit()
            .foregroundStyle(.green)
            .transition(.scale.combined(with: .opacity))
        }
      }
      .frame(width: 14, height: 14)
    }
  }

  // The count-up while recording; frozen elapsed otherwise. `Text(timerInterval:)`
  // ticks natively with no push.
  @available(iOS 16.2, *)
  struct PhaseTimer: View {
    let state: RecordingActivityAttributes.ContentState

    var body: some View {
      if state.phase == .recording {
        Text(timerInterval: state.startedAt...Date(timeIntervalSinceNow: 60 * 60 * 8), countsDown: false)
          .monospacedDigit()
      } else {
        Text(elapsed)
          .monospacedDigit()
      }
    }

    private var elapsed: String {
      let seconds = max(0, Int(Date().timeIntervalSince(state.startedAt)))
      return String(format: "%d:%02d", seconds / 60, seconds % 60)
    }
  }
#endif
